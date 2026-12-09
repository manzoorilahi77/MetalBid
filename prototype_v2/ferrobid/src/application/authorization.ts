/* ---------------------------------------------------------------------------
   Phase 29 — the shared authorization primitive and registry for every ad hoc
   "if role not in X, refuse" check found across application/*.ts and the
   store slices (excluding the nine lot-status writers, already centralized
   in lotTransitions.ts's LOT_WRITER_RULES — that table now delegates its own
   role check to checkRole below, so there is one comparison happening
   everywhere, not two parallel mechanisms).

   checkRole is the one primitive: given an allowed role list, the caller's
   role, and the exact message this check has always returned, it returns
   that message or null. AUTH_RULES is a registry of every such check found,
   each entry's role list and message copied verbatim from where it lived —
   this is a DRY consolidation of the CHECK LOGIC, not a re-decision of who
   may do what. Two calling conventions coexist because the codebase already
   had two before this phase: most plan functions receive `ctx.role` directly
   and check it inline; a pre-existing minority (23 super-admin-only actions)
   receive a pre-computed `permissionError` from the store's own
   `requireSuperAdmin()` helper. Both now resolve through this same registry
   entry ('changePlatformShape') — see store/internal.ts.

   Deliberately excluded, and left exactly as they were (documented, not
   silently reshaped):
   - Compound eligibility rules where a role check is ANDed/ORed with a
     non-role condition (refunds.ts raiseRefund's disputeId carve-out,
     emdForfeiture.ts's ceoQueueAuthorized bypass, deliveryHandover.ts's
     buyer-or-staff checks, lotSubmission.ts's KYC-tied gate) — forcing these
     through a single role-list check would either lose the compound
     condition or bloat this primitive into a rule DSL for one caller each.
   - accountDetails.ts/accountLifecycle.ts's super-admin-escalation guard
     (only another Super Admin may edit/change a Super Admin account) — this
     checks the *target* account's role against the actor's, not a plain
     role-membership gate, so it does not fit this primitive's shape either.
   - The permanently-excluded live-sale floor controls (pauseCatalogue,
     resumeCatalogue, extendCatalogue, cancelCatalogue, voidBid) — per
     CLAUDE.md's standing exclusions, not touched by any phase in this
     methodology regardless of how ad hoc their role checks look.
--------------------------------------------------------------------------- */
import type { Catalogue, Lot, Role } from '../types'

export function checkRole(roles: Role[], role: Role, error: string): string | null {
  return roles.includes(role) ? null : error
}

export type AuthCheckKey =
  | 'sendAnnouncement' | 'submitContentDraft' | 'changePlatformShape' | 'setFinanceConfig'
  | 'closeDispute' | 'replyToDispute' | 'forfeitEmd'
  | 'issueDemandDraft' | 'verifyBankAccount' | 'rejectBankAccount' | 'approveDepositClaim' | 'rejectDepositClaim'
  | 'approveEmdExemption' | 'rejectEmdExemption' | 'setCompanyBankAccounts'
  | 'confirmBuyerPayment' | 'confirmCommissionSettlement' | 'queryCommissionSettlement' | 'flagOverduePayment'
  | 'issueInvoice' | 'reissueInvoice' | 'cancelInvoice'
  | 'decideSellerKyc' | 'confirmHandover'
  | 'matchBankLine' | 'unmatchBankLine' | 'flagBankBreak' | 'escalateBankBreak'
  | 'decideRefund' | 'processRefund'
  | 'setSellerLotDecision' | 'recordCommissionSettlement'
  | 'reviewAction' | 'setUserStanding'
  | 'approveWithdrawal' | 'processWithdrawal' | 'failWithdrawal' | 'setWithdrawalWindow'
  | 'administerAccounts' | 'resetUserPassword'
  | 'ceoOnly' | 'submitTestimonial' | 'moderateTestimonial'
  | 'rescheduleCatalogue' | 'returnCatalogueToOps' | 'requestCancellation' | 'decideCancellationRequest'
  | 'flagBid' | 'requestBidVoid' | 'dismissBidFlag' | 'decideBidVoidRequest'
  | 'confirmAuctionResults' | 'referStaLot'
  | 'claimWorkItem'

