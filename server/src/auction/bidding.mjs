/* ---------------------------------------------------------------------------
   The two writes the server has to own.

   Everything else in this app persists through /api/mutate, which takes the
   store's own computed result. That is fine for a status change or a decision
   record: two people rarely fight over the same one, and last write wins is an
   acceptable answer when they do.

   It is NOT an acceptable answer here. Placing a bid and funding EMD are both
   read-modify-write races over money:

   * Two bids arriving together must not both read currentRate = 30000 and both
     be accepted at 30150. The lot row is locked FOR UPDATE so the second bid
     re-reads the first one's result and is rejected on its merits.
   * Two EMD fundings must not both see the same available balance and both
     succeed, locking more than the buyer has. The wallet row is locked the same
     way.

   So these two recompute the rules server-side from freshly locked rows rather
   than trusting what the client worked out. The client's own copy of the logic
   stays — it is what makes the UI feel instant — but the server's answer wins,
   and the client applies what comes back.

   The rules below mirror store.ts `applyBid` deliberately, including the tender
   exemptions. Where they ever diverge, this file is the one that decides.
--------------------------------------------------------------------------- */
import { randomUUID } from 'node:crypto'
import { pool } from '../db/pool.mjs'
import { iso, num } from '../readmodels/dto.mjs'
import { publish } from '../realtime/bus.mjs'
import { writeAudit, notifyUser } from '../lib/records.mjs'
import { settleProxies, announceSettle } from './autobid.mjs'
import { readSetting, DEFAULT_FINANCE_CONFIG } from '../services/settings.mjs'

const dbTime = (d) => new Date(d).toISOString().slice(0, 23).replace('T', ' ')
const fail = (message, status = 409, code) =>
  Object.assign(new Error(message), { status, expected: true, ...(code ? { code } : {}) })

/* Largest rate the platform will accept, in rupees per unit. 1e12 is far above
   any real scrap or metal price and far below where DECIMAL(14,2) overflows. */
export const MAX_RATE = 999_999_999_999

/** FB-014. A rate is a finite JSON number, greater than zero, at most
 *  MAX_RATE, with at most two decimal places. Strings, null and objects are
 *  refused rather than coerced: `Number(null)` is 0 and `Number('')` is 0. */
export function assertValidRate(rate) {
  const ok = typeof rate === 'number' && Number.isFinite(rate) && rate > 0 && rate <= MAX_RATE
    && Math.abs(Math.round(rate * 100) - rate * 100) < 1e-6
  if (!ok) throw fail('Enter a valid rate: a positive number with at most two decimals', 400, 'invalid_rate')
  return rate
}

const BID_TYPES = new Set(['manual', 'auto', 'proxy'])

/** FB-001. Everything that decides whether THIS account may bid on THIS lot,
 *  read inside the bid transaction so it cannot go stale between the check and
 *  the insert. Order matters only for which message the caller sees. */
export async function assertEligibleBidder(conn, { bidderId, lot, cat }) {
  const [[user]] = await conn.query(
    'SELECT id, role, status, standing, kyc_status FROM users WHERE id = ?', [bidderId])
  if (!user || user.role !== 'buyer') {
    throw fail('Only registered buyers can place bids', 403, 'bidder_not_buyer')
  }
  if (user.id === lot.seller_id || user.id === cat.seller_id) {
    throw fail('You cannot bid on your own lot', 403, 'seller_self_bid')
  }
  if (user.status !== 'active' || user.standing === 'defaulter') {
    throw fail('This account cannot bid. Contact support.', 403, 'account_restricted')
  }
  if (user.kyc_status !== 'verified') {
    throw fail('Your account must be approved before you can bid', 403, 'not_approved')
  }
  /* A catalogue that declares itself EMD-free (D2) does not ask for the hold. */
  if (num(lot.pre_bid_emd) > 0 && cat.emd_required !== 0) {
    const [[hold]] = await conn.query(
      "SELECT 1 AS ok FROM emd_holds WHERE buyer_id = ? AND lot_id = ? AND status = 'held' LIMIT 1",
      [bidderId, lot.id])
    if (!hold) throw fail('Fund the EMD for this lot before bidding', 403, 'emd_required')
  }
}

/** The jump rules in force for a lot: its own, else its catalogue's, else the
 *  platform's. 0 / null means "no rule". */
