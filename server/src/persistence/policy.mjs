/* ---------------------------------------------------------------------------
   Write authorization for /api/mutate.

   entities.mjs says what shape a write may take; this says who may make it and
   what they may change. Every op in a batch is checked, in this order:

   1. Shape.      Values must be plain scalars (or JSON where the column is JSON).
   2. Role.       `writableBy` is enforced. Customers get two narrow exceptions
                  (their own `users` profile, and the notifications and audit
                  rows that go with their own actions).
   3. Deletes.    Customers delete only their own watchlist, auto-bids and
                  notifications; nobody deletes financial records.
   4. Ownership.  A customer writes only rows they own, as the row exists in the
                  database (not as the client describes it), and the owner column
                  is pinned on update.
   5. Initial state. A customer insert gets the server's initial status, never
                  the client's, so a hostile `status:'live'` is impossible and a
                  legitimate insert never fails on a NOT NULL status.
   6. Field locking. Fields a customer may never set are stripped; fields that
                  freeze once a record moves past its first state are refused
                  (409) when changed.
   7. Staff rules. Lots and catalogues freeze once live, approvals are signed
                  only by the CEO or the delegate, decisions are stamped by the
                  server and cannot be made by the requester, role changes need
                  a Super Admin for privileged roles, inspectors file only for
                  catalogues assigned to them.

   Rules that reject throw 403 (not allowed) or 409 (record is past that point).
   Rules that strip are used where the client legitimately posts whole rows.

   The result is `{ ops, effects }`. `effects` are rows the SERVER authors in the
   same transaction as the ops: audit rows (actor from the session), token
   version bumps and cache invalidations.
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'
import { ENTITIES, toColumns, fieldSpec } from './entities.mjs'
import { hasRole, isStaff, ADMIN_ROLES, ROLES, ANONYMOUS_ROLES } from '../auth/roles.mjs'
import { readSetting, DEFAULT_FINANCE_CONFIG, withinWithdrawalWindow } from '../services/settings.mjs'
import { assertEligibleBidder, assertValidRate } from '../auction/bidding.mjs'
import { gstinProblem, panProblem, ifscProblem, gstinPanMismatch, normalizeId, panOfGstin } from '../lib/identifiers.mjs'

const deny = (message, code = 'forbidden') =>
  Object.assign(new Error(message), { status: 403, code, expected: true })
const locked = (message, code = 'record_locked') =>
  Object.assign(new Error(message), { status: 409, code, expected: true })
const invalidField = (message, code) =>
  Object.assign(new Error(message), { status: 400, code, expected: true })
const invalidValue = (message) =>
  Object.assign(new Error(message), { status: 400, code: 'invalid_value', expected: true })

/* ---------------------------------------------------------------------------
   Ownership map.

   entity -> the column that must equal the caller's user id when the caller is
   a customer (buyer/seller). Pinned on update: a customer cannot hand a row to
   somebody else (FB-071).
--------------------------------------------------------------------------- */
const OWNERSHIP = {
  lots:                  { column: 'seller_id' },
  bankAccounts:          { column: 'user_id' },
  depositClaims:         { column: 'user_id' },
  withdrawalRequests:    { column: 'user_id' },
  refundRequests:        { column: 'user_id' },
  disputes:              { column: 'user_id' },
  testimonials:          { column: 'user_id' },
  watchlist:             { column: 'buyer_id', key: ['buyer_id', 'catalogue_id'] },
  autoBids:              { column: 'buyer_id', key: ['buyer_id', 'lot_id'] },
  emdExemptionRequests:  { column: 'buyer_id' },
  inspectionSlots:       { column: 'user_id' },
  deliveryOrders:        { column: 'buyer_id' },
  notifications:         { column: 'user_id' },
  commissionSettlements: { column: 'seller_id' },
}

/* Columns a customer may never set on their own row. Stripped, not rejected:
   the store diff legitimately posts the whole row back. */
const STAFF_ONLY_FIELDS = {
  lots: ['status', 'current_rate', 'leading_bidder_id', 'bid_count', 'result_h1_rate',
         'inspection_waived', 'waived_by', 'waived_reason', 'waived_at', 'catalogue_id',
         'inspection_report_id', 'known_seller', 'seller_decision', 'ends_at', 'extensions', 'overrides',
         'max_jump_pct', 'confirm_jump_pct'],
  depositClaims: ['status', 'rejection_reason', 'decided_at', 'decided_by'],
  withdrawalRequests: ['reason', 'decided_at', 'reviewed_by', 'reviewed_at', 'processed_by'],
  refundRequests: ['status', 'decided_by', 'decided_at', 'decision_note', 'processed_by', 'processed_at'],
  bankAccounts: ['status', 'rejection_reason'],
  disputes: ['status', 'outcome', 'resolution', 'resolved_at', 'resolved_by_id',
             'assigned_to_id', 'refund_id'],
  testimonials: ['status', 'moderated_by', 'moderated_at', 'moderation_note'],
  emdExemptionRequests: ['status', 'decided_at', 'decided_by', 'rejection_reason'],
  /* FB-069: a buyer may tick their lifting checklist and add a handover note.
     Every rate, quantity, value, tax and date on the order is the platform's. */
  deliveryOrders: ['stage', 'paid_amount', 'dd_id', 'weighed_qty', 'weighed_by_id', 'weighed_at',
                   'handover_confirmed_at', 'handover_confirmed_by',
                   'lot_id', 'catalogue_id', 'h1_rate', 'awarded_qty', 'uom', 'material_value',
                   'gst_amount', 'tcs_amount', 'lifting_by', 'created_at'],
  commissionSettlements: ['status', 'confirmed_by', 'confirmed_at', 'query_note'],
  users: ['role', 'standing', 'status', 'kyc_status', 'seller_verified', 'bidder_id',
          'password_hash', 'token_version', 'login_email'],
}

/** Server-chosen initial state for a customer insert (FB-005). */
const INSERT_STATE = {
  lots: { status: 'pending_inspection' },
  depositClaims: { status: 'submitted' },
  withdrawalRequests: { status: 'requested' },
  bankAccounts: { status: 'pending' },
  disputes: { status: 'open' },
  emdExemptionRequests: { status: 'pending' },
  testimonials: { status: 'pending' },
  inspectionSlots: { status: 'booked' },
}

/** The only status changes a customer may make to their own record. */
const CUSTOMER_STATUS_MOVES = {
  withdrawalRequests: { requested: ['cancelled'] },
  inspectionSlots: { booked: ['cancelled'] },
}