export interface AuthRule {
  roles: Role[]
  error: string
}

const NOT_PERMITTED = 'Not permitted for this role'
const FINANCE_ROLES: Role[] = ['finance_admin', 'super_admin']
const SUB_ADMIN_ROLES: Role[] = ['sub_admin', 'super_admin']
const SUPPORT_ROLES: Role[] = ['sub_admin', 'exec_manager', 'super_admin']
const LOT_GATE_ROLES: Role[] = ['exec_manager', 'sub_admin', 'super_admin']
const PUBLISH_ROLES: Role[] = ['auction_manager', 'exec_manager', 'sub_admin', 'super_admin']
const AUCTION_FLOOR_ROLES: Role[] = ['auction_manager', 'sub_admin', 'super_admin']
const SURVEILLANCE_ROLES: Role[] = ['auction_manager', 'sub_admin', 'super_admin']
const RESULT_ROLES: Role[] = ['auction_manager', 'sub_admin', 'super_admin']
const ANNOUNCE_ROLES: Role[] = ['auction_manager', 'exec_manager', 'sub_admin', 'super_admin']

export const AUTH_RULES: Record<AuthCheckKey, AuthRule> = {
  sendAnnouncement: { roles: ANNOUNCE_ROLES, error: NOT_PERMITTED },
  submitContentDraft: { roles: SUB_ADMIN_ROLES, error: 'Only a Sub Admin drafts platform copy' },
  changePlatformShape: { roles: ['super_admin'], error: 'Only a Super Admin can change the shape of the platform' },
  setFinanceConfig: { roles: ['super_admin'], error: 'Only a Super Admin sets the financial configuration' },
  closeDispute: { roles: SUPPORT_ROLES, error: 'Only the support desk closes a ticket' },
  replyToDispute: { roles: SUPPORT_ROLES, error: 'Only the support desk replies on a ticket' },
  forfeitEmd: { roles: FINANCE_ROLES, error: 'Only Finance can forfeit an EMD' },
  issueDemandDraft: { roles: ['finance_admin', 'super_admin', 'sub_admin', 'exec_manager'], error: 'Only Finance, Operations or a Sub Admin issues a Demand Draft' },
  verifyBankAccount: { roles: FINANCE_ROLES, error: 'Only Finance verifies a bank account' },
  rejectBankAccount: { roles: FINANCE_ROLES, error: 'Only Finance rejects a bank account' },
  approveDepositClaim: { roles: FINANCE_ROLES, error: 'Only Finance approves a deposit claim' },
  rejectDepositClaim: { roles: FINANCE_ROLES, error: 'Only Finance rejects a deposit claim' },
  approveEmdExemption: { roles: PUBLISH_ROLES, error: 'Not permitted for this role' },
  rejectEmdExemption: { roles: PUBLISH_ROLES, error: 'Not permitted for this role' },
  setCompanyBankAccounts: { roles: ['super_admin'], error: 'Only a Super Admin sets the company bank accounts' },
  confirmBuyerPayment: { roles: FINANCE_ROLES, error: 'Only Finance can confirm a receipt' },
  confirmCommissionSettlement: { roles: FINANCE_ROLES, error: 'Only Finance can confirm a settlement' },
  queryCommissionSettlement: { roles: FINANCE_ROLES, error: 'Only Finance queries a commission settlement' },
  flagOverduePayment: { roles: FINANCE_ROLES, error: 'Only Finance flags an overdue payment' },
  issueInvoice: { roles: FINANCE_ROLES, error: 'Only Finance issues an invoice' },
  reissueInvoice: { roles: FINANCE_ROLES, error: 'Only Finance reissues an invoice' },
  cancelInvoice: { roles: FINANCE_ROLES, error: 'Only Finance cancels an invoice' },
  decideSellerKyc: { roles: LOT_GATE_ROLES, error: 'Only Operations or a Sub Admin verifies a seller' },
  confirmHandover: { roles: LOT_GATE_ROLES, error: 'Only Operations or a Sub Admin closes a handover' },
  matchBankLine: { roles: FINANCE_ROLES, error: 'Only Finance matches a bank line' },
  unmatchBankLine: { roles: FINANCE_ROLES, error: 'Only Finance unmatches a bank line' },
  flagBankBreak: { roles: FINANCE_ROLES, error: 'Only Finance flags a bank break' },
  escalateBankBreak: { roles: FINANCE_ROLES, error: 'Only Finance escalates a bank break' },
  decideRefund: { roles: FINANCE_ROLES, error: 'Only Finance decides a refund' },
  processRefund: { roles: FINANCE_ROLES, error: 'Only Finance can process a refund' },
  setSellerLotDecision: { roles: ['seller'], error: 'Only a seller decides on their own cleared price' },
  recordCommissionSettlement: { roles: ['seller'], error: 'Only a seller records their own commission settlement' },
  reviewAction: { roles: SUB_ADMIN_ROLES, error: 'Only a Sub Admin reviews another role\'s work' },
  setUserStanding: { roles: SUB_ADMIN_ROLES, error: 'Only a Sub Admin or Super Admin changes account standing' },
  approveWithdrawal: { roles: FINANCE_ROLES, error: 'Only Finance approves a withdrawal' },
  processWithdrawal: { roles: FINANCE_ROLES, error: 'Only Finance processes a withdrawal' },
  failWithdrawal: { roles: FINANCE_ROLES, error: 'Only Finance fails a withdrawal' },
  setWithdrawalWindow: { roles: ['super_admin'], error: 'Only a Super Admin sets the withdrawal window' },
  administerAccounts: { roles: SUB_ADMIN_ROLES, error: 'Accounts are administered by a Sub Admin or a Super Admin' },
  resetUserPassword: { roles: SUB_ADMIN_ROLES, error: 'Passwords are reset by a Sub Admin or a Super Admin' },
  ceoOnly: { roles: ['ceo'], error: 'Only the CEO can hand this queue to someone else.' },
  submitTestimonial: { roles: ['buyer', 'seller'], error: 'Only a buyer or seller account can submit a testimonial' },
  moderateTestimonial: { roles: SUB_ADMIN_ROLES, error: 'Only a Sub Admin moderates testimonials' },
  rescheduleCatalogue: { roles: PUBLISH_ROLES, error: NOT_PERMITTED },
  returnCatalogueToOps: { roles: PUBLISH_ROLES, error: NOT_PERMITTED },
  requestCancellation: { roles: AUCTION_FLOOR_ROLES, error: NOT_PERMITTED },
  decideCancellationRequest: { roles: ['super_admin'], error: NOT_PERMITTED },
  flagBid: { roles: SURVEILLANCE_ROLES, error: NOT_PERMITTED },
  requestBidVoid: { roles: SURVEILLANCE_ROLES, error: NOT_PERMITTED },
  dismissBidFlag: { roles: SURVEILLANCE_ROLES, error: NOT_PERMITTED },
  decideBidVoidRequest: { roles: ['super_admin'], error: NOT_PERMITTED },
  confirmAuctionResults: { roles: RESULT_ROLES, error: NOT_PERMITTED },
  referStaLot: { roles: RESULT_ROLES, error: NOT_PERMITTED },
  claimWorkItem: { roles: SUB_ADMIN_ROLES, error: 'Only a Sub Admin claims from this board' },
}

