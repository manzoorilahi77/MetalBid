/* ---------------------------------------------------------------------------
   Buyer requirements (RFQ), for the three people who touch one:
     BuyerRfq  - post a requirement, compare quotes, accept one, or close it
     SellerRfq - browse open requirements, quote, revise or withdraw
     StaffRfq  - see every requirement and quote, cancel one with a reason
   The server decides who sees what (a seller never sees a rival's quote and
   sees the buyer as a Bidder ID until they win); these screens only show it.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { Page } from '../../layout/Chrome'
import { Button, Chip, EmptyState, Field, Input, Modal, PageHeader, Segmented, Select, Textarea } from '../../components/ui'
import { useStore } from '../../store/store'
import { ApiError } from '../../api/client'
import { fmtDate, fmtDateTime, inr } from '../../lib/format'
import * as api from '../../api/rfq'
import type { Quote, Requirement } from '../../api/rfq'

const statusTone = (s: string) => (s === 'open' ? 'steel' : s === 'awarded' ? 'success' : s === 'submitted' ? 'warning' : s === 'accepted' ? 'success' : 'neutral')
const errText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

function useRfqs() {
  const [data, setData] = useState<{ requirements: Requirement[]; quotes: Quote[] } | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    api.listRfqs().then((d) => { setData(d); setError('') }).catch((e) => setError(errText(e, 'Could not load requirements')))
  }, [])
  useEffect(() => { load() }, [load])
  return { data, error, load }
}

function Requirement({ r, children, actions }: { r: Requirement; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="flex items-start gap-3 flex-wrap">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold">{r.title}</span>
            <Chip tone={statusTone(r.status)}>{r.status}</Chip>
            <span className="num text-xs text-ink-faint">{r.reference}</span>
          </div>
          <div className="text-sm text-ink-muted mt-1">
            <span className="num font-semibold text-ink">{r.quantity} {r.uom}</span> · {r.metal}{r.grade ? ` · ${r.grade}` : ''} · deliver to {r.deliveryLocation}
            {r.requiredBy ? ` · needed by ${fmtDate(r.requiredBy)}` : ''}
          </div>
          <div className="text-xs text-ink-faint mt-1">
            {r.targetRate ? `Target ${inr(r.targetRate)}/${r.uom} · ` : ''}quotes until {fmtDateTime(r.quoteDeadline)}
            {r.buyer.firm ? ` · ${r.buyer.firm}` : r.buyer.bidderId ? ` · Bidder ${r.buyer.bidderId}` : ''}
          </div>
          {r.notes && <p className="text-sm mt-2 whitespace-pre-wrap break-words">{r.notes}</p>}
          {r.closeReason && <p className="text-xs text-ink-muted mt-1">Reason: {r.closeReason}</p>}
        </div>
        {actions && <div className="flex gap-2 shrink-0">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

/* ------------------------------------ buyer ------------------------------------ */

const BLANK = { title: '', metal: '', grade: '', quantity: '', uom: 'MT', deliveryLocation: '', requiredBy: '', targetRate: '', notes: '', days: '7' }

