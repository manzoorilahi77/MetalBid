/* ---------------------------------------------------------------------------
   D9 / D10 — enquiries, grievances, public contact, retention, data requests.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import * as inbox from '../../src/services/inbox.mjs'
import * as compliance from '../../src/services/compliance.mjs'
import { saveSettingChecked } from '../../src/services/settings.mjs'
import { outbox } from '../../src/notify/provider.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb(); outbox.length = 0 })
after(async () => { await closePool() })

const SUB = { userId: ids.users.subAdmin, role: 'sub_admin' }
const EXEC = { userId: ids.users.execManager, role: 'exec_manager' }
const BUYER = { userId: ids.users.buyerRich, role: 'buyer' }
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
const ENQ = { kind: 'membership', name: 'Meera Rao', email: 'meera@raometals.example', phone: '9876543210', company: 'Rao Metals', interest: 'buyer', message: 'We want to buy HMS scrap from Peenya.' }
const GRV = { name: 'Meera Rao', email: 'meera@raometals.example', category: 'bidding', subject: 'Bid shown twice', message: 'My bid on LOT-3 appeared twice on the ladder.' }

/* ================================ enquiries ================================ */

test('D9 — an enquiry is stored, gets a reference, tells staff, and acknowledges the sender', async () => {
  const r = await inbox.submitEnquiry({ body: ENQ, ip: '10.0.0.1' })
  assert.match(r.reference, /^ENQ-\d{4}-[A-Z0-9]{6}$/)
  const row = await one('SELECT * FROM enquiries WHERE reference = ?', [r.reference])
  assert.equal(row.status, 'new')
  assert.equal(row.phone, '9876543210')
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'Membership enquiry%'`, [SUB.userId])).n, 1)
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'Membership enquiry%'`, [EXEC.userId])).n, 1)
  assert.equal(outbox.at(-1).to, ENQ.email)
  assert.ok(outbox.at(-1).text.includes(r.reference))
})

test('D9 — a script-filled honeypot looks successful and stores nothing', async () => {
  const r = await inbox.submitEnquiry({ body: { ...ENQ, website: 'http://spam.example' }, ip: '10.0.0.1' })
  assert.ok(r.ok)
  assert.equal((await one('SELECT COUNT(*) n FROM enquiries')).n, 0)
  assert.equal((await inbox.submitGrievance({ body: { ...GRV, website: 'x' }, ip: '10.0.0.1' })).ok, true)
  assert.equal((await one('SELECT COUNT(*) n FROM grievances')).n, 0)
})

for (const [label, patch] of [
  ['a missing name', { name: '' }], ['a bad e-mail', { email: 'nope' }], ['a very short message', { message: 'hi' }],
  ['an unknown kind', { kind: 'sales' }], ['a bad mobile number', { phone: '12345' }], ['an unknown interest', { interest: 'broker' }],
  ['an oversize message', { message: 'x'.repeat(4001) }],
]) {
  test(`D9 — an enquiry with ${label} is refused with a 400 and stores nothing`, async () => {
    await assert.rejects(() => inbox.submitEnquiry({ body: { ...ENQ, ...patch }, ip: 'x' }), (e) => e.status === 400)
    assert.equal((await one('SELECT COUNT(*) n FROM enquiries')).n, 0)
  })
}

test('D9 — control characters are stripped and markup is stored as text, never interpreted', async () => {
  const r = await inbox.submitEnquiry({ body: { ...ENQ, name: 'A\u0000B', message: '<script>alert(1)</script> hello there' }, ip: 'x' })
  const row = await one('SELECT name, message FROM enquiries WHERE reference = ?', [r.reference])
  assert.equal(row.name, 'A B')
  assert.ok(row.message.includes('<script>'), 'kept verbatim as data; the UI renders it as text')
})

