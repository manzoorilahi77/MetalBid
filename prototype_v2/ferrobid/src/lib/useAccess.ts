/* ---------------------------------------------------------------------------
   React side of the access resolver: the signed-in person's permissions, and
   the menu adjusted for them. Memoised on the policy, the person and the day —
   not on the store clock, which ticks every second and would rebuild the menu
   with it.
--------------------------------------------------------------------------- */
import { useMemo } from 'react'
import { useStore } from '../store/store'
import { effectivePermissions, isoDay, pagesForAccess } from './access'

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