export function BuyerRfq() {
  const pushToast = useStore((s) => s.pushToast)
  const { data, error, load } = useRfqs()
  const [open, setOpen] = useState(false)
  const [f, setF] = useState(BLANK)
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [closing, setClosing] = useState<Requirement | null>(null)
  const [reason, setReason] = useState('')

  const post = async () => {
    setBusy(true); setFormError('')
    try {
      const res = await api.createRfq({
        title: f.title.trim(), metal: f.metal.trim(), grade: f.grade.trim() || undefined, quantity: Number(f.quantity), uom: f.uom,
        deliveryLocation: f.deliveryLocation.trim(), requiredBy: f.requiredBy || undefined,
        targetRate: f.targetRate ? Number(f.targetRate) : undefined, notes: f.notes.trim() || undefined, quoteWithinDays: Number(f.days),
      })
      setOpen(false); setF(BLANK); load()
      pushToast({ kind: 'success', title: 'Requirement posted', body: `Reference ${res.reference}. Verified sellers have been told.` })
    } catch (err) { setFormError(errText(err, 'Could not post')) } finally { setBusy(false) }
  }
  const accept = async (r: Requirement, q: Quote) => {
    try { await api.acceptQuote(r.id, q.id); load(); pushToast({ kind: 'success', title: 'Quote accepted', body: `${q.seller.firm ?? 'The seller'} has been told. You can now see each other's details.` }) }
    catch (err) { pushToast({ kind: 'danger', title: 'Could not accept', body: errText(err, '') }) }
  }
  const close = async () => {
    if (!closing) return
    try { await api.closeRfq(closing.id, reason || undefined); setClosing(null); setReason(''); load() }
    catch (err) { pushToast({ kind: 'danger', title: 'Could not close', body: errText(err, '') }) }
  }

  return (
    <Page>
      <PageHeader title="My requirements"
        sub="Tell verified sellers what you need to buy. They send quotes; you compare and accept one. Payment and delivery are then agreed directly between you."
        actions={<Button onClick={() => { setOpen(true); setFormError('') }}><ClipboardList size={16} /> Post a requirement</Button>} />
      {error && <p role="alert" className="text-sm font-semibold text-danger mb-3">{error}</p>}
      {data === null && !error && <p className="text-sm text-ink-muted">Loading…</p>}
      {data && data.requirements.length === 0 && (
        <EmptyState icon={<ClipboardList size={32} strokeWidth={1.5} />} title="No requirements yet" body="Post what you need — material, quantity, where it should go." />
      )}
      <div className="space-y-4">
        {data?.requirements.map((r) => {
          const qs = data.quotes.filter((q) => q.rfqId === r.id)
          return (
            <Requirement key={r.id} r={r}
              actions={r.status === 'open' ? <Button size="sm" variant="secondary" onClick={() => { setClosing(r); setReason('') }}>Close</Button> : undefined}>
              {qs.length > 0 ? (
                <div className="mt-3 border-t border-line pt-3 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs uppercase tracking-wider text-ink-faint"><th className="py-1.5">Seller</th><th className="text-right">Rate</th><th className="text-right">Can supply</th><th>Lead time</th><th>Note</th><th /></tr></thead>
                    <tbody className="divide-y divide-line">
                      {qs.map((q) => (
                        <tr key={q.id}>
                          <td className="py-2 font-semibold">{q.seller.firm ?? q.seller.name ?? 'Seller'} {q.status !== 'submitted' && <Chip tone={statusTone(q.status)} className="ml-1">{q.status}</Chip>}</td>
                          <td className="num text-right font-bold">{inr(q.rate)}/{r.uom}</td>
                          <td className="num text-right">{q.availableQty} {r.uom}</td>
                          <td>{q.leadTimeDays === null ? '—' : `${q.leadTimeDays} days`}</td>
                          <td className="max-w-xs truncate" title={q.note ?? ''}>{q.note ?? ''}</td>
                          <td className="text-right">{r.status === 'open' && q.status === 'submitted' && <Button size="sm" onClick={() => void accept(r, q)}>Accept</Button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : r.status === 'open' && <p className="text-sm text-ink-muted mt-3">No quotes yet.</p>}
            </Requirement>
          )
        })}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Post a requirement" wide>
        <div className="space-y-4">
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="100 MT HMS 1&2 scrap, delivered Ballari" /></Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Material"><Input value={f.metal} onChange={(e) => setF({ ...f, metal: e.target.value })} placeholder="HMS 1&2" /></Field>
            <Field label="Grade / specification" hint="Optional"><Input value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} /></Field>
            <Field label="Quantity"><Input className="num" inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
            <Field label="Unit"><Select value={f.uom} onChange={(e) => setF({ ...f, uom: e.target.value })}><option>MT</option><option>KG</option><option>QTL</option><option>NOS</option></Select></Field>
            <Field label="Deliver to"><Input value={f.deliveryLocation} onChange={(e) => setF({ ...f, deliveryLocation: e.target.value })} placeholder="Ballari, Karnataka" /></Field>
            <Field label="Needed by" hint="Optional"><Input type="date" value={f.requiredBy} onChange={(e) => setF({ ...f, requiredBy: e.target.value })} /></Field>
            <Field label="Target rate per unit" hint="Optional, shown to sellers"><Input className="num" inputMode="decimal" value={f.targetRate} onChange={(e) => setF({ ...f, targetRate: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
            <Field label="Take quotes for (days)"><Input className="num" inputMode="numeric" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, '') })} /></Field>
          </div>
          <Field label="Notes" hint="Packing, inspection, payment terms you expect"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
          {formError && <p role="alert" className="text-sm font-semibold text-danger">{formError}</p>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} onClick={() => void post()}>Post requirement</Button></div>
        </div>
      </Modal>

      <Modal open={!!closing} onClose={() => setClosing(null)} title="Close this requirement?">
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">Sellers with a live quote are told. This cannot be undone; you can post it again.</p>
          <Field label="Reason" hint="Optional"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setClosing(null)}>Keep open</Button><Button variant="danger" onClick={() => void close()}>Close it</Button></div>
        </div>
      </Modal>
    </Page>
  )
}

/* ------------------------------------ seller ------------------------------------ */

export function SellerRfq() {
  const pushToast = useStore((s) => s.pushToast)
  const me = useStore((s) => s.currentUser)
  const { data, error, load } = useRfqs()
  const [tab, setTab] = useState<'open' | 'mine'>('open')
  const [quoting, setQuoting] = useState<Requirement | null>(null)
  const [f, setF] = useState({ rate: '', qty: '', lead: '', note: '' })
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const mineOf = (r: Requirement) => data?.quotes.find((q) => q.id === r.myQuoteId)
  const start = (r: Requirement) => {
    const q = mineOf(r)
    setF({ rate: q ? String(q.rate) : '', qty: q ? String(q.availableQty) : String(r.quantity), lead: q?.leadTimeDays != null ? String(q.leadTimeDays) : '', note: q?.note ?? '' })
    setFormError(''); setQuoting(r)
  }
  const send = async () => {
    if (!quoting) return
    setBusy(true); setFormError('')
    try {
      await api.submitQuote(quoting.id, { rate: Number(f.rate), availableQty: Number(f.qty), leadTimeDays: f.lead ? Number(f.lead) : undefined, note: f.note.trim() || undefined })
      setQuoting(null); load(); pushToast({ kind: 'success', title: 'Quote sent' })
    } catch (err) { setFormError(errText(err, 'Could not send the quote')) } finally { setBusy(false) }
  }
  const withdraw = async (r: Requirement) => {
    try { await api.withdrawQuote(r.id); load() } catch (err) { pushToast({ kind: 'danger', title: 'Could not withdraw', body: errText(err, '') }) }
  }

  if (me && !me.sellerVerified) {
    return (
      <Page>
        <PageHeader title="Buyer requirements" sub="What verified buyers are looking to buy." />
        <EmptyState icon={<ClipboardList size={32} strokeWidth={1.5} />} title="Verify your seller account first" body="Requirements and quoting open once our team has verified your firm." />
      </Page>
    )
  }
  const open = data?.requirements.filter((r) => r.status === 'open') ?? []
  const mine = data?.requirements.filter((r) => r.myQuoteId) ?? []
  const list = tab === 'open' ? open : mine

  return (
    <Page>
      <PageHeader title="Buyer requirements" sub="What verified buyers want to buy. Send a quote; the buyer sees it, no other seller does. The buyer's name appears only if they accept yours."
        actions={<Segmented<'open' | 'mine'> value={tab} onChange={setTab} options={[{ key: 'open', label: `Open (${open.length})` }, { key: 'mine', label: `My quotes (${mine.length})` }]} />} />
      {error && <p role="alert" className="text-sm font-semibold text-danger mb-3">{error}</p>}
      {data === null && !error && <p className="text-sm text-ink-muted">Loading…</p>}
      {data && list.length === 0 && <EmptyState icon={<ClipboardList size={32} strokeWidth={1.5} />} title={tab === 'open' ? 'No open requirements' : 'You have not quoted yet'} body="New requirements appear here and in your notifications." />}
      <div className="space-y-4">
        {list.map((r) => {
          const q = mineOf(r)
          return (
            <Requirement key={r.id} r={r}
              actions={r.status === 'open' ? <Button size="sm" onClick={() => start(r)}>{q && q.status === 'submitted' ? 'Revise quote' : 'Send a quote'}</Button> : undefined}>
              {q && (
                <div className="mt-3 border-t border-line pt-3 flex items-center gap-3 flex-wrap text-sm">
                  <span className="font-semibold">Your quote</span>
                  <span className="num font-bold">{inr(q.rate)}/{r.uom}</span>
                  <span className="num">for {q.availableQty} {r.uom}</span>
                  <Chip tone={statusTone(q.status)}>{q.status === 'accepted' ? 'accepted — you won' : q.status}</Chip>
                  {q.status === 'submitted' && r.status === 'open' && <Button size="sm" variant="ghost" onClick={() => void withdraw(r)}>Withdraw</Button>}
                  {q.status === 'accepted' && r.buyer.firm && <span className="text-success font-semibold">Buyer: {r.buyer.firm}{r.buyer.name ? ` · ${r.buyer.name}` : ''}</span>}
                </div>
              )}
            </Requirement>
          )
        })}
      </div>

      <Modal open={!!quoting} onClose={() => setQuoting(null)} title={quoting ? `Quote — ${quoting.title}` : ''}>
        {quoting && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label={`Your rate per ${quoting.uom}`} hint={quoting.targetRate ? `Buyer's target ${inr(quoting.targetRate)}` : undefined}><Input className="num" inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
              <Field label={`Quantity you can supply (${quoting.uom})`} hint={`They want ${quoting.quantity}`}><Input className="num" inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
              <Field label="Lead time (days)" hint="Optional"><Input className="num" inputMode="numeric" value={f.lead} onChange={(e) => setF({ ...f, lead: e.target.value.replace(/\D/g, '') })} /></Field>
            </div>
            <Field label="Note" hint="Material condition, location of stock, terms"><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            {formError && <p role="alert" className="text-sm font-semibold text-danger">{formError}</p>}
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setQuoting(null)}>Cancel</Button><Button loading={busy} disabled={!f.rate || !f.qty} onClick={() => void send()}>Send quote</Button></div>
          </div>
        )}
      </Modal>
    </Page>
  )
}

