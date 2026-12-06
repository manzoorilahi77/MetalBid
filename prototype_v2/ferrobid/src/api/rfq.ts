/* Buyer requirements (RFQ) - client side of server/src/api/rfq.mjs. */
import { apiGet, apiPost, apiDelete } from './client'

export interface RfqBuyer { bidderId: string | null; id?: string; firm?: string; name?: string }
export interface Requirement {
  id: string; reference: string; title: string; metal: string; category: string | null; grade: string | null
  quantity: number; uom: string; deliveryLocation: string; requiredBy: string | null; targetRate: number | null
  notes: string | null; status: 'open' | 'awarded' | 'closed' | 'cancelled' | 'expired'
  quoteDeadline: string; createdAt: string; closedAt: string | null; closeReason: string | null
  buyer: RfqBuyer; quoteCount?: number; awardedQuoteId: string | null; myQuoteId: string | null
}
export interface Quote {
  id: string; rfqId: string; rate: number; availableQty: number; leadTimeDays: number | null; note: string | null
  status: 'submitted' | 'withdrawn' | 'accepted' | 'rejected'; createdAt: string; updatedAt: string
  seller: { id: string; firm?: string; name?: string }
}
export interface RfqInput {
  title: string; metal: string; category?: string; grade?: string; quantity: number; uom: string
  deliveryLocation: string; requiredBy?: string; targetRate?: number; notes?: string; quoteWithinDays: number
}
export interface QuoteInput { rate: number; availableQty: number; leadTimeDays?: number; note?: string }

export const listRfqs = () => apiGet<{ requirements: Requirement[]; quotes: Quote[] }>('/api/rfqs')
export const createRfq = (input: RfqInput) => apiPost<{ id: string; reference: string }>('/api/rfqs', input)
export const submitQuote = (rfqId: string, input: QuoteInput) => apiPost<{ id: string }>(`/api/rfqs/${encodeURIComponent(rfqId)}/quotes`, input)
export const withdrawQuote = (rfqId: string) => apiDelete(`/api/rfqs/${encodeURIComponent(rfqId)}/quotes`)
export const acceptQuote = (rfqId: string, quoteId: string) => apiPost(`/api/rfqs/${encodeURIComponent(rfqId)}/accept`, { quoteId })
export const closeRfq = (rfqId: string, reason?: string) => apiPost(`/api/rfqs/${encodeURIComponent(rfqId)}/close`, { reason })
