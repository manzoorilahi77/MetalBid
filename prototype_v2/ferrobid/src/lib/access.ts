/* ---------------------------------------------------------------------------
   Access catalogue and resolver — every module, its sections, the actions each
   section has, and what each role holds by default.

   Pure: no store, no React. The store holds the saved policy (types.ts →
   AccessPolicy); everything here answers questions about it.

   Defaults mirror today's routes, not a wish list. A role starts with View on
   exactly the sections whose routes it can already open, so a platform with no
   saved policy behaves the way it always has. Reaching further — Finance
   reading auction results, say — is something an admin switches on, for a role
   or for one person, and it is then recorded with a reason.

   Keys are `<section id>:<action>`, e.g. `finance.refunds:approve`. The section
   id's first segment is the module, which is what the server checks when it
   decides whether a person may read another module's data.
--------------------------------------------------------------------------- */
import type {
  AccessCapability, AccessLimit, AccessLimitKind, AccessPolicy, AccessScope, AccessSettings,
  Catalogue, Lot, MasterYard, PageDef, Role, UserAccessRecord,
} from '../types'
import { ROLE_LABEL } from '../store/constants'
import { AUTH_PERMISSIONS, AUTH_RULES, permissionFor, type AccessContext, type AuthCheckKey } from '../application/authorization'
import { LOT_WRITER_PERMISSIONS, LOT_WRITER_RULES, type LotWriterKey } from '../application/lotTransitions'

const roleName = (r: Role) => ROLE_LABEL[r]

/* ------------------------------- vocabulary ------------------------------- */

export const ACCESS_ACTIONS = ['view', 'create', 'edit', 'approve', 'void', 'export'] as const
export type AccessAction = (typeof ACCESS_ACTIONS)[number]

export const ACTION_LABEL: Record<AccessAction, string> = {
  view: 'View', create: 'Create', edit: 'Edit', approve: 'Approve', void: 'Void', export: 'Export',
}

export const ACTION_HINT: Record<AccessAction, string> = {
  view: 'Open the screen and read it',
  create: 'Add new records',
  edit: 'Change existing records',
  approve: 'Sign off on someone else’s work',
  void: 'Cancel, reverse or forfeit',
  export: 'Download to CSV or PDF',
}

/** The roles whose permissions an admin can shape. The Super Admin always holds
 *  everything; guests have no account to hold anything with. */
export const MANAGED_ROLES = [
  'field_exec', 'exec_manager', 'auction_manager', 'finance_admin', 'sub_admin', 'ceo', 'buyer', 'seller',
] as const satisfies readonly Role[]
export type ManagedRole = (typeof MANAGED_ROLES)[number]

export const isManagedRole = (role: string): role is ManagedRole =>
  (MANAGED_ROLES as readonly string[]).includes(role)

export const CUSTOMER_ROLES: Role[] = ['buyer', 'seller']

/** Roles a Sub Admin may not change, nor change the people holding them. */
export const SUB_ADMIN_PROTECTED_ROLES: Role[] = ['sub_admin', 'ceo', 'super_admin']

const CONTROL_ROLES: Role[] = ['auction_manager', 'exec_manager', 'sub_admin']

/* ------------------------------- catalogue -------------------------------- */

export interface AccessSection {
  id: string
  label: string
  /** Paths that belong to this section: an exact path, or a prefix ending in
   *  `/*` that also covers everything below it. */
  paths: string[]
  actions: AccessAction[]
  /** Roles that can open this section's route today. */
  reach: ManagedRole[]
}

export interface AccessModule {
  key: string
  label: string
  category: string
  /** Can this module's sections be lent to someone outside its own roles? The
   *  personal desks (an admin console, the CEO's office, a customer's own
   *  account) cannot: their data is the person, not the work. */
  extendable: boolean
  /** Every signed-in account keeps View here; only the actions are shaped. */
  fixedView?: boolean
  /** What this module deliberately does not let an admin set, and why. */
  note?: string
  sections: AccessSection[]
}

const A = (...a: AccessAction[]) => a

const EXEC: ManagedRole[] = ['exec_manager', 'sub_admin']
const AUCTION: ManagedRole[] = ['auction_manager', 'exec_manager', 'sub_admin']
const FINANCE: ManagedRole[] = ['finance_admin', 'ceo', 'sub_admin']
const FIELD: ManagedRole[] = ['field_exec', 'exec_manager', 'sub_admin']
const SUB: ManagedRole[] = ['sub_admin']
const NONE: ManagedRole[] = []
const EVERYONE: ManagedRole[] = [...MANAGED_ROLES]

const sec = (id: string, label: string, paths: string[], actions: AccessAction[], reach: ManagedRole[]): AccessSection =>
  ({ id, label, paths, actions, reach })

export const ACCESS_CATEGORIES = [
  'Platform administration', 'Auctions', 'Operations & field', 'Finance', 'Leadership', 'Marketplace', 'Shared',
] as const