/** Returns the registered error for this check, or null if the role is
 *  allowed. Void-return and null-return call sites simply discard the
 *  message on failure, same as they always did — this only centralizes the
 *  role-membership comparison and its exact wording. */
export function checkAuth(key: AuthCheckKey, role: Role): string | null {
  const rule = AUTH_RULES[key]
  return checkAccess(rule.roles, role, rule.error, permissionFor(AUTH_PERMISSIONS[key], role))
}

/* ---------------------------------------------------------------------------
   Access enforcement (A1, phase 2) — role rules, then the access policy.

   Every check above still starts from its role list, word for word. The access
   policy (lib/access.ts, set on User accounts) then narrows or widens it for
   the signed-in person:

   · the role may do it, but this person's access does not include it
     (taken away from them, or from their role) → refused;
   · the role may not, but an admin has lent this person (or their role) the
     permission, on a desk that can be lent → allowed;
   · outside 9:00–20:00 without "Act outside business hours" → refused.

   With no saved policy every role holds exactly what its rules allow (the
   defaults are derived from these tables — see lib/access.ts), so nothing
   changes until an admin changes something.

   The policy reaches this module through a resolver the store registers, not
   an import, so this file stays a pure registry with no store dependency.
--------------------------------------------------------------------------- */

/** A key is `<section>:<action>` from the access catalogue, or `cap:<name>`
 *  for a capability. A per-role map covers the one check (Demand Drafts) that
 *  two desks perform from two different screens. */
