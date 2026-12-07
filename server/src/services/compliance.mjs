/* ---------------------------------------------------------------------------
   Data retention and data-subject requests (D10).

   WHAT IS AND IS NOT DECIDED HERE. The retention PERIODS are a legal question
   (tax and accounting law set minimums; the DPDP Act sets purpose limits), so
   none is invented: a class starts with no period and status 'unconfirmed',
   and an administrator records a period only when counsel has given one.

   Even then, two protections are fixed in code and cannot be configured away:
     · classes that hold financial or legally significant records (invoices,
       payments, ledgers, auctions, bids, audit logs) can be retained or
       archived, never deleted or anonymised by this code
     · nothing is acted on while a class is unconfirmed

   `retentionReport` says what WOULD fall due. `runRetention` can act only on
   the short-lived technical classes (one-time codes, sign-in attempt logs,
   expired sessions), and only when their period has been confirmed.
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { hasRole, ADMIN_ROLES } from '../auth/roles.mjs'
import { revokeAllForUser } from '../auth/sessions.mjs'
import { invalidateUser, invalidateSessions } from '../auth/middleware.mjs'
import { newId, writeAudit, notifyRoles } from '../lib/records.mjs'
import { readSetting } from './settings.mjs'
import { oneOf, str, invalid } from '../http/validate.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code, expected: true })
const assertAdmin = (auth) => {
  if (!auth || !hasRole(auth.role, ADMIN_ROLES)) throw fail(403, 'forbidden', 'Only an administrator can do this')
}

/** `legal`: financial or legally significant; never deleted by this code.
 *  `table`/`col`: how the class is counted for the report, where it can be. */
export const DATA_CLASSES = {
  user_accounts:     { label: 'User accounts and profiles', legal: false, table: 'users', col: 'joined_at' },
  kyc_documents:     { label: 'KYC documents', legal: false, table: 'uploads', col: 'uploaded_at', where: "kind = 'kyc'" },
  auction_records:   { label: 'Auction records (lots, catalogues)', legal: true, table: 'lots', col: 'ends_at' },
  bid_history:       { label: 'Bid history', legal: true, table: 'bids', col: 'at' },
  invoices:          { label: 'Invoices', legal: true, table: 'invoices', col: 'issued_at' },
  payment_records:   { label: 'Payment records (deposits, withdrawals, refunds)', legal: true, table: 'deposit_claims', col: 'created_at' },
  financial_ledgers: { label: 'Wallet and EMD ledgers', legal: true, table: 'wallet_ledger', col: 'at' },
  audit_logs:        { label: 'Audit log', legal: true, table: 'audit_events', col: 'at' },
  support_records:   { label: 'Enquiries and grievances', legal: false, table: 'grievances', col: 'created_at' },
  otp_challenges:    { label: 'One-time codes (technical)', legal: false, technical: true, table: 'otp_challenges', col: 'created_at' },
  login_attempts:    { label: 'Sign-in attempt log (technical)', legal: false, technical: true, table: 'login_attempts', col: 'at' },
  sessions:          { label: 'Expired sessions (technical)', legal: false, technical: true, table: 'sessions', col: 'issued_at' },
}
const ACTIONS = ['retain', 'archive', 'anonymise', 'delete']

/* ------------------------------ public contact ------------------------------ */

export async function getPublicContact() {
  const v = (await readSetting('publicContact')) ?? {}
  return {
    grievanceOfficer: v.grievanceOfficer ?? null, supportEmail: v.supportEmail ?? null,
    supportPhone: v.supportPhone ?? null, registeredAddress: v.registeredAddress ?? null,
  }
}

/* ------------------------------ retention policy ------------------------------ */

export async function listRetention() {
  const [rows] = await pool.query('SELECT data_class, retention_days, action, status, note, updated_by, updated_at FROM retention_policies')
  const byClass = new Map(rows.map((r) => [r.data_class, r]))
  return Object.entries(DATA_CLASSES).map(([key, def]) => {
    const r = byClass.get(key)
    return {
      dataClass: key, label: def.label, legal: def.legal, technical: !!def.technical,
      retentionDays: r?.retention_days ?? null, action: r?.action ?? 'retain', status: r?.status ?? 'unconfirmed',
      note: r?.note ?? null, updatedBy: r?.updated_by ?? null, updatedAt: r?.updated_at ? new Date(r.updated_at).toISOString() : null,
    }
  })
}