/** Customer fields that freeze once the record leaves its first state
 *  (FB-022): editing them afterwards is refused with 409. */
const FREEZE_AFTER = {
  depositClaims: { while: { status: ['submitted'] }, fields: ['amount', 'utr', 'transfer_date', 'proof_filename'] },
  withdrawalRequests: { while: { status: ['requested'] }, fields: ['amount', 'bank_account_id', 'ref'] },
  commissionSettlements: { while: { status: [null, 'pending'] }, fields: ['amount', 'mode', 'reference', 'settled_at', 'catalogue_id'] },
  emdExemptionRequests: { while: { status: ['pending'] }, fields: ['catalogue_id', 'reason'] },
  inspectionSlots: { while: { status: ['booked'] }, fields: ['catalogue_id', 'slot_date', 'window_label', 'persons'] },
}

const ADMIN_ONLY = new Set([
  'roleRegistry', 'pageRegistry', 'structuralChanges',
  'masterCategories', 'masterUoms', 'masterYards',
  'companyBankAccounts', 'passwordResets',
])

/** Entities nobody deletes through this path: money, decisions and evidence. */
const NO_DELETE = new Set([
  'deliveryOrders', 'invoices', 'depositClaims', 'withdrawalRequests', 'refundRequests',
  'emdForfeitures', 'bankStatementLines', 'ceoApprovals', 'commissionSettlements', 'auditEvents',
  'bids', 'structuralChanges', 'inspectionReports', 'resultConfirmations', 'users', 'bankAccounts',
  'disputes', 'emdExemptionRequests', 'cancellationRequests', 'bidVoidRequests', 'demandDrafts',
])
const CUSTOMER_DELETABLE = new Set(['watchlist', 'autoBids', 'notifications'])

/* The lot columns that are commercial terms. Fixed once a lot is live or has
   been bid on, for everyone (FB-002). */
const LOT_TERMS = ['start_rate', 'increment', 'reserve_rate', 'pre_bid_emd', 'indicative_qty', 'uom', 'sale_basis',
                   'metal', 'category', 'grade']
const LOT_FINAL = new Set(['live', 'sold', 'sta', 'unsold'])
const CATALOGUE_TERMS_LIVE = ['type', 'starts_at', 'emd_deadline', 'emd_opens_at', 'terms_set_id',
                              'seller_id', 'code', 'bid_validity_days']
const CATALOGUE_RANK = { draft: 0, upcoming: 1, live: 2, closed: 3 }

/* Fields only a signer may change on an approval (FB-068). */
const APPROVAL_DECISION_COLS = ['status', 'decided_by', 'decided_at', 'decision_note', 'info_note', 'info_asked_at']
const APPROVAL_DECIDED = new Set(['approved', 'refused'])
const APPROVAL_REQUEST_COLS = ['kind', 'ref_id', 'amount', 'summary', 'reason', 'requested_by', 'requested_at', 'payload']

/* Maker-checker (FB-028): the person who raised a request cannot decide it, and
   the decider columns are stamped by the server. */
const MAKER_CHECKER = {
  /* Below the CEO threshold the owner's documented policy lets one Finance user
     raise and decide ("the audit still names them twice"); at or above it the
     decider must be someone else. */
  refundRequests: { requester: 'raised_by', decider: 'decided_by', at: 'decided_at', decided: ['approved', 'processed', 'rejected'], threshold: 'ceoRefundFrom' },
  emdForfeitures: { requester: 'raised_by', decider: 'decided_by', at: 'decided_at', decided: ['applied', 'waived'], threshold: 'ceoForfeitureFrom' },
  ceoApprovals:   { requester: 'requested_by', decider: 'decided_by', at: 'decided_at', decided: ['approved', 'refused'] },
}

/* Who may be notified by which customer action (FB-004): a customer's batch may
   carry notifications for staff only when it also carries the record that
   explains them, and only for the roles that handle that record. */
const FANOUT_ROLES = {
  depositClaims: ['finance_admin'],
  withdrawalRequests: ['finance_admin'],
  bankAccounts: ['finance_admin'],
  emdExemptionRequests: ['auction_manager', 'exec_manager', 'sub_admin'],
  lots: ['exec_manager', 'sub_admin', 'finance_admin'],
  disputes: ['sub_admin', 'exec_manager'],
  testimonials: ['sub_admin'],
  inspectionSlots: ['exec_manager', 'sub_admin', 'field_exec'],
  deliveryOrders: ['exec_manager', 'sub_admin', 'finance_admin'],
  commissionSettlements: ['finance_admin'],
  users: ['exec_manager', 'sub_admin'],
}
const MAX_FOREIGN_NOTIFICATIONS = 30
const NOTIFICATION_KINDS = new Set(['system', 'bid', 'wallet', 'lifecycle', 'auction', 'dispute'])

/* The self-service profile a customer may edit (FB-004 #7, FB-060). */
const SELF_PROFILE_FIELDS = ['name', 'firm', 'phone', 'email', 'city', 'gstin', 'pan', 'avatarHue']
/* The documents a KYC submission must carry (FB-009). Each is an upload of
   kind 'kyc' whose alt text names it. */
export const KYC_DOCUMENTS = ['gst', 'pan', 'cheque']

/**
 * Check and clean a batch of ops for one caller.
 *
 * @param {Array}  ops
 * @param {object} auth  req.auth
 * @returns {Promise<{ ops: Array, effects: { audit: Array, bumpTokens: Set<string>, dropped: Array } }>}
 */
export async function authorizeOps(ops, auth) {
  if (!auth) throw Object.assign(
    new Error('Sign in to continue'), { status: 401, code: 'unauthenticated', expected: true })

  const ctx = {
    auth,
    staff: isStaff(auth.role),
    admin: hasRole(auth.role, ADMIN_ROLES),
    existing: await loadExisting(ops),
    entities: new Set(ops.map((o) => o?.entity).filter((e) => e && e !== 'notifications' && e !== 'auditEvents')),
    voidedLots: new Set(ops.filter((o) => o?.entity === 'bids' && o.row?.status === 'void').map((o) => o.row?.lotId)),
    foreignNotifications: 0,
    effects: { audit: [], bumpTokens: new Set(), dropped: [], checks: [] },
    recipients: await loadRecipients(ops, auth),
  }
  const out = []

  for (const [i, original] of ops.entries()) {
    const op = await authorizeOne(ctx, original, i)
    if (op) out.push(op)
  }
  return { ops: out, effects: ctx.effects }
}

