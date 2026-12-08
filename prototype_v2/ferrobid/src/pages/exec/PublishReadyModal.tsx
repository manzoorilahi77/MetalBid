/* ---------------------------------------------------------------------------
   "Every lot is approved — publish this auction" prompt.

   Approving the last lot of a catalogue used to end in a toast and nothing
   else: the catalogue then sat private on Auction schedule until someone went
   looking for it. This offers the publish step at the moment it becomes
   possible. It calls the same `publishDraftCatalogue` action as the Auction
   schedule screen, so every rule there (all lots approved, CEO threshold,
   who is recorded) applies unchanged — this is only a second doorway.
--------------------------------------------------------------------------- */
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Upload } from 'lucide-react'
import { Button, Modal, Segmented } from '../../components/ui'
import { useStore } from '../../store/store'
import { catalogueReserveValue } from '../../lib/money'
import { fmtDateTime, inrCompact, num } from '../../lib/format'

type Mode = 'now' | 'schedule'

/** For any screen that approves lots. Call `offerIfReady(lotId)` right after a
 *  successful approval or bypass: if that was the last unapproved lot of a
 *  still-private catalogue, `prompt` (render it once, anywhere in the page)
 *  opens the publish window. Does nothing for a lot that is not in a catalogue
 *  yet, or for a catalogue that still has lots waiting. */
export function usePublishOffer(): { offerIfReady: (lotId: string) => void; prompt: ReactNode } {
  const [catalogueId, setCatalogueId] = useState<string | null>(null)
  const offerIfReady = (lotId: string) => {
    const st = useStore.getState()
    const cid = st.lots.find((x) => x.id === lotId)?.catalogueId
    const cat = cid ? st.catalogues.find((c) => c.id === cid) : undefined
    if (!cat || cat.status !== 'draft') return
    const catLots = st.lots.filter((x) => x.catalogueId === cat.id)
    if (catLots.length > 0 && catLots.every((x) => x.status === 'approved')) setCatalogueId(cat.id)
  }
  return { offerIfReady, prompt: <PublishReadyModal catalogueId={catalogueId} onClose={() => setCatalogueId(null)} /> }
}

export function PublishReadyModal({ catalogueId, onClose }: { catalogueId: string | null; onClose: () => void }) {
  const cat = useStore((s) => s.catalogues.find((c) => c.id === catalogueId))
  const lots = useStore((s) => s.lots)
  const ceoFrom = useStore((s) => s.financeConfig.ceoPublishValueFrom)
  const publishDraftCatalogue = useStore((s) => s.publishDraftCatalogue)
  const pushToast = useStore((s) => s.pushToast)
  const [mode, setMode] = useState<Mode>('schedule')
  const [error, setError] = useState<string | null>(null)

  const close = () => { setError(null); onClose() }

  if (!cat || cat.status !== 'draft') return <Modal open={false} onClose={close}>{null}</Modal>

  const catLots = lots.filter((l) => l.catalogueId === cat.id)
  const reserve = catalogueReserveValue(catLots)
  const needsSignature = reserve >= ceoFrom

  const publish = () => {
    const res = publishDraftCatalogue(cat.id, mode)
    if (!res.ok) { setError(res.error ?? 'Not published'); return }
    pushToast({
      kind: 'success',
      title: mode === 'now' ? `${cat.code} is live` : `${cat.code} scheduled`,
      body: mode === 'now'
        ? 'It is on the marketplace now and EMD funding is open.'
        : 'It goes live automatically at the scheduled time — no further step.',
    })
    close()
  }

  return (
    <Modal open onClose={close} title={`All lots approved — publish ${cat.code}?`} wide>
      <div className="space-y-5">
        <div className="card bg-ember-soft border-0 p-4 flex items-start gap-3">
          <span className="size-9 rounded-xl bg-ember text-white grid place-items-center shrink-0"><Upload size={17} /></span>
          <div className="text-sm">
            <div className="font-bold text-ink">{cat.title}</div>
            <p className="text-ink-muted mt-1">
              Every lot in this catalogue has passed inspection and approval — <span className="num">{num(catLots.length)}</span> lots worth{' '}
              <span className="num">{inrCompact(reserve)}</span> at reserve. It stays private until it is published.
            </p>
          </div>
        </div>

        {needsSignature ? (
          <div className="card border-l-4 border-l-warning p-4 text-sm">
            <div className="font-semibold">Needs the CEO's signature first</div>
            <p className="text-ink-muted mt-1">
              At <span className="num">{inrCompact(reserve)}</span> this is above the <span className="num">{inrCompact(ceoFrom)}</span> publish
              threshold. Send it for signature on Auction schedule, then publish once it is signed.
            </p>
          </div>
        ) : (
          <>
            <Segmented stretch value={mode} onChange={setMode} options={[
              { key: 'schedule', label: `Open as scheduled — ${fmtDateTime(cat.startsAt)}` },
              { key: 'now', label: 'Go live immediately' },
            ]} />
            <p className="text-[13px] text-ink-muted">
              {mode === 'now'
                ? 'Bidding opens the second you confirm. There is no pre-auction EMD window, so buyers who have not already funded cannot join.'
                : 'The catalogue appears on the marketplace now and opens for bidding on its own at the scheduled time. Buyers get the full EMD funding window in between.'}
            </p>
          </>
        )}

        {error && <div className="text-sm text-danger" role="alert">{error}</div>}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={close}>Publish later</Button>
          {needsSignature ? (
            <Link to="/auction/schedule" onClick={close}><Button>Go to Auction schedule</Button></Link>
          ) : (
            <Button onClick={publish}><Upload size={15} /> {mode === 'now' ? 'Publish and open bidding' : 'Publish to the marketplace'}</Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
