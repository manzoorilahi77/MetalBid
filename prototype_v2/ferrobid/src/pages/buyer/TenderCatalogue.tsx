/* Sealed-tender catalogue — the buyer's working page for one tender.

   A tender is not a bidding room, so it does not use lot shortlisting. The order is:
   shortlist the catalogue (Browse & Shortlist), enter an amount on each lot you want,
   then pay the EMD for exactly those lots. Paying EMD seals the offers: each lot takes
   one confidential offer, no revisions, opened when the tender closes.

   The store still wants a lot selection before it will take EMD and a bid, so the
   page adds the offered lots to the selection itself, funds them, then places the
   offers. Nothing in fundEmd / placeBid changes. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Gavel, Lock } from 'lucide-react'
import { Page } from '../../layout/Chrome'
import {
  Button, Chip, Countdown, Input, Modal, MockOtpModal, MockPayModal, PageHeader, PhotoThumb, StatusChip, cx,
} from '../../components/ui'
import { EmdExemptionControl } from '../../components/EmdExemption'
import { useStore, selectionSummary, catalogueUiStatus, latestEmdExemptionRequest } from '../../store/store'
import { emdBlockedMessage, emdWindowClosed, emdWindowNotOpen } from '../../lib/emd'
import { fmtDate, fmtDateTime, inr, inrCompact, inrWords, num } from '../../lib/format'
import { useNow } from '../../lib/useTick'
import type { Bid, Catalogue, Lot } from '../../types'

type Step = 'confirm' | 'terms' | 'otp' | 'pay' | null

export default function TenderCatalogue({ cat }: { cat: Catalogue }) {
  const me = useStore((s) => s.currentUser)!
  const selections = useStore((s) => s.selections)
  const lots = useStore((s) => s.lots)
  const users = useStore((s) => s.users)
  const bids = useStore((s) => s.bids)
  const termsSets = useStore((s) => s.termsSets)
  const emdExemptionRequests = useStore((s) => s.emdExemptionRequests)
  const fundEmd = useStore((s) => s.fundEmd)
  const placeBid = useStore((s) => s.placeBid)
  const acceptTerms = useStore((s) => s.acceptTerms)
  const toggleShortlist = useStore((s) => s.toggleShortlist)
  const pushToast = useStore((s) => s.pushToast)
  const now = useNow()

  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [step, setStep] = useState<Step>(null)
  const [agree, setAgree] = useState(false)

  const terms = termsSets.find((t) => t.id === cat.termsSetId)
  const seller = users.find((u) => u.id === cat.sellerId)
  const catLots = lots.filter((l) => l.catalogueId === cat.id)
  const ui = catalogueUiStatus(cat, now, catLots)
  const canBid = ui === 'live' || ui === 'closing'
  const summary = selectionSummary({ selections, lots }, me.id, cat.id)
  const exemption = latestEmdExemptionRequest({ emdExemptionRequests }, me.id, cat.id)
  const deadlinePassed = emdWindowClosed(cat, now) && exemption?.status !== 'approved'
  const notOpen = emdWindowNotOpen(cat, now)

  const myOffer = (lotId: string): Bid | undefined =>
    bids.find((b) => b.lotId === lotId && b.bidderId === me.id && b.status === 'valid' && b.type === 'tender')
  const amountOf = (lot: Lot): number => Number(drafts[lot.id] ?? '') || 0

  // Lots with a valid, not-yet-submitted amount typed in.
  const ready = catLots
    .filter((l) => l.status === 'live' && !myOffer(l.id) && amountOf(l) >= l.startRate)
    .map((lot) => ({ lot, rate: amountOf(lot), funded: summary.fundedLotIds.includes(lot.id) }))
  const toFund = ready.filter((r) => !r.funded)
  const emdToPay = toFund.reduce((sum, r) => sum + r.lot.preBidEmd, 0)
  const submitted = catLots.filter((l) => myOffer(l.id)).length
  const emdBlocked = emdToPay > 0 && (deadlinePassed || notOpen)

  const run = (method?: string) => {
    if (toFund.length > 0) {
      const added = toFund.map((r) => r.lot.id).filter((id) => !summary.lotIds.includes(id))
      added.forEach((id) => toggleShortlist(cat.id, id))
      if (!fundEmd(cat.id, toFund.map((r) => r.lot.id), method ?? 'UPI')) {
        added.forEach((id) => toggleShortlist(cat.id, id))
        pushToast({
          kind: 'danger',
          title: 'Insufficient wallet balance — top up first',
          body: `You need ${inr(emdToPay)} available. Add funds from Wallet & ledger.`,
        })
        return
      }
    }
    const failed: string[] = []
    const accepted: string[] = []
    for (const r of ready) {
      const res = placeBid(r.lot.id, r.rate, undefined, 'tender')
      if (res.ok) accepted.push(r.lot.id)
      else failed.push(`${r.lot.lotNo}: ${res.error}`)
    }
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !accepted.includes(id))))
    pushToast(failed.length === 0
      ? { kind: 'success', title: `${accepted.length} sealed offer${accepted.length === 1 ? '' : 's'} submitted`,
          body: emdToPay > 0 ? `EMD of ${inr(emdToPay)} locked. Offers cannot be revised.` : 'Offers cannot be revised.' }
      : { kind: 'danger', title: `${failed.length} offer${failed.length === 1 ? '' : 's'} not accepted`, body: failed.join(' · ') })
  }

  const afterConfirm = () => {
    if (toFund.length === 0) { setStep(null); run(); return }
    setStep('terms')
  }

  return (
    <>
      <Page className={ready.length > 0 || emdBlocked ? 'pb-28' : undefined}>
        <Link to="/buyer/shortlist" className="inline-block mb-3">
          <Button variant="secondary" size="sm"><ArrowLeft size={15} /> Back to EMD & payments</Button>
        </Link>

        <PageHeader
          title={cat.title}
          sub={<span className="num text-ember font-bold">{cat.code}</span>}
          actions={
            <div className="flex items-center gap-2 flex-wrap justify-end">
              <Chip tone="steel"><Lock size={12} /> Sealed tender</Chip>
              <StatusChip status={ui} />
              {canBid && <Countdown endsAt={cat.endsAt} prefix="closes in" size="sm" />}
            </div>
          }
        />

        <div className="card mt-4 grid grid-cols-2 md:grid-cols-4 overflow-hidden">
          <Fact label="Seller / principal">{seller?.firm}</Fact>
          <Fact label="Inspection window">
            <span className="num">{fmtDate(cat.inspectionFrom)} – {fmtDate(cat.inspectionTo)}</span>
            <span className="block text-xs text-ink-muted num font-normal">{cat.inspectionHours}</span>
          </Fact>
          <Fact label="Tender opens → closes"><span className="num">{fmtDateTime(cat.startsAt)} → {fmtDateTime(cat.endsAt)}</span></Fact>
          <Fact label="Material location">{cat.yardName}<span className="block text-xs text-ink-muted font-normal">{cat.region}</span></Fact>
        </div>

        <div className="card mt-4 p-4 bg-steel-soft/40 border-steel/25">
          <div className="text-sm font-bold text-steel-strong flex items-center gap-2"><Lock size={14} /> How this sealed tender works</div>
          <ol className="mt-2 grid gap-2 sm:grid-cols-3 text-sm text-ink-muted">
            <li><b className="text-ink">1. Enter your amount</b> on every lot you want. At or above the start rate.</li>
            <li><b className="text-ink">2. Pay the EMD</b> for those lots only. Paying seals your offers.</li>
            <li><b className="text-ink">3. Wait for the close.</b> One offer per lot, no revisions, no visible competing prices.</li>
          </ol>
          {!canBid && ui === 'upcoming' && (
            <p className="text-xs text-steel-strong font-semibold mt-3">
              This tender is not open yet — amount boxes appear when it opens on {fmtDateTime(cat.startsAt)}.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between mt-6 mb-2 text-xs text-ink-faint">
          <span><span className="num font-semibold text-ink-muted">{catLots.length}</span> lots · <span className="num font-semibold text-ink-muted">{submitted}</span> offered</span>
          <span>Total EMD if every lot: <span className="num font-semibold text-ink-muted">{inrCompact(catLots.reduce((s, l) => s + l.preBidEmd, 0))}</span></span>
        </div>

        <div className="card divide-y divide-line overflow-hidden">
          {catLots.map((lot) => {
            const offer = myOffer(lot.id)
            const funded = summary.fundedLotIds.includes(lot.id)
            const typed = drafts[lot.id] ?? ''
            const tooLow = typed !== '' && amountOf(lot) < lot.startRate
            return (
              <div key={lot.id} className={cx('flex flex-wrap items-center gap-3 px-5 py-3.5', offer && 'bg-success-soft/20')}>
                <PhotoThumb hue={lot.photos[0]?.hue ?? 24} category={lot.category} label={lot.photos[0]?.label} className="w-16 h-12" />
                <div className="min-w-0 flex-1 basis-56">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="num text-sm font-bold">{lot.lotNo}</span>
                    <Chip tone="neutral">{lot.metal}</Chip>
                    {lot.grade && <Chip tone="steel">{lot.grade}</Chip>}
                  </div>
                  <div className="text-sm font-semibold text-ink mt-0.5 line-clamp-1">{lot.description}</div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-ink-faint">Indicative qty</div>
                  <div className="num text-sm font-semibold">{num(lot.indicativeQty)} {lot.uom}</div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-ink-faint">Start rate</div>
                  <div className="num text-sm font-semibold">{inr(lot.startRate)}<span className="text-ink-faint text-xs"> /{lot.uom}</span></div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-ink-faint">Pre-bid EMD</div>
                  <div className="num text-sm font-semibold">{inr(lot.preBidEmd)}</div>
                </div>

                <div className="w-full sm:w-auto sm:min-w-64 sm:ml-auto flex items-center justify-end gap-2">
                  {offer ? (
                    <span className="inline-flex items-center gap-1.5 text-sm">
                      <Lock size={13} className="text-ink-faint" />
                      <span className="font-semibold text-success">Offer submitted {inr(offer.rate)}/{lot.uom}</span>
                    </span>
                  ) : lot.status !== 'live' || !canBid ? (
                    <span className="text-xs text-ink-muted">{canBid ? 'Not open for offers' : 'Opens with the tender'}</span>
                  ) : (
                    <>
                      {funded && <Chip tone="success">EMD funded</Chip>}
                      <div className="text-right">
                        <Input inputMode="numeric" aria-label={`Tender amount for ${lot.lotNo}`}
                          className={cx('num h-9 w-36 text-right', tooLow && 'border-danger')}
                          placeholder={`≥ ${lot.startRate.toLocaleString('en-IN')}`}
                          value={typed === '' ? '' : Number(typed).toLocaleString('en-IN')}
                          onChange={(e) => setDrafts((d) => ({ ...d, [lot.id]: e.target.value.replace(/[^\d]/g, '') }))} />
                        {tooLow && <div className="text-[11px] font-semibold text-danger mt-0.5">Minimum {inr(lot.startRate)}/{lot.uom}</div>}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* -------------------------------- steps -------------------------------- */}
        <Modal open={step === 'confirm'} onClose={() => setStep(null)} wide title="Submit sealed offers">
          <p className="text-sm text-ink-muted">
            You are offering on <b className="num text-ink">{ready.length}</b> lot{ready.length === 1 ? '' : 's'} in <b className="text-ink">{cat.code}</b>.
            {emdToPay > 0 ? <> The EMD for these lots, <b className="num text-ink">{inr(emdToPay)}</b>, is paid next.</> : <> EMD is already funded for all of them.</>}
            {' '}Offers are final — they cannot be revised or withdrawn.
          </p>
          <div className="card bg-surface-2 border-0 divide-y divide-line mt-4 max-h-64 overflow-y-auto">
            {ready.map(({ lot, rate }) => (
              <div key={lot.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                <span><b className="num">{lot.lotNo}</b> <span className="text-ink-muted">{lot.grade}</span></span>
                <span className="text-right">
                  <span className="num font-bold">{inr(rate)}/{lot.uom}</span>
                  <span className="block text-[11px] text-ink-faint italic">{inrWords(rate)}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <Button variant="ghost" onClick={() => setStep(null)}>Cancel</Button>
            <Button onClick={afterConfirm}>{emdToPay > 0 ? 'Confirm & pay EMD' : 'Confirm offers'}</Button>
          </div>
        </Modal>

        <Modal open={step === 'terms'} onClose={() => { setAgree(false); setStep(null) }} wide
          title={<span>Terms & Conditions {terms && <Chip tone="steel" className="num ml-1">{terms.version}</Chip>}</span>}>
          {terms && (
            <div className="max-h-64 overflow-y-auto card bg-surface-2 border-0 p-4 space-y-3 text-sm text-ink-muted">
              <div className="font-bold text-ink">{terms.name}</div>
              <ol className="list-decimal pl-5 space-y-1.5">{terms.general.map((g, i) => <li key={i}>{g}</li>)}</ol>
              <div className="font-bold text-ink pt-1">Special conditions</div>
              <ol className="list-decimal pl-5 space-y-1.5">{terms.special.map((g, i) => <li key={i}>{g}</li>)}</ol>
              <p className="text-xs italic">{terms.lotSpecificNote}</p>
            </div>
          )}
          <label className="flex items-start gap-2.5 mt-4 text-sm cursor-pointer select-none">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 accent-[#E4572E]" />
            <span>Have you read the terms and conditions? I accept them{terms ? ` (${terms.version})` : ''} on behalf of my firm, including the as-is-where-is sale basis and EMD forfeiture conditions.</span>
          </label>
          <div className="flex gap-2 mt-5">
            <Button variant="ghost" className="flex-1" onClick={() => { setAgree(false); setStep(null) }}>Cancel</Button>
            <Button className="flex-[2]" disabled={!agree} onClick={() => { acceptTerms(cat.id); setAgree(false); setStep('otp') }}>
              Accept & continue
            </Button>
          </div>
        </Modal>

        <MockOtpModal open={step === 'otp'} onClose={() => setStep((cur) => (cur === 'otp' ? null : cur))} onVerified={() => setStep('pay')} phone={me.phone} />

        <MockPayModal
          open={step === 'pay' && emdToPay > 0}
          onClose={() => setStep((cur) => (cur === 'pay' ? null : cur))}
          title={`Fund pre-bid EMD — ${cat.code}`}
          amount={emdToPay}
          onSuccess={(method) => { setStep(null); run(method) }}
        />
      </Page>

      {(ready.length > 0 || emdBlocked) && (
        <div className="fixed bottom-0 inset-x-0 z-40 border-t border-line bg-surface/95 backdrop-blur shadow-[0_-8px_30px_-16px_rgb(0_0_0/0.3)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="num text-sm">
              <b>{ready.length}</b> offer{ready.length === 1 ? '' : 's'} ready
              <span className="text-ink-faint"> · </span>EMD to pay <b className={emdToPay > 0 ? 'text-ember-strong' : 'text-success'}>{inr(emdToPay)}</b>
            </div>
            <div className="ml-auto flex items-center gap-2 flex-wrap">
              {emdBlocked ? (
                <>
                  <span className="text-xs text-danger font-semibold flex items-center gap-1.5"><AlertTriangle size={13} /> {deadlinePassed ? emdBlockedMessage(cat) : 'EMD has not opened yet.'}</span>
                  {deadlinePassed && <EmdExemptionControl catalogueId={cat.id} />}
                </>
              ) : (
                <Button variant="steel" onClick={() => setStep('confirm')}>
                  <Gavel size={15} /> {emdToPay > 0 ? `Submit offers & pay EMD ${inr(emdToPay)}` : `Submit ${ready.length} offer${ready.length === 1 ? '' : 's'}`}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-3 px-4 border-l border-line first:border-l-0 min-w-40">
      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">{label}</div>
      <div className="text-sm font-semibold text-ink mt-0.5">{children}</div>
    </div>
  )
}
