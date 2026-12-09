/* ---------------------------------------------------------------------------
   The access policy's rules, with no database — see access.mjs for the
   cached loader and the route guard built on these. Kept apart so the rules
   can be tested without a connection.
--------------------------------------------------------------------------- */

const fail = (status, error, message) =>
  Object.assign(new Error(message), { status, code: error, expected: true })

export const EMPTY_POLICY = Object.freeze({ version: 1, roles: {}, users: {} })

/** Modules whose sections can be lent outside their own roles. */
export const LENDABLE_MODULES = ['auction', 'ops', 'finance']
const CUSTOMER_ROLES = ['buyer', 'seller']
const CUSTOMER_MODULES = ['buyer', 'seller', 'shared']
const PROTECTED_ROLES = ['sub_admin', 'ceo', 'super_admin']
const LIMIT_ORDER = ['none', '50k', '1l', '5l', '25l', 'unlimited']
const SUB_ADMIN_LIMIT_CAP = '5l'
const KEY_RE = /^[a-z]+\.[a-z]+:(view|create|edit|approve|void|export)$/

export const today = () => new Date().toISOString().slice(0, 10)

/* ------------------------------ lent modules ------------------------------ */

/** The View keys on `moduleKey` this person holds through the policy: their
 *  role's saved record, then their own unexpired exceptions on top. */
export function viewsOnModule(policy, auth, moduleKey, day = today()) {
  const prefix = `${moduleKey}.`
  const isView = (k) => typeof k === 'string' && k.startsWith(prefix) && k.endsWith(':view')
  const views = new Set((policy?.roles?.[auth.role]?.permissions ?? []).filter(isView))
  const rec = policy?.users?.[auth.userId]
  if (rec && !(rec.until && rec.until < day)) {
    for (const o of rec.overrides ?? []) {
      if (!isView(o?.key)) continue
      if (o.mode === 'grant') views.add(o.key)
      else if (o.mode === 'remove') views.delete(o.key)
    }
  }
  return views
}

/** True when this person may read `moduleKey`'s data on a loan. */
export function isLentModule(policy, auth, moduleKey, day) {
  if (!LENDABLE_MODULES.includes(moduleKey)) return false
  if (CUSTOMER_ROLES.includes(auth.role)) return false
  return viewsOnModule(policy, auth, moduleKey, day).size > 0
}

/* ------------------------------ lent actions ------------------------------ */

/** Entities a lent action on a desk may write through /api/mutate. Explicit
 *  rather than inferred from `writableBy`: bids, the audit trail, the money
 *  registry and anything else not named here stay with their own roles. */
export const LENT_WRITE_ENTITIES = {
  finance: ['deliveryOrders', 'bankAccounts', 'depositClaims', 'withdrawalRequests', 'refundRequests',
    'emdForfeitures', 'invoices', 'bankStatementLines', 'commissionSettlements', 'demandDrafts', 'ceoApprovals'],
  auction: ['catalogues', 'cancellationRequests', 'bidVoidRequests', 'resultConfirmations', 'staReferrals',
    'emdExemptionRequests', 'announcements'],
  ops: ['lots', 'catalogues', 'deliveryOrders', 'staReferrals', 'inspectionSlots', 'demandDrafts', 'termsSets', 'ceoApprovals'],
}

const isWrite = (k) => typeof k === 'string' && !k.endsWith(':view') && !k.endsWith(':export')

/** The action keys (Create, Edit, Approve, Void) on `moduleKey` this person
 *  holds through a saved role record or their own unexpired exceptions. A
 *  role's untouched defaults never lend anything outside its own desks, so
 *  only saved records count here. */
export function writesOnModule(policy, auth, moduleKey, day = today()) {
  const prefix = `${moduleKey}.`
  const mine = (k) => typeof k === 'string' && k.startsWith(prefix) && isWrite(k)
  const keys = new Set((policy?.roles?.[auth.role]?.permissions ?? []).filter(mine))
  const rec = policy?.users?.[auth.userId]
  if (rec && !(rec.until && rec.until < day)) {
    for (const o of rec.overrides ?? []) {
      if (!mine(o?.key)) continue
      if (o.mode === 'grant') keys.add(o.key)
      else if (o.mode === 'remove') keys.delete(o.key)
    }
  }
  return keys
}

/** True when a staff account may write `entity` on a loan of some desk. */
export function isLentWriter(policy, auth, entity, day) {
  if (CUSTOMER_ROLES.includes(auth.role)) return false
  return LENDABLE_MODULES.some((m) =>
    (LENT_WRITE_ENTITIES[m] ?? []).includes(entity) && writesOnModule(policy, auth, m, day).size > 0)
}

/* ---------------------------- removed actions ----------------------------- */

