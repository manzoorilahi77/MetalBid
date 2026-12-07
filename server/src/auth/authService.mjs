/* ---------------------------------------------------------------------------
   Sign in, sign out, and everything that hangs off an identity.

   Three properties this file is written to hold:

   1. **A failed login tells you nothing.** Unknown account, wrong password,
      locked, suspended — one message, and the unknown-account path still runs a
      hash so the response time does not sort real accounts from imaginary ones.

   2. **Lockout is per account AND address, with back-off.** Failures are
      counted for the pair (account, address). Someone hammering an account
      from their own network slows themselves down; they cannot lock the real
      owner out from theirs, and a staff account is never hard-locked by a
      stranger (FB-033). A separate per-address ceiling stops one network
      sweeping many accounts.

   3. **Every attempt is written down.** `login_attempts` is the durable half of
      the throttle and the answer to "was this account being probed".
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'
import { PRODUCTION } from '../config/env.mjs'
import { toDbDateTime } from '../lib/time.mjs'
import { hashPassword, verifyPassword, needsRehash, passwordProblem, generateTempPassword } from './password.mjs'
import { signAccessToken, accessTtlFor, newId } from './tokens.mjs'
import { issueSession, rotateSession, revokeByToken, revokeAllForUser, listSessions, revokeSessionById, impersonatorOf } from './sessions.mjs'
import { invalidateUser, invalidateSessions } from './middleware.mjs'
import { notifyUser, writeAudit } from '../lib/records.mjs'
import { isAnonymous, ADMIN_ROLES, hasRole } from './roles.mjs'
import { str, id as idField } from '../http/validate.mjs'

const reject = (message, status = 401, code = 'invalid_credentials') =>
  Object.assign(new Error(message), { status, code, expected: true })

/* One message for every way a sign-in can fail. */
const GENERIC_FAILURE = 'That user ID and password do not match an account'

/* Thresholds. Account lockout is short — long enough to make guessing
   impractical, short enough that a real user who fat-fingered twice is not
   locked out of a live auction they have EMD in.

   Loosened outside production: repeated wrong-password testing should not
   spend fifteen minutes locked out of the box under test. */
const IP_WINDOW_MINUTES = 15
/* Exported so the tests can run the production numbers without production. */
export const throttle = {
  /* Failures from one address against one account before the waiting starts;
     the wait then steps up at 2x and 3x that count. */
  pairFailures: PRODUCTION ? 5 : 100,
  /* Failures from one address against any accounts. */
  ipFailures: PRODUCTION ? 20 : 500,
  waits: [60, 300, 900],      // seconds, measured from the latest failure
}

/* --------------------------------- login --------------------------------- */

