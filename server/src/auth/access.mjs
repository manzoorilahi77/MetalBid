/* ---------------------------------------------------------------------------
   The access policy, as the server enforces it.

   The frontend's lib/access.ts holds the full catalogue — every section and
   action — and decides what to draw. The server needs two narrower answers:

   1. May this person read a module's data although their role is not one of
      that module's own? Yes, when an admin has lent them View on any section
      of it — through their role's saved defaults or their own exceptions.
      Only the three working desks can be lent: auctions, operations, finance.

   2. Is this change to the policy one the person saving it may make? A Sub
      Admin may not touch the Sub Admin or CEO role, nor anyone holding those
      roles, nor themselves; may not grant "Log in as another user"; may not
      set an approval limit above ₹5 lakh. A customer account never holds a
      staff screen, whoever saves it.

   The policy itself is one row in app_settings, cached for a few seconds like
   the account cache in middleware.mjs, and dropped the moment it is saved.
--------------------------------------------------------------------------- */
import { pool } from '../db.mjs'
import { hasRole } from './roles.mjs'
import { EMPTY_POLICY, hasCapability, isLentModule, writesOnModule } from './accessPolicy.mjs'

export {
  EMPTY_POLICY, LENDABLE_MODULES, hasCapability, holdsKey, isLentModule, isLentWriter, removedWriteRefusal, viewsOnModule,
  writesOnModule, validateAccessPolicyChange,
} from './accessPolicy.mjs'

const fail = (status, error, message) =>
  Object.assign(new Error(message), { status, code: error, expected: true })

/* --------------------------------- cache ---------------------------------- */

const TTL_MS = 5_000
let cached = null

export function invalidateAccessPolicy() { cached = null }

function parse(value) {
  let v = value
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { v = null }
  }
  return v && typeof v === 'object' ? v : EMPTY_POLICY
}

export async function loadAccessPolicy() {
  if (cached && cached.until > Date.now()) return cached.policy
  const [rows] = await pool.execute(
    "SELECT value FROM app_settings WHERE setting_key = 'accessPolicy' LIMIT 1")
  const policy = parse(rows[0]?.value ?? null)
  cached = { policy, until: Date.now() + TTL_MS }
  return policy
}

/**
 * requireRole, plus anyone an admin has lent a section of `moduleKey` to.
 * Same 401/403 behaviour and wording as requireRole when neither applies.
 */
export function requireRoleOrLent(moduleKey, ...allowed) {
  const flat = allowed.flat()
  return async (req, _res, next) => {
    if (!req.auth) return next(fail(401, 'unauthenticated', 'Sign in to continue'))
    if (hasRole(req.auth.role, flat)) return next()
    try {
      if (isLentModule(await loadAccessPolicy(), req.auth, moduleKey)) return next()
    } catch (err) {
      return next(err)
    }
    return next(fail(403, 'forbidden', 'Your role cannot access this'))
  }
}

/**
 * requireRole, plus anyone an admin has lent an action (not just View) on
 * `moduleKey` to — for the routes that move money outside /api/mutate.
 */
export function requireRoleOrLentWrite(moduleKey, ...allowed) {
  const flat = allowed.flat()
  return async (req, _res, next) => {
    if (!req.auth) return next(fail(401, 'unauthenticated', 'Sign in to continue'))
    if (hasRole(req.auth.role, flat)) return next()
    try {
      if (!['buyer', 'seller'].includes(req.auth.role)
        && writesOnModule(await loadAccessPolicy(), req.auth, moduleKey).size > 0) return next()
    } catch (err) {
      return next(err)
    }
    return next(fail(403, 'forbidden', 'Your role cannot access this'))
  }
}

/**
 * A capability from Users › access — "Log in as another user", "Reset other
 * users' passwords". Runs after requireRole: the role admits, this narrows.
 */
export function requireCapability(cap, message) {
  return async (req, _res, next) => {
    if (!req.auth) return next(fail(401, 'unauthenticated', 'Sign in to continue'))
    try {
      if (hasCapability(await loadAccessPolicy(), req.auth, cap)) return next()
    } catch (err) {
      return next(err)
    }
    return next(fail(403, 'forbidden', message))
  }
}

/** The signed-in person's own slice of the policy. */
export async function myAccess(auth) {
  const policy = await loadAccessPolicy()
  return {
    role: policy.roles?.[auth.role] ?? null,
    user: policy.users?.[auth.userId] ?? null,
  }
}

/** Roles of the given accounts, from the database. */
export async function rolesOfUsers(userIds) {
  if (!userIds.length) return {}
  const [rows] = await pool.query('SELECT id, role FROM users WHERE id IN (?)', [userIds])
  return Object.fromEntries(rows.map((r) => [r.id, r.role]))
}
