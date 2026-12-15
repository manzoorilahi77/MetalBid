/* Domain components shared across Home, Browse and role pages. */
import { Link } from 'react-router-dom'
import { Download, Layers, Lock, MapPin, Star } from 'lucide-react'
import type { Catalogue } from '../types'
import { useStore, catalogueUiStatus, isCatalogueEmdLocked, isCatalogueShortlisted } from '../store/store'
import { inrCompact, relTime } from '../lib/format'
import { emdDeadlineMs, emdDeadlineSoon, emdOpensAtMs, emdWindowClosed, emdWindowNotOpen } from '../lib/emd'
import { categoryImageUrl } from '../data/categoryImages'
import { useNow } from '../lib/useTick'
import { useGuestGate } from './GuestGate'
import { Button, Chip, Countdown, PhotoThumb, StatusChip, cx } from './ui'

/** Marketplace catalogue card — Home rail + Browse grid. Pass `showBuyerActions`
 *  to add the Browse & Shortlist footer (watchlist star, PDF, view details) —
 *  opt-in so Home/Browse's guest- and role-neutral cards, which render this
 *  same component, are unaffected. `hideShortlist` drops the star for the public
 *  site, where nobody has a shortlist to add to. Browse & Shortlist only ever shortlists
 *  whole catalogues — lot-level shortlisting happens later, inside the EMD
 *  flow (see pages/buyer/ShortlistCatalogue.tsx). */
