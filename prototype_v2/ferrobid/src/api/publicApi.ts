/* ---------------------------------------------------------------------------
   Public (signed-out) endpoints: enquiries, grievances, contact details.

   These persist real records that reach staff (D9, D10). Nothing here invents a
   name, number or address: contact details come from the platform setting an
   administrator fills in, and are null until they do.
--------------------------------------------------------------------------- */
import { apiGet, apiPost, ApiError } from './client'

export interface PublicContact {
  grievanceOfficer: { name: string; email: string; phone: string; address: string } | null
  supportEmail: string | null
  supportPhone: string | null
  registeredAddress: string | null
}

export interface Outcome<T = unknown> { ok: boolean; error?: string; data?: T }

const fail = (err: unknown, fallback: string): Outcome<never> => ({
  ok: false,
  error: err instanceof ApiError
    ? (err.status === 0 ? 'Cannot reach the server. Check your connection and try again.' : err.message)
    : fallback,
})

export interface EnquiryInput {
  kind: 'contact' | 'membership'
  name: string; email: string; phone?: string; company?: string
  interest?: 'buyer' | 'seller' | 'other'
  message: string
  /** A honeypot: a real visitor never fills this in. */
  website?: string
}

export async function submitEnquiry(input: EnquiryInput): Promise<Outcome<{ reference: string }>> {
  try { return { ok: true, data: await apiPost<{ reference: string }>('/api/enquiries', input) } }
  catch (err) { return fail(err, 'Could not send your enquiry') }
}

export interface GrievanceInput {
  name: string; email: string; phone?: string
  category: 'bidding' | 'payment' | 'account' | 'privacy' | 'content' | 'other'
  subject: string; message: string; relatedRef?: string
  website?: string
}

export async function submitGrievance(input: GrievanceInput): Promise<Outcome<{ reference: string }>> {
  try { return { ok: true, data: await apiPost<{ reference: string }>('/api/grievances', input) } }
  catch (err) { return fail(err, 'Could not record your grievance') }
}

export interface GrievanceStatus {
  reference: string
  status: 'open' | 'in_review' | 'resolved' | 'closed'
  category: string
  subject: string
  createdAt: string
  updates: { at: string; text: string }[]
}

export async function trackGrievance(reference: string, email: string): Promise<Outcome<GrievanceStatus>> {
  try {
    const q = new URLSearchParams({ ref: reference.trim(), email: email.trim() })
    return { ok: true, data: await apiGet<GrievanceStatus>(`/api/grievances/track?${q}`) }
  } catch (err) { return fail(err, 'Could not look that up') }
}

export async function getPublicContact(): Promise<PublicContact> {
  try { return await apiGet<PublicContact>('/api/public/contact') }
  catch { return { grievanceOfficer: null, supportEmail: null, supportPhone: null, registeredAddress: null } }
}
