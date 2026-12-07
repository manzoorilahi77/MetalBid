/* ---------------------------------------------------------------------------
   D1 (bid jumps), D5 (leader re-bid, server-side auto-bid) and D6 (notice
   before bidding starts). Real functions, real database.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import { placeBid } from '../../src/auction/bidding.mjs'
import { settleLot, settleForOps } from '../../src/auction/autobid.mjs'
import { authorizeOps } from '../../src/persistence/policy.mjs'
import { applyMutations } from '../../src/persistence/mutate.mjs'
import { getBuyerData } from '../../src/readmodels/buyer.mjs'
import { getHomeData } from '../../src/readmodels/home.mjs'
import { resetDb, ids, giveHold } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

const LOT = ids.lots.fwd                  // start 30000, step 500, 10 MT
const RICH = ids.users.buyerRich
const POOR = ids.users.buyerPoor
const THIRD = ids.users.buyerUnfunded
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
const bid = (bidderId, rate, extra = {}, lotId = LOT) => placeBid({ lotId, bidderId, rate, ...extra })
const lot = async (lotId = LOT) => {
  const l = await one('SELECT current_rate, leading_bidder_id, bid_count, extensions FROM lots WHERE id = ?', [lotId])
  return { rate: l.current_rate === null ? null : Number(l.current_rate), leader: l.leading_bidder_id, count: Number(l.bid_count), ext: Number(l.extensions) }
}
const history = async (lotId = LOT) =>
  (await pool.query('SELECT bidder_id, rate, type FROM bids WHERE lot_id = ? ORDER BY at, rate', [lotId]))[0]
    .map((b) => ({ who: b.bidder_id, rate: Number(b.rate), type: b.type }))

async function setConfig(value) {
  await pool.query(
    `INSERT INTO app_settings (setting_key, value, updated_at) VALUES ('financeConfig', ?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`, [JSON.stringify(value), toDbDateTime(new Date())])
}

/** Set (or cancel) an auto-bid exactly as the server route does. */
async function setAuto(buyerId, max, { active = true, lotId = LOT } = {}) {
  const actor = { userId: buyerId, role: 'buyer' }
  const { ops, effects } = await authorizeOps([{ entity: 'autoBids', op: 'upsert', row: { buyerId, lotId, maxRate: max, active } }], actor)
  await applyMutations(ops, effects)
  await settleForOps(ops)
}

/* ================================== D1 ================================== */

test('D1 — any bid at or above the minimum is accepted; exact multiples of the step are not required', async () => {
  await bid(RICH, 30_000)
  await bid(POOR, 30_537)
  assert.equal((await lot()).rate, 30_537)
})

test('D1 — a bid far above the going rate needs confirmation, and carries the figures to show', async () => {
  await bid(RICH, 30_000)
  await assert.rejects(() => bid(POOR, 37_000), (e) => {
    assert.equal(e.code, 'confirm_large_bid')
    assert.equal(e.status, 409)
    assert.deepEqual([e.details.rate, e.details.reference, e.details.quantity, e.details.liability], [37_000, 30_000, 10, 370_000])
    assert.ok(e.details.jumpPct > 20)
    return true
  })
  assert.equal((await lot()).rate, 30_000, 'nothing was recorded')
  const ok = await bid(POOR, 37_000, { confirmed: true })
  assert.equal(ok.ok, true)
})

test('D1 — the first bid is measured against the start rate', async () => {
  await assert.rejects(() => bid(RICH, 40_000), code('confirm_large_bid', 409))
  assert.equal((await bid(RICH, 40_000, { confirmed: true })).ok, true)
})

test('D1 — a lot\'s own cap refuses an oversize bid even when confirmed; the catalogue\'s cap applies when the lot has none', async () => {
  await bid(RICH, 30_000)
  await pool.query('UPDATE lots SET max_jump_pct = 50 WHERE id = ?', [LOT])
  await assert.rejects(() => bid(POOR, 46_000, { confirmed: true }), (e) => e.code === 'bid_jump_too_large' && e.status === 400 && e.details.maxPct === 50)
  assert.equal((await bid(POOR, 44_000, { confirmed: true })).ok, true)

  await pool.query('UPDATE lots SET max_jump_pct = NULL WHERE id = ?', [LOT])
  await pool.query('UPDATE catalogues SET max_jump_pct = 10 WHERE id = ?', [ids.catalogues.liveForward])
  await assert.rejects(() => bid(RICH, 50_000, { confirmed: true }), code('bid_jump_too_large', 400))
  await pool.query('UPDATE lots SET max_jump_pct = 200 WHERE id = ?', [LOT])      // the lot overrides the catalogue
  assert.equal((await bid(RICH, 50_000, { confirmed: true })).ok, true)
})

