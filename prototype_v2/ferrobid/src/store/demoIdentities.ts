/* ---------------------------------------------------------------------------
   Offline demo only (`npm run dev:demo`).

   The demo role accounts (ROLE_DEMO_USER) are deliberately clean — a fresh
   wallet and nothing else — which is right for QA but leaves a client demo with
   empty Buyer, Seller and Field Executive screens. The mock JSON already holds
   a fully worked history for the accounts those roles used before the clean
   environment: shortlists, bids, delivery orders, listed lots, inspections.

   This hands that history to the demo accounts by rewriting the old id to the
   new one across every seed collection. The JSON on disk is untouched, so
   `db:seed` and the Node scripts still see the clean environment; this runs
   only when the browser bundle is built with VITE_LOCAL_SEED=1.
--------------------------------------------------------------------------- */
import type { SeedData } from './seed'
import type { AuditEvent, Bid, BankAccount, DemandDraft, DepositClaim, Dispute, User, WithdrawalRequest } from '../types'

/** Worked-history account -> the demo account that takes it over. */
export const DEMO_HISTORY_HANDOVER: Record<string, string> = {
  'u-buyer-1': 'u-buyer-9',
  'u-seller-2': 'u-seller-8',
  'u-field-1': 'u-field-3',
}

const rewrite = <T>(value: T, from: string, to: string): T => {
  if (value === from) return to as unknown as T
  if (Array.isArray(value)) return value.map((v) => rewrite(v, from, to)) as unknown as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = rewrite(v, from, to)
    return out as T
  }
  return value
}

/* ------------------------------- demo extras --------------------------------
   The mock JSON has no deposits, withdrawals, bank accounts or sub-admin activity
   at all, so the SmartPay wallet tabs, Finance's deposit / withdrawal queues, the
   seller's support page and the Sub Admin's "My activity" all open empty. These
   rows fill that gap for the client demo. Offline demo build only — the JSON on
   disk and the real database are untouched. */