export async function login({ identifier, password, ip, userAgent }) {
  const typed = str(identifier, 'User ID', { max: 191 }).toLowerCase()
  const secret = str(password, 'Password', { max: 200, trim: false })

  /* Address-level throttle first: it is one indexed count and it protects the
     expensive path behind it. */
  const windowStart = toDbDateTime(new Date(Date.now() - IP_WINDOW_MINUTES * 60_000))
  const [[ipRow]] = await pool.execute(
    `SELECT COUNT(*) AS n FROM login_attempts
      WHERE ip = ? AND outcome IN ('bad_password', 'unknown_user') AND at > ?`,
    [ip ?? '', windowStart])
  if (Number(ipRow.n) >= throttle.ipFailures) {
    await record({ identifier: typed, ip, userAgent, outcome: 'throttled' })
    throw reject(`Too many failed attempts from this network. Try again in ${IP_WINDOW_MINUTES} minutes.`,
      429, 'rate_limited')
  }

  /* The (account, address) pair, counted for known and unknown identifiers
     alike, so the answer cannot reveal which accounts exist. Failures before the
     pair's last good sign-in do not count. */
  const [[pair]] = await pool.execute(
    `SELECT COUNT(*) AS n, MAX(at) AS last FROM login_attempts
      WHERE identifier = ? AND ip = ? AND outcome IN ('bad_password', 'unknown_user') AND at > ?
        AND at > COALESCE((SELECT MAX(at) FROM login_attempts WHERE identifier = ? AND ip = ? AND outcome = 'ok'), '1970-01-01')`,
    [typed.slice(0, 191), ip ?? '', windowStart, typed.slice(0, 191), ip ?? ''])
  const waitSeconds = pairWait(Number(pair.n))
  if (waitSeconds && pair.last) {
    const remaining = Math.ceil((new Date(pair.last).getTime() + waitSeconds * 1000 - Date.now()) / 1000)
    if (remaining > 0) {
      await verifyPassword(secret, DUMMY_HASH)
      await record({ identifier: typed, ip, userAgent, outcome: 'locked' })
      throw reject(`Too many attempts for this account from this network. Try again in ${Math.ceil(remaining / 60)} minute(s).`,
        429, 'rate_limited')
    }
  }

  const [rows] = await pool.execute(
    `SELECT id, name, role, status, token_version, password_hash, failed_attempts, locked_until,
            must_change_password
       FROM users WHERE login_email = ? LIMIT 1`, [typed])
  const user = rows[0] ?? null

  /* No account: still spend the time a real verify would, so the two cases are
     not distinguishable by how long they take. */
  if (!user || !user.password_hash) {
    await verifyPassword(secret, DUMMY_HASH)
    await record({ identifier: typed, ip, userAgent, outcome: 'unknown_user' })
    throw reject(GENERIC_FAILURE)
  }

  /* A lock an administrator placed by hand still holds. Nothing in the login
     path sets one any more. */
  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    await verifyPassword(secret, DUMMY_HASH)
    await record({ identifier: typed, userId: user.id, ip, userAgent, outcome: 'locked' })
    throw reject(GENERIC_FAILURE)
  }

  if (user.status !== 'active') {
    await verifyPassword(secret, DUMMY_HASH)
    await record({ identifier: typed, userId: user.id, ip, userAgent, outcome: 'suspended' })
    throw reject(GENERIC_FAILURE)
  }

  /* An anonymous shell is not an account. If one ever ends up with a password
     row, refuse it rather than mint a token for a role with no owner. */
  if (isAnonymous(user.role)) {
    await verifyPassword(secret, DUMMY_HASH)
    await record({ identifier: typed, userId: user.id, ip, userAgent, outcome: 'suspended' })
    throw reject(GENERIC_FAILURE)
  }

  const ok = await verifyPassword(secret, user.password_hash)
  if (!ok) {
    await record({ identifier: typed, userId: user.id, ip, userAgent, outcome: 'bad_password' })
    throw reject(GENERIC_FAILURE)
  }

  /* Success. Clear the counters, note the login, and — while the plaintext is
     briefly in hand — upgrade the hash if the cost parameters have moved. */
  const now = new Date()
  const rehash = needsRehash(user.password_hash) ? await hashPassword(secret) : null
  await pool.execute(
    `UPDATE users
        SET failed_attempts = 0, locked_until = NULL, last_login_at = ?
            ${rehash ? ', password_hash = ?, password_set_at = ?' : ''}
      WHERE id = ?`,
    rehash ? [toDbDateTime(now), rehash, toDbDateTime(now), user.id] : [toDbDateTime(now), user.id])
  invalidateUser(user.id)

  await record({ identifier: typed, userId: user.id, ip, userAgent, outcome: 'ok' })

  const session = await issueSession({ userId: user.id, ip, userAgent })
  return {
    ...tokenBundle(user, session),
    mustChangePassword: !!user.must_change_password,
  }
}

/** Seconds a (account, address) pair must wait after `failures` wrong tries. */
export function pairWait(failures) {
  const first = throttle.pairFailures
  if (failures >= first * 3) return throttle.waits[2]
  if (failures >= first * 2) return throttle.waits[1]
  if (failures >= first) return throttle.waits[0]
  return 0
}

/* -------------------------------- refresh -------------------------------- */

export async function refresh({ refreshToken, ip, userAgent }) {
  const token = str(refreshToken, 'Refresh token', { max: 512, trim: false })
  const result = await rotateSession({ token, ip, userAgent })

  if (!result.ok) {
    if (result.reason === 'reuse_detected') {
      /* Belt and braces: rotateSession already killed the family. Bumping the
         token version kills the access tokens that are still in flight too. */
      await pool.execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [result.userId])
      invalidateUser(result.userId)
      invalidateSessions()
      console.warn(`[auth] refresh token reuse for user ${result.userId} — family ${result.familyId} revoked`)
    }
    if (result.reason === 'expired' && result.impersonatedBy) {
      await auditImpersonation('impersonation.expired', result.impersonatedBy, result.userId,
        'The borrowed session reached its time limit and was not renewed')
    }
    throw reject('Your session has expired. Sign in again.', 401, 'session_expired')
  }

  const [rows] = await pool.execute(
    `SELECT id, name, role, status, token_version, must_change_password FROM users WHERE id = ? LIMIT 1`,
    [result.userId])
  const user = rows[0]
  if (!user || user.status !== 'active') {
    await revokeAllForUser(result.userId, 'account_inactive')
    throw reject('Your session has expired. Sign in again.', 401, 'session_expired')
  }

  return {
    ...tokenBundle(user, result),
    mustChangePassword: !!user.must_change_password,
  }
}

