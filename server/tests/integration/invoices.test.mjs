/* ---------------------------------------------------------------------------
   Phase P6 — server-authoritative tax and invoices (FB-017, FB-053).
   Unit tests for the calculator first, then the real service against the
   disposable database.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import { computeTax, financialYear, stateOfGstin } from '../../src/finance/tax.mjs'
import { issueInvoice, cancelInvoice, reissueInvoice } from '../../src/finance/invoices.mjs'
import { saveTaxRule, listTaxRules } from '../../src/finance/taxRules.mjs'
import { authorizeOps } from '../../src/persistence/policy.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

const FIN = { userId: ids.users.finance, role: 'finance_admin' }
const ADMIN = { userId: ids.users.subAdmin, role: 'sub_admin' }
const one = async (sql, params = []) => {
  const row = (await pool.query(sql, params))[0][0]
  if (row && row.n !== undefined) row.n = Number(row.n)
  return row
}
const code = (c, status) => (err) => {
  assert.equal(err.code, c, `expected ${c}, got ${err.code}: ${err.message}`)
  if (status) assert.equal(err.status, status)
  return true
}
const FY = financialYear(new Date())

/* ================================ the calculator ================================ */

test('FB-017 — same state splits GST into CGST and SGST; the odd paisa goes to SGST', () => {
  const t = computeTax({ taxable: 100_000.01, gstRate: 18, tcsRate: 0, sellerState: '29', buyerState: '29' })
  assert.equal(t.split, 'intra')
  assert.equal(t.igst, 0)
  assert.equal(Math.round((t.cgst + t.sgst) * 100), Math.round(t.gst * 100), 'the parts add up to the whole')
  assert.ok(t.sgst >= t.cgst)
})

test('FB-017 — different states charge IGST only', () => {
  const t = computeTax({ taxable: 500_000, gstRate: 18, tcsRate: 1, sellerState: '29', buyerState: '33' })
  assert.deepEqual([t.cgst, t.sgst, t.igst, t.gst, t.tcs, t.total], [0, 0, 90_000, 90_000, 5_000, 595_000])
  assert.equal(t.split, 'inter')
})

test('FB-017 — an unknown state shows GST as one line', () => {
  const t = computeTax({ taxable: 200_000, gstRate: 18, tcsRate: 0, sellerState: null, buyerState: '29' })
  assert.deepEqual([t.cgst, t.sgst, t.igst, t.gst, t.split], [0, 0, 0, 36_000, 'none'])
})

test('FB-017 — paise precision: no floating-point crumbs, total equals taxable + gst + tcs', () => {
  for (const taxable of [0.1, 0.2, 1234567.89, 99999.99, 3_650_000.5]) {
    const t = computeTax({ taxable, gstRate: 18, tcsRate: 1, sellerState: '29', buyerState: '29' })
    const sum = Math.round(t.taxable * 100) + Math.round(t.gst * 100) + Math.round(t.tcs * 100)
    assert.equal(Math.round(t.total * 100), sum, String(taxable))
    assert.equal(Math.round(t.cgst * 100) + Math.round(t.sgst * 100), Math.round(t.gst * 100), String(taxable))
  }
})

test('FB-017 — reverse charge: GST is reported but not added to what the buyer is invoiced', () => {
  const t = computeTax({ taxable: 100_000, gstRate: 18, tcsRate: 0, sellerState: '29', buyerState: '29', reverseCharge: true })
  assert.equal(t.gst, 0)
  assert.equal(t.gstDueByBuyer, 18_000)
  assert.equal(t.total, 100_000)
})

test('FB-017 — financial year runs April to March in India Standard Time', () => {
  assert.equal(financialYear(new Date('2027-03-31T10:00:00Z')), '26')
  assert.equal(financialYear(new Date('2027-03-31T19:00:00Z')), '27', '00:30 IST on 1 April is the new year')
  assert.equal(financialYear(new Date('2026-12-06T10:00:00Z')), '26')
  assert.equal(financialYear(new Date('2027-04-01T10:00:00Z')), '27')
  assert.equal(stateOfGstin('29AAPFU0939F1Z5'), '29')
  assert.equal(stateOfGstin(null), null)
})