export type PermissionRef = string | Partial<Record<Role, string>>

export const AUTH_PERMISSIONS: Partial<Record<AuthCheckKey, PermissionRef>> = {
  sendAnnouncement: 'auction.announcements:create',
  submitContentDraft: 'sub.content:create',
  closeDispute: 'sub.disputes:approve',
  replyToDispute: 'sub.disputes:edit',
  forfeitEmd: 'finance.emd:void',
  issueDemandDraft: { finance_admin: 'finance.payments:create', exec_manager: 'ops.settlement:edit', sub_admin: 'ops.settlement:edit' },
  verifyBankAccount: 'finance.bank:approve',
  rejectBankAccount: 'finance.bank:approve',
  approveDepositClaim: 'finance.deposits:approve',
  rejectDepositClaim: 'finance.deposits:approve',
  approveEmdExemption: 'auction.emd:approve',
  rejectEmdExemption: 'auction.emd:approve',
  confirmBuyerPayment: 'finance.payments:approve',
  confirmCommissionSettlement: 'finance.commission:approve',
  queryCommissionSettlement: 'finance.commission:edit',
  flagOverduePayment: 'finance.payments:edit',
  issueInvoice: 'finance.invoices:create',
  reissueInvoice: 'finance.invoices:edit',
  cancelInvoice: 'finance.invoices:void',
  decideSellerKyc: 'sub.sellers:approve',
  confirmHandover: 'ops.handover:approve',
  matchBankLine: 'finance.reconciliation:edit',
  unmatchBankLine: 'finance.reconciliation:edit',
  flagBankBreak: 'finance.reconciliation:create',
  escalateBankBreak: 'finance.reconciliation:approve',
  decideRefund: 'finance.refunds:approve',
  processRefund: 'finance.refunds:edit',
  setSellerLotDecision: 'seller.settlement:approve',
  recordCommissionSettlement: 'seller.settlement:approve',
  reviewAction: 'sub.approvals:approve',
  setUserStanding: 'admin.users:edit',
  approveWithdrawal: 'finance.withdrawals:approve',
  processWithdrawal: 'finance.withdrawals:approve',
  failWithdrawal: 'finance.withdrawals:void',
  administerAccounts: 'admin.users:edit',
  resetUserPassword: 'cap:resetpw',
  ceoOnly: 'ceo.delegate:edit',
  moderateTestimonial: 'sub.cms:approve',
  rescheduleCatalogue: 'auction.schedule:edit',
  returnCatalogueToOps: 'auction.schedule:edit',
  requestCancellation: 'auction.schedule:void',
  flagBid: 'auction.bidmonitor:create',
  requestBidVoid: 'auction.bidmonitor:void',
  dismissBidFlag: 'auction.bidmonitor:edit',
  confirmAuctionResults: 'auction.results:approve',
  referStaLot: 'auction.results:edit',
  claimWorkItem: 'sub.queue:edit',
}

export function permissionFor(ref: PermissionRef | undefined, role: Role): string | undefined {
  if (!ref) return undefined
  return typeof ref === 'string' ? ref : ref[role]
}