export async function saveRetention({ auth, dataClass, retentionDays, action, status, note }) {
  assertAdmin(auth)
  const def = DATA_CLASSES[dataClass]
  if (!def) throw invalid('Unknown data class')
  const act = oneOf(action ?? 'retain', 'action', ACTIONS)
  const st = oneOf(status ?? 'unconfirmed', 'status', ['unconfirmed', 'confirmed'])
  if (def.legal && (act === 'delete' || act === 'anonymise')) {
    throw fail(409, 'legal_hold', 'Financial and legally significant records cannot be deleted or anonymised by the platform')
  }
  let days = null
  if (retentionDays !== null && retentionDays !== undefined && retentionDays !== '') {
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 36_500) throw invalid('retentionDays must be a whole number of days between 1 and 36500')
    days = retentionDays
  }
  const why = str(note, 'Note', { max: 500, optional: true })
  if (st === 'confirmed' && (days === null || !why || why.length < 10)) {
    throw invalid('Confirming a period needs the number of days and a note saying who confirmed it (at least 10 characters)')
  }
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.execute(
      `INSERT INTO retention_policies (data_class, retention_days, action, status, note, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE retention_days = VALUES(retention_days), action = VALUES(action), status = VALUES(status),
                               note = VALUES(note), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
      [dataClass, days, act, st, why, auth.userId, toDbDateTime(new Date())])
    await writeAudit(conn, { actorId: auth.userId, action: 'retention.set', target: dataClass, severity: 'warning',
      detail: `days=${days} action=${act} status=${st}${why ? ` note=${why}` : ''}` })
    await conn.commit()
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
  return { ok: true }
}

/** What would fall due under the configured periods. Nothing is changed. */
export async function retentionReport({ auth }) {
  assertAdmin(auth)
  const out = []
  for (const p of await listRetention()) {
    const def = DATA_CLASSES[p.dataClass]
    let due = null
    if (p.retentionDays !== null) {
      const cutoff = toDbDateTime(new Date(Date.now() - p.retentionDays * 86_400_000))
      const [[row]] = await pool.query(
        `SELECT COUNT(*) AS n FROM ${def.table} WHERE ${def.col} < ?${def.where ? ` AND ${def.where}` : ''}`, [cutoff])
      due = Number(row.n)
    }
    out.push({ ...p, due, willAct: p.status === 'confirmed' && !!def.technical && p.action === 'delete' && due !== null })
  }
  return out
}

/** Act on the technical classes whose period is confirmed. Everything else is
 *  reported as held. `dryRun` (the default) changes nothing. */
export async function runRetention({ auth, dryRun = true }) {
  assertAdmin(auth)
  const results = []
  for (const p of await listRetention()) {
    const def = DATA_CLASSES[p.dataClass]
    if (!(def.technical && p.status === 'confirmed' && p.action === 'delete' && p.retentionDays !== null)) {
      results.push({ dataClass: p.dataClass, acted: false, reason: def.legal ? 'legal hold' : p.status !== 'confirmed' ? 'period not confirmed' : 'not a technical class' })
      continue
    }
    const cutoff = toDbDateTime(new Date(Date.now() - p.retentionDays * 86_400_000))
    const cond = p.dataClass === 'sessions'
      ? `(expires_at < ? OR revoked_at IS NOT NULL) AND ${def.col} < ?` : `${def.col} < ?`
    const params = p.dataClass === 'sessions' ? [toDbDateTime(new Date()), cutoff] : [cutoff]
    if (dryRun) {
      const [[row]] = await pool.query(`SELECT COUNT(*) AS n FROM ${def.table} WHERE ${cond}`, params)
      results.push({ dataClass: p.dataClass, acted: false, wouldRemove: Number(row.n) })
    } else {
      const [res] = await pool.execute(`DELETE FROM ${def.table} WHERE ${cond}`, params)
      results.push({ dataClass: p.dataClass, acted: true, removed: res.affectedRows })
    }
  }
  if (!dryRun) {
    const conn = await pool.getConnection()
    try { await writeAudit(conn, { actorId: auth.userId, action: 'retention.run', target: 'technical', detail: JSON.stringify(results).slice(0, 2000), severity: 'warning' }) } finally { conn.release() }
  }
  return { dryRun, results }
}

/* ------------------------------- data requests ------------------------------- */

export async function fileDataRequest({ auth, kind, reason }) {
  if (!auth) throw fail(401, 'unauthenticated', 'Sign in to continue')
  const k = oneOf(kind, 'kind', ['export', 'erasure'])
  const why = str(reason, 'Reason', { max: 500, optional: true })
  const [[open]] = await pool.query(
    `SELECT id FROM data_requests WHERE user_id = ? AND kind = ? AND status = 'open' LIMIT 1`, [auth.userId, k])
  if (open) throw fail(409, 'request_exists', 'You already have an open request of this kind')
  const id = newId('dsr')
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.execute(
      `INSERT INTO data_requests (id, user_id, kind, status, reason, created_at) VALUES (?, ?, ?, 'open', ?, ?)`,
      [id, auth.userId, k, why, toDbDateTime(new Date())])
    await notifyRoles(conn, ['sub_admin'], 'system', `Data ${k} request`, `${auth.userId} filed a data ${k} request.`, '/admin/compliance')
    await conn.commit()
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
  return { ok: true, id }
}

export async function listDataRequests({ auth }) {
  if (!auth) throw fail(401, 'unauthenticated', 'Sign in to continue')
  const staff = hasRole(auth.role, ADMIN_ROLES)
  const [rows] = await pool.query(
    `SELECT d.id, d.user_id, d.kind, d.status, d.reason, d.outcome, d.decided_by, d.decided_at, d.created_at, u.name, u.firm
       FROM data_requests d JOIN users u ON u.id = d.user_id
      ${staff ? '' : 'WHERE d.user_id = ?'} ORDER BY d.created_at DESC LIMIT 500`, staff ? [] : [auth.userId])
  return rows.map((r) => ({
    id: r.id, userId: r.user_id, who: staff ? `${r.name}${r.firm ? ` (${r.firm})` : ''}` : undefined, kind: r.kind, status: r.status,
    reason: r.reason, outcome: r.outcome, decidedBy: r.decided_by,
    decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null, createdAt: new Date(r.created_at).toISOString(),
  }))
}

/** A person's own data, as they could read it themselves. Secrets (the password
 *  hash, token versions) and other people's records are not in it. */
export async function exportMyData({ auth }) {
  if (!auth) throw fail(401, 'unauthenticated', 'Sign in to continue')
  const id = auth.userId
  const q = async (sql, params = [id]) => (await pool.query(sql, params))[0]
  const [profile] = await q(
    `SELECT id, name, firm, phone, email, role, status, kyc_status, standing, city, gstin, pan, bidder_id, joined_at, email_verified_at
       FROM users WHERE id = ?`)
  return {
    generatedAt: new Date().toISOString(),
    profile: profile ?? null,
    termsAcceptances: await q('SELECT terms_version, accepted_at FROM terms_acceptances WHERE user_id = ?'),
    bids: await q('SELECT lot_id, rate, at, type, status FROM bids WHERE bidder_id = ? ORDER BY at'),
    walletLedger: await q('SELECT at, type, amount, note FROM wallet_ledger WHERE user_id = ? ORDER BY at'),
    notifications: await q('SELECT at, kind, title, body FROM notifications WHERE user_id = ? ORDER BY at DESC LIMIT 1000'),
    depositClaims: await q('SELECT amount, status, created_at FROM deposit_claims WHERE user_id = ?'),
    uploads: await q(`SELECT kind, filename, uploaded_at FROM uploads WHERE uploaded_by = ? AND deleted_at IS NULL`),
    invoices: await q('SELECT number, kind, taxable, gst, tcs, total, status, issued_at FROM invoices WHERE party_id = ?'),
  }
}

/** Decide a request. An approved erasure removes what the law allows: the
 *  profile's personal fields and the account's ability to sign in. Anything tied
 *  to a financial or legal record stays, and the outcome says so. */
export async function decideDataRequest({ auth, id, decision, note }) {
  assertAdmin(auth)
  const d = oneOf(decision, 'decision', ['fulfilled', 'declined'])
  const text = str(note, 'Outcome', { max: 1000, optional: true })
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[r]] = await conn.query('SELECT id, user_id, kind, status FROM data_requests WHERE id = ? FOR UPDATE', [String(id)])
    if (!r) throw fail(404, 'not_found', 'No such request')
    if (r.status !== 'open') throw fail(409, 'already_decided', 'That request has already been decided')
    let outcome = text
    if (d === 'fulfilled' && r.kind === 'erasure') {
      const [[held]] = await conn.query(
        `SELECT (SELECT COUNT(*) FROM invoices WHERE party_id = ?) AS inv,
                (SELECT COUNT(*) FROM delivery_orders WHERE buyer_id = ?) AS dos,
                (SELECT COUNT(*) FROM wallet_ledger WHERE user_id = ?) AS ledger,
                (SELECT COUNT(*) FROM bids WHERE bidder_id = ?) AS bids`, [r.user_id, r.user_id, r.user_id, r.user_id])
      const retained = Object.entries({ invoices: held.inv, orders: held.dos, ledger: held.ledger, bids: held.bids })
        .filter(([, n]) => Number(n) > 0).map(([k]) => k)
      await conn.execute(
        `UPDATE users SET name = 'Removed user', phone = NULL, email = NULL, login_email = NULL, firm = NULL, city = NULL,
                gstin = NULL, pan = NULL, password_hash = NULL, status = 'closed', token_version = token_version + 1 WHERE id = ?`,
        [r.user_id])
      await conn.execute('DELETE FROM otp_challenges WHERE user_id = ?', [r.user_id])
      outcome = `${text ? `${text} ` : ''}Personal details removed and sign-in closed.${retained.length ? ` Kept under legal hold: ${retained.join(', ')}.` : ''}`
      invalidateUser(r.user_id)
    }
    await conn.execute(
      `UPDATE data_requests SET status = ?, outcome = ?, decided_by = ?, decided_at = ? WHERE id = ?`,
      [d, outcome, auth.userId, toDbDateTime(new Date()), r.id])
    await writeAudit(conn, { actorId: auth.userId, action: `data_request.${d}`, target: r.user_id, severity: 'warning', detail: `${r.kind}: ${outcome ?? ''}`.slice(0, 1000) })
    await conn.commit()
    if (d === 'fulfilled' && r.kind === 'erasure') { await revokeAllForUser(r.user_id, 'erased'); invalidateSessions() }
    return { ok: true, outcome }
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}