/* FB-031: a session borrowed by staff (impersonation) cannot move money or touch
   credentials, whatever the account itself could do. */
const IMPERSONATION_BLOCKED_ENTITIES = new Set([
  'depositClaims', 'withdrawalRequests', 'refundRequests', 'bankAccounts', 'emdExemptionRequests',
  'passwordResets', 'users',
  /* An auto-bid is a standing instruction to bid, and /api/bids already refuses a
     borrowed session; approvals and forfeitures are decisions about other people's money. */
  'autoBids', 'emdForfeitures', 'ceoApprovals',
])

async function authorizeOne(ctx, original, i) {
  const { auth, staff, admin, existing, effects } = ctx
  const { entity, op: kind = 'upsert', row } = original ?? {}
  const spec = ENTITIES[entity]
  if (!spec) throw Object.assign(
    new Error(`op ${i}: unknown entity "${entity}"`), { status: 400, code: 'invalid_request', expected: true })
  if (kind !== 'upsert' && kind !== 'delete') {
    throw Object.assign(new Error(`op ${i}: unknown op "${kind}"`), { status: 400, code: 'invalid_request', expected: true })
  }
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw Object.assign(new Error(`op ${i}: row missing`), { status: 400, code: 'invalid_request', expected: true })
  }
  validateRow(entity, row)

  /* D1 / D6: bidding-policy numbers are percentages and hours, not free values. */
  for (const [field, max] of [['maxJumpPct', 1000], ['confirmJumpPct', 1000], ['minNoticeHours', 720]]) {
    const v = row[field]
    if (v !== undefined && v !== null && !(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max)) {
      throw invalidField(`${field} must be a number between 0 and ${max}`, 'invalid_value')
    }
  }
  if (entity === 'bankAccounts' && row.ifsc !== undefined) {
    const issue = ifscProblem(row.ifsc)
    if (issue) throw invalidField(issue, 'invalid_ifsc')
  }

  if (auth.impersonatedBy && IMPERSONATION_BLOCKED_ENTITIES.has(entity)) {
    throw deny('This is not available while you are signed in as another account', 'impersonation_blocked')
  }

  const key = rowKey(entity, row)
  const prior = key ? existing.get(`${entity}:${key}`) ?? null : null
  let op = original

  /* ------------------------------ special cases ----------------------------- */

  if (entity === 'auditEvents') return authorizeAudit(ctx, op, prior, kind)
  if (entity === 'notifications' && !staff) return authorizeCustomerNotification(ctx, op, prior, kind)
  if (entity === 'users' && !staff) return authorizeSelfProfile(ctx, op, prior, kind)
  if (entity === 'lots' && auth.role === 'field_exec') return authorizeFieldLotUpdate(ctx, op, prior, kind)
  /* Putting a buyer on the watchlist after an EMD forfeiture is done by the server
     as part of the forfeiture itself. The Finance or CEO screen also sends it as a
     user update, which they may not make: set it aside rather than refuse the batch. */
  if (entity === 'users' && ['ceo', 'finance_admin'].includes(auth.role) && prior && row.standing === 'watchlist') {
    effects.dropped.push({ entity: 'users', reason: 'server_applies_standing' })
    return null
  }

  /* --------------------------------- 2. role -------------------------------- */

  const allowed = spec.writableBy ?? []
  const wildcard = allowed.includes('*')
  /* An entity nobody may write through /api/mutate (invoices) is closed to every
     role, the Super Admin's blanket access included. */
  if (!wildcard && (allowed.length === 0 || !hasRole(auth.role, allowed))) {
    throw deny(`Your role cannot change ${label(entity)}`)
  }
  if (ADMIN_ONLY.has(entity) && !admin) {
    throw deny(`Only an administrator can change ${label(entity)}`)
  }

  /* -------------------------------- 3. deletes ------------------------------ */

  if (kind === 'delete') return authorizeDelete(ctx, op, prior, entity)

  /* ------------------------------ append-only ------------------------------- */

  if (entity === 'bids') {
    /* FB-070: bids are placed through /api/bids, which checks eligibility and
       serialises. Nobody inserts one here; staff may only void an existing one. */
    if (!prior) throw deny('Bids are placed through the bidding service')
    if (!staff) throw deny('Bids cannot be edited')
    return { ...op, row: onlyFields(row, ['id', 'status']) }
  }
  if (entity === 'structuralChanges' && prior && !staff) throw deny('structural changes cannot be edited')

  /* ------------------------------- 4. ownership ----------------------------- */

  if (!staff) {
    const own = OWNERSHIP[entity]
    if (own) {
      const field = camel(own.column)
      if (prior) {
        if (prior[own.column] !== auth.userId) throw deny(`That ${label(entity, true)} is not yours`)
        /* FB-071: pin the owner. Whatever the client says, it stays. */
        op = { ...op, row: { ...row, [field]: auth.userId } }
      } else {
        const claimed = row[field]
        if (claimed && claimed !== auth.userId) throw deny('You can only create records for yourself')
        op = { ...op, row: { ...row, [field]: auth.userId } }
      }
    } else if (!wildcard) {
      throw deny(`Writing ${label(entity)} is not available to your role`)
    }

    op = customerRules(ctx, op, prior, entity)
    return op
  }

  /* -------------------------------- staff rules ----------------------------- */

  return staffRules(ctx, op, prior, entity)
}

/* ------------------------------ customer rules ------------------------------ */