test('D1 — the platform setting applies when neither the lot nor the catalogue says anything; 0 turns a rule off', async () => {
  await bid(RICH, 30_000)
  await setConfig({ bidMaxJumpPct: 5, bidConfirmJumpPct: 0 })
  await assert.rejects(() => bid(POOR, 33_000), code('bid_jump_too_large', 400))
  assert.equal((await bid(POOR, 31_000)).ok, true, 'within the cap and no confirm level')
  await setConfig({ bidMaxJumpPct: 0, bidConfirmJumpPct: 0 })
  assert.equal((await bid(RICH, 90_000)).ok, true, 'no rules at all')
})

test('D1 — the minimum increment still applies, and tender offers are not subject to jump rules', async () => {
  await bid(RICH, 30_000)
  await assert.rejects(() => bid(POOR, 30_100), (e) => /Minimum next bid/.test(e.message))
  const t = await placeBid({ lotId: ids.lots.tender, bidderId: RICH, rate: 900_000 })
  assert.equal(t.ok, true)
})

/* ============================ D5: the leader ============================ */

test('D5 — the leading bidder cannot raise their own bid by hand', async () => {
  await bid(RICH, 30_000)
  await assert.rejects(() => bid(RICH, 31_000), code('already_leading', 409))
  assert.equal((await lot()).count, 1)
  await bid(POOR, 30_500)
  assert.equal((await bid(RICH, 31_000)).ok, true, 'once outbid they may bid again')
})

test('D5 — an outbid is written to the displaced bidder\'s notifications', async () => {
  await bid(RICH, 30_000)
  await bid(POOR, 30_500)
  const n = await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND kind = 'bid'`, [RICH])
  assert.equal(n.n, 1)
})

/* =========================== D5: auto-bidding =========================== */

test('D5 — an auto-bid takes the lead by one increment over the current rate, never more', async () => {
  await bid(RICH, 30_000)
  await setAuto(POOR, 32_000)
  assert.deepEqual(await lot(), { rate: 30_500, leader: POOR, count: 2, ext: 0 })
  const h = await history()
  assert.deepEqual(h.at(-1), { who: POOR, rate: 30_500, type: 'auto' })
})

test('D5 — an auto-bid defends the lead against a manual bid and the bidder is told they were overtaken', async () => {
  await setAuto(POOR, 32_000)                       // opens at the start rate
  assert.deepEqual([(await lot()).rate, (await lot()).leader], [30_000, POOR])
  const res = await bid(RICH, 31_000)
  assert.equal(res.overtaken, true)
  assert.deepEqual([res.lot.currentRate, res.lot.leadingBidderId], [31_500, POOR])
  assert.deepEqual([(await lot()).rate, (await lot()).leader], [31_500, POOR])
})

test('D5 — a manual bid above the auto-bidder\'s maximum wins, and the maximum is never exceeded', async () => {
  await setAuto(POOR, 32_000)
  const res = await bid(RICH, 32_500)
  assert.equal(res.overtaken, false)
  assert.deepEqual([(await lot()).rate, (await lot()).leader], [32_500, RICH])
  const poorBids = (await history()).filter((b) => b.who === POOR)
  assert.ok(poorBids.every((b) => b.rate <= 32_000))
})

test('D5 — two competing auto-bids: the higher maximum wins at the runner-up\'s maximum plus one step', async () => {
  await setAuto(RICH, 35_000)
  await setAuto(POOR, 34_000)
  assert.deepEqual([(await lot()).rate, (await lot()).leader], [34_500, RICH])
  const h = await history()
  assert.ok(h.some((b) => b.who === POOR && b.rate === 34_000), 'the runner-up is shown bidding to their limit')
  assert.ok(h.filter((b) => b.who === RICH).every((b) => b.rate <= 35_000))
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'Your auto-bid limit%'`, [POOR])).n, 1)
})

test('D5 — equal maximums go to the auto-bid created first, deterministically', async () => {
  await setAuto(POOR, 34_000)
  await setAuto(RICH, 34_000)
  const first = await lot()
  assert.deepEqual([first.rate, first.leader], [34_000, POOR])
  /* and it stays that way however often it is settled */
  await settleLot(LOT)
  await settleLot(LOT)
  assert.deepEqual(await lot(), first)
})

test('D5 — settling is idempotent: nothing changes, and no extra bids are written, on a second pass', async () => {
  await setAuto(RICH, 35_000)
  await setAuto(POOR, 34_000)
  const before = { l: await lot(), h: await history() }
  for (let i = 0; i < 5; i += 1) await settleLot(LOT)
  assert.deepEqual(await lot(), before.l)
  assert.deepEqual(await history(), before.h)
})