/** Records that only the named actions ever write, for a staff caller. A
 *  caller whose access no longer holds any of them may not write the record
 *  at all — the server half of an admin taking an action away. Entities that
 *  an unmapped action also writes (refunds raised from a dispute, EMD
 *  forfeitures, wallets, lots, delivery orders) are deliberately absent: the
 *  app still refuses those actions, but a coarse entity rule here would also
 *  refuse the unmapped one. Keys per role where two desks write one record. */
export const REMOVABLE_WRITES = {
  invoices: ['finance.invoices:create', 'finance.invoices:edit', 'finance.invoices:void'],
  bankStatementLines: ['finance.reconciliation:create', 'finance.reconciliation:edit', 'finance.reconciliation:approve', 'finance.commission:approve'],
  withdrawalRequests: ['finance.withdrawals:approve', 'finance.withdrawals:void'],
  depositClaims: ['finance.deposits:approve'],
  bankAccounts: ['finance.bank:approve'],
  commissionSettlements: ['finance.commission:approve', 'finance.commission:edit'],
  demandDrafts: { finance_admin: ['finance.payments:create'], exec_manager: ['ops.settlement:edit'], sub_admin: ['ops.settlement:edit'] },
  announcements: ['auction.announcements:create'],
  resultConfirmations: ['auction.results:approve'],
  cancellationRequests: ['auction.schedule:void'],
  emdExemptionRequests: ['auction.emd:approve'],
  staReferrals: ['auction.results:edit'],
}

/** Does this person still hold `key`? The server does not carry the role
 *  defaults (they live in the frontend's catalogue), so with no saved role
 *  record the role is taken to hold it — the check can only take away what
 *  an admin has explicitly removed, never refuse what the role rule allows. */
export function holdsKey(policy, auth, key, day = today()) {
  if (auth.role === 'super_admin') return true
  const roleRec = policy?.roles?.[auth.role]
  let held = roleRec ? (roleRec.permissions ?? []).includes(key) : true
  const rec = policy?.users?.[auth.userId]
  if (rec && !(rec.until && rec.until < day)) {
    for (const o of rec.overrides ?? []) {
      if (o?.key !== key) continue
      if (o.mode === 'grant') held = true
      else if (o.mode === 'remove') held = false
    }
  }
  return held
}

/** Null when this staff caller may write `entity`, else the refusal. */
export function removedWriteRefusal(policy, auth, entity, day) {
  if (auth.role === 'super_admin' || CUSTOMER_ROLES.includes(auth.role)) return null
  const spec = REMOVABLE_WRITES[entity]
  if (!spec) return null
  const keys = Array.isArray(spec) ? spec : spec[auth.role]
  if (!keys) return null
  return keys.some((k) => holdsKey(policy, auth, k, day)) ? null : 'Your access no longer includes changing'
}

/* ------------------------------ capabilities ------------------------------ */

/** Each role's capabilities and limits before anyone edits them — the same
 *  table as DEFAULT_SETTINGS in the frontend's lib/access.ts. */
export const ROLE_DEFAULT_SETTINGS = {
  field_exec: { limits: { refund: 'none', payment: 'none', withdrawal: 'none' }, caps: { unmask: true, afterhours: true } },
  exec_manager: { limits: { refund: 'none', payment: 'none', withdrawal: 'none' }, caps: { export: true, unmask: true, broadcast: true, afterhours: true } },
  auction_manager: { limits: { refund: 'none', payment: 'none', withdrawal: 'none' }, caps: { export: true, unmask: true, broadcast: true, afterhours: true } },
  finance_admin: { limits: { refund: 'unlimited', payment: 'unlimited', withdrawal: 'unlimited' }, caps: { export: true, unmask: true, afterhours: true } },
  sub_admin: { limits: { refund: 'none', payment: 'none', withdrawal: 'none' }, caps: { impersonate: true, resetpw: true, export: true, unmask: true, broadcast: true, afterhours: true } },
  ceo: { limits: { refund: 'unlimited', payment: 'unlimited', withdrawal: 'unlimited' }, caps: { export: true, unmask: true, afterhours: true } },
  buyer: { limits: { refund: 'none', payment: 'none', withdrawal: 'none' }, caps: {} },
  seller: { limits: { refund: 'none', payment: 'none', withdrawal: 'none' }, caps: {} },
}

const roleSettings = (policy, role) => policy?.roles?.[role]?.settings ?? ROLE_DEFAULT_SETTINGS[role] ?? { limits: {}, caps: {} }

/** True when this person holds a capability: the Super Admin always; anyone
 *  else through their role (saved or default) and their own exceptions. */
export function hasCapability(policy, auth, cap, day = today()) {
  if (auth.role === 'super_admin') return true
  const rec = policy?.users?.[auth.userId]
  const ext = rec && !(rec.until && rec.until < day) ? rec.extended?.caps : undefined
  if (ext && typeof ext[cap] === 'boolean') return ext[cap]
  return !!roleSettings(policy, auth.role).caps?.[cap]
}

/* ------------------------------- validation ------------------------------- */

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const rank = (l) => LIMIT_ORDER.indexOf(l)
const bad = (message) => fail(400, 'invalid_access_policy', message)
const refused = (message) => fail(403, 'forbidden', message)

