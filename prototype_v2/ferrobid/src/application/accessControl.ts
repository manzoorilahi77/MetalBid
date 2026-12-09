/* ---------------------------------------------------------------------------
   Application layer — changing who may do what.

   Three changes, each a plan the store applies: a role's defaults, one
   person's exceptions, and taking a person's exceptions away. The rules that
   decide whether a change is allowed live here, not in the screen, so the
   screen cannot be the only thing standing between a Sub Admin and a power
   they do not hold themselves.

   The Sub Admin rules, in full:
   · cannot change the Sub Admin or CEO role, nor anyone holding either (nor a
     Super Admin);
   · can only hand out section access the Sub Admin role itself holds — putting
     back something a role or person had by default is always allowed;
   · cannot grant "Log in as another user";
   · cannot set an approval limit above ₹5 lakh.

   Every change needs a reason, and it goes on the record with it.
--------------------------------------------------------------------------- */
import { checkAuth } from './authorization'
import {
  CAPABILITIES, LIMIT_KINDS, SUB_ADMIN_LIMIT_CAP, SUB_ADMIN_PROTECTED_ROLES,
  defaultPermissions, defaultSettings, describeKey, isManagedRole, isoDay, limitAmount, lockReason,
  parseKey, rolePermissions, roleSettings, type ManagedRole,
} from '../lib/access'
import { ROLE_LABEL } from '../store/constants'
import type {
  AccessPolicy, AccessSettings, Role, RoleAccessRecord, User, UserAccessExtension, UserAccessOverride, UserAccessRecord,
} from '../types'

type Result<T> = { ok: true; plan: T } | { ok: false; error: string }

interface Ctx {
  actorRole: Role
  actorId: string | undefined
  actorName: string
  policy: AccessPolicy
  now: number
}

export interface AccessPlan {
  policy: AccessPolicy
  audit: { action: string; target: string; detail: string; severity: 'critical' | 'warning' }
  /** Who to tell. A role change tells everyone holding the role. */
  notify: { userId?: string; role?: Role; title: string; body: string; href?: string } | null
}

const MIN_REASON = 5

function commonChecks(ctx: Ctx, reason: string): string | null {
  const auth = checkAuth('administerAccounts', ctx.actorRole)
  if (auth) return auth
  if (reason.trim().length < MIN_REASON) return 'Give a reason — it goes on the record with the change'
  return null
}

const isSubAdmin = (ctx: Ctx) => ctx.actorRole === 'sub_admin'

/** A Sub Admin may only hand out what their own role holds. Restoring a
 *  default is never an escalation, so `baseline` (what the target had by
 *  default) is always allowed back. */
function escalation(ctx: Ctx, added: string[], baseline: Set<string>): string | null {
  if (!isSubAdmin(ctx)) return null
  const mine = new Set(rolePermissions(ctx.policy, 'sub_admin'))
  const bad = added.find((k) => !mine.has(k) && !baseline.has(k))
  return bad ? `A Sub Admin can only give access the Sub Admin role holds — ${describeKey(bad)}` : null
}

function settingsChecks(ctx: Ctx, next: Partial<AccessSettings> | UserAccessExtension, current: AccessSettings): string | null {
  if (!isSubAdmin(ctx)) return null
  if (next.caps?.impersonate && !current.caps.impersonate) return 'Only a Super Admin can grant “Log in as another user”'
  for (const { key, label } of LIMIT_KINDS) {
    const l = next.limits?.[key]
    if (l && l !== current.limits[key] && limitAmount(l) > limitAmount(SUB_ADMIN_LIMIT_CAP)) {
      return `A Sub Admin can set the ${label.toLowerCase()} up to ₹5 lakh — above that is a Super Admin change`
    }
  }
  return null
}

const unknownKey = (keys: string[]) => keys.find((k) => !parseKey(k))

function summarise(added: string[], removed: string[]): string {
  const parts: string[] = []
  if (added.length) parts.push(`+ ${added.slice(0, 4).map(describeKey).join('; ')}${added.length > 4 ? ` and ${added.length - 4} more` : ''}`)
  if (removed.length) parts.push(`− ${removed.slice(0, 4).map(describeKey).join('; ')}${removed.length > 4 ? ` and ${removed.length - 4} more` : ''}`)
  return parts.join(' · ')
}

