/* ---------------------------------------------------------------------------
   Server-side auto-bidding (decision D5, FB-029).

   A buyer sets a confidential maximum for a lot. The server bids for them, only
   as much as it takes, never above that maximum, and never more than once per
   pass:

     · The participants are every eligible auto-bid on the lot plus the current
       leader (whose standing bid counts as a maximum of its own rate when they
       have no auto-bid).
     · They are ranked by maximum, highest first. Equal maximums go to the
       auto-bid created first (`auto_bids.seq`); a leader without an auto-bid
       keeps the lead against an equal maximum.
     · The winner pays the second-highest maximum plus one increment, capped at
       their own maximum. If nobody else can compete, the price is not raised.
     · The runner-up, when they are an auto-bidder who could still bid, is shown
       bidding up to their own maximum first, so the history reads like an
       auction and they are told they were outbid at their limit.

   It is closed-form: one pass reaches the final state, so there is no loop to
   run away, and running it again changes nothing. It runs inside the lot's row
   lock, in the same transaction as the bid or the auto-bid change that caused
   it, so it serialises with manual bids and with the anti-snipe extension.

   The maximum itself is never sent to anyone but its owner. The bids it places
   carry type 'auto' and show only the rate.
--------------------------------------------------------------------------- */
import { randomUUID } from 'node:crypto'
import { pool } from '../db/pool.mjs'
import { num } from '../readmodels/dto.mjs'
import { publish } from '../realtime/bus.mjs'
import { notifyUser } from '../lib/records.mjs'
import { assertEligibleBidder } from './bidding.mjs'

const dbTime = (d) => new Date(d).toISOString().slice(0, 23).replace('T', ' ')

/** Work out, and apply, what the auto-bids do on one lot. The caller owns the
 *  transaction; `conn` must already hold (or be about to take) the lot lock. */