async function jumpRules(conn, lot, cat) {
  const cfg = { ...DEFAULT_FINANCE_CONFIG, ...((await readSetting('financeConfig', conn)) ?? {}) }
  const pick = (a, b, c) => [a, b, c].find((v) => v !== null && v !== undefined)
  return {
    maxPct: Number(pick(lot.max_jump_pct, cat.max_jump_pct, cfg.bidMaxJumpPct) ?? 0),
    confirmPct: Number(pick(lot.confirm_jump_pct, cat.confirm_jump_pct, cfg.bidConfirmJumpPct) ?? 0),
  }
}

/** Place a bid. Returns the accepted bid and the lot as it now stands.
 *
 *  Everything happens in one transaction under a row lock on the lot, so two
 *  simultaneous bids are judged one after the other and a bid can never be
 *  accepted against a price that has already moved. */
export async function placeBid({ lotId, bidderId, rate, type = 'manual', confirmed = false }) {
  if (typeof lotId !== 'string' || !lotId || typeof bidderId !== 'string' || !bidderId) {
    throw fail('lotId, bidderId and a numeric rate are required', 400, 'invalid_request')
  }
  assertValidRate(rate)
  if (!BID_TYPES.has(type)) type = 'manual'

  const conn = await pool.getConnection()
  await conn.beginTransaction()
  try {
    /* FOR UPDATE is the whole point: it serialises concurrent bids on this lot
       so each one sees the previous winner's rate, not a stale read. */
    const [[lot]] = await conn.query(
      `SELECT id, lot_no, catalogue_id, seller_id, status, start_rate, increment, current_rate,
              leading_bidder_id, bid_count, ends_at, extensions, uom, pre_bid_emd, indicative_qty,
              max_jump_pct, confirm_jump_pct
         FROM lots WHERE id = ? FOR UPDATE`, [lotId])
    if (!lot) throw fail('Lot not found', 404)

    const [[cat]] = await conn.query(
      'SELECT id, status, type, seller_id, anti_snipe_minutes, ends_at, emd_required, max_jump_pct, confirm_jump_pct FROM catalogues WHERE id = ?',
      [lot.catalogue_id])
    if (!cat || cat.status !== 'live' || lot.status !== 'live') throw fail('Lot is not live')

    /* The countdown is the law even though no scheduler flips the row yet:
       lots stay status='live' in the database after their close, and the
       client's own tick is what hides them. The server is the authority, so a
       bid landing after the (possibly anti-snipe-extended) close is refused
       here rather than trusted to the caller's clock. Tender lots have a null
       ends_at and close with their catalogue. */
    const now = Date.now()
    const closesAt = lot.ends_at ? new Date(lot.ends_at).getTime()
      : cat.ends_at ? new Date(cat.ends_at).getTime() : null
    if (closesAt !== null && now >= closesAt) throw fail('Bidding on this lot has closed')

    await assertEligibleBidder(conn, { bidderId, lot, cat })

    const isTender = cat.type === 'tender'

    /* Sealed tender: exactly one offer per buyer per lot, no revision. */
    if (isTender) {
      const [[existing]] = await conn.query(
        "SELECT COUNT(*) n FROM bids WHERE lot_id = ? AND bidder_id = ? AND status = 'valid'",
        [lotId, bidderId])
      if (Number(existing.n) > 0) throw fail('You have already submitted an offer for this lot')
    }

    /* A tender offer is ranked against the floor, not against a visible rate. */
    const current = num(lot.current_rate)
    const minRate = isTender || current === null
      ? num(lot.start_rate)
      : current + num(lot.increment)
    if (rate < minRate) {
      throw fail(`Minimum ${isTender ? 'offer' : 'next bid'} is ${minRate} per ${lot.uom}`)
    }

    /* D5: the leader cannot outbid themselves by hand. Raising their ceiling is
       what an auto-bid is for. */
    if (!isTender && type === 'manual' && lot.leading_bidder_id === bidderId) {
      throw fail('You are already the highest bidder on this lot', 409, 'already_leading')
    }

    /* D1: a bid far above the going rate is almost always a typing mistake and
       is a binding commitment. Above the cap it is refused; above the confirm
       level it has to be confirmed with the figures in front of the bidder. */
    const reference = current === null ? num(lot.start_rate) : current
    if (!isTender && reference > 0) {
      const { maxPct, confirmPct } = await jumpRules(conn, lot, cat)
      const jumpPct = ((rate - reference) / reference) * 100
      const liability = Math.round(rate * num(lot.indicative_qty) * 100) / 100
      const details = { rate, reference, jumpPct: Math.round(jumpPct * 10) / 10, quantity: num(lot.indicative_qty), uom: lot.uom, liability }
      if (maxPct > 0 && jumpPct > maxPct) {
        throw Object.assign(
          fail(`That bid is ${details.jumpPct}% above the current rate. The most this lot allows in one bid is ${maxPct}%.`, 400, 'bid_jump_too_large'),
          { details: { ...details, maxPct } })
      }
      if (confirmPct > 0 && jumpPct > confirmPct && confirmed !== true) {
        throw Object.assign(
          fail(`This bid is ${details.jumpPct}% above the current rate. Confirm that ${rate} per ${lot.uom} for ${details.quantity} ${lot.uom} (about ${liability}) is what you mean.`, 409, 'confirm_large_bid'),
          { details: { ...details, confirmPct } })
      }
    }

    const bid = {
      id: `bid-${randomUUID().slice(0, 12)}`,
      lotId, catalogueId: cat.id, bidderId, rate,
      at: new Date(now).toISOString(), type, status: 'valid',
    }

    /* Anti-snipe: a bid inside the last N minutes pushes the close out by N.
       Tender lots have no visible countdown to snipe, so they are exempt. */
    let endsAt = lot.ends_at ? new Date(lot.ends_at).getTime() : null
    let extensions = lot.extensions
    if (!isTender && endsAt !== null) {
      const window = cat.anti_snipe_minutes * 60_000
      if (endsAt - now < window) {
        endsAt += window
        extensions += 1
      }
    }

    await conn.query(
      'INSERT INTO bids (id, lot_id, catalogue_id, bidder_id, rate, at, type, status) VALUES (?,?,?,?,?,?,?,?)',
      [bid.id, lotId, cat.id, bidderId, rate, dbTime(now), type, 'valid'])

    await conn.query(
      `UPDATE lots SET current_rate = ?, leading_bidder_id = ?, bid_count = bid_count + 1,
              ends_at = ?, extensions = ? WHERE id = ?`,
      [rate, bidderId, endsAt === null ? null : dbTime(endsAt), extensions, lotId])

    /* An outbid is a record, not just a stream event: the displaced bidder finds
       it in their notifications even if they were offline. */
    if (!isTender && lot.leading_bidder_id && lot.leading_bidder_id !== bidderId) {
      await notifyUser(conn, lot.leading_bidder_id, 'bid', `You have been outbid — ${lot.lot_no}`,
        `The rate is now ${rate} per ${lot.uom}.`, '/buyer/auction-status')
    }

    /* Auto-bids answer in the same transaction, under the same lot lock (D5). */
    const settled = isTender ? null : await settleProxies(conn, lotId, { now })

    await conn.commit()

    /* Everyone watching this lot learns the new rate from one place — the
       server that accepted it — rather than each browser working it out from
       its own copy. `bidderId` is deliberately absent: identity is masked per
       the disclosure rules, and the stream is the last place to leak it. */
    /* A sealed tender must not announce its rates or its count (FB-020). */
    publish(isTender
      ? { type: 'bid.placed', lotId, catalogueId: cat.id, sealed: true }
      : {
        type: 'bid.placed',
        lotId, catalogueId: cat.id,
        currentRate: rate,
        bidCount: lot.bid_count + 1,
        endsAt: endsAt === null ? null : new Date(endsAt).toISOString(),
        extended: extensions !== lot.extensions,
      })
    if (lot.leading_bidder_id && lot.leading_bidder_id !== bidderId && !isTender) {
      publish({ type: 'bid.outbid', userId: lot.leading_bidder_id, lotId, catalogueId: cat.id, currentRate: rate })
    }
    /* After the bid's own announcement, so watchers end on the final rate. */
    if (settled?.changed) announceSettle(lotId, settled)

    /* The answer describes the lot as it now stands: an auto-bid may already
       have answered this bid. */
    const final = settled?.changed
      ? { currentRate: settled.price, leadingBidderId: settled.leaderId, bidCount: settled.bidCount, endsAt: settled.endsAt, extended: settled.extended || extensions !== lot.extensions }
      : { currentRate: rate, leadingBidderId: bidderId, bidCount: lot.bid_count + 1, endsAt: endsAt === null ? null : new Date(endsAt).toISOString(), extended: extensions !== lot.extensions }
    return {
      ok: true,
      bid,
      lot: {
        id: lot.id, currentRate: final.currentRate, leadingBidderId: final.leadingBidderId,
        bidCount: final.bidCount, endsAt: final.endsAt, extensions: extensions + (settled?.extended && extensions === lot.extensions ? 1 : 0),
      },
      /* So the caller can tell whoever just lost the lead. */
      outbid: !isTender && lot.leading_bidder_id && lot.leading_bidder_id !== bidderId
        ? lot.leading_bidder_id : null,
      /* True when an auto-bid has already overtaken this bid. */
      overtaken: final.leadingBidderId !== bidderId,
      extended: final.extended,
    }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

/* The EMD window rules, mirroring src/lib/emd.ts on the client: funding is
   accepted between `emd_opens_at` (default: 30 days before the deadline) and
   `emd_deadline` (default: 1 day before go-live), and an approved exemption
   request reopens a closed window. The client enforces the same rules for the
   UI; these are the authoritative copy. */
const DAY_MS = 24 * 3600_000
const emdDeadlineMs = (cat) =>
  cat.emd_deadline ? new Date(cat.emd_deadline).getTime()
    : new Date(cat.starts_at).getTime() - DAY_MS
const emdOpensAtMs = (cat) =>
  cat.emd_opens_at ? new Date(cat.emd_opens_at).getTime()
    : emdDeadlineMs(cat) - 30 * DAY_MS

/** Largest single wallet credit. A safeguard against a typo or a compromised
 *  Finance session, NOT a commercial policy: tune it with WALLET_CREDIT_MAX. */
const walletCreditMax = () => Number(process.env.WALLET_CREDIT_MAX ?? 10_000_000)

const validAmount = (amount) =>
  typeof amount === 'number' && Number.isFinite(amount) && amount > 0
  && Math.abs(Math.round(amount * 100) - amount * 100) < 1e-6

const validKey = (key) => typeof key === 'string' && key.length >= 8 && key.length <= 96

/** Lock EMD against a set of lots in one catalogue, from the buyer's wallet.
 *
 *  FB-003: this is the ONLY code (with the scheduler's release) that may mark a
 *  lot funded. Each lock writes one wallet_ledger row, one emd_holds row per lot
 *  and the mirror flag in selection_lots, in one transaction, so
 *  balance + emd_locked never drifts from the ledger. A retry with the same
 *  `idempotencyKey` returns the original answer instead of locking again. */
export async function fundEmd({ buyerId, catalogueId, lotIds, method = 'wallet', idempotencyKey = null }) {
  if (typeof buyerId !== 'string' || typeof catalogueId !== 'string' || !buyerId || !catalogueId || !Array.isArray(lotIds) || lotIds.length === 0
      || lotIds.some((id) => typeof id !== 'string')) {
    throw fail('buyerId, catalogueId and a non-empty lotIds array are required', 400, 'invalid_request')
  }
  lotIds = [...new Set(lotIds)]
  if (idempotencyKey !== null && !validKey(idempotencyKey)) {
    throw fail('Idempotency-Key must be 8 to 96 characters', 400, 'invalid_idempotency_key')
  }

  const conn = await pool.getConnection()
  await conn.beginTransaction()
  try {
    const [[buyer]] = await conn.query('SELECT id, role, status FROM users WHERE id = ?', [buyerId])
    if (!buyer || buyer.role !== 'buyer') {
      throw fail('Only registered buyers can fund EMD', 403, 'bidder_not_buyer')
    }
    if (buyer.status !== 'active') throw fail('This account cannot fund EMD', 403, 'account_restricted')

    const [[cat]] = await conn.query(
      'SELECT id, code, status, starts_at, emd_deadline, emd_opens_at FROM catalogues WHERE id = ?',
      [catalogueId])
    if (!cat) throw fail('Catalogue not found', 404)
    if (cat.status !== 'upcoming' && cat.status !== 'live') {
      throw fail('This auction is not open for EMD')
    }
    const now = Date.now()
    if (cat.status === 'upcoming' && now < emdOpensAtMs(cat)) {
      throw fail(`EMD for ${cat.code} has not opened yet`)
    }
    if (now > emdDeadlineMs(cat)) {
      const [[exempt]] = await conn.query(
        `SELECT COUNT(*) n FROM emd_exemption_requests
          WHERE buyer_id = ? AND catalogue_id = ? AND status = 'approved'`,
        [buyerId, catalogueId])
      if (Number(exempt.n) === 0) {
        throw fail(`EMD for ${cat.code} closed at its deadline — this auction can no longer be joined`)
      }
    }

    /* Lock the wallet before reading the balance, so two concurrent fundings
       cannot both see the same available amount. */
    const [[wallet]] = await conn.query(
      'SELECT user_id, balance, emd_locked FROM wallets WHERE user_id = ? FOR UPDATE', [buyerId])
    if (!wallet) throw fail('No wallet for this buyer', 404)

    /* Replay: the wallet lock above serialises this check against the original. */
    if (idempotencyKey) {
      const [[prior]] = await conn.query(
        'SELECT id, amount FROM wallet_ledger WHERE user_id = ? AND idempotency_key = ? FOR UPDATE', [buyerId, idempotencyKey])
      if (prior) {
        const [done] = await conn.query('SELECT lot_id FROM emd_holds WHERE lock_ledger_id = ?', [prior.id])
        await conn.commit()
        return {
          ok: true, replayed: true, funded: done.map((r) => r.lot_id), skipped: [],
          amount: -num(prior.amount),
          wallet: { userId: buyerId, balance: num(wallet.balance), emdLocked: num(wallet.emd_locked) },
        }
      }
    }

    const marks = lotIds.map(() => '?').join(', ')
    const [lots] = await conn.query(
      `SELECT id, pre_bid_emd FROM lots WHERE id IN (${marks}) AND catalogue_id = ?`,
      [...lotIds, catalogueId])
    if (lots.length !== lotIds.length) throw fail('Some lots are not in this catalogue', 400)

    /* Already-held lots are skipped rather than double-charged — the client may
       resend a selection that partly overlaps what is already locked. */
    const [funded] = await conn.query(
      `SELECT lot_id FROM emd_holds
        WHERE buyer_id = ? AND status = 'held' AND lot_id IN (${marks}) FOR UPDATE`,
      [buyerId, ...lotIds])
    const alreadyFunded = new Set(funded.map((r) => r.lot_id))
    const toFund = lots.filter((l) => !alreadyFunded.has(l.id))

    const total = toFund.reduce((sum, l) => sum + num(l.pre_bid_emd), 0)
    const balance = num(wallet.balance)
    if (total > balance) {
      throw fail(`EMD of ${total} exceeds the available balance of ${balance}`)
    }

    let ledgerId = null
    if (total > 0) {
      ledgerId = `led-${randomUUID().slice(0, 12)}`
      await conn.query(
        'UPDATE wallets SET balance = balance - ?, emd_locked = emd_locked + ? WHERE user_id = ? AND balance >= ?',
        [total, total, buyerId, total])
      await conn.query(
        `INSERT INTO wallet_ledger (id, user_id, at, type, amount, ref, catalogue_id, note, idempotency_key)
         VALUES (?, ?, ?, 'emd_lock', ?, ?, ?, ?, ?)`,
        [ledgerId, buyerId, dbTime(Date.now()), -total,
         method, catalogueId, `EMD locked on ${toFund.length} lot(s)`, idempotencyKey])
    }

    for (const l of toFund) {
      await conn.query(
        `INSERT INTO emd_holds (id, buyer_id, lot_id, catalogue_id, amount, status, lock_ledger_id, created_at)
         VALUES (?, ?, ?, ?, ?, 'held', ?, ?)
         ON DUPLICATE KEY UPDATE status = 'held', amount = VALUES(amount),
           lock_ledger_id = VALUES(lock_ledger_id), created_at = VALUES(created_at),
           release_ledger_id = NULL, released_at = NULL`,
        [`hold-${randomUUID().slice(0, 12)}`, buyerId, l.id, catalogueId, num(l.pre_bid_emd), ledgerId, dbTime(Date.now())])
      await conn.query(
        `INSERT INTO selection_lots (buyer_id, catalogue_id, lot_id, emd_funded) VALUES (?,?,?,1)
         ON DUPLICATE KEY UPDATE emd_funded = 1`,
        [buyerId, catalogueId, l.id])
    }

    await conn.commit()

    return {
      ok: true,
      funded: toFund.map((l) => l.id),
      skipped: [...alreadyFunded],
      amount: total,
      wallet: {
        userId: buyerId,
        balance: balance - total,
        emdLocked: num(wallet.emd_locked) + total,
      },
    }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

const CREDIT_TYPES = new Set(['topup', 'refund'])

/** Credit a wallet — a verified deposit or a refund. FB-035: every credit
 *  carries an idempotency key and a source. A topup must point at an APPROVED
 *  deposit claim of the same user and can never exceed it (cumulatively); the
 *  amount is capped; the ledger row is written first and the balance moves by
 *  the same delta in the same transaction. */
export async function creditWallet({
  userId, amount, type = 'topup', ref = null, note = null,
  idempotencyKey = null, depositClaimId = null, actorId = null,
}) {
  if (!userId || typeof userId !== 'string') throw fail('userId is required', 400, 'invalid_request')
  if (!validKey(idempotencyKey)) {
    throw fail('An Idempotency-Key of 8 to 96 characters is required', 400, 'idempotency_key_required')
  }
  if (!validAmount(amount)) throw fail('amount must be a positive number with at most two decimals', 400, 'invalid_amount')
  if (amount > walletCreditMax()) throw fail('That amount is above the single-credit limit', 400, 'amount_too_large')
  if (!CREDIT_TYPES.has(type)) throw fail('Only topup and refund credits can be made here', 400, 'invalid_type')
  if (type === 'refund' && !ref) throw fail('A refund credit needs its refund reference', 400, 'ref_required')

  const conn = await pool.getConnection()
  await conn.beginTransaction()
  try {
    const [[wallet]] = await conn.query(
      'SELECT user_id, balance, emd_locked FROM wallets WHERE user_id = ? FOR UPDATE', [userId])
    if (!wallet) throw fail('No wallet for this user', 404)

    const [[prior]] = await conn.query(
      'SELECT id, at, type, amount, ref, note FROM wallet_ledger WHERE user_id = ? AND idempotency_key = ?',
      [userId, idempotencyKey])
    if (prior) {
      await conn.commit()
      return {
        ok: true, replayed: true,
        entry: { id: prior.id, at: iso(prior.at), type: prior.type, amount: num(prior.amount), ref: prior.ref, note: prior.note },
        wallet: { userId, balance: num(wallet.balance), emdLocked: num(wallet.emd_locked) },
      }
    }

    let source = ref
    if (type === 'topup') {
      const [[claim]] = await conn.query(
        'SELECT id, user_id, amount, status FROM deposit_claims WHERE id = ? FOR UPDATE', [depositClaimId ?? ''])
      if (!claim || claim.user_id !== userId || claim.status !== 'approved') {
        throw fail('A topup must reference an approved deposit claim of this account', 409, 'deposit_claim_required')
      }
      const [[used]] = await conn.query(
        "SELECT COALESCE(SUM(amount),0) s FROM wallet_ledger WHERE user_id = ? AND type = 'topup' AND ref = ?",
        [userId, `claim:${claim.id}`])
      if (num(used.s) + amount > num(claim.amount) + 1e-6) {
        throw fail('That deposit claim has already been credited', 409, 'deposit_already_credited')
      }
      source = `claim:${claim.id}`
    }

    const entry = {
      id: `led-${randomUUID().slice(0, 12)}`,
      at: new Date().toISOString(), type, amount, ref: source, note,
    }
    await conn.query(
      'INSERT INTO wallet_ledger (id, user_id, at, type, amount, ref, note, idempotency_key) VALUES (?,?,?,?,?,?,?,?)',
      [entry.id, userId, dbTime(entry.at), type, amount, source, note, idempotencyKey])
    await conn.query('UPDATE wallets SET balance = balance + ? WHERE user_id = ?', [amount, userId])
    await writeAudit(conn, {
      actorId: actorId ?? 'system', action: `wallet.${type}`, target: userId,
      detail: `${amount} credited (${source ?? 'no ref'}), key ${idempotencyKey}`,
    })

    await conn.commit()
    return { ok: true, entry, wallet: { userId, balance: num(wallet.balance) + amount, emdLocked: num(wallet.emd_locked) } }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export { iso }
