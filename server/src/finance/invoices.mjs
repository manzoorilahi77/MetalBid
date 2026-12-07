/* ---------------------------------------------------------------------------
   Invoices, issued by the server (FB-053).

   The client used to build the number from its own row count and send its own
   tax; two sessions collided on the unique number and an altered request could
   put any amount on a statutory document. Now:

     · the number comes from `invoice_sequences`, bumped in the same transaction
       as the invoice, so the series has no gaps and cannot collide
     · the amounts come from the delivery order and the tax module; whatever the
       caller sends for them is ignored
     · one live invoice per delivery order and kind (unique key), a commission
       receipt per confirmed settlement
     · an issued invoice is never edited: it is cancelled, or reissued (the old
       one is kept, marked superseded, and the new one points at it)
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { hasRole, ADMIN_ROLES } from '../auth/roles.mjs'
import { newId, notifyUser, writeAudit } from '../lib/records.mjs'
import { readSetting, DEFAULT_FINANCE_CONFIG } from '../services/settings.mjs'
import { computeTax, resolveRates, stateOfGstin, financialYear } from './tax.mjs'
import { oneOf, id as idField, str, invalid } from '../http/validate.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code, expected: true })
const SERIES = { buyer_invoice: 'INV', commission_receipt: 'RCP' }
const FIRST_NUMBER = 1001

const assertMayIssue = (auth) => {
  if (!hasRole(auth.role, ['finance_admin', ...ADMIN_ROLES])) throw fail(403, 'forbidden', 'Your role cannot issue invoices')
}

const toDto = (i) => ({
  id: i.id, number: i.number, kind: i.kind, partyId: i.party_id, catalogueId: i.catalogue_id,
  lotId: i.lot_id ?? undefined, doId: i.do_id ?? undefined, issuedAt: new Date(i.issued_at).toISOString(),
  issuedBy: i.issued_by, taxable: Number(i.taxable), gst: Number(i.gst), cgst: Number(i.cgst),
  sgst: Number(i.sgst), igst: Number(i.igst), tcs: Number(i.tcs), total: Number(i.total),
  status: i.status, supersedesId: i.supersedes_id ?? undefined, note: i.note ?? undefined,
  taxBasis: i.tax_basis ?? undefined, hsn: i.hsn ?? undefined, reverseCharge: !!i.reverse_charge,
})

/** Take the next number in a series. Runs inside the caller's transaction, so a
 *  failed invoice gives its number back and the series stays gapless. */
async function nextNumber(conn, kind, now) {
  const series = SERIES[kind]
  const fy = financialYear(now)
  /* One statement takes the row lock and bumps it, so two sessions queue up
     instead of both reading the same value (or deadlocking on a shared-then-
     exclusive upgrade). The first number of a year is FIRST_NUMBER. */
  await conn.query(
    'INSERT INTO invoice_sequences (series, fy, last_no) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE last_no = last_no + 1',
    [series, fy, FIRST_NUMBER])
  const [[row]] = await conn.query('SELECT last_no FROM invoice_sequences WHERE series = ? AND fy = ?', [series, fy])
  return `FB/${series}/${fy}/${Number(row.last_no)}`
}