export const ACCESS_MODULES: AccessModule[] = [
  {
    key: 'admin', label: 'Admin console', category: 'Platform administration', extendable: false,
    sections: [
      sec('admin.dashboard', 'Dashboard', ['/admin'], A('view'), NONE),
      sec('admin.users', 'User accounts', ['/admin/users'], A('view', 'edit'), SUB),
      sec('admin.subadmins', 'Sub Admins', ['/admin/sub-admins'], A('view', 'create', 'edit'), NONE),
      sec('admin.roles', 'Roles', ['/admin/roles', '/admin/team'], A('view', 'create', 'edit', 'void'), NONE),
      sec('admin.pages', 'Page manager', ['/admin/pages'], A('view', 'edit'), SUB),
      sec('admin.masterdata', 'Master data', ['/admin/master-data'], A('view', 'edit'), SUB),
      sec('admin.finconfig', 'Financial config', ['/admin/finance'], A('view', 'edit'), FINANCE),
      sec('admin.blacklist', 'Blacklist', ['/admin/blacklist'], A('view', 'approve'), SUB),
      sec('admin.content', 'Content publishing', ['/admin/content'], A('view', 'approve'), NONE),
      sec('admin.changehistory', 'Change history', ['/admin/change-history'], A('view', 'void'), SUB),
      sec('admin.controltower', 'Emergency override', ['/admin/control-tower'], A('view', 'edit'), NONE),
      sec('admin.audit', 'Audit trail', ['/admin/audit'], A('view', 'export'), NONE),
    ],
  },
  {
    key: 'sub', label: 'Sub Admin desk', category: 'Platform administration', extendable: false,
    sections: [
      sec('sub.console', 'Ops console', ['/sub'], A('view'), SUB),
      sec('sub.queue', 'Work queue', ['/sub/queue'], A('view', 'edit'), SUB),
      sec('sub.approvals', 'Approvals', ['/sub/approvals'], A('view', 'approve'), SUB),
      sec('sub.sellers', 'Seller verification', ['/sub/seller-verification'], A('view', 'approve'), SUB),
      sec('sub.fieldexecs', 'Field executives', ['/sub/field-executives'], A('view'), SUB),
      sec('sub.bidmonitor', 'Bid monitor', ['/sub/bid-monitor'], A('view'), SUB),
      sec('sub.payments', 'EMD & payment activity', ['/sub/payments'], A('view'), SUB),
      sec('sub.disputes', 'Disputes', ['/sub/disputes'], A('view', 'edit', 'approve'), SUB),
      sec('sub.content', 'Content drafts', ['/sub/content'], A('view', 'create'), SUB),
      sec('sub.cms', 'CMS & testimonials', ['/cms/*'], A('view', 'approve'), SUB),
      sec('sub.reports', 'Reports', ['/sub/reports'], A('view', 'export'), SUB),
      sec('sub.activity', 'My activity', ['/sub/activity'], A('view', 'export'), SUB),
    ],
  },
  {
    key: 'auction', label: 'Auction desk', category: 'Auctions', extendable: true,
    note: 'Pausing, resuming, extending or cancelling a live sale and voiding a bid stay with the auction control roles and the Super Admin — they are not set here.',
    sections: [
      sec('auction.dashboard', 'Dashboard', ['/auction'], A('view'), AUCTION),
      sec('auction.schedule', 'Schedule & publish', ['/auction/schedule'], A('view', 'edit', 'approve', 'void'), AUCTION),
      sec('auction.emd', 'EMD eligibility', ['/auction/emd-eligibility'], A('view', 'approve'), AUCTION),
      sec('auction.live', 'Live auctions', ['/auction/live'], A('view'), AUCTION),
      sec('auction.rooms', 'Bidding rooms', ['/auction/rooms/*'], A('view'), AUCTION),
      sec('auction.bidmonitor', 'Bid monitor', ['/auction/bid-monitor'], A('view', 'create', 'edit', 'void'), AUCTION),
      sec('auction.announcements', 'Announcements', ['/auction/announcements'], A('view', 'create'), AUCTION),
      sec('auction.results', 'Results', ['/auction/results'], A('view', 'edit', 'approve'), AUCTION),
      sec('auction.history', 'Auction history', ['/auction/history'], A('view', 'export'), AUCTION),
      sec('auction.reports', 'Auction reports', ['/auction/reports'], A('view', 'export'), AUCTION),
    ],
  },
  {
    key: 'ops', label: 'Operations', category: 'Operations & field', extendable: true,
    sections: [
      sec('ops.pipeline', 'Lot pipeline', ['/exec'], A('view'), EXEC),
      sec('ops.approvals', 'Lot approval', ['/exec/approvals'], A('view', 'edit', 'approve'), EXEC),
      sec('ops.catalogue', 'Catalogue builder', ['/exec/catalogue-builder'], A('view', 'create'), EXEC),
      sec('ops.logistics', 'Logistics', ['/exec/logistics'], A('view'), EXEC),
      sec('ops.handover', 'Handover & closure', ['/exec/handover'], A('view', 'approve'), EXEC),
      sec('ops.settlement', 'Post-auction exceptions', ['/exec/settlement'], A('view', 'edit', 'approve'), EXEC),
    ],
  },
  {
    key: 'field', label: 'Field inspection', category: 'Operations & field', extendable: false,
    sections: [
      sec('field.queue', 'Inspection queue', ['/field', '/field/catalogue/*', '/field/lot/*'], A('view'), FIELD),
      sec('field.inspect', 'Inspect lot', ['/field/inspect/*'], A('view', 'create'), FIELD),
    ],
  },
  {
    key: 'finance', label: 'Finance desk', category: 'Finance', extendable: true,
    sections: [
      sec('finance.dashboard', 'Dashboard', ['/finance'], A('view'), FINANCE),
      sec('finance.deposits', 'Deposits', ['/finance/deposits'], A('view', 'approve'), FINANCE),
      sec('finance.emd', 'EMD ledger & forfeiture', ['/finance/emd'], A('view', 'void'), FINANCE),
      sec('finance.payments', 'Buyer payments & DOs', ['/finance/payments'], A('view', 'create', 'edit', 'approve'), FINANCE),
      sec('finance.commission', 'Commission', ['/finance/commission'], A('view', 'edit', 'approve'), FINANCE),
      sec('finance.bank', 'Bank accounts', ['/finance/bank-accounts'], A('view', 'approve'), FINANCE),
      sec('finance.refunds', 'Refunds', ['/finance/refunds'], A('view', 'edit', 'approve'), FINANCE),
      sec('finance.withdrawals', 'Withdrawals', ['/finance/withdrawals'], A('view', 'approve', 'void'), FINANCE),
      sec('finance.invoices', 'Invoices & receipts', ['/finance/invoices'], A('view', 'create', 'edit', 'void', 'export'), FINANCE),
      sec('finance.reconciliation', 'Reconciliation', ['/finance/reconciliation'], A('view', 'create', 'edit', 'approve'), FINANCE),
      sec('finance.pnl', 'Profit & loss', ['/finance/pnl'], A('view', 'export'), FINANCE),
      sec('finance.reports', 'Financial reports', ['/finance/reports'], A('view', 'export'), FINANCE),
    ],
  },
  {
    key: 'ceo', label: 'CEO office', category: 'Leadership', extendable: false,
    sections: [
      sec('ceo.dashboard', 'Dashboard', ['/ceo'], A('view'), ['ceo']),
      sec('ceo.pnl', 'Profit & loss', ['/ceo/pnl'], A('view'), ['ceo']),
      sec('ceo.growth', 'Business growth', ['/ceo/growth'], A('view'), ['ceo']),
      sec('ceo.auctions', 'Auction performance', ['/ceo/auctions'], A('view'), ['ceo']),
      sec('ceo.risk', 'Money at risk', ['/ceo/risk'], A('view'), ['ceo']),
      sec('ceo.issues', 'What went wrong', ['/ceo/issues'], A('view'), ['ceo']),
      sec('ceo.approvals', 'Needs my signature', ['/ceo/approvals'], A('view', 'approve'), ['ceo']),
      sec('ceo.delegate', 'Delegate my approvals', ['/ceo/delegate'], A('view', 'edit'), ['ceo']),
      sec('ceo.reports', 'Reports', ['/ceo/reports'], A('view', 'export'), ['ceo']),
    ],
  },
  {
    key: 'buyer', label: 'Buyer account', category: 'Marketplace', extendable: false,
    note: 'Funding EMD and placing a bid are the buyer’s own acts, decided by the server — they are not set here.',
    sections: [
      sec('buyer.dashboard', 'Dashboard', ['/buyer'], A('view'), ['buyer']),
      sec('buyer.marketplace', 'Browse & shortlist', ['/buyermarketplace'], A('view'), ['buyer']),
      sec('buyer.emd', 'EMD & payments', ['/buyer/shortlist/*', '/buyer/emd-shortlisted-catalogue'], A('view'), ['buyer']),
      sec('buyer.bidnow', 'Bid now', ['/buyer/bid-now/*'], A('view'), ['buyer']),
      sec('buyer.bids', 'My bids', ['/buyer/bids'], A('view'), ['buyer']),
      sec('buyer.status', 'Auction status', ['/buyer/auction-status'], A('view'), ['buyer']),
      sec('buyer.wallet', 'Wallet & ledger', ['/buyer/wallet'], A('view'), ['buyer']),
      sec('buyer.kyc', 'Become a seller', ['/buyer/kyc'], A('view'), ['buyer']),
    ],
  },
  {
    key: 'seller', label: 'Seller account', category: 'Marketplace', extendable: false,
    sections: [
      sec('seller.workspace', 'Workspace', ['/seller', '/seller/verification'], A('view'), ['seller']),
      sec('seller.createlot', 'Create lot', ['/seller/create-lot'], A('view'), ['seller']),
      sec('seller.lots', 'My lots', ['/seller/lots'], A('view'), ['seller']),
      sec('seller.monitor', 'Live monitor', ['/seller/monitor'], A('view'), ['seller']),
      sec('seller.settlement', 'Settlement', ['/seller/settlement'], A('view', 'approve'), ['seller']),
      sec('seller.reports', 'Results & reports', ['/seller/reports'], A('view', 'export'), ['seller']),
    ],
  },
  {
    key: 'shared', label: 'Everyone', category: 'Shared', extendable: false, fixedView: true,
    sections: [
      sec('shared.browse', 'Browse auctions', ['/browse', '/catalogue/*'], A('view'), EVERYONE),
      sec('shared.noticeboard', 'Noticeboard', ['/noticeboard'], A('view'), EVERYONE),
      sec('shared.disputes', 'Support & disputes', ['/disputes'], A('view'), EVERYONE),
      sec('shared.profile', 'Profile & notifications', ['/profile', '/settings/notifications'], A('view'), EVERYONE),
    ],
  },
]

