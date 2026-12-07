/* ---------------------------------------------------------------------------
   FB-003 / FB-035 — EMD and wallet money is server-owned and ledger-backed.

   Invariants asserted throughout:
     (a) wallet.balance  = opening balance + SUM(wallet_ledger.amount)
     (b) wallet.emd_locked = SUM(emd_holds.amount WHERE status = 'held')
   so no code path can create or destroy a rupee without a ledger row.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { fundEmd, creditWallet, placeBid } from '../../src/auction/bidding.mjs'
import { saveSelection, saveWallet } from '../../src/persistence/mutate.mjs'
import { tick } from '../../src/jobs/scheduler.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

const OPEN = { catalogueId: ids.catalogues.emdOpen }
const wallet = async (userId) => {
  const [[w]] = await pool.query('SELECT balance, emd_locked FROM wallets WHERE user_id = ?', [userId])
  return { balance: Number(w.balance), locked: Number(w.emd_locked) }
}
const held = async (userId) => {
  const [[r]] = await pool.query(
    "SELECT COALESCE(SUM(amount),0) s FROM emd_holds WHERE buyer_id = ? AND status = 'held' AND COALESCE(note, '') <> 'fixture'", [userId])
  return Number(r.s)
}
const ledgerSum = async (userId) => {
  const [[r]] = await pool.query('SELECT COALESCE(SUM(amount),0) s FROM wallet_ledger WHERE user_id = ?', [userId])
  return Number(r.s)
}
async function assertInvariants(userId, opening) {
  const w = await wallet(userId)
  assert.equal(w.balance, opening + await ledgerSum(userId), `balance must equal opening + ledger for ${userId}`)
  assert.equal(w.locked, await held(userId), `emd_locked must equal held holds for ${userId}`)
}
const expectCode = (code, status) => (err) => {
  assert.equal(err.code, code, `expected ${code}, got ${err.code}: ${err.message}`)
  if (status) assert.equal(err.status, status)
  return true
}

/* --------------------------------- fundEmd --------------------------------- */

async function topUp(userId, balance) {
  await pool.query('UPDATE wallets SET balance = ? WHERE user_id = ?', [balance, userId])
  return balance
}

test('fundEmd — writes a held hold, a ledger lock row and the mirror flag together', async () => {
  const opening = await topUp(ids.users.buyerPoor, 10_000)
  const res = await fundEmd({ buyerId: ids.users.buyerPoor, ...OPEN, lotIds: [ids.lots.emdOpen], idempotencyKey: 'k-fund-0001' })
  assert.equal(res.amount, 2_000)
  const [[hold]] = await pool.query('SELECT status, amount, lock_ledger_id FROM emd_holds WHERE buyer_id = ? AND lot_id = ?',
    [ids.users.buyerPoor, ids.lots.emdOpen])
  assert.equal(hold.status, 'held')
  assert.equal(Number(hold.amount), 2_000)
  assert.ok(hold.lock_ledger_id)
  const [[flag]] = await pool.query('SELECT emd_funded FROM selection_lots WHERE buyer_id = ? AND lot_id = ?',
    [ids.users.buyerPoor, ids.lots.emdOpen])
  assert.equal(Number(flag.emd_funded), 1)
  await assertInvariants(ids.users.buyerPoor, opening)
})

test('fundEmd — replaying the same Idempotency-Key does not lock twice', async () => {
  const args = { buyerId: ids.users.buyerRich, ...OPEN, lotIds: [ids.lots.emdOpen], idempotencyKey: 'k-replay-0001' }
  const first = await fundEmd(args)
  const second = await fundEmd(args)
  assert.equal(first.replayed ?? false, false)
  assert.equal(second.replayed, true)
  assert.deepEqual(second.funded, first.funded)
  const [[n]] = await pool.query("SELECT COUNT(*) n FROM wallet_ledger WHERE user_id = ? AND type = 'emd_lock'", [ids.users.buyerRich])
  assert.equal(Number(n.n), 1)
  await assertInvariants(ids.users.buyerRich, 100_000)
})

test('fundEmd — two parallel requests for the same lot lock the money exactly once', async () => {
  const run = (key) => fundEmd({ buyerId: ids.users.buyerRich, ...OPEN, lotIds: [ids.lots.emdOpen], idempotencyKey: key })
  await Promise.all([run('k-par-000001'), run('k-par-000002')])
  const [[n]] = await pool.query("SELECT COUNT(*) n FROM emd_holds WHERE buyer_id = ? AND lot_id = ?", [ids.users.buyerRich, ids.lots.emdOpen])
  assert.equal(Number(n.n), 1)
  assert.equal((await wallet(ids.users.buyerRich)).locked, 2_000)
  await assertInvariants(ids.users.buyerRich, 100_000)
})