function customerRules(ctx, op, prior, entity) {
  const { auth } = ctx
  let row = op.row

  /* Customers do not create delivery orders: the scheduler does, at award. */
  if (entity === 'deliveryOrders' && !prior) throw deny('Delivery orders are created when a lot is awarded')

  /* 6a. Strip what a customer may never set. */
  const banned = STAFF_ONLY_FIELDS[entity]
  if (banned) row = dropColumns(entity, row, banned)

  /* 5. Initial state. The server's value replaces whatever the client sent; on
     update, the only status move a customer may make is the one listed. */
  if (!prior && INSERT_STATE[entity]) {
    row = { ...dropColumns(entity, row, ['status']), ...INSERT_STATE[entity] }
  }
  if (prior && CUSTOMER_STATUS_MOVES[entity]) {
    const moves = CUSTOMER_STATUS_MOVES[entity][prior.status] ?? []
    if (op.row.status !== undefined && op.row.status !== prior.status && moves.includes(op.row.status)) {
      row = { ...row, status: op.row.status }
    } else {
      row = dropColumns(entity, row, ['status'])
    }
  }

  /* 6c. Freeze financial fields after review. */
  const freeze = FREEZE_AFTER[entity]
  if (freeze && prior) {
    const [[statusCol, states]] = Object.entries(freeze.while)
    if (!states.includes(prior[statusCol] ?? null)) {
      const changed = changedColumns(entity, row, prior, freeze.fields)
      if (changed.length) throw locked(`That ${label(entity, true)} has been reviewed and can no longer be edited`)
    }
  }

  /* 6d. A payout account edited after verification goes back to review. */
  if (entity === 'bankAccounts' && prior && prior.status !== 'pending') {
    const changed = changedColumns(entity, row, prior,
      ['bank_name', 'ifsc', 'account_holder_name', 'last4', 'account_number_masked'])
    if (changed.length) row = { ...row, status: 'pending', rejectionReason: null }
  }

  /* 6d2. Only a verified seller lists lots (FB-007): a freshly registered seller
     has an account, not yet a licence to list. */
  if (entity === 'lots' && !prior && auth.role === 'seller') {
    ctx.effects.checks.push({ type: 'sellerVerified', userId: auth.userId })
  }

  /* 6d3. An auto-bid is a standing offer: it is checked like a bid when it is set
     (D5), and the server settles it after the write. */
  if (entity === 'autoBids' && row.active !== false) {
    ctx.effects.checks.push({ type: 'autoBid', userId: auth.userId, lotId: row.lotId, maxRate: row.maxRate })
  }

  /* 6e. Withdrawals must pay out to the caller's own account. */
  if (entity === 'withdrawalRequests' && !prior) {
    ctx.effects.checks.push({ type: 'ownBankAccount', id: row.bankAccountId, userId: auth.userId })
    ctx.effects.checks.push({ type: 'withdrawalWindow' })
  }

  /* 6f. A dispute's history is append-only for the customer. */
  if (entity === 'disputes' && prior) {
    const before = asArray(prior.messages)
    const after = Array.isArray(row.messages) ? row.messages : before
    const intact = before.length <= after.length
      && before.every((m, idx) => stable(m) === stable(after[idx]))
    if (!intact) throw locked('Earlier messages on a ticket cannot be changed', 'history_locked')
  }

  /* 6g0. FB-040: the seller's answer to a cleared price is theirs to give, once. */
  if (entity === 'lots' && prior && ['accepted', 'rejected'].includes(op.row.sellerDecision)
      && ['sold', 'sta'].includes(prior.status) && !prior.seller_decision) {
    row = { ...row, sellerDecision: op.row.sellerDecision }
  }

  /* 6g. A lot's commercial terms freeze after the first inspection step. */
  if (entity === 'lots' && prior) {
    const editable = ['pending_inspection', 'inspected'].includes(prior.status)
      && !prior.catalogue_id && Number(prior.bid_count ?? 0) === 0
    if (!editable) {
      const changed = changedColumns(entity, row, prior, [...LOT_TERMS, 'yard', 'hazardous', 'description'])
      if (changed.length) throw locked(`This lot is already in the pipeline; ${changed.join(', ')} can no longer be changed`, 'lot_locked')
    } else if (prior.status === 'inspected') {
      const changed = changedColumns(entity, row, prior, LOT_TERMS)
      if (changed.length) throw locked('This lot has been inspected; its terms can no longer be changed', 'lot_locked')
    }
  }

  return { ...op, row }
}

/* ------------------------------- staff rules -------------------------------- */

function staffRules(ctx, op, prior, entity) {
  const { auth, effects } = ctx
  let row = op.row

  if (entity === 'lots') {
    /* FB-070: nobody forges the bid state through this path. A void flow posts
       the recomputed leader in the same batch as the voided bid; that is the one
       exception. */
    const mayRecompute = prior && ctx.voidedLots.has(prior.id)
    if (!mayRecompute) row = dropColumns(entity, row, ['current_rate', 'leading_bidder_id', 'bid_count', 'result_h1_rate'])
    if (!prior) row = dropColumns(entity, row, ['current_rate', 'leading_bidder_id', 'bid_count', 'result_h1_rate'])

    if (prior) {
      const past = LOT_FINAL.has(prior.status) || Number(prior.bid_count ?? 0) > 0
      if (past) {
        const changed = changedColumns(entity, row, prior, LOT_TERMS)
        if (changed.length) throw locked(`This lot is live or has bids; ${changed.join(', ')} can no longer be changed. Relist instead.`, 'lot_locked')
      }
      /* The lot's seller never changes after submission. */
      row = { ...row, sellerId: prior.seller_id }
    }
  }

  if (entity === 'catalogues' && prior) {
    const from = CATALOGUE_RANK[prior.status] ?? 0
    const to = row.status === undefined ? from : (CATALOGUE_RANK[row.status] ?? from)
    if (to < from) throw locked(`A ${prior.status} catalogue cannot go back to ${row.status}`, 'catalogue_locked')
    if (prior.status === 'live' || prior.status === 'closed') {
      const changed = changedColumns(entity, row, prior, CATALOGUE_TERMS_LIVE)
      if (changed.length) throw locked(`This auction is ${prior.status}; ${changed.join(', ')} can no longer be changed`, 'catalogue_locked')
    }
    effects.checks.push({ type: 'publishGate', catalogue: prior, row })
  }

  if (entity === 'ceoApprovals') row = approvalRules(ctx, row, prior)

  if (MAKER_CHECKER[entity] && prior) row = makerChecker(ctx, entity, row, prior)
  else if (MAKER_CHECKER[entity] && !prior && entity !== 'ceoApprovals') row = makerCheckerOnInsert(ctx, entity, row)

  if (entity === 'withdrawalRequests' && prior) {
    /* Second signature on large withdrawals: the processor is not the reviewer. */
    effects.checks.push({ type: 'withdrawalSecondSignature', row, prior, actor: auth.userId })
    if (row.status === 'processed') row = { ...row, processedBy: auth.userId }
    if (row.status === 'under_review') row = { ...row, reviewedBy: auth.userId }
  }

  if (entity === 'users') row = userRules(ctx, row, prior)

  if (entity === 'inspectionReports') {
    if (auth.role === 'field_exec') {
      effects.checks.push({ type: 'inspectorAssigned', row, actor: auth.userId })
      row = { ...row, inspectorId: auth.userId }
    }
  }

  return { ...op, row }
}

