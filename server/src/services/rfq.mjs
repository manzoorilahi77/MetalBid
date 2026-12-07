/* ---------------------------------------------------------------------------
   Buyer requirements (RFQ).

   Who can see what:
     · the buyer who posted it: the requirement, every quote, and (after an
       award) the winning seller's firm
     · a verified seller: open requirements (the buyer appears only as their
       Bidder ID), and THEIR OWN quote. Never another seller's quote or rate.
       After an award they see the buyer's firm if their quote won
     · staff (Operation Manager, Auction Manager, Sub/Super Admin): everything,
       and may cancel a requirement with a reason

   Rules the server enforces, whatever the screen shows:
     · only a KYC-verified, active, good-standing buyer posts
     · only a verified seller quotes, once per requirement, while it is open and
       before its deadline, never on their own requirement
     · only the posting buyer accepts, and only a live quote; accepting awards
       that quote, rejects the rest, closes the requirement, tells everyone
     · an open requirement past its deadline is expired by the scheduler
   No commission or payment is attached to an RFQ: the trade proceeds directly
   between the two parties and the award is the platform's record of it.
--------------------------------------------------------------------------- */
import { randomInt } from 'node:crypto'
import { pool } from '../db/pool.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { hasRole, ADMIN_ROLES } from '../auth/roles.mjs'
import { newId, notifyUser, writeAudit } from '../lib/records.mjs'
import { str, oneOf, invalid } from '../http/validate.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code, expected: true })

export const RFQ_STAFF = ['exec_manager', 'auction_manager', ...ADMIN_ROLES]
const isStaff = (auth) => hasRole(auth.role, RFQ_STAFF)
const MAX_OPEN_PER_BUYER = 10
const MAX_DEADLINE_DAYS = 60
const UOMS = ['MT', 'KG', 'QTL', 'NOS']
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function reference() {
  let tail = ''
  for (let i = 0; i < 6; i += 1) tail += ALPHABET[randomInt(ALPHABET.length)]
  const d = new Date()
  return `RFQ-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}-${tail}`
}

const num = (v, field, { min = 0, max = 1e12, int = false, optional = false } = {}) => {
  if (v === undefined || v === null || v === '') {
    if (optional) return null
    throw invalid(`${field} is required`)
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (int && !Number.isInteger(v))) {
    throw invalid(`${field} must be a number between ${min} and ${max}`)
  }
  return Math.round(v * 1000) / 1000
}
const iso = (d) => (d ? new Date(d).toISOString() : null)
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null)

async function actor(conn, userId) {
  const [[u]] = await conn.query(
    'SELECT id, name, firm, role, status, standing, kyc_status, seller_verified, bidder_id FROM users WHERE id = ?', [userId])
  return u
}

/* --------------------------------- create --------------------------------- */