test('D9 — only the inbox roles can read or update the inbox; the update is audited', async () => {
  const r = await inbox.submitEnquiry({ body: ENQ, ip: 'x' })
  for (const who of [BUYER, { userId: ids.users.finance, role: 'finance_admin' }, { userId: ids.users.seller, role: 'seller' }, null]) {
    await assert.rejects(() => inbox.listInbox({ auth: who }), code('forbidden', 403))
  }
  const list = await inbox.listInbox({ auth: SUB })
  assert.equal(list.enquiries.length, 1)
  const id = list.enquiries[0].id
  await inbox.updateEnquiry({ auth: EXEC, id, status: 'contacted', note: 'Called back' })
  const row = await one('SELECT status, note, handled_by FROM enquiries WHERE reference = ?', [r.reference])
  assert.deepEqual([row.status, row.note, row.handled_by], ['contacted', 'Called back', EXEC.userId])
  assert.equal((await one(`SELECT COUNT(*) n FROM audit_events WHERE action = 'enquiry.update'`)).n, 1)
  await assert.rejects(() => inbox.updateEnquiry({ auth: SUB, id, status: 'weird' }), (e) => e.status === 400)
  await assert.rejects(() => inbox.updateEnquiry({ auth: SUB, id: 'nope', status: 'closed' }), code('not_found', 404))
})

/* ================================ grievances ================================ */

test('D10 — a grievance is recorded, tracked by reference and e-mail, and replies show to the filer', async () => {
  const r = await inbox.submitGrievance({ body: GRV, ip: 'x' })
  assert.match(r.reference, /^GRV-/)
  const t = await inbox.trackGrievance({ ref: r.reference.toLowerCase(), email: GRV.email.toUpperCase() })
  assert.equal(t.status, 'open')
  assert.equal(t.updates.length, 1)

  const g = (await inbox.listInbox({ auth: SUB })).grievances[0]
  await inbox.updateGrievance({ auth: SUB, id: g.id, status: 'in_review', reply: 'We are checking the ladder log.' })
  await inbox.updateGrievance({ auth: SUB, id: g.id, status: 'in_review', reply: 'Internal: seller also complained', isPublic: false })
  await inbox.updateGrievance({ auth: SUB, id: g.id, status: 'resolved', reply: 'Duplicate display fixed; no bid was doubled.' })
  const after = await inbox.trackGrievance({ ref: r.reference, email: GRV.email })
  assert.equal(after.status, 'resolved')
  assert.deepEqual(after.updates.map((u) => u.text), ['Grievance received.', 'We are checking the ladder log.', 'Duplicate display fixed; no bid was doubled.'])
  assert.ok(!JSON.stringify(after).includes('Internal'), 'internal notes never reach the filer')
  assert.ok(outbox.some((m) => m.subject.startsWith('Update on grievance')))
  assert.ok((await one('SELECT resolved_at FROM grievances WHERE id = ?', [g.id])).resolved_at)
})

test('D10 — tracking needs both the reference and the e-mail, and a wrong one looks like no record', async () => {
  const r = await inbox.submitGrievance({ body: GRV, ip: 'x' })
  await assert.rejects(() => inbox.trackGrievance({ ref: r.reference, email: 'other@x.example' }), code('not_found', 404))
  await assert.rejects(() => inbox.trackGrievance({ ref: 'GRV-0000-AAAAAA', email: GRV.email }), code('not_found', 404))
  await assert.rejects(() => inbox.trackGrievance({ ref: r.reference, email: 'bad' }), (e) => e.status === 400)
})

test('D10 — grievance validation: category, subject and message', async () => {
  for (const patch of [{ category: 'rumour' }, { subject: 'hi' }, { message: 'short' }, { email: '' }]) {
    await assert.rejects(() => inbox.submitGrievance({ body: { ...GRV, ...patch }, ip: 'x' }), (e) => e.status === 400, JSON.stringify(patch))
  }
  assert.equal((await one('SELECT COUNT(*) n FROM grievances')).n, 0)
})

/* ============================== public contact ============================== */

test('D10 — contact details start empty (nothing invented), are validated, saved only by admins, and audited', async () => {
  assert.deepEqual(await compliance.getPublicContact(), { grievanceOfficer: null, supportEmail: null, supportPhone: null, registeredAddress: null })
  await assert.rejects(() => saveSettingChecked({ auth: EXEC, key: 'publicContact', value: {} }), code('forbidden', 403))
  await assert.rejects(() => saveSettingChecked({ auth: SUB, key: 'publicContact', value: { grievanceOfficer: { name: 'Only Name' } } }), (e) => e.status === 400)
  await assert.rejects(() => saveSettingChecked({ auth: SUB, key: 'publicContact', value: { supportEmail: 'not-mail' } }), (e) => e.status === 400)
  await saveSettingChecked({ auth: SUB, key: 'publicContact', value: {
    grievanceOfficer: { name: 'Test Officer', email: 'officer@example.test', phone: '', address: '' }, supportEmail: 'help@example.test' } })
  const c = await compliance.getPublicContact()
  assert.equal(c.grievanceOfficer.name, 'Test Officer')
  assert.equal(c.supportEmail, 'help@example.test')
  assert.equal((await one(`SELECT COUNT(*) n FROM audit_events WHERE action = 'setting.publicContact'`)).n, 1)
})

