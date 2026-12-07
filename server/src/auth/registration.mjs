/* ---------------------------------------------------------------------------
   Registration, e-mail verification and password recovery (FB-007, FB-038).

   The rules this file holds:

   · Registering creates a REAL account row, 'pending'. It cannot sign in, bid
     or list until the e-mail address is verified with a one-time code; even
     then bidding needs KYC approval and listing needs seller verification,
     which staff grant (see bidding.mjs and policy.mjs).
   · The code goes out through notify/provider.mjs. If this server has no real
     delivery configured it says so (503) instead of pretending a code was sent.
   · Wrong, expired and absent codes all read the same; five wrong codes lock
     the challenge and a fresh code has to be requested (otp.mjs).
   · Recovery never confirms whether an address has an account.
   · Duplicate e-mail, mobile number and GSTIN are refused.
--------------------------------------------------------------------------- */
import { randomInt } from 'node:crypto'
import { pool } from '../db/pool.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { hashPassword, passwordProblem } from './password.mjs'
import { newId } from './tokens.mjs'
import { issueSession, revokeAllForUser } from './sessions.mjs'
import { invalidateUser, invalidateSessions } from './middleware.mjs'
import { issueChallenge, checkChallenge, OTP_TTL_MINUTES, OTP_RESEND_GAP_SECONDS } from './otp.mjs'
import { sendMessage, deliveryAvailable } from '../notify/provider.mjs'
import { tokenBundle } from './authService.mjs'
import { notifyRoles, writeAudit } from '../lib/records.mjs'
import { gstinProblem, panProblem, gstinPanMismatch, normalizeId, panOfGstin } from '../lib/identifiers.mjs'
import { str, email as emailField, oneOf, bool } from '../http/validate.mjs'

export const TERMS_VERSION = '2026-12'

const refuse = (message, status = 400, code = 'invalid_request') =>
  Object.assign(new Error(message), { status, code, expected: true })

export function normalizePhone(raw) {
  const digits = String(raw ?? '').replace(/[^\d]/g, '')
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2)
    : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits
  return /^[6-9]\d{9}$/.test(local) ? local : null
}

async function sendCode({ to, code, purpose }) {
  const reason = purpose === 'register' ? 'verify your e-mail address' : 'reset your password'
  await sendMessage({
    channel: 'email', to, kind: `otp.${purpose}`,
    subject: `Your ferroBid code: ${code}`,
    text: `Use ${code} to ${reason}. It works for ${OTP_TTL_MINUTES} minutes and only once. ` +
      `If you did not ask for this, ignore this message - nothing has changed on your account.`,
  })
}

/* -------------------------------- register -------------------------------- */