function approvalRules(ctx, row, prior) {
  const { auth, effects } = ctx
  if (!prior) {
    /* A request always starts pending and in the requester's own name. */
    return {
      ...dropColumns('ceoApprovals', row, APPROVAL_DECISION_COLS),
      status: 'pending', requestedBy: auth.userId, requestedAt: new Date().toISOString(),
    }
  }
  const isDecision = changedColumns('ceoApprovals', row, prior, APPROVAL_DECISION_COLS)
  const answering = prior.status === 'info_requested' && row.status === 'pending' && prior.requested_by === auth.userId
  if (answering) return dropColumns('ceoApprovals', row, ['decided_by', 'decided_at', 'decision_note'])
  if (isDecision.length) {
    effects.checks.push({ type: 'signer', actor: auth.userId, role: auth.role, requestedBy: prior.requested_by })
    if (APPROVAL_DECIDED.has(row.status) && !APPROVAL_DECIDED.has(prior.status)) {
      row = { ...row, decidedBy: auth.userId, decidedAt: new Date().toISOString() }
      effects.audit.push({ actorId: auth.userId, action: `ceo.${row.status}`, target: prior.id,
        detail: `${prior.kind} ${prior.summary ?? ''}`.slice(0, 500), severity: 'warning' })
    }
  }
  /* Requests are immutable apart from the decision fields. Once a decision is being
     made or has been made, what was asked cannot be rewritten: publishGate trusts
     an approved row's kind, ref and amount, so re-pointing one would reuse a real
     approval for a different catalogue. The columns are dropped, not refused, so a
     client that re-posts the whole row keeps working. */
  if (isDecision.length || APPROVAL_DECIDED.has(prior.status)) {
    return dropColumns('ceoApprovals', row, APPROVAL_REQUEST_COLS)
  }
  return row
}

/** A row inserted already in a decided state (a forfeiture created as `applied`)
 *  is a raise and a decision in one step. Below the threshold that is the owner's
 *  documented policy; at or above it the same two-person rule applies as to an
 *  update, so skipping the "pending" state cannot skip the second person. */
function makerCheckerOnInsert(ctx, entity, row) {
  const rule = MAKER_CHECKER[entity]
  if (!rule.decided.includes(row.status)) return row
  ctx.effects.checks.push({ type: 'makerChecker', rule, prior: { amount: row.amount }, actor: ctx.auth.userId })
  return { ...row, [camel(rule.decider)]: ctx.auth.userId, [camel(rule.at)]: new Date().toISOString() }
}

function makerChecker(ctx, entity, row, prior) {
  const rule = MAKER_CHECKER[entity]
  if (entity === 'ceoApprovals') return row // handled in approvalRules
  const statusChanged = row.status !== undefined && row.status !== prior.status
  if (statusChanged && rule.decided.includes(row.status)) {
    if (prior[rule.requester] === ctx.auth.userId) {
      ctx.effects.checks.push({ type: 'makerChecker', rule, prior, actor: ctx.auth.userId })
    }
    row = { ...row, [camel(rule.decider)]: ctx.auth.userId, [camel(rule.at)]: new Date().toISOString() }
  }
  return row
}

function userRules(ctx, row, prior) {
  const { auth, effects } = ctx
  const PRIVILEGED = new Set(['sub_admin', 'super_admin', 'ceo'])
  const isSuper = auth.role === 'super_admin'
  const targetId = row.id

  if (row.role !== undefined && (!prior || row.role !== prior.role)) {
    if (!ROLES.includes(row.role) || ANONYMOUS_ROLES.includes(row.role)) {
      throw invalidValue('That is not a role an account can hold')
    }
    if (prior && targetId === auth.userId) throw deny('You cannot change your own role', 'forbidden_self')
    if (!isSuper && (PRIVILEGED.has(row.role) || (prior && PRIVILEGED.has(prior.role)))) {
      throw deny('Only a Super Admin can grant or change that role')
    }
    if (prior) {
      effects.bumpTokens.add(prior.id)
      effects.audit.push({ actorId: auth.userId, action: 'user.role_change', target: prior.id,
        detail: `${prior.role} -> ${row.role}`, severity: 'critical' })
    }
  } else if (prior && PRIVILEGED.has(prior.role) && !isSuper && prior.id !== auth.userId) {
    /* A Sub Admin cannot suspend or demote the CEO or a Super Admin. */
    const touchesAccess = changedColumns('users', row, prior, ['status', 'standing', 'kyc_status', 'seller_verified'])
    if (touchesAccess.length) throw deny('Only a Super Admin can change the access of that account')
  }
  if (!prior && row.role !== undefined && PRIVILEGED.has(row.role) && !isSuper) {
    throw deny('Only a Super Admin can create that kind of account')
  }
  if (prior && changedColumns('users', row, prior, ['status']).length) {
    effects.bumpTokens.add(prior.id)
    effects.audit.push({ actorId: auth.userId, action: 'user.status_change', target: prior.id,
      detail: `${prior.status} -> ${row.accountStatus ?? row.status}`, severity: 'warning' })
  }
  return row
}

/* ------------------------------ special entities ---------------------------- */

function authorizeAudit(ctx, op, prior, kind) {
  /* FB-016: the actor is whoever is signed in, the time is the server's, and a
     row can never be edited or removed. */
  if (kind === 'delete') throw deny('The audit trail cannot be deleted')
  if (prior) throw deny('The audit trail cannot be edited')
  const row = op.row
  const severity = ['info', 'warning', 'critical'].includes(row.severity) ? row.severity : 'info'
  return {
    ...op,
    row: {
      id: row.id,
      actorId: ctx.auth.userId,
      at: new Date().toISOString(),
      action: String(row.action ?? '').slice(0, 96),
      target: row.target == null ? null : String(row.target).slice(0, 191),
      detail: row.detail == null ? null : String(row.detail).slice(0, 4000),
      severity: ctx.staff ? severity : (severity === 'critical' ? 'warning' : severity),
    },
  }
}