function settingsSummary(before: AccessSettings, after: Partial<AccessSettings> | UserAccessExtension): string[] {
  const out: string[] = []
  if (after.scope && after.scope !== before.scope) out.push(`scope ${before.scope} → ${after.scope}`)
  const list = (v: string[] | undefined) => (v?.length ? [...v].sort().join(', ') : 'any')
  if (after.regions && list(after.regions) !== list(before.regions)) out.push(`regions ${list(before.regions)} → ${list(after.regions)}`)
  if (after.yards && list(after.yards) !== list(before.yards)) out.push(`yards ${list(before.yards)} → ${list(after.yards)}`)
  for (const { key } of LIMIT_KINDS) {
    const l = after.limits?.[key]
    if (l && l !== before.limits[key]) out.push(`${key} limit ${before.limits[key]} → ${l}`)
  }
  for (const c of CAPABILITIES) {
    const v = after.caps?.[c.key]
    if (v !== undefined && !!v !== !!before.caps[c.key]) out.push(`${v ? '+' : '−'} ${c.label}`)
  }
  return out
}

/* ----------------------------- role defaults ----------------------------- */

export interface SaveRoleInput {
  permissions: string[]
  settings: AccessSettings
  reason: string
}

export function planSaveRoleAccess(role: Role, input: SaveRoleInput, ctx: Ctx): Result<AccessPlan> {
  const err = commonChecks(ctx, input.reason)
  if (err) return { ok: false, error: err }
  if (!isManagedRole(role)) return { ok: false, error: role === 'super_admin' ? 'The Super Admin always holds everything' : 'That role’s access cannot be set here' }
  if (isSubAdmin(ctx) && SUB_ADMIN_PROTECTED_ROLES.includes(role)) {
    return { ok: false, error: `Only a Super Admin can change the ${ROLE_LABEL[role]} role` }
  }
  const bad = unknownKey(input.permissions)
  if (bad) return { ok: false, error: `Unknown permission: ${bad}` }
  const locked = input.permissions.find((k) => lockReason(role, k))
  if (locked) return { ok: false, error: `${describeKey(locked)}: ${lockReason(role, locked)}` }

  const current = rolePermissions(ctx.policy, role)
  const next = [...new Set(input.permissions)]
  const added = next.filter((k) => !current.includes(k))
  const removed = current.filter((k) => !next.includes(k))
  const esc = escalation(ctx, added, new Set(defaultPermissions(role as ManagedRole)))
  if (esc) return { ok: false, error: esc }
  const currentSettings = roleSettings(ctx.policy, role)
  const sErr = settingsChecks(ctx, input.settings, currentSettings)
  if (sErr) return { ok: false, error: sErr }
  const sChanges = settingsSummary(currentSettings, input.settings)
  if (!added.length && !removed.length && !sChanges.length) return { ok: false, error: 'Nothing has changed' }

  const record: RoleAccessRecord = {
    permissions: next, settings: input.settings, reason: input.reason.trim(),
    updatedAt: new Date(ctx.now).toISOString(), updatedBy: ctx.actorId ?? 'system',
  }
  const detail = [summarise(added, removed), ...sChanges].filter(Boolean).join(' · ')
  return {
    ok: true,
    plan: {
      policy: { ...ctx.policy, rev: (ctx.policy.rev ?? 0) + 1, roles: { ...ctx.policy.roles, [role]: record } },
      audit: { action: 'access.role', target: ROLE_LABEL[role], detail: `${detail} — ${input.reason.trim()}`, severity: 'critical' },
      notify: {
        role, title: 'Your role’s access changed',
        body: `${ctx.actorName} changed what every ${ROLE_LABEL[role]} can open or do. ${input.reason.trim()}`,
      },
    },
  }
}

