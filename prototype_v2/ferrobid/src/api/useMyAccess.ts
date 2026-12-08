/* ---------------------------------------------------------------------------
   The signed-in person's own access — their role's saved defaults and their
   own exceptions — for every account that does not already receive the whole
   policy (only /api/sub and /api/admin return that).

   Without this a Finance user lent the auction results would never see the
   tab, because the policy that lends it lives in a setting they cannot read
   in full. The server answers with only their slice of it.
--------------------------------------------------------------------------- */
import { useEffect } from 'react'
import { apiGet } from './client'
import { hydrateStore } from './persist'
import { useStore } from '../store/store'
import type { RoleAccessRecord, UserAccessRecord } from '../types'

const ADMIN = ['sub_admin', 'super_admin']

export function useMyAccess(): void {
  const userId = useStore((s) => s.currentUser?.id)
  const role = useStore((s) => s.role)

  useEffect(() => {
    if (!userId || ADMIN.includes(role)) return
    const ac = new AbortController()
    apiGet<{ role: RoleAccessRecord | null; user: UserAccessRecord | null }>('/api/access/me', ac.signal)
      .then((d) => {
        /* Merged, not replaced: an admin who signs in as someone else still
           holds the whole document from their own workspace, and replacing it
           with one person's slice would let their next save drop the rest. */
        hydrateStore((st) => {
          const roles = { ...st.accessPolicy.roles }
          const users = { ...st.accessPolicy.users }
          if (d.role) roles[role] = d.role; else delete roles[role]
          if (d.user) users[userId] = d.user; else delete users[userId]
          return { accessPolicy: { ...st.accessPolicy, roles, users } }
        })
      })
      /* Not fatal: with nothing loaded the person is on their role's defaults,
         which is exactly what the routes gave them before this existed. */
      .catch(() => {})
    return () => ac.abort()
  }, [userId, role])
}