/* ----------------------------- impersonation ------------------------------
   A Sub/Super Admin opening another account's session directly — a support
   answer or "does this look right for this role" check, not a credential a
   real sign-in would ever produce. Three roles are refused as a target,
   deliberately narrower than who may act as an admin:

     · super_admin  — the vendor break-glass account; nothing here is a
       legitimate reason to hold its session
     · sub_admin    — impersonation between admins would let one quietly act
       as another and defeat "whoever acts is named in the audit entry",
       which every admin screen in this app depends on
     · ceo          — the one signing authority the CMS's four-eyes rule
       exists to protect; borrowing it would let an admin forge a signature

   Everything else — buyer, seller and every staff desk — is exactly the set
   "different accounts" in the ask means, and exactly what a support case
   needs to reproduce. */

const IMPERSONATION_BLOCKED_ROLES = ['super_admin', 'sub_admin', 'ceo']

/** One audit line for the end of a borrowed session. The administrator is the
 *  actor: it is their access that is ending. */
async function auditImpersonation(action, adminId, targetId, detail) {
  const conn = await pool.getConnection()
  try {
    await writeAudit(conn, { actorId: adminId, action, target: targetId, severity: 'info', detail })
  } finally { conn.release() }
}

export async function impersonate({ auth, userId, reason, ip, userAgent }) {
  if (!hasRole(auth.role, ADMIN_ROLES)) throw reject('Your role cannot sign in as another account', 403, 'forbidden')
  if (auth.impersonatedBy) throw reject('Return to your own account before signing in as someone else', 409, 'invalid_request')
  const target = idField(userId, 'userId')
  /* FB-031: every use has a stated reason, on the record. */
  const why = str(reason, 'Reason', { max: 300, optional: true })?.trim() ?? ''
  if (why.length < 10) throw reject('Say why you are signing in as this account (at least 10 characters)', 400, 'reason_required')
  if (target === auth.userId) throw reject('You are already signed in as this account', 400, 'invalid_request')

  const [rows] = await pool.execute(
    `SELECT id, name, role, status, token_version FROM users WHERE id = ? LIMIT 1`, [target])
  const user = rows[0]
  if (!user) throw reject('No such user', 404, 'not_found')
  if (IMPERSONATION_BLOCKED_ROLES.includes(user.role)) {
    throw reject('This account cannot be signed into this way', 403, 'forbidden')
  }
  if (user.status !== 'active') {
    throw reject(`This account is ${user.status} and cannot sign in`, 409, 'invalid_request')
  }

  const session = await issueSession({ userId: user.id, ip, userAgent, impersonatedBy: auth.userId })
  const conn = await pool.getConnection()
  try {
    await writeAudit(conn, {
      actorId: auth.userId, action: 'impersonation.start', target: user.id, severity: 'warning',
      detail: `${auth.userId} (${auth.role}) opened a session as ${user.id} (${user.role}) until ${session.expiresAt.toISOString()}. Reason: ${why}`,
    })
    await notifyUser(conn, user.id, 'security', 'Support opened your account',
      'A ferroBid administrator signed in to your account to help with a request. They cannot move money or change your password from that session.')
  } finally { conn.release() }
  console.warn(`[auth] ${auth.userId} (${auth.role}) signed in as ${user.id} (${user.role}) — session ${session.sessionId}`)
  return tokenBundle(user, session)
}

/* -------------------------------- sign out ------------------------------- */

