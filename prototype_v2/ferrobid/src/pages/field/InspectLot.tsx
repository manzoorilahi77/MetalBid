/* Field executive — per-lot inspection form (mobile-first). */
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Camera, Check, ChevronLeft, Flag, X } from 'lucide-react'
import { Page } from '../../layout/Chrome'
import { Button, Chip, EmptyState, Field, Input, Segmented, Textarea, cx } from '../../components/ui'
import { useStore } from '../../store/store'
import { num } from '../../lib/format'
import { photoProblem, uploadInspectionPhotos } from '../../api/inspectionPhotos'
import type { InspectionReport } from '../../types'

const CHECK_ITEMS = [
  'Material matches declared grade',
  'Quantity verified (visual/weighment)',
  'No hazardous contamination',
  'Loading access available',
  'Photos captured',
]

const SHOT_LABELS = ['Overview', 'Close-up', 'Stack view', 'Access']

export default function InspectLot() {
  const { lotId } = useParams()
  const nav = useNavigate()
  const me = useStore((s) => s.currentUser)
  const lots = useStore((s) => s.lots)
  const reports = useStore((s) => s.inspectionReports)
  const submitInspection = useStore((s) => s.submitInspection)
  const pushToast = useStore((s) => s.pushToast)

  const lot = lots.find((l) => l.id === lotId)
  const [measured, setMeasured] = useState(lot ? String(lot.indicativeQty) : '')
  const [condition, setCondition] = useState<'good' | 'fair' | 'mixed' | 'poor'>('good')
  const [notes, setNotes] = useState('')
  // Real photographs: each slot holds the file the inspector picked. They are
  // uploaded when the report is filed, never before.
  const [shots, setShots] = useState<(File | null)[]>([null, null, null, null])
  const [previews, setPreviews] = useState<(string | null)[]>([null, null, null, null])
  const pickers = useRef<(HTMLInputElement | null)[]>([])
  // Nothing is ticked for the inspector: the checklist is the evidence that the
  // check was actually made at the yard.
  const [checks, setChecks] = useState<boolean[]>([false, false, false, false, false])

  // Free the preview URLs once, when the form closes; replaced ones are freed in pickPhoto.
  const latestPreviews = useRef(previews)
  latestPreviews.current = previews
  useEffect(() => () => latestPreviews.current.forEach((u) => u && URL.revokeObjectURL(u)), [])

  const pickPhoto = (slot: number, file: File | undefined) => {
    if (!file) return
    const problem = photoProblem(file)
    if (problem) { pushToast({ kind: 'warning', title: 'Photograph not used', body: problem }); return }
    setShots((cur) => cur.map((x, j) => (j === slot ? file : x)))
    setPreviews((cur) => cur.map((x, j) => {
      if (j !== slot) return x
      if (x) URL.revokeObjectURL(x)
      return URL.createObjectURL(file)
    }))
  }

  if (!lot) {
    return <Page className="max-w-xl"><EmptyState title="Lot not found" action={<Link to="/field"><Button variant="secondary">Back to queue</Button></Link>} /></Page>
  }

  // A filed report is never edited. The form only opens while the lot is still
  // ours — pending, or sent back by Operations for a re-inspection.
  const openForInspection = !lot.inspectionWaived && ['pending_inspection', 'flagged', 'rejected'].includes(lot.status)
  if (!openForInspection) {
    return (
      <Page className="max-w-xl">
        <EmptyState
          title={lot.inspectionWaived ? 'Inspection waived' : 'Report already filed'}
          body={lot.inspectionWaived
            ? `${lot.lotNo} was accepted as a known seller and needs no field inspection.`
            : `${lot.lotNo} is ${lot.status} — the submitted report is evidence and cannot be edited. Operations sends the lot back if a re-inspection is needed.`}
          action={<Link to={`/field/lot/${lot.id}`}><Button variant="secondary">View lot</Button></Link>}
        />
      </Page>
    )
  }

  const version = reports.filter((r) => r.lotId === lot.id).length + 1
  const photoCount = shots.filter(Boolean).length
  const measuredNum = Number(measured) || 0
  const variance = lot.indicativeQty > 0 ? ((measuredNum - lot.indicativeQty) / lot.indicativeQty) * 100 : 0
  const checklist = CHECK_ITEMS.map((item, i) => ({ item, ok: i === 4 ? photoCount > 0 : checks[i] }))
  // Verify says every check passed, so it cannot be pressed while one is open.
  // Flag and Reject exist precisely for the case where one did not.
  const checksDone = checks.slice(0, 4).every(Boolean)
  const canVerify = photoCount > 0 && measuredNum > 0 && checksDone
  const canFlag = photoCount > 0 && notes.trim().length > 0

  const submit = (outcome: 'verified' | 'flagged' | 'rejected') => {
    const report: Omit<InspectionReport, 'id' | 'lotId' | 'date'> = {
      inspectorId: me?.id ?? 'u-field-1',
      measuredQty: measuredNum,
      uom: lot.uom,
      condition,
      notes: notes.trim() || 'Verified at yard. Quantity indicative — final on weighment.',
      checklist,
      photoCount,
      status: outcome,
    }
    const res = submitInspection(lot.id, report, outcome)
    if (!res.ok) {
      pushToast({ kind: 'danger', title: 'Could not file this inspection', body: res.error })
      return
    }
    const chosen = shots.filter((f): f is File => f !== null)
    void uploadInspectionPhotos(lot.id, chosen, (message) => pushToast({ kind: 'warning', title: 'Photographs not saved', body: message }))
    pushToast({
      kind: outcome === 'verified' ? 'success' : outcome === 'flagged' ? 'warning' : 'danger',
      title: `${lot.lotNo} ${outcome}${version > 1 ? ` · report v${version}` : ''}`,
      body: outcome === 'verified'
        ? 'Report filed. The Operation Manager and the seller have been notified.'
        : 'Escalated with your notes — the Operation Manager and the seller have been notified.',
    })
    nav(lot.catalogueId ? `/field/catalogue/${lot.catalogueId}` : '/field')
  }

  return (
    <Page className="max-w-xl pb-28">
      <Link to="/field" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-muted hover:text-ink mb-4">
        <ChevronLeft size={16} /> Queue
      </Link>

      {/* sticky lot summary */}
      <div className="card p-4 sticky top-[7.5rem] z-20 bg-surface">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="num font-bold">{lot.lotNo}</span>
          <Chip tone="steel">{lot.metal}</Chip>
          <span className="font-semibold text-sm">{lot.grade}</span>
        </div>
        <div className="num text-xs text-ink-muted mt-1">
          Declared {num(lot.indicativeQty)} {lot.uom} · {lot.yard}
        </div>
        {version > 1 && (
          <div className="text-[11px] text-warning font-semibold mt-1.5">
            Re-inspection — this files report v{version}. The earlier report stays on record.
          </div>
        )}
      </div>

      <div className="mt-5 space-y-6">
        <Field label={`Measured quantity (${lot.uom})`}
          hint={measuredNum > 0 ? undefined : 'Enter the measured/weighed quantity'}>
          <div className="flex items-center gap-3">
            <Input inputMode="decimal" className="num text-lg h-12 w-40" value={measured}
              onChange={(e) => setMeasured(e.target.value.replace(/[^\d.]/g, ''))} />
            <span className={cx('num text-sm font-bold', Math.abs(variance) > 5 ? 'text-warning' : 'text-success')}>
              {variance >= 0 ? '+' : ''}{variance.toFixed(1)}% vs declared
            </span>
          </div>
        </Field>

        <Field label="Condition">
          <Segmented value={condition} onChange={setCondition}
            options={(['good', 'fair', 'mixed', 'poor'] as const).map((c) => ({ key: c, label: c[0].toUpperCase() + c.slice(1) }))} />
        </Field>

        <div>
          <span className="block text-[13px] font-semibold mb-2">Photos <span className="num text-ink-faint font-normal">({photoCount}/4)</span></span>
          <div className="grid grid-cols-2 gap-3">
            {shots.map((taken, i) => (
              <div key={i}>
                <input ref={(el) => { pickers.current[i] = el }} type="file" accept="image/jpeg,image/png,image/webp"
                  capture="environment" className="sr-only" tabIndex={-1} aria-label={`${SHOT_LABELS[i]} photograph`}
                  onChange={(e) => { pickPhoto(i, e.target.files?.[0]); e.target.value = '' }} />
                <button type="button" onClick={() => pickers.current[i]?.click()}
                  className={cx('h-28 w-full rounded-2xl grid place-items-center transition-colors overflow-hidden',
                    taken ? 'p-0' : 'border-2 border-dashed border-line-strong text-ink-faint hover:border-ember/60 hover:text-ember')}>
                  {taken && previews[i]
                    ? <img src={previews[i]!} alt={`${SHOT_LABELS[i]} of ${lot.lotNo}`} className="w-full h-full object-cover rounded-2xl" />
                    : <span className="flex flex-col items-center gap-1.5 text-sm font-semibold"><Camera size={22} /> {SHOT_LABELS[i]}</span>}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-[13px] font-semibold mb-2">Checklist</span>
          <div className="card divide-y divide-line">
            {CHECK_ITEMS.map((item, i) => {
              const ok = i === 4 ? photoCount > 0 : checks[i]
              const locked = i === 4
              return (
                <button key={item} disabled={locked}
                  onClick={() => setChecks(checks.map((x, j) => (j === i ? !x : x)))}
                  className="w-full flex items-center gap-3 px-4 py-3.5 text-left disabled:cursor-default">
                  <span className={cx('size-6 rounded-lg grid place-items-center border shrink-0 transition-colors',
                    ok ? 'bg-success border-success text-white' : 'border-line-strong text-transparent')}>
                    <Check size={14} />
                  </span>
                  <span className={cx('text-sm font-medium', ok ? 'text-ink' : 'text-ink-muted')}>{item}</span>
                  {locked && <span className="ml-auto text-[11px] text-ink-faint">auto</span>}
                </button>
              )
            })}
          </div>
        </div>

        <Field label="Notes" hint="Required for Flag / Reject. Buyers see verified notes on the lot. Once submitted, the report cannot be edited.">
          <Textarea placeholder="Stack verified against yard register. Access for 20 ft trucks confirmed…" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>

      {/* sticky action bar */}
      <div className="fixed bottom-0 inset-x-0 z-40 border-t border-line bg-surface/95 backdrop-blur">
        <div className="max-w-xl mx-auto px-4 py-3 grid grid-cols-3 gap-2">
          <Button variant="success" size="lg" disabled={!canVerify} onClick={() => submit('verified')}>
            <Check size={17} /> Verify
          </Button>
          <Button variant="secondary" size="lg" disabled={!canFlag} onClick={() => submit('flagged')}
            className="text-warning border-warning/40 hover:bg-warning-soft">
            <Flag size={16} /> Flag
          </Button>
          <Button variant="secondary" size="lg" disabled={!canFlag} onClick={() => submit('rejected')}
            className="text-danger border-danger/40 hover:bg-danger-soft">
            <X size={17} /> Reject
          </Button>
        </div>
        {(!canVerify || !canFlag) && (
          <p className="text-center text-[11px] text-ink-faint pb-2 -mt-1">
            {photoCount === 0 ? 'Capture at least one photo. ' : ''}
            {photoCount > 0 && !checksDone ? 'Tick every checklist item to verify. ' : ''}
            {!canFlag && photoCount > 0 ? 'Notes are required to flag or reject.' : ''}
          </p>
        )}
      </div>
    </Page>
  )
}