export const SECTION_BY_ID = new Map<string, { section: AccessSection; module: AccessModule }>()
for (const m of ACCESS_MODULES) for (const s of m.sections) SECTION_BY_ID.set(s.id, { section: s, module: m })

export const MODULE_BY_KEY = new Map(ACCESS_MODULES.map((m) => [m.key, m]))

export const permKey = (sectionId: string, action: AccessAction) => `${sectionId}:${action}`
export function parseKey(key: string): { sectionId: string; action: AccessAction; moduleKey: string } | null {
  const [sectionId, action] = key.split(':')
  if (!sectionId || !action || !SECTION_BY_ID.has(sectionId)) return null
  if (!(ACCESS_ACTIONS as readonly string[]).includes(action)) return null
  if (!SECTION_BY_ID.get(sectionId)!.section.actions.includes(action as AccessAction)) return null
  return { sectionId, action: action as AccessAction, moduleKey: sectionId.split('.')[0] }
}

/** Every key the catalogue knows, in catalogue order. */
export const ALL_KEYS: string[] = ACCESS_MODULES.flatMap((m) => m.sections.flatMap((s) => s.actions.map((a) => permKey(s.id, a))))

/** Human name for a key: "Finance desk › Refunds › Approve". */
export function describeKey(key: string): string {
  const p = parseKey(key)
  if (!p) return key
  const { section, module } = SECTION_BY_ID.get(p.sectionId)!
  return `${module.label} › ${section.label} › ${ACTION_LABEL[p.action]}`
}

