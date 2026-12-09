/* ---------------------------------------------------------------------------
   React side of the access resolver: the signed-in person's permissions, and
   the menu adjusted for them. Memoised on the policy, the person and the day —
   not on the store clock, which ticks every second and would rebuild the menu
   with it.
--------------------------------------------------------------------------- */
import { useMemo } from 'react'
import { useStore } from '../store/store'
import { effectivePermissions, effectiveSettings, isoDay, limitAmount, maskTail, pagesForAccess, scopeFor, type ScopePredicate } from './access'
import type { AccessLimitKind, Catalogue, Lot } from '../types'
import { checkAuth, type AuthCheckKey } from '../application/authorization'
import { LOT_WRITER_RULES, checkLotWriterRole, type LotWriterKey } from '../application/lotTransitions'

export function useMyPermissions(): Set<string> {
  const policy = useStore((s) => s.accessPolicy)
  const role = useStore((s) => s.role)
  const userId = useStore((s) => s.currentUser?.id)
  const day = useStore((s) => isoDay(s.now))
  return useMemo(
    () => effectivePermissions(policy, role, userId, Date.parse(`${day}T12:00:00Z`)),
    [policy, role, userId, day],
  )
}

/** The page registry with this person's access applied — what every menu
 *  should render from. Identical to the registry when nothing is customised. */
export function useNavPages() {
  const pages = useStore((s) => s.pageRegistry)
  const role = useStore((s) => s.role)
  const perms = useMyPermissions()
  return useMemo(() => pagesForAccess(pages, role, perms), [pages, role, perms])
}

/** The signed-in person's scope, limits and capabilities. */
export function useMySettings() {
  const policy = useStore((s) => s.accessPolicy)
  const role = useStore((s) => s.role)
  const userId = useStore((s) => s.currentUser?.id)
  const day = useStore((s) => isoDay(s.now))
  return useMemo(
    () => effectiveSettings(policy, role, userId, Date.parse(`${day}T12:00:00Z`)),
    [policy, role, userId, day],
  )
}

/** May the signed-in person take this action (`section.id:action`)? Mirrors
 *  the store's own check closely enough to hide or disable a button; the
 *  store still decides. */
export function useCan(key: string): boolean {
  const role = useStore((s) => s.role)
  const perms = useMyPermissions()
  return role === 'super_admin' || perms.has(key)
}

/** An Export button: the section's Export, and — for staff — the bulk export
 *  capability as well. */
export function useCanExport(sectionId: string): boolean {
  const role = useStore((s) => s.role)
  const perms = useMyPermissions()
  const settings = useMySettings()
  if (role === 'super_admin') return true
  if (!perms.has(`${sectionId}:export`)) return false
  return role === 'buyer' || role === 'seller' || !!settings.caps.export
}

/** The most this person may approve of one kind of money, in rupees. */
export function useApprovalLimit(kind: AccessLimitKind): number {
  const role = useStore((s) => s.role)
  const settings = useMySettings()
  return role === 'super_admin' ? Number.POSITIVE_INFINITY : limitAmount(settings.limits[kind] ?? 'none')
}

/** Other people's phone numbers and GSTINs, masked to the last four for staff
 *  without "See unmasked personal data". Your own details are never masked. */
export function useMasked() {
  const role = useStore((s) => s.role)
  const meId = useStore((s) => s.currentUser?.id)
  const settings = useMySettings()
  const full = role === 'super_admin' || role === 'buyer' || role === 'seller' || !!settings.caps.unmask
  return useMemo(() => {
    const show = (value: string | null | undefined, ownerId?: string) =>
      full || (ownerId && ownerId === meId) ? (value ?? '') : maskTail(value)
    return { full, phone: show, gstin: show }
  }, [full, meId])
}

/** Why the signed-in person may not take this store action right now — the
 *  store's own check (role rule, their access, after-hours), run at render so
 *  a button can be disabled with the reason as its tooltip. Null when allowed.
 *  Re-evaluated when the policy, the person or the minute changes. */
export function useActionRefusal(key: AuthCheckKey | LotWriterKey): string | null {
  const role = useStore((s) => s.role)
  const policy = useStore((s) => s.accessPolicy)
  const userId = useStore((s) => s.currentUser?.id)
  const minute = useStore((s) => Math.floor(s.now / 60_000))
  return useMemo(
    () => (key in LOT_WRITER_RULES ? checkLotWriterRole(key as LotWriterKey, role) : checkAuth(key as AuthCheckKey, role)),
    /* policy, userId and minute are read by the store's resolver inside the check */
    [key, role, policy, userId, minute],
  )
}

/** The signed-in person's data scope as two predicates — see scopeFor. */
export function useScope(): ScopePredicate {
  const role = useStore((s) => s.role)
  const userId = useStore((s) => s.currentUser?.id)
  const yards = useStore((s) => s.masterYards)
  const catalogues = useStore((s) => s.catalogues)
  const settings = useMySettings()
  return useMemo(() => scopeFor(settings, role, userId, { yards, catalogues }), [settings, role, userId, yards, catalogues])
}

/** Lots inside the person's data scope — every lot when nothing is scoped. */
export function useScopedLots(): Lot[] {
  const lots = useStore((s) => s.lots)
  const scope = useScope()
  return useMemo(() => (scope.active ? lots.filter(scope.lot) : lots), [lots, scope])
}

/** Catalogues inside the person's data scope. */
export function useScopedCatalogues(): Catalogue[] {
  const catalogues = useStore((s) => s.catalogues)
  const scope = useScope()
  return useMemo(() => (scope.active ? catalogues.filter(scope.catalogue) : catalogues), [catalogues, scope])
}