/** What a document is for, worked out from the records, never from the request. */
async function basisFor(conn, { kind, doId, catalogueId, partyId }, config, now) {
  if (kind === 'buyer_invoice') {
    const [[d]] = await conn.query('SELECT * FROM delivery_orders WHERE id = ? FOR UPDATE', [doId])
    if (!d) throw fail(404, 'not_found', 'No such delivery order')
    const [[lot]] = await conn.query('SELECT category, seller_id FROM lots WHERE id = ?', [d.lot_id])
    const [[buyer]] = await conn.query('SELECT gstin FROM users WHERE id = ?', [d.buyer_id])
    const [[seller]] = lot?.seller_id ? await conn.query('SELECT gstin FROM users WHERE id = ?', [lot.seller_id]) : [[null]]
    const rates = await resolveRates({ category: lot?.category, config: config, on: now, conn })
    const calc = computeTax({
      taxable: Number(d.material_value), gstRate: rates.gstRate, tcsRate: rates.tcsRate,
      sellerState: stateOfGstin(seller?.gstin), buyerState: stateOfGstin(buyer?.gstin), reverseCharge: rates.reverseCharge,
    })
    /* The order's own tax columns are what the buyer was told to pay. When they
       are set they win; the calculator then only supplies the CGST/SGST/IGST
       split. When both are empty (an order made before tax was computed) the
       calculated tax is written back, provided nothing has been paid yet. */
    const stored = Number(d.gst_amount) + Number(d.tcs_amount)
    let gst = calc.gst, tcs = calc.tcs, parts = { cgst: calc.cgst, sgst: calc.sgst, igst: calc.igst }
    if (stored > 0) {
      gst = Number(d.gst_amount); tcs = Number(d.tcs_amount)
      const reshaped = computeTax({
        taxable: Number(d.material_value), gstRate: Number(d.material_value) ? (gst / Number(d.material_value)) * 100 : 0,
        tcsRate: 0, sellerState: stateOfGstin(seller?.gstin), buyerState: stateOfGstin(buyer?.gstin),
      })
      parts = { cgst: reshaped.cgst, sgst: reshaped.sgst, igst: reshaped.igst }
    } else if (Number(d.paid_amount) === 0 && (calc.gst > 0 || calc.tcs > 0)) {
      await conn.query('UPDATE delivery_orders SET gst_amount = ?, tcs_amount = ? WHERE id = ?', [calc.gst, calc.tcs, d.id])
    }
    return {
      partyId: d.buyer_id, catalogueId: d.catalogue_id, lotId: d.lot_id, doId: d.id,
      taxable: Number(d.material_value), gst, tcs, ...parts,
      taxBasis: stored > 0 ? 'order' : rates.basis, hsn: rates.hsn, reverseCharge: rates.reverseCharge,
    }
  }
  /* commission_receipt: only for a settlement Finance has confirmed. */
  const [[s]] = await conn.query(
    `SELECT amount FROM commission_settlements WHERE catalogue_id = ? AND seller_id = ? AND status = 'confirmed' LIMIT 1`,
    [catalogueId, partyId])
  if (!s) throw fail(409, 'settlement_not_confirmed', 'There is no confirmed commission settlement to receipt')
  return {
    partyId, catalogueId, lotId: null, doId: null, taxable: Number(s.amount), gst: 0, tcs: 0,
    cgst: 0, sgst: 0, igst: 0, taxBasis: 'none', hsn: null, reverseCharge: false,
  }
}

async function insertInvoice(conn, { id, number, kind, basis, now, auth, note, supersedesId = null }) {
  const total = basis.taxable + basis.gst + basis.tcs
  await conn.execute(
    `INSERT INTO invoices (id, number, kind, party_id, catalogue_id, lot_id, do_id, issued_at, issued_by,
                           taxable, gst, cgst, sgst, igst, tcs, total, status, supersedes_id, note,
                           tax_basis, hsn, reverse_charge)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?, ?, ?, ?)`,
    [id, number, kind, basis.partyId, basis.catalogueId, basis.lotId, basis.doId, toDbDateTime(now), auth.userId,
     basis.taxable, basis.gst, basis.cgst, basis.sgst, basis.igst, basis.tcs, Math.round(total * 100) / 100,
     supersedesId, note, basis.taxBasis, basis.hsn, basis.reverseCharge ? 1 : 0])
}

const noteOf = (value) => str(value, 'Note', { max: 500, optional: true })