export async function register(input) {
  const role = oneOf(input.role, 'Account type', ['buyer', 'seller'])
  const name = str(input.name, 'Name', { max: 120 })
  if (name.length < 2) throw refuse('Enter your name')
  const firm = str(input.firm, 'Company', { max: 191, optional: true })
  const email = emailField(input.email, 'Email')
  const phone = normalizePhone(input.phone)
  if (!phone) throw refuse('Enter a valid 10-digit Indian mobile number')
  const password = str(input.password, 'Password', { max: 200, trim: false })
  const weak = passwordProblem(password, { email, name })
  if (weak) throw refuse(weak, 400, 'weak_password')
  if (bool(input.acceptTerms, 'Terms') !== true) throw refuse('Accept the Terms and Conditions to continue', 400, 'terms_required')

  let gstin = null
  let pan = null
  if (input.gstin) {
    gstin = normalizeId(input.gstin)
    const problem = gstinProblem(gstin)
    if (problem) throw refuse(problem, 400, 'invalid_gstin')
    pan = panOfGstin(gstin)
  }
  if (input.pan) {
    const given = normalizeId(input.pan)
    const problem = panProblem(given)
    if (problem) throw refuse(problem, 400, 'invalid_pan')
    if (gstin) {
      const mismatch = gstinPanMismatch(gstin, given)
      if (mismatch) throw refuse(mismatch, 400, 'invalid_pan')
    }
    pan = given
  }

  if (!deliveryAvailable()) {
    throw refuse('New registrations are not open yet.', 503, 'delivery_unavailable')
  }

  const passwordHash = await hashPassword(password)
  const now = new Date()
  const conn = await pool.getConnection()
  let userId
  try {
    await conn.beginTransaction()
    const [[existing]] = await conn.query(
      `SELECT id, status, email_verified_at FROM users WHERE login_email = ? FOR UPDATE`, [email])
    /* A registration that never verified its address is up for grabs: the
       real owner of the address must be able to take it over. */
    const reusable = existing && existing.status === 'pending' && !existing.email_verified_at
    if (existing && !reusable) {
      throw refuse('An account with this email already exists. Sign in instead.', 409, 'already_registered')
    }
    userId = reusable ? existing.id : newId(`u-${role}`)

    const [[samePhone]] = await conn.query(
      `SELECT id FROM users WHERE phone = ? AND id <> ? LIMIT 1`, [phone, userId])
    if (samePhone) throw refuse('That mobile number is already registered.', 409, 'phone_in_use')
    if (gstin) {
      const [[sameGstin]] = await conn.query(
        `SELECT id FROM users WHERE gstin = ? AND role = ? AND id <> ? LIMIT 1`, [gstin, role, userId])
      if (sameGstin) throw refuse('That GSTIN is already registered.', 409, 'gstin_in_use')
    }

    if (reusable) {
      await conn.execute(
        `UPDATE users SET name = ?, firm = ?, phone = ?, email = ?, role = ?, gstin = ?, pan = ?,
                password_hash = ?, password_set_at = ?
          WHERE id = ?`,
        [name, firm, phone, email, role, gstin, pan, passwordHash, toDbDateTime(now), userId])
    } else {
      await conn.execute(
        `INSERT INTO users (id, name, firm, phone, email, login_email, role, status, kyc_status, seller_verified,
                            standing, city, gstin, pan, avatar_hue, bidder_id, joined_at,
                            password_hash, password_set_at, must_change_password, token_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'none', 0, 'good', '', ?, ?, ?, ?, ?, ?, ?, 0, 1)`,
        [userId, name, firm ?? '', phone, email, email, role, gstin, pan, randomInt(0, 360),
         `FB${randomInt(100_000, 1_000_000)}`, toDbDateTime(now), passwordHash, toDbDateTime(now)])
    }
    await conn.execute(
      `INSERT INTO terms_acceptances (id, user_id, terms_version, accepted_at, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [newId('tac'), userId, TERMS_VERSION, toDbDateTime(now),
       input.ip ? String(input.ip).slice(0, 64) : null, input.userAgent ? String(input.userAgent).slice(0, 255) : null])
    await conn.commit()
  } catch (err) {
    try { await conn.rollback() } catch { /* nothing open */ }
    throw err
  } finally {
    conn.release()
  }

  const challenge = await issueChallenge({ userId, purpose: 'register', destination: email, ip: input.ip })
  await sendCode({ to: email, code: challenge.code, purpose: 'register' })
  return { ok: true, email, expiresInMinutes: challenge.expiresInMinutes, resendAfterSeconds: OTP_RESEND_GAP_SECONDS }
}

/* ------------------------------- verify code ------------------------------ */

export async function verifyRegistration({ email, code, ip, userAgent }) {
  const address = emailField(email, 'Email')
  const [[user]] = await pool.execute(
    `SELECT id, name, role, status, token_version FROM users WHERE login_email = ? LIMIT 1`, [address])
  if (!user || user.status !== 'pending') {
    throw refuse('That code is not right. Check it and try again.', 400, 'invalid_code')
  }
  await checkChallenge({ userId: user.id, purpose: 'register', code })

  const now = toDbDateTime(new Date())
  await pool.execute(
    `UPDATE users SET status = 'active', email_verified_at = ? WHERE id = ? AND status = 'pending'`, [now, user.id])
  invalidateUser(user.id)

  const conn = await pool.getConnection()
  try {
    await notifyRoles(conn, ['sub_admin'], 'kyc', 'New registration',
      `${user.name} (${user.role}) verified their email and is waiting for KYC review.`, '#/sub/kyc')
    await writeAudit(conn, {
      actorId: user.id, action: 'account.registered', target: user.id,
      detail: `Self-registered as ${user.role}; email verified.`,
    })
  } finally { conn.release() }

  const session = await issueSession({ userId: user.id, ip, userAgent })
  return { ...tokenBundle({ ...user, status: 'active' }, session), mustChangePassword: false }
}

export async function resendRegistrationCode({ email, ip }) {
  const address = emailField(email, 'Email')
  const [[user]] = await pool.execute(
    `SELECT id FROM users WHERE login_email = ? AND status = 'pending' LIMIT 1`, [address])
  if (!user) return { ok: true }          // never say whether the address is registered
  if (!deliveryAvailable()) throw refuse('Messages cannot be sent right now.', 503, 'delivery_unavailable')
  const challenge = await issueChallenge({ userId: user.id, purpose: 'register', destination: address, ip })
  await sendCode({ to: address, code: challenge.code, purpose: 'register' })
  return { ok: true, resendAfterSeconds: OTP_RESEND_GAP_SECONDS }
}

/* -------------------------------- recovery -------------------------------- */

/** Always answers the same, whether or not the address has an account. */
export async function forgotPassword({ identifier, ip }) {
  const address = str(identifier, 'Email', { max: 191 }).toLowerCase()
  const [[user]] = await pool.execute(
    `SELECT id, role FROM users WHERE login_email = ? AND status = 'active' LIMIT 1`, [address])
  /* The break-glass account is reset by platform support, not by e-mail. */
  if (user && user.role !== 'super_admin' && deliveryAvailable()) {
    try {
      const challenge = await issueChallenge({ userId: user.id, purpose: 'recover', destination: address, ip })
      await sendCode({ to: address, code: challenge.code, purpose: 'recover' })
    } catch (err) {
      if (!err.expected) throw err        // a rate limit must look like a success from outside
    }
  }
  return { ok: true, message: 'If that address has an account, a code is on its way.' }
}

export async function recoverPassword({ identifier, code, newPassword }) {
  const address = str(identifier, 'Email', { max: 191 }).toLowerCase()
  const secret = str(newPassword, 'New password', { max: 200, trim: false })
  const [[user]] = await pool.execute(
    `SELECT id, name, login_email FROM users WHERE login_email = ? AND status = 'active' AND role <> 'super_admin' LIMIT 1`,
    [address])
  if (!user) throw refuse('That code is not right. Check it and try again.', 400, 'invalid_code')

  const weak = passwordProblem(secret, { email: user.login_email, name: user.name })
  if (weak) throw refuse(weak, 400, 'weak_password')
  await checkChallenge({ userId: user.id, purpose: 'recover', code })

  await pool.execute(
    `UPDATE users SET password_hash = ?, password_set_at = ?, must_change_password = 0,
            failed_attempts = 0, locked_until = NULL, token_version = token_version + 1
      WHERE id = ?`,
    [await hashPassword(secret), toDbDateTime(new Date()), user.id])
  invalidateUser(user.id)
  await revokeAllForUser(user.id, 'password_recovered')
  invalidateSessions()
  const conn = await pool.getConnection()
  try {
    await writeAudit(conn, { actorId: user.id, action: 'password.recovered', target: user.id,
      detail: 'Password reset with an e-mailed code; every session ended.' })
  } finally { conn.release() }
  return { ok: true }
}