export function planResetRoleAccess(role: Role, reason: string, ctx: Ctx): Result<AccessPlan> {
  const err = commonChecks(ctx, reason)
  if (err) return { ok: false, error: err }
  if (!isManagedRole(role)) return { ok: false, error: 'That role’s access cannot be set here' }
  if (isSubAdmin(ctx) && SUB_ADMIN_PROTECTED_ROLES.includes(role)) {
    return { ok: false, error: `Only a Super Admin can change the ${ROLE_LABEL[role]} role` }
  }
  if (!ctx.policy.roles[role]) return { ok: false, error: 'This role is already on its defaults' }
  const roles = { ...ctx.policy.roles }
  delete roles[role]
  const before = rolePermissions(ctx.policy, role)
  const after = defaultPermissions(role)
  const added = after.filter((k) => !before.includes(k))
  const removed = before.filter((k) => !after.includes(k))
  const sChanges = settingsSummary(roleSettings(ctx.policy, role), defaultSettings(role))
  /* Restoring defaults can still raise limits or hand back powers; a Sub Admin
     may only do that within their own ceiling. */
  const sErr = settingsChecks(ctx, defaultSettings(role), roleSettings(ctx.policy, role))
  if (sErr) return { ok: false, error: sErr }
  return {
    ok: true,
    plan: {
      policy: { ...ctx.policy, rev: (ctx.policy.rev ?? 0) + 1, roles },
      audit: {
        action: 'access.role.reset', target: ROLE_LABEL[role],
        detail: `Back to defaults${added.length || removed.length || sChanges.length ? ` (${[summarise(added, removed), ...sChanges].filter(Boolean).join(' · ')})` : ''} — ${reason.trim()}`,
        severity: 'critical',
      },
      notify: { role, title: 'Your role’s access changed', body: `${ctx.actorName} put the ${ROLE_LABEL[role]} role back on its defaults. ${reason.trim()}` },
    },
  }
}

/* ------------------------- one person's exceptions ------------------------ */

export interface SaveUserInput {
  overrides: UserAccessOverride[]
  extended: UserAccessExtension
  reason: string
  until?: string
}

function userGuard(target: User | undefined, ctx: Ctx): string | null {
  if (!target) return 'No such account'
  if (target.role === 'super_admin') return 'The Super Admin always holds everything'
  if (!isManagedRole(target.role)) return 'This account’s access cannot be set here'
  if (isSubAdmin(ctx) && SUB_ADMIN_PROTECTED_ROLES.includes(target.role)) {
    return `Only a Super Admin can change a ${ROLE_LABEL[target.role]}’s access`
  }
  if (target.id === ctx.actorId) return 'Nobody can change their own access — ask another admin'
  return null
}

