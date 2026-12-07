/* Become a Seller — KYC wizard: business details, documents, bank.
   FB-009: identifiers are validated as typed, the documents are really
   uploaded (kind 'kyc'), and the bank account is registered for review. */
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BadgeCheck, CheckCircle2, ClipboardCheck, Clock3, FileCheck2, Percent, Upload, UserRound,
} from 'lucide-react'
import { Page } from '../../layout/Chrome'
import { Button, Chip, EmptyState, Field, Input, PageHeader, Textarea, Toggle, cx } from '../../components/ui'
import { useStore } from '../../store/store'
import { useCmsPage } from '../../api/hooks/useCmsPage'
import { apiUpload, ApiError } from '../../api/client'
import { gstinProblem, panProblem, ifscProblem, gstinPanMismatch, normalizeId, panOfGstin } from '../../lib/validators'

const DOCS = [
  { key: 'gst', label: 'GST registration certificate', hint: 'PDF or JPG, up to 5 MB' },
  { key: 'pan', label: 'PAN card (firm)', hint: 'PDF or JPG, up to 5 MB' },
  { key: 'cheque', label: 'Cancelled cheque', hint: 'For bank account verification' },
]

const STEPS = ['Business details', 'Documents', 'Bank & declaration']

export default function BecomeSeller() {
  const me = useStore((s) => s.currentUser)
  const switchRole = useStore((s) => s.switchRole)
  const submitKyc = useStore((s) => s.submitKyc)
  const registerBankAccount = useStore((s) => s.registerBankAccount)
  const pushToast = useStore((s) => s.pushToast)
  const cms = useCmsPage('/buyer/kyc')
  const navigate = useNavigate()

  const [step, setStep] = useState(0)
  const [firm, setFirm] = useState(me?.firm ?? '')
  const [gstin, setGstin] = useState(me?.gstin ?? '')
  const [pan, setPan] = useState('')
  const [address, setAddress] = useState(me?.city ?? '')
  const [attached, setAttached] = useState<Record<string, string>>({})   // doc key -> file name
  const [uploading, setUploading] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<Record<string, string>>({})
  const [bankName, setBankName] = useState('')
  const [account, setAccount] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [declared, setDeclared] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const fileInput = useRef<HTMLInputElement>(null)
  const pendingDoc = useRef<string | null>(null)

  if (!me) {
    return (
      <Page>
        <EmptyState
          icon={<UserRound size={32} strokeWidth={1.5} />}
          title="Sign in to apply as a seller"
          body="Seller KYC is linked to your existing ferroBid account."
          action={<Link to="/login"><Button>Sign in</Button></Link>}
        />
      </Page>
    )
  }

  const gstinError = gstinProblem(gstin)
  const panError = panProblem(pan) ?? (!gstinError ? gstinPanMismatch(gstin, pan) : null)
  const ifscError = ifscProblem(ifsc)
  const accountError = /^\d{9,18}$/.test(account) ? null : 'Account number is 9 to 18 digits'
  const touch = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }))
  const shown = (k: string, msg: string | null) => (touched[k] && msg ? msg : undefined)

  const step1Ok = firm.trim() && !gstinError && !panError && address.trim()
  const step2Ok = DOCS.every((d) => attached[d.key])
  const step3Ok = bankName.trim() && !accountError && !ifscError && declared

  const attach = async (key: string, file: File) => {
    setUploading(key)
    setUploadError((e) => ({ ...e, [key]: '' }))
    try {
      await apiUpload(file, { kind: 'kyc', entityType: 'user', entityId: me.id, altText: key })
      setAttached((a) => ({ ...a, [key]: file.name }))
    } catch (err) {
      setUploadError((e) => ({ ...e, [key]: err instanceof ApiError ? err.message : 'Upload failed. Try again.' }))
    } finally {
      setUploading(null)
    }
  }
  const submit = () => {
    registerBankAccount(bankName.trim(), account, normalizeId(ifsc), firm.trim())
    submitKyc({ gstin: normalizeId(gstin), pan: normalizeId(pan), firm: firm.trim() })
    pushToast({
      kind: 'success',
      title: 'Seller KYC submitted',
      body: 'Our team verifies your GSTIN, documents and bank details, usually within 1 business day.',
    })
  }

  return (
    <Page>
      {/* The same wizard serves two doors: a buyer applying to sell, and a
          seller account that registered directly and still has to be verified
          before it can submit anything. Only the framing differs. */}
      <PageHeader
        title={me.role === 'seller' ? 'Seller verification' : 'Become a seller'}
        sub={me.role === 'seller'
          ? 'We verify every seller before their material goes in front of buyers. Submit your firm details once and Operations takes it from there.'
          : 'List surplus metal, scrap and idle assets for approved bidders to bid on. One-time KYC, then our team handles the rest.'}
      />

      {/* -------------------------- value props band -------------------------- */}
      {cms.on('value_props') && (
        <div className="grid sm:grid-cols-3 gap-3 mb-8">
          <div className="card p-4 flex items-start gap-3">
            <span className="size-9 rounded-xl bg-ember-soft text-ember-strong flex items-center justify-center shrink-0"><Percent size={17} /></span>
            <div>
              <div className="font-semibold text-sm">0% listing fee</div>
              <div className="text-xs text-ink-muted mt-0.5">Pay only a success commission when your lot sells.</div>
            </div>
          </div>
          <div className="card p-4 flex items-start gap-3">
            <span className="size-9 rounded-xl bg-success-soft text-success flex items-center justify-center shrink-0"><Clock3 size={17} /></span>
            <div>
              <div className="font-semibold text-sm">Buyers pay you directly</div>
              <div className="text-xs text-ink-muted mt-0.5">The platform charges commission and does not hold sale proceeds.</div>
            </div>
          </div>
          <div className="card p-4 flex items-start gap-3">
            <span className="size-9 rounded-xl bg-steel-soft text-steel-strong flex items-center justify-center shrink-0"><ClipboardCheck size={17} /></span>
            <div>
              <div className="font-semibold text-sm">We inspect & catalogue for you</div>
              <div className="text-xs text-ink-muted mt-0.5">Field executives inspect and catalogue lots before they go live.</div>
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------- states ---------------------------------- */}
      {me.sellerVerified ? (
        <div className="card p-8 max-w-xl mx-auto text-center border-l-4 border-l-success">
          <BadgeCheck size={40} className="text-success mx-auto" />
          <h2 className="font-display text-xl font-bold mt-3">You're a verified seller</h2>
          <p className="text-sm text-ink-muted mt-1.5">
            {me.firm} is KYC-verified for selling on ferroBid. Submit lots for inspection and track live auctions from your seller workspace.
          </p>
          <Button className="mt-5" onClick={() => { switchRole('seller'); navigate('/seller') }}>
            Switch to seller workspace
          </Button>
        </div>
      ) : me.kycStatus === 'pending' ? (
        <div className="card p-8 max-w-xl mx-auto text-center border-l-4 border-l-steel">
          <FileCheck2 size={40} className="text-steel mx-auto" />
          <h2 className="font-display text-xl font-bold mt-3">KYC under review</h2>
          <Chip tone="steel" className="mt-2">Verification in progress</Chip>
          <p className="text-sm text-ink-muted mt-3">
            Our compliance team is verifying your GSTIN, PAN and bank details. You'll be notified within 1 business day.
          </p>
        </div>
      ) : (
        <div className="card max-w-2xl mx-auto overflow-hidden">
          {/* ------------------------- step progress -------------------------- */}
          <div className="px-6 pt-5 pb-4 border-b border-line">
            <ol className="flex items-start">
              {STEPS.map((label, i) => {
                const done = i < step
                const current = i === step
                return (
                  <li key={label} className="flex-1 flex flex-col items-center relative">
                    {i > 0 && (
                      <span className={cx('absolute top-4 right-1/2 w-full h-0.5 -translate-y-1/2', i <= step ? 'bg-ember' : 'bg-line')} />
                    )}
                    <span className={cx('relative z-10 size-8 rounded-full border-2 flex items-center justify-center text-xs font-bold num',
                      done ? 'bg-ember border-ember text-white'
                        : current ? 'bg-ember-soft border-ember text-ember-strong'
                          : 'bg-surface border-line-strong text-ink-faint')}>
                      {done ? <CheckCircle2 size={15} /> : i + 1}
                    </span>
                    <span className={cx('mt-1.5 text-[11px] font-semibold text-center leading-tight px-1',
                      current ? 'text-ember' : done ? 'text-ink' : 'text-ink-faint')}>
                      {label}
                    </span>
                  </li>
                )
              })}
            </ol>
          </div>

          <div className="p-6">
            {step === 0 && (
              <div className="space-y-4">
                <Field label="Firm / trade name">
                  <Input value={firm} onChange={(e) => setFirm(e.target.value)} placeholder="e.g. Mehta Metals & Alloys" />
                </Field>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="GSTIN" hint={shown('gstin', gstinError) ?? '15-character GST identification number'}>
                    <Input value={gstin} aria-invalid={!!shown('gstin', gstinError)} onBlur={touch('gstin')}
                      onChange={(e) => {
                        const v = e.target.value.toUpperCase().replace(/\s/g, '')
                        setGstin(v)
                        /* The PAN is characters 3-12 of a GSTIN: offer it once the GSTIN is whole. */
                        if (v.length === 15 && !gstinProblem(v) && !pan) setPan(panOfGstin(v))
                      }}
                      placeholder="27AAACM1234F1Z5" className="num" maxLength={15} />
                  </Field>
                  <Field label="PAN (firm)" hint={shown('pan', panError) ?? 'Must match the PAN inside the GSTIN'}>
                    <Input value={pan} aria-invalid={!!shown('pan', panError)} onBlur={touch('pan')}
                      onChange={(e) => setPan(e.target.value.toUpperCase().replace(/\s/g, ''))} placeholder="AAACM1234F" className="num" maxLength={10} />
                  </Field>
                </div>
                <Field label="Registered address" hint="Material pickup yards can be added later per lot.">
                  <Textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Plot, street, city, state, PIN" />
                </Field>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-3">
                <p className="text-sm text-ink-muted">Attach the three documents below — our team cross-verifies them against the GST portal.</p>
                <input ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" tabIndex={-1}
                  aria-label="Choose a KYC document"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    const key = pendingDoc.current
                    e.target.value = ''
                    if (file && key) void attach(key, file)
                  }} />
                {DOCS.map((d) => {
                  const done = attached[d.key]
                  return (
                    <div key={d.key}>
                    <button type="button" disabled={uploading !== null}
                      onClick={() => { pendingDoc.current = d.key; fileInput.current?.click() }}
                      className={cx('w-full rounded-xl border-2 border-dashed p-4 flex items-center gap-3 text-left transition-colors',
                        done ? 'border-success/50 bg-success-soft' : 'border-line-strong hover:border-ember/50 hover:bg-surface-2')}>
                      <span className={cx('size-10 rounded-xl flex items-center justify-center shrink-0',
                        done ? 'bg-success text-white' : 'bg-surface-2 text-ink-muted')}>
                        {done ? <CheckCircle2 size={18} /> : <Upload size={18} />}
                      </span>
                      <span className="min-w-0">
                        <span className={cx('block text-sm font-semibold', done && 'text-success')}>
                          {d.label}{done && ' — attached ✓'}
                        </span>
                        <span className="block text-xs text-ink-faint mt-0.5">
                          {uploading === d.key ? 'Uploading…' : done ? `${done} · click to replace` : `${d.hint} · click to choose a file`}
                        </span>
                      </span>
                    </button>
                    {uploadError[d.key] && <p role="alert" className="text-xs font-semibold text-danger mt-1.5 ml-1">{uploadError[d.key]}</p>}
                    </div>
                  )
                })}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Bank name">
                    <Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="HDFC Bank" />
                  </Field>
                  <Field label="Bank account number" hint={shown('account', accountError) ?? 'Settlements are paid here within T+2.'}>
                    <Input value={account} aria-invalid={!!shown('account', accountError)} onBlur={touch('account')}
                      onChange={(e) => setAccount(e.target.value.replace(/\D/g, ''))} placeholder="50100223344556" className="num" maxLength={18} />
                  </Field>
                  <Field label="IFSC" hint={shown('ifsc', ifscError) ?? 'Bank branch code, 11 characters'}>
                    <Input value={ifsc} aria-invalid={!!shown('ifsc', ifscError)} onBlur={touch('ifsc')}
                      onChange={(e) => setIfsc(e.target.value.toUpperCase().replace(/\s/g, ''))} placeholder="HDFC0000060" className="num" maxLength={11} />
                  </Field>
                </div>
                <div className="card bg-surface-2 p-4">
                  <Toggle
                    checked={declared}
                    onChange={setDeclared}
                    label={
                      <span className="text-sm font-medium leading-snug">
                        I declare that the material I list is owned by my firm, free of encumbrance, and sold on an as-is-where-is basis under ferroBid's seller terms.
                      </span>
                    }
                  />
                </div>
              </div>
            )}

            {/* --------------------------- wizard nav --------------------------- */}
            <div className="flex items-center justify-between mt-6 pt-4 border-t border-line">
              <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
                Back
              </Button>
              {step < 2 ? (
                <Button
                  disabled={step === 0 ? !step1Ok : !step2Ok}
                  onClick={() => setStep((s) => s + 1)}
                  title={step === 0 && !step1Ok ? 'Fill all business details to continue' : step === 1 && !step2Ok ? 'Attach all three documents to continue' : undefined}
                >
                  Continue
                </Button>
              ) : (
                <Button
                  disabled={!step3Ok}
                  title={!step3Ok ? 'Enter valid bank details and accept the declaration' : undefined}
                  onClick={submit}
                >
                  Submit for verification
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </Page>
  )
}