/** What the store tells this module about the signed-in person. */
export interface AccessContext {
  role: Role
  /** Their effective permissions — role defaults or saved record, plus their own exceptions. */
  perms: Set<string>
  /** Their role's own permissions with nobody's changes — what "lent" is measured against. */
  isDefault: (key: string) => boolean
  /** Non-empty when this key is not configurable for them (lib/access.ts lockReason). */
  locked: (key: string) => string
  /** True for keys on a desk that may be lent (Auctions, Operations, Finance). */
  lendable: (key: string) => boolean
  caps: Partial<Record<string, boolean>>
  /** Approval ceilings in rupees, per kind. */
  limit: (kind: 'refund' | 'payment' | 'withdrawal') => number
  describe: (key: string) => string
  staff: boolean
  now: number
  /** False when a catalogue or lot is outside their data scope (region, yard
   *  or assigned work). Absent means no scope is applied. */
  inScope?: (target: { catalogue?: Catalogue; lot?: Lot }) => boolean
}

let resolveAccess: (() => AccessContext | null) | null = null

/** Called once by the store. Passing null switches enforcement off. */
export function registerAccessResolver(fn: (() => AccessContext | null) | null): void {
  resolveAccess = fn
}

function currentAccess(role: Role): AccessContext | null {
  if (!resolveAccess || role === 'super_admin') return null
  try {
    const ctx = resolveAccess()
    /* A check made for someone other than the signed-in person (a planner
       handed another role) keeps its role rule alone. */
    return ctx && ctx.role === role ? ctx : null
  } catch {
    return null
  }
}

/** Business hours, in India time: 9:00 to 20:00. */
export function withinBusinessHours(now: number): boolean {
  const ist = new Date(now + 330 * 60_000)
  const h = ist.getUTCHours()
  return h >= 9 && h < 20
}

/** The role rule, then the person's access. See the block comment above. */
export function checkAccess(roles: Role[], role: Role, error: string, key?: string): string | null {
  const base = checkRole(roles, role, error)
  if (!key) return base
  const ctx = currentAccess(role)
  if (!ctx) return base

  let allowed: boolean
  let refusal = base
  if (key.startsWith('cap:')) {
    if (base) return base
    allowed = !!ctx.caps[key.slice(4)]
    refusal = `Your access does not include this — ${ctx.describe(key)}`
  } else {
    if (ctx.locked(key)) return base
    if (base === null) {
      allowed = ctx.perms.has(key)
      refusal = `Your access does not include ${ctx.describe(key)}`
    } else {
      allowed = ctx.perms.has(key) && !ctx.isDefault(key) && ctx.lendable(key)
    }
  }
  if (!allowed) return refusal
  if (ctx.staff && !ctx.caps.afterhours && !withinBusinessHours(ctx.now)) {
    return 'Changes are only allowed between 9:00 and 20:00 for this account — ask for after-hours access'
  }
  return null
}

/** A record outside the signed-in person's data scope. Runs after the role
 *  check in the lot and catalogue writers; null when in scope or unscoped. */
export function checkScope(role: Role, target: { catalogue?: Catalogue; lot?: Lot }): string | null {
  const ctx = currentAccess(role)
  if (!ctx?.inScope) return null
  return ctx.inScope(target) ? null : 'This is outside your data scope — ask an admin to widen it'
}

/** A capability the signed-in person holds — or, with no policy wired in, the
 *  role rule alone decides and this returns null. */
export function checkCapability(cap: string, role: Role): string | null {
  const ctx = currentAccess(role)
  if (!ctx) return null
  return ctx.caps[cap] ? null : `Your access does not include this — ${ctx.describe(`cap:${cap}`)}`
}

/** An approval above the person's limit for this kind of money. */
export function checkApprovalLimit(kind: 'refund' | 'payment' | 'withdrawal', amount: number, role: Role): string | null {
  const ctx = currentAccess(role)
  if (!ctx) return null
  const limit = ctx.limit(kind)
  if (amount <= limit) return null
  const words = { refund: 'refund', payment: 'payment', withdrawal: 'withdrawal' }[kind]
  return limit <= 0
    ? `Your access does not include approving a ${words}`
    : `This ${words} is above your approval limit of ₹${limit.toLocaleString('en-IN')} — someone with a higher limit has to approve it`
}
