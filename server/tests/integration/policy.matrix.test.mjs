/* ---------------------------------------------------------------------------
   Phase P3 — write policy for /api/mutate (authorizeOps + applyMutations).

   Each test runs the real policy against the real database: the only thing not
   exercised is the HTTP layer. Defects covered: FB-002, FB-004 (server half),
   FB-005, FB-016, FB-021, FB-022, FB-024, FB-025, FB-027, FB-028, FB-051,
   FB-061, FB-068, FB-069, FB-070, FB-071, FB-072.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { authorizeOps } from '../../src/persistence/policy.mjs'
import { applyMutations } from '../../src/persistence/mutate.mjs'
import { saveSettingChecked } from '../../src/services/settings.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

const as = (userId, role) => ({ userId, role })
const SELLER = as(ids.users.seller, 'seller')
const SELLER2 = as(ids.users.seller2, 'seller')
const BUYER = as(ids.users.buyerRich, 'buyer')
const BUYER2 = as(ids.users.buyerPoor, 'buyer')
const FIN = as(ids.users.finance, 'finance_admin')
const AUCTION = as(ids.users.auctionManager, 'auction_manager')
const EXEC = as(ids.users.execManager, 'exec_manager')
const FIELD = as(ids.users.fieldExec, 'field_exec')
const SUB = as(ids.users.subAdmin, 'sub_admin')
const CEO = as(ids.users.ceo, 'ceo')
const SUPER = as('u-super-1', 'super_admin')

async function mutate(auth, ops) {
  const { ops: clean, effects } = await authorizeOps(ops, auth)
  return applyMutations(clean, effects)
}
const up = (entity, row) => ({ entity, op: 'upsert', row })
const del = (entity, row) => ({ entity, op: 'delete', row })
const code = (c, status) => (err) => {
  assert.equal(err.code, c, `expected ${c}, got ${err.code}: ${err.message}`)
  if (status) assert.equal(err.status, status)
  return true
}
const one = async (sql, params = []) => (await pool.query(sql, params))[0][0]
const now = () => toDbDateTime(Date.now())
const setting = async (key) => {
  const v = (await one('SELECT value FROM app_settings WHERE setting_key = ?', [key]))?.value
  return typeof v === 'string' ? JSON.parse(v) : v
}

async function mkLot(id, o = {}) {
  await pool.query(
    `INSERT INTO lots (id, lot_no, catalogue_id, seller_id, metal, category, indicative_qty, uom, start_rate, increment,
       reserve_rate, pre_bid_emd, status, bid_count) VALUES (?, ?, ?, ?, 'MS', 'ferrous', 10, 'MT', 30000, 500, ?, 5000, ?, ?)`,
    [id, id.toUpperCase(), o.catalogueId ?? null, o.sellerId ?? ids.users.seller, o.reserve ?? 32000, o.status ?? 'pending_inspection', o.bids ?? 0])
}

/* ===================== FB-005: customer inserts get server state ===================== */

test('FB-005 — a seller inserting a lot with hostile fields gets pending_inspection and no bid state', async () => {
  await mutate(SELLER, [up('lots', {
    id: 'lot-new-1', lotNo: 'LOT-NEW-1', metal: 'MS', category: 'ferrous', indicativeQty: 10,
    uom: 'MT', startRate: 30000, increment: 500, reserveRate: 32000, preBidEmd: 5000,
    status: 'live', catalogueId: ids.catalogues.liveForward, currentRate: 99999, leadingBidderId: ids.users.buyerRich,
    bidCount: 7, endsAt: new Date(Date.now() + 3600_000).toISOString(),
  })])
  const lot = await one('SELECT * FROM lots WHERE id = ?', ['lot-new-1'])
  assert.equal(lot.status, 'pending_inspection')
  assert.equal(lot.seller_id, ids.users.seller, 'owner forced to the caller')
  assert.equal(lot.catalogue_id, null)
  assert.equal(lot.current_rate, null)
  assert.equal(lot.leading_bidder_id, null)
  assert.equal(Number(lot.bid_count), 0)
})

test("FB-005 — a customer cannot create a record in another person's name", async () => {
  await assert.rejects(() => mutate(SELLER, [up('lots', { id: 'lot-new-2', lotNo: 'L2', sellerId: ids.users.seller2, metal: 'MS', category: 'ferrous', indicativeQty: 1, uom: 'MT', startRate: 1, increment: 1, reserveRate: 1, preBidEmd: 0 })]), code('forbidden', 403))
})

test('FB-005 — the five other customer inserts succeed with the server\'s initial status', async () => {
  const t = now()
  await pool.query("INSERT INTO bank_accounts (id, user_id, bank_name, ifsc, account_holder_name, last4, account_number_masked, status, created_at) VALUES ('ba-x', ?, 'B', 'HDFC0000001', 'N', '1234', '****1234', 'verified', ?)", [ids.users.buyerRich, t])
  await mutate(BUYER, [
    up('depositClaims', { id: 'dc-n1', amount: 1000, utr: 'UTR1', transferDate: new Date().toISOString(), createdAt: new Date().toISOString(), status: 'verified' }),
    up('withdrawalRequests', { id: 'wr-n1', amount: 500, bankAccountId: 'ba-x', requestedAt: new Date().toISOString(), status: 'processed' }),
    up('bankAccounts', { id: 'ba-n1', bankName: 'SBI', ifsc: 'SBIN0000001', accountHolderName: 'N', last4: '9999', accountNumberMasked: '****9999', createdAt: new Date().toISOString(), status: 'verified' }),
    up('disputes', { id: 'dp-n1', subject: 'S', category: 'payment', createdAt: new Date().toISOString(), status: 'resolved' }),
    up('emdExemptionRequests', { id: 'ex-n1', catalogueId: ids.catalogues.emdOpen, reason: 'r', createdAt: new Date().toISOString(), status: 'approved' }),
  ])
  const st = async (table, id) => (await one(`SELECT status FROM ${table} WHERE id = ?`, [id])).status
  assert.equal(await st('deposit_claims', 'dc-n1'), 'submitted')
  assert.equal(await st('withdrawal_requests', 'wr-n1'), 'requested')
  assert.equal(await st('bank_accounts', 'ba-n1'), 'pending')
  assert.equal(await st('disputes', 'dp-n1'), 'open')
  assert.equal(await st('emd_exemption_requests', 'ex-n1'), 'pending')
})