/* --------------------------------- locks ---------------------------------- */

/** Screens a Sub Admin opens but whose changes the store keeps for the Super
 *  Admin (requireSuperAdmin / setFinanceConfig). Shown, never grantable. */
const SUPER_ADMIN_ONLY = ['admin.pages:edit', 'admin.masterdata:edit', 'admin.finconfig:edit', 'admin.changehistory:void']

/** Some permissions are not the admin's to give. Returns why, or '' when the
 *  role may hold this permission. */
export function lockReason(role: Role, key: string): string {
  if (role === 'super_admin') return ''
  const p = parseKey(key)
  if (!p) return 'Unknown permission'
  const { sectionId, action } = p
  if (sectionId === 'ceo.delegate' || (sectionId === 'ceo.approvals' && action === 'approve')) {
    return role === 'ceo' ? '' : 'CEO only — signatures move through CEO › Delegate my approvals'
  }
  if (sectionId === 'auction.bidmonitor' && action === 'void') {
    return CONTROL_ROLES.includes(role) ? '' : 'Asking to void a bid stays with the auction control roles'
  }
  if (sectionId === 'admin.subadmins' || SUPER_ADMIN_ONLY.includes(key)) return 'Super Admin only'
  if (sectionId === 'admin.blacklist' && action === 'approve') return 'A permanent ban needs the CEO’s signature first'
  /* A customer account never borrows a staff screen. */
  if (CUSTOMER_ROLES.includes(role) && !['buyer', 'seller', 'shared'].includes(p.moduleKey)) {
    return 'Customer accounts cannot hold staff screens'
  }
  /* A personal desk is not lent: its screens belong to the roles that own it. */
  const { section, module } = SECTION_BY_ID.get(sectionId)!
  if (!module.extendable && !module.fixedView && isManagedRole(role) && !section.reach.includes(role)) {
    return section.reach.length
      ? `${module.label} › ${section.label} belongs to the ${section.reach.map(roleName).join(' / ')} role and cannot be lent`
      : 'Super Admin only'
  }
  return ''
}

/* -------------------------------- defaults -------------------------------- */

/** Actions no role-rule table covers, held by default all the same. */
const DEFAULT_EXTRA: Partial<Record<ManagedRole, string[]>> = {
  /* The CEO's signature is decided by the signing queue itself (canSign). */
  ceo: ['ceo.approvals:approve'],
}

let ruleKeys: Map<Role, Set<string>> | null = null

/** Every catalogue key each role's own rules allow today — read straight from
 *  the role tables in application/authorization.ts and lotTransitions.ts, so
 *  the defaults cannot drift from what the store actually permits. */
