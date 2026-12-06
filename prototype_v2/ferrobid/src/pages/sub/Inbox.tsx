/* ---------------------------------------------------------------------------
   Sub Admin / Operation Manager — enquiries and grievances (D9, D10).

   What the public Contact Us, membership request and Grievance forms feed. A
   grievance reply marked "public" appears on the filer's tracking page; an
   internal note never does.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useState } from 'react'
import { Inbox as InboxIcon, MessageSquareWarning } from 'lucide-react'
import { Page } from '../../layout/Chrome'
import { Button, Chip, EmptyState, Field, Modal, PageHeader, Segmented, Select, Textarea } from '../../components/ui'
import { useStore } from '../../store/store'
import { apiGet, apiPost, ApiError } from '../../api/client'
import { fmtDateTime } from '../../lib/format'

interface Enquiry {
  id: string; reference: string; kind: string; name: string; email: string; phone: string | null; company: string | null
  interest: string | null; message: string; status: 'new' | 'contacted' | 'closed'; note: string | null; createdAt: string
}
interface Grievance {
  id: string; reference: string; name: string; email: string; phone: string | null; category: string; subject: string
  message: string; relatedRef: string | null; status: 'open' | 'in_review' | 'resolved' | 'closed'; createdAt: string
  updates: { at: string; text: string; public: boolean; authorId: string | null }[]
}
type Tab = 'enquiries' | 'grievances'

const tone = (s: string) => (s === 'new' || s === 'open' ? 'warning' : s === 'contacted' || s === 'in_review' ? 'steel' : 'success')

export default function Inbox() {
  const pushToast = useStore((s) => s.pushToast)
  const [tab, setTab] = useState<Tab>('enquiries')
  const [data, setData] = useState<{ enquiries: Enquiry[]; grievances: Grievance[] } | null>(null)
  const [error, setError] = useState('')
  const [openEnq, setOpenEnq] = useState<Enquiry | null>(null)
  const [openGrv, setOpenGrv] = useState<Grievance | null>(null)
  const [status, setStatus] = useState('')
  const [text, setText] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    apiGet<{ enquiries: Enquiry[]; grievances: Grievance[] }>('/api/inbox')
      .then((d) => { setData(d); setError('') })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load the inbox'))
  }, [])
  useEffect(() => { load() }, [load])

  const save = async () => {
    setSaving(true)
    try {
      if (openEnq) await apiPost(`/api/inbox/enquiries/${openEnq.id}`, { status, note: text || undefined })
      if (openGrv) await apiPost(`/api/inbox/grievances/${openGrv.id}`, { status, reply: text || undefined, public: isPublic })
      pushToast({ kind: 'success', title: 'Saved' })
      setOpenEnq(null); setOpenGrv(null); setText('')
      load()
    } catch (err) {
      pushToast({ kind: 'danger', title: 'Not saved', body: err instanceof ApiError ? err.message : undefined })
    } finally { setSaving(false) }
  }

  const enquiries = data?.enquiries ?? []
  const grievances = data?.grievances ?? []
  const newCount = enquiries.filter((e) => e.status === 'new').length
  const openCount = grievances.filter((g) => g.status === 'open' || g.status === 'in_review').length

  return (
    <Page>
      <PageHeader title="Enquiries & grievances"
        sub="What visitors send through Contact Us, membership requests and the Grievance page. Reply to a grievance and the person sees it when they look up their reference."
        actions={<Segmented<Tab> value={tab} onChange={setTab} options={[
          { key: 'enquiries', label: `Enquiries${newCount ? ` (${newCount} new)` : ''}` },
          { key: 'grievances', label: `Grievances${openCount ? ` (${openCount} open)` : ''}` },
        ]} />} />

      {error && <p role="alert" className="text-sm font-semibold text-danger mb-3">{error}</p>}
      {!data && !error && <p className="text-sm text-ink-muted">Loading…</p>}

      {data && tab === 'enquiries' && (enquiries.length === 0
        ? <EmptyState icon={<InboxIcon size={32} strokeWidth={1.5} />} title="No enquiries yet" body="They appear here as soon as someone submits the form." />
        : (
          <div className="card divide-y divide-line">
            {enquiries.map((e) => (
              <div key={e.id} className="p-4 flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold">{e.name}</span>
                    {e.company && <span className="text-sm text-ink-muted">· {e.company}</span>}
                    <Chip tone={tone(e.status)}>{e.status}</Chip>
                    <Chip tone="neutral">{e.kind === 'membership' ? 'Membership request' : 'Contact'}</Chip>
                    {e.interest && <Chip tone="steel">{e.interest}</Chip>}
                  </div>
                  <p className="text-sm text-ink mt-1.5 whitespace-pre-wrap break-words">{e.message}</p>
                  <div className="text-xs text-ink-faint mt-1.5 num">{e.reference} · {e.email}{e.phone ? ` · ${e.phone}` : ''} · {fmtDateTime(e.createdAt)}</div>
                  {e.note && <div className="text-xs text-ink-muted mt-1">Note: {e.note}</div>}
                </div>
                <Button size="sm" variant="secondary" onClick={() => { setOpenEnq(e); setStatus(e.status); setText('') }}>Handle</Button>
              </div>
            ))}
          </div>
        ))}

      {data && tab === 'grievances' && (grievances.length === 0
        ? <EmptyState icon={<MessageSquareWarning size={32} strokeWidth={1.5} />} title="No grievances" body="A filed grievance appears here with its reference." />
        : (
          <div className="card divide-y divide-line">
            {grievances.map((g) => (
              <div key={g.id} className="p-4 flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold">{g.subject}</span>
                    <Chip tone={tone(g.status)}>{g.status.replace('_', ' ')}</Chip>
                    <Chip tone="neutral">{g.category}</Chip>
                  </div>
                  <p className="text-sm text-ink mt-1.5 whitespace-pre-wrap break-words">{g.message}</p>
                  <div className="text-xs text-ink-faint mt-1.5 num">{g.reference} · {g.name} · {g.email} · {fmtDateTime(g.createdAt)}{g.relatedRef ? ` · about ${g.relatedRef}` : ''}</div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => { setOpenGrv(g); setStatus(g.status); setText(''); setIsPublic(true) }}>Respond</Button>
              </div>
            ))}
          </div>
        ))}

      <Modal open={!!openEnq} onClose={() => setOpenEnq(null)} title={openEnq ? `Enquiry ${openEnq.reference}` : ''}>
        {openEnq && (
          <div className="space-y-4">
            <Field label="Status">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option>
              </Select>
            </Field>
            <Field label="Internal note"><Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="What was said or agreed" /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenEnq(null)}>Cancel</Button>
              <Button loading={saving} onClick={() => void save()}>Save</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!openGrv} onClose={() => setOpenGrv(null)} title={openGrv ? `Grievance ${openGrv.reference}` : ''} wide>
        {openGrv && (
          <div className="space-y-4">
            <div className="card bg-surface-2 border-0 p-3 text-sm whitespace-pre-wrap break-words">{openGrv.message}</div>
            {openGrv.updates.length > 0 && (
              <ul className="space-y-1.5 text-sm">
                {openGrv.updates.map((u, i) => (
                  <li key={i} className="flex gap-2"><span className="num text-xs text-ink-faint shrink-0 pt-0.5">{fmtDateTime(u.at)}</span>
                    <span>{u.text}{!u.public && <Chip tone="neutral" className="ml-2">internal</Chip>}</span></li>
                ))}
              </ul>
            )}
            <Field label="Status">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="open">Open</option><option value="in_review">In review</option>
                <option value="resolved">Resolved</option><option value="closed">Closed</option>
              </Select>
            </Field>
            <Field label="Reply" hint={isPublic ? 'Shown to the person on the tracking page and e-mailed to them.' : 'Internal note — the person never sees it.'}>
              <Textarea value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Visible to the person
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenGrv(null)}>Cancel</Button>
              <Button loading={saving} onClick={() => void save()}>Save</Button>
            </div>
          </div>
        )}
      </Modal>
    </Page>
  )
}
