/* "Sealed tenders open now" — buyer-home shortcut into every live tender.

   A forward auction has the header "Bid Now" button. A tender has no bidding
   room and can stay open for hours or days, so it gets its own spot on the home
   page for as long as it is live: one card per open tender, soonest-closing
   first, with the buyer's progress (offers sent, EMD funded) and a single button
   into the tender page where amounts are entered and EMD is paid. */
import { Link } from 'react-router-dom'
import { ArrowRight, Lock } from 'lucide-react'
import { Button, Chip, Countdown, StatusChip, cx } from '../../components/ui'
import { useStore, catalogueUiStatus, selectionSummary } from '../../store/store'
import { useNow } from '../../lib/useTick'

const URGENT_MS = 60 * 60_000

export function LiveTendersSection({ buyerId }: { buyerId: string }) {
  const catalogues = useStore((s) => s.catalogues)
  const lots = useStore((s) => s.lots)
  const bids = useStore((s) => s.bids)
  const users = useStore((s) => s.users)
  const selections = useStore((s) => s.selections)
  const now = useNow()

  const tenders = catalogues
    .filter((c) => c.type === 'tender' && c.status === 'live' && Date.parse(c.endsAt) > now)
    .sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt))

  if (tenders.length === 0) return null

  return (
    <section className="mt-8" aria-labelledby="live-tenders-heading">
      <div className="flex items-center gap-2 mb-3">
        <Lock size={16} className="text-steel" />
        <h2 id="live-tenders-heading" className="font-display text-lg font-bold">Sealed tenders open now</h2>
        <Chip tone="ember" pulse>{tenders.length} live</Chip>
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
        {tenders.map((cat) => {
          const catLots = lots.filter((l) => l.catalogueId === cat.id)
          const offered = catLots.filter((l) =>
            bids.some((b) => b.lotId === l.id && b.bidderId === buyerId && b.status === 'valid' && b.type === 'tender')).length
          const funded = selectionSummary({ selections, lots }, buyerId, cat.id).fundedLotIds.length
          const seller = users.find((u) => u.id === cat.sellerId)?.firm || 'Seller'
          const urgent = Date.parse(cat.endsAt) - now < URGENT_MS
          const allOffered = catLots.length > 0 && offered === catLots.length

          return (
            <div key={cat.id} className={cx('card p-4 flex flex-col gap-3 border-l-4', urgent ? 'border-l-danger' : 'border-l-steel')}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="flex items-center gap-2">
                  <span className="num text-sm font-bold text-ember">{cat.code}</span>
                  <StatusChip status={catalogueUiStatus(cat, now, catLots)} />
                </span>
                <Countdown endsAt={cat.endsAt} prefix="closes in" size="sm" />
              </div>
              <div>
                <div className="font-display font-bold leading-snug line-clamp-2">{cat.title}</div>
                <div className="text-xs text-ink-muted mt-1 truncate">{seller} · {cat.region}</div>
              </div>
              <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-xs text-ink-muted">
                <span><b className="num text-ink font-semibold">{catLots.length}</b> lots</span>
                <span><b className="num text-ink font-semibold">{funded}</b> EMD funded</span>
                <span><b className="num text-ink font-semibold">{offered}</b> offer{offered === 1 ? '' : 's'} sent</span>
              </div>
              <Link to={`/buyer/shortlist/${cat.id}`} className="mt-auto">
                <Button size="sm" variant={allOffered ? 'secondary' : 'primary'} className="w-full">
                  {allOffered ? 'View my offers' : offered > 0 ? 'Make more offers' : 'Make offer'} <ArrowRight size={14} />
                </Button>
              </Link>
            </div>
          )
        })}
      </div>
    </section>
  )
}