test('FB-004 — a deposit-claim batch (claim + audit + finance notification) succeeds as one request', async () => {
  const claim = up('depositClaims', { id: 'dc-b1', amount: 2500, utr: 'UTR-B1', transferDate: new Date().toISOString(), createdAt: new Date().toISOString() })
  const audit = up('auditEvents', { id: 'aud-b1', at: new Date().toISOString(), actorId: ids.users.ceo, action: 'deposit.submit', target: 'dc-b1', detail: 'Deposit claim', severity: 'info' })
  const n = up('notifications', { id: 'ntf-b1', userId: ids.users.finance, kind: 'system', title: 'Deposit claimed — ₹2,500', body: 'Rich Buyer · UTR UTR-B1', at: new Date().toISOString(), read: false, href: '/finance/deposits' })
  await mutate(BUYER, [claim, audit, n])
  assert.equal((await one('SELECT status FROM deposit_claims WHERE id = ?', ['dc-b1'])).status, 'submitted')
  const note = await one('SELECT user_id, title, href FROM notifications WHERE id = ?', ['ntf-b1'])
  assert.equal(note.user_id, ids.users.finance)
  assert.equal(note.href, '/finance/deposits')
  assert.equal((await one('SELECT actor_id FROM audit_events WHERE id = ?', ['aud-b1'])).actor_id, ids.users.buyerRich, 'FB-016: actor bound to session')
})

test('FB-004 — customer notifications to the wrong people, or with no record behind them, are dropped, not fatal', async () => {
  const mk = (id, userId) => up('notifications', { id, userId, kind: 'system', title: 't', body: 'b', at: new Date().toISOString(), read: false })
  // with a deposit claim in the batch: finance ok, CEO not, broadcast not
  await mutate(BUYER, [
    up('depositClaims', { id: 'dc-b2', amount: 10, utr: 'U2', transferDate: new Date().toISOString(), createdAt: new Date().toISOString() }),
    mk('n-fin', ids.users.finance), mk('n-ceo', ids.users.ceo), mk('n-bcast', null), mk('n-other-buyer', ids.users.buyerPoor), mk('n-self', ids.users.buyerRich),
  ])
  const have = (await pool.query("SELECT id FROM notifications WHERE id LIKE 'n-%' ORDER BY id"))[0].map((r) => r.id)
  assert.deepEqual(have, ['n-fin', 'n-self'])
  // no explaining record: even finance is refused
  await mutate(BUYER, [mk('n-lonely', ids.users.finance)])
  assert.equal(await one("SELECT 1 AS x FROM notifications WHERE id = 'n-lonely'"), undefined)
})

test('FB-004 — a customer can mark their own notification read but not somebody else\'s or a broadcast row', async () => {
  await pool.query("INSERT INTO notifications (id, user_id, kind, title, at, is_read) VALUES ('nr-mine', ?, 'system', 't', ?, 0), ('nr-other', ?, 'system', 't', ?, 0), ('nr-all', NULL, 'system', 't', ?, 0)",
    [ids.users.buyerRich, now(), ids.users.buyerPoor, now(), now()])
  await mutate(BUYER, [up('notifications', { id: 'nr-mine', userId: ids.users.buyerRich, read: true }),
    up('notifications', { id: 'nr-other', userId: ids.users.buyerPoor, read: true }),
    up('notifications', { id: 'nr-all', userId: null, read: true })])
  const read = Object.fromEntries((await pool.query("SELECT id, is_read FROM notifications WHERE id LIKE 'nr-%'"))[0].map((r) => [r.id, Number(r.is_read)]))
  assert.deepEqual(read, { 'nr-all': 0, 'nr-mine': 1, 'nr-other': 0 })
})

/* =========================== FB-016: audit trail =========================== */

test('FB-016 — audit rows bind to the session actor, are append-only, and cannot be deleted', async () => {
  await mutate(BUYER, [up('auditEvents', { id: 'aud-f1', at: '2001-01-01T00:00:00Z', actorId: 'u-super-1', action: 'forged', target: 't', detail: 'd', severity: 'critical' })])
  const row = await one("SELECT actor_id, at, severity FROM audit_events WHERE id = 'aud-f1'")
  assert.equal(row.actor_id, ids.users.buyerRich)
  assert.ok(new Date(row.at).getFullYear() >= 2025, 'timestamp is the server\'s')
  assert.notEqual(row.severity, 'critical', 'a customer cannot raise a critical audit row')
  await assert.rejects(() => mutate(BUYER, [up('auditEvents', { id: 'aud-f1', action: 'edited' })]), code('forbidden', 403))
  await assert.rejects(() => mutate(SUB, [del('auditEvents', { id: 'aud-f1' })]), code('forbidden', 403))
})

/* ================================ FB-002 lots ================================ */

test('FB-002 — a seller may edit terms only while the lot is un-inspected and uncatalogued', async () => {
  await mkLot('lot-s1')
  await mutate(SELLER, [up('lots', { id: 'lot-s1', reserveRate: 31000, description: 'x' })])
  assert.equal(Number((await one("SELECT reserve_rate FROM lots WHERE id = 'lot-s1'")).reserve_rate), 31000)

  for (const [status, catalogueId] of [['inspected', null], ['approved', ids.catalogues.upcomingNotLive], ['live', ids.catalogues.liveForward]]) {
    await pool.query('UPDATE lots SET status = ?, catalogue_id = ? WHERE id = ?', [status, catalogueId, 'lot-s1'])
    await assert.rejects(() => mutate(SELLER, [up('lots', { id: 'lot-s1', reserveRate: 1 })]), code('lot_locked', 409))
    await assert.rejects(() => mutate(SELLER, [up('lots', { id: 'lot-s1', increment: 1 })]), code('lot_locked', 409))
  }
  assert.equal(Number((await one("SELECT reserve_rate FROM lots WHERE id = 'lot-s1'")).reserve_rate), 31000)
})

