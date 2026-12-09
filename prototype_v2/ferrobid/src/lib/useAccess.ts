/* ---------------------------------------------------------------------------
   React side of the access resolver: the signed-in person's permissions, and
   the menu adjusted for them. Memoised on the policy, the person and the day —
   not on the store clock, which ticks every second and would rebuild the menu
   with it.
--------------------------------------------------------------------------- */
import { useMemo } from 'react'
import { useStore } from '../store/store'
import { effectivePermissions, effectiveSettings, isoDay, limitAmount, maskTail, pagesForAccess } from './access'
import type { AccessLimitKind } from '../types'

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