const DAY = 86_400_000
const ago = (days: number, hour = 11): string => {
  const d = new Date(Date.now() - days * DAY)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

const BUYER = 'u-buyer-9'
const SELLER = 'u-seller-8'
const SUB = 'u-sub-2'
const FIN = 'u-fin-3'

const demoBankAccounts = (): BankAccount[] => [
  { id: 'ba-demo-1', userId: BUYER, bankName: 'HDFC Bank', ifsc: 'HDFC0000060', accountHolderName: 'Shafwan', last4: '4821', accountNumberMasked: '•••• •••• 4821', status: 'verified', createdAt: ago(60) },
  { id: 'ba-demo-2', userId: BUYER, bankName: 'ICICI Bank', ifsc: 'ICIC0000004', accountHolderName: 'Shafwan', last4: '7390', accountNumberMasked: '•••• •••• 7390', status: 'pending', createdAt: ago(2) },
  { id: 'ba-demo-3', userId: SELLER, bankName: 'State Bank of India', ifsc: 'SBIN0001234', accountHolderName: 'Aneeq', last4: '5512', accountNumberMasked: '•••• •••• 5512', status: 'verified', createdAt: ago(75) },
  { id: 'ba-demo-4', userId: 'u-buyer-2', bankName: 'Axis Bank', ifsc: 'UTIB0000123', accountHolderName: 'Kavitha Rao', last4: '9034', accountNumberMasked: '•••• •••• 9034', status: 'verified', createdAt: ago(40) },
  { id: 'ba-demo-5', userId: 'u-buyer-3', bankName: 'Kotak Mahindra Bank', ifsc: 'KKBK0000456', accountHolderName: 'Imran Shaikh', last4: '2267', accountNumberMasked: '•••• •••• 2267', status: 'pending', createdAt: ago(1) },
]

const demoDepositClaims = (): DepositClaim[] => [
  { id: 'dep-demo-1', userId: BUYER, amount: 1000000, utr: 'UTR2610180001', transferDate: ago(48).slice(0, 10), proofFilename: 'neft-receipt-1.pdf', status: 'approved', createdAt: ago(48), decidedAt: ago(47), decidedBy: FIN },
  { id: 'dep-demo-2', userId: BUYER, amount: 650000, utr: 'UTR2611050042', transferDate: ago(25).slice(0, 10), proofFilename: 'rtgs-confirmation.pdf', status: 'approved', createdAt: ago(25), decidedAt: ago(24), decidedBy: FIN },
  { id: 'dep-demo-3', userId: BUYER, amount: 500000, utr: 'UTR2612070118', transferDate: ago(1).slice(0, 10), proofFilename: 'upi-screenshot.png', status: 'submitted', createdAt: ago(1) },
  { id: 'dep-demo-4', userId: BUYER, amount: 200000, utr: 'UTR2611120077', transferDate: ago(18).slice(0, 10), status: 'rejected', rejectionReason: 'UTR not found in the bank statement. Please re-submit with the correct reference.', createdAt: ago(18), decidedAt: ago(17), decidedBy: FIN },
  { id: 'dep-demo-5', userId: 'u-buyer-2', amount: 1500000, utr: 'UTR2612060203', transferDate: ago(2).slice(0, 10), proofFilename: 'neft-axis.pdf', status: 'submitted', createdAt: ago(2) },
  { id: 'dep-demo-6', userId: 'u-buyer-3', amount: 800000, utr: 'UTR2612050311', transferDate: ago(3).slice(0, 10), proofFilename: 'imps-kotak.pdf', status: 'submitted', createdAt: ago(3) },
  { id: 'dep-demo-7', userId: 'u-buyer-4', amount: 2500000, utr: 'UTR2611280045', transferDate: ago(10).slice(0, 10), proofFilename: 'rtgs-jindal.pdf', status: 'approved', createdAt: ago(10), decidedAt: ago(9), decidedBy: FIN },
  { id: 'dep-demo-8', userId: 'u-buyer-5', amount: 300000, utr: 'UTR2611300090', transferDate: ago(8).slice(0, 10), status: 'rejected', rejectionReason: 'Amount on the proof does not match the amount claimed.', createdAt: ago(8), decidedAt: ago(7), decidedBy: FIN },
]

const demoWithdrawals = (): WithdrawalRequest[] => [
  { id: 'wd-demo-1', userId: BUYER, amount: 250000, bankAccountId: 'ba-demo-1', ref: 'WD2611150001', status: 'processed', requestedAt: ago(22), decidedAt: ago(20), reviewedBy: 'u-fin-1', reviewedAt: ago(21), processedBy: FIN },
  { id: 'wd-demo-2', userId: BUYER, amount: 150000, bankAccountId: 'ba-demo-1', ref: 'WD2612040002', status: 'under_review', requestedAt: ago(3), reviewedBy: 'u-fin-1', reviewedAt: ago(2) },
  { id: 'wd-demo-3', userId: BUYER, amount: 75000, bankAccountId: 'ba-demo-1', ref: 'WD2612070003', status: 'requested', requestedAt: ago(1) },
  { id: 'wd-demo-4', userId: SELLER, amount: 480000, bankAccountId: 'ba-demo-3', ref: 'WD2611200004', status: 'processed', requestedAt: ago(17), decidedAt: ago(15), reviewedBy: 'u-fin-1', reviewedAt: ago(16), processedBy: FIN },
  { id: 'wd-demo-5', userId: SELLER, amount: 125000, bankAccountId: 'ba-demo-3', ref: 'WD2612050005', status: 'requested', requestedAt: ago(2) },
  { id: 'wd-demo-6', userId: 'u-buyer-2', amount: 400000, bankAccountId: 'ba-demo-4', ref: 'WD2612010006', status: 'under_review', requestedAt: ago(6), reviewedBy: 'u-fin-1', reviewedAt: ago(5) },
  { id: 'wd-demo-8', userId: 'u-buyer-5', amount: 60000, bankAccountId: 'ba-demo-4', ref: 'WD2612080008', status: 'cancelled', reason: 'Cancelled by the customer before review.', requestedAt: ago(4), decidedAt: ago(4) },
  { id: 'wd-demo-7', userId: 'u-buyer-4', amount: 900000, bankAccountId: 'ba-demo-4', ref: 'WD2611250007', status: 'failed', reason: 'Beneficiary account name did not match the bank record.', requestedAt: ago(12), decidedAt: ago(11) },
]

/* One Demand Draft per delivery order sitting at `dd_issued` — the stage is in
   the JSON but the DD record itself is not, so the Settlement and Handover
   screens would show a stage with nothing behind it. */
const DD_BANKS = ['HDFC Bank', 'State Bank of India', 'ICICI Bank', 'Axis Bank']
const demoDemandDrafts = (seed: SeedData): DemandDraft[] =>
  seed.deliveryOrders
    .filter((d) => d.stage === 'dd_issued')
    .map((d, i) => ({
      id: `dd-demo-${i + 1}`, doId: d.id, ddNumber: `DD-${3391820 + i * 37}`,
      issuingBank: DD_BANKS[i % DD_BANKS.length], amount: d.paidAmount, issuedAt: d.createdAt, issuedBy: 'u-exec-1',
    }))

/* KYC states the mock users never reach: a seller waiting on verification, one
   that was turned down, and a rejected buyer — so the Sub Admin's seller
   verification queue and the seller / buyer gate screens have every state. */
const demoUsers = (): User[] => [
  { id: 'u-seller-demo-pending', name: 'Deepak Malhotra', firm: 'Malhotra Metal Traders', phone: '+91 98110 44021', email: 'deepak@malhotrametals.in', role: 'seller', kycStatus: 'pending', sellerVerified: false, standing: 'good', city: 'Ludhiana', gstin: '03AAKFM4412D1Z8', avatarHue: 30, joinedAt: ago(4), bidderId: null, sellerId: 'SDEMOP' },
  { id: 'u-seller-demo-rejected', name: 'Farid Qureshi', firm: 'Qureshi Scrap House', phone: '+91 98765 77310', email: 'farid@qureshiscrap.in', role: 'seller', kycStatus: 'rejected', sellerVerified: false, standing: 'good', city: 'Kanpur', gstin: '09AAHFQ9021K1Z2', avatarHue: 340, joinedAt: ago(12), bidderId: null, sellerId: 'SDEMOR' },
  { id: 'u-buyer-demo-rejected', name: 'Rohit Chawla', firm: 'Chawla Recyclers', phone: '+91 99880 21456', email: 'rohit@chawlarecyclers.in', role: 'buyer', kycStatus: 'rejected', sellerVerified: false, standing: 'good', city: 'Faridabad', gstin: '06AAJFC3345M1Z6', avatarHue: 120, joinedAt: ago(15), bidderId: 'BDEMOR', sellerId: null },
] as User[]

/* A voided bid on a closed lot, below the winning rate, so the bid monitors show
   the "void" state beside the valid ones without changing any result. */
const demoVoidBid = (seed: SeedData): Bid[] => {
  const lot = seed.lots.find((l) => l.status === 'sold' && l.resultH1Rate)
  const bidder = seed.users.find((u) => u.role === 'buyer' && u.id !== lot?.leadingBidderId)
  if (!lot || !bidder) return []
  return [{
    id: 'bid-demo-void-1', lotId: lot.id, catalogueId: lot.catalogueId, bidderId: bidder.id,
    rate: Math.max(1, Math.round(((lot.resultH1Rate ?? lot.currentRate ?? 1)) * 0.97)), at: lot.endsAt, type: 'manual', status: 'void',
  }]
}

const demoDisputes = (): Dispute[] => [
  {
    id: 'dsp-demo-1', userId: BUYER, subject: 'EMD not released after the lot was withdrawn', category: 'payment', status: 'in_review', createdAt: ago(5, 9), assignedToId: SUB,
    messages: [
      { from: 'user', body: 'LOT-11 in AUC-2442 was withdrawn by the seller but my EMD of ₹1,25,000 is still showing as locked.', at: ago(5, 9) },
      { from: 'support', body: 'Thanks for flagging this. We have asked Finance to confirm the release and will update you within one working day.', at: ago(5, 12) },
    ],
  },
  {
    id: 'dsp-demo-2', userId: BUYER, subject: 'Refund of excess EMD after partial award', category: 'payment', status: 'resolved', createdAt: ago(30, 9), assignedToId: SUB,
    messages: [
      { from: 'user', body: 'I was awarded 2 of 5 lots; please release the EMD held against the other three.', at: ago(30, 9) },
      { from: 'support', body: 'Confirmed. The balance EMD has been released to your wallet.', at: ago(29, 10) },
    ],
    resolution: 'Balance EMD released to the wallet.', resolvedAt: ago(29, 10), resolvedById: SUB,
  },
  {
    id: 'dsp-demo-3', userId: SELLER, subject: 'Commission invoice shows the wrong reserve price', category: 'payment', status: 'in_review', createdAt: ago(4, 10), assignedToId: SUB,
    messages: [
      { from: 'user', body: 'The commission invoice for LOT-07 uses a reserve of ₹92/kg but the lot was listed at ₹96/kg.', at: ago(4, 10) },
      { from: 'support', body: 'We are checking the listing record against the invoice and will confirm shortly.', at: ago(4, 13) },
    ],
  },
  {
    id: 'dsp-demo-4', userId: SELLER, subject: 'Buyer has not lifted material within the window', category: 'lifting', status: 'open', createdAt: ago(1, 8),
    messages: [{ from: 'user', body: 'Lot sold 9 days ago and the buyer still has not collected from the yard. Please help coordinate.', at: ago(1, 8) }],
  },
  {
    id: 'dsp-demo-5', userId: SELLER, subject: 'Inspection photos missing on a listed lot', category: 'quality', status: 'resolved', createdAt: ago(20, 9), assignedToId: SUB,
    messages: [
      { from: 'user', body: 'Photos from the field visit are not showing on LOT-03.', at: ago(20, 9) },
      { from: 'support', body: 'The photos have been re-attached to the lot.', at: ago(19, 11) },
    ],
    resolution: 'Photos re-attached.', resolvedAt: ago(19, 11), resolvedById: SUB,
  },
]

const demoAudit = (): AuditEvent[] => [
  { id: 'aud-demo-1', at: ago(0, 6), actorId: SUB, action: 'kyc.review', target: 'u-buyer-3', detail: 'Verified GSTIN and PAN for Imran Shaikh', severity: 'info' },
  { id: 'aud-demo-2', at: ago(0, 4), actorId: SUB, action: 'seller.verify', target: 'u-seller-4', detail: 'Approved seller verification for P. Nagaraj', severity: 'info' },
  { id: 'aud-demo-3', at: ago(1, 9), actorId: SUB, action: 'bid.flag', target: 'AUC-2415', detail: 'Flagged rapid bid pattern on LOT-09 for review', severity: 'warning' },
  { id: 'aud-demo-4', at: ago(1, 7), actorId: SUB, action: 'kyc.review', target: 'u-buyer-5', detail: 'Requested a cancelled cheque from Ganesh Iyer', severity: 'info' },
  { id: 'aud-demo-5', at: ago(2, 10), actorId: SUB, action: 'seller.verify', target: 'u-seller-2', detail: 'Approved seller verification for S. Banerjee', severity: 'info' },
  { id: 'aud-demo-6', at: ago(3, 5), actorId: SUB, action: 'kyc.review', target: 'u-buyer-7', detail: 'Rejected KYC: PAN name did not match the firm name', severity: 'warning' },
  { id: 'aud-demo-7', at: ago(4, 8), actorId: SUB, action: 'bid.flag', target: 'AUC-2442', detail: 'Flagged duplicate bidder pattern on LOT-02 for review', severity: 'warning' },
  { id: 'aud-demo-8', at: ago(6, 11), actorId: SUB, action: 'kyc.review', target: 'u-buyer-2', detail: 'Verified GSTIN for Kavitha Rao', severity: 'info' },
]

/** Appends the wallet, support and activity rows above to a seed that already has
 *  the worked-history handover applied. Skips any row whose owner is not in the seed. */
function applyDemoExtras(seed: SeedData): SeedData {
  const ids = new Set(seed.users.map((u) => u.id))
  const owned = <T extends { userId: string }>(rows: T[]): T[] => rows.filter((r) => ids.has(r.userId))
  return {
    ...seed,
    users: [...seed.users, ...demoUsers()],
    bids: [...seed.bids, ...demoVoidBid(seed)],
    demandDrafts: [...seed.demandDrafts, ...demoDemandDrafts(seed)],
    bankAccounts: [...seed.bankAccounts, ...owned(demoBankAccounts())],
    depositClaims: [...seed.depositClaims, ...owned(demoDepositClaims())],
    withdrawalRequests: [...seed.withdrawalRequests, ...owned(demoWithdrawals())],
    disputes: [...seed.disputes, ...owned(demoDisputes())],
    auditEvents: [...seed.auditEvents, ...(ids.has(SUB) ? demoAudit() : [])],
  }
}

/** The demo seller opens as an already-verified seller: the mock JSON carries
 *  the account as a fresh, unverified one (kyc "none"), which would land the
 *  client demo on "complete your seller verification" instead of the workspace
 *  the handed-over history belongs to. */
function verifyDemoSeller(seed: SeedData): SeedData {
  return {
    ...seed,
    users: seed.users.map((u) =>
      u.id === SELLER ? { ...u, kycStatus: 'verified', sellerVerified: true } : u,
    ),
  }
}

export function applyDemoHistory(seed: SeedData): SeedData {
  let next = verifyDemoSeller(seed)
  for (const [from, to] of Object.entries(DEMO_HISTORY_HANDOVER)) {
    const ids = new Set(next.users.map((u) => u.id))
    if (!ids.has(from) || !ids.has(to)) continue
    const { users, ...collections } = next
    /* The clean opening wallet gives way to the one carrying the history. */
    if (collections.wallets.some((w) => w.userId === from)) {
      collections.wallets = collections.wallets.filter((w) => w.userId !== to)
    }
    next = {
      users,
      ...(Object.fromEntries(
        Object.entries(collections).map(([key, rows]) => [key, rewrite(rows, from, to)]),
      ) as Omit<SeedData, 'users'>),
    }
  }
  return applyDemoExtras(next)
}