function keysFromRoleRules(): Map<Role, Set<string>> {
  if (ruleKeys) return ruleKeys
  const out = new Map<Role, Set<string>>()
  const add = (roles: Role[], key: (r: Role) => string | undefined) => {
    for (const r of roles) {
      const k = key(r)
      if (!k || k.startsWith('cap:')) continue
      if (!out.has(r)) out.set(r, new Set())
      out.get(r)!.add(k)
    }
  }
  for (const [authKey, ref] of Object.entries(AUTH_PERMISSIONS)) {
    add(AUTH_RULES[authKey as AuthCheckKey].roles, (r) => permissionFor(ref, r))
  }
  for (const [writer, key] of Object.entries(LOT_WRITER_PERMISSIONS)) {
    add(LOT_WRITER_RULES[writer as LotWriterKey].roles, () => key)
  }
  ruleKeys = out
  return out
}

const defaultCache = new Map<ManagedRole, string[]>()

/** What a role holds before anyone has edited it: View (and Export, where a
 *  screen has one) on every section it can open today, plus every action its
 *  role rules allow. Nothing more and nothing less than the platform did
 *  before access control existed. */
export function defaultPermissions(role: ManagedRole): string[] {
  const hit = defaultCache.get(role)
  if (hit) return hit
  const fromRules = keysFromRoleRules().get(role) ?? new Set<string>()
  const extra = new Set(DEFAULT_EXTRA[role] ?? [])
  const out: string[] = []
  for (const m of ACCESS_MODULES) {
    for (const s of m.sections) {
      for (const a of s.actions) {
        const key = permKey(s.id, a)
        const reach = s.reach.includes(role)
        const held = (a === 'view' || a === 'export') ? reach : fromRules.has(key) || extra.has(key)
        if (held && !lockReason(role, key)) out.push(key)
      }
    }
  }
  defaultCache.set(role, out)
  return out
}

/* --------------------------- role-wide settings --------------------------- */

export const SCOPE_LABEL: Record<AccessScope, string> = {
  all: 'All regions and yards',
  region: 'Chosen regions',
  yard: 'Chosen yards',
  assigned: 'Only work assigned to them',
  own: 'Own records only (customers)',
}

export const LIMIT_STEPS: { key: AccessLimit; label: string; amount: number }[] = [
  { key: 'none', label: 'Cannot approve', amount: 0 },
  { key: '50k', label: 'Up to ₹50,000', amount: 50_000 },
  { key: '1l', label: 'Up to ₹1 lakh', amount: 100_000 },
  { key: '5l', label: 'Up to ₹5 lakh', amount: 500_000 },
  { key: '25l', label: 'Up to ₹25 lakh', amount: 2_500_000 },
  { key: 'unlimited', label: 'No limit', amount: Number.POSITIVE_INFINITY },
]
export const limitAmount = (l: AccessLimit) => LIMIT_STEPS.find((s) => s.key === l)?.amount ?? 0
export const limitLabel = (l: AccessLimit) => LIMIT_STEPS.find((s) => s.key === l)?.label ?? l
/** The highest limit a Sub Admin may set. */
export const SUB_ADMIN_LIMIT_CAP: AccessLimit = '5l'

export const LIMIT_KINDS: { key: AccessLimitKind; label: string; section: string }[] = [
  { key: 'refund', label: 'Refund approval limit', section: 'finance.refunds' },
  { key: 'payment', label: 'Payment approval limit', section: 'finance.payments' },
  { key: 'withdrawal', label: 'Withdrawal approval limit', section: 'finance.withdrawals' },
]

/** `recorded` capabilities are saved and shown but not yet enforced. */
export const CAPABILITIES: { key: AccessCapability; label: string; hint: string; tier: 'Critical' | 'Sensitive' | 'Standard'; recorded?: boolean }[] = [
  { key: 'impersonate', label: 'Log in as another user', hint: 'Opens their account without a password. Never a Sub Admin, CEO or Super Admin account.', tier: 'Critical' },
  { key: 'resetpw', label: 'Reset other users’ passwords', hint: 'Issues a one-time password, shown once.', tier: 'Sensitive' },
  { key: 'export', label: 'Bulk export to CSV', hint: 'Download full lists, not just what is on screen.', tier: 'Sensitive' },
  { key: 'unmask', label: 'See unmasked personal data', hint: 'Other people’s phone numbers and GSTIN (which carries their PAN) in full instead of the last four characters. Bank account numbers are never stored in full.', tier: 'Sensitive' },
  { key: 'broadcast', label: 'Send announcements to everyone', hint: 'Platform-wide notices, SMS and email.', tier: 'Standard' },
  { key: 'afterhours', label: 'Act outside 9:00–20:00', hint: 'Without it, changes are blocked out of business hours.', tier: 'Standard' },
]

export const REGIONS = ['North', 'West', 'Central', 'East', 'South']

const NO_LIMITS: Record<AccessLimitKind, AccessLimit> = { refund: 'none', payment: 'none', withdrawal: 'none' }