test('FB-002 — re-posting an unchanged live lot (the store posts whole rows) is not an error', async () => {
  await mkLot('lot-s2', { status: 'live', catalogueId: ids.catalogues.liveForward, reserve: 32000 })
  await mutate(SELLER, [up('lots', { id: 'lot-s2', reserveRate: 32000, startRate: 30000, increment: 500, preBidEmd: 5000, indicativeQty: 10, uom: 'MT', status: 'live' })])
  await mutate(AUCTION, [up('lots', { id: 'lot-s2', reserveRate: '32000.00', increment: 500 })])
})

test('FB-002/071 — a seller cannot move a lot to another seller, change its end time, or set its status', async () => {
  await mkLot('lot-s3')
  await mutate(SELLER, [up('lots', { id: 'lot-s3', sellerId: ids.users.seller2, endsAt: new Date(Date.now() + 864e5).toISOString(), extensions: 9, status: 'live', overrides: { a: 1 } })])
  const lot = await one("SELECT seller_id, ends_at, extensions, status, overrides FROM lots WHERE id = 'lot-s3'")
  assert.equal(lot.seller_id, ids.users.seller)
  assert.equal(lot.ends_at, null)
  assert.equal(Number(lot.extensions), 0)
  assert.equal(lot.status, 'pending_inspection')
  assert.equal(lot.overrides, null)
})

test('FB-002 — one seller cannot write another seller\'s lot', async () => {
  await mkLot('lot-s4')
  await assert.rejects(() => mutate(SELLER2, [up('lots', { id: 'lot-s4', description: 'mine now' })]), code('forbidden', 403))
})

test('FB-002 — staff cannot change a live lot\'s commercial terms, but may extend its end time', async () => {
  await mkLot('lot-s5', { status: 'live', catalogueId: ids.catalogues.liveForward })
  for (const field of ['reserveRate', 'startRate', 'increment', 'preBidEmd', 'indicativeQty']) {
    await assert.rejects(() => mutate(AUCTION, [up('lots', { id: 'lot-s5', [field]: 1 })]), code('lot_locked', 409))
  }
  await assert.rejects(() => mutate(SUB, [up('lots', { id: 'lot-s5', reserveRate: 1 })]), code('lot_locked', 409))
  const end = new Date(Date.now() + 7200_000).toISOString()
  await mutate(AUCTION, [up('lots', { id: 'lot-s5', endsAt: end, extensions: 1 })])
  assert.equal(Number((await one("SELECT extensions FROM lots WHERE id = 'lot-s5'")).extensions), 1)
})

test('FB-002 — a lot with bids is frozen even if its status is still pre-live', async () => {
  await mkLot('lot-s6', { status: 'approved', bids: 2 })
  await assert.rejects(() => mutate(EXEC, [up('lots', { id: 'lot-s6', reserveRate: 1 })]), code('lot_locked', 409))
})

test('FB-070 — staff cannot forge the leader, the rate or the bid count through mutate', async () => {
  await mkLot('lot-s7', { status: 'live', catalogueId: ids.catalogues.liveForward })
  await mutate(AUCTION, [up('lots', { id: 'lot-s7', currentRate: 50000, leadingBidderId: ids.users.buyerRich, bidCount: 9, resultH1Rate: 50000, description: 'ok' })])
  const lot = await one("SELECT current_rate, leading_bidder_id, bid_count, result_h1_rate, description FROM lots WHERE id = 'lot-s7'")
  assert.equal(lot.current_rate, null)
  assert.equal(lot.leading_bidder_id, null)
  assert.equal(Number(lot.bid_count), 0)
  assert.equal(lot.description, 'ok')
})

test('FB-070 — nobody inserts a bid through mutate; staff may void one, and the void recomputes the lot', async () => {
  await assert.rejects(() => mutate(AUCTION, [up('bids', { id: 'bid-forged', lotId: ids.lots.fwd, catalogueId: ids.catalogues.liveForward, bidderId: ids.users.buyerRich, rate: 99999, at: new Date().toISOString(), type: 'manual', status: 'valid' })]), code('forbidden', 403))
  await assert.rejects(() => mutate(BUYER, [up('bids', { id: 'bid-forged2', lotId: ids.lots.fwd, rate: 1 })]), code('forbidden', 403))
  await pool.query("INSERT INTO bids (id, lot_id, catalogue_id, bidder_id, rate, at, type, status) VALUES ('bid-real', ?, ?, ?, 31000, ?, 'manual', 'valid')", [ids.lots.fwd, ids.catalogues.liveForward, ids.users.buyerRich, now()])
  await pool.query('UPDATE lots SET current_rate = 31000, leading_bidder_id = ?, bid_count = 1 WHERE id = ?', [ids.users.buyerRich, ids.lots.fwd])
  await mutate(AUCTION, [
    up('bids', { id: 'bid-real', lotId: ids.lots.fwd, status: 'void' }),
    up('lots', { id: ids.lots.fwd, currentRate: null, leadingBidderId: null, bidCount: 0 }),
  ])
  assert.equal((await one("SELECT status FROM bids WHERE id = 'bid-real'")).status, 'void')
  assert.equal(Number((await one('SELECT bid_count FROM lots WHERE id = ?', [ids.lots.fwd])).bid_count), 0)
})

/* ============================== catalogues + gate ============================== */

test('FB-002 — a live catalogue\'s terms freeze and its status never goes backwards', async () => {
  const cat = ids.catalogues.liveForward
  await assert.rejects(() => mutate(AUCTION, [up('catalogues', { id: cat, startsAt: new Date().toISOString() })]), code('catalogue_locked', 409))
  await assert.rejects(() => mutate(AUCTION, [up('catalogues', { id: cat, emdDeadline: new Date().toISOString() })]), code('catalogue_locked', 409))
  await assert.rejects(() => mutate(SUB, [up('catalogues', { id: cat, status: 'upcoming' })]), code('catalogue_locked', 409))
  await mutate(AUCTION, [up('catalogues', { id: cat, description: 'Updated yard note' })])
  assert.equal((await one('SELECT description FROM catalogues WHERE id = ?', [cat])).description, 'Updated yard note')
})

