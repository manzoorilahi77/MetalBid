/* ---------------------------------------------------------------------------
   Buyer requirements (RFQ): who may post, quote, see, accept and cancel.
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { pool, closePool } from '../../src/db/pool.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import * as rfq from '../../src/services/rfq.mjs'
import { tick } from '../../src/jobs/scheduler.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { await closePool() })

const BUYER = { userId: ids.users.buyerRich, role: 'buyer' }
const BUYER2 = { userId: ids.users.buyerPoor, role: 'buyer' }
const SELLER = { userId: ids.users.seller, role: 'seller' }
const SELLER2 = { userId: ids.users.seller2, role: 'seller' }
const EXEC = { userId: ids.users.execManager, role: 'exec_manager' }
const FIN = { userId: ids.users.finance, role: 'finance_admin' }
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
const REQ = { title: '100 MT HMS 1&2 scrap, Ballari', metal: 'HMS 1&2', category: 'ferrous', quantity: 100, uom: 'MT', deliveryLocation: 'Ballari, Karnataka', targetRate: 36000, quoteWithinDays: 5 }
const post = (who = BUYER, extra = {}) => rfq.createRfq({ auth: who, body: { ...REQ, ...extra } })

test('RFQ — a verified buyer posts a requirement; verified sellers are told', async () => {
  const r = await post()
  assert.match(r.reference, /^RFQ-\d{4}-[A-Z0-9]{6}$/)
  const row = await one('SELECT status, quantity FROM rfqs WHERE id = ?', [r.id])
  assert.deepEqual([row.status, Number(row.quantity)], ['open', 100])
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'New requirement%'`, [SELLER.userId])).n, 1)
})

test('RFQ — only an approved buyer can post: not a seller, staff, unverified, suspended or defaulter', async () => {
  for (const who of [SELLER, EXEC, FIN]) await assert.rejects(() => post(who), code('forbidden', 403))
  for (const id of [ids.users.buyerNoKyc, ids.users.buyerSuspended, ids.users.buyerDefaulter]) {
    await assert.rejects(() => post({ userId: id, role: 'buyer' }), code('not_approved', 403), id)
  }
  assert.equal((await one('SELECT COUNT(*) n FROM rfqs')).n, 0)
})

for (const [label, patch] of [
  ['a short title', { title: 'abc' }], ['no material', { metal: '' }], ['zero quantity', { quantity: 0 }], ['text quantity', { quantity: '100' }],
  ['an unknown unit', { uom: 'BAG' }], ['no location', { deliveryLocation: '' }], ['a bad date', { requiredBy: 'soon' }],
  ['a negative target', { targetRate: -5 }], ['a 400-day deadline', { quoteWithinDays: 400 }], ['a fractional deadline', { quoteWithinDays: 2.5 }],
]) {
  test(`RFQ — ${label} is refused with a 400 and stores nothing`, async () => {
    await assert.rejects(() => post(BUYER, patch), (e) => e.status === 400)
    assert.equal((await one('SELECT COUNT(*) n FROM rfqs')).n, 0)
  })
}

test('RFQ — at most ten open requirements per buyer', async () => {
  for (let i = 0; i < 10; i += 1) await post()
  await assert.rejects(() => post(), code('too_many_open', 409))
  await post(BUYER2)
})

test('RFQ — a seller sees open requirements with the buyer as a Bidder ID only, and nobody else\'s quote', async () => {
  await pool.query(`UPDATE users SET bidder_id = 'FB100001', firm = 'Rich Re-rollers' WHERE id = ?`, [BUYER.userId])
  const r = await post()
  const forSeller = await rfq.listRfqs({ auth: SELLER })
  assert.equal(forSeller.requirements.length, 1)
  const view = forSeller.requirements[0]
  assert.deepEqual(view.buyer, { bidderId: 'FB100001' })
  assert.ok(!JSON.stringify(forSeller).includes('Rich Re-rollers'))
  assert.equal(view.quoteCount, undefined)

  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 35000, availableQty: 100, leadTimeDays: 5 } })
  await rfq.submitQuote({ auth: SELLER2, rfqId: r.id, body: { rate: 34000, availableQty: 80 } })
  const s1 = await rfq.listRfqs({ auth: SELLER })
  assert.equal(s1.quotes.length, 1)
  assert.equal(s1.quotes[0].rate, 35000)
  assert.ok(!JSON.stringify(s1).includes('34000'), 'a seller never sees a rival\'s rate')
})

test('RFQ — the buyer sees every quote, cheapest first, with each seller\'s firm; staff see everything', async () => {
  await pool.query(`UPDATE users SET firm = 'Seller One' WHERE id = ?`, [SELLER.userId])
  const r = await post()
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 35000, availableQty: 100 } })
  await rfq.submitQuote({ auth: SELLER2, rfqId: r.id, body: { rate: 34000, availableQty: 80 } })
  const mine = await rfq.listRfqs({ auth: BUYER })
  assert.deepEqual(mine.quotes.map((q) => q.rate), [34000, 35000])
  assert.equal(mine.quotes.find((q) => q.rate === 35000).seller.firm, 'Seller One')
  assert.equal(mine.requirements[0].quoteCount, 2)
  assert.equal((await rfq.listRfqs({ auth: BUYER2 })).requirements.length, 0, 'another buyer sees none of it')
  assert.equal((await rfq.listRfqs({ auth: EXEC })).quotes.length, 2)
  await assert.rejects(() => rfq.listRfqs({ auth: FIN }), code('forbidden', 403))
})

test('RFQ — an unverified seller sees nothing and cannot quote', async () => {
  const r = await post()
  await pool.query('UPDATE users SET seller_verified = 0 WHERE id = ?', [SELLER.userId])
  assert.deepEqual(await rfq.listRfqs({ auth: SELLER }), { requirements: [], quotes: [] })
  await assert.rejects(() => rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 1, availableQty: 1 } }), code('seller_not_verified', 403))
})

test('RFQ — a seller quotes once and can revise it; bad numbers are refused; buyers and staff cannot quote', async () => {
  const r = await post()
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 35000, availableQty: 100 } })
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 34500, availableQty: 100, note: 'Best price' } })
  assert.equal((await one('SELECT COUNT(*) n FROM rfq_quotes')).n, 1)
  assert.equal(Number((await one('SELECT rate FROM rfq_quotes')).rate), 34500)
  for (const bad of [{ rate: 0, availableQty: 1 }, { rate: '5', availableQty: 1 }, { rate: 5, availableQty: -1 }, { rate: 5 }, { rate: 1e12, availableQty: 1 }]) {
    await assert.rejects(() => rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: bad }), (e) => e.status === 400, JSON.stringify(bad))
  }
  for (const who of [BUYER, EXEC]) await assert.rejects(() => rfq.submitQuote({ auth: who, rfqId: r.id, body: { rate: 1, availableQty: 1 } }), code('forbidden', 403))
  await assert.rejects(() => rfq.submitQuote({ auth: SELLER, rfqId: 'nope', body: { rate: 1, availableQty: 1 } }), code('not_found', 404))
})

test('RFQ — a seller cannot quote on a requirement past its deadline or closed, and can withdraw while open', async () => {
  const r = await post()
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 35000, availableQty: 100 } })
  await rfq.withdrawQuote({ auth: SELLER, rfqId: r.id })
  assert.equal((await one('SELECT status FROM rfq_quotes')).status, 'withdrawn')
  await assert.rejects(() => rfq.withdrawQuote({ auth: SELLER, rfqId: r.id }), code('not_found', 404))
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 36000, availableQty: 100 } })
  assert.equal((await one('SELECT status FROM rfq_quotes')).status, 'submitted', 're-quoting revives a withdrawn quote')

  await pool.query('UPDATE rfqs SET quote_deadline = ? WHERE id = ?', [toDbDateTime(new Date(Date.now() - 1000)), r.id])
  await assert.rejects(() => rfq.submitQuote({ auth: SELLER2, rfqId: r.id, body: { rate: 1, availableQty: 1 } }), code('rfq_closed', 409))
})

test('RFQ — accepting awards one quote, rejects the others, closes the requirement, reveals the buyer to the winner only', async () => {
  await pool.query(`UPDATE users SET firm = 'Rich Re-rollers', bidder_id = 'FB100001' WHERE id = ?`, [BUYER.userId])
  const r = await post()
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 35000, availableQty: 100 } })
  await rfq.submitQuote({ auth: SELLER2, rfqId: r.id, body: { rate: 34000, availableQty: 80 } })
  const q1 = (await one('SELECT id FROM rfq_quotes WHERE seller_id = ?', [SELLER.userId])).id

  await assert.rejects(() => rfq.acceptQuote({ auth: BUYER2, rfqId: r.id, quoteId: q1 }), code('not_found', 404))
  await assert.rejects(() => rfq.acceptQuote({ auth: SELLER, rfqId: r.id, quoteId: q1 }), code('forbidden', 403))
  await rfq.acceptQuote({ auth: BUYER, rfqId: r.id, quoteId: q1 })

  const rows = (await pool.query('SELECT seller_id, status FROM rfq_quotes'))[0]
  assert.equal(rows.find((x) => x.seller_id === SELLER.userId).status, 'accepted')
  assert.equal(rows.find((x) => x.seller_id === SELLER2.userId).status, 'rejected')
  assert.equal((await one('SELECT status FROM rfqs WHERE id = ?', [r.id])).status, 'awarded')
  const winner = (await rfq.listRfqs({ auth: SELLER })).requirements[0]
  assert.equal(winner.buyer.firm, 'Rich Re-rollers')
  const loser = (await rfq.listRfqs({ auth: SELLER2 })).requirements[0]
  assert.deepEqual(loser.buyer, { bidderId: 'FB100001' })
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'Your quote was accepted%'`, [SELLER.userId])).n, 1)
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'Requirement awarded%'`, [SELLER2.userId])).n, 1)
  assert.equal((await one(`SELECT COUNT(*) n FROM audit_events WHERE action = 'rfq.award'`)).n, 1)
  await assert.rejects(() => rfq.acceptQuote({ auth: BUYER, rfqId: r.id, quoteId: q1 }), code('rfq_closed', 409))
  await assert.rejects(() => rfq.submitQuote({ auth: SELLER2, rfqId: r.id, body: { rate: 1, availableQty: 1 } }), code('rfq_closed', 409))
})

test('RFQ — a withdrawn or foreign quote cannot be accepted; two simultaneous accepts award exactly one', async () => {
  const r = await post()
  const other = await post()
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 35000, availableQty: 100 } })
  await rfq.submitQuote({ auth: SELLER2, rfqId: r.id, body: { rate: 34000, availableQty: 100 } })
  await rfq.submitQuote({ auth: SELLER, rfqId: other.id, body: { rate: 1, availableQty: 1 } })
  const foreign = (await one('SELECT id FROM rfq_quotes WHERE rfq_id = ?', [other.id])).id
  await assert.rejects(() => rfq.acceptQuote({ auth: BUYER, rfqId: r.id, quoteId: foreign }), code('quote_not_live', 409))
  await rfq.withdrawQuote({ auth: SELLER2, rfqId: r.id })
  const withdrawn = (await one('SELECT id FROM rfq_quotes WHERE seller_id = ? AND rfq_id = ?', [SELLER2.userId, r.id])).id
  await assert.rejects(() => rfq.acceptQuote({ auth: BUYER, rfqId: r.id, quoteId: withdrawn }), code('quote_not_live', 409))

  const live = (await one('SELECT id FROM rfq_quotes WHERE seller_id = ? AND rfq_id = ?', [SELLER.userId, r.id])).id
  const res = await Promise.allSettled([rfq.acceptQuote({ auth: BUYER, rfqId: r.id, quoteId: live }), rfq.acceptQuote({ auth: BUYER, rfqId: r.id, quoteId: live })])
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1)
})

test('RFQ — the buyer can close their own; staff cancel with a reason and everyone is told', async () => {
  const a = await post()
  await rfq.submitQuote({ auth: SELLER, rfqId: a.id, body: { rate: 35000, availableQty: 100 } })
  await rfq.closeRfq({ auth: BUYER, rfqId: a.id, reason: 'Bought elsewhere' })
  assert.equal((await one('SELECT status FROM rfqs WHERE id = ?', [a.id])).status, 'closed')
  assert.equal((await one('SELECT status FROM rfq_quotes')).status, 'rejected')
  await assert.rejects(() => rfq.closeRfq({ auth: BUYER, rfqId: a.id }), code('rfq_closed', 409))

  const b = await post()
  await assert.rejects(() => rfq.closeRfq({ auth: BUYER2, rfqId: b.id }), code('not_found', 404))
  await assert.rejects(() => rfq.closeRfq({ auth: EXEC, rfqId: b.id }), (e) => e.status === 400)
  assert.equal((await rfq.closeRfq({ auth: EXEC, rfqId: b.id, reason: 'Duplicate of another requirement' })).status, 'cancelled')
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'Your requirement was cancelled%'`, [BUYER.userId])).n, 1)
  await assert.rejects(() => rfq.closeRfq({ auth: FIN, rfqId: b.id, reason: 'x' }), code('forbidden', 403))
})

test('RFQ — the scheduler expires a requirement past its deadline and tells the buyer', async () => {
  const r = await post()
  await rfq.submitQuote({ auth: SELLER, rfqId: r.id, body: { rate: 35000, availableQty: 100 } })
  await pool.query('UPDATE rfqs SET quote_deadline = ? WHERE id = ?', [toDbDateTime(new Date(Date.now() - 1000)), r.id])
  await tick()
  assert.equal((await one('SELECT status FROM rfqs WHERE id = ?', [r.id])).status, 'expired')
  assert.equal((await one('SELECT status FROM rfq_quotes')).status, 'rejected')
  assert.equal((await one(`SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND title LIKE 'Requirement expired%'`, [BUYER.userId])).n, 1)
})

/* ---------------------------- terms acceptance (FB-041) ---------------------------- */
import { acceptCatalogueTerms, termsAcceptedBy } from '../../src/auction/terms.mjs'

test('terms — acceptance is stored per buyer and catalogue, once, and comes back on the next load', async () => {
  const cat = ids.catalogues.liveForward
  await acceptCatalogueTerms({ auth: BUYER, catalogueId: cat })
  await acceptCatalogueTerms({ auth: BUYER, catalogueId: cat })
  assert.equal((await one('SELECT COUNT(*) n FROM terms_acceptances WHERE user_id = ? AND catalogue_id = ?', [BUYER.userId, cat])).n, 1)
  assert.deepEqual(Object.keys(await termsAcceptedBy(BUYER.userId)), [cat])
  assert.deepEqual(await termsAcceptedBy(BUYER2.userId), {})
  await assert.rejects(() => acceptCatalogueTerms({ auth: SELLER, catalogueId: cat }), code('forbidden', 403))
  await assert.rejects(() => acceptCatalogueTerms({ auth: BUYER, catalogueId: 'nope' }), code('not_found', 404))
})