/* ================================== issuing ================================== */

async function mkOrder(id, { buyer = ids.users.buyerRich, value = 300_000, gst = 54_000, tcs = 3_000, paid = 0, lot = ids.lots.fwdSold, cat = ids.catalogues.liveForward } = {}) {
  await pool.query(
    `INSERT INTO delivery_orders (id, lot_id, catalogue_id, buyer_id, stage, h1_rate, awarded_qty, uom, material_value,
       gst_amount, tcs_amount, paid_amount, created_at) VALUES (?, ?, ?, ?, 'payment_pending', 30000, 10, 'MT', ?, ?, ?, ?, ?)`,
    [id, lot, cat, buyer, value, gst, tcs, paid, toDbDateTime(new Date())])
}
const issue = (doId, extra = {}) => issueInvoice({ auth: FIN, kind: 'buyer_invoice', doId, ...extra })

test('FB-053 — the server numbers the invoice and takes the amounts from the order, ignoring what the caller sends', async () => {
  await mkOrder('do-1')
  const inv = await issue('do-1', { taxable: 1, gst: 1, tcs: 99_999_999, number: 'FB/INV/26/1' })
  assert.equal(inv.number, `FB/INV/${FY}/1001`)
  assert.deepEqual([inv.taxable, inv.gst, inv.tcs, inv.total], [300_000, 54_000, 3_000, 357_000])
  assert.equal(inv.partyId, ids.users.buyerRich)
  assert.equal(inv.status, 'issued')
  assert.equal(inv.issuedBy, FIN.userId)
})

test('FB-053 — a second invoice for the same order is refused', async () => {
  await mkOrder('do-1')
  await issue('do-1')
  await assert.rejects(() => issue('do-1'), code('invoice_exists', 409))
  assert.equal((await one(`SELECT COUNT(*) n FROM invoices WHERE do_id = 'do-1'`)).n, 1)
})

test('FB-053 — concurrent issuance gives unique, gapless numbers', async () => {
  for (let i = 1; i <= 6; i += 1) await mkOrder(`do-${i}`)
  const made = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => issue(`do-${i}`)))
  const nums = made.map((m) => Number(m.number.split('/').at(-1))).sort((a, b) => a - b)
  assert.deepEqual(nums, [1001, 1002, 1003, 1004, 1005, 1006])
})

test('FB-053 — racing two sessions on one order produces exactly one invoice', async () => {
  await mkOrder('do-1')
  const results = await Promise.allSettled([issue('do-1'), issue('do-1'), issue('do-1')])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  for (const r of results.filter((x) => x.status === 'rejected')) assert.equal(r.reason.code, 'invoice_exists')
  assert.equal((await one(`SELECT last_no n FROM invoice_sequences WHERE series = 'INV'`)).n, 1001, 'failed attempts gave their numbers back')
})

test('FB-053 — a retried request (same id) returns the same invoice, not a second number', async () => {
  await mkOrder('do-1')
  const a = await issue('do-1', { clientId: 'inv-client-1' })
  const b = await issue('do-1', { clientId: 'inv-client-1' })
  assert.equal(a.id, 'inv-client-1')
  assert.equal(b.number, a.number)
  assert.equal((await one('SELECT COUNT(*) n FROM invoices')).n, 1)
})