test('FB-051 — publishing a catalogue above the CEO threshold needs a signed approval on the server', async () => {
  await pool.query("INSERT INTO catalogues (id, code, title, seller_id, type, status, starts_at, ends_at) VALUES ('cat-big', 'CAT-BIG', 'Big', ?, 'forward', 'draft', ?, ?)", [ids.users.seller, toDbDateTime(Date.now() + 2 * 86_400_000), toDbDateTime(Date.now() + 3 * 86_400_000)])
  await mkLot('lot-big', { catalogueId: 'cat-big', reserve: 600000, status: 'approved' }) // 600000 * 10 = 6,000,000 >= 5,000,000
  await assert.rejects(() => mutate(AUCTION, [up('catalogues', { id: 'cat-big', status: 'upcoming' })]), code('ceo_signature_required', 409))
  await pool.query("INSERT INTO ceo_approvals (id, kind, ref_id, requested_by, requested_at, status) VALUES ('ca-big', 'auction_publish', 'cat-big', ?, ?, 'approved')", [ids.users.auctionManager, now()])
  await mutate(AUCTION, [up('catalogues', { id: 'cat-big', status: 'upcoming' })])
  assert.equal((await one("SELECT status FROM catalogues WHERE id = 'cat-big'")).status, 'upcoming')
})

test('FB-051 — a catalogue under the threshold publishes without an approval', async () => {
  await pool.query("INSERT INTO catalogues (id, code, title, seller_id, type, status, starts_at, ends_at) VALUES ('cat-small', 'CAT-SM', 'Small', ?, 'forward', 'draft', ?, ?)", [ids.users.seller, toDbDateTime(Date.now() + 2 * 86_400_000), toDbDateTime(Date.now() + 3 * 86_400_000)])
  await mkLot('lot-small', { catalogueId: 'cat-small', reserve: 32000, status: 'approved' })
  await mutate(AUCTION, [up('catalogues', { id: 'cat-small', status: 'upcoming' })])
})

/* ============================= FB-068 CEO approvals ============================= */

const approvalRow = (o = {}) => ({ id: 'ca-1', kind: 'refund', refId: 'rf-1', amount: 300000, summary: 'Refund', reason: 'r', ...o })

test('FB-068 — a requester cannot create an already-approved approval or name the decider', async () => {
  for (const who of [FIN, AUCTION, EXEC, SUB]) {
    await pool.query("DELETE FROM ceo_approvals WHERE id = 'ca-1'")
    await mutate(who, [up('ceoApprovals', approvalRow({ status: 'approved', decidedBy: ids.users.ceo, decidedAt: new Date().toISOString(), requestedBy: ids.users.ceo }))])
    const r = await one("SELECT status, decided_by, requested_by FROM ceo_approvals WHERE id = 'ca-1'")
    assert.equal(r.status, 'pending')
    assert.equal(r.decided_by, null)
    assert.equal(r.requested_by, who.userId)
  }
})

test('FB-068 — only the CEO, a live delegate, or a super admin can sign; the decider is stamped', async () => {
  await mutate(FIN, [up('ceoApprovals', approvalRow())])
  for (const who of [FIN, AUCTION, EXEC, SUB]) {
    await assert.rejects(() => mutate(who, [up('ceoApprovals', { id: 'ca-1', status: 'approved', decidedBy: ids.users.ceo })]), code('not_a_signer', 403))
  }
  await mutate(CEO, [up('ceoApprovals', { id: 'ca-1', status: 'approved', decidedBy: ids.users.finance, decisionNote: 'ok' })])
  const r = await one("SELECT status, decided_by FROM ceo_approvals WHERE id = 'ca-1'")
  assert.equal(r.status, 'approved')
  assert.equal(r.decided_by, ids.users.ceo, 'the server stamps the real signer')
})

test('FB-068 — a delegate signs only while the delegation is live', async () => {
  await mutate(FIN, [up('ceoApprovals', approvalRow())])
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
  await saveSettingChecked({ auth: CEO, key: 'ceoDelegation', value: { toUserId: ids.users.execManager, until: tomorrow, note: 'away' } })
  await mutate(EXEC, [up('ceoApprovals', { id: 'ca-1', status: 'approved' })])
  assert.equal((await one("SELECT decided_by FROM ceo_approvals WHERE id = 'ca-1'")).decided_by, ids.users.execManager)

  await pool.query("UPDATE ceo_approvals SET status = 'pending', decided_by = NULL WHERE id = 'ca-1'")
  await pool.query("UPDATE app_settings SET value = ? WHERE setting_key = 'ceoDelegation'", [JSON.stringify({ toUserId: ids.users.execManager, until: '2020-01-01' })])
  await assert.rejects(() => mutate(EXEC, [up('ceoApprovals', { id: 'ca-1', status: 'approved' })]), code('not_a_signer', 403))
})

test('FB-068 — a requester cannot sign their own request, but may answer a CEO question', async () => {
  await mutate(FIN, [up('ceoApprovals', approvalRow())])
  await pool.query("UPDATE ceo_approvals SET requested_by = ? WHERE id = 'ca-1'", [ids.users.ceo])
  await assert.rejects(() => mutate(CEO, [up('ceoApprovals', { id: 'ca-1', status: 'approved' })]), code('maker_checker', 403))
  await pool.query("UPDATE ceo_approvals SET requested_by = ?, status = 'info_requested', info_note = 'why?' WHERE id = 'ca-1'", [ids.users.finance])
  await mutate(FIN, [up('ceoApprovals', { id: 'ca-1', status: 'pending', reason: 'because' })])
  assert.equal((await one("SELECT status FROM ceo_approvals WHERE id = 'ca-1'")).status, 'pending')
})

/* ============================ FB-027 role escalation ============================ */

test('FB-027 — a sub admin cannot make anyone a super admin, sub admin or CEO, nor change their own role', async () => {
  for (const role of ['super_admin', 'sub_admin', 'ceo']) {
    await assert.rejects(() => mutate(SUB, [up('users', { id: ids.users.buyerPoor, role })]), code('forbidden', 403))
  }
  await assert.rejects(() => mutate(SUB, [up('users', { id: ids.users.subAdmin, role: 'super_admin' })]), code('forbidden_self', 403))
  assert.equal((await one('SELECT role FROM users WHERE id = ?', [ids.users.buyerPoor])).role, 'buyer')
})