function authorizeCustomerNotification(ctx, op, prior, kind) {
  const { auth, effects } = ctx
  const row = op.row
  const own = row.userId === auth.userId
  if (prior) {
    /* Updating (marking read) is allowed only for the caller's own rows. A
       broadcast row (no owner) is shared, so a customer cannot flip it. */
    if (prior.user_id !== auth.userId) {
      effects.dropped.push({ entity: 'notifications', reason: 'not_yours' })
      return null
    }
    if (kind === 'delete') return { ...op, row: { id: row.id } }
    return { ...op, row: { id: row.id, read: row.read, userId: auth.userId } }
  }
  if (kind === 'delete') { effects.dropped.push({ entity: 'notifications', reason: 'not_found' }); return null }
  if (own) return { ...op, row: cleanNotification(row) }

  /* A notification for somebody else: allowed only for a staff recipient, only
     alongside the record that explains it, only for the roles that handle that
     record, and only up to a cap. Anything else is dropped, not rejected, so a
     legitimate action is never lost to a stray notification. */
  const recipient = row.userId ? ctx.recipients.get(row.userId) : null
  const roles = new Set([...ctx.entities].flatMap((e) => FANOUT_ROLES[e] ?? []))
  const ok = recipient && recipient.status === 'active' && roles.has(recipient.role)
    && ctx.foreignNotifications < MAX_FOREIGN_NOTIFICATIONS
  if (!ok) { effects.dropped.push({ entity: 'notifications', reason: 'recipient_not_allowed' }); return null }
  ctx.foreignNotifications += 1
  return { ...op, row: cleanNotification(row) }
}

