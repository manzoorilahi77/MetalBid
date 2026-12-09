/* Operation Manager â€” lot pipeline as a horizontal Kanban board.

   Six columns from pending inspection through to resolved, plus an attention
   column for anything flagged or rejected. The board decides lots; it no longer
   publishes catalogues â€” that moved to Auction schedule, which is the only
   screen with the buyer preview and the CEO value threshold on it. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ShieldOff } from 'lucide-react'
import { Page } from '../../layout/Chrome'
import { PageHeader, Button, Chip, StatusChip, Tabs, cx } from '../../components/ui'
import { useStore } from '../../store/store'
import { num } from '../../lib/format'
import { useActionRefusal, useScopedLots, useScopedCatalogues } from '../../lib/useAccess'
import type { Lot } from '../../types'

type ColKey = 'pending' | 'inspected' | 'approved' | 'live' | 'resolved' | 'attention'
type Stage = 'pre' | 'post'

const COLS: { key: ColKey; stage: Stage; title: string; match: (l: Lot) => boolean; amber?: boolean }[] = [
  { key: 'pending', stage: 'pre', title: 'Pending inspection', match: (l) => l.status === 'pending_inspection' },
  { key: 'inspected', stage: 'pre', title: 'Inspected', match: (l) => l.status === 'inspected' },
  { key: 'approved', stage: 'pre', title: 'Approved', match: (l) => l.status === 'approved' },
  { key: 'live', stage: 'pre', title: 'In auction', match: (l) => l.status === 'live' },
  { key: 'resolved', stage: 'post', title: 'Resolved', match: (l) => ['sold', 'sta', 'unsold'].includes(l.status) },
  { key: 'attention', stage: 'post', title: 'Attention', match: (l) => ['flagged', 'rejected'].includes(l.status), amber: true },
]

const CARD_CAP = 8

export default function Pipeline() {
  const lots = useScopedLots()
  const catalogues = useScopedCatalogues()
  const users = useStore((s) => s.users)
  const reports = useStore((s) => s.inspectionReports)
  const resolveFlaggedLot = useStore((s) => s.resolveFlaggedLot)
  const decideLot = useStore((s) => s.decideLot)
  const pushToast = useStore((s) => s.pushToast)
  const refuseDecide = useActionRefusal('decideLot')
  const refuseResolve = useActionRefusal('resolveFlaggedLot')

  const draftCatalogues = catalogues.filter((c) => c.status === 'draft')

  /* Approved lots whose catalogue is still a private draft are the ones waiting
     on a publish — put them first so they never hide behind the card cap. */
  const awaitingPublish = (l: Lot) => draftCatalogues.some((c) => c.id === l.catalogueId)
  const byCol = COLS.map((c) => {
    const matched = lots.filter(c.match)
    return { ...c, lots: c.key === 'approved' ? [...matched].sort((a, b) => Number(awaitingPublish(b)) - Number(awaitingPublish(a))) : matched }
  })

  const measured = (l: Lot) => reports.find((r) => r.id === l.inspectionReportId)?.measuredQty ?? null

  const [stage, setStage] = useState<Stage>('pre')
  const stageCols = byCol.filter((c) => c.stage === stage)
  const stageCount = (st: Stage) => byCol.filter((c) => c.stage === st).reduce((n, c) => n + c.lots.length, 0)

  const actions = (col: ColKey, l: Lot) => {
    switch (col) {
      case 'pending':
        // Bypass is the only decision available before a yard visit, and it
        // needs a typed reason â€” so the board hands off to the approval desk
        // rather than offering a one-click skip from a Kanban card.
        return l.knownSeller ? (
          <Link to="/exec/approvals" className="block">
            <Button size="sm" variant="ghost" className="w-full text-warning hover:text-warning">
              <ShieldOff size={13} /> Bypass inspection
            </Button>
          </Link>
        ) : null
      case 'inspected':
        return (
          <div className="flex gap-1.5">
            <Button size="sm" variant="success" className="flex-1" disabled={!!refuseDecide} title={refuseDecide ?? undefined}
              onClick={() => {
                const res = decideLot(l.id, 'approved')
                pushToast(res.ok
                  ? { kind: 'success', title: `${l.lotNo} approved`, body: 'Cleared for auction, pending the rest of its catalogue.' }
                  : { kind: 'danger', title: 'Not approved', body: res.error })
              }}>
              Approve
            </Button>
            <Link to="/exec/approvals" className="flex-1">
              <Button size="sm" variant="ghost" className="w-full">Review</Button>
            </Link>
          </div>
        )
      case 'approved': {
        // Publishing lives on Auction schedule (buyer preview, schedule and the
        // CEO value threshold all sit there), so the card hands off to it.
        const cat = catalogues.find((c) => c.id === l.catalogueId)
        if (!cat) return null
        return (
          <Link to="/auction/schedule" className="block">
            {cat.status === 'draft'
              ? <Button size="sm" variant="success" className="w-full">Publish <ArrowRight size={13} /></Button>
              : <Button size="sm" variant="ghost" className="w-full">View schedule</Button>}
          </Link>
        )
      }
      case 'live':
        return l.catalogueId ? (
          <Link to={`/catalogue/${l.catalogueId}`} className="block">
            <Button size="sm" variant="ghost" className="w-full">Open auction</Button>
          </Link>
        ) : null
      case 'attention':
        return l.status === 'rejected' ? null : (
          <Button size="sm" variant="secondary" className="w-full" disabled={!!refuseResolve} title={refuseResolve ?? undefined}
            onClick={() => {
              const res = resolveFlaggedLot(l.id)
              pushToast(res.ok
                ? { kind: 'success', title: `${l.lotNo} resolved`, body: 'Returned to the inspected queue for approval.' }
                : { kind: 'danger', title: 'Could not resolve this lot', body: res.error })
            }}>
            Resolve
          </Button>
        )
      default:
        return null
    }
  }

  return (
    <Page>
      <PageHeader title="Lot pipeline" sub="Every lot on the platform, from seller submission through inspection, approval, auction and resolution." />

      {draftCatalogues.length > 0 && (
        <div className="mb-6 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
            Private catalogues â€” not visible to any buyer or seller
          </div>
          {draftCatalogues.map((c) => {
            const catLots = lots.filter((l) => l.catalogueId === c.id)
            const resolved = catLots.filter((l) => l.status === 'approved').length
            const ready = catLots.length > 0 && resolved === catLots.length
            const exec = users.find((u) => u.id === c.assignedFieldExecId)
            return (
              <div key={c.id} className="card p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="num text-sm font-bold text-ember">{c.code}</span>
                    <span className="font-semibold text-sm">{c.title}</span>
                    {ready && <Chip tone="success">Ready for market</Chip>}
                  </div>
                  <div className="text-xs text-ink-muted mt-0.5">
                    Assigned to {exec?.name ?? 'unassigned'} Â· <span className="num">{resolved}/{catLots.length}</span> lots decided
                  </div>
                </div>
                {/* Publish deliberately does not live here any more. It is one
                    press on Auction schedule, where the buyer preview, the
                    schedule and the CEO value threshold all sit together â€”
                    publishing from a pipeline board skipped every one of them. */}
                <Link to="/auction/schedule">
                  <Button size="sm" variant={ready ? 'success' : 'secondary'}>
                    {ready ? 'Take to Auction schedule' : `${resolved}/${catLots.length} lots decided`}
                    <ArrowRight size={14} />
                  </Button>
                </Link>
              </div>
            )
          })}
        </div>
      )}

      <Tabs<Stage>
        className="mb-5"
        value={stage}
        onChange={setStage}
        tabs={[
          { key: 'pre', label: 'Pre-auction', count: stageCount('pre') },
          { key: 'post', label: 'Post-auction', count: stageCount('post') },
        ]}
      />

      <div className={cx('grid grid-cols-1 gap-4 items-start', stage === 'pre' ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-2')}>
        {stageCols.map((col) => (
              <div key={col.key} className="min-w-0">
                <div className={cx('flex items-center justify-between px-3 py-2 rounded-t-2xl border border-b-0',
                  col.amber ? 'bg-warning-soft border-warning/25' : 'bg-surface-2 border-line')}>
                  <span className={cx('text-sm font-bold', col.amber ? 'text-warning' : 'text-ink')}>{col.title}</span>
                  <span className={cx('num text-xs font-bold px-2 py-0.5 rounded-full', col.amber ? 'bg-warning text-white' : 'bg-surface text-ink-muted border border-line')}>
                    {col.lots.length}
                  </span>
                </div>
                <div className={cx('rounded-b-2xl border border-t-0 p-2 space-y-2 min-h-32 bg-canvas',
                  col.amber ? 'border-warning/25' : 'border-line')}>
                  {col.lots.length === 0 && (
                    <div className="text-xs text-ink-faint text-center py-8">Nothing here</div>
                  )}
                  {col.lots.slice(0, CARD_CAP).map((l) => {
                    const m = measured(l)
                    return (
                      <div key={l.id} className="card p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="num text-xs font-bold text-ink">{l.lotNo}</span>
                          <div className="flex items-center gap-1">
                            {/* The bypass marker travels with the lot everywhere it
                                appears â€” Ops, Auction and Finance all see it. */}
                            {l.inspectionWaived && (
                              <span title={l.waivedReason ?? 'Accepted without a yard visit'}>
                                <Chip tone="warning"><ShieldOff size={10} /> Bypassed</Chip>
                              </span>
                            )}
                            <StatusChip status={l.status} />
                          </div>
                        </div>
                        <div className="text-sm font-semibold leading-tight">{l.grade} <span className="text-ink-muted font-normal">Â· {l.metal}</span></div>
                        <div className="text-xs text-ink-muted">
                          <span className="num">{num(l.indicativeQty)} {l.uom}</span> Â· {l.yard}
                        </div>
                        {m != null && (
                          <div className="text-xs text-ink-faint">Measured <span className="num text-ink-muted">{num(m)} {l.uom}</span> on inspection</div>
                        )}
                        {actions(col.key, l)}
                      </div>
                    )
                  })}
                  {col.lots.length > CARD_CAP && (
                    <div className="text-xs text-ink-faint text-center py-1.5">
                      <Chip tone="neutral">+{col.lots.length - CARD_CAP} more lots</Chip>
                    </div>
                  )}
                </div>
              </div>
        ))}
      </div>
    </Page>
  )
}