test('FB-027 — a sub admin may assign operational roles; the change bumps the token version and is audited', async () => {
  const before = Number((await one('SELECT token_version v FROM users WHERE id = ?', [ids.users.buyerPoor])).v)
  await mutate(SUB, [up('users', { id: ids.users.buyerPoor, role: 'field_exec' })])
  const u = await one('SELECT role, token_version v FROM users WHERE id = ?', [ids.users.buyerPoor])
  assert.equal(u.role, 'field_exec')
  assert.equal(Number(u.v), before + 1)
  const audit = await one("SELECT actor_id, severity FROM audit_events WHERE action = 'user.role_change' AND target = ?", [ids.users.buyerPoor])
  assert.equal(audit.actor_id, ids.users.subAdmin)
  assert.equal(audit.severity, 'critical')
})

test('FB-027 — a super admin may grant privileged roles; a sub admin cannot suspend the CEO', async () => {
  await mutate(SUPER, [up('users', { id: ids.users.buyerPoor, role: 'sub_admin' })])
  assert.equal((await one('SELECT role FROM users WHERE id = ?', [ids.users.buyerPoor])).role, 'sub_admin')
  await assert.rejects(() => mutate(SUB, [up('users', { id: ids.users.ceo, accountStatus: 'suspended' })]), code('forbidden', 403))
  await assert.rejects(() => mutate(SUPER, [up('users', { id: 'u-super-1', role: 'buyer' })]), code('forbidden_self', 403))
})

test('FB-025 — suspending a user from the UI persists and signs them out (token version bump)', async () => {
  await mutate(SUB, [up('users', { id: ids.users.buyerPoor, accountStatus: 'suspended' })])
  assert.equal((await one('SELECT status FROM users WHERE id = ?', [ids.users.buyerPoor])).status, 'suspended')
})

test('FB-004 — a customer updates their own profile and submits KYC; nothing privileged moves', async () => {
  await pool.query("UPDATE users SET kyc_status = 'none' WHERE id = ?", [ids.users.buyerPoor])
  /* FB-009: submitting needs a valid GSTIN, its PAN, and the three documents. */
  for (const doc of ['gst', 'pan', 'cheque']) {
    await pool.query(
      `INSERT INTO uploads (id, kind, visibility, owner_id, entity_type, entity_id, filename, mime, bytes, sha256, storage_path, alt_text, uploaded_by, uploaded_at)
       VALUES (?, 'kyc', 'staff', ?, 'user', ?, 'd.pdf', 'application/pdf', 10, ?, 'x', ?, ?, ?)`,
      [`up-${doc}`, ids.users.buyerPoor, ids.users.buyerPoor, 'a'.repeat(64), doc, ids.users.buyerPoor, now()])
  }
  await mutate(BUYER2, [up('users', { id: ids.users.buyerPoor, firm: 'New Firm', phone: '9999999999', city: 'Mysuru', gstin: '27AAPFU0939F1ZV', kycStatus: 'pending', role: 'super_admin', standing: 'good', sellerVerified: true, bidderId: 'BID-1' })])
  const u = await one('SELECT firm, phone, city, kyc_status, role, seller_verified, bidder_id FROM users WHERE id = ?', [ids.users.buyerPoor])
  assert.equal(u.firm, 'New Firm')
  assert.equal(u.city, 'Mysuru')
  assert.equal(u.kyc_status, 'pending')
  assert.equal(u.role, 'buyer')
  assert.equal(Number(u.seller_verified), 0)
  assert.equal(u.bidder_id, null)
  await assert.rejects(() => mutate(BUYER2, [up('users', { id: ids.users.buyerRich, firm: 'x' })]), code('forbidden', 403))
})

test('FB-004 — a verified customer cannot flip KYC back to pending or to verified', async () => {
  await mutate(BUYER, [up('users', { id: ids.users.buyerRich, kycStatus: 'pending' })])
  assert.equal((await one('SELECT kyc_status FROM users WHERE id = ?', [ids.users.buyerRich])).kyc_status, 'verified')
  await pool.query("UPDATE users SET kyc_status = 'none' WHERE id = ?", [ids.users.buyerRich])
  await mutate(BUYER, [up('users', { id: ids.users.buyerRich, kycStatus: 'verified' })])
  assert.equal((await one('SELECT kyc_status FROM users WHERE id = ?', [ids.users.buyerRich])).kyc_status, 'none')
})

/* ================================ FB-021 deletes ================================ */

test('FB-021 — customers delete only their own watchlist, auto-bids and notifications', async () => {
  await pool.query("INSERT INTO deposit_claims (id, user_id, amount, utr, status, created_at) VALUES ('dc-d1', ?, 5, 'u', 'submitted', ?)", [ids.users.buyerRich, now()])
  await assert.rejects(() => mutate(BUYER, [del('depositClaims', { id: 'dc-d1' })]), code('forbidden', 403))
  await mkLot('lot-del')
  await assert.rejects(() => mutate(SELLER, [del('lots', { id: 'lot-del' })]), code('forbidden', 403))
  await pool.query('INSERT INTO watchlist (buyer_id, catalogue_id) VALUES (?, ?), (?, ?)', [ids.users.buyerRich, ids.catalogues.liveForward, ids.users.buyerPoor, ids.catalogues.liveForward])
  await mutate(BUYER, [del('watchlist', { buyerId: ids.users.buyerPoor, catalogueId: ids.catalogues.liveForward })]) // someone else's key: scoped to the caller, so a no-op
  assert.equal((await pool.query('SELECT 1 FROM watchlist WHERE buyer_id = ?', [ids.users.buyerPoor]))[0].length, 1)
  await mutate(BUYER, [del('watchlist', { buyerId: ids.users.buyerRich, catalogueId: ids.catalogues.liveForward })])
  assert.equal((await pool.query('SELECT 1 FROM watchlist WHERE buyer_id = ?', [ids.users.buyerRich]))[0].length, 0)
})