export async function createRfq({ auth, body }) {
  if (auth.role !== 'buyer') throw fail(403, 'forbidden', 'Only a buyer can post a requirement')
  const title = str(body?.title, 'Title', { min: 5, max: 191 })
  const metal = str(body?.metal, 'Material', { max: 64 })
  const category = str(body?.category, 'Category', { max: 48, optional: true })
  const grade = str(body?.grade, 'Grade or specification', { max: 96, optional: true })
  const quantity = num(body?.quantity, 'Quantity', { min: 0.001, max: 1e7 })
  const uom = oneOf(body?.uom ?? 'MT', 'Unit', UOMS)
  const location = str(body?.deliveryLocation, 'Delivery location', { max: 191 })
  const notes = str(body?.notes, 'Notes', { max: 2000, optional: true })
  const targetRate = num(body?.targetRate, 'Target rate', { min: 0.01, max: 1e9, optional: true })
  let requiredBy = null
  if (body?.requiredBy) {
    if (typeof body.requiredBy !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.requiredBy) || Number.isNaN(Date.parse(body.requiredBy))) {
      throw invalid('Required-by must be a date like 2026-12-31')
    }
    requiredBy = body.requiredBy
  }
  const days = num(body?.quoteWithinDays ?? 7, 'Quote within (days)', { min: 1, max: MAX_DEADLINE_DAYS, int: true })

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const me = await actor(conn, auth.userId)
    if (!me || me.status !== 'active' || me.standing === 'defaulter' || me.kyc_status !== 'verified') {
      throw fail(403, 'not_approved', 'Your account must be approved before you can post a requirement')
    }
    const [[open]] = await conn.query(`SELECT COUNT(*) AS n FROM rfqs WHERE buyer_id = ? AND status = 'open' FOR UPDATE`, [auth.userId])
    if (Number(open.n) >= MAX_OPEN_PER_BUYER) throw fail(409, 'too_many_open', `You can have at most ${MAX_OPEN_PER_BUYER} open requirements`)

    const id = newId('rfq')
    const ref = reference()
    const now = new Date()
    await conn.execute(
      `INSERT INTO rfqs (id, reference, buyer_id, title, metal, category, grade, quantity, uom, delivery_location, required_by,
                         target_rate, notes, status, quote_deadline, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      [id, ref, auth.userId, title, metal, category, grade, quantity, uom, location, requiredBy, targetRate, notes,
       toDbDateTime(new Date(now.getTime() + days * 86_400_000)), toDbDateTime(now)])
    const [sellers] = await conn.query(`SELECT id FROM users WHERE role = 'seller' AND seller_verified = 1 AND status = 'active' LIMIT 500`)
    for (const s of sellers) {
      await notifyUser(conn, s.id, 'system', `New requirement — ${title}`, `${quantity} ${uom} of ${metal}, deliver to ${location}.`, '/seller/rfq')
    }
    await writeAudit(conn, { actorId: auth.userId, action: 'rfq.create', target: ref, detail: `${quantity} ${uom} ${metal}` })
    await conn.commit()
    return { ok: true, id, reference: ref }
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}

/* ---------------------------------- read ---------------------------------- */

function requirementDto(r, extras = {}) {
  return {
    id: r.id, reference: r.reference, title: r.title, metal: r.metal, category: r.category, grade: r.grade,
    quantity: Number(r.quantity), uom: r.uom, deliveryLocation: r.delivery_location, requiredBy: day(r.required_by),
    targetRate: r.target_rate === null ? null : Number(r.target_rate), notes: r.notes, status: r.status,
    quoteDeadline: iso(r.quote_deadline), createdAt: iso(r.created_at), closedAt: iso(r.closed_at), closeReason: r.close_reason,
    ...extras,
  }
}
const quoteDto = (q, extras = {}) => ({
  id: q.id, rfqId: q.rfq_id, rate: Number(q.rate), availableQty: Number(q.available_qty),
  leadTimeDays: q.lead_time_days, note: q.note, status: q.status, createdAt: iso(q.created_at), updatedAt: iso(q.updated_at), ...extras,
})

/** The list a role is allowed to see. */
export async function listRfqs({ auth }) {
  const staff = isStaff(auth)
  let rows
  if (staff) {
    ;[rows] = await pool.query(
      `SELECT r.*, u.firm AS buyer_firm, u.name AS buyer_name, u.bidder_id FROM rfqs r JOIN users u ON u.id = r.buyer_id ORDER BY r.created_at DESC LIMIT 500`)
  } else if (auth.role === 'buyer') {
    ;[rows] = await pool.query(
      `SELECT r.*, u.firm AS buyer_firm, u.name AS buyer_name, u.bidder_id FROM rfqs r JOIN users u ON u.id = r.buyer_id
        WHERE r.buyer_id = ? ORDER BY r.created_at DESC LIMIT 200`, [auth.userId])
  } else if (auth.role === 'seller') {
    const [[me]] = await pool.query('SELECT seller_verified, status FROM users WHERE id = ?', [auth.userId])
    if (!me || !me.seller_verified || me.status !== 'active') return { requirements: [], quotes: [] }
    ;[rows] = await pool.query(
      `SELECT r.*, u.firm AS buyer_firm, u.name AS buyer_name, u.bidder_id FROM rfqs r JOIN users u ON u.id = r.buyer_id
        WHERE r.status = 'open' OR r.id IN (SELECT rfq_id FROM rfq_quotes WHERE seller_id = ?)
        ORDER BY r.created_at DESC LIMIT 300`, [auth.userId])
  } else {
    throw fail(403, 'forbidden', 'Your role cannot see requirements')
  }

  const ids = rows.map((r) => r.id)
  let quotes = []
  if (ids.length) {
    const marks = ids.map(() => '?').join(',')
    const where = staff || auth.role === 'buyer' ? '' : ' AND q.seller_id = ?'
    ;[quotes] = await pool.query(
      `SELECT q.*, s.firm AS seller_firm, s.name AS seller_name FROM rfq_quotes q JOIN users s ON s.id = q.seller_id
        WHERE q.rfq_id IN (${marks})${where} ORDER BY q.rate ASC, q.created_at ASC`,
      staff || auth.role === 'buyer' ? ids : [...ids, auth.userId])
  }
  const byRfq = new Map()
  for (const q of quotes) { if (!byRfq.has(q.rfq_id)) byRfq.set(q.rfq_id, []); byRfq.get(q.rfq_id).push(q) }

  const requirements = rows.map((r) => {
    const mine = auth.role === 'seller' ? (byRfq.get(r.id) ?? []).find((q) => q.seller_id === auth.userId) : null
    const awardedToMe = !!mine && r.awarded_quote_id === mine.id
    const revealBuyer = staff || auth.role === 'buyer' || awardedToMe
    return requirementDto(r, {
      /* A seller sees the buyer as a Bidder ID until they win the requirement. */
      buyer: revealBuyer ? { id: r.buyer_id, firm: r.buyer_firm, name: r.buyer_name, bidderId: r.bidder_id } : { bidderId: r.bidder_id },
      quoteCount: auth.role === 'seller' ? undefined : (byRfq.get(r.id) ?? []).length,
      awardedQuoteId: auth.role === 'seller' ? (awardedToMe ? r.awarded_quote_id : null) : r.awarded_quote_id,
      myQuoteId: mine?.id ?? null,
    })
  })
  const quoteOut = quotes.map((q) => {
    /* The buyer compares quotes by seller firm: that is the point of a quote. */
    const showSeller = staff || auth.role === 'buyer'
    return quoteDto(q, showSeller ? { seller: { id: q.seller_id, firm: q.seller_firm, name: q.seller_name } } : { seller: { id: q.seller_id } })
  })
  return { requirements, quotes: quoteOut }
}

/* --------------------------------- quoting --------------------------------- */

export async function submitQuote({ auth, rfqId, body }) {
  if (auth.role !== 'seller') throw fail(403, 'forbidden', 'Only a seller can quote')
  const rate = num(body?.rate, 'Rate', { min: 0.01, max: 1e9 })
  const availableQty = num(body?.availableQty, 'Quantity you can supply', { min: 0.001, max: 1e7 })
  const lead = num(body?.leadTimeDays, 'Lead time (days)', { min: 0, max: 365, int: true, optional: true })
  const note = str(body?.note, 'Note', { max: 1000, optional: true })

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const me = await actor(conn, auth.userId)
    if (!me || me.status !== 'active' || !me.seller_verified) throw fail(403, 'seller_not_verified', 'Your seller account has not been verified yet')
    const [[r]] = await conn.query('SELECT * FROM rfqs WHERE id = ? FOR UPDATE', [String(rfqId)])
    if (!r) throw fail(404, 'not_found', 'No such requirement')
    if (r.status !== 'open' || new Date(r.quote_deadline).getTime() <= Date.now()) throw fail(409, 'rfq_closed', 'This requirement is no longer taking quotes')
    if (r.buyer_id === auth.userId) throw fail(403, 'own_rfq', 'You cannot quote on your own requirement')

    const now = toDbDateTime(new Date())
    const [[existing]] = await conn.query('SELECT id FROM rfq_quotes WHERE rfq_id = ? AND seller_id = ? FOR UPDATE', [r.id, auth.userId])
    let id
    if (existing) {
      id = existing.id
      await conn.execute(
        `UPDATE rfq_quotes SET rate = ?, available_qty = ?, lead_time_days = ?, note = ?, status = 'submitted', updated_at = ? WHERE id = ?`,
        [rate, availableQty, lead, note, now, id])
    } else {
      id = newId('rfqq')
      await conn.execute(
        `INSERT INTO rfq_quotes (id, rfq_id, seller_id, rate, available_qty, lead_time_days, note, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?)`, [id, r.id, auth.userId, rate, availableQty, lead, note, now, now])
    }
    await notifyUser(conn, r.buyer_id, 'system', `${existing ? 'Quote updated' : 'New quote'} — ${r.title}`,
      `${me.firm ?? me.name} quoted ${rate} per ${r.uom} for ${availableQty} ${r.uom}.`, '/buyer/rfq')
    await writeAudit(conn, { actorId: auth.userId, action: existing ? 'rfq.quote_update' : 'rfq.quote', target: r.reference, detail: `${rate}/${r.uom}` })
    await conn.commit()
    return { ok: true, id }
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}

export async function withdrawQuote({ auth, rfqId }) {
  if (auth.role !== 'seller') throw fail(403, 'forbidden', 'Only a seller can withdraw a quote')
  const [[r]] = await pool.query('SELECT id, status FROM rfqs WHERE id = ?', [String(rfqId)])
  if (!r) throw fail(404, 'not_found', 'No such requirement')
  if (r.status !== 'open') throw fail(409, 'rfq_closed', 'This requirement is no longer taking changes')
  const [res] = await pool.execute(
    `UPDATE rfq_quotes SET status = 'withdrawn', updated_at = ? WHERE rfq_id = ? AND seller_id = ? AND status = 'submitted'`,
    [toDbDateTime(new Date()), r.id, auth.userId])
  if (!res.affectedRows) throw fail(404, 'not_found', 'You have no live quote on this requirement')
  return { ok: true }
}

/* ---------------------------- accept, close, cancel ---------------------------- */

export async function acceptQuote({ auth, rfqId, quoteId }) {
  if (auth.role !== 'buyer') throw fail(403, 'forbidden', 'Only the buyer who posted the requirement can accept a quote')
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[r]] = await conn.query('SELECT * FROM rfqs WHERE id = ? FOR UPDATE', [String(rfqId)])
    if (!r || r.buyer_id !== auth.userId) throw fail(404, 'not_found', 'No such requirement')
    if (r.status !== 'open') throw fail(409, 'rfq_closed', 'This requirement is already closed')
    const [[q]] = await conn.query(`SELECT * FROM rfq_quotes WHERE id = ? AND rfq_id = ? AND status = 'submitted' FOR UPDATE`, [String(quoteId), r.id])
    if (!q) throw fail(409, 'quote_not_live', 'That quote is no longer available')
    const now = toDbDateTime(new Date())
    await conn.execute(`UPDATE rfq_quotes SET status = 'accepted', updated_at = ? WHERE id = ?`, [now, q.id])
    const [others] = await conn.query(`SELECT id, seller_id FROM rfq_quotes WHERE rfq_id = ? AND id <> ? AND status = 'submitted'`, [r.id, q.id])
    await conn.execute(`UPDATE rfq_quotes SET status = 'rejected', updated_at = ? WHERE rfq_id = ? AND id <> ? AND status = 'submitted'`, [now, r.id, q.id])
    await conn.execute(`UPDATE rfqs SET status = 'awarded', awarded_quote_id = ?, closed_at = ? WHERE id = ?`, [q.id, now, r.id])
    const [[buyer]] = await conn.query('SELECT firm, name FROM users WHERE id = ?', [r.buyer_id])
    await notifyUser(conn, q.seller_id, 'system', `Your quote was accepted — ${r.title}`,
      `${buyer.firm ?? buyer.name} accepted ${q.rate} per ${r.uom}. Their details are now visible on the requirement.`, '/seller/rfq')
    for (const o of others) {
      await notifyUser(conn, o.seller_id, 'system', `Requirement awarded — ${r.title}`, 'The buyer chose another quote.', '/seller/rfq')
    }
    await writeAudit(conn, { actorId: auth.userId, action: 'rfq.award', target: r.reference, detail: `Quote ${q.id} at ${q.rate}/${r.uom}` })
    await conn.commit()
    return { ok: true }
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}

/** The buyer closes their own requirement; staff cancel one with a reason. */
export async function closeRfq({ auth, rfqId, reason }) {
  const staff = isStaff(auth)
  if (auth.role !== 'buyer' && !staff) throw fail(403, 'forbidden', 'Your role cannot close a requirement')
  const why = str(reason, 'Reason', { max: 500, optional: !staff })
  if (staff && (why ?? '').length < 5) throw invalid('Say why the requirement is being cancelled')
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[r]] = await conn.query('SELECT * FROM rfqs WHERE id = ? FOR UPDATE', [String(rfqId)])
    if (!r || (!staff && r.buyer_id !== auth.userId)) throw fail(404, 'not_found', 'No such requirement')
    if (r.status !== 'open') throw fail(409, 'rfq_closed', 'This requirement is already closed')
    const now = toDbDateTime(new Date())
    const status = staff && auth.userId !== r.buyer_id ? 'cancelled' : 'closed'
    await conn.execute(`UPDATE rfqs SET status = ?, close_reason = ?, closed_at = ? WHERE id = ?`, [status, why, now, r.id])
    const [live] = await conn.query(`SELECT id, seller_id FROM rfq_quotes WHERE rfq_id = ? AND status = 'submitted'`, [r.id])
    await conn.execute(`UPDATE rfq_quotes SET status = 'rejected', updated_at = ? WHERE rfq_id = ? AND status = 'submitted'`, [now, r.id])
    for (const q of live) await notifyUser(conn, q.seller_id, 'system', `Requirement ${status} — ${r.title}`, why ?? 'The buyer closed it.', '/seller/rfq')
    if (status === 'cancelled') await notifyUser(conn, r.buyer_id, 'system', `Your requirement was cancelled — ${r.title}`, why, '/buyer/rfq')
    await writeAudit(conn, { actorId: auth.userId, action: `rfq.${status}`, target: r.reference, detail: why ?? '', severity: status === 'cancelled' ? 'warning' : 'info' })
    await conn.commit()
    return { ok: true, status }
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}

/** Scheduler: an open requirement past its deadline with no award expires. */
export async function expireRfqs(conn = pool) {
  const now = toDbDateTime(new Date())
  const [due] = await conn.query(`SELECT id, buyer_id, title FROM rfqs WHERE status = 'open' AND quote_deadline <= ?`, [now])
  for (const r of due) {
    await conn.execute(`UPDATE rfqs SET status = 'expired', closed_at = ? WHERE id = ? AND status = 'open'`, [now, r.id])
    await conn.execute(`UPDATE rfq_quotes SET status = 'rejected', updated_at = ? WHERE rfq_id = ? AND status = 'submitted'`, [now, r.id])
    await notifyUser(conn, r.buyer_id, 'system', `Requirement expired — ${r.title}`, 'No quote was accepted before the deadline. You can post it again.', '/buyer/rfq')
  }
  return due.length
}