test('fundEmd — only an active buyer may fund', async () => {
  await assert.rejects(() => fundEmd({ buyerId: ids.users.seller, ...OPEN, lotIds: [ids.lots.emdOpen] }), expectCode('bidder_not_buyer', 403))
  await assert.rejects(() => fundEmd({ buyerId: ids.users.finance, ...OPEN, lotIds: [ids.lots.emdOpen] }), expectCode('bidder_not_buyer', 403))
})

test('fundEmd — never takes the balance below zero', async () => {
  await assert.rejects(
    () => fundEmd({ buyerId: ids.users.buyerPoor, ...OPEN, lotIds: [ids.lots.emdExpensive] }),
    (err) => err.status === 409)
  assert.equal((await wallet(ids.users.buyerPoor)).balance, 1_000)
})

/* ------------------------- client cannot mint EMD -------------------------- */

test('FB-003 — saveSelection ignores emdFundedLotIds: nothing becomes funded without fundEmd', async () => {
  await saveSelection({
    buyerId: ids.users.buyerPoor, catalogueId: ids.catalogues.emdOpen,
    lotIds: [ids.lots.emdOpen], emdFundedLotIds: [ids.lots.emdOpen],
  })
  const [[row]] = await pool.query('SELECT emd_funded FROM selection_lots WHERE buyer_id = ? AND lot_id = ?',
    [ids.users.buyerPoor, ids.lots.emdOpen])
  assert.equal(Number(row.emd_funded), 0)
  assert.equal((await wallet(ids.users.buyerPoor)).balance, 1_000)
  await assert.rejects(
    () => placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerUnfunded, rate: 30_000 }), expectCode('emd_required'))
})

test('FB-003 — saveSelection keeps a funded lot funded and refuses to drop it (409)', async () => {
  await assert.rejects(
    () => saveSelection({ buyerId: ids.users.buyerRich, catalogueId: ids.catalogues.emdOpen, lotIds: [], emdFundedLotIds: [] }),
    expectCode('emd_locked', 409))
  const [[row]] = await pool.query('SELECT emd_funded FROM selection_lots WHERE buyer_id = ? AND lot_id = ?',
    [ids.users.buyerRich, ids.lots.emdAlreadyFunded])
  assert.equal(Number(row.emd_funded), 1)
  // including it keeps everything intact
  await saveSelection({ buyerId: ids.users.buyerRich, catalogueId: ids.catalogues.emdOpen, lotIds: [ids.lots.emdAlreadyFunded, ids.lots.emdOpen] })
  const [rows] = await pool.query('SELECT lot_id, emd_funded FROM selection_lots WHERE buyer_id = ? AND catalogue_id = ? ORDER BY lot_id',
    [ids.users.buyerRich, ids.catalogues.emdOpen])
  assert.deepEqual(rows.map((r) => [r.lot_id, Number(r.emd_funded)]),
    [[ids.lots.emdAlreadyFunded, 1], [ids.lots.emdOpen, 0]].sort())
})

test('FB-003 — saveWallet ignores client-supplied balances and non-ledger entry types', async () => {
  await saveWallet({
    userId: ids.users.buyerPoor, balance: 9_999_999, emdLocked: 0,
    ledger: [{ id: 'led-forged-1', at: new Date().toISOString(), type: 'emd_release', amount: 50_000, ref: 'x', note: 'forged' }],
  })
  assert.deepEqual(await wallet(ids.users.buyerPoor), { balance: 1_000, locked: 0 })
  const [[n]] = await pool.query("SELECT COUNT(*) n FROM wallet_ledger WHERE id = 'led-forged-1'")
  assert.equal(Number(n.n), 0)
})

test('FB-003 — saveWallet applies only NEW topup/refund/withdraw entries, once, as deltas', async () => {
  const entry = { id: 'led-ok-1', at: new Date().toISOString(), type: 'topup', amount: 700, ref: 'UTR1', note: 'verified deposit' }
  await saveWallet({ userId: ids.users.buyerPoor, balance: 0, emdLocked: 0, ledger: [entry] })
  await saveWallet({ userId: ids.users.buyerPoor, balance: 0, emdLocked: 0, ledger: [entry] }) // replay
  assert.equal((await wallet(ids.users.buyerPoor)).balance, 1_700)
  await assertInvariants(ids.users.buyerPoor, 1_000)
})