/* Defaults reproduce what each role could do before access control existed:
   Finance approved payments, refunds and withdrawals with no ceiling; every
   staff role worked at any hour and saw contact details in full; the roles
   that could post a platform-wide announcement keep that. Tighten them per role or per person from here. */
const DEFAULT_SETTINGS: Record<ManagedRole, AccessSettings> = {
  field_exec: { scope: 'yard', regions: [], yards: [], limits: NO_LIMITS, caps: { unmask: true, afterhours: true } },
  exec_manager: { scope: 'region', regions: [], yards: [], limits: NO_LIMITS, caps: { export: true, unmask: true, broadcast: true, afterhours: true } },
  auction_manager: { scope: 'all', regions: [], yards: [], limits: NO_LIMITS, caps: { export: true, unmask: true, broadcast: true, afterhours: true } },
  finance_admin: { scope: 'all', regions: [], yards: [], limits: { refund: 'unlimited', payment: 'unlimited', withdrawal: 'unlimited' }, caps: { export: true, unmask: true, afterhours: true } },
  sub_admin: { scope: 'all', regions: [], yards: [], limits: NO_LIMITS, caps: { impersonate: true, resetpw: true, export: true, unmask: true, broadcast: true, afterhours: true } },
  ceo: { scope: 'all', regions: [], yards: [], limits: { refund: 'unlimited', payment: 'unlimited', withdrawal: 'unlimited' }, caps: { export: true, unmask: true, afterhours: true } },
  buyer: { scope: 'own', regions: [], yards: [], limits: NO_LIMITS, caps: {} },
  seller: { scope: 'own', regions: [], yards: [], limits: NO_LIMITS, caps: {} },
}

const SUPER_SETTINGS: AccessSettings = {
  scope: 'all', regions: [], yards: [],
  limits: { refund: 'unlimited', payment: 'unlimited', withdrawal: 'unlimited' },
  caps: Object.fromEntries(CAPABILITIES.map((c) => [c.key, true])),
}

export const defaultSettings = (role: ManagedRole): AccessSettings => DEFAULT_SETTINGS[role]

/* -------------------------------- resolver -------------------------------- */

export const EMPTY_POLICY: AccessPolicy = { version: 1, roles: {}, users: {} }

/** A role's permissions: its saved record, or its defaults. Locks are applied
 *  on the way out so a stale saved record cannot smuggle one through. */
export function rolePermissions(policy: AccessPolicy | undefined, role: Role): string[] {
  if (role === 'super_admin') return ALL_KEYS
  if (!isManagedRole(role)) return []
  const saved = policy?.roles?.[role]?.permissions
  const list = saved ?? defaultPermissions(role)
  return list.filter((k) => parseKey(k) && !lockReason(role, k))
}

export function roleSettings(policy: AccessPolicy | undefined, role: Role): AccessSettings {
  if (role === 'super_admin') return SUPER_SETTINGS
  if (!isManagedRole(role)) return DEFAULT_SETTINGS.buyer
  return policy?.roles?.[role]?.settings ?? DEFAULT_SETTINGS[role]
}

/** Today's date in the platform's YYYY-MM-DD form, from the store's clock. */
export const isoDay = (now: number) => new Date(now).toISOString().slice(0, 10)

/** A person's record, if it is still running. A record past its end date is
 *  kept for the history but no longer applies. */
export function activeUserRecord(policy: AccessPolicy | undefined, userId: string | undefined, now: number): UserAccessRecord | null {
  if (!userId) return null
  const rec = policy?.users?.[userId]
  if (!rec) return null
  if (rec.until && rec.until < isoDay(now)) return null
  return rec
}

/** Everything one person may do: their role's permissions with their own
 *  exceptions applied. */
export function effectivePermissions(policy: AccessPolicy | undefined, role: Role, userId: string | undefined, now: number): Set<string> {
  const set = new Set(rolePermissions(policy, role))
  if (role === 'super_admin') return set
  const rec = activeUserRecord(policy, userId, now)
  for (const o of rec?.overrides ?? []) {
    if (!parseKey(o.key) || lockReason(role, o.key)) continue
    if (o.mode === 'grant') set.add(o.key)
    else set.delete(o.key)
  }
  return set
}

export function effectiveSettings(policy: AccessPolicy | undefined, role: Role, userId: string | undefined, now: number): AccessSettings {
  const base = roleSettings(policy, role)
  if (role === 'super_admin') return base
  const ext = activeUserRecord(policy, userId, now)?.extended
  if (!ext) return base
  return {
    scope: ext.scope ?? base.scope,
    regions: ext.regions ?? base.regions,
    yards: ext.yards ?? base.yards,
    limits: { ...base.limits, ...(ext.limits ?? {}) },
    caps: { ...base.caps, ...(ext.caps ?? {}) },
  }
}

/* ------------------------------ path mapping ------------------------------ */

function pathMatches(pattern: string, pathname: string): boolean {
  if (pattern.endsWith('/*')) {
    const base = pattern.slice(0, -2)
    return pathname === base || pathname.startsWith(`${base}/`)
  }
  return pathname === pattern
}