/* ================================= retention ================================= */

test('D10 — every class starts with no period and "unconfirmed"; nothing is invented', async () => {
  const list = await compliance.listRetention()
  assert.ok(list.length >= 10)
  assert.ok(list.every((p) => p.retentionDays === null && p.status === 'unconfirmed' && p.action === 'retain'))
  assert.ok(list.find((p) => p.dataClass === 'invoices').legal)
})

test('D10 — financial classes can never be set to delete or anonymise; confirming needs days and a note', async () => {
  for (const cls of ['invoices', 'bid_history', 'audit_logs', 'financial_ledgers', 'payment_records', 'auction_records']) {
    for (const action of ['delete', 'anonymise']) {
      await assert.rejects(() => compliance.saveRetention({ auth: SUB, dataClass: cls, retentionDays: 3650, action }), code('legal_hold', 409), `${cls}/${action}`)
    }
  }
  await compliance.saveRetention({ auth: SUB, dataClass: 'invoices', retentionDays: 3650, action: 'archive' })
  await assert.rejects(() => compliance.saveRetention({ auth: SUB, dataClass: 'login_attempts', retentionDays: 90, action: 'delete', status: 'confirmed' }), (e) => e.status === 400)
  await assert.rejects(() => compliance.saveRetention({ auth: SUB, dataClass: 'login_attempts', retentionDays: 0, action: 'delete' }), (e) => e.status === 400)
  await assert.rejects(() => compliance.saveRetention({ auth: EXEC, dataClass: 'login_attempts', retentionDays: 90 }), code('forbidden', 403))
  await assert.rejects(() => compliance.saveRetention({ auth: SUB, dataClass: 'nonsense', retentionDays: 90 }), (e) => e.status === 400)
  assert.equal((await one(`SELECT COUNT(*) n FROM audit_events WHERE action = 'retention.set'`)).n, 1)
})

test('D10 — the report counts what would fall due; the run touches only confirmed technical classes', async () => {
  const old = toDbDateTime(new Date(Date.now() - 400 * 86_400_000))
  for (let i = 0; i < 3; i += 1) {
    await pool.query(`INSERT INTO login_attempts (identifier, ip, outcome, at) VALUES ('x', '1.1.1.1', 'bad_password', ?)`, [old])
  }
  await pool.query(`INSERT INTO login_attempts (identifier, ip, outcome, at) VALUES ('y', '1.1.1.1', 'ok', ?)`, [toDbDateTime(new Date())])
  await pool.query(`INSERT INTO invoices (id, number, kind, party_id, catalogue_id, issued_at, taxable, total, status) VALUES ('i-old', 'FB/INV/20/1', 'buyer_invoice', 'u', 'c', ?, 1, 1, 'issued')`, [old])

  await compliance.saveRetention({ auth: SUB, dataClass: 'login_attempts', retentionDays: 90, action: 'delete' })       // unconfirmed
  await compliance.saveRetention({ auth: SUB, dataClass: 'invoices', retentionDays: 30, action: 'archive', status: 'confirmed', note: 'Counsel to confirm; test only' })
  let report = await compliance.retentionReport({ auth: SUB })
  assert.equal(report.find((p) => p.dataClass === 'login_attempts').due, 3)
  assert.equal(report.find((p) => p.dataClass === 'login_attempts').willAct, false, 'unconfirmed')
  assert.equal(report.find((p) => p.dataClass === 'invoices').due, 1)

  const dry = await compliance.runRetention({ auth: SUB })
  assert.equal(dry.dryRun, true)
  assert.equal((await one('SELECT COUNT(*) n FROM login_attempts')).n, 4, 'a dry run removes nothing')
  const unconfirmed = await compliance.runRetention({ auth: SUB, dryRun: false })
  assert.equal((await one('SELECT COUNT(*) n FROM login_attempts')).n, 4, 'unconfirmed: nothing acted on')
  assert.ok(unconfirmed.results.every((r) => !r.acted))

  await compliance.saveRetention({ auth: SUB, dataClass: 'login_attempts', retentionDays: 90, action: 'delete', status: 'confirmed', note: 'Counsel confirmed 90 days (test)' })
  const real = await compliance.runRetention({ auth: SUB, dryRun: false })
  assert.equal(real.results.find((r) => r.dataClass === 'login_attempts').removed, 3)
  assert.equal((await one('SELECT COUNT(*) n FROM login_attempts')).n, 1)
  assert.equal((await one('SELECT COUNT(*) n FROM invoices')).n, 1, 'invoices are never deleted, whatever is configured')
  assert.equal(real.results.find((r) => r.dataClass === 'invoices').reason, 'legal hold')
})