/* ------------------------------------- staff ------------------------------------- */

export function StaffRfq() {
  const pushToast = useStore((s) => s.pushToast)
  const { data, error, load } = useRfqs()
  const [cancelling, setCancelling] = useState<Requirement | null>(null)
  const [reason, setReason] = useState('')

  const cancel = async () => {
    if (!cancelling) return
    try { await api.closeRfq(cancelling.id, reason); setCancelling(null); setReason(''); load(); pushToast({ kind: 'success', title: 'Requirement cancelled' }) }
    catch (err) { pushToast({ kind: 'danger', title: 'Not cancelled', body: errText(err, '') }) }
  }
  return (
    <Page>
      <PageHeader title="Buyer requirements" sub="Every requirement and its quotes. Cancel one only for a reason a buyer and the sellers can be told, such as a duplicate." />
      {error && <p role="alert" className="text-sm font-semibold text-danger mb-3">{error}</p>}
      {data === null && !error && <p className="text-sm text-ink-muted">Loading…</p>}
      {data && data.requirements.length === 0 && <EmptyState icon={<ClipboardList size={32} strokeWidth={1.5} />} title="No requirements" body="Buyers' requirements appear here." />}
      <div className="space-y-4">
        {data?.requirements.map((r) => (
          <Requirement key={r.id} r={r}
            actions={r.status === 'open' ? <Button size="sm" variant="secondary" onClick={() => { setCancelling(r); setReason('') }}>Cancel</Button> : undefined}>
            <div className="mt-2 text-xs text-ink-muted">
              {data.quotes.filter((q) => q.rfqId === r.id).map((q) => `${q.seller.firm ?? q.seller.id} ${inr(q.rate)} (${q.status})`).join(' · ') || 'No quotes'}
            </div>
          </Requirement>
        ))}
      </div>
      <Modal open={!!cancelling} onClose={() => setCancelling(null)} title="Cancel this requirement?">
        <div className="space-y-4">
          <Field label="Reason" hint="The buyer and any quoting sellers are told this, and it is on the audit record."><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setCancelling(null)}>Back</Button><Button variant="danger" disabled={reason.trim().length < 5} onClick={() => void cancel()}>Cancel requirement</Button></div>
        </div>
      </Modal>
    </Page>
  )
}
