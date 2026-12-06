/* The Finance audit pack as rows (FB-059).

   Pure on purpose: the page gathers the figures it already shows and hands them
   here, so the file can only ever contain what the screen contains, and a test
   can prove it without a browser. Every audit-trail field is treated as possibly
   missing — rows written by the server can have a null target or detail, which is
   what used to crash the export. */
import { fmtDateTime } from './format'
import type { CsvValue } from './csv'

export interface AuditPackBooks {
  commissionEarned: number
  buyerPremium: number
  listingFees: number
  income: number
  costLines: { label: string; amount: number }[]
  costs: number
  netProfit: number
  emdHeld: number
  walletBalances: number
  outstandingBuyerPayments: number
  commissionOwed: number
  inTransit: number
  refundsDue: number
  gstCollected: number
  tcsCollected: number
}

export interface AuditPackEvent {
  at: string | null
  actorId: string | null
  action: string | null
  target: string | null
  detail: string | null
  severity: string | null
}

export interface AuditPackInput {
  periodLabel: string
  generatedAt: string
  books: AuditPackBooks
  gstPct: number
  tcsPct: number
  flow: { deposits: number; buyerPayments: number; withdrawals: number; refunds: number; forfeited: number }
  documentsIssued: number
  controls: {
    unmatchedLines: number
    openBreaks: number
    sameUserWithdrawals: number
    depositsCredited: number
    depositsRejected: number
  }
  /** Already limited to the period. */
  events: readonly AuditPackEvent[]
  actorName: (actorId: string) => string | undefined
}

export const AUDIT_PACK_EVENT_LIMIT = 500

export function buildAuditPackRows(input: AuditPackInput): CsvValue[][] {
  const { books, flow, controls } = input
  return [
    ['ferroBid — audit pack'],
    ['Period', input.periodLabel],
    ['Generated', input.generatedAt],
    [],
    ['PROFIT & LOSS'],
    ['Seller commission (confirmed)', books.commissionEarned],
    ['Buyer premium', books.buyerPremium],
    ['Listing fees', books.listingFees],
    ['Total income', books.income],
    ...books.costLines.map((c): CsvValue[] => [c.label, c.amount]),
    ['Total costs', books.costs],
    ['Net profit', books.netProfit],
    [],
    ['POSITION AS AT PERIOD END'],
    ['EMD held (customer money)', books.emdHeld],
    ['Wallet balances held', books.walletBalances],
    ['Owed by buyers', books.outstandingBuyerPayments],
    ['Commission owed', books.commissionOwed],
    ['Withdrawals in transit', books.inTransit],
    ['Refunds due', books.refundsDue],
    [],
    ['FLOW'],
    ['Deposits credited', flow.deposits],
    ['Buyer payments received', flow.buyerPayments],
    ['Withdrawals paid', flow.withdrawals],
    ['Refunds paid', flow.refunds],
    ['EMD forfeited', flow.forfeited],
    [],
    ['TAX'],
    [`GST collected @ ${input.gstPct}%`, books.gstCollected],
    [`TCS collected @ ${input.tcsPct}%`, books.tcsCollected],
    ['Documents issued', input.documentsIssued],
    [],
    ['CONTROLS'],
    ['Statement lines unmatched', controls.unmatchedLines],
    ['Statement breaks open', controls.openBreaks],
    ['Withdrawals reviewed and released by the same user', controls.sameUserWithdrawals],
    ['Deposits credited', controls.depositsCredited],
    ['Deposits rejected', controls.depositsRejected],
    [],
    ['AUDIT EVENTS IN PERIOD'],
    ['At', 'Actor', 'Action', 'Target', 'Severity', 'Detail'],
    ...input.events.slice(0, AUDIT_PACK_EVENT_LIMIT).map((e): CsvValue[] => [
      e.at ? fmtDateTime(e.at) : '',
      (e.actorId && input.actorName(e.actorId)) || e.actorId || '',
      e.action ?? '',
      e.target ?? '',
      e.severity ?? '',
      e.detail ?? '',
    ]),
  ]
}