export function planSaveUserAccess(target: User | undefined, input: SaveUserInput, ctx: Ctx): Result<AccessPlan> {
  const err = commonChecks(ctx, input.reason) ?? userGuard(target, ctx)
  if (err) return { ok: false, error: err }
  const user = target!
  const role = user.role
  if (input.until && input.until < isoDay(ctx.now)) return { ok: false, error: 'The end date is already past' }

  /* Normalise: one entry per key, and only entries that differ from the role —
     a "grant" of something the role already gives is not an exception. */
  const rolePerms = new Set(rolePermissions(ctx.policy, role))
  const byKey = new Map<string, UserAccessOverride>()
  for (const o of input.overrides) byKey.set(o.key, o)
  const overrides = [...byKey.values()].filter((o) => (o.mode === 'grant' ? !rolePerms.has(o.key) : rolePerms.has(o.key)))

  const bad = unknownKey(overrides.map((o) => o.key))
  if (bad) return { ok: false, error: `Unknown permission: ${bad}` }
  const locked = overrides.find((o) => o.mode === 'grant' && lockReason(role, o.key))
  if (locked) return { ok: false, error: `${describeKey(locked.key)}: ${lockReason(role, locked.key)}` }

  const previous = ctx.policy.users[user.id]
  const prevGrants = new Set((previous?.overrides ?? []).filter((o) => o.mode === 'grant').map((o) => o.key))
  const grants = overrides.filter((o) => o.mode === 'grant').map((o) => o.key)
  const removes = overrides.filter((o) => o.mode === 'remove').map((o) => o.key)
  /* Re-saving a grant someone else gave is not a new grant. */
  const esc = escalation(ctx, grants.filter((k) => !prevGrants.has(k)), rolePerms)
  if (esc) return { ok: false, error: esc }

  const base = roleSettings(ctx.policy, role)
  const extended = cleanExtension(input.extended, base)
  const prevExt = previous?.extended ?? {}
  const sErr = settingsChecks(ctx, extended, { ...base, limits: { ...base.limits, ...(prevExt.limits ?? {}) }, caps: { ...base.caps, ...(prevExt.caps ?? {}) } })
  if (sErr) return { ok: false, error: sErr }

  const empty = !overrides.length && !Object.keys(extended).length
  const users = { ...ctx.policy.users }
  if (empty) {
    if (!previous) return { ok: false, error: 'Nothing has changed' }
    delete users[user.id]
  } else {
    const record: UserAccessRecord = {
      overrides, extended, reason: input.reason.trim(), until: input.until || undefined,
      updatedAt: new Date(ctx.now).toISOString(), updatedBy: ctx.actorId ?? 'system',
    }
    users[user.id] = record
  }
  const detail = [summarise(grants, removes), ...settingsSummary(base, extended)].filter(Boolean).join(' · ') || 'Exceptions cleared'
  return {
    ok: true,
    plan: {
      policy: { ...ctx.policy, rev: (ctx.policy.rev ?? 0) + 1, users },
      audit: {
        action: 'access.user', target: user.name,
        detail: `${detail}${input.until ? ` · until ${input.until}` : ''} — ${input.reason.trim()}`,
        severity: 'critical',
      },
      notify: {
        userId: user.id, title: 'Your access changed',
        body: empty
          ? `${ctx.actorName} removed the exceptions on your account. You are back on your role’s access. ${input.reason.trim()}`
          : `${ctx.actorName} changed what you can open or do${input.until ? `, until ${input.until}` : ''}. ${input.reason.trim()}`,
      },
    },
  }
}

export function planClearUserAccess(target: User | undefined, reason: string, ctx: Ctx): Result<AccessPlan> {
  const err = commonChecks(ctx, reason) ?? userGuard(target, ctx)
  if (err) return { ok: false, error: err }
  const user = target!
  if (!ctx.policy.users[user.id]) return { ok: false, error: 'This account has no exceptions' }
  const users = { ...ctx.policy.users }
  delete users[user.id]
  return {
    ok: true,
    plan: {
      policy: { ...ctx.policy, rev: (ctx.policy.rev ?? 0) + 1, users },
      audit: { action: 'access.user.clear', target: user.name, detail: `Exceptions removed — ${reason.trim()}`, severity: 'critical' },
      notify: {
        userId: user.id, title: 'Your access changed',
        body: `${ctx.actorName} removed the exceptions on your account. You are back on your role’s access. ${reason.trim()}`,
      },
    },
  }
}

/** Keep only the extended settings that actually differ from the role. */
function cleanExtension(ext: UserAccessExtension, base: AccessSettings): UserAccessExtension {
  const out: UserAccessExtension = {}
  if (ext.scope && ext.scope !== base.scope) out.scope = ext.scope
  if (ext.regions && ext.regions.join('|') !== base.regions.join('|') && ext.regions.length) out.regions = [...ext.regions]
  if (ext.yards && ext.yards.join('|') !== base.yards.join('|') && ext.yards.length) out.yards = [...ext.yards]
  const limits: NonNullable<UserAccessExtension['limits']> = {}
  for (const { key } of LIMIT_KINDS) {
    const l = ext.limits?.[key]
    if (l && l !== base.limits[key]) limits[key] = l
  }
  if (Object.keys(limits).length) out.limits = limits
  const caps: NonNullable<UserAccessExtension['caps']> = {}
  for (const c of CAPABILITIES) {
    const v = ext.caps?.[c.key]
    if (v !== undefined && !!v !== !!base.caps[c.key]) caps[c.key] = v
  }
  if (Object.keys(caps).length) out.caps = caps
  return out
}