test('D5 — auto-bids never create an endless escalation: a field of three ends in one pass', async () => {
  await giveHold(THIRD, LOT, ids.catalogues.liveForward)
  await setAuto(THIRD, 35_000)
  await setAuto(POOR, 36_000)
  await setAuto(RICH, 36_000)
  const l = await lot()
  assert.ok(l.count <= 8, `bid count ${l.count}`)
  assert.equal(l.rate, 36_000)
  assert.equal(l.leader, POOR, 'tied at 36000: the auto-bid created first wins')
})

test('D5 — cancelling an auto-bid stops it defending', async () => {
  await setAuto(POOR, 33_000)
  await setAuto(POOR, 33_000, { active: false })
  await bid(RICH, 30_500)
  assert.deepEqual([(await lot()).rate, (await lot()).leader], [30_500, RICH])
})

test('D5 — an auto-bidder who has become ineligible is skipped, not obeyed', async () => {
  await setAuto(POOR, 33_000, { active: true })
  await pool.query(`UPDATE emd_holds SET status = 'released' WHERE buyer_id = ? AND lot_id = ?`, [POOR, LOT])
  await pool.query('UPDATE lots SET current_rate = NULL, leading_bidder_id = NULL, bid_count = 0')
  await pool.query('DELETE FROM bids')
  await bid(RICH, 30_000)
  assert.deepEqual([(await lot()).rate, (await lot()).leader], [30_000, RICH])
})

test('D5 — setting an auto-bid is checked like a bid: eligibility, a live lot, and a maximum that can actually bid', async () => {
  await assert.rejects(() => setAuto(THIRD, 33_000), code('emd_required', 403))
  await assert.rejects(() => setAuto(RICH, 20_000), code('autobid_below_minimum', 400))
  await assert.rejects(() => setAuto(RICH, 33_000.123), code('invalid_rate', 400))
  await assert.rejects(() => setAuto(RICH, 33_000, { lotId: ids.lots.fwdSold }), (e) => e.code === 'lot_not_live')
  await assert.rejects(() => setAuto(RICH, 33_000, { lotId: ids.lots.tender }), code('tender_no_autobid', 409))
  await assert.rejects(
    () => authorizeOps([{ entity: 'autoBids', op: 'upsert', row: { buyerId: ids.users.seller, lotId: LOT, maxRate: 33_000, active: true } }], { userId: ids.users.seller, role: 'seller' }),
    code('forbidden', 403))
})

test('D5 — the maximum is confidential: nobody else\'s payload carries it', async () => {
  await setAuto(RICH, 34_567)
  const others = JSON.stringify(await getBuyerData(POOR))
  const publicData = JSON.stringify(await getHomeData())
  assert.ok(!others.includes('34567'), 'another buyer\'s payload')
  assert.ok(!publicData.includes('34567'), 'the public payload')
  assert.ok(JSON.stringify(await getBuyerData(RICH)).includes('34567'), 'the owner still sees it')
})

test('D5 — an auto-bid inside the closing window extends the lot once, not twice', async () => {
  const near = ids.lots.fwdNearSnipe
  await setAuto(POOR, 32_000, { lotId: near })
  const res = await bid(RICH, 30_500, {}, near)
  assert.equal(res.lot.extensions, 1)
  assert.equal((await lot(near)).ext, 1)
})

test('D5 — auto-bids do not act on a lot that has closed', async () => {
  await setAuto(POOR, 33_000)
  await pool.query(`UPDATE lots SET status = 'sold' WHERE id = ?`, [LOT])
  const before = await lot()
  assert.equal((await settleLot(LOT)).changed, false)
  assert.deepEqual(await lot(), before)
})

test('D5 — simultaneous manual bids and an auto-bid leave one consistent winner', async () => {
  await setAuto(POOR, 36_000)
  const results = await Promise.allSettled([bid(RICH, 30_500), bid(RICH, 31_000), bid(THIRD, 31_500)])
  const l = await lot()
  const h = await history()
  assert.equal(l.count, h.length, 'the lot\'s bid count matches the bids on record')
  assert.equal(l.rate, Math.max(...h.map((b) => b.rate)))
  assert.ok(h.filter((b) => b.who === POOR).every((b) => b.rate <= 36_000))
  assert.ok(results.some((r) => r.status === 'fulfilled'))
  const rates = h.map((b) => b.rate)
  assert.deepEqual(rates, [...rates].sort((a, b) => a - b), 'rates only ever go up')
})

/* ================================ D6 ================================== */