export async function logout({ refreshToken, userId, everywhere = false }) {
  if (everywhere && userId) {
    await pool.execute('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [userId])
    invalidateUser(userId)
    const n = await revokeAllForUser(userId, 'signed_out_everywhere')
    invalidateSessions()
    return { ok: true, sessionsEnded: n }
  }
  if (refreshToken) {
    const borrowed = await impersonatorOf(refreshToken)
    const done = await revokeByToken(refreshToken)
    invalidateSessions()
    if (done && borrowed) {
      await auditImpersonation('impersonation.end', borrowed.impersonatedBy, borrowed.userId, 'The administrator returned to their own account')
    }
    return { ok: true, sessionsEnded: done ? 1 : 0 }
  }
  return { ok: true, sessionsEnded: 0 }
}

/* ---------------------------------- me ----------------------------------- */

/** The account behind the current token, plus its live sessions. This is what
 *  the frontend calls on boot to decide whether it still has a session. */
export async function me(auth) {
  const [rows] = await pool.execute(
    `SELECT id, name, firm, phone, email, login_email, role, status, kyc_status, seller_verified,
            standing, city, gstin, avatar_hue, bidder_id, joined_at, last_login_at,
            must_change_password, password_set_at
       FROM users WHERE id = ? LIMIT 1`, [auth.userId])
  const u = rows[0]
  if (!u) throw reject('No such user', 404, 'not_found')

  return {
    user: {
      id: u.id, name: u.name, firm: u.firm, phone: u.phone,
      email: u.login_email ?? u.email, role: u.role, status: u.status,
      kycStatus: u.kyc_status, sellerVerified: !!u.seller_verified, standing: u.standing,
      city: u.city, gstin: u.gstin, avatarHue: Number(u.avatar_hue), bidderId: u.bidder_id,
      joinedAt: u.joined_at ? new Date(u.joined_at).toISOString() : null,
      lastLoginAt: u.last_login_at ? new Date(u.last_login_at).toISOString() : null,
      mustChangePassword: !!u.must_change_password,
      passwordSetAt: u.password_set_at ? new Date(u.password_set_at).toISOString() : null,
    },
    sessions: (await listSessions(auth.userId)).map((s) => ({ ...s, current: s.familyId === auth.sessionFamily })),
  }
}

/** Sign one of your own devices out. Ending the session you are using is allowed. */
export async function revokeSession({ auth, sessionId }) {
  const ended = await revokeSessionById(auth.userId, idField(sessionId, 'sessionId'))
  if (!ended) throw reject('No such session', 404, 'not_found')
  invalidateSessions()
  return { ok: true }
}

/* ---------------------------- change password ---------------------------- */

export async function changePassword({ auth, currentPassword, newPassword, keepOtherSessions = false }) {
  const current = str(currentPassword, 'Current password', { max: 200, trim: false })
  const next = str(newPassword, 'New password', { max: 200, trim: false })

  const [rows] = await pool.execute(
    `SELECT id, name, login_email, password_hash FROM users WHERE id = ? LIMIT 1`, [auth.userId])
  const u = rows[0]
  if (!u) throw reject('No such user', 404, 'not_found')

  if (!u.password_hash || !(await verifyPassword(current, u.password_hash))) {
    throw reject('Your current password is not right', 403, 'invalid_credentials')
  }
  if (current === next) throw reject('Choose a password you have not just used', 400, 'invalid_request')

  const problem = passwordProblem(next, { email: u.login_email, name: u.name })
  if (problem) throw reject(problem, 400, 'weak_password')

  const now = new Date()
  await pool.execute(
    `UPDATE users
        SET password_hash = ?, password_set_at = ?, must_change_password = 0,
            failed_attempts = 0, locked_until = NULL,
            token_version = token_version + 1
      WHERE id = ?`,
    [await hashPassword(next), toDbDateTime(now), u.id])
  invalidateUser(u.id)

  /* Changing a password signs the account out everywhere by default — that is
     the entire point of doing it when you suspect someone else has it. */
  if (!keepOtherSessions) await revokeAllForUser(u.id, 'password_changed')
  invalidateSessions()

  const session = await issueSession({ userId: u.id })
  const [[fresh]] = await pool.execute(
    'SELECT id, name, role, token_version FROM users WHERE id = ? LIMIT 1', [u.id])
  return tokenBundle(fresh, session)
}

/* ------------------------- admin-issued passwords ------------------------ */

/**
 * A Sub Admin (or the break-glass Super Admin) issues a temporary password.
 * Shown to them once, stored only as a hash, and flagged so the account must
 * change it at next sign-in.
 */
export async function issueTemporaryPassword({ auth, userId, password = null }) {
  if (!hasRole(auth.role, ADMIN_ROLES)) throw reject('Your role cannot reset passwords', 403, 'forbidden')
  const target = idField(userId, 'userId')

  const [rows] = await pool.execute('SELECT id, role, name, login_email FROM users WHERE id = ? LIMIT 1', [target])
  const u = rows[0]
  if (!u) throw reject('No such user', 404, 'not_found')

  /* Only the break-glass account may reset another admin's (or the CEO's) password:
     otherwise one Sub Admin can take over another's account, or the CEO's, and
     "who did this" stops being answerable. Impersonation already refuses the CEO. */
  if ((hasRole(u.role, ADMIN_ROLES) || u.role === 'ceo') && auth.role !== 'super_admin' && auth.userId !== u.id) {
    throw reject('Only platform support can reset an administrator password', 403, 'forbidden')
  }

  /* "Set by hand" in the admin UI — support reading it out on a call, or
     matching one the account holder asked for. Same rule a self-chosen
     password has to meet; the difference is who typed it. */
  let temp = generateTempPassword()
  if (password !== null) {
    const chosen = str(password, 'Password', { max: 200, trim: false })
    const problem = passwordProblem(chosen, { email: u.login_email, name: u.name })
    if (problem) throw reject(problem, 400, 'weak_password')
    temp = chosen
  }
  const now = new Date()
  await pool.execute(
    `UPDATE users
        SET password_hash = ?, password_set_at = ?, must_change_password = 1,
            failed_attempts = 0, locked_until = NULL, token_version = token_version + 1
      WHERE id = ?`,
    [await hashPassword(temp), toDbDateTime(now), u.id])
  invalidateUser(u.id)
  await revokeAllForUser(u.id, 'password_reset_by_admin')
  invalidateSessions()

  await pool.execute(
    `INSERT INTO password_resets (id, user_id, mode, password, at, by_id)
     VALUES (?, ?, 'temporary', NULL, ?, ?)`,
    [newId('pwr'), u.id, toDbDateTime(now), auth.userId],
  ).catch((err) => {
    /* The reset itself succeeded; an audit-row failure must be loud but must not
       roll the password back to one nobody now knows. */
    console.error('[auth] password_resets insert failed', err)
  })

  return { userId: u.id, temporaryPassword: temp, mustChangePassword: true }
}

/** Set a password directly — used by scripts/set-password.mjs and by seeding. */
export async function setPasswordDirect({ userId, password, mustChange = false }) {
  const problem = passwordProblem(password)
  if (problem) throw reject(problem, 400, 'weak_password')
  const now = new Date()
  const [res] = await pool.execute(
    `UPDATE users
        SET password_hash = ?, password_set_at = ?, must_change_password = ?,
            failed_attempts = 0, locked_until = NULL, token_version = token_version + 1
      WHERE id = ?`,
    [await hashPassword(password), toDbDateTime(now), mustChange ? 1 : 0, userId])
  invalidateUser(userId)
  return res.affectedRows > 0
}

/* -------------------------------- helpers -------------------------------- */

export function tokenBundle(user, session) {
  return {
    accessToken: signAccessToken({
      userId: user.id, role: user.role, tokenVersion: Number(user.token_version),
      familyId: session.familyId,
    }),
    expiresIn: accessTtlFor(user.role),
    refreshToken: session.token,
    refreshExpiresAt: session.expiresAt.toISOString(),
    user: { id: user.id, name: user.name, role: user.role },
  }
}

async function record({ identifier, userId = null, ip, userAgent, outcome }) {
  try {
    await pool.execute(
      `INSERT INTO login_attempts (identifier, user_id, ip, user_agent, outcome, at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [String(identifier).slice(0, 191), userId, ip ? String(ip).slice(0, 64) : null,
       userAgent ? String(userAgent).slice(0, 255) : null, outcome, toDbDateTime(new Date())])
  } catch (err) {
    /* Never let the audit write break the login path — but never let it fail
       silently either. */
    console.error('[auth] login_attempts insert failed', err)
  }
}

/** Prune old attempt rows. Called by the scheduler. */
export async function pruneLoginAttempts({ keepDays = 90 } = {}) {
  const [res] = await pool.execute(
    'DELETE FROM login_attempts WHERE at < ?',
    [toDbDateTime(new Date(Date.now() - keepDays * 86_400_000))])
  return res.affectedRows
}

/** A real scrypt hash of a value nobody has, used to burn the same time on the
 *  unknown-account path that a genuine verify would. Generated once at startup. */
const DUMMY_HASH = await hashPassword('!not-a-real-password-' + Math.random())
