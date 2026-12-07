/* ---------------------------------------------------------------------------
   Enquiries and grievances (D9, D10).

   Two public front doors that persist and reach staff:

     · an enquiry (contact us, or a request for membership) - what replaced the
       simulated paid-subscription funnel
     · a grievance, with a reference number the person can use to check on it

   The public cannot read anything back except their own grievance's status, and
   only by presenting both the reference and the e-mail it was filed with.
--------------------------------------------------------------------------- */
import { randomInt } from 'node:crypto'
import { pool } from '../db/pool.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { hasRole, ADMIN_ROLES } from '../auth/roles.mjs'
import { sendMessage, deliveryAvailable } from '../notify/provider.mjs'
import { newId, notifyRoles, writeAudit } from '../lib/records.mjs'
import { str, email as emailField, oneOf, invalid } from '../http/validate.mjs'
import { normalizePhone } from '../auth/registration.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code, expected: true })

export const INBOX_ROLES = ['exec_manager', ...ADMIN_ROLES]
const assertStaff = (auth) => {
  if (!auth || !hasRole(auth.role, INBOX_ROLES)) throw fail(403, 'forbidden', 'Your role cannot open the inbox')
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function reference(prefix) {
  let tail = ''
  for (let i = 0; i < 6; i += 1) tail += ALPHABET[randomInt(ALPHABET.length)]
  const d = new Date()
  const stamp = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  return `${prefix}-${stamp}-${tail}`
}

const ENQUIRY_KINDS = ['contact', 'membership']
const INTERESTS = ['buyer', 'seller', 'other']
const GRIEVANCE_CATEGORIES = ['bidding', 'payment', 'account', 'privacy', 'content', 'other']

/** A form field a person typed: trimmed, length-limited, control characters out. */
const clean = (v, field, opts) => {
  const s = str(v, field, opts)
  return s === null ? null : s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
}

async function acknowledge(to, subject, text) {
  if (!deliveryAvailable()) return
  try { await sendMessage({ channel: 'email', to, kind: 'ack', subject, text }) } catch { /* an acknowledgement must never fail the request */ }
}

/** A visitor's honeypot field is filled in only by a script. The caller gets a
 *  success-looking answer and nothing is stored. */
const isBot = (body) => typeof body?.website === 'string' && body.website.trim() !== ''

export async function submitEnquiry({ body, ip }) {
  if (isBot(body)) return { ok: true, reference: reference('ENQ') }
  const kind = oneOf(body?.kind ?? 'contact', 'kind', ENQUIRY_KINDS)
  const name = clean(body?.name, 'Name', { max: 120 })
  const email = emailField(body?.email, 'Email')
  const message = clean(body?.message, 'Message', { min: 5, max: 4000 })
  const company = clean(body?.company, 'Company', { max: 191, optional: true })
  const interest = body?.interest ? oneOf(body.interest, 'interest', INTERESTS) : null
  let phone = null
  if (body?.phone) {
    phone = normalizePhone(body.phone)
    if (!phone) throw invalid('Enter a valid 10-digit Indian mobile number, or leave it blank')
  }

  const id = newId('enq')
  const ref = reference('ENQ')
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.execute(
      `INSERT INTO enquiries (id, reference, kind, name, email, phone, company, interest, message, status, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
      [id, ref, kind, name, email, phone, company, interest, message, ip ? String(ip).slice(0, 64) : null, toDbDateTime(new Date())])
    await notifyRoles(conn, ['sub_admin', 'exec_manager'], 'system',
      kind === 'membership' ? `Membership enquiry — ${name}` : `New enquiry — ${name}`,
      `${ref}: ${message.slice(0, 140)}`, '/sub/inbox')
    await conn.commit()
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
  await acknowledge(email, `We received your enquiry ${ref}`, `Thank you, ${name}. Your reference is ${ref}. Our team will contact you.`)
  return { ok: true, reference: ref }
}

export async function submitGrievance({ body, ip }) {
  if (isBot(body)) return { ok: true, reference: reference('GRV') }
  const name = clean(body?.name, 'Name', { max: 120 })
  const email = emailField(body?.email, 'Email')
  const category = oneOf(body?.category ?? 'other', 'category', GRIEVANCE_CATEGORIES)
  const subject = clean(body?.subject, 'Subject', { min: 3, max: 191 })
  const message = clean(body?.message, 'Message', { min: 10, max: 4000 })
  const relatedRef = clean(body?.relatedRef, 'Reference', { max: 64, optional: true })
  let phone = null
  if (body?.phone) {
    phone = normalizePhone(body.phone)
    if (!phone) throw invalid('Enter a valid 10-digit Indian mobile number, or leave it blank')
  }

  const id = newId('grv')
  const ref = reference('GRV')
  const now = toDbDateTime(new Date())
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.execute(
      `INSERT INTO grievances (id, reference, name, email, phone, category, subject, message, related_ref, status, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      [id, ref, name, email, phone, category, subject, message, relatedRef, ip ? String(ip).slice(0, 64) : null, now])
    await conn.execute(
      `INSERT INTO grievance_updates (id, grievance_id, at, author_id, text, is_public) VALUES (?, ?, ?, NULL, ?, 1)`,
      [newId('gru'), id, now, 'Grievance received.'])
    await notifyRoles(conn, ['sub_admin'], 'system', `Grievance ${ref} — ${category}`, subject, '/sub/inbox')
    await conn.commit()
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
  await acknowledge(email, `We received your grievance ${ref}`,
    `Your grievance is recorded under reference ${ref}. You can check its status on our Grievance page with this reference and this e-mail address.`)
  return { ok: true, reference: ref }
}

/** Status of one grievance, for the person who filed it. A wrong reference and
 *  a wrong e-mail look identical. */
export async function trackGrievance({ ref, email }) {
  const r = str(ref, 'Reference', { max: 24 }).toUpperCase()
  const e = emailField(email, 'Email')
  const [[g]] = await pool.query(
    'SELECT id, reference, status, category, subject, created_at FROM grievances WHERE reference = ? AND email = ?', [r, e])
  if (!g) throw fail(404, 'not_found', 'No grievance matches that reference and e-mail address')
  const [updates] = await pool.query(
    'SELECT at, text FROM grievance_updates WHERE grievance_id = ? AND is_public = 1 ORDER BY at, id', [g.id])
  return {
    reference: g.reference, status: g.status, category: g.category, subject: g.subject,
    createdAt: new Date(g.created_at).toISOString(),
    updates: updates.map((u) => ({ at: new Date(u.at).toISOString(), text: u.text })),
  }
}

/* --------------------------------- staff --------------------------------- */

export async function listInbox({ auth }) {
  assertStaff(auth)
  const [enquiries] = await pool.query(
    `SELECT id, reference, kind, name, email, phone, company, interest, message, status, handled_by, handled_at, note, created_at
       FROM enquiries ORDER BY created_at DESC LIMIT 500`)
  const [grievances] = await pool.query(
    `SELECT id, reference, name, email, phone, category, subject, message, related_ref, status, assigned_to, resolved_at, created_at
       FROM grievances ORDER BY created_at DESC LIMIT 500`)
  const ids = grievances.map((g) => g.id)
  const [updates] = ids.length
    ? await pool.query(`SELECT grievance_id, at, author_id, text, is_public FROM grievance_updates WHERE grievance_id IN (${ids.map(() => '?').join(',')}) ORDER BY at, id`, ids)
    : [[]]
  const iso = (d) => (d ? new Date(d).toISOString() : null)
  return {
    enquiries: enquiries.map((e) => ({
      id: e.id, reference: e.reference, kind: e.kind, name: e.name, email: e.email, phone: e.phone, company: e.company,
      interest: e.interest, message: e.message, status: e.status, handledBy: e.handled_by, handledAt: iso(e.handled_at),
      note: e.note, createdAt: iso(e.created_at),
    })),
    grievances: grievances.map((g) => ({
      id: g.id, reference: g.reference, name: g.name, email: g.email, phone: g.phone, category: g.category, subject: g.subject,
      message: g.message, relatedRef: g.related_ref, status: g.status, assignedTo: g.assigned_to, resolvedAt: iso(g.resolved_at),
      createdAt: iso(g.created_at),
      updates: updates.filter((u) => u.grievance_id === g.id).map((u) => ({ at: iso(u.at), authorId: u.author_id, text: u.text, public: !!u.is_public })),
    })),
  }
}

export async function updateEnquiry({ auth, id, status, note }) {
  assertStaff(auth)
  const s = oneOf(status, 'status', ['new', 'contacted', 'closed'])
  const n = clean(note, 'Note', { max: 2000, optional: true })
  const [res] = await pool.execute(
    `UPDATE enquiries SET status = ?, note = COALESCE(?, note), handled_by = ?, handled_at = ? WHERE id = ?`,
    [s, n, auth.userId, toDbDateTime(new Date()), String(id)])
  if (!res.affectedRows) throw fail(404, 'not_found', 'No such enquiry')
  const conn = await pool.getConnection()
  try { await writeAudit(conn, { actorId: auth.userId, action: 'enquiry.update', target: String(id), detail: `Marked ${s}` }) } finally { conn.release() }
  return { ok: true }
}

/** Move a grievance along and, optionally, say something to the person. A
 *  `public` reply shows on the tracking page; an internal note does not. */
export async function updateGrievance({ auth, id, status, reply, isPublic = true }) {
  assertStaff(auth)
  const s = oneOf(status, 'status', ['open', 'in_review', 'resolved', 'closed'])
  const text = clean(reply, 'Reply', { max: 3000, optional: true })
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[g]] = await conn.query('SELECT id, reference, email FROM grievances WHERE id = ? FOR UPDATE', [String(id)])
    if (!g) throw fail(404, 'not_found', 'No such grievance')
    const now = toDbDateTime(new Date())
    await conn.execute(
      `UPDATE grievances SET status = ?, assigned_to = ?, resolved_at = ? WHERE id = ?`,
      [s, auth.userId, s === 'resolved' || s === 'closed' ? now : null, g.id])
    await conn.execute(
      `INSERT INTO grievance_updates (id, grievance_id, at, author_id, text, is_public) VALUES (?, ?, ?, ?, ?, ?)`,
      [newId('gru'), g.id, now, auth.userId, text ?? `Status changed to ${s.replace('_', ' ')}.`, isPublic === false ? 0 : 1])
    await writeAudit(conn, { actorId: auth.userId, action: 'grievance.update', target: g.reference, detail: `Status ${s}` })
    await conn.commit()
    if (text && isPublic !== false) {
      await acknowledge(g.email, `Update on grievance ${g.reference}`, `${text}\n\nCheck the full history on our Grievance page with your reference ${g.reference}.`)
    }
    return { ok: true }
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}