const publish = async (catId) => {
  const actor = { userId: ids.users.auctionManager, role: 'auction_manager' }
  const { ops, effects } = await authorizeOps([{ entity: 'catalogues', op: 'upsert', row: { id: catId, status: 'upcoming' } }], actor)
  return applyMutations(ops, effects)
}
async function mkCat(id, startsInHours, { emdLots = true, extra = '' } = {}) {
  await pool.query(
    `INSERT INTO catalogues (id, code, title, seller_id, type, status, starts_at, ends_at) VALUES (?, ?, 'T', ?, 'forward', 'draft', ?, ?)`,
    [id, id.toUpperCase(), ids.users.seller, toDbDateTime(Date.now() + startsInHours * 3_600_000), toDbDateTime(Date.now() + (startsInHours + 24) * 3_600_000)])
  await pool.query(
    `INSERT INTO lots (id, lot_no, catalogue_id, seller_id, metal, category, indicative_qty, uom, start_rate, increment, reserve_rate, pre_bid_emd, status)
     VALUES (?, ?, ?, ?, 'MS', 'ferrous', 1, 'MT', 100, 10, 100, ?, 'approved')`, [`lot-${id}`, id.toUpperCase(), id, ids.users.seller, emdLots ? 5000 : 0])
  if (extra) await pool.query(`UPDATE catalogues SET ${extra} WHERE id = ?`, [id])
}

test('D6 — publishing with less than the minimum notice is refused when EMD is required', async () => {
  await mkCat('cat-d6a', 1)
  await assert.rejects(() => publish('cat-d6a'), code('notice_too_short', 409))
  assert.equal((await one(`SELECT status FROM catalogues WHERE id = 'cat-d6a'`)).status, 'draft')
})

test('D6 — 24 hours (the default) or more is accepted', async () => {
  await mkCat('cat-d6b', 25)
  await publish('cat-d6b')
  assert.equal((await one(`SELECT status FROM catalogues WHERE id = 'cat-d6b'`)).status, 'upcoming')
})

test('D6 — short notice is allowed where no EMD is required, by lot or by catalogue', async () => {
  await mkCat('cat-d6c', 1, { emdLots: false })
  await publish('cat-d6c')
  await mkCat('cat-d6d', 1, { extra: 'emd_required = 0' })
  await publish('cat-d6d')
})

test('D6 — a catalogue can set its own notice, and the platform setting can be changed', async () => {
  await mkCat('cat-d6e', 3, { extra: 'min_notice_hours = 12' })
  await assert.rejects(() => publish('cat-d6e'), code('notice_too_short', 409))
  await pool.query(`UPDATE catalogues SET min_notice_hours = 2 WHERE id = 'cat-d6e'`)
  await publish('cat-d6e')
  await mkCat('cat-d6f', 1)
  await setConfig({ minNoticeHours: 0 })
  await publish('cat-d6f')
})

test('D2 — a catalogue declared EMD-free needs no hold to bid', async () => {
  await assert.rejects(() => bid(THIRD, 30_000), code('emd_required', 403))
  await pool.query('UPDATE catalogues SET emd_required = 0 WHERE id = ?', [ids.catalogues.liveForward])
  assert.equal((await bid(THIRD, 30_000)).ok, true)
})

test('D1/D6 — the policy fields reach the client and only staff can write them', async () => {
  const home = await getHomeData()
  const l = home.lots.find((x) => x.id === LOT)
  assert.ok('maxJumpPct' in l && 'confirmJumpPct' in l)
  const c = home.catalogues.find((x) => x.id === ids.catalogues.liveForward)
  assert.ok('minNoticeHours' in c && 'emdRequired' in c)

  const seller = { userId: ids.users.seller, role: 'seller' }
  const { ops } = await authorizeOps([{ entity: 'lots', op: 'upsert', row: { id: LOT, maxJumpPct: 999, confirmJumpPct: 1 } }], seller)
  assert.ok(!('maxJumpPct' in ops[0].row), 'a seller cannot set the lot\'s jump rules')

  const mgr = { userId: ids.users.auctionManager, role: 'auction_manager' }
  await assert.rejects(
    () => authorizeOps([{ entity: 'catalogues', op: 'upsert', row: { id: ids.catalogues.liveForward, maxJumpPct: -5 } }], mgr),
    code('invalid_value', 400))
  await assert.rejects(
    () => authorizeOps([{ entity: 'catalogues', op: 'upsert', row: { id: ids.catalogues.liveForward, minNoticeHours: 'soon' } }], mgr),
    code('invalid_value', 400))
  const ok = await authorizeOps([{ entity: 'catalogues', op: 'upsert', row: { id: ids.catalogues.liveForward, maxJumpPct: 40, minNoticeHours: 12, emdRequired: true } }], mgr)
  await applyMutations(ok.ops, ok.effects)
  assert.equal(Number((await one('SELECT max_jump_pct m FROM catalogues WHERE id = ?', [ids.catalogues.liveForward])).m), 40)
})