export async function settleProxies(conn, lotId, { now = Date.now() } = {}) {
  const none = { changed: false, events: [], notices: [] }
  const [[lot]] = await conn.query(
    `SELECT id, lot_no, catalogue_id, seller_id, status, start_rate, increment, current_rate,
            leading_bidder_id, bid_count, ends_at, extensions, uom, pre_bid_emd
       FROM lots WHERE id = ? FOR UPDATE`, [lotId])
  if (!lot || lot.status !== 'live') return none
  const [[cat]] = await conn.query(
    'SELECT id, status, type, seller_id, anti_snipe_minutes, ends_at, emd_required FROM catalogues WHERE id = ?', [lot.catalogue_id])
  if (!cat || cat.status !== 'live' || cat.type === 'tender') return none
  const closesAt = lot.ends_at ? new Date(lot.ends_at).getTime() : cat.ends_at ? new Date(cat.ends_at).getTime() : null
  if (closesAt !== null && now >= closesAt) return none

  const current = lot.current_rate === null ? null : num(lot.current_rate)
  const inc = num(lot.increment)
  const floor = current === null ? num(lot.start_rate) : current + inc   // lowest rate a new bid may be
  const leaderId = lot.leading_bidder_id

  const [rows] = await conn.query(
    'SELECT buyer_id, max_rate, seq FROM auto_bids WHERE lot_id = ? AND active = 1', [lotId])
  const field = []
  for (const r of rows) {
    try { await assertEligibleBidder(conn, { bidderId: r.buyer_id, lot, cat }) } catch { continue }
    field.push({ id: r.buyer_id, max: num(r.max_rate), seq: Number(r.seq), proxy: true })
  }
  if (!field.length) return none
  if (current !== null && leaderId && !field.some((p) => p.id === leaderId)) {
    field.push({ id: leaderId, max: current, seq: Number.NEGATIVE_INFINITY, proxy: false })
  }
  field.sort((a, b) => b.max - a.max || a.seq - b.seq)

  const [winner, runnerUp] = field
  /* A first bid on an empty lot: the best auto-bid opens at the start rate, or
     one increment over the runner-up's maximum when there is competition. */
  let price = runnerUp ? Math.min(winner.max, runnerUp.max + inc) : floor
  if (current === null) price = Math.max(price, floor)
  else price = Math.max(price, current)
  if (price > winner.max) price = winner.max

  const takesLead = winner.id !== leaderId
  if (takesLead && price < floor) return none                 // cannot reach the minimum next bid
  if (!takesLead && current !== null && price <= current) return none   // already leading; nothing to raise
  if (current === null && winner.max < floor) return none

  const events = []
  /* The runner-up bids up to their own limit first, if they still could. */
  if (runnerUp && runnerUp.proxy && runnerUp.id !== winner.id && runnerUp.max >= floor
      && (current === null || runnerUp.max > current)) {
    events.push({ bidderId: runnerUp.id, rate: runnerUp.max })
  }
  events.push({ bidderId: winner.id, rate: price })

  for (const e of events) {
    await conn.query(
      'INSERT INTO bids (id, lot_id, catalogue_id, bidder_id, rate, at, type, status) VALUES (?,?,?,?,?,?,?,?)',
      [`bid-${randomUUID().slice(0, 12)}`, lotId, cat.id, e.bidderId, e.rate, dbTime(now), 'auto', 'valid'])
  }

  /* Anti-snipe, once: a pass that lands inside the closing window pushes the
     close out by one window, as a manual bid would. */
  let endsAt = lot.ends_at ? new Date(lot.ends_at).getTime() : null
  let extensions = lot.extensions
  if (endsAt !== null) {
    const window = cat.anti_snipe_minutes * 60_000
    if (endsAt - now < window) { endsAt += window; extensions += 1 }
  }
  await conn.query(
    `UPDATE lots SET current_rate = ?, leading_bidder_id = ?, bid_count = bid_count + ?, ends_at = ?, extensions = ? WHERE id = ?`,
    [price, winner.id, events.length, endsAt === null ? null : dbTime(endsAt), extensions, lotId])

  const notices = []
  const told = new Set()
  const tell = async (userId, title, body) => {
    if (told.has(userId)) return
    told.add(userId)
    await notifyUser(conn, userId, 'bid', title, body, '/buyer/auction-status')
    notices.push(userId)
  }
  if (leaderId && leaderId !== winner.id) {
    await tell(leaderId, `You have been outbid — ${lot.lot_no}`, `The rate is now ${price} per ${lot.uom}.`)
  }
  if (runnerUp && runnerUp.proxy && runnerUp.id !== winner.id && runnerUp.id !== leaderId) {
    await tell(runnerUp.id, `Your auto-bid limit was reached — ${lot.lot_no}`, `Another bidder is ahead at ${price} per ${lot.uom}.`)
  }
  return {
    changed: true, events, notices, price, leaderId: winner.id, previousLeader: leaderId,
    bidCount: lot.bid_count + events.length, endsAt: endsAt === null ? null : new Date(endsAt).toISOString(),
    extended: extensions !== lot.extensions, catalogueId: cat.id,
  }
}

/** Tell watchers what a settle pass did. Call after the transaction commits. */
export function announceSettle(lotId, r) {
  if (!r?.changed) return
  publish({
    type: 'bid.placed', lotId, catalogueId: r.catalogueId, currentRate: r.price,
    bidCount: r.bidCount, endsAt: r.endsAt, extended: r.extended,
  })
  if (r.previousLeader && r.previousLeader !== r.leaderId) {
    publish({ type: 'bid.outbid', userId: r.previousLeader, lotId, catalogueId: r.catalogueId, currentRate: r.price })
  }
}

/** Settle one lot in its own transaction (an auto-bid was just set or changed). */
export async function settleLot(lotId) {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const result = await settleProxies(conn, lotId)
    await conn.commit()
    announceSettle(lotId, result)
    return result
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally { conn.release() }
}

/** After a /api/mutate batch: settle every lot whose auto-bid was just set. */
export async function settleForOps(ops) {
  const lots = new Set(ops
    .filter((o) => o.entity === 'autoBids' && o.op !== 'delete' && o.row?.active !== false)
    .map((o) => o.row.lotId))
  for (const lotId of lots) {
    await settleLot(lotId).catch((err) => console.error('[autobid] settle failed', lotId, err))
  }
}
