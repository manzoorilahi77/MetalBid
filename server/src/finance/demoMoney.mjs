/* ---------------------------------------------------------------------------
   Simulated wallet top-up, for demonstrations only (decision D2 / D4).

   No payment gateway, no real money. In a demo environment a buyer can add
   "demo money" to their wallet so the EMD, release and refund workflows can be
   shown end to end. It leaves exactly the records a real top-up leaves - an
   approved deposit claim and a ledger credit - but the claim is marked as a
   simulation (UTR prefix SIM-) so it can never be mistaken for a bank transfer.

   It is OFF unless the server is started with DEMO_MONEY=1. A production
   server never has that, and then this answers 404.
--------------------------------------------------------------------------- */
import { randomUUID } from 'node:crypto'
import { pool } from '../db/pool.mjs'
import { env, PRODUCTION } from '../config/env.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { creditWallet } from '../auction/bidding.mjs'
import { writeAudit } from '../lib/records.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code, expected: true })

/** Simulated money exists for demonstrations only: the flag is ignored outright in production. */
export const demoMoneyEnabled = () => !PRODUCTION && (process.env.DEMO_MONEY ?? env.DEMO_MONEY) === '1'
export const DEMO_TOPUP_MIN = 10_000
export const DEMO_TOPUP_MAX = 1_000_000

export async function simulateTopUp({ auth, amount, idempotencyKey }) {
  if (!demoMoneyEnabled()) throw fail(404, 'demo_money_disabled', 'Simulated top-ups are not available on this server')
  if (auth.role !== 'buyer') throw fail(403, 'forbidden', 'Only a buyer account can add demo money')
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < DEMO_TOPUP_MIN || amount > DEMO_TOPUP_MAX
      || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) {
    throw fail(400, 'invalid_amount', `Choose an amount between ₹${DEMO_TOPUP_MIN} and ₹${DEMO_TOPUP_MAX}`)
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 96) {
    throw fail(400, 'idempotency_key_required', 'An Idempotency-Key of 8 to 96 characters is required')
  }

  /* A replay finds the ledger row the first attempt left, and returns it. */
  const [[prior]] = await pool.query(
    'SELECT id FROM wallet_ledger WHERE user_id = ? AND idempotency_key = ?', [auth.userId, idempotencyKey])
  let claimId
  if (prior) {
    const [[row]] = await pool.query('SELECT ref FROM wallet_ledger WHERE id = ?', [prior.id])
    claimId = String(row.ref).replace(/^claim:/, '')
  } else {
    claimId = `dep-sim-${randomUUID().slice(0, 12)}`
    const at = toDbDateTime(new Date())
    await pool.execute(
      `INSERT INTO deposit_claims (id, user_id, amount, utr, transfer_date, status, created_at, decided_at, decided_by)
       VALUES (?, ?, ?, ?, ?, 'approved', ?, ?, 'system')`,
      [claimId, auth.userId, amount, `SIM-${claimId.slice(-8).toUpperCase()}`, at, at, at])
  }
  const result = await creditWallet({
    userId: auth.userId, amount, type: 'topup', depositClaimId: claimId, actorId: auth.userId,
    note: 'Simulated top-up (demo money, not a real transfer)', idempotencyKey,
  })
  if (!result.replayed) {
    const conn = await pool.getConnection()
    try { await writeAudit(conn, { actorId: auth.userId, action: 'wallet.simulated_topup', target: auth.userId, detail: `Demo money ${amount}` }) } finally { conn.release() }
  }
  return result
}