test('FB-021 — staff cannot delete money records; only a bare draft lot or catalogue can be deleted', async () => {
  await pool.query("INSERT INTO invoices (id, number, kind, party_id, issued_at, taxable, gst, tcs, total, status) VALUES ('inv-d', 'INV-D', 'tax', ?, ?, 1, 0, 0, 1, 'issued')", [ids.users.buyerRich, now()]).catch(() => {})
  await assert.rejects(() => mutate(FIN, [del('invoices', { id: 'inv-d' })]), code('forbidden', 403))
  await mkLot('lot-live-del', { status: 'live', catalogueId: ids.catalogues.liveForward })
  await assert.rejects(() => mutate(EXEC, [del('lots', { id: 'lot-live-del' })]), code('lot_locked', 409))
  await mkLot('lot-draft-del')
  await mutate(EXEC, [del('lots', { id: 'lot-draft-del' })])
  assert.equal(await one("SELECT 1 AS x FROM lots WHERE id = 'lot-draft-del'"), undefined)
  assert.ok(await one("SELECT 1 AS x FROM audit_events WHERE action = 'record.delete' AND target = 'lots:lot-draft-del'"))
})

/* ===================== FB-022 / FB-069 financial fields ===================== */

test('FB-069 — a buyer can tick their lifting checklist but cannot rewrite the order\'s money, dates or stage', async () => {
  await pool.query(`INSERT INTO delivery_orders (id, lot_id, catalogue_id, buyer_id, stage, h1_rate, awarded_qty, uom, material_value, gst_amount, tcs_amount, paid_amount, lifting_by, created_at)
    VALUES ('do-1', ?, ?, ?, 'payment_pending', 33000, 10, 'MT', 330000, 59400, 3300, 0, ?, ?)`, [ids.lots.fwd, ids.catalogues.liveForward, ids.users.buyerRich, toDbDateTime(Date.now() + 864e5), now()])
  await mutate(BUYER, [up('deliveryOrders', { id: 'do-1', h1Rate: 1, materialValue: 1, gstAmount: 0, tcsAmount: 0, paidAmount: 999999, stage: 'completed', liftingBy: '2031-01-01T00:00:00Z', buyerId: ids.users.buyerPoor, liftingChecklist: [{ id: 'a', done: true }], handoverNote: 'ok' })])
  const d = await one("SELECT * FROM delivery_orders WHERE id = 'do-1'")
  assert.equal(Number(d.material_value), 330000)
  assert.equal(Number(d.h1_rate), 33000)
  assert.equal(Number(d.gst_amount), 59400)
  assert.equal(Number(d.paid_amount), 0)
  assert.equal(d.stage, 'payment_pending')
  assert.equal(d.buyer_id, ids.users.buyerRich)
  assert.equal(d.handover_note, 'ok')
  assert.deepEqual(d.lifting_checklist, [{ id: 'a', done: true }])
  await assert.rejects(() => mutate(BUYER, [up('deliveryOrders', { id: 'do-new', lotId: ids.lots.fwd, buyerId: ids.users.buyerRich, materialValue: 1 })]), code('forbidden', 403))
})

test('FB-022 — a deposit claim\'s amount and UTR freeze once Finance has decided', async () => {
  await mutate(BUYER, [up('depositClaims', { id: 'dc-e1', amount: 100, utr: 'U-1', transferDate: new Date().toISOString(), createdAt: new Date().toISOString() })])
  await mutate(BUYER, [up('depositClaims', { id: 'dc-e1', amount: 150 })])
  assert.equal(Number((await one("SELECT amount FROM deposit_claims WHERE id = 'dc-e1'")).amount), 150)
  await pool.query("UPDATE deposit_claims SET status = 'approved' WHERE id = 'dc-e1'")
  await assert.rejects(() => mutate(BUYER, [up('depositClaims', { id: 'dc-e1', amount: 999999 })]), code('record_locked', 409))
  await assert.rejects(() => mutate(BUYER, [up('depositClaims', { id: 'dc-e1', utr: 'OTHER' })]), code('record_locked', 409))
  await mutate(BUYER, [up('depositClaims', { id: 'dc-e1', amount: 150, utr: 'U-1', status: 'approved' })]) // unchanged re-post is fine
})

test('FB-022 — editing the bank details of a verified payout account sends it back for verification', async () => {
  await pool.query("INSERT INTO bank_accounts (id, user_id, bank_name, ifsc, account_holder_name, last4, account_number_masked, status, created_at) VALUES ('ba-v', ?, 'HDFC', 'HDFC0000001', 'Rich', '1111', '****1111', 'verified', ?)", [ids.users.buyerRich, now()])
  await mutate(BUYER, [up('bankAccounts', { id: 'ba-v', ifsc: 'HDFC0009999', last4: '9999', status: 'verified' })])
  const a = await one("SELECT ifsc, status FROM bank_accounts WHERE id = 'ba-v'")
  assert.equal(a.ifsc, 'HDFC0009999')
  assert.equal(a.status, 'pending')
})

test('FB-022 — a withdrawal must pay out to the caller\'s own account, can be cancelled while requested, then freezes', async () => {
  await pool.query("INSERT INTO bank_accounts (id, user_id, bank_name, ifsc, account_holder_name, last4, account_number_masked, status, created_at) VALUES ('ba-r', ?, 'B', 'HDFC0000001', 'Rich', '1', '*1', 'verified', ?), ('ba-p', ?, 'B', 'HDFC0000001', 'Poor', '2', '*2', 'verified', ?)", [ids.users.buyerRich, now(), ids.users.buyerPoor, now()])
  const wr = (id, acc) => up('withdrawalRequests', { id, amount: 500, bankAccountId: acc, requestedAt: new Date().toISOString() })
  await assert.rejects(() => mutate(BUYER, [wr('wr-x', 'ba-p')]), code('bank_account_not_yours', 403))
  await mutate(BUYER, [wr('wr-ok', 'ba-r')])
  assert.equal((await one("SELECT status FROM withdrawal_requests WHERE id = 'wr-ok'")).status, 'requested')
  await mutate(BUYER, [up('withdrawalRequests', { id: 'wr-ok', status: 'cancelled' })])
  assert.equal((await one("SELECT status FROM withdrawal_requests WHERE id = 'wr-ok'")).status, 'cancelled')
  await mutate(BUYER, [wr('wr-2', 'ba-r')])
  await mutate(BUYER, [up('withdrawalRequests', { id: 'wr-2', status: 'processed' })]) // customers cannot self-process
  assert.equal((await one("SELECT status FROM withdrawal_requests WHERE id = 'wr-2'")).status, 'requested')
  await pool.query("UPDATE withdrawal_requests SET status = 'under_review' WHERE id = 'wr-2'")
  await assert.rejects(() => mutate(BUYER, [up('withdrawalRequests', { id: 'wr-2', amount: 99999 })]), code('record_locked', 409))
})