export function CatalogueCard({ cat, className, showBuyerActions, hideShortlist }: { cat: Catalogue; className?: string; showBuyerActions?: boolean; hideShortlist?: boolean }) {
  const now = useNow()
  const me = useStore((s) => s.currentUser)
  const lots = useStore((s) => s.lots)
  const users = useStore((s) => s.users)
  const watchlist = useStore((s) => s.watchlist)
  const selections = useStore((s) => s.selections)
  const toggleWatchlist = useStore((s) => s.toggleWatchlist)
  const pushToast = useStore((s) => s.pushToast)
  const guest = useGuestGate()
  const catLots = lots.filter((l) => l.catalogueId === cat.id)
  const seller = users.find((u) => u.id === cat.sellerId)
  const ui = catalogueUiStatus(cat, now, catLots)
  const emdFrom = catLots.length ? Math.min(...catLots.map((l) => l.preBidEmd)) : 0
  const emdTo = catLots.length ? Math.max(...catLots.map((l) => l.preBidEmd)) : 0
  const covers = catLots.slice(0, 3).flatMap((l) => l.photos.slice(0, 1).map((p) => ({ photo: p, category: l.category })))
  const shortlisted = isCatalogueShortlisted({ watchlist }, me?.id, cat.id)
  // EMD funded on ANY lot, or the funding deadline passed without full funding —
  // both freeze the star read-only (mirrors the store's toggleWatchlist
  // guard) so a missed catalogue stays visible instead of being unshortlisted
  // away. Deadline-passed fires for upcoming AND live catalogues now — going
  // live never un-misses a deadline that already passed.
  const fundedLocked = shortlisted && isCatalogueEmdLocked({ selections, lots }, me?.id, cat.id)
  const deadlinePassed = emdWindowClosed(cat, now)
  const emdLocked = shortlisted && (fundedLocked || deadlinePassed)
  // EMD hasn't opened yet — nothing to shortlist against, so the star stays
  // locked the same way it does once the deadline's passed (mirrors the
  // store's toggleWatchlist guard).
  const notOpen = emdWindowNotOpen(cat, now)
  const isTender = cat.type === 'tender'
  // A tender is shortlisted while it is open too: offers and EMD happen once it is live.
  const starVisible = ui === 'upcoming' || (isTender && (ui === 'live' || ui === 'closing'))

  return (
    <div className={cx('card card-hover flex flex-col min-w-[290px] overflow-hidden',
      isTender && 'border-steel/50 bg-steel-soft/30 ring-1 ring-steel/15',
      showBuyerActions && shortlisted && 'border-ember/40 bg-ember-soft/10 ring-1 ring-ember/15',
      className)}>
      {isTender && (
        <div className="flex items-center gap-2 bg-steel text-white px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em]">
          <Lock size={13} /> Sealed tender
          <span className="ml-auto normal-case tracking-normal font-medium text-white/85">One offer per lot · no live bidding</span>
        </div>
      )}
      <Link to={`/catalogue/${cat.id}`} className="p-4 flex flex-col gap-3 flex-1 focus-visible:outline-2 focus-visible:outline-ember">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <StatusChip status={ui} className="font-bold!" />
            {showBuyerActions && !isTender && <Chip tone="neutral" className="font-bold!">Forward</Chip>}
          </div>
          {ui === 'live' || ui === 'closing'
            ? <Countdown endsAt={cat.endsAt} prefix="auction ends" size="sm" className="font-bold!" />
            : ui === 'upcoming'
              ? (notOpen
                ? <Chip tone="neutral" className="num font-bold!">EMD starts {relTime(new Date(emdOpensAtMs(cat)).toISOString(), now)}</Chip>
                : emdWindowClosed(cat, now)
                  ? <Chip tone="steel" className="num font-bold!">auction starts {relTime(cat.startsAt, now)}</Chip>
                  : (
                    <Chip tone={emdDeadlineSoon(cat, now) ? 'warning' : 'steel'} className="num font-bold!">
                      EMD ends {relTime(new Date(emdDeadlineMs(cat)).toISOString(), now)}
                    </Chip>
                  ))
              : <span className="text-xs text-ink-faint font-bold">Closed</span>}
        </div>
        <div className="flex gap-1.5">
          {covers.map((c, i) => <PhotoThumb key={i} hue={c.photo.hue} category={c.category} className="h-20 flex-1" />)}
        </div>
        <div>
          <div className="text-xs num font-bold text-ember">{cat.code}</div>
          <div className="font-display font-bold leading-snug line-clamp-2 mt-0.5">{cat.title}</div>
          <div className="text-xs text-ink-muted mt-1 line-clamp-1 font-bold">{seller?.firm}</div>
        </div>
        <div className="mt-auto pt-2 border-t border-line flex items-center justify-between text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1 font-bold"><Layers size={12} /> {catLots.length} lots</span>
          <span className="inline-flex items-center gap-1 font-bold"><MapPin size={12} /> {cat.region}</span>
          <span className="num font-bold text-ink">EMD from {inrCompact(emdFrom)}</span>
        </div>
        {showBuyerActions && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-ink-faint">
            <span className="num font-bold">EMD {inrCompact(emdFrom)}–{inrCompact(emdTo)}</span>
          </div>
        )}
      </Link>

      {showBuyerActions && (
        <div className="flex items-center gap-1 px-3 pb-3 pt-1 border-t border-line">
          {/* A guest sees the star on every card, whatever the auction's state:
              it is the action they came to try, and pressing it is how they find
              out what a subscription is for. */}
          {hideShortlist ? null : guest.isGuest ? (
            <button
              onClick={() => guest.block('shortlist')}
              aria-label="Shortlist this catalogue"
              title="Subscribe to shortlist this catalogue"
              className="p-2 rounded-lg text-ink-faint hover:text-ember hover:bg-surface-2 transition-colors"
            >
              <Star size={16} />
            </button>
          ) : starVisible && (
            <button
              onClick={() => { if (!emdLocked && !notOpen) toggleWatchlist(cat.id) }}
              disabled={emdLocked || notOpen}
              aria-label={shortlisted ? 'Remove from watchlist' : 'Add to watchlist'}
              aria-pressed={shortlisted}
              title={notOpen
                ? `EMD funding opens ${relTime(new Date(emdOpensAtMs(cat)).toISOString(), now)}`
                : fundedLocked
                  ? 'EMD already paid on a lot — this catalogue stays shortlisted until it closes'
                  : deadlinePassed
                    ? 'EMD deadline passed — this catalogue is read only'
                    : 'Watchlist this catalogue'}
              className={cx('p-2 rounded-lg transition-colors', shortlisted ? 'text-ember' : 'text-ink-faint hover:text-ink hover:bg-surface-2',
                'disabled:opacity-70 disabled:pointer-events-none')}
            >
              {emdLocked || notOpen ? <Lock size={16} /> : <Star size={16} fill={shortlisted ? 'currentColor' : 'none'} />}
            </button>
          )}
          <Button size="sm" variant="ghost" className="font-bold!"
            onClick={() => pushToast({ kind: 'info', title: 'Catalogue PDF downloading', body: `${cat.code} Catalogue & Annexure.pdf (demo)` })}>
            <Download size={14} /> PDF
          </Button>
          <Link to={`/catalogue/${cat.id}`} className="ml-auto">
            <Button size="sm" variant="ghost" className="font-bold!">View details</Button>
          </Link>
        </div>
      )}
    </div>
  )
}

/* Lives in data/categoryMeta so the store can seed Master data from the same
   list without importing a component module. Re-exported here because every
   existing caller imports it from this file. */
export { CATEGORY_META } from '../data/categoryMeta'
import { CATEGORY_META } from '../data/categoryMeta'

export function CategoryTile({ category }: { category: (typeof CATEGORY_META)[number] }) {
  const lots = useStore((s) => s.lots)
  const count = lots.filter((l) => l.category === category.key && l.catalogueId).length
  return (
    <Link to={`/browse?category=${category.key}`}
      className="card card-hover p-4 flex items-center gap-3">
      <img src={categoryImageUrl(category.key, category.hue)} alt="" loading="lazy"
        className="size-10 rounded-xl shrink-0 object-cover" />
      <span>
        <span className="block font-semibold text-sm leading-tight">{category.label}</span>
        <span className="num block text-xs text-ink-faint mt-0.5">{count} lots</span>
      </span>
    </Link>
  )
}
