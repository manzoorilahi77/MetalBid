/* ---------------------------------------------------------------------------
   Tax rules (decision D3): the rates a Chartered Accountant supplies, as data.

   A rule is never edited in place. To change a rate, add a rule with a later
   start date; to stop one, give it an end date. Every invoice records which
   basis it used, so any past document can be explained.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useState } from 'react'
import { Page } from '../../layout/Chrome'
import { Button, Chip, EmptyState, Field, Input, PageHeader } from '../../components/ui'
import { useStore } from '../../store/store'
import { apiGet, apiPost, ApiError } from '../../api/client'

interface Rule {
  id: string; category: string | null; hsn: string | null; gstRate: number; tcsRate: number
  reverseCharge: boolean; effectiveFrom: string; effectiveTo: string | null; note: string | null
}

const blank = { category: '', hsn: '', gstRate: '', tcsRate: '0', reverseCharge: false, effectiveFrom: '', effectiveTo: '', note: '' }

export default function TaxRules() {
  const pushToast = useStore((s) => s.pushToast)
  const cfg = useStore((s) => s.financeConfig)
  const role = useStore((s) => s.role)
  const canEdit = role === 'sub_admin' || role === 'super_admin'
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [form, setForm] = useState(blank)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const today = new Date().toISOString().slice(0, 10)

  const load = useCallback(() => {
    apiGet<Rule[]>('/api/tax-rules').then(setRules).catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load the rules'))
  }, [])
  useEffect(() => { load() }, [load])

  const set = (k: keyof typeof blank) => (v: string | boolean) => setForm((f) => ({ ...f, [k]: v }))
  const add = async () => {
    setSaving(true); setError('')
    try {
      await apiPost('/api/tax-rules', {
        category: form.category.trim() || undefined, hsn: form.hsn.trim() || undefined,
        gstRate: Number(form.gstRate), tcsRate: Number(form.tcsRate || 0), reverseCharge: form.reverseCharge,
        effectiveFrom: form.effectiveFrom, effectiveTo: form.effectiveTo || undefined, note: form.note.trim() || undefined,
      })
      setForm(blank); load()
      pushToast({ kind: 'success', title: 'Tax rule added' })
    } catch (err) { setError(err instanceof ApiError ? err.message : 'Could not add the rule') }
    finally { setSaving(false) }
  }
  const end = async (id: string) => {
    try {
      await apiPost('/api/tax-rules', { endId: id, effectiveTo: today })
      load()
    } catch (err) { pushToast({ kind: 'danger', title: 'Could not end the rule', body: err instanceof ApiError ? err.message : undefined }) }
  }

  return (
    <Page>
      <PageHeader title="Tax rules"
        sub="Rates by category and HSN, with the dates they apply from. These are entered by an administrator from what the Chartered Accountant confirms; nothing here is verified by the application." />

      <div className="card bg-warning-soft border-0 p-4 text-sm mb-5">
        <b>When no rule matches</b>, invoices use the flat rates in Financial config ({cfg.gstPct}% GST, {cfg.tcsPct}% TCS) and say so
        (&ldquo;flat default&rdquo;). Those are demonstration values until a CA confirms the real ones.
      </div>

      {error && <p role="alert" className="text-sm font-semibold text-danger mb-3">{error}</p>}
      {rules === null ? <p className="text-sm text-ink-muted">Loading…</p> : rules.length === 0 ? (
        <EmptyState title="No tax rules yet" body="Add the first rule below, or leave this empty to keep the flat rates." />
      ) : (
        <div className="card overflow-x-auto mb-6">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-ink-faint border-b border-line">
              <th className="p-3">Category</th><th className="p-3">HSN</th><th className="p-3 text-right">GST %</th><th className="p-3 text-right">TCS %</th>
              <th className="p-3">Reverse charge</th><th className="p-3">From</th><th className="p-3">To</th><th className="p-3" />
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rules.map((r) => {
                const live = r.effectiveFrom <= today && (!r.effectiveTo || r.effectiveTo >= today)
                return (
                  <tr key={r.id}>
                    <td className="p-3 font-semibold">{r.category ?? 'All categories'}{live && <Chip tone="success" className="ml-2">in force</Chip>}</td>
                    <td className="p-3 num">{r.hsn ?? '—'}</td>
                    <td className="p-3 num text-right">{r.gstRate}</td>
                    <td className="p-3 num text-right">{r.tcsRate}</td>
                    <td className="p-3">{r.reverseCharge ? 'Yes' : 'No'}</td>
                    <td className="p-3 num">{r.effectiveFrom}</td>
                    <td className="p-3 num">{r.effectiveTo ?? '—'}</td>
                    <td className="p-3 text-right">{canEdit && !r.effectiveTo && <Button size="sm" variant="ghost" onClick={() => void end(r.id)}>End today</Button>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {canEdit && (
        <div className="card p-5 space-y-4">
          <h2 className="font-bold">Add a rule</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Lot category" hint="Blank means every category"><Input value={form.category} onChange={(e) => set('category')(e.target.value)} placeholder="ferrous" /></Field>
            <Field label="HSN" hint="4 to 8 digits, shown on the invoice"><Input value={form.hsn} onChange={(e) => set('hsn')(e.target.value.replace(/\D/g, ''))} maxLength={8} className="num" /></Field>
            <Field label="GST rate (%)"><Input value={form.gstRate} onChange={(e) => set('gstRate')(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className="num" /></Field>
            <Field label="TCS rate (%)"><Input value={form.tcsRate} onChange={(e) => set('tcsRate')(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className="num" /></Field>
            <Field label="Applies from"><Input type="date" value={form.effectiveFrom} onChange={(e) => set('effectiveFrom')(e.target.value)} /></Field>
            <Field label="Applies until" hint="Blank means open-ended"><Input type="date" value={form.effectiveTo} onChange={(e) => set('effectiveTo')(e.target.value)} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.reverseCharge} onChange={(e) => set('reverseCharge')(e.target.checked)} /> Reverse charge applies (the buyer accounts for the GST)
          </label>
          <Field label="Note" hint="Who confirmed it and on what basis"><Input value={form.note} onChange={(e) => set('note')(e.target.value)} /></Field>
          <div className="flex justify-end">
            <Button loading={saving} disabled={!form.gstRate || !form.effectiveFrom} onClick={() => void add()}>Add rule</Button>
          </div>
        </div>
      )}
    </Page>
  )
}