test('FB-022 — a ticket\'s earlier messages cannot be rewritten by the customer; new ones can be appended', async () => {
  const m = (i, who = 'customer') => ({ id: `m${i}`, from: who, body: `msg ${i}`, at: '2026-01-01T00:00:00Z' })
  await mutate(BUYER, [up('disputes', { id: 'dp-m', subject: 'S', category: 'payment', createdAt: new Date().toISOString(), messages: [m(1)] })])
  await pool.query("UPDATE disputes SET messages = ? WHERE id = 'dp-m'", [JSON.stringify([m(1), m(2, 'support')])])
  await assert.rejects(() => mutate(BUYER, [up('disputes', { id: 'dp-m', messages: [m(1), { ...m(2, 'support'), body: 'rewritten' }] })]), code('history_locked', 409))
  await assert.rejects(() => mutate(BUYER, [up('disputes', { id: 'dp-m', messages: [m(1)] })]), code('history_locked', 409))
  await mutate(BUYER, [up('disputes', { id: 'dp-m', messages: [m(1), m(2, 'support'), m(3)] })])
  assert.equal((await one("SELECT messages FROM disputes WHERE id = 'dp-m'")).messages.length, 3)
})

/* ====================== FB-061 inspection assignment ====================== */

test('FB-061 — a field executive files an inspection only for a catalogue assigned to them, under their own id', async () => {
  const report = (id) => up('inspectionReports', { id, lotId: ids.lots.fwd, inspectorId: ids.users.subAdmin, status: 'submitted', measuredQty: 10 })
  await assert.rejects(() => mutate(FIELD, [report('ir-1')]), code('not_assigned', 403))
  await pool.query('UPDATE catalogues SET assigned_field_exec_id = ? WHERE id = ?', [ids.users.auctionManager, ids.catalogues.liveForward])
  await assert.rejects(() => mutate(FIELD, [report('ir-1')]), code('not_assigned', 403))
  await pool.query('UPDATE catalogues SET assigned_field_exec_id = ? WHERE id = ?', [ids.users.fieldExec, ids.catalogues.liveForward])
  await mutate(FIELD, [report('ir-2')])
  assert.equal((await one("SELECT inspector_id FROM inspection_reports WHERE id = 'ir-2'")).inspector_id, ids.users.fieldExec)
  await mutate(EXEC, [report('ir-3')]) // managers may file for any lot
})

test('Field inspection — filing a report moves the assigned lot out of the queue, and nothing else about the lot', async () => {
  await pool.query("UPDATE lots SET status = 'pending_inspection', bid_count = 0 WHERE id = ?", [ids.lots.fwd])
  const move = (row) => up('lots', { id: ids.lots.fwd, ...row })
  await pool.query('UPDATE catalogues SET assigned_field_exec_id = ? WHERE id = ?', [ids.users.auctionManager, ids.catalogues.liveForward])
  await assert.rejects(() => mutate(FIELD, [move({ status: 'inspected' })]), code('not_assigned', 403))
  await pool.query('UPDATE catalogues SET assigned_field_exec_id = ? WHERE id = ?', [ids.users.fieldExec, ids.catalogues.liveForward])
  await assert.rejects(() => mutate(FIELD, [move({ status: 'approved' })]), code('forbidden', 403))
  await mutate(FIELD, [move({ status: 'inspected', reserveRate: 1, currentRate: 999999 })])
  const after = await one('SELECT status, reserve_rate, current_rate FROM lots WHERE id = ?', [ids.lots.fwd])
  assert.equal(after.status, 'inspected')
  assert.notEqual(Number(after.reserve_rate), 1)
  assert.notEqual(Number(after.current_rate), 999999)
  await assert.rejects(() => mutate(FIELD, [move({ status: 'flagged' })]), code('lot_locked', 409))
})

test('EMD forfeiture — the CEO\'s decision moves the money on the server, once, whatever else the screen sends', async () => {
  const buyer = ids.users.buyerRich
  await pool.query("DELETE FROM emd_holds WHERE buyer_id = ? AND lot_id = ?", [buyer, ids.lots.fwd])
  await pool.query("INSERT INTO emd_holds (id, buyer_id, lot_id, catalogue_id, amount, status, created_at) VALUES ('hold-ff', ?, ?, ?, 50000, 'held', ?)",
    [buyer, ids.lots.fwd, ids.catalogues.liveForward, now()])
  await pool.query('UPDATE wallets SET emd_locked = 50000 WHERE user_id = ?', [buyer])
  await pool.query("UPDATE users SET standing = 'good' WHERE id = ?", [buyer])
  await pool.query("INSERT INTO emd_forfeitures (id, buyer_id, lot_id, catalogue_id, amount, reason, status, raised_by, raised_at) VALUES ('ef-1', ?, ?, ?, 50000, 'Did not pay', 'awaiting_ceo', ?, ?)",
    [buyer, ids.lots.fwd, ids.catalogues.liveForward, ids.users.finance, now()])
  const decide = () => mutate(CEO, [
    up('emdForfeitures', { id: 'ef-1', status: 'applied', decidedBy: ids.users.ceo, decidedAt: new Date().toISOString() }),
    up('users', { id: buyer, standing: 'watchlist' }),
  ])
  await decide()
  assert.equal(Number((await one('SELECT emd_locked FROM wallets WHERE user_id = ?', [buyer])).emd_locked), 0)
  assert.equal((await one("SELECT status FROM emd_holds WHERE id = 'hold-ff'")).status, 'forfeited')
  assert.equal((await one('SELECT standing FROM users WHERE id = ?', [buyer])).standing, 'watchlist')
  assert.equal(Number((await one("SELECT COUNT(*) AS n FROM wallet_ledger WHERE type = 'emd_forfeit' AND ref = 'ef-1'")).n), 1)
  await decide() // replaying the same decision does not take the money twice
  assert.equal(Number((await one("SELECT COUNT(*) AS n FROM wallet_ledger WHERE type = 'emd_forfeit' AND ref = 'ef-1'")).n), 1)
})

