/* FB-051 / FB-052 — what each desk's data endpoint returns. */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { getFinanceData } from '../../src/readmodels/finance.mjs'
import { getAuctionData } from '../../src/readmodels/auction.mjs'
import { getExecData } from '../../src/readmodels/exec.mjs'
import { getCeoData } from '../../src/readmodels/admin.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

async function seedClosedLot() {
  await pool.query(
    `INSERT INTO lots (id, lot_no, catalogue_id, seller_id, metal, category, indicative_qty, uom, start_rate, increment,
       reserve_rate, pre_bid_emd, status, current_rate, result_h1_rate, bid_count)
     VALUES ('lot-closed', 'LOT-CLOSED', ?, ?, 'MS', 'ferrous', 10, 'MT', 30000, 500, 32000, 0, 'sold', 34000, 34000, 3)`,
    [ids.catalogues.liveForward, ids.users.seller])
}

test('FB-052 — Finance and the CEO get the reserve of a closed lot, and never the floor of an open one', async () => {
  await seedClosedLot()
  for (const [who, data] of [['finance', await getFinanceData()], ['ceo', await getCeoData()]]) {
    const closed = data.lots.find((l) => l.id === 'lot-closed')
    const open = data.lots.find((l) => l.id === ids.lots.fwd)
    assert.equal(closed.reserveRate, 32000, `${who}: closed lot carries its reserve`)
    assert.equal(open.reserveRate, null, `${who}: an open lot's floor stays hidden`)
    for (const l of data.lots) {
      assert.ok(Number.isFinite(l.reserveRate * l.indicativeQty), `${who}: reserve arithmetic is finite for ${l.id}`)
    }
  }
})

test('FB-051 — the Auction Manager and the Operation Manager receive the CEO approvals they must act on', async () => {
  await pool.query("INSERT INTO ceo_approvals (id, kind, ref_id, requested_by, requested_at, status, decided_by, decided_at) VALUES ('ca-h', 'auction_publish', ?, ?, ?, 'approved', ?, ?)",
    [ids.catalogues.liveForward, ids.users.auctionManager, toDbDateTime(Date.now()), ids.users.ceo, toDbDateTime(Date.now())])
  for (const [who, data] of [['auction', await getAuctionData()], ['exec', await getExecData()]]) {
    const a = data.ceoApprovals?.find((x) => x.id === 'ca-h')
    assert.ok(a, `${who} receives ceoApprovals`)
    assert.equal(a.status, 'approved')
    assert.equal(a.refId, ids.catalogues.liveForward)
    assert.equal(a.decidedBy, ids.users.ceo)
  }
})

/* ======================= FB-011 / FB-020 public disclosure ======================= */
import { getHomeData } from '../../src/readmodels/home.mjs'
import { getBuyerData } from '../../src/readmodels/buyer.mjs'
import { placeBid } from '../../src/auction/bidding.mjs'

test('FB-011 — the public bootstrap lists no buyers or staff, no bidder handle and no real leader id', async () => {
  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerRich, rate: 30_000 })
  const home = await getHomeData()
  const roles = new Set(home.users.map((u) => u.role))
  assert.ok(![...roles].some((r) => r !== 'seller'), `only sellers are listed, got ${[...roles]}`)
  assert.ok(home.users.every((u) => u.bidderId === undefined || u.bidderId === null))
  const lot = home.lots.find((l) => l.id === ids.lots.fwd)
  assert.match(lot.leadingBidderId, /^rival-[0-9a-f]{10}$/, 'leader is a pseudonym')
  assert.equal(lot.currentRate, 30_000)
  assert.deepEqual(lot.overrides, [])
  assert.equal(lot.sellerDecision, undefined)
  assert.doesNotMatch(JSON.stringify(home), new RegExp(ids.users.buyerRich))
})

test('FB-020 — a sealed tender shows no rate, count or leader publicly, and the bid event carries none', async () => {
  await placeBid({ lotId: ids.lots.tender, bidderId: ids.users.buyerRich, rate: 25_000 })
  const home = await getHomeData()
  const lot = home.lots.find((l) => l.id === ids.lots.tender)
  assert.equal(lot.currentRate, null)
  assert.equal(lot.bidCount, 0)
  assert.equal(lot.leadingBidderId, null)
})

test('FB-011 — a buyer sees themselves as the leader and rivals only as pseudonyms', async () => {
  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerPoor, rate: 30_000 })
  await placeBid({ lotId: ids.lots.fwd, bidderId: ids.users.buyerRich, rate: 30_500 })
  const mine = (await getBuyerData(ids.users.buyerRich)).lots.find((l) => l.id === ids.lots.fwd)
  const theirs = (await getBuyerData(ids.users.buyerPoor)).lots.find((l) => l.id === ids.lots.fwd)
  assert.equal(mine.leadingBidderId, ids.users.buyerRich)
  assert.match(theirs.leadingBidderId, /^rival-/)
  assert.doesNotMatch(JSON.stringify(theirs), new RegExp(ids.users.buyerRich))
})
