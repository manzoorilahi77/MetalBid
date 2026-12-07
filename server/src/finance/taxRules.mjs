/* ---------------------------------------------------------------------------
   Tax rules as data (decision D3).

   A Chartered Accountant supplies the rates; an administrator enters them here.
   A rule is never edited in place: a new row with a later effective date
   supersedes it, and an old row is ended by giving it an end date. That keeps
   "what rate applied on this date" answerable for any invoice.
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { newId, writeAudit } from '../lib/records.mjs'
import { str, invalid } from '../http/validate.mjs'

const rate = (value, field) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw invalid(`${field} must be a number between 0 and 100`)
  }
  return Math.round(value * 100) / 100
}
const day = (value, field, { optional = false } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (optional) return null
    throw invalid(`${field} is required`)
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
    throw invalid(`${field} must be a date like 2026-04-01`)
  }
  return value
}

export async function listTaxRules() {
  const [rows] = await pool.query(
    `SELECT id, category, hsn, gst_rate, tcs_rate, reverse_charge, effective_from, effective_to, note, created_by, created_at
       FROM tax_rules ORDER BY effective_from DESC, created_at DESC`)
  return rows.map((r) => ({
    id: r.id, category: r.category ?? null, hsn: r.hsn ?? null, gstRate: Number(r.gst_rate), tcsRate: Number(r.tcs_rate),
    reverseCharge: !!r.reverse_charge, effectiveFrom: new Date(r.effective_from).toISOString().slice(0, 10),
    effectiveTo: r.effective_to ? new Date(r.effective_to).toISOString().slice(0, 10) : null,
    note: r.note ?? null, createdBy: r.created_by, createdAt: new Date(r.created_at).toISOString(),
  }))
}

/** Add a rule, or end one (`endId` + `effectiveTo`). */
export async function saveTaxRule({ auth, rule }) {
  const body = rule && typeof rule === 'object' ? rule : {}
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    if (body.endId) {
      const to = day(body.effectiveTo, 'effectiveTo')
      const [res] = await conn.execute('UPDATE tax_rules SET effective_to = ? WHERE id = ? AND effective_to IS NULL', [to, String(body.endId)])
      if (!res.affectedRows) throw invalid('That rule does not exist or already has an end date')
      await writeAudit(conn, { actorId: auth.userId, action: 'tax_rule.end', target: String(body.endId), detail: `Ended on ${to}`, severity: 'warning' })
      await conn.commit()
      return { ok: true }
    }
    const row = {
      id: newId('tax'),
      category: str(body.category, 'category', { max: 48, optional: true }),
      hsn: str(body.hsn, 'hsn', { max: 12, optional: true }),
      gst: rate(body.gstRate, 'gstRate'),
      tcs: rate(body.tcsRate ?? 0, 'tcsRate'),
      rcm: body.reverseCharge === true ? 1 : 0,
      from: day(body.effectiveFrom, 'effectiveFrom'),
      to: day(body.effectiveTo, 'effectiveTo', { optional: true }),
      note: str(body.note, 'note', { max: 255, optional: true }),
    }
    if (row.hsn && !/^\d{4,8}$/.test(row.hsn)) throw invalid('hsn must be 4 to 8 digits')
    if (row.to && row.to < row.from) throw invalid('effectiveTo cannot be before effectiveFrom')
    await conn.execute(
      `INSERT INTO tax_rules (id, category, hsn, gst_rate, tcs_rate, reverse_charge, effective_from, effective_to, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.category, row.hsn, row.gst, row.tcs, row.rcm, row.from, row.to, row.note, auth.userId, toDbDateTime(new Date())])
    await writeAudit(conn, { actorId: auth.userId, action: 'tax_rule.add', target: row.id,
      detail: `${row.category ?? 'all categories'}: GST ${row.gst}%, TCS ${row.tcs}% from ${row.from}`, severity: 'warning' })
    await conn.commit()
    return { ok: true, id: row.id }
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}