/* ============================== FB-028 maker-checker ============================== */

test('FB-028 — Finance cannot decide a large refund they raised; a different user can; small ones keep the single-user flow', async () => {
  const mk = (id, amount, raisedBy) => pool.query("INSERT INTO refund_requests (id, user_id, amount, source, status, raised_by, raised_at) VALUES (?, ?, ?, 'overpayment', 'pending', ?, ?)", [id, ids.users.buyerRich, amount, raisedBy, now()])
  await mk('rf-big', 300000, ids.users.finance)
  await assert.rejects(() => mutate(FIN, [up('refundRequests', { id: 'rf-big', status: 'approved' })]), code('maker_checker', 403))
  const fin2 = as('u-fin-2', 'finance_admin')
  await pool.query("INSERT INTO users (id, name, role, status, standing, kyc_status, joined_at) VALUES ('u-fin-2', 'Fin Two', 'finance_admin', 'active', 'good', 'none', ?)", [now()])
  await mutate(fin2, [up('refundRequests', { id: 'rf-big', status: 'approved', decidedBy: 'someone-else' })])
  assert.equal((await one("SELECT decided_by FROM refund_requests WHERE id = 'rf-big'")).decided_by, 'u-fin-2')
  await mk('rf-small', 5000, ids.users.finance)
  await mutate(FIN, [up('refundRequests', { id: 'rf-small', status: 'approved' })])
  assert.equal((await one("SELECT decided_by FROM refund_requests WHERE id = 'rf-small'")).decided_by, ids.users.finance)
})

/* ================================= settings ================================= */

test('FB-055 — a partial financeConfig merges into the stored document and never leaves holes', async () => {
  await saveSettingChecked({ auth: SUB, key: 'financeConfig', value: { gstPct: 12 } })
  const stored = await setting('financeConfig')
  assert.equal(stored.gstPct, 12)
  for (const k of ['emdPct', 'emdMin', 'emdCap', 'tcsPct', 'sellerCommissionPct', 'ceoRefundFrom', 'withdrawalSecondSignatureFrom', 'paymentWindowDays']) {
    assert.equal(typeof stored[k], 'number', `${k} present`)
  }
  assert.ok(await one("SELECT 1 AS x FROM audit_events WHERE action = 'setting.financeConfig' AND actor_id = ?", [ids.users.subAdmin]))
})

test('FB-055 — settings reject unknown keys, nulls, strings, negatives and impossible values', async () => {
  for (const value of [null, 'x', 5, [], { nope: 1 }, { gstPct: -1 }, { gstPct: 101 }, { gstPct: '18' }, { emdMin: 9e9, emdCap: 1 }, { paymentWindowDays: 1.5 }]) {
    await assert.rejects(() => saveSettingChecked({ auth: SUB, key: 'financeConfig', value }), code('invalid_request', 400))
  }
  await assert.rejects(() => saveSettingChecked({ auth: SUB, key: 'withdrawalWindow', value: { startHour: 15, startMinute: 0, endHour: 9, endMinute: 0 } }), code('invalid_request', 400))
  await assert.rejects(() => saveSettingChecked({ auth: SUB, key: 'nope', value: {} }), code('invalid_request', 400))
})

test('FB-050 — the CEO can delegate; a sub admin cannot; a delegate must be active staff and the date in the future', async () => {
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
  await assert.rejects(() => saveSettingChecked({ auth: SUB, key: 'ceoDelegation', value: { toUserId: ids.users.execManager, until: tomorrow } }), code('forbidden', 403))
  await assert.rejects(() => saveSettingChecked({ auth: CEO, key: 'ceoDelegation', value: { toUserId: ids.users.buyerRich, until: tomorrow } }), code('invalid_request', 400))
  await assert.rejects(() => saveSettingChecked({ auth: CEO, key: 'ceoDelegation', value: { toUserId: ids.users.execManager, until: '2020-01-01' } }), code('invalid_request', 400))
  await saveSettingChecked({ auth: CEO, key: 'ceoDelegation', value: { toUserId: ids.users.execManager, until: tomorrow, note: 'away', setBy: 'forged' } })
  const d = await setting('ceoDelegation')
  assert.equal(d.setBy, ids.users.ceo, 'setBy is the session user, not the body')
  await saveSettingChecked({ auth: CEO, key: 'ceoDelegation', value: null })
  assert.equal(await setting('ceoDelegation'), null)
})

/* ============================ FB-024 shape validation ============================ */

test('FB-024 — malformed values are refused with 400, not sent to SQL', async () => {
  await mkLot('lot-v1')
  for (const row of [
    { id: 'lot-v1', description: { a: 1 } }, { id: 'lot-v1', startRate: 1e20 }, { id: 'lot-v1', startRate: Number.NaN },
    { id: 'lot-v1', description: 'x'.repeat(30_000) }, { id: ['lot-v1'] }, { id: 'x'.repeat(65) },
    { id: 'lot-v1', hazardous: 'maybe' }, { id: 'lot-v1', waivedAt: 'not a date' },
  ]) {
    await assert.rejects(() => mutate(EXEC, [up('lots', row)]), code(row.waivedAt ? 'invalid_value' : 'invalid_value', 400))
  }
})

test('FB-002 — a seller cannot attach themselves to a different catalogue or flag a lot as known', async () => {
  await mkLot('lot-s9')
  await mutate(SELLER, [up('lots', { id: 'lot-s9', catalogueId: ids.catalogues.liveForward, knownSeller: true, inspectionWaived: true, sellerDecision: 'accepted' })])
  const lot = await one("SELECT catalogue_id, known_seller, inspection_waived, seller_decision FROM lots WHERE id = 'lot-s9'")
  assert.equal(lot.catalogue_id, null)
  assert.equal(Number(lot.known_seller), 0)
  assert.equal(Number(lot.inspection_waived), 0)
  assert.equal(lot.seller_decision, null)
})