/** The section a path belongs to, or null for a route the catalogue does not
 *  manage (the public site, the bidding room, a page added by Page manager). */
export function sectionForPath(pathname: string): { section: AccessSection; module: AccessModule } | null {
  let best: { section: AccessSection; module: AccessModule; len: number } | null = null
  for (const m of ACCESS_MODULES) {
    for (const s of m.sections) {
      for (const p of s.paths) {
        if (!pathMatches(p, pathname)) continue
        const len = p.replace('/*', '').length
        if (!best || len > best.len) best = { section: s, module: m, len }
      }
    }
  }
  return best ? { section: best.section, module: best.module } : null
}

/** Is this route open to this person? `unmanaged` means the catalogue has no
 *  opinion and the route's own role guard decides alone. */
export function pathAccess(perms: Set<string>, pathname: string): 'allowed' | 'denied' | 'unmanaged' {
  const hit = sectionForPath(pathname)
  if (!hit) return 'unmanaged'
  if (hit.module.fixedView) return 'allowed'
  return perms.has(permKey(hit.section.id, 'view')) ? 'allowed' : 'denied'
}

/** Sections this person can view whose route their role does not reach on its
 *  own — the screens lent to them. Only extendable modules count. */
export function borrowedSections(perms: Set<string>, role: Role): { section: AccessSection; module: AccessModule }[] {
  if (role === 'super_admin' || !isManagedRole(role)) return []
  const out: { section: AccessSection; module: AccessModule }[] = []
  for (const m of ACCESS_MODULES) {
    if (!m.extendable) continue
    for (const s of m.sections) {
      if (s.reach.includes(role)) continue
      if (perms.has(permKey(s.id, 'view'))) out.push({ section: s, module: m })
    }
  }
  return out
}

/** Does this person hold View on any section of `moduleKey` lent from outside
 *  their role — enough to open that module's routes and read its data. */
export function borrowsModule(perms: Set<string>, role: Role, moduleKey: string): boolean {
  return borrowedSections(perms, role).some((b) => b.module.key === moduleKey)
}

/* ------------------------------- navigation ------------------------------- */

export const BORROWED_CATEGORY = 'Extra access'

/** The menu, adjusted for one person: a page their role normally reaches but
 *  whose View has been taken away is dropped, and every section lent to them
 *  appears under one extra category. With no saved policy this returns the
 *  registry's own pages for the role, untouched. */
export function pagesForAccess(pages: PageDef[], role: Role, perms: Set<string>): PageDef[] {
  if (role === 'super_admin' || !isManagedRole(role)) return pages
  const kept = pages.filter((p) => {
    if (p.roleKey !== role) return true
    const hit = sectionForPath(p.to)
    if (!hit || hit.module.fixedView) return true
    if (!hit.section.reach.includes(role)) return true
    return perms.has(permKey(hit.section.id, 'view'))
  })
  const borrowed = borrowedSections(perms, role)
  if (!borrowed.length) return kept
  const own = kept.filter((p) => p.roleKey === role)
  const maxOrder = own.reduce((m, p) => Math.max(m, p.order), 0)
  const extra: PageDef[] = borrowed
    .filter((b) => !own.some((p) => sectionForPath(p.to)?.section.id === b.section.id))
    .map((b, i) => ({
      id: `access:${b.section.id}`,
      roleKey: role,
      to: b.section.paths[0].replace('/*', ''),
      label: b.section.label,
      subLabel: `${b.module.label} · ${b.section.label}`,
      inTop: false,
      inSub: true,
      hidden: false,
      order: maxOrder + 1 + i,
      builtIn: false,
      end: !b.section.paths[0].endsWith('/*'),
      category: BORROWED_CATEGORY,
    }))
  return [...kept, ...extra]
}

/** The first page in this person's adjusted menu that they may open — where
 *  the "no access" panel sends them. */
export function firstOpenPage(pages: PageDef[], role: Role, perms: Set<string>): string | null {
  const mine = pages.filter((p) => p.roleKey === role && !p.hidden).sort((a, b) => a.order - b.order)
  return mine.find((p) => pathAccess(perms, p.to) !== 'denied')?.to ?? null
}

/* ------------------------------ diff helpers ------------------------------ */

/** Exceptions as a person's admin would read them, against their role. */
export function overridesAgainstRole(rolePerms: string[], effective: Set<string>): { key: string; mode: 'grant' | 'remove' }[] {
  const base = new Set(rolePerms)
  const out: { key: string; mode: 'grant' | 'remove' }[] = []
  for (const k of ALL_KEYS) {
    if (effective.has(k) && !base.has(k)) out.push({ key: k, mode: 'grant' })
    else if (!effective.has(k) && base.has(k)) out.push({ key: k, mode: 'remove' })
  }
  return out
}

/* ------------------------------ enforcement ------------------------------- */

/** Label for a permission key or a `cap:` capability key. */
export function describeAccessKey(key: string): string {
  if (key.startsWith('cap:')) {
    const cap = CAPABILITIES.find((c) => c.key === key.slice(4))
    return cap ? `“${cap.label}”` : key
  }
  return describeKey(key)
}

