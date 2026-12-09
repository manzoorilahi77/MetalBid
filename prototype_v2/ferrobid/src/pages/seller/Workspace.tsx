/* Seller workspace — overview of my catalogues, pipeline and live action. */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUpRight, BadgeCheck, FileCheck2, Gavel, ShieldAlert, TrendingUp } from 'lucide-react'
import { Page } from '../../layout/Chrome'
import { Button, Chip, Countdown, EmptyState, Modal, PageHeader, Stat, StatusChip } from '../../components/ui'
import { catalogueUiStatus, useStore } from '../../store/store'
import { inr, inrCompact, num, relTime } from '../../lib/format'
import { useNow } from '../../lib/useTick'

export default function SellerWorkspace() {
  const now = useNow()
  const nav = useNavigate()
  const [gateOpen, setGateOpen] = useState(false)
  const me = useStore((s) => s.currentUser)
  // Same definition CreateLot uses to decide whether a seller may submit lots.
  const isVerified = !!me && (me.sellerVerified || me.kycStatus === 'verified')
  const catalogues = useStore((s) => s.catalogues)
  const lots = useStore((s) => s.lots)
  const bids = useStore((s) => s.bids)
  const users = useStore((s) => s.users)
  // Sellers never see a bidder's real name/firm — only their permanent Bidder ID.
  const mask = (bidderId: string): string => {
    const code = users.find((u) => u.id === bidderId)?.bidderId
    return code ? `Bidder ${code}` : 'Bidder —'
  }

  const myCats = catalogues.filter((c) => c.sellerId === me?.id)
  const myLots = lots.filter((l) => myCats.some((c) => c.id === l.catalogueId))
  const liveCats = myCats.filter((c) => c.status === 'live')
  const liveLots = myLots.filter((l) => l.status === 'live')
  const myBids = bids.filter((b) => b.status === 'valid' && liveLots.some((l) => l.id === b.lotId))
  const bidsToday = myBids.filter((b) => now - Date.parse(b.at) < 24 * 3600_000)

  const best = liveLots
    .filter((l) => l.currentRate != null)
    .map((l) => ({ l, uplift: ((l.currentRate! - l.startRate) / l.startRate) * 100 }))
    .sort((a, b) => b.uplift - a.uplift)[0]
  const expected = liveLots.reduce((s, l) => s + (l.currentRate ?? l.startRate) * l.indicativeQty, 0)

  /* My own uncatalogued lots — scoped by the lot's own sellerId, the same way
     My lots reads them. Filtering on `catalogueId === null` alone counted every
     seller's pipeline into this seller's snapshot, so the tallies here
     disagreed with the list the "Open my lots & batches" link leads to. */
  const pipeline = lots.filter((l) => !l.catalogueId && l.sellerId === me?.id)
  const pipeCount = (st: string) => pipeline.filter((l) => l.status === st).length

  const recent = [...myBids].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 8)

  /* Seller verification is a one-time step, so it isn't a permanent menu tab —
     this card is the only door into the wizard, and it states where the
     account actually stands rather than just linking off. */
  const verification = me?.sellerVerified
    ? {
        icon: <BadgeCheck size={20} />,
        accent: 'border-l-success', badge: 'bg-success-soft text-success',
        title: 'Seller verification complete',
        body: `${me.firm ?? 'Your firm'} is KYC-verified. Your lots can go in front of buyers.`,
        cta: 'View my verification',
      }
    : me?.kycStatus === 'pending'
      ? {
          icon: <FileCheck2 size={20} />,
          accent: 'border-l-steel', badge: 'bg-steel-soft text-steel-strong',
          title: 'Seller verification under review',
          body: 'Operations is checking your GSTIN, PAN and bank details. You’ll hear back within 1 business day.',
          cta: 'Track my verification',
        }
      : {
          icon: <ShieldAlert size={20} />,
          accent: 'border-l-ember', badge: 'bg-ember-soft text-ember-strong',
          title: 'Complete your seller verification',
          body: me?.kycStatus === 'rejected'
            ? 'Your last submission needs corrections. Re-submit your firm details to start selling.'
            : 'We verify every seller before their material is auctioned. Submit your firm details once — it takes about 5 minutes.',
          cta: 'Start verification',
        }

  return (
    <Page>
      <PageHeader
        title={<>Namaste, {me?.name.split(' ')[0] ?? 'Seller'}{me?.sellerId && <Chip tone="steel" className="num ml-2 align-middle text-xs">{me.sellerId}</Chip>}</>}
        sub={`${me?.firm ?? 'Your firm'} · lots are inspected & catalogued by the ferroBid ops team before auction.`}
        actions={isVerified
          ? <Link to="/seller/create-lot"><button className="h-10 px-4 rounded-xl bg-ember text-white text-sm font-semibold hover:bg-ember-strong">+ Create lot</button></Link>
          : <button onClick={() => setGateOpen(true)} className="h-10 px-4 rounded-xl bg-ember text-white text-sm font-semibold hover:bg-ember-strong">+ Create lot</button>}
      />

      {/* unverified sellers can't create lots — send them to verification instead */}
      <Modal open={gateOpen} onClose={() => setGateOpen(false)} title="Complete your seller verification to create a lot">
        <p className="text-sm text-ink-muted">
          {me?.kycStatus === 'pending'
            ? 'Your verification is still under review. You can create lots as soon as Operations approves it — track its progress on the verification page.'
            : 'We verify every seller before their material goes in front of buyers. Submit your firm details to start creating lots.'}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setGateOpen(false)}>Not now</Button>
          <Button onClick={() => { setGateOpen(false); nav('/seller/verification') }}>
            {me?.kycStatus === 'pending' ? 'Track verification' : 'Go to seller verification'}
          </Button>
        </div>
      </Modal>

      {/* seller verification — reached from here, not from the header */}
      <Link
        to="/seller/verification"
        className={`card card-hover p-5 mb-6 flex items-start gap-4 border-l-4 ${verification.accent}`}
      >
        <span className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${verification.badge}`}>
          {verification.icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-display font-bold leading-snug">{verification.title}</div>
          <p className="text-sm text-ink-muted mt-1">{verification.body}</p>
        </div>
        <span className="text-sm font-semibold text-steel hover:underline inline-flex items-center gap-1 shrink-0 self-center">
          {verification.cta} <ArrowUpRight size={14} />
        </span>
      </Link>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Live lots" value={num(liveLots.length)} sub={`across ${liveCats.length} live catalogue${liveCats.length === 1 ? '' : 's'}`} tone="ember" />
        <Stat label="Bids in last 24h" value={num(bidsToday.length)} sub={`${num(myBids.length)} bids total on live lots`} />
        <Stat label="Best uplift" value={best ? `+${best.uplift.toFixed(1)}%` : '—'} sub={best ? `${best.l.lotNo} · ${best.l.grade}` : 'no bids yet'} tone="success" />
        <Stat label="Expected realisation" value={inrCompact(expected)} sub="current H1 × indicative qty" />
      </div>

      {/* live catalogues */}
      <h2 className="text-lg font-bold mt-10 mb-3">My catalogues</h2>
      {myCats.length === 0 && <EmptyState title="No catalogues yet" body="Submit lots — our team catalogues them and assigns a field executive, then inspects and approves them ahead of auction." />}
      <div className="grid md:grid-cols-2 gap-4">
        {myCats.map((c) => {
          const cl = lots.filter((l) => l.catalogueId === c.id)
          const cBids = bids.filter((b) => b.status === 'valid' && cl.some((l) => l.id === b.lotId))
          const ui = catalogueUiStatus(c, now, cl)
          return (
            <div key={c.id} className="card card-hover p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusChip status={ui} />
                  <span className="num text-xs font-bold text-ember">{c.code}</span>
                </div>
                {(ui === 'live' || ui === 'closing') && <Countdown endsAt={c.endsAt} size="sm" />}
              </div>
              <div className="font-display font-bold mt-2 leading-snug">{c.title}</div>
              <div className="num text-sm text-ink-muted mt-2 flex flex-wrap gap-x-5 gap-y-1">
                <span>{cl.length} lots</span>
                <span><Gavel size={12} className="inline mr-1" />{cBids.length} bids</span>
                <span><TrendingUp size={12} className="inline mr-1" />{cl.filter((l) => l.currentRate != null).length} with activity</span>
              </div>
              <div className="mt-4 flex gap-2">
                <Link to="/seller/monitor" className="text-sm font-semibold text-steel hover:underline inline-flex items-center gap-1">
                  Live monitor <ArrowUpRight size={14} />
                </Link>
                <Link to={`/catalogue/${c.id}`} className="text-sm font-semibold text-ink-muted hover:text-ink ml-auto">View as buyer</Link>
              </div>
            </div>
          )
        })}
      </div>

      {/* [&>*]:min-w-0 — a grid item defaults to min-width:auto, so these two
          cards were sized by their widest no-wrap content (the bidder rows)
          rather than by the column, and overhung the screen on a phone. */}
      <div className="grid lg:grid-cols-2 gap-4 mt-10 [&>*]:min-w-0">
        {/* pipeline snapshot */}
        <div className="card p-5">
          <h2 className="text-lg font-bold mb-3">Pipeline snapshot</h2>
          <p className="text-xs text-ink-faint mb-3">Uncatalogued lots handled by ferroBid ops — next up: cataloguing & field-exec assignment, then inspection → approval.</p>
          <div className="flex flex-wrap gap-2">
            <Chip tone="steel" className="num h-8 px-3">Pending inspection · {pipeCount('pending_inspection')}</Chip>
            <Chip tone="steel" className="num h-8 px-3">Inspected · {pipeCount('inspected')}</Chip>
            <Chip tone="success" className="num h-8 px-3">Approved · {pipeCount('approved')}</Chip>
            <Chip tone="warning" className="num h-8 px-3">Flagged · {pipeCount('flagged')}</Chip>
            <Chip tone="danger" className="num h-8 px-3">Rejected · {pipeCount('rejected')}</Chip>
          </div>
          <Link to="/seller/lots" className="inline-block mt-4 text-sm font-semibold text-steel hover:underline">Open my lots & batches →</Link>
        </div>

        {/* recent activity */}
        <div className="card p-5">
          <h2 className="text-lg font-bold mb-3">Recent bid activity</h2>
          {recent.length === 0 && <p className="text-sm text-ink-faint">No bids yet on your live lots.</p>}
          <div className="divide-y divide-line">
            {recent.map((b) => {
              const l = lots.find((x) => x.id === b.lotId)!
              return (
                <div key={b.id} className="py-2.5 flex items-center gap-3 text-sm">
                  <span className="font-semibold">{mask(b.bidderId)}</span>
                  {/* min-w-0 or the truncating cell keeps its content width and
                      pushes the row past a phone's viewport instead of eliding. */}
                  <span className="text-ink-muted truncate flex-1 min-w-0">bid on <b className="num text-ink">{l.lotNo}</b> {l.grade}</span>
                  <span className="num font-bold">{inr(b.rate)}<span className="text-ink-faint font-medium">/{l.uom}</span></span>
                  <span className="text-xs text-ink-faint num w-16 text-right">{relTime(b.at, now)}</span>
                </div>
              )
            })}
          </div>
          <p className="text-[11px] text-ink-faint mt-3">Bidder identities are masked for sellers.</p>
        </div>
      </div>
    </Page>
  )
}