/* ============================== data requests ============================== */

test('D10 — a person can file one open request of each kind and sees only their own', async () => {
  await compliance.fileDataRequest({ auth: BUYER, kind: 'export', reason: 'Want a copy' })
  await assert.rejects(() => compliance.fileDataRequest({ auth: BUYER, kind: 'export' }), code('request_exists', 409))
  await compliance.fileDataRequest({ auth: BUYER, kind: 'erasure' })
  await assert.rejects(() => compliance.fileDataRequest({ auth: BUYER, kind: 'sell' }), (e) => e.status === 400)
  await compliance.fileDataRequest({ auth: { userId: ids.users.buyerPoor, role: 'buyer' }, kind: 'export' })
  assert.equal((await compliance.listDataRequests({ auth: BUYER })).length, 2)
  assert.equal((await compliance.listDataRequests({ auth: SUB })).length, 3)
})

test('D10 — an export contains the person\'s own data and no secrets or other people\'s records', async () => {
  await pool.query(`UPDATE users SET password_hash = 'scrypt$secret', phone = '9000000001' WHERE id = ?`, [BUYER.userId])
  const out = await compliance.exportMyData({ auth: BUYER })
  const text = JSON.stringify(out)
  assert.equal(out.profile.id, BUYER.userId)
  assert.ok(!text.includes('scrypt$secret') && !text.includes('password_hash'))
  assert.ok(!text.includes(ids.users.buyerPoor), 'nobody else\'s id')
})

test('D10 — an approved erasure removes personal details and sign-in but keeps what law requires, and says so', async () => {
  await pool.query(`UPDATE users SET firm = 'Rich Co', gstin = '29AAPFU0939F1ZV', phone = '9000000001' WHERE id = ?`, [BUYER.userId])
  await pool.query(`INSERT INTO invoices (id, number, kind, party_id, catalogue_id, issued_at, taxable, total, status) VALUES ('i-1', 'FB/INV/26/1', 'buyer_invoice', ?, 'c', ?, 1, 1, 'issued')`, [BUYER.userId, toDbDateTime(new Date())])
  const { id } = await compliance.fileDataRequest({ auth: BUYER, kind: 'erasure' })
  const r = await compliance.decideDataRequest({ auth: SUB, id, decision: 'fulfilled', note: 'Identity checked.' })
  assert.match(r.outcome, /Kept under legal hold: .*invoices/)
  const u = await one('SELECT name, phone, firm, gstin, status, password_hash FROM users WHERE id = ?', [BUYER.userId])
  assert.deepEqual([u.name, u.phone, u.firm, u.gstin, u.status, u.password_hash], ['Removed user', null, null, null, 'closed', null])
  assert.equal((await one(`SELECT COUNT(*) n FROM invoices WHERE party_id = ?`, [BUYER.userId])).n, 1, 'the invoice stays')
  await assert.rejects(() => compliance.decideDataRequest({ auth: SUB, id, decision: 'fulfilled' }), code('already_decided', 409))
  await assert.rejects(() => compliance.decideDataRequest({ auth: EXEC, id, decision: 'declined' }), code('forbidden', 403))
})

test('D10 — a declined request changes nothing about the account', async () => {
  const { id } = await compliance.fileDataRequest({ auth: BUYER, kind: 'erasure' })
  await compliance.decideDataRequest({ auth: SUB, id, decision: 'declined', note: 'Open dispute; retained.' })
  assert.equal((await one('SELECT status FROM users WHERE id = ?', [BUYER.userId])).status, 'active')
  assert.equal((await one('SELECT status FROM data_requests WHERE id = ?', [id])).status, 'declined')
})