const STAFF_EXCLUDED: Role[] = ['buyer', 'seller', 'guest', 'super_admin'] as Role[]

/** Everything application/authorization.ts needs to decide one person's
 *  action: built from the store's policy, role, account and clock. */
export function accessContextFor(policy: AccessPolicy | undefined, role: Role, userId: string | undefined, now: number, data?: ScopeData): AccessContext | null {
  if (role === 'super_admin' || !isManagedRole(role)) return null
  const perms = effectivePermissions(policy, role, userId, now)
  const settings = effectiveSettings(policy, role, userId, now)
  const scope = data ? scopeFor(settings, role, userId, data) : null
  const defaults = new Set(defaultPermissions(role))
  return {
    role,
    perms,
    isDefault: (key) => defaults.has(key),
    locked: (key) => lockReason(role, key),
    lendable: (key) => {
      const p = parseKey(key)
      return !!p && !!SECTION_BY_ID.get(p.sectionId)?.module.extendable
    },
    caps: settings.caps,
    limit: (kind) => limitAmount(settings.limits[kind] ?? 'none'),
    describe: describeAccessKey,
    staff: !STAFF_EXCLUDED.includes(role),
    now,
    inScope: (t) => !scope || ((!t.catalogue || scope.catalogue(t.catalogue)) && (!t.lot || scope.lot(t.lot))),
  }
}

/* -------------------------------- masking --------------------------------- */

const BULLET = '•'

/** Everything but the last four characters, keeping spaces and the leading
 *  +country code so a masked number still reads as a phone number. */
export function maskTail(value: string | null | undefined, keep = 4): string {
  if (!value) return value ?? ''
  const chars = [...value]
  let seen = 0
  const prefix = value.startsWith('+') ? (value.match(/^\+\d+\s?/)?.[0].length ?? 0) : 0
  for (let i = chars.length - 1; i >= prefix; i--) {
    if (/\s/.test(chars[i])) continue
    seen += 1
    if (seen > keep) chars[i] = BULLET
  }
  return chars.join('')
}

/* ------------------------------- data scope ------------------------------- */

/** Indian states by the platform's five operating zones. A catalogue's region
 *  reads "City, ST"; a yard's region is copied from its first catalogue. */
const STATE_ZONE: Record<string, string> = {
  HR: 'North', UP: 'North', DL: 'North', PB: 'North', HP: 'North', UK: 'North', JK: 'North', CH: 'North',
  RJ: 'West', GJ: 'West', MH: 'West', GA: 'West',
  CG: 'Central', MP: 'Central',
  JH: 'East', OD: 'East', OR: 'East', WB: 'East', BR: 'East', AS: 'East',
  TS: 'South', AP: 'South', TN: 'South', KA: 'South', KL: 'South', PY: 'South',
}

/** The operating zone of a "City, ST" region, or null when it can't be told. */
export function zoneOf(region: string | null | undefined): string | null {
  const m = region?.match(/,\s*([A-Z]{2})\s*$/)
  return m ? STATE_ZONE[m[1]] ?? null : null
}

export interface ScopeData {
  yards: MasterYard[]
  catalogues: Catalogue[]
}

export interface ScopePredicate {
  /** False when nothing is filtered — every record is in scope. */
  active: boolean
  catalogue: (c: Catalogue) => boolean
  lot: (l: Lot) => boolean
}

const EVERYTHING: ScopePredicate = { active: false, catalogue: () => true, lot: () => true }

/** Which catalogues and lots a person's data scope covers. A region or yard
 *  scope with nothing picked covers everything — accounts carry no home
 *  region or yard of their own, so an empty pick cannot mean "theirs". */
export function scopeFor(settings: AccessSettings, role: Role, userId: string | undefined, data: ScopeData): ScopePredicate {
  if (role === 'super_admin' || role === 'buyer' || role === 'seller') return EVERYTHING
  const byId = new Map(data.catalogues.map((c) => [c.id, c]))
  const yardRegion = new Map(data.yards.map((y) => [y.name, y.region]))
  const catOf = (l: Lot) => byId.get(l.catalogueId)
  switch (settings.scope) {
    case 'region': {
      if (!settings.regions.length) return EVERYTHING
      const ok = (region: string | null | undefined) => { const z = zoneOf(region); return !!z && settings.regions.includes(z) }
      return {
        active: true,
        catalogue: (c) => ok(c.region),
        lot: (l) => ok(yardRegion.get(l.yard) ?? catOf(l)?.region),
      }
    }
    case 'yard': {
      if (!settings.yards.length) return EVERYTHING
      return {
        active: true,
        catalogue: (c) => settings.yards.includes(c.yardName),
        lot: (l) => settings.yards.includes(l.yard),
      }
    }
    case 'assigned':
      return {
        active: true,
        catalogue: (c) => !!userId && c.assignedFieldExecId === userId,
        lot: (l) => !!userId && catOf(l)?.assignedFieldExecId === userId,
      }
    default:
      return EVERYTHING
  }
}
