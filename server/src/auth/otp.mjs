/* ---------------------------------------------------------------------------
   One-time codes.

   One table, one set of rules, for every "prove you control this address"
   step (registration, password recovery):

     · the code is random, never derived from anything the requester knows
     · only an HMAC of it is stored, bound to the challenge id
     · it expires, it can be tried a few times, and it works once
     · asking for another code replaces the old one and is itself rate-limited
--------------------------------------------------------------------------- */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { pool } from '../db/pool.mjs'
import { env } from '../config/env.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { newId } from './tokens.mjs'

export const OTP_TTL_MINUTES = 10
export const OTP_MAX_ATTEMPTS = 5
export const OTP_RESEND_GAP_SECONDS = Number(process.env.OTP_RESEND_GAP_SECONDS ?? env.OTP_RESEND_GAP_SECONDS ?? 30)
export const OTP_MAX_PER_HOUR = 5

const refuse = (message, status, code) => Object.assign(new Error(message), { status, code, expected: true })
const digest = (id, code) => createHmac('sha256', env.AUTH_SECRET).update(`${id}:${code}`).digest('hex')

/** Make a new code for (user, purpose). Returns the plaintext once, for delivery. */
export async function issueChallenge({ userId, purpose, channel = 'email', destination, ip = null }) {
  const since = toDbDateTime(new Date(Date.now() - 3_600_000))
  const [[recent]] = await pool.execute(
    `SELECT COUNT(*) AS n, MAX(created_at) AS last FROM otp_challenges
      WHERE user_id = ? AND purpose = ? AND created_at > ?`, [userId, purpose, since])
  if (Number(recent.n) >= OTP_MAX_PER_HOUR) {
    throw refuse('Too many codes requested. Try again in an hour.', 429, 'rate_limited')
  }
  if (recent.last && Date.now() - new Date(recent.last).getTime() < OTP_RESEND_GAP_SECONDS * 1000) {
    throw refuse(`Wait ${OTP_RESEND_GAP_SECONDS} seconds before asking for another code.`, 429, 'rate_limited')
  }

  const id = newId('otp')
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const now = new Date()
  /* The newest code is the only live one. */
  await pool.execute(
    `UPDATE otp_challenges SET consumed_at = ? WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL`,
    [toDbDateTime(now), userId, purpose])
  await pool.execute(
    `INSERT INTO otp_challenges (id, user_id, purpose, channel, destination, code_hash,
                                 attempts, max_attempts, created_at, expires_at, ip)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
    [id, userId, purpose, channel, destination, digest(id, code), OTP_MAX_ATTEMPTS,
     toDbDateTime(now), toDbDateTime(new Date(now.getTime() + OTP_TTL_MINUTES * 60_000)), ip])
  return { id, code, expiresInMinutes: OTP_TTL_MINUTES }
}

/**
 * Check a code against the live challenge for (user, purpose).
 * Resolves on success (and burns the challenge); throws a coded 4xx otherwise.
 * The wrong-code answer is the same whether the code is wrong, expired or
 * absent, so it cannot be used to learn which.
 */
export async function checkChallenge({ userId, purpose, code }) {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[row]] = await conn.query(
      `SELECT id, code_hash, attempts, max_attempts, expires_at, locked_at
         FROM otp_challenges
        WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [userId, purpose])
    const wrong = refuse('That code is not right. Check it and try again.', 400, 'invalid_code')
    if (!row || new Date(row.expires_at).getTime() <= Date.now()) { await conn.rollback(); throw wrong }
    if (row.locked_at || row.attempts >= row.max_attempts) {
      await conn.rollback()
      throw refuse('Too many wrong codes. Ask for a new one.', 429, 'otp_locked')
    }

    const given = Buffer.from(digest(row.id, String(code ?? '').trim()), 'hex')
    const want = Buffer.from(row.code_hash, 'hex')
    if (given.length !== want.length || !timingSafeEqual(given, want)) {
      const attempts = row.attempts + 1
      await conn.execute(
        `UPDATE otp_challenges SET attempts = ?, locked_at = ? WHERE id = ?`,
        [attempts, attempts >= row.max_attempts ? toDbDateTime(new Date()) : null, row.id])
      await conn.commit()
      throw wrong
    }
    await conn.execute(`UPDATE otp_challenges SET consumed_at = ? WHERE id = ?`, [toDbDateTime(new Date()), row.id])
    await conn.commit()
  } catch (err) {
    try { await conn.rollback() } catch { /* already finished */ }
    throw err
  } finally {
    conn.release()
  }
}