test('FB-053 — only finance and administrators may issue; an unknown order is a 404', async () => {
  await mkOrder('do-1')
  for (const role of ['buyer', 'seller', 'auction_manager', 'field_exec', 'exec_manager', 'ceo']) {
    await assert.rejects(() => issueInvoice({ auth: { userId: 'x', role }, kind: 'buyer_invoice', doId: 'do-1' }), code('forbidden', 403), role)
  }
  await assert.rejects(() => issue('do-nope'), code('not_found', 404))
  await assert.rejects(() => issueInvoice({ auth: FIN, kind: 'nonsense', doId: 'do-1' }), (e) => e.status === 400)
  assert.ok((await issueInvoice({ auth: ADMIN, kind: 'buyer_invoice', doId: 'do-1' })).number)
})

test('FB-053 — issuing writes an audit row naming the actor and tells the buyer', async () => {
  await mkOrder('do-1')
  const inv = await issue('do-1')
  const a = await one(`SELECT actor_id, target FROM audit_events WHERE action = 'invoice.issue'`)
  assert.equal(a.actor_id, FIN.userId)
  assert.equal(a.target, inv.number)
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title = 'Invoice issued'`, [ids.users.buyerRich])).n, 1)
})

test('FB-053 — invoices cannot be written through /api/mutate any more', async () => {
  const row = { id: 'inv-x', number: 'FB/INV/26/1', kind: 'buyer_invoice', partyId: ids.users.buyerRich, catalogueId: ids.catalogues.liveForward,
    issuedAt: new Date().toISOString(), issuedBy: FIN.userId, taxable: 1, gst: 1, tcs: 99_999_999, total: 100_000_001, status: 'issued' }
  for (const actor of [FIN, ADMIN, { userId: ids.users.superAdmin, role: 'super_admin' }]) {
    await assert.rejects(() => authorizeOps([{ entity: 'invoices', op: 'upsert', row }], actor), code('forbidden', 403), actor.role)
  }
})

/* ---------------------------- cancel and reissue ---------------------------- */

test('FB-053 — cancelling needs a reason, keeps the row, and frees the order for a new invoice', async () => {
  await mkOrder('do-1')
  const first = await issue('do-1')
  await assert.rejects(() => cancelInvoice({ auth: FIN, id: first.id, note: '' }), (e) => e.status === 400)
  const done = await cancelInvoice({ auth: FIN, id: first.id, note: 'Issued to the wrong party' })
  assert.equal(done.status, 'cancelled')
  assert.equal((await one('SELECT COUNT(*) n FROM invoices')).n, 1, 'the cancelled document stays on the record')
  await assert.rejects(() => cancelInvoice({ auth: FIN, id: first.id, note: 'again please' }), code('invoice_not_live', 409))
  const second = await issue('do-1')
  assert.equal(second.number, `FB/INV/${FY}/1002`, 'numbers are never reused')
})

test('FB-053 — reissuing supersedes the original and points the new one at it', async () => {
  await mkOrder('do-1')
  const first = await issue('do-1')
  const next = await reissueInvoice({ auth: FIN, id: first.id, note: 'Buyer GSTIN corrected' })
  assert.equal(next.supersedesId, first.id)
  assert.equal(next.number, `FB/INV/${FY}/1002`)
  assert.equal((await one('SELECT status FROM invoices WHERE id = ?', [first.id])).status, 'superseded')
  assert.equal((await one(`SELECT COUNT(*) n FROM invoices WHERE do_id = 'do-1' AND status = 'issued'`)).n, 1)
  await assert.rejects(() => reissueInvoice({ auth: FIN, id: first.id, note: 'a second time' }), code('invoice_not_live', 409))
})

/* ------------------------------ tax on the invoice ------------------------------ */

test('FB-017 — with no rule the flat configured rate applies, and the invoice says so', async () => {
  await mkOrder('do-1', { gst: 0, tcs: 0 })
  const inv = await issue('do-1')
  assert.equal(inv.taxBasis, 'flat_default')
  assert.deepEqual([inv.gst, inv.tcs, inv.total], [54_000, 3_000, 357_000])
  const written = await one(`SELECT gst_amount, tcs_amount FROM delivery_orders WHERE id = 'do-1'`)
  assert.deepEqual([Number(written.gst_amount), Number(written.tcs_amount)], [54_000, 3_000], 'an unpaid order with no tax is brought up to date')
})

test('FB-017 — a tax rule overrides the flat rate for its category and shows the HSN', async () => {
  await pool.query(`UPDATE lots SET category = 'ferrous' WHERE id = ?`, [ids.lots.fwdSold])
  await saveTaxRule({ auth: ADMIN, rule: { category: 'ferrous', hsn: '7204', gstRate: 5, tcsRate: 0.1, effectiveFrom: '2020-01-01' } })
  await mkOrder('do-1', { gst: 0, tcs: 0 })
  const inv = await issue('do-1')
  assert.equal(inv.taxBasis, 'rule')
  assert.equal(inv.hsn, '7204')
  assert.deepEqual([inv.gst, inv.tcs, inv.total], [15_000, 300, 315_300])
})

test('FB-017 — a rule that has not started yet, or has ended, does not apply', async () => {
  await pool.query(`UPDATE lots SET category = 'ferrous' WHERE id = ?`, [ids.lots.fwdSold])
  await saveTaxRule({ auth: ADMIN, rule: { category: 'ferrous', gstRate: 5, effectiveFrom: '2099-01-01' } })
  await saveTaxRule({ auth: ADMIN, rule: { category: 'ferrous', gstRate: 12, effectiveFrom: '2000-01-01', effectiveTo: '2001-01-01' } })
  await mkOrder('do-1', { gst: 0, tcs: 0 })
  assert.equal((await issue('do-1')).taxBasis, 'flat_default')
})

test('FB-017 — the order\'s own tax wins when it is set; the state decides the CGST/SGST/IGST split', async () => {
  await pool.query(`UPDATE users SET gstin = '29AAPFU0939F1ZV' WHERE id = ?`, [ids.users.seller])
  await pool.query(`UPDATE users SET gstin = '29AABCT1332L1ZE' WHERE id = ?`, [ids.users.buyerRich])
  await pool.query(`UPDATE users SET gstin = '33AABCT1332L1ZB' WHERE id = ?`, [ids.users.buyerPoor])
  await mkOrder('do-intra', { buyer: ids.users.buyerRich })
  await mkOrder('do-inter', { buyer: ids.users.buyerPoor })
  const intra = await issue('do-intra')
  const inter = await issue('do-inter')
  assert.equal(intra.taxBasis, 'order')
  assert.deepEqual([intra.cgst, intra.sgst, intra.igst], [27_000, 27_000, 0])
  assert.deepEqual([inter.cgst, inter.sgst, inter.igst], [0, 0, 54_000])
})

/* ------------------------------ commission receipts ------------------------------ */

test('FB-053 — a commission receipt needs a confirmed settlement and takes its amount from it', async () => {
  const req = { auth: FIN, kind: 'commission_receipt', catalogueId: ids.catalogues.liveForward, partyId: ids.users.seller }
  await assert.rejects(() => issueInvoice(req), code('settlement_not_confirmed', 409))
  await pool.query(
    `INSERT INTO commission_settlements (id, catalogue_id, seller_id, amount, mode, settled_at, reference, status)
     VALUES ('cs-1', ?, ?, 20000, 'bank', ?, 'UTR1', 'pending')`, [ids.catalogues.liveForward, ids.users.seller, toDbDateTime(new Date())])
  await assert.rejects(() => issueInvoice(req), code('settlement_not_confirmed', 409), 'a pending settlement is not enough')
  await pool.query(`UPDATE commission_settlements SET status = 'confirmed' WHERE id = 'cs-1'`)
  const rcp = await issueInvoice({ ...req, taxable: 999_999 })
  assert.equal(rcp.number, `FB/RCP/${FY}/1001`)
  assert.deepEqual([rcp.taxable, rcp.gst, rcp.tcs, rcp.total], [20_000, 0, 0, 20_000])
  await assert.rejects(() => issueInvoice(req), code('invoice_exists', 409))
})

test('FB-053 — buyer invoices and receipts number independently', async () => {
  await mkOrder('do-1')
  await pool.query(
    `INSERT INTO commission_settlements (id, catalogue_id, seller_id, amount, mode, settled_at, reference, status)
     VALUES ('cs-1', ?, ?, 5000, 'bank', ?, 'UTR1', 'confirmed')`, [ids.catalogues.liveForward, ids.users.seller, toDbDateTime(new Date())])
  const a = await issue('do-1')
  const b = await issueInvoice({ auth: FIN, kind: 'commission_receipt', catalogueId: ids.catalogues.liveForward, partyId: ids.users.seller })
  assert.ok(a.number.includes('/INV/') && b.number.includes('/RCP/'))
  assert.ok(a.number.endsWith('/1001') && b.number.endsWith('/1001'))
})

/* ---------------------------------- tax rules ---------------------------------- */

test('FB-017 — tax rules are validated, audited, and ended rather than edited', async () => {
  for (const bad of [
    { gstRate: -1, effectiveFrom: '2026-04-01' }, { gstRate: 101, effectiveFrom: '2026-04-01' }, { gstRate: '18', effectiveFrom: '2026-04-01' },
    { gstRate: 18 }, { gstRate: 18, effectiveFrom: 'soon' }, { gstRate: 18, effectiveFrom: '2026-04-01', hsn: 'abc' },
    { gstRate: 18, effectiveFrom: '2026-04-01', effectiveTo: '2025-01-01' },
  ]) await assert.rejects(() => saveTaxRule({ auth: ADMIN, rule: bad }), (e) => e.status === 400, JSON.stringify(bad))
  const { id } = await saveTaxRule({ auth: ADMIN, rule: { category: 'ferrous', hsn: '7204', gstRate: 18, tcsRate: 1, effectiveFrom: '2026-04-01' } })
  assert.equal((await listTaxRules()).length, 1)
  assert.equal((await one(`SELECT created_by FROM tax_rules WHERE id = ?`, [id])).created_by, ADMIN.userId)
  assert.equal((await one(`SELECT COUNT(*) n FROM audit_events WHERE action = 'tax_rule.add'`)).n, 1)
  await saveTaxRule({ auth: ADMIN, rule: { endId: id, effectiveTo: '2026-12-31' } })
  await assert.rejects(() => saveTaxRule({ auth: ADMIN, rule: { endId: id, effectiveTo: '2027-01-31' } }), (e) => e.status === 400)
})

test('FB-053 — the migration carries the sequence on from invoices that already exist', async () => {
  const { readFileSync } = await import('node:fs')
  for (const [i, n] of ['FB/INV/26/1005', 'FB/INV/26/1659', 'FB/RCP/26/0003', 'FB/INV/25/0042', 'ODD/NUMBER'].entries()) {
    await pool.query(
      `INSERT INTO invoices (id, number, kind, party_id, catalogue_id, issued_at, taxable, total, status)
       VALUES (?, ?, 'buyer_invoice', 'u', 'c', ?, 1, 1, 'cancelled')`, [`old-${i}`, n, toDbDateTime(new Date())])
  }
  const sql = readFileSync(new URL('../../migrations/016_tax_invoices.sql', import.meta.url), 'utf8')
  await pool.query(sql.slice(sql.lastIndexOf('INSERT INTO invoice_sequences')).replace(/;\s*$/, ''))
  const got = Object.fromEntries((await pool.query('SELECT series, fy, last_no FROM invoice_sequences'))[0].map((r) => [`${r.series}/${r.fy}`, Number(r.last_no)]))
  assert.deepEqual(got, { 'INV/26': 1659, 'RCP/26': 3, 'INV/25': 42 })
  await mkOrder('do-1')
  assert.equal((await issue('do-1')).number, `FB/INV/${FY}/1660`, 'the next number follows the highest one issued')
})