/* -------------------------- creditWallet (FB-035) -------------------------- */

async function approvedClaim(id = 'dc-1', userId = ids.users.buyerPoor, amount = 5_000, status = 'approved') {
  await pool.query(
    `INSERT INTO deposit_claims (id, user_id, amount, utr, transfer_date, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, amount, `UTR-${id}`, toDbDateTime(Date.now()), status, toDbDateTime(Date.now())])
  return id
}

test('FB-035 — creditWallet needs an idempotency key', async () => {
  const claim = await approvedClaim()
  await assert.rejects(
    () => creditWallet({ userId: ids.users.buyerPoor, amount: 500, type: 'topup', depositClaimId: claim }),
    expectCode('idempotency_key_required', 400))
})

test('FB-035 — a topup must reference an approved deposit claim of the same user', async () => {
  await assert.rejects(
    () => creditWallet({ userId: ids.users.buyerPoor, amount: 500, type: 'topup', idempotencyKey: 'k-credit-0001' }),
    expectCode('deposit_claim_required', 409))
  const pending = await approvedClaim('dc-pending', ids.users.buyerPoor, 5_000, 'submitted')
  await assert.rejects(
    () => creditWallet({ userId: ids.users.buyerPoor, amount: 500, type: 'topup', depositClaimId: pending, idempotencyKey: 'k-credit-0002' }),
    expectCode('deposit_claim_required', 409))
  const others = await approvedClaim('dc-other', ids.users.buyerRich, 5_000)
  await assert.rejects(
    () => creditWallet({ userId: ids.users.buyerPoor, amount: 500, type: 'topup', depositClaimId: others, idempotencyKey: 'k-credit-0003' }),
    expectCode('deposit_claim_required', 409))
  assert.equal((await wallet(ids.users.buyerPoor)).balance, 1_000)
})

test('FB-035 — the same key replays the original result; a claim cannot be credited beyond its amount', async () => {
  const claim = await approvedClaim('dc-1', ids.users.buyerPoor, 1_000)
  const a = { userId: ids.users.buyerPoor, amount: 600, type: 'topup', depositClaimId: claim, idempotencyKey: 'k-credit-1001' }
  const first = await creditWallet(a)
  const again = await creditWallet(a)
  assert.equal(again.replayed, true)
  assert.equal(again.entry.id, first.entry.id)
  assert.equal((await wallet(ids.users.buyerPoor)).balance, 1_600)
  await assert.rejects(
    () => creditWallet({ ...a, amount: 600, idempotencyKey: 'k-credit-1002' }),
    expectCode('deposit_already_credited', 409))
  const ok = await creditWallet({ ...a, amount: 400, idempotencyKey: 'k-credit-1003' })
  assert.equal(ok.wallet.balance, 2_000)
  await assertInvariants(ids.users.buyerPoor, 1_000)
})

test('FB-035 — creditWallet enforces the configured ceiling and rejects bad amounts', async () => {
  const claim = await approvedClaim('dc-big', ids.users.buyerPoor, 99_999_999_999)
  const base = { userId: ids.users.buyerPoor, type: 'topup', depositClaimId: claim }
  await assert.rejects(() => creditWallet({ ...base, amount: 99_999_999_999, idempotencyKey: 'k-credit-2001' }), expectCode('amount_too_large', 400))
  for (const [i, amount] of [0, -5, null, '500', Number.NaN, 10.123].entries()) {
    await assert.rejects(() => creditWallet({ ...base, amount, idempotencyKey: `k-credit-300${i}` }), expectCode('invalid_amount', 400))
  }
  assert.equal((await wallet(ids.users.buyerPoor)).balance, 1_000)
})

test('FB-035 — only topup and refund credits are accepted', async () => {
  await assert.rejects(
    () => creditWallet({ userId: ids.users.buyerPoor, amount: 500, type: 'emd_release', ref: 'x', idempotencyKey: 'k-credit-4001' }),
    expectCode('invalid_type', 400))
})

/* --------------------- close: release only what was held -------------------- */

async function expire(lotId) {
  await pool.query('UPDATE lots SET ends_at = ? WHERE id = ?', [toDbDateTime(Date.now() - 5_000), lotId])
}

test('FB-003 — on close, non-winners\' held EMD is released with a ledger row; the winner\'s hold stays held', async () => {
  // buyerRich wins, buyerPoor loses. Fund via the real path so ledger and wallet agree.
  const poorOpening = await topUp(ids.users.buyerPoor, 10_000)
  await pool.query('UPDATE lots SET pre_bid_emd = 2000 WHERE id = ?', [ids.lots.fwd])
  await pool.query("DELETE FROM emd_holds WHERE lot_id = ?", [ids.lots.fwd])
  await pool.query("DELETE FROM selection_lots WHERE lot_id = ?", [ids.lots.fwd])
  await pool.query("UPDATE catalogues SET status = 'upcoming', starts_at = ?, emd_deadline = ?, emd_opens_at = ? WHERE id = ?",
    [toDbDateTime(Date.now() + 86_400_000 * 10), toDbDateTime(Date.now() + 86_400_000 * 5), toDbDateTime(Date.now() - 86_400_000), ids.catalogues.liveForward])
  await fundEmd({ buyerId: ids.users.buyerRich, catalogueId: ids.catalogues.liveForward, lotIds: [ids.lots.fwd], idempotencyKey: 'k-close-0001' })
  await fundEmd({ buyerId: ids.users.buyerPoor, catalogueId: ids.catalogues.liveForward, lotIds: [ids.lots.fwd], idempotencyKey: 'k-close-0002' })
  await pool.query("UPDATE catalogues SET status = 'live', starts_at = ? WHERE id = ?", [toDbDateTime(Date.now() - 3_600_000), ids.catalogues.liveForward])

  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerPoor, rate: 30_000 })
  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerRich, rate: 33_000 }) // >= reserve 32 000
  await expire(ids.lots.fwd)
  await tick()

  const [[lot]] = await pool.query('SELECT status FROM lots WHERE id = ?', [ids.lots.fwd])
  assert.equal(lot.status, 'sold')
  const [[poorHold]] = await pool.query('SELECT status FROM emd_holds WHERE buyer_id = ? AND lot_id = ?', [ids.users.buyerPoor, ids.lots.fwd])
  const [[richHold]] = await pool.query('SELECT status FROM emd_holds WHERE buyer_id = ? AND lot_id = ?', [ids.users.buyerRich, ids.lots.fwd])
  assert.equal(poorHold.status, 'released')
  assert.equal(richHold.status, 'held')
  await assertInvariants(ids.users.buyerPoor, poorOpening)
  assert.equal((await wallet(ids.users.buyerPoor)).balance, poorOpening) // locked then released: whole again
})

test('FB-003 — a free "funded" flag with no hold earns no refund when the lot closes unsold (no minted money)', async () => {
  await pool.query(
    'INSERT INTO selection_lots (buyer_id, catalogue_id, lot_id, emd_funded) VALUES (?, ?, ?, 1)',
    [ids.users.buyerUnfunded, ids.catalogues.liveForward, ids.lots.fwd])
  await expire(ids.lots.fwd)
  await tick()
  assert.deepEqual(await wallet(ids.users.buyerUnfunded), { balance: 100_000, locked: 0 })
  const [[n]] = await pool.query("SELECT COUNT(*) n FROM wallet_ledger WHERE user_id = ?", [ids.users.buyerUnfunded])
  assert.equal(Number(n.n), 0)
  const [[flag]] = await pool.query('SELECT emd_funded FROM selection_lots WHERE buyer_id = ? AND lot_id = ?', [ids.users.buyerUnfunded, ids.lots.fwd])
  assert.equal(Number(flag.emd_funded), 0, 'the unbacked flag is cleared')
})

test('FB-001 — a leader whose hold was released after bidding cannot win; the next eligible bidder is awarded', async () => {
  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerPoor, rate: 33_000 })
  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerRich, rate: 33_500 }) // leader
  await pool.query("UPDATE emd_holds SET status = 'released' WHERE buyer_id = ? AND lot_id = ?", [ids.users.buyerRich, ids.lots.fwd])
  await expire(ids.lots.fwd)
  await tick()
  const [[lot]] = await pool.query('SELECT status, result_h1_rate FROM lots WHERE id = ?', [ids.lots.fwd])
  assert.equal(lot.status, 'sold')
  assert.equal(Number(lot.result_h1_rate), 33_000)
  const [orders] = await pool.query('SELECT buyer_id FROM delivery_orders WHERE lot_id = ?', [ids.lots.fwd])
  assert.deepEqual(orders.map((o) => o.buyer_id), [ids.users.buyerPoor])
})

test('FB-001 — when no bidder is still eligible, the lot closes unsold and raises no order', async () => {
  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerRich, rate: 33_500 })
  await pool.query("UPDATE users SET status = 'suspended' WHERE id = ?", [ids.users.buyerRich])
  await expire(ids.lots.fwd)
  await tick()
  const [[lot]] = await pool.query('SELECT status FROM lots WHERE id = ?', [ids.lots.fwd])
  assert.equal(lot.status, 'unsold')
  const [orders] = await pool.query('SELECT id FROM delivery_orders WHERE lot_id = ?', [ids.lots.fwd])
  assert.equal(orders.length, 0)
})

/* ------------------------ randomized ledger invariant ----------------------- */

test('wallet invariants hold after 200 randomized fund / replay / credit operations', async () => {
  let seed = 12345
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
  const claim = await approvedClaim('dc-rand', ids.users.buyerRich, 5_000_000)
  const lotsOpen = [ids.lots.emdOpen]
  let keyN = 0
  const keys = []
  for (let i = 0; i < 200; i++) {
    const r = rnd()
    try {
      if (r < 0.35) {
        const key = `k-rand-${String(keyN++).padStart(6, '0')}`
        keys.push(key)
        await fundEmd({ buyerId: ids.users.buyerRich, ...OPEN, lotIds: lotsOpen, idempotencyKey: key })
      } else if (r < 0.6 && keys.length) {
        await fundEmd({ buyerId: ids.users.buyerRich, ...OPEN, lotIds: lotsOpen, idempotencyKey: keys[Math.floor(rnd() * keys.length)] })
      } else if (r < 0.85) {
        const key = `k-rand-c${String(keyN++).padStart(6, '0')}`
        await creditWallet({ userId: ids.users.buyerRich, amount: Math.ceil(rnd() * 1000), type: 'topup', depositClaimId: claim, idempotencyKey: key })
      } else {
        await fundEmd({ buyerId: ids.users.buyerPoor, ...OPEN, lotIds: [ids.lots.emdExpensive], idempotencyKey: `k-rand-x${keyN++}` }).catch(() => {})
      }
    } catch (e) { assert.ok(e.expected || e.status, `unexpected error ${e.message}`) }
  }
  await assertInvariants(ids.users.buyerRich, 100_000)
  await assertInvariants(ids.users.buyerPoor, 1_000)
})

/* ===================== simulated top-up (demo money only) ===================== */

import { simulateTopUp } from '../../src/finance/demoMoney.mjs'

test('demo money — off by default: a production-style server answers 404 and nothing changes', async () => {
  delete process.env.DEMO_MONEY
  await assert.rejects(() => simulateTopUp({ auth: { userId: ids.users.buyerRich, role: 'buyer' }, amount: 20_000, idempotencyKey: 'demo-key-0001' }),
    (e) => e.code === 'demo_money_disabled' && e.status === 404)
  const [[w]] = await pool.query('SELECT balance FROM wallets WHERE user_id = ?', [ids.users.buyerRich])
  assert.equal(Number(w.balance), 100_000)
})

test('demo money — when enabled it leaves a ledger credit and a simulated claim, once per key', async () => {
  process.env.DEMO_MONEY = '1'
  try {
    const auth = { userId: ids.users.buyerRich, role: 'buyer' }
    const first = await simulateTopUp({ auth, amount: 25_000, idempotencyKey: 'demo-key-0002' })
    const again = await simulateTopUp({ auth, amount: 25_000, idempotencyKey: 'demo-key-0002' })
    assert.equal(again.replayed, true)
    const [[w]] = await pool.query('SELECT balance FROM wallets WHERE user_id = ?', [auth.userId])
    assert.equal(Number(w.balance), 125_000, 'credited exactly once')
    const [[c]] = await pool.query(`SELECT utr, status FROM deposit_claims WHERE user_id = ? AND utr LIKE 'SIM-%'`, [auth.userId])
    assert.equal(c.status, 'approved')
    assert.ok(first.entry.note.includes('Simulated'))
    for (const bad of [5_000, 2_000_000, -1, '25000', 25_000.123]) {
      await assert.rejects(() => simulateTopUp({ auth, amount: bad, idempotencyKey: `demo-key-${String(bad).length}xx9` }), (e) => e.code === 'invalid_amount')
    }
    await assert.rejects(() => simulateTopUp({ auth: { userId: ids.users.finance, role: 'finance_admin' }, amount: 20_000, idempotencyKey: 'demo-key-0003' }), (e) => e.status === 403)
    await assert.rejects(() => simulateTopUp({ auth, amount: 20_000, idempotencyKey: 'short' }), (e) => e.code === 'idempotency_key_required')
  } finally { delete process.env.DEMO_MONEY }
})
