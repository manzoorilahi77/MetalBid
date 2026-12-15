/* ---------------------------------------------------------------------------
   Offline demo only (`npm run dev:demo`).

   Store-level collections that no mock JSON carries and that start empty in
   the store: cancellation requests, STA referrals, result confirmations,
   testimonials, password resets and Sub Admin action reviews. Left empty they
   make the Auction Manager, Super Admin, Sub Admin and Content screens open on
   "nothing here yet". These rows fill them for the client demo.

   Returns empty arrays outside the demo build, so the real app, the Node
   scripts and the characterization tests are unchanged.
--------------------------------------------------------------------------- */
import type {
  ActionReview, CancellationRequest, PasswordReset, ResultConfirmation, StaReferral, Testimonial,
} from '../types'
import type { SeedData } from './seed'

const DAY = 86_400_000
const ago = (days: number, hour = 11): string => {
  const d = new Date(Date.now() - days * DAY)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

export interface DemoStoreExtras {
  cancellationRequests: CancellationRequest[]
  staReferrals: StaReferral[]
  resultConfirmations: ResultConfirmation[]
  testimonials: Testimonial[]
  passwordResets: PasswordReset[]
  actionReviews: ActionReview[]
}

const EMPTY: DemoStoreExtras = {
  cancellationRequests: [], staReferrals: [], resultConfirmations: [],
  testimonials: [], passwordResets: [], actionReviews: [],
}

const isDemoBuild = (): boolean =>
  import.meta.env?.VITE_LOCAL_SEED === '1' && import.meta.env?.MODE !== 'test'

const AUCTION = 'u-auction-3'
const SUB = 'u-sub-2'
const SUPER = 'u-super-1'

function confirmationFor(seed: SeedData, catalogueId: string, byId: string, at: string): ResultConfirmation | null {
  const catLots = seed.lots.filter((l) => l.catalogueId === catalogueId)
  if (catLots.length === 0) return null
  const sold = catLots.filter((l) => l.status === 'sold')
  return {
    catalogueId,
    confirmedBy: byId,
    confirmedAt: at,
    lotsSold: sold.length,
    lotsUnsold: catLots.filter((l) => l.status === 'unsold').length,
    realisation: sold.reduce((sum, l) => sum + (l.resultH1Rate ?? l.currentRate ?? 0) * l.indicativeQty, 0),
  }
}

export function buildDemoStoreExtras(seed: SeedData): DemoStoreExtras {
  if (!isDemoBuild()) return EMPTY
  const has = {
    cat: (id: string) => seed.catalogues.some((c) => c.id === id),
    lot: (id: string) => seed.lots.some((l) => l.id === id),
    user: (id: string) => seed.users.some((u) => u.id === id),
  }

  const cancellationRequests = ([
    { id: 'cxl-demo-1', catalogueId: 'cat-4', reason: 'Seller reported the yard is closed for the week; lots cannot be shown to bidders.', requestedBy: AUCTION, requestedAt: ago(0, 8), status: 'pending' },
    { id: 'cxl-demo-2', catalogueId: 'cat-5', reason: 'Duplicate listing of the same material under another catalogue.', requestedBy: SUB, requestedAt: ago(6, 10), status: 'rejected', decidedBy: SUPER, decidedAt: ago(5, 9), decisionNote: 'Both catalogues are distinct lots; keep this one scheduled.' },
  ] as CancellationRequest[]).filter((r) => has.cat(r.catalogueId))

  const staReferrals: StaReferral[] = [
    { id: 'sta-demo-1', lotId: 'lot-073', catalogueId: 'cat-6', note: 'H1 is within 8% of reserve; seller is open to a counter. Referring for a commercial call.', referredBy: AUCTION, referredAt: ago(2, 12) },
    { id: 'sta-demo-2', lotId: 'lot-075', catalogueId: 'cat-6', note: 'Only two bidders; H1 well below market for this grade.', referredBy: AUCTION, referredAt: ago(2, 12) },
    { id: 'sta-demo-3', lotId: 'lot-085', catalogueId: 'cat-7', note: 'Below reserve by 0.9%. Seller has accepted such gaps before.', referredBy: AUCTION, referredAt: ago(1, 9) },
  ].filter((r) => has.lot(r.lotId))

  const resultConfirmations = ['cat-47', 'cat-48']
    .map((id, i) => confirmationFor(seed, id, AUCTION, ago(2 + i * 4, 15)))
    .filter((r): r is ResultConfirmation => r !== null)

  const testimonials: Testimonial[] = [
    { id: 'tst-demo-1', userId: 'u-buyer-9', role: 'buyer', quote: 'Bidding is transparent and the EMD is released on time. Lifting coordination was smooth.', rating: 5, status: 'approved', submittedAt: ago(20), moderatedBy: SUB, moderatedAt: ago(19) },
    { id: 'tst-demo-2', userId: 'u-seller-8', role: 'seller', quote: 'We moved a full yard of mixed scrap in one auction. Settlement came through within the week.', rating: 5, status: 'pending', submittedAt: ago(2) },
    { id: 'tst-demo-3', userId: 'u-buyer-2', role: 'buyer', quote: 'Good platform, but the inspection photos could load faster.', rating: 3, status: 'pending', submittedAt: ago(1) },
    { id: 'tst-demo-4', userId: 'u-buyer-3', role: 'buyer', quote: 'Best prices in the market, guaranteed!!! Visit my site for more.', status: 'rejected', submittedAt: ago(9), moderatedBy: SUB, moderatedAt: ago(8), moderationNote: 'Promotional content; not a customer experience.' },
  ].filter((t) => has.user(t.userId)) as Testimonial[]

  const passwordResets = ([
    { id: 'pwr-demo-1', userId: 'u-buyer-3', mode: 'auto', password: 'Temp@4821', at: ago(0, 7), byId: SUPER, consumed: false },
    { id: 'pwr-demo-2', userId: 'u-seller-4', mode: 'manual', password: 'Temp@7730', at: ago(5, 10), byId: SUPER, consumed: true },
  ] as PasswordReset[]).filter((p) => has.user(p.userId))

  const actionReviews: ActionReview[] = [
    { id: 'arv-demo-1', eventId: 'aud-demo-3', verdict: 'confirmed', note: 'Bid pattern checked against the bidder log; flag stands.', at: ago(1, 14), byId: SUB },
    { id: 'arv-demo-2', eventId: 'aud-demo-7', verdict: 'questioned', note: 'Two bidders share an office address. Asking Super Admin to review.', at: ago(3, 16), byId: SUB, escalatedTo: 'super_admin' },
    { id: 'arv-demo-3', eventId: 'aud-demo-6', verdict: 'confirmed', note: 'PAN mismatch verified from the uploaded document.', at: ago(3, 9), byId: SUB },
  ]

  return { cancellationRequests, staReferrals, resultConfirmations, testimonials, passwordResets, actionReviews }
}
