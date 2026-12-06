/* ---------------------------------------------------------------------------
   Compliance (D10): public contact and grievance officer, data retention
   policy, and people's data requests.

   Nothing is pre-filled. The periods below are for legal counsel to supply; a
   class stays "unconfirmed" and nothing is ever removed on an unconfirmed
   period. Financial and legally significant classes cannot be set to delete.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useState } from 'react'
import { Page } from '../../layout/Chrome'
import { Button, Chip, Field, Input, Modal, PageHeader, Select, Textarea } from '../../components/ui'
import { useStore } from '../../store/store'
import { apiGet, apiPost, ApiError } from '../../api/client'
import { fmtDateTime } from '../../lib/format'
import type { PublicContact } from '../../api/publicApi'

interface Policy {
  dataClass: string; label: string; legal: boolean; technical: boolean
  retentionDays: number | null; action: string; status: 'unconfirmed' | 'confirmed'; note: string | null
}
interface Report extends Policy { due: number | null; willAct: boolean }
interface DataRequest {
  id: string; userId: string; who?: string; kind: 'export' | 'erasure'; status: string; reason: string | null
  outcome: string | null; createdAt: string
}

const errText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback)

export default function Compliance() {
  const pushToast = useStore((s) => s.pushToast)
  const [contact, setContact] = useState<PublicContact | null>(null)
  const [policies, setPolicies] = useState<Report[] | null>(null)
  const [requests, setRequests] = useState<DataRequest[] | null>(null)
  const [editing, setEditing] = useState<Policy | null>(null)
  const [deciding, setDeciding] = useState<DataRequest | null>(null)
  const [f, setF] = useState({ days: '', action: 'retain', status: 'unconfirmed', note: '' })
  const [decision, setDecision] = useState('fulfilled')
  const [outcome, setOutcome] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    apiGet<PublicContact>('/api/public/contact').then(setContact).catch(() => setContact({ grievanceOfficer: null, supportEmail: null, supportPhone: null, registeredAddress: null }))
    apiGet<Report[]>('/api/retention/report').then(setPolicies).catch((e) => setError(errText(e, 'Could not load retention policy')))
    apiGet<DataRequest[]>('/api/data-requests').then(setRequests).catch(() => setRequests([]))
  }, [])
  useEffect(() => { load() }, [load])

  const [c, setC] = useState({ officerName: '', officerEmail: '', officerPhone: '', officerAddress: '', supportEmail: '', supportPhone: '', registeredAddress: '' })
  useEffect(() => {
    if (!contact) return
    setC({
      officerName: contact.grievanceOfficer?.name ?? '', officerEmail: contact.grievanceOfficer?.email ?? '',
      officerPhone: contact.grievanceOfficer?.phone ?? '', officerAddress: contact.grievanceOfficer?.address ?? '',
      supportEmail: contact.supportEmail ?? '', supportPhone: contact.supportPhone ?? '', registeredAddress: contact.registeredAddress ?? '',
    })
  }, [contact])

  const saveContact = async () => {
    setBusy(true); setError('')
    try {
      const hasOfficer = c.officerName.trim() || c.officerEmail.trim()
      await apiPost('/api/settings/publicContact', { value: {
        grievanceOfficer: hasOfficer ? { name: c.officerName, email: c.officerEmail, phone: c.officerPhone, address: c.officerAddress } : null,
        supportEmail: c.supportEmail, supportPhone: c.supportPhone, registeredAddress: c.registeredAddress,
      } })
      pushToast({ kind: 'success', title: 'Contact details saved', body: 'They now show on the public Grievance page.' })
      load()
    } catch (err) { setError(errText(err, 'Could not save')) } finally { setBusy(false) }
  }

  const savePolicy = async () => {
    if (!editing) return
    setBusy(true); setError('')
    try {
      await apiPost('/api/retention', {
        dataClass: editing.dataClass, retentionDays: f.days ? Number(f.days) : null, action: f.action, status: f.status, note: f.note || undefined,
      })
      setEditing(null); load()
      pushToast({ kind: 'success', title: 'Policy saved' })
    } catch (err) { setError(errText(err, 'Could not save')) } finally { setBusy(false) }
  }

  const decide = async () => {
    if (!deciding) return
    setBusy(true)
    try {
      await apiPost(`/api/data-requests/${deciding.id}`, { decision, note: outcome || undefined })
      setDeciding(null); setOutcome(''); load()
      pushToast({ kind: 'success', title: 'Request decided' })
    } catch (err) { pushToast({ kind: 'danger', title: 'Not saved', body: errText(err, '') }) } finally { setBusy(false) }
  }

  return (
    <Page>
      <PageHeader title="Compliance"
        sub="Public contact and grievance officer, how long each kind of data is kept, and people's requests for their data. Periods are for counsel to give; nothing is invented here." />
      {error && <p role="alert" className="text-sm font-semibold text-danger mb-3">{error}</p>}

      <section className="card p-5 mb-6 space-y-4">
        <h2 className="font-bold">Public contact details</h2>
        <p className="text-sm text-ink-muted">Shown on the public Grievance page. Leave a field empty and it is not shown. A grievance officer needs at least a name and an e-mail address.</p>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Grievance officer — name"><Input value={c.officerName} onChange={(e) => setC({ ...c, officerName: e.target.value })} /></Field>
          <Field label="Grievance officer — e-mail"><Input type="email" value={c.officerEmail} onChange={(e) => setC({ ...c, officerEmail: e.target.value })} /></Field>
          <Field label="Grievance officer — phone"><Input value={c.officerPhone} onChange={(e) => setC({ ...c, officerPhone: e.target.value })} /></Field>
          <Field label="Grievance officer — address"><Input value={c.officerAddress} onChange={(e) => setC({ ...c, officerAddress: e.target.value })} /></Field>
          <Field label="Support e-mail"><Input type="email" value={c.supportEmail} onChange={(e) => setC({ ...c, supportEmail: e.target.value })} /></Field>
          <Field label="Support phone"><Input value={c.supportPhone} onChange={(e) => setC({ ...c, supportPhone: e.target.value })} /></Field>
        </div>
        <Field label="Registered address"><Textarea value={c.registeredAddress} onChange={(e) => setC({ ...c, registeredAddress: e.target.value })} /></Field>
        <div className="flex justify-end"><Button loading={busy} onClick={() => void saveContact()}>Save contact details</Button></div>
      </section>

      <section className="card mb-6 overflow-x-auto">
        <div className="p-5 pb-3"><h2 className="font-bold">Data retention</h2>
          <p className="text-sm text-ink-muted mt-1">"Records past period" counts what would fall due; nothing is removed automatically. Records marked legal hold are never deleted by the platform.</p></div>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-ink-faint border-y border-line">
            <th className="p-3">Data</th><th className="p-3">Period</th><th className="p-3">Then</th><th className="p-3">Status</th><th className="p-3 text-right">Records past period</th><th className="p-3" /></tr></thead>
          <tbody className="divide-y divide-line">
            {(policies ?? []).map((p) => (
              <tr key={p.dataClass}>
                <td className="p-3 font-semibold">{p.label}{p.legal && <Chip tone="danger" className="ml-2">legal hold</Chip>}</td>
                <td className="p-3 num">{p.retentionDays === null ? 'not set' : `${p.retentionDays} days`}</td>
                <td className="p-3">{p.action}</td>
                <td className="p-3"><Chip tone={p.status === 'confirmed' ? 'success' : 'warning'}>{p.status}</Chip></td>
                <td className="p-3 num text-right">{p.due === null ? '—' : p.due}</td>
                <td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => { setEditing(p); setF({ days: p.retentionDays ? String(p.retentionDays) : '', action: p.action, status: p.status, note: p.note ?? '' }); setError('') }}>Set</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-bold">Data requests</h2>
        {requests === null ? <p className="text-sm text-ink-muted">Loading…</p> : requests.length === 0 ? <p className="text-sm text-ink-muted">No requests.</p> : (
          <ul className="divide-y divide-line">
            {requests.map((r) => (
              <li key={r.id} className="py-3 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{r.who ?? r.userId} <Chip tone="neutral" className="ml-1">{r.kind}</Chip> <Chip tone={r.status === 'open' ? 'warning' : 'success'}>{r.status}</Chip></div>
                  {r.reason && <div className="text-sm text-ink-muted">{r.reason}</div>}
                  {r.outcome && <div className="text-sm mt-1">{r.outcome}</div>}
                  <div className="text-xs text-ink-faint num">{fmtDateTime(r.createdAt)}</div>
                </div>
                {r.status === 'open' && <Button size="sm" variant="secondary" onClick={() => { setDeciding(r); setDecision('fulfilled'); setOutcome('') }}>Decide</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Retention — ${editing.label}` : ''}>
        {editing && (
          <div className="space-y-4">
            {editing.legal && <p className="text-sm text-warning font-semibold">Financial or legally significant: it can be retained or archived, never deleted.</p>}
            <Field label="Keep for (days)" hint="Leave blank until counsel confirms a period"><Input value={f.days} className="num" inputMode="numeric" onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="After that">
              <Select value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}>
                <option value="retain">Retain</option><option value="archive">Archive</option>
                {!editing.legal && <><option value="anonymise">Anonymise</option><option value="delete">Delete</option></>}
              </Select>
            </Field>
            <Field label="Status" hint="Only a confirmed period can ever be acted on">
              <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                <option value="unconfirmed">Unconfirmed</option><option value="confirmed">Confirmed</option>
              </Select>
            </Field>
            <Field label="Who confirmed it" hint="Required to confirm, for example counsel's name and the date"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button loading={busy} onClick={() => void savePolicy()}>Save</Button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!deciding} onClose={() => setDeciding(null)} title="Decide a data request">
        {deciding && (
          <div className="space-y-4">
            {deciding.kind === 'erasure' && <p className="text-sm text-ink-muted">Fulfilling removes their personal details and closes sign-in. Anything tied to invoices, orders, ledgers or bids is kept under legal hold, and the outcome says so.</p>}
            <Field label="Decision"><Select value={decision} onChange={(e) => setDecision(e.target.value)}><option value="fulfilled">Fulfil</option><option value="declined">Decline</option></Select></Field>
            <Field label="Note to the person"><Textarea value={outcome} onChange={(e) => setOutcome(e.target.value)} /></Field>
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setDeciding(null)}>Cancel</Button><Button loading={busy} onClick={() => void decide()}>Confirm</Button></div>
          </div>
        )}
      </Modal>
    </Page>
  )
}