export async function issueInvoice({ auth, clientId, kind, doId, catalogueId, partyId, note }) {
  assertMayIssue(auth)
  kind = oneOf(kind, 'kind', Object.keys(SERIES))
  const wantId = clientId ? idField(clientId, 'id') : null
  if (kind === 'buyer_invoice') doId = idField(doId, 'doId')
  else { catalogueId = idField(catalogueId, 'catalogueId'); partyId = idField(partyId, 'partyId') }

  const config = { ...DEFAULT_FINANCE_CONFIG, ...((await readSetting('financeConfig')) ?? {}) }
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    if (wantId) {
      const [[again]] = await conn.query('SELECT * FROM invoices WHERE id = ?', [wantId])
      if (again) { await conn.rollback(); return toDto(again) }     // a retried request is not a second invoice
    }
    const now = new Date()
    const basis = await basisFor(conn, { kind, doId, catalogueId, partyId }, config, now)
    const [[live]] = kind === 'buyer_invoice'
      ? await conn.query(`SELECT id FROM invoices WHERE do_id = ? AND kind = ? AND status = 'issued' LIMIT 1`, [basis.doId, kind])
      : await conn.query(`SELECT id FROM invoices WHERE catalogue_id = ? AND party_id = ? AND kind = ? AND status = 'issued' LIMIT 1`,
        [basis.catalogueId, basis.partyId, kind])
    if (live) throw fail(409, 'invoice_exists', 'A live invoice already exists for this order')

    const id = wantId ?? newId('inv')
    const number = await nextNumber(conn, kind, now)
    await insertInvoice(conn, { id, number, kind, basis, now, auth, note: noteOf(note) })
    await writeAudit(conn, { actorId: auth.userId, action: 'invoice.issue', target: number,
      detail: `${kind === 'buyer_invoice' ? 'Buyer invoice' : 'Commission receipt'} ${number} for ₹${(basis.taxable + basis.gst + basis.tcs).toFixed(2)} (${basis.taxBasis})` })
    await notifyUser(conn, basis.partyId, 'system',
      kind === 'buyer_invoice' ? 'Invoice issued' : 'Commission receipt issued',
      `${number} — ₹${(basis.taxable + basis.gst + basis.tcs).toLocaleString('en-IN')}.`,
      kind === 'buyer_invoice' ? '/buyer/auction-status' : '/seller/settlement')
    const [[row]] = await conn.query('SELECT * FROM invoices WHERE id = ?', [id])
    await conn.commit()
    return toDto(row)
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    if (err.code === 'ER_DUP_ENTRY') throw fail(409, 'invoice_exists', 'A live invoice already exists for this order')
    throw err
  } finally { conn.release() }
}

export async function cancelInvoice({ auth, id, note }) {
  assertMayIssue(auth)
  id = idField(id, 'id')
  const why = (noteOf(note) ?? '').trim()
  if (why.length < 5) throw invalid('Say why the invoice is being cancelled')
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[inv]] = await conn.query('SELECT * FROM invoices WHERE id = ? FOR UPDATE', [id])
    if (!inv) throw fail(404, 'not_found', 'No such invoice')
    if (inv.status !== 'issued') throw fail(409, 'invoice_not_live', `This invoice is already ${inv.status}`)
    await conn.execute(`UPDATE invoices SET status = 'cancelled', note = ? WHERE id = ?`, [why, id])
    await writeAudit(conn, { actorId: auth.userId, action: 'invoice.cancel', target: inv.number, detail: why, severity: 'warning' })
    await notifyUser(conn, inv.party_id, 'system', 'Invoice cancelled', `${inv.number} was cancelled: ${why}`, null)
    await conn.commit()
    const [[row]] = await pool.query('SELECT * FROM invoices WHERE id = ?', [id])
    return toDto(row)
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}

export async function reissueInvoice({ auth, id, clientId, note }) {
  assertMayIssue(auth)
  id = idField(id, 'id')
  const wantId = clientId ? idField(clientId, 'id') : null
  const why = (noteOf(note) ?? '').trim()
  if (why.length < 5) throw invalid('Say why the invoice is being reissued')
  const config = { ...DEFAULT_FINANCE_CONFIG, ...((await readSetting('financeConfig')) ?? {}) }
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[inv]] = await conn.query('SELECT * FROM invoices WHERE id = ? FOR UPDATE', [id])
    if (!inv) throw fail(404, 'not_found', 'No such invoice')
    if (inv.status !== 'issued') throw fail(409, 'invoice_not_live', `This invoice is already ${inv.status}`)
    if (wantId) {
      const [[again]] = await conn.query('SELECT * FROM invoices WHERE id = ?', [wantId])
      if (again) { await conn.rollback(); return toDto(again) }
    }
    const now = new Date()
    await conn.execute(`UPDATE invoices SET status = 'superseded' WHERE id = ?`, [id])
    const basis = await basisFor(conn,
      { kind: inv.kind, doId: inv.do_id, catalogueId: inv.catalogue_id, partyId: inv.party_id }, config, now)
    const newIdValue = wantId ?? newId('inv')
    const number = await nextNumber(conn, inv.kind, now)
    await insertInvoice(conn, { id: newIdValue, number, kind: inv.kind, basis, now, auth, note: why, supersedesId: id })
    await writeAudit(conn, { actorId: auth.userId, action: 'invoice.reissue', target: number,
      detail: `${number} replaces ${inv.number}: ${why}`, severity: 'warning' })
    await notifyUser(conn, inv.party_id, 'system', 'Invoice reissued', `${number} replaces ${inv.number}.`, null)
    const [[row]] = await conn.query('SELECT * FROM invoices WHERE id = ?', [newIdValue])
    await conn.commit()
    return toDto(row)
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}

export { toDto as invoiceDto }
