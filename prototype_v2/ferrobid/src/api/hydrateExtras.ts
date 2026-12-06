/* ---------------------------------------------------------------------------
   Slices every role's data endpoint may carry in addition to its own workspace:
   the signed-in user's notifications (FB-045) and the CEO approvals that the
   publish gate, refunds and forfeitures act on (FB-051). Kept in one place so
   each use<Role>Data hook adds the same two lines instead of its own copy.
--------------------------------------------------------------------------- */
import type { AppNotification, CeoApprovalRequest } from '../types'

interface WithExtras {
  notifications?: AppNotification[]
  ceoApprovals?: CeoApprovalRequest[]
}

/** The part of a hydration update that is the same for every role. */
export function extrasUpdate(
  d: WithExtras,
  s: { notifications: AppNotification[] },
): { notifications?: AppNotification[]; ceoApprovals?: CeoApprovalRequest[] } {
  const out: { notifications?: AppNotification[]; ceoApprovals?: CeoApprovalRequest[] } = {}
  if (d.notifications) {
    const byId = new Map(s.notifications.map((n) => [n.id, n]))
    for (const n of d.notifications) byId.set(n.id, { ...byId.get(n.id), ...n })
    out.notifications = [...byId.values()]
  }
  if (d.ceoApprovals) out.ceoApprovals = d.ceoApprovals
  return out
}