async function loadRecipients(ops, auth) {
  const ids = [...new Set(ops
    .filter((o) => o?.entity === 'notifications' && typeof o.row?.userId === 'string' && o.row.userId !== auth.userId)
    .map((o) => o.row.userId))].slice(0, 200)
  const map = new Map()
  if (!ids.length) return map
  const [rows] = await pool.query(
    `SELECT id, role, status FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
  for (const r of rows) map.set(r.id, r)
  return map
}

const cleanNotification = (row) => ({
  id: row.id, userId: row.userId,
  kind: NOTIFICATION_KINDS.has(row.kind) ? row.kind : 'system',
  title: String(row.title ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 191),
  body: String(row.body ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 1000),
  at: new Date().toISOString(), read: false,
  href: typeof row.href === 'string' && /^\/[A-Za-z0-9/_\-.?=&#]*$/.test(row.href) ? row.href : null,
})

/** A field executive files an inspection, and filing it moves the lot out of the
 *  inspection queue. That is the only change to a lot they may make: the status
 *  and the link to their report, on a lot in a catalogue assigned to them. */
const FIELD_OPEN_STATUSES = ['pending_inspection', 'flagged', 'rejected']
const FIELD_RESULT_STATUSES = ['inspected', 'flagged', 'rejected']
function authorizeFieldLotUpdate(ctx, op, prior, kind) {
  const { auth, effects } = ctx
  if (kind === 'delete' || !prior) throw deny('Your role cannot change lots')
  if (!FIELD_OPEN_STATUSES.includes(prior.status)) {
    throw locked('This lot is not waiting for inspection', 'lot_locked')
  }
  if (!FIELD_RESULT_STATUSES.includes(op.row.status)) {
    throw deny('An inspection can only mark a lot inspected, flagged or rejected', 'forbidden')
  }
  effects.checks.push({ type: 'inspectorAssigned', row: { lotId: prior.id }, actor: auth.userId })
  return { ...op, row: onlyFields(op.row, ['id', 'status', 'inspectionReportId']) }
}

function authorizeSelfProfile(ctx, op, prior, kind) {
  const { auth, effects } = ctx
  if (kind === 'delete') throw deny('Accounts cannot be deleted')
  const row = op.row
  if (!prior || row.id !== auth.userId) throw deny('You can only update your own profile')
  const allowed = onlyFields(row, ['id', ...SELF_PROFILE_FIELDS])
  /* KYC: a customer may submit (pending) from none or rejected; nothing else. */
  if (row.kycStatus === 'pending' && ['none', 'rejected'].includes(prior.kyc_status)) {
    /* FB-009: a submission needs a well-formed GSTIN, the PAN inside it, and the
       documents - not just a status flip. */
    const gstin = normalizeId(row.gstin ?? prior.gstin)
    const gstinIssue = gstinProblem(gstin)
    if (gstinIssue) throw invalidField(gstinIssue, 'invalid_gstin')
    const pan = normalizeId(row.pan ?? prior.pan ?? panOfGstin(gstin))
    const panIssue = panProblem(pan) ?? gstinPanMismatch(gstin, pan)
    if (panIssue) throw invalidField(panIssue, 'invalid_pan')
    allowed.gstin = gstin
    allowed.pan = pan
    effects.checks.push({ type: 'kycDocuments', userId: auth.userId, gstin })
    allowed.kycStatus = 'pending'
    effects.audit.push({ actorId: auth.userId, action: 'kyc.submit', target: auth.userId,
      detail: 'KYC submitted for review', severity: 'info' })
  }
  return { ...op, row: allowed }
}

function authorizeDelete(ctx, op, prior, entity) {
  const { auth, staff, effects } = ctx
  if (!staff) {
    if (!CUSTOMER_DELETABLE.has(entity)) throw deny(`${label(entity)} cannot be deleted`)
    const own = OWNERSHIP[entity]
    if (prior && prior[own.column] !== auth.userId) throw deny(`That ${label(entity, true)} is not yours`)
    if (!prior) {
      /* Composite-key rows: scope the delete to the caller. */
      const field = camel(own.column)
      return { ...op, row: { ...op.row, [field]: auth.userId } }
    }
    return op
  }
  if (NO_DELETE.has(entity)) throw deny(`${label(entity)} cannot be deleted`)
  if (entity === 'lots') {
    if (!prior || prior.status !== 'pending_inspection' || prior.catalogue_id || Number(prior.bid_count ?? 0) > 0) {
      throw locked('Only an uncatalogued, un-inspected lot can be deleted', 'lot_locked')
    }
  }
  if (entity === 'catalogues') {
    if (!prior || prior.status !== 'draft') throw locked('Only a draft catalogue can be deleted', 'catalogue_locked')
  }
  effects.audit.push({ actorId: auth.userId, action: 'record.delete', target: `${entity}:${rowKey(entity, op.row) ?? ''}`,
    detail: `${label(entity, true)} deleted`, severity: 'warning' })
  return op
}

/* ---------------------- checks that need the database ----------------------- */

/**
 * Cross-row checks that need a query (ownership of a referenced account, the
 * signer, the assigned inspector, the publish gate). Run by applyMutations
 * inside the transaction, after the ops are authorised and before they are
 * applied, so they see the same rows the writes will.
 */
export async function runChecks(conn, checks, effects) {
  const cfg = { ...DEFAULT_FINANCE_CONFIG, ...((await readSetting('financeConfig', conn)) ?? {}) }
  for (const c of checks ?? []) {
    if (c.type === 'ownBankAccount') {
      if (!c.id) throw deny('Choose a verified payout account', 'bank_account_required')
      const [[acc]] = await conn.query('SELECT user_id FROM bank_accounts WHERE id = ?', [c.id])
      if (!acc || acc.user_id !== c.userId) throw deny('That payout account is not yours', 'bank_account_not_yours')
    } else if (c.type === 'withdrawalWindow') {
      /* Payouts are processed in a fixed IST window (set by an administrator).
         The web app already stops a request outside it; this makes the server
         agree. With no window configured there is nothing to enforce. */
      const window = await readSetting('withdrawalWindow', conn)
      if (window && !withinWithdrawalWindow(window, Date.now())) {
        throw deny('Withdrawals can only be requested during the processing window', 'outside_withdrawal_window')
      }
    } else if (c.type === 'autoBid') {
      assertValidRate(c.maxRate)
      const [[lot]] = await conn.query(
        `SELECT id, status, catalogue_id, seller_id, start_rate, increment, current_rate, pre_bid_emd, ends_at
           FROM lots WHERE id = ?`, [c.lotId ?? ''])
      const [[cat]] = lot
        ? await conn.query('SELECT id, status, type, seller_id, emd_required FROM catalogues WHERE id = ?', [lot.catalogue_id])
        : [[null]]
      if (!lot || !cat || lot.status !== 'live' || cat.status !== 'live') throw locked('Auto-bidding is only available on a live lot', 'lot_not_live')
      if (cat.type === 'tender') throw locked('Sealed tenders take one offer; there is nothing to auto-bid', 'tender_no_autobid')
      await assertEligibleBidder(conn, { bidderId: c.userId, lot, cat })
      const floor = lot.current_rate === null ? Number(lot.start_rate) : Number(lot.current_rate) + Number(lot.increment)
      if (Number(c.maxRate) < floor) {
        throw invalidField(`Your maximum must be at least the next minimum bid (${floor})`, 'autobid_below_minimum')
      }
    } else if (c.type === 'kycDocuments') {
      const [docs] = await conn.query(
        `SELECT DISTINCT alt_text FROM uploads
          WHERE kind = 'kyc' AND entity_type = 'user' AND entity_id = ? AND uploaded_by = ? AND deleted_at IS NULL`,
        [c.userId, c.userId])
      if (c.gstin) {
        /* One GSTIN, one verified-or-pending firm: a second account cannot ride on it. */
        const [[dup]] = await conn.query(
          `SELECT id FROM users WHERE gstin = ? AND id <> ? AND kyc_status IN ('pending', 'verified') LIMIT 1`,
          [c.gstin, c.userId])
        if (dup) throw invalidField('That GSTIN is already registered to another account', 'gstin_in_use')
      }
      const have = new Set(docs.map((d) => d.alt_text))
      const missing = KYC_DOCUMENTS.filter((k) => !have.has(k))
      if (missing.length) {
        throw invalidField(`Upload your ${missing.join(', ')} document${missing.length > 1 ? 's' : ''} before submitting`, 'kyc_documents_missing')
      }
    } else if (c.type === 'sellerVerified') {
      const [[u]] = await conn.query('SELECT seller_verified, status FROM users WHERE id = ?', [c.userId])
      if (!u || !u.seller_verified || u.status !== 'active') {
        throw deny('Your seller account has not been verified yet, so you cannot list lots', 'seller_not_verified')
      }
    } else if (c.type === 'signer') {
      if (c.role !== 'ceo' && c.role !== 'super_admin') {
        const delegation = await readSetting('ceoDelegation', conn)
        const today = new Date().toISOString().slice(0, 10)
        if (!delegation || delegation.toUserId !== c.actor || delegation.until < today) {
          throw deny('Only the CEO, or the person they delegated to, can sign this', 'not_a_signer')
        }
      }
      if (c.requestedBy === c.actor) throw deny('You cannot sign your own request', 'maker_checker')
    } else if (c.type === 'inspectorAssigned') {
      const [[lot]] = await conn.query('SELECT catalogue_id FROM lots WHERE id = ?', [c.row.lotId ?? ''])
      const [[cat]] = lot?.catalogue_id
        ? await conn.query('SELECT assigned_field_exec_id FROM catalogues WHERE id = ?', [lot.catalogue_id])
        : [[null]]
      if (!cat || cat.assigned_field_exec_id !== c.actor) {
        throw deny('That lot is not on a catalogue assigned to you', 'not_assigned')
      }
    } else if (c.type === 'withdrawalSecondSignature') {
      const amount = Number(c.prior.amount)
      if (c.row.status === 'processed' && c.prior.status !== 'processed' && amount >= cfg.withdrawalSecondSignatureFrom
          && c.prior.reviewed_by && c.prior.reviewed_by === c.actor) {
        throw deny('A withdrawal this large needs a second Finance user to process it', 'maker_checker')
      }
    } else if (c.type === 'makerChecker') {
      const limit = cfg[c.rule.threshold]
      if (limit !== undefined && Number(c.prior.amount) >= limit) {
        throw deny('A request this large must be decided by someone other than the person who raised it', 'maker_checker')
      }
    } else if (c.type === 'publishGate') {
      const wasPublished = ['upcoming', 'live', 'closed'].includes(c.catalogue.status)
      const nowPublished = ['upcoming', 'live'].includes(c.row.status)
      if (!wasPublished && nowPublished) {
        /* D6: buyers need time to fund EMD before bidding opens. Short notice is
           allowed only where no EMD is required at all. */
        const hours = c.catalogue.min_notice_hours ?? cfg.minNoticeHours
        const [[needs]] = await conn.query('SELECT COUNT(*) AS n FROM lots WHERE catalogue_id = ? AND pre_bid_emd > 0', [c.catalogue.id])
        if (hours > 0 && Number(needs.n) > 0 && c.catalogue.emd_required !== 0) {
          const starts = new Date(c.row.startsAt ?? c.catalogue.starts_at).getTime()
          if (starts - Date.now() < hours * 3_600_000) {
            throw locked(`Bidding must start at least ${hours} hours after publication so buyers can fund EMD`, 'notice_too_short')
          }
        }
        const [[v]] = await conn.query(
          'SELECT COALESCE(SUM(reserve_rate * indicative_qty), 0) AS total FROM lots WHERE catalogue_id = ?',
          [c.catalogue.id])
        if (Number(v.total) >= cfg.ceoPublishValueFrom) {
          const [[ok]] = await conn.query(
            `SELECT 1 AS ok FROM ceo_approvals WHERE kind = 'auction_publish' AND ref_id = ? AND status = 'approved' LIMIT 1`,
            [c.catalogue.id])
          if (!ok) throw locked('This auction needs the CEO\'s signature before it can be published', 'ceo_signature_required')
        }
      }
    }
  }
  return effects
}

/* ------------------------------- internals ------------------------------- */

const READ_ALL = new Set([
  'lots', 'catalogues', 'deliveryOrders', 'bankAccounts', 'depositClaims', 'withdrawalRequests', 'disputes',
  'ceoApprovals', 'users', 'refundRequests', 'emdForfeitures', 'commissionSettlements', 'notifications',
  'emdExemptionRequests', 'inspectionSlots', 'bids',
])

/** Fetch the current version of every row a batch touches, keyed entity:id. */
async function loadExisting(ops) {
  const byEntity = new Map()
  for (const op of ops) {
    const entity = op?.entity
    if (!ENTITIES[entity]) continue
    const key = rowKey(entity, op.row)
    if (!key) continue
    if (!byEntity.has(entity)) byEntity.set(entity, new Set())
    byEntity.get(entity).add(key)
  }

  const found = new Map()
  for (const [entity, keys] of byEntity) {
    const spec = ENTITIES[entity]
    const own = OWNERSHIP[entity]
    const cols = READ_ALL.has(entity) ? '*' : ['id', ...(own ? [own.column] : [])].join(', ')
    const ids = [...keys]
    for (let i = 0; i < ids.length; i += 200) {
      const slice = ids.slice(i, i + 200)
      const [rows] = await pool.query(
        `SELECT ${cols} FROM ${spec.table} WHERE id IN (${slice.map(() => '?').join(', ')})`, slice)
      for (const r of rows) found.set(`${entity}:${r.id}`, r)
    }
  }
  return found
}

const rowKey = (entity, row) => {
  const spec = ENTITIES[entity]
  if (!spec || !row) return null
  const id = spec.key.length === 1 && spec.key[0] === 'id' ? row.id ?? null : null
  return typeof id === 'string' && id.length <= 64 ? id : null
}

/** FB-024: reject malformed values before they reach SQL. */
function validateRow(entity, row) {
  const spec = ENTITIES[entity]
  for (const [field, value] of Object.entries(row)) {
    const def = fieldSpec(spec, field)
    if (!def || value === undefined || value === null) continue
    const type = def[1]
    if (type === 'json') {
      if (JSON.stringify(value).length > 200_000) throw invalidValue(`${field} is too large`)
      continue
    }
    if (type === 'bool') {
      if (typeof value !== 'boolean' && value !== 0 && value !== 1) throw invalidValue(`${field} must be true or false`)
      continue
    }
    if (type === 'datetime') {
      if (typeof value !== 'string' && typeof value !== 'number') throw invalidValue(`${field} must be a date`)
      if (Number.isNaN(new Date(value).getTime())) throw invalidValue(`${field} is not a valid date`)
      continue
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || Math.abs(value) >= 1e15) throw invalidValue(`${field} is out of range`)
    } else if (typeof value === 'string') {
      if (value.length > 20_000) throw invalidValue(`${field} is too long`)
    } else if (typeof value !== 'boolean') {
      throw invalidValue(`${field} must be a single value`)
    }
  }
  if (row.id !== undefined && (typeof row.id !== 'string' || row.id.length === 0 || row.id.length > 64)) {
    throw invalidValue('id must be text of at most 64 characters')
  }
}

/** Remove the camelCase fields that map to any of `columns`. */
function dropColumns(entity, row, columns) {
  const spec = ENTITIES[entity]
  const banned = new Set(columns)
  const out = {}
  for (const [field, value] of Object.entries(row ?? {})) {
    const col = fieldSpec(spec, field)?.[0] ?? field
    if (banned.has(col)) continue
    out[field] = value
  }
  return out
}

/** Keep only the named camelCase fields. */
function onlyFields(row, fields) {
  const keep = new Set(fields)
  const out = {}
  for (const [k, v] of Object.entries(row ?? {})) if (keep.has(k)) out[k] = v
  return out
}

/** Columns in `columns` whose incoming value differs from the stored row. A
 *  field the client did not send is not a change. */
function changedColumns(entity, row, prior, columns) {
  const spec = ENTITIES[entity]
  const wanted = new Set(columns)
  const changed = []
  for (const [field, def] of Object.entries(spec.fields)) {
    const col = def[0]
    if (!wanted.has(col) || !(field in row) || row[field] === undefined) continue
    const incoming = toColumns(entity, { [field]: row[field] })[col]
    if (comparable(incoming) !== comparable(prior[col])) changed.push(field)
  }
  return changed
}

function comparable(v) {
  if (v === undefined || v === null) return 'null'
  if (v instanceof Date) return `d:${v.getTime()}`
  if (typeof v === 'boolean') return v ? '1' : '0'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'string') {
    if (/^-?\d+(\.\d+)?$/.test(v)) return String(Number(v))
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(v)) return `d:${Date.parse(`${v.replace(' ', 'T')}Z`)}`
    if (v.startsWith('{') || v.startsWith('[')) { try { return stable(JSON.parse(v)) } catch { /* plain text */ } }
    return v
  }
  return stable(v)
}

function stable(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
}

const asArray = (v) => {
  if (Array.isArray(v)) return v
  if (typeof v === 'string') { try { const p = JSON.parse(v); return Array.isArray(p) ? p : [] } catch { return [] } }
  return []
}

const camel = (column) => column.replace(/_([a-z])/g, (_, c) => c.toUpperCase())

/** A readable name for an error message — "delivery orders", not "deliveryOrders". */
function label(entity, singular = false) {
  const words = entity.replace(/([A-Z])/g, ' $1').toLowerCase().trim()
  return singular ? words.replace(/s$/, '') : words
}
