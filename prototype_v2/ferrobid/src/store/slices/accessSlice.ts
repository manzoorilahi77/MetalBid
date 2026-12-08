/* ---------------------------------------------------------------------------
   Access — role defaults and named people's exceptions.

   Zustand action → application plan (application/accessControl.ts) → set +
   audit + notify. The whole policy is one setting document, persisted like
   financeConfig (see api/persist.ts SETTING_SLICES).
--------------------------------------------------------------------------- */
import {
  planClearUserAccess, planResetRoleAccess, planSaveRoleAccess, planSaveUserAccess, type AccessPlan,
} from '../../application/accessControl'
import type { InternalHelpers, StoreGet, StoreSet } from '../internal'
import type { State } from '../types'

export const createAccessSlice = (
  set: StoreSet, get: StoreGet, helpers: InternalHelpers,
): Pick<State, 'saveRoleAccess' | 'resetRoleAccess' | 'saveUserAccess' | 'clearUserAccess'> => {
  const ctx = () => {
    const s = get()
    return {
      actorRole: s.role, actorId: s.currentUser?.id, actorName: s.currentUser?.name ?? 'An admin',
      policy: s.accessPolicy, now: s.now,
    }
  }

  const apply = (result: { ok: true; plan: AccessPlan } | { ok: false; error: string }) => {
    if (!result.ok) return result
    const { plan } = result
    set({ accessPolicy: plan.policy })
    get().audit(plan.audit.action, plan.audit.target, plan.audit.detail, plan.audit.severity)
    const n = plan.notify
    if (n?.userId) get().notify({ userId: n.userId, kind: 'system', title: n.title, body: n.body, href: n.href })
    else if (n?.role) helpers.notifyRole(n.role, { kind: 'system', title: n.title, body: n.body, href: n.href })
    return { ok: true as const }
  }

  return {
    saveRoleAccess: (role, input) => apply(planSaveRoleAccess(role, input, ctx())),
    resetRoleAccess: (role, reason) => apply(planResetRoleAccess(role, reason, ctx())),
    saveUserAccess: (userId, input) =>
      apply(planSaveUserAccess(get().users.find((u) => u.id === userId), input, ctx())),
    clearUserAccess: (userId, reason) =>
      apply(planClearUserAccess(get().users.find((u) => u.id === userId), reason, ctx())),
  }
}