function checkShape(doc) {
  if (!doc || typeof doc !== 'object' || doc.version !== 1) throw bad('Access policy must be a version 1 document')
  if (typeof doc.roles !== 'object' || doc.roles === null) throw bad('Access policy roles must be an object')
  if (typeof doc.users !== 'object' || doc.users === null) throw bad('Access policy users must be an object')
  for (const [role, rec] of Object.entries(doc.roles)) {
    if (role === 'super_admin') throw bad('The Super Admin role is not configurable')
    if (!Array.isArray(rec?.permissions) || rec.permissions.some((k) => !KEY_RE.test(k))) {
      throw bad(`Malformed permissions for role ${role}`)
    }
    if (typeof rec.reason !== 'string' || !rec.reason.trim()) throw bad(`Role ${role} needs a reason`)
  }
  for (const [userId, rec] of Object.entries(doc.users)) {
    if (!Array.isArray(rec?.overrides)
      || rec.overrides.some((o) => !KEY_RE.test(o?.key ?? '') || !['grant', 'remove'].includes(o?.mode))) {
      throw bad(`Malformed exceptions for user ${userId}`)
    }
    if (typeof rec.reason !== 'string' || !rec.reason.trim()) throw bad(`User ${userId} exceptions need a reason`)
  }
}

/** Limits and capabilities a settings block newly raises against `before`. */
function raised(before, after) {
  const out = { impersonate: false, overCap: false }
  if (after?.caps?.impersonate && !before?.caps?.impersonate) out.impersonate = true
  for (const kind of ['refund', 'payment', 'withdrawal']) {
    const l = after?.limits?.[kind]
    if (l && l !== before?.limits?.[kind] && rank(l) > rank(SUB_ADMIN_LIMIT_CAP)) out.overCap = true
  }
  return out
}

/**
 * Validate a whole-document save. `roleOf(userIds)` resolves the roles of the
 * accounts whose records changed (a DB lookup in production, a map in tests).
 * Throws an expected error on refusal; returns nothing on success.
 */
export async function validateAccessPolicyChange(prev, next, actor, roleOf) {
  checkShape(next)
  const before = prev && typeof prev === 'object' ? prev : EMPTY_POLICY
  /* Every save moves the revision on. A page that loaded an older copy — or
     none yet — would otherwise overwrite changes it never saw. */
  if (!(Number(next.rev ?? 0) > Number(before.rev ?? 0))) {
    throw fail(409, 'conflict', 'The access policy changed since this page loaded it — reload and make the change again')
  }

  const changedRoles = [...new Set([...Object.keys(before.roles ?? {}), ...Object.keys(next.roles)])]
    .filter((r) => !same(before.roles?.[r], next.roles[r]))
  const changedUsers = [...new Set([...Object.keys(before.users ?? {}), ...Object.keys(next.users)])]
    .filter((u) => !same(before.users?.[u], next.users[u]))
  const roles = changedUsers.length ? await roleOf(changedUsers) : {}

  const customerLeak = (role, keys) =>
    CUSTOMER_ROLES.includes(role) && keys.some((k) => !CUSTOMER_MODULES.includes(k.split('.')[0]))

  for (const r of changedRoles) {
    if (next.roles[r] && customerLeak(r, next.roles[r].permissions)) {
      throw refused('Customer accounts cannot hold staff screens')
    }
  }
  for (const u of changedUsers) {
    const rec = next.users[u]
    if (!rec) continue
    if (!roles[u]) throw bad(`No such account: ${u}`)
    if (roles[u] === 'super_admin') throw bad('The Super Admin always holds everything')
    const grants = rec.overrides.filter((o) => o.mode === 'grant').map((o) => o.key)
    if (customerLeak(roles[u], grants)) throw refused('Customer accounts cannot hold staff screens')
  }

  if (actor.role !== 'sub_admin') return

  for (const r of changedRoles) {
    if (PROTECTED_ROLES.includes(r)) throw refused('Only a Super Admin can change that role')
    const lift = raised(before.roles?.[r]?.settings ?? ROLE_DEFAULT_SETTINGS[r], next.roles[r]?.settings)
    if (lift.impersonate) throw refused('Only a Super Admin can grant “Log in as another user”')
    if (lift.overCap) throw refused('A Sub Admin can set approval limits up to ₹5 lakh')
  }
  for (const u of changedUsers) {
    if (u === actor.userId) throw refused('Nobody can change their own access')
    if (PROTECTED_ROLES.includes(roles[u])) throw refused('Only a Super Admin can change that account’s access')
    const lift = raised(before.users?.[u]?.extended, next.users[u]?.extended)
    if (lift.impersonate) throw refused('Only a Super Admin can grant “Log in as another user”')
    if (lift.overCap) throw refused('A Sub Admin can set approval limits up to ₹5 lakh')
  }
}

