/* ---------------------------------------------------------------------------
   FB-001 / FB-014 — who may bid, and what a valid rate looks like.

   These tests assert the NEW rules (the characterization suite keeps asserting
   the unchanged ones). Every refusal is a 403/400 with a stable `code` so the
   client can show the right message.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { placeBid } from '../../src/auction/bidding.mjs'
import { resetDb, ids, giveHold } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

const bid = (bidderId, rate = 30_000, lotId = ids.lots.fwd) => placeBid({ lotId, bidderId, rate })
const refused = (code, status = 403) => (err) => {
  assert.equal(err.code, code, `expected code ${code}, got ${err.code} (${err.message})`)
  assert.equal(err.status, status)
  return true
}

async function leaderOf(lotId) {
  const [[lot]] = await pool.query('SELECT leading_bidder_id, bid_count FROM lots WHERE id = ?', [lotId])
  return lot
}

test('FB-001 — the lot\'s own seller account cannot bid on it', async () => {
  await assert.rejects(() => bid(ids.users.seller), refused('bidder_not_buyer'))
  assert.equal((await leaderOf(ids.lots.fwd)).bid_count, 0)
})

test('FB-001 — a buyer-role user who is also the lot\'s seller cannot bid (self-bid)', async () => {
  await pool.query('UPDATE lots SET seller_id = ? WHERE id = ?', [ids.users.buyerRich, ids.lots.fwd])
  await assert.rejects(() => bid(ids.users.buyerRich), refused('seller_self_bid'))
})

for (const [label, userId] of [
  ['finance', ids.users.finance],
  ['CEO', ids.users.ceo],
  ['field executive', ids.users.fieldExec],
  ['auction manager', ids.users.auctionManager],
  ['sub admin', ids.users.subAdmin],
]) {
  test(`FB-001 — a ${label} account cannot bid`, async () => {
    await assert.rejects(() => bid(userId), refused('bidder_not_buyer'))
    assert.equal((await leaderOf(ids.lots.fwd)).bid_count, 0)
  })
}

test('FB-001 — a buyer whose KYC is not verified cannot bid', async () => {
  await giveHold(ids.users.buyerNoKyc, ids.lots.fwd, ids.catalogues.liveForward)
  await assert.rejects(() => bid(ids.users.buyerNoKyc), refused('not_approved'))
})

test('FB-001 — a suspended account cannot bid', async () => {
  await giveHold(ids.users.buyerSuspended, ids.lots.fwd, ids.catalogues.liveForward)
  await assert.rejects(() => bid(ids.users.buyerSuspended), refused('account_restricted'))
})

test('FB-001 — a defaulter cannot bid even when funded', async () => {
  await giveHold(ids.users.buyerDefaulter, ids.lots.fwd, ids.catalogues.liveForward)
  await assert.rejects(() => bid(ids.users.buyerDefaulter), refused('account_restricted'))
})

test('FB-001 — a verified buyer with no EMD hold cannot bid on a lot that requires EMD', async () => {
  await assert.rejects(() => bid(ids.users.buyerUnfunded), refused('emd_required'))
  assert.equal((await leaderOf(ids.lots.fwd)).bid_count, 0)
})

test('FB-001 — a flag-only "funded" row without a held EMD hold does not count', async () => {
  await pool.query(
    'INSERT INTO selection_lots (buyer_id, catalogue_id, lot_id, emd_funded) VALUES (?, ?, ?, 1)',
    [ids.users.buyerUnfunded, ids.catalogues.liveForward, ids.lots.fwd])
  await assert.rejects(() => bid(ids.users.buyerUnfunded), refused('emd_required'))
})

test('FB-001 — a released hold no longer qualifies', async () => {
  await giveHold(ids.users.buyerUnfunded, ids.lots.fwd, ids.catalogues.liveForward)
  await pool.query("UPDATE emd_holds SET status = 'released' WHERE buyer_id = ?", [ids.users.buyerUnfunded])
  await assert.rejects(() => bid(ids.users.buyerUnfunded), refused('emd_required'))
})

test('FB-001 — an approved EMD exemption only reopens the funding window; it does not waive EMD', async () => {
  /* fundEmd treats an exemption as "may still fund after the deadline". Treating
     it as a waiver would let anyone request one and bid for free. Whether some
     buyers should bid with no EMD at all is client decision D2. */
  await assert.rejects(() => bid(ids.users.buyerExempt), refused('emd_required'))
})

test('FB-001 — a funded, verified, active buyer can bid; the bid is recorded and leads', async () => {
  const res = await bid(ids.users.buyerRich)
  assert.equal(res.ok, true)
  assert.equal((await leaderOf(ids.lots.fwd)).leading_bidder_id, ids.users.buyerRich)
})

test('FB-001 — a lot that requires no EMD (pre_bid_emd = 0) is open to any verified buyer', async () => {
  await pool.query('UPDATE lots SET pre_bid_emd = 0 WHERE id = ?', [ids.lots.fwd])
  const res = await bid(ids.users.buyerUnfunded)
  assert.equal(res.ok, true)
})

test('FB-001 — a sealed tender offer follows the same eligibility rules', async () => {
  await assert.rejects(
    () => placeBid({ lotId: ids.lots.tender, bidderId: ids.users.buyerUnfunded, rate: 25_000 }),
    refused('emd_required'))
  await assert.rejects(
    () => placeBid({ lotId: ids.lots.tender, bidderId: ids.users.seller, rate: 25_000 }),
    refused('bidder_not_buyer'))
})

test('FB-001 — a bidder id that does not exist is refused, not crashed on', async () => {
  await assert.rejects(() => bid('u-nobody'), refused('bidder_not_buyer'))
})

/* ------------------------------ FB-014: rates ------------------------------ */

for (const [label, rate] of [
  ['null', null],
  ['an empty string', ''],
  ['a numeric string', '30000'],
  ['NaN', Number.NaN],
  ['Infinity', Infinity],
  ['a negative number', -5],
  ['zero', 0],
  ['an absurd 1e15', 1e15],
  ['three decimals', 30_000.123],
  ['an object', { rate: 1 }],
]) {
  test(`FB-014 — a rate of ${label} is refused with invalid_rate (400), never a 500`, async () => {
    await assert.rejects(() => bid(ids.users.buyerRich, rate), refused('invalid_rate', 400))
    assert.equal((await leaderOf(ids.lots.fwd)).bid_count, 0)
  })
}

test('FB-014 — two decimal places are accepted and stored exactly', async () => {
  const res = await bid(ids.users.buyerRich, 30_000.25)
  assert.equal(res.bid.rate, 30_000.25)
})

/* ---------------------- concurrency stays exactly-one ---------------------- */

test('FB-001 — the eligibility checks do not break serialization: 3 parallel equal bids, exactly one accepted', async () => {
  const results = await Promise.allSettled([
    bid(ids.users.buyerRich, 30_000),
    bid(ids.users.buyerPoor, 30_000),
    bid(ids.users.buyerRich, 30_000),
  ])
  const ok = results.filter((r) => r.status === 'fulfilled')
  assert.equal(ok.length, 1)
  const [[row]] = await pool.query('SELECT COUNT(*) n FROM bids WHERE lot_id = ?', [ids.lots.fwd])
  assert.equal(Number(row.n), 1)
  assert.equal((await leaderOf(ids.lots.fwd)).bid_count, 1)
})
