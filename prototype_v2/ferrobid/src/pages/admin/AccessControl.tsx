/* ---------------------------------------------------------------------------
   Roles & permissions — the four access tabs on User accounts.

   · Role permissions — what every holder of a role can open and do, section by
     section, plus the role-wide settings (data scope, money limits, special
     capabilities).
   · User access — one person's exceptions on top of their role: a section
     added or taken away, a section lent from another desk, a wider scope or a
     higher limit, with a reason and an optional end date.
   · Permission reference — every section against every role, read-only.
   · Changes — every access change, from the audit trail.

   The rules (who may change what) live in application/accessControl.ts; this
   screen only greys out what the store would refuse anyway, so the reason is
   on the button rather than in an error toast.
--------------------------------------------------------------------------- */
import { Fragment, useMemo, useState } from 'react'
import { CalendarClock, Info, Lock, Minus, Plus, RotateCcw, Search } from 'lucide-react'
import {
  Avatar, Button, Chip, Field, Input, Select, Toggle, cx,
} from '../../components/ui'
import { ROLE_LABEL, useStore } from '../../store/store'
import { fmtDate, relTime } from '../../lib/format'
import {
  ACCESS_ACTIONS, ACCESS_CATEGORIES, ACCESS_MODULES, ACTION_HINT, ACTION_LABEL, BORROWED_CATEGORY, CAPABILITIES,
  LIMIT_KINDS, LIMIT_STEPS, MANAGED_ROLES, REGIONS, SCOPE_LABEL, SUB_ADMIN_LIMIT_CAP, SUB_ADMIN_PROTECTED_ROLES,
  activeUserRecord, defaultPermissions, describeKey, effectivePermissions, effectiveSettings, isManagedRole, isoDay,
  limitAmount, limitLabel, lockReason, permKey, rolePermissions, roleSettings,
  type AccessAction, type AccessModule, type ManagedRole,
} from '../../lib/access'
import type { AccessLimit, AccessScope, AccessSettings, Role, User, UserAccessExtension } from '../../types'

const LETTER: Record<AccessAction, string> = { view: 'V', create: 'C', edit: 'E', approve: 'A', void: 'D', export: 'X' }

type Level = 'none' | 'view' | 'manage' | 'full'
const LEVEL_ACTIONS: Record<Level, AccessAction[]> = {
  none: [], view: ['view', 'export'], manage: ['view', 'create', 'edit', 'export'], full: [...ACCESS_ACTIONS],
}

/* ------------------------------ shared bits ------------------------------ */

function useActor() {
  const role = useStore((s) => s.role)
  const me = useStore((s) => s.currentUser)
  const policy = useStore((s) => s.accessPolicy)
  const isSub = role === 'sub_admin'
  /* What a Sub Admin may hand out: what their own role holds. */
  const ceiling = useMemo(() => (isSub ? new Set(rolePermissions(policy, 'sub_admin')) : null), [isSub, policy])
  return { role, me, isSub, ceiling }
}

function say(r: { ok: boolean; error?: string }, title: string, body?: string) {
  const push = useStore.getState().pushToast
  if (!r.ok) push({ kind: 'danger', title: 'Not saved', body: r.error })
  else push({ kind: 'success', title, body })
  return r.ok
}

function CategoryFilter({ value, onChange, extra }: { value: string; onChange: (v: string) => void; extra?: string[] }) {
  const cats = ['All', ...ACCESS_CATEGORIES, ...(extra ?? [])]
  return (
    <div className="flex flex-wrap gap-1.5">
      {cats.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)}
          className={cx('h-8 px-3 rounded-full border text-[12.5px] font-semibold transition-colors',
            value === c ? 'bg-ink text-canvas border-ink' : 'bg-surface border-line text-ink-muted hover:text-ink hover:border-line-strong')}>
          {c}
        </button>
      ))}
    </div>
  )
}

function EnforcementNote() {
  return (
    <div className="card bg-surface-2 border-0 p-3.5 text-[12.5px] text-ink-muted flex gap-2.5">
      <Info size={15} className="shrink-0 mt-0.5 text-steel" />
      <div>
        <strong className="text-ink">What takes effect:</strong> every ticked cell. View opens the menu, the page and its
        data; Create, Edit, Approve and Void are checked by the action itself, so taking one away refuses it and lending one
        lets that person do it; Export shows or hides the download. Money approval limits, log in as, password resets,
        platform announcements, after-hours working, masking of other people’s phone numbers and GSTINs, and data scope
        (region, yard or assigned work) are enforced too. Locked cells are never the admin's to give — live-sale floor controls,
        bidding and EMD funding stay with their own roles.
      </div>
    </div>
  )
}

function ReasonFooter({ reason, setReason, until, setUntil, dirty, summary, onSave, onDiscard, extra, saveLabel = 'Save changes' }: {
  reason: string; setReason: (v: string) => void
  until?: string; setUntil?: (v: string) => void
  dirty: boolean; summary: string[]; onSave: () => void; onDiscard: () => void; extra?: React.ReactNode; saveLabel?: string
}) {
  return (
    <div className="card p-4 sticky bottom-3 z-10 shadow-[0_18px_40px_-24px_rgb(0_0_0/0.45)] border-line-strong">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1 min-w-[260px]">
          <div className="text-[13px] font-semibold">
            {dirty ? `${summary.length} change${summary.length === 1 ? '' : 's'} not saved` : 'No unsaved changes'}
          </div>
          {dirty && (
            <ul className="mt-1 text-xs text-ink-muted space-y-0.5 max-h-24 overflow-y-auto">
              {summary.slice(0, 8).map((l) => <li key={l}>{l}</li>)}
              {summary.length > 8 && <li>…and {summary.length - 8} more</li>}
            </ul>
          )}
        </div>
        <Field label="Reason (goes on the record)" className="flex-1 min-w-[240px]">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Covering refunds while Priya is on leave" />
        </Field>
        {setUntil && (
          <Field label="Ends on (optional)" className="w-44">
            <Input type="date" value={until ?? ''} onChange={(e) => setUntil(e.target.value)} />
          </Field>
        )}
        <div className="flex items-end gap-2 self-end">
          {extra}
          <Button variant="ghost" disabled={!dirty} onClick={onDiscard}>Discard</Button>
          <Button disabled={!dirty || reason.trim().length < 5} onClick={onSave} title={reason.trim().length < 5 ? 'Give a reason first' : undefined}>
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------- the matrix ------------------------------- */

type CellState = { on: boolean; base: boolean; locked: string; ceilingBlocked: boolean }

function PermissionMatrix({ role, perms, base, category, onToggle, onLevel, readOnly, ceiling, onlyChanged }: {
  role: Role
  perms: Set<string>
  /** In person mode, what their role gives — cells that differ are marked. */
  base?: Set<string>
  category: string
  onToggle: (key: string, on: boolean) => void
  onLevel: (m: AccessModule, level: Level) => void
  readOnly?: boolean
  /** A Sub Admin may only switch on what this set holds (or `base` had). */
  ceiling?: Set<string> | null
  onlyChanged?: boolean
}) {
  const modules = ACCESS_MODULES.filter((m) => category === 'All' || m.category === category)
  const cell = (key: string): CellState => {
    const baseOn = base ? base.has(key) : false
    return {
      on: perms.has(key), base: baseOn, locked: lockReason(role, key),
      ceilingBlocked: !!ceiling && !perms.has(key) && !ceiling.has(key) && !baseOn
        && !(base === undefined && defaultPermissions(role as ManagedRole).includes(key)),
    }
  }
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm min-w-[940px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-ink-faint border-b border-line">
            <th className="px-4 py-2.5">Module › section</th>
            {ACCESS_ACTIONS.map((a) => (
              <th key={a} className="px-1.5 py-2.5 text-center w-[98px]" title={ACTION_HINT[a]}>{ACTION_LABEL[a]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {modules.map((m) => {
            const sections = m.sections.filter((s) => !onlyChanged || !base
              || s.actions.some((a) => perms.has(permKey(s.id, a)) !== base.has(permKey(s.id, a))))
            if (!sections.length) return null
            const lent = m.sections.every((s) => lockReason(role, permKey(s.id, 'view')))
            return (
              <Fragment key={m.key}>
                <tr className="bg-surface-2/70 border-y border-line">
                  <td className="px-4 py-2" colSpan={7}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-[13.5px]">{m.label}</span>
                      <span className="text-[11px] text-ink-faint">{m.category}</span>
                      {m.extendable && <Chip tone="steel" className="h-5 text-[10.5px]">Can be lent</Chip>}
                      {m.fixedView && <Chip className="h-5 text-[10.5px]">Everyone keeps View</Chip>}
                      {lent && <Chip className="h-5 text-[10.5px]"><Lock size={10} /> Not for this role</Chip>}
                      {m.note && <span className="basis-full text-[11.5px] text-ink-faint">{m.note}</span>}
                      {!readOnly && !lent && (
                        <div className="ml-auto flex items-center gap-1">
                          <span className="text-[11px] text-ink-faint mr-1">Set all:</span>
                          {(['none', 'view', 'manage', 'full'] as Level[]).map((l) => (
                            <button key={l} type="button" onClick={() => onLevel(m, l)}
                              className="h-6 px-2 rounded-md border border-line bg-surface text-[11.5px] font-semibold text-ink-muted hover:text-ink hover:border-line-strong capitalize">
                              {l}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
                {sections.map((s) => (
                  <tr key={s.id} className="border-b border-line/70 hover:bg-surface-2/40">
                    <td className="px-4 py-2">
                      <div className="font-semibold text-[13px]">{s.label}</div>
                      <div className="num text-[11px] text-ink-faint">{s.paths.map((p) => p.replace('/*', '/…')).join(' · ')}</div>
                    </td>
                    {ACCESS_ACTIONS.map((a) => {
                      if (!s.actions.includes(a)) return <td key={a} className="text-center text-ink-faint/60">—</td>
                      const key = permKey(s.id, a)
                      const c = cell(key)
                      const fixed = !!m.fixedView && a === 'view'
                      if (c.locked) {
                        return (
                          <td key={a} className="px-1.5 py-2 text-center" title={c.locked}>
                            <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-surface-2 text-ink-faint text-[12px] font-semibold">
                              <Lock size={12} /> {ACTION_LABEL[a]}
                            </span>
                          </td>
                        )
                      }
                      const diff = base && c.on !== c.base
                      const disabled = readOnly || fixed || c.ceilingBlocked
                      return (
                        <td key={a} className="px-1.5 py-2 text-center">
                          <label title={fixed ? 'Every signed-in account keeps this'
                            : c.ceilingBlocked ? 'The Sub Admin role does not hold this, so a Sub Admin cannot give it'
                              : `${ACTION_LABEL[a]} — ${ACTION_HINT[a]}`}
                            className={cx('relative inline-flex items-center gap-1.5 h-8 pl-2 pr-2.5 rounded-lg border text-[12px] font-semibold transition-colors',
                              diff && c.on ? 'border-ember bg-ember-soft text-ink ring-1 ring-ember/60'
                                : diff ? 'border-danger/60 bg-danger-soft text-danger ring-1 ring-danger/50'
                                  : (c.on || fixed) ? 'border-ember/50 bg-ember-soft/40 text-ink' : 'border-line bg-surface text-ink-muted',
                              disabled ? 'opacity-55' : 'cursor-pointer hover:border-ink/30')}>
                            <input type="checkbox" className="size-4 accent-[var(--color-ember)]"
                              checked={c.on || fixed} disabled={disabled}
                              onChange={(e) => onToggle(key, e.target.checked)} aria-label={describeKey(key)} />
                            {ACTION_LABEL[a]}
                            {diff && (
                              <span className={cx('absolute -top-1 -right-1 size-3.5 rounded-full grid place-items-center text-white',
                                c.on ? 'bg-ember' : 'bg-danger')}>
                                {c.on ? <Plus size={9} strokeWidth={3} /> : <Minus size={9} strokeWidth={3} />}
                              </span>
                            )}
                          </label>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Toggle one key in a set, keeping View and the other actions consistent:
 *  any action needs View, and taking View away takes the section with it. */
function toggled(set: Set<string>, key: string, on: boolean, role: Role): Set<string> {
  const next = new Set(set)
  const [sectionId, action] = key.split(':')
  const section = ACCESS_MODULES.flatMap((m) => m.sections).find((s) => s.id === sectionId)!
  if (on) {
    next.add(key)
    const view = permKey(sectionId, 'view')
    if (action !== 'view' && !lockReason(role, view)) next.add(view)
  } else {
    next.delete(key)
    if (action === 'view') for (const a of section.actions) next.delete(permKey(sectionId, a))
  }
  return next
}

function leveled(set: Set<string>, m: AccessModule, level: Level, role: Role, allowed: (k: string) => boolean): Set<string> {
  const next = new Set(set)
  for (const s of m.sections) {
    for (const a of s.actions) {
      const key = permKey(s.id, a)
      if (lockReason(role, key) || (m.fixedView && a === 'view')) continue
      if (LEVEL_ACTIONS[level].includes(a)) { if (allowed(key)) next.add(key) } else next.delete(key)
    }
  }
  return next
}

function diffLines(before: Set<string>, after: Set<string>): string[] {
  const out: string[] = []
  for (const k of after) if (!before.has(k)) out.push(`+ ${describeKey(k)}`)
  for (const k of before) if (!after.has(k)) out.push(`− ${describeKey(k)}`)
  return out
}

function settingsLines(before: AccessSettings, after: AccessSettings): string[] {
  const out: string[] = []
  if (before.scope !== after.scope) out.push(`Data scope: ${SCOPE_LABEL[before.scope]} → ${SCOPE_LABEL[after.scope]}`)
  if (before.regions.join() !== after.regions.join()) out.push(`Regions: ${after.regions.join(', ') || 'none'}`)
  if (before.yards.join() !== after.yards.join()) out.push(`Yards: ${after.yards.join(', ') || 'none'}`)
  for (const l of LIMIT_KINDS) {
    if (before.limits[l.key] !== after.limits[l.key]) out.push(`${l.label}: ${limitLabel(before.limits[l.key])} → ${limitLabel(after.limits[l.key])}`)
  }
  for (const c of CAPABILITIES) {
    if (!!before.caps[c.key] !== !!after.caps[c.key]) out.push(`${after.caps[c.key] ? '+' : '−'} ${c.label}`)
  }
  return out
}

/* ------------------------- settings (role-wide) -------------------------- */

function SettingsEditor({ value, base, onChange, readOnly, isSub, role }: {
  value: AccessSettings
  /** What the role gives, in person mode — differences are marked. */
  base?: AccessSettings
  onChange: (v: AccessSettings) => void
  readOnly?: boolean
  isSub: boolean
  role: Role
}) {
  const yards = useStore((s) => s.masterYards)
  const customer = role === 'buyer' || role === 'seller'
  const mark = (changed: boolean) => (base && changed ? 'ring-1 ring-ember/60 rounded-xl' : '')
  const scopes = (Object.keys(SCOPE_LABEL) as AccessScope[]).filter((k) => (customer ? k === 'own' : k !== 'own'))
  const toggleList = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item])
  return (
    <div className="grid lg:grid-cols-3 gap-4 items-start">
      <div className="card p-4 space-y-3">
        <div className="font-display font-bold text-[14px]">Data scope</div>
        <p className="text-xs text-ink-muted -mt-2">Which lots and catalogues they see and act on in Operations, Field and the Auction desk’s planning screens. Nothing picked means every one.</p>
        <Select value={value.scope} disabled={readOnly || customer} className={mark(!!base && base.scope !== value.scope)}
          onChange={(e) => onChange({ ...value, scope: e.target.value as AccessScope })}>
          {scopes.map((k) => <option key={k} value={k}>{SCOPE_LABEL[k]}</option>)}
        </Select>
        {value.scope === 'region' && (
          <div className="flex flex-wrap gap-1.5">
            {REGIONS.map((r) => (
              <button key={r} type="button" disabled={readOnly} onClick={() => onChange({ ...value, regions: toggleList(value.regions, r) })}
                className={cx('h-7 px-2.5 rounded-full border text-xs font-semibold',
                  value.regions.includes(r) ? 'bg-steel text-white border-steel' : 'bg-surface border-line text-ink-muted')}>
                {r}
              </button>
            ))}
            {!value.regions.length && <span className="text-xs text-ink-faint">Every region until you pick some</span>}
          </div>
        )}
        {value.scope === 'assigned' && (
          <span className="text-xs text-ink-faint">Only catalogues assigned to them for inspection, and their lots.</span>
        )}
        {value.scope === 'yard' && (
          <div className="flex flex-wrap gap-1.5">
            {yards.filter((y) => y.active).map((y) => (
              <button key={y.id} type="button" disabled={readOnly} onClick={() => onChange({ ...value, yards: toggleList(value.yards, y.name) })}
                className={cx('h-7 px-2.5 rounded-full border text-xs font-semibold',
                  value.yards.includes(y.name) ? 'bg-steel text-white border-steel' : 'bg-surface border-line text-ink-muted')}>
                {y.name}
              </button>
            ))}
            {!value.yards.length && <span className="text-xs text-ink-faint">Every yard until you pick some</span>}
          </div>
        )}
      </div>

      <div className="card p-4 space-y-3">
        <div className="font-display font-bold text-[14px]">Money approval limits</div>
        <p className="text-xs text-ink-muted -mt-2">Up to what amount they may approve, where they hold Approve.</p>
        {LIMIT_KINDS.map((l) => (
          <Field key={l.key} label={l.label}>
            <Select value={value.limits[l.key]} disabled={readOnly || customer}
              className={mark(!!base && base.limits[l.key] !== value.limits[l.key])}
              onChange={(e) => onChange({ ...value, limits: { ...value.limits, [l.key]: e.target.value as AccessLimit } })}>
              {LIMIT_STEPS.map((s) => {
                const over = isSub && limitAmount(s.key) > limitAmount(SUB_ADMIN_LIMIT_CAP) && s.key !== value.limits[l.key]
                return <option key={s.key} value={s.key} disabled={over}>{s.label}{over ? ' — Super Admin only' : ''}</option>
              })}
            </Select>
          </Field>
        ))}
      </div>

      <div className="card p-4 space-y-2.5">
        <div className="font-display font-bold text-[14px]">Special capabilities</div>
        <p className="text-xs text-ink-muted -mt-1.5">Powers that cut across every screen.</p>
        {CAPABILITIES.map((c) => {
          const on = !!value.caps[c.key]
          const blocked = isSub && c.key === 'impersonate' && !on
          const changed = !!base && !!base.caps[c.key] !== on
          return (
            <div key={c.key} className={cx('flex items-start justify-between gap-3 p-2 -mx-2', mark(changed))}>
              <div>
                <div className="text-[13px] font-semibold flex items-center gap-1.5">
                  {c.label}
                  <Chip tone={c.tier === 'Critical' ? 'danger' : c.tier === 'Sensitive' ? 'warning' : 'neutral'} className="h-5 text-[10px] px-1.5">{c.tier}</Chip>
                  {c.recorded && <span title="Saved and shown, not yet enforced"><Chip className="h-5 text-[10px] px-1.5">Recorded</Chip></span>}
                </div>
                <div className="text-[11.5px] text-ink-faint">{blocked ? 'Only a Super Admin can grant this.' : c.hint}</div>
              </div>
              <div className={cx((readOnly || blocked || customer) && 'opacity-40 pointer-events-none')}>
                <Toggle checked={on} onChange={(v) => onChange({ ...value, caps: { ...value.caps, [c.key]: v } })} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ============================ Role permissions ============================ */

export function RolePermissionsTab() {
  const policy = useStore((s) => s.accessPolicy)
  const now = useStore((s) => s.now)
  const users = useStore((s) => s.users)
  const saveRoleAccess = useStore((s) => s.saveRoleAccess)
  const resetRoleAccess = useStore((s) => s.resetRoleAccess)
  const { isSub, ceiling } = useActor()

  const [role, setRole] = useState<ManagedRole>('finance_admin')
  const [category, setCategory] = useState('All')
  const [draft, setDraft] = useState<Set<string> | null>(null)
  const [sDraft, setSDraft] = useState<AccessSettings | null>(null)
  const [reason, setReason] = useState('')

  const saved = useMemo(() => new Set(rolePermissions(policy, role)), [policy, role])
  const savedSettings = roleSettings(policy, role)
  const perms = draft ?? saved
  const settings = sDraft ?? savedSettings
  const locked = isSub && SUB_ADMIN_PROTECTED_ROLES.includes(role)
  const lines = [...diffLines(saved, perms), ...settingsLines(savedSettings, settings)]
  const dirty = lines.length > 0
  const holders = users.filter((u) => u.role === role && (u.accountStatus ?? 'active') === 'active').length
  const record = policy.roles[role]
  const defaults = useMemo(() => new Set(defaultPermissions(role)), [role])
  const allowed = (k: string) => !ceiling || ceiling.has(k) || defaults.has(k)

  const pick = (r: ManagedRole) => { setRole(r); setDraft(null); setSDraft(null); setReason('') }
  const save = () => {
    if (say(saveRoleAccess(role, { permissions: [...perms], settings, reason }), `${ROLE_LABEL[role]} access saved`,
      `Applies to ${holders} account${holders === 1 ? '' : 's'} now.`)) { setDraft(null); setSDraft(null); setReason('') }
  }
  const reset = () => {
    if (say(resetRoleAccess(role, reason), `${ROLE_LABEL[role]} is back on its defaults`)) { setDraft(null); setSDraft(null); setReason('') }
  }

  return (
    <div className="grid lg:grid-cols-[250px_1fr] gap-5 items-start">
      <div className="card p-2 lg:sticky lg:top-20">
        {(['Staff', 'Admin & leadership', 'Customers'] as const).map((group) => {
          const keys = MANAGED_ROLES.filter((r) => (group === 'Customers' ? ['buyer', 'seller'].includes(r)
            : group === 'Staff' ? ['field_exec', 'exec_manager', 'auction_manager', 'finance_admin'].includes(r) : ['sub_admin', 'ceo'].includes(r)))
          return (
            <div key={group} className="mb-1">
              <div className="px-3 pt-2 pb-1 text-[10.5px] uppercase tracking-wider text-ink-faint font-semibold">{group}</div>
              {keys.map((r) => {
                const views = rolePermissions(policy, r).filter((k) => k.endsWith(':view')).length
                return (
                  <button key={r} type="button" onClick={() => pick(r)}
                    className={cx('w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left',
                      r === role ? 'bg-ember-soft text-ember-strong' : 'hover:bg-surface-2')}>
                    <span className="text-[13px] font-semibold flex items-center gap-1.5">
                      {isSub && SUB_ADMIN_PROTECTED_ROLES.includes(r) && <Lock size={11} />}
                      {ROLE_LABEL[r]}
                    </span>
                    <span className="flex items-center gap-1">
                      {policy.roles[r] && <span className="size-1.5 rounded-full bg-ember" title="Changed from the defaults" />}
                      <span className="num text-[11px] text-ink-faint">{views}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          )
        })}
        <div className="px-3 py-2 text-[11px] text-ink-faint border-t border-line mt-1">
          Number = sections the role can open. Super Admin always holds everything.
        </div>
      </div>

      <div className="space-y-4 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold">{ROLE_LABEL[role]}</h2>
            <p className="text-[13px] text-ink-muted mt-0.5">
              Applies to <strong className="text-ink num">{holders}</strong> active account{holders === 1 ? '' : 's'}.{' '}
              {record
                ? <>Changed from the defaults {relTime(record.updatedAt, now)} — “{record.reason}”.</>
                : <>On the shipped defaults: every screen this role opens and every action it could take before access control existed.</>}
            </p>
          </div>
          {locked && <Chip tone="warning"><Lock size={11} /> Only a Super Admin can change this role</Chip>}
        </div>

        <CategoryFilter value={category} onChange={setCategory} />
        <PermissionMatrix role={role} perms={perms} category={category} readOnly={locked} ceiling={ceiling}
          onToggle={(k, on) => setDraft(toggled(perms, k, on, role))}
          onLevel={(m, l) => setDraft(leveled(perms, m, l, role, allowed))} />

        <div className="pt-2">
          <h3 className="font-display font-bold text-[15px] mb-2">Role-wide settings</h3>
          <SettingsEditor value={settings} onChange={setSDraft} readOnly={locked} isSub={isSub} role={role} />
        </div>

        <EnforcementNote />

        {!locked && (
          <ReasonFooter reason={reason} setReason={setReason} dirty={dirty} summary={lines}
            onSave={save} onDiscard={() => { setDraft(null); setSDraft(null) }}
            extra={record && !dirty ? (
              <Button variant="secondary" disabled={reason.trim().length < 5} onClick={reset} title="Put this role back on the shipped defaults">
                <RotateCcw size={14} /> Reset to defaults
              </Button>
            ) : undefined} />
        )}
      </div>
    </div>
  )
}

/* =============================== User access =============================== */

export function UserAccessTab({ initialUserId }: { initialUserId?: string | null }) {
  const policy = useStore((s) => s.accessPolicy)
  const users = useStore((s) => s.users)
  const now = useStore((s) => s.now)
  const saveUserAccess = useStore((s) => s.saveUserAccess)
  const clearUserAccess = useStore((s) => s.clearUserAccess)
  const { me, isSub, ceiling } = useActor()

  const candidates = users.filter((u) => u.role !== 'super_admin' && isManagedRole(u.role))
  const [q, setQ] = useState('')
  const [onlyEx, setOnlyEx] = useState(false)
  const [who, setWho] = useState<'staff' | 'customers'>('staff')
  const [userId, setUserId] = useState<string | null>(initialUserId ?? null)
  const [view, setView] = useState<'perms' | 'extended' | 'all'>('perms')
  const [category, setCategory] = useState('All')
  const [onlyChanged, setOnlyChanged] = useState(false)
  const [draft, setDraft] = useState<Set<string> | null>(null)
  const [eDraft, setEDraft] = useState<AccessSettings | null>(null)
  const [reason, setReason] = useState('')
  const [until, setUntil] = useState<string | null>(null)

  const list = candidates.filter((u) => {
    const customer = u.role === 'buyer' || u.role === 'seller'
    if (who === 'staff' ? customer : !customer) return false
    if (onlyEx && !policy.users[u.id]) return false
    if (q && !`${u.name} ${u.firm} ${u.email} ${ROLE_LABEL[u.role]}`.toLowerCase().includes(q.toLowerCase())) return false
    return true
  })
  const user = candidates.find((u) => u.id === userId) ?? null
  const pick = (u: User) => { setUserId(u.id); setDraft(null); setEDraft(null); setReason(''); setUntil(null) }

  return (
    <div className="grid lg:grid-cols-[300px_1fr] gap-5 items-start">
      <div className="card p-3 lg:sticky lg:top-20 space-y-2.5">
        <div className="flex gap-1 p-1 bg-surface-2 rounded-xl">
          {(['staff', 'customers'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setWho(k)}
              className={cx('flex-1 h-8 rounded-lg text-[12.5px] font-semibold capitalize', who === k ? 'bg-surface shadow-sm text-ink' : 'text-ink-muted')}>
              {k}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" />
          <Input className="h-9 pl-8 text-[13px]" placeholder="Name, firm, role…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Toggle checked={onlyEx} onChange={setOnlyEx} label={<span className="text-[12.5px]">Only people with exceptions</span>} />
        <div className="max-h-[560px] overflow-y-auto -mx-1 space-y-0.5">
          {list.map((u) => {
            const rec = policy.users[u.id]
            const live = activeUserRecord(policy, u.id, now)
            return (
              <button key={u.id} type="button" onClick={() => pick(u)}
                className={cx('w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-left', u.id === userId ? 'bg-ember-soft' : 'hover:bg-surface-2')}>
                <Avatar name={u.name} hue={u.avatarHue} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold truncate">{u.name}</span>
                  <span className="block text-[11px] text-ink-faint truncate">{[ROLE_LABEL[u.role], u.city].filter(Boolean).join(' · ')}</span>
                </span>
                {rec && <Chip tone={live ? 'ember' : 'neutral'} className="h-5 text-[10px] px-1.5">{live ? 'exceptions' : 'ended'}</Chip>}
              </button>
            )
          })}
          {!list.length && <div className="text-xs text-ink-faint px-2 py-6 text-center">Nobody matches.</div>}
        </div>
      </div>

      <div className="min-w-0">
        {!user ? (
          <div className="card p-10 text-center text-sm text-ink-muted">
            Pick a person on the left to see what their role gives them and add exceptions on top.
          </div>
        ) : (
          <PersonEditor key={user.id} user={user} policy={policy} now={now} isSub={isSub} ceiling={ceiling} meId={me?.id}
            view={view} setView={setView} category={category} setCategory={setCategory}
            onlyChanged={onlyChanged} setOnlyChanged={setOnlyChanged}
            draft={draft} setDraft={setDraft} eDraft={eDraft} setEDraft={setEDraft}
            reason={reason} setReason={setReason} until={until} setUntil={setUntil}
            onSave={(input) => {
              if (say(saveUserAccess(user.id, input), `${user.name}’s access saved`, 'They have been told what changed.')) {
                setDraft(null); setEDraft(null); setReason(''); setUntil(null)
              }
            }}
            onClear={() => {
              if (say(clearUserAccess(user.id, reason), `${user.name} is back on their role’s access`)) {
                setDraft(null); setEDraft(null); setReason(''); setUntil(null)
              }
            }} />
        )}
      </div>
    </div>
  )
}

function PersonEditor(props: {
  user: User; policy: ReturnType<typeof useStore.getState>['accessPolicy']; now: number; isSub: boolean; ceiling: Set<string> | null; meId?: string
  view: 'perms' | 'extended' | 'all'; setView: (v: 'perms' | 'extended' | 'all') => void
  category: string; setCategory: (v: string) => void
  onlyChanged: boolean; setOnlyChanged: (v: boolean) => void
  draft: Set<string> | null; setDraft: (v: Set<string> | null) => void
  eDraft: AccessSettings | null; setEDraft: (v: AccessSettings | null) => void
  reason: string; setReason: (v: string) => void
  until: string | null; setUntil: (v: string | null) => void
  onSave: (input: { overrides: { key: string; mode: 'grant' | 'remove' }[]; extended: UserAccessExtension; reason: string; until?: string }) => void
  onClear: () => void
}) {
  const { user, policy, now, isSub, ceiling, meId, view, setView, category, setCategory, draft, setDraft, eDraft, setEDraft } = props
  const role = user.role
  const rolePerms = useMemo(() => new Set(rolePermissions(policy, role)), [policy, role])
  const saved = useMemo(() => effectivePermissions(policy, role, user.id, now), [policy, role, user.id, now])
  const rec = policy.users[user.id]
  const live = activeUserRecord(policy, user.id, now)
  /* An ended record is shown but no longer applies — editing starts from it so
     it can be renewed with a new date. */
  const start = useMemo(() => {
    if (live || !rec) return saved
    const s = new Set(rolePerms)
    for (const o of rec.overrides) { if (o.mode === 'grant') s.add(o.key); else s.delete(o.key) }
    return s
  }, [live, rec, saved, rolePerms])
  const perms = draft ?? start
  const baseSettings = roleSettings(policy, role)
  const savedSettings = live ? effectiveSettings(policy, role, user.id, now)
    : rec ? { ...baseSettings, ...rec.extended, limits: { ...baseSettings.limits, ...(rec.extended.limits ?? {}) }, caps: { ...baseSettings.caps, ...(rec.extended.caps ?? {}) } } as AccessSettings
      : baseSettings
  const settings = eDraft ?? savedSettings
  const blockedWhy = isSub && SUB_ADMIN_PROTECTED_ROLES.includes(role)
    ? `Only a Super Admin can change a ${ROLE_LABEL[role]}’s access`
    : user.id === meId ? 'Nobody can change their own access — ask another admin' : ''
  const untilValue = props.until ?? rec?.until ?? ''

  const lines = [...diffLines(saved, perms), ...settingsLines(savedSettings, settings),
    ...((props.until ?? null) !== null && props.until !== (rec?.until ?? '') ? [`Ends on: ${props.until || 'no end date'}`] : [])]
  const dirty = lines.length > 0 || (!live && !!rec && (draft !== null || eDraft !== null))

  const exceptions = [...perms].filter((k) => !rolePerms.has(k)).length + [...rolePerms].filter((k) => !perms.has(k)).length
  const extChanges = settingsLines(baseSettings, settings).length
  const allowed = (k: string) => !ceiling || ceiling.has(k) || rolePerms.has(k)

  const save = () => {
    const overrides = [
      ...[...perms].filter((k) => !rolePerms.has(k)).map((key) => ({ key, mode: 'grant' as const })),
      ...[...rolePerms].filter((k) => !perms.has(k)).map((key) => ({ key, mode: 'remove' as const })),
    ]
    const extended: UserAccessExtension = {
      scope: settings.scope, regions: settings.regions, yards: settings.yards, limits: settings.limits, caps: settings.caps,
    }
    props.onSave({ overrides, extended, reason: props.reason, until: untilValue || undefined })
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <Avatar name={user.name} hue={user.avatarHue} size={40} />
        <div className="min-w-0 flex-1">
          <div className="font-display text-lg font-bold">{user.name}</div>
          <div className="text-[12.5px] text-ink-muted">{[ROLE_LABEL[role], user.firm, user.city].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip tone={exceptions ? 'ember' : 'neutral'}>{exceptions} section exception{exceptions === 1 ? '' : 's'}</Chip>
          <Chip tone={extChanges ? 'steel' : 'neutral'}>{extChanges} extended setting{extChanges === 1 ? '' : 's'}</Chip>
          {rec?.until && <Chip tone={live ? 'warning' : 'neutral'}><CalendarClock size={11} /> {live ? 'until' : 'ended'} {fmtDate(rec.until)}</Chip>}
        </div>
      </div>
      {rec && (
        <div className="text-[12.5px] text-ink-muted -mt-1 px-1">
          Last changed {relTime(rec.updatedAt, now)} — “{rec.reason}”{!live && ' · this record has ended and no longer applies; save to renew it.'}
        </div>
      )}
      {blockedWhy && <Chip tone="warning"><Lock size={11} /> {blockedWhy}</Chip>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 p-1 bg-surface-2 rounded-xl">
          {([['perms', 'Section access'], ['extended', 'Extended permissions'], ['all', 'Everything they can do']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setView(k)}
              className={cx('h-8 px-3 rounded-lg text-[12.5px] font-semibold', view === k ? 'bg-surface shadow-sm text-ink' : 'text-ink-muted')}>
              {l}
            </button>
          ))}
        </div>
        {view === 'perms' && (
          <Toggle checked={props.onlyChanged} onChange={props.setOnlyChanged} label={<span className="text-[12.5px]">Only the exceptions</span>} />
        )}
      </div>

      {view === 'perms' && (
        <>
          <CategoryFilter value={category} onChange={setCategory} />
          <div className="text-[12px] text-ink-muted flex flex-wrap gap-4">
            <span className="flex items-center gap-1.5"><span className="size-3 rounded bg-ember-soft ring-1 ring-ember/60" /> Added for this person</span>
            <span className="flex items-center gap-1.5"><span className="size-3 rounded bg-danger-soft ring-1 ring-danger/50" /> Taken away from them</span>
            <span className="flex items-center gap-1.5"><Lock size={11} /> Locked — never the admin’s to give</span>
          </div>
          <PermissionMatrix role={role} perms={perms} base={rolePerms} category={category} readOnly={!!blockedWhy} ceiling={ceiling}
            onlyChanged={props.onlyChanged}
            onToggle={(k, on) => setDraft(toggled(perms, k, on, role))}
            onLevel={(m, l) => setDraft(leveled(perms, m, l, role, allowed))} />
        </>
      )}

      {view === 'extended' && (
        <div className="space-y-4">
          <LendPanel role={role} perms={perms} rolePerms={rolePerms} readOnly={!!blockedWhy} allowed={allowed}
            onChange={(next) => setDraft(next)} />
          <div>
            <h3 className="font-display font-bold text-[15px] mb-1">Settings beyond their role</h3>
            <p className="text-[12.5px] text-ink-muted mb-2">Outlined fields differ from what every {ROLE_LABEL[role]} gets.</p>
            <SettingsEditor value={settings} base={baseSettings} onChange={setEDraft} readOnly={!!blockedWhy} isSub={isSub} role={role} />
          </div>
        </div>
      )}

      {view === 'all' && <EverythingPanel perms={perms} settings={settings} role={role} />}

      <EnforcementNote />

      {!blockedWhy && (
        <ReasonFooter reason={props.reason} setReason={props.setReason} until={untilValue} setUntil={(v) => props.setUntil(v)}
          dirty={dirty} summary={lines.length ? lines : ['Renew the ended record']} onSave={save}
          onDiscard={() => { setDraft(null); setEDraft(null); props.setUntil(null) }}
          extra={rec && !dirty ? (
            <Button variant="secondary" disabled={props.reason.trim().length < 5} onClick={props.onClear}
              title="Remove every exception — they go back to their role’s access">
              <RotateCcw size={14} /> Remove all exceptions
            </Button>
          ) : undefined} />
      )}
    </div>
  )
}

/** Lend whole sections from the three working desks, one click each. */
function LendPanel({ role, perms, rolePerms, readOnly, allowed, onChange }: {
  role: Role; perms: Set<string>; rolePerms: Set<string>; readOnly: boolean
  allowed: (k: string) => boolean; onChange: (next: Set<string>) => void
}) {
  const desks = ACCESS_MODULES.filter((m) => m.extendable)
  const customer = role === 'buyer' || role === 'seller'
  return (
    <div className="card p-4">
      <div className="font-display font-bold text-[15px]">Borrow screens from another desk</div>
      <p className="text-[12.5px] text-ink-muted mt-0.5 mb-3">
        View on a section from Auctions, Operations or Finance that their role does not open. It shows on their menu
        under <strong className="text-ink">{BORROWED_CATEGORY}</strong>. Add actions on the Section access tab.
      </p>
      {customer ? (
        <div className="text-[12.5px] text-ink-faint">Customer accounts cannot borrow staff screens.</div>
      ) : (
        <div className="grid md:grid-cols-3 gap-3">
          {desks.map((m) => (
            <div key={m.key} className="rounded-xl border border-line p-3">
              <div className="text-[13px] font-bold mb-1.5">{m.label}</div>
              <div className="space-y-1">
                {m.sections.map((s) => {
                  const key = permKey(s.id, 'view')
                  const own = rolePerms.has(key)
                  const on = perms.has(key)
                  const lockedWhy = lockReason(role, key)
                  const blocked = readOnly || !!lockedWhy || (!on && !allowed(key))
                  return (
                    <label key={s.id} className={cx('flex items-center gap-2 text-[12.5px]', blocked && 'opacity-50')}
                      title={lockedWhy || (!on && !allowed(key) ? 'The Sub Admin role does not hold this, so a Sub Admin cannot give it' : undefined)}>
                      <input type="checkbox" className="size-4 accent-[var(--color-ember)]" checked={on} disabled={blocked}
                        onChange={(e) => onChange(toggled(perms, key, e.target.checked, role))} />
                      <span className={cx(own && 'text-ink-faint')}>{s.label}</span>
                      {own && <span className="text-[10.5px] text-ink-faint">· their role</span>}
                      {!own && on && <Chip tone="ember" className="h-5 text-[10px] px-1.5">lent</Chip>}
                    </label>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function EverythingPanel({ perms, settings, role }: { perms: Set<string>; settings: AccessSettings; role: Role }) {
  const modules = ACCESS_MODULES.map((m) => ({
    m, rows: m.sections.map((s) => ({ s, acts: s.actions.filter((a) => perms.has(permKey(s.id, a)) || (m.fixedView && a === 'view')) }))
      .filter((r) => r.acts.length),
  })).filter((x) => x.rows.length)
  const caps = CAPABILITIES.filter((c) => settings.caps[c.key])
  return (
    <div className="grid lg:grid-cols-[1fr_300px] gap-4 items-start">
      <div className="card divide-y divide-line">
        {modules.map(({ m, rows }) => (
          <div key={m.key} className="p-4">
            <div className="font-display font-bold text-[14px] mb-2">{m.label} <span className="text-[11px] font-sans font-normal text-ink-faint">{m.category}</span></div>
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1">
              {rows.map(({ s, acts }) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-[12.5px]">
                  <span>{s.label}</span>
                  <span className="num text-[11px] text-ink-muted">{acts.map((a) => ACTION_LABEL[a]).join(' · ')}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="card p-4 space-y-3 text-[12.5px]">
        <div><div className="text-ink-faint text-[11px] uppercase tracking-wider font-semibold">Data scope</div>
          <div className="font-semibold">{SCOPE_LABEL[settings.scope]}{settings.regions.length ? ` — ${settings.regions.join(', ')}` : ''}{settings.yards.length ? ` — ${settings.yards.join(', ')}` : ''}</div></div>
        <div><div className="text-ink-faint text-[11px] uppercase tracking-wider font-semibold">Approval limits</div>
          {LIMIT_KINDS.map((l) => <div key={l.key} className="flex justify-between"><span>{l.label.replace(' approval limit', '')}</span><span className="font-semibold">{limitLabel(settings.limits[l.key])}</span></div>)}</div>
        <div><div className="text-ink-faint text-[11px] uppercase tracking-wider font-semibold">Capabilities</div>
          {caps.length ? caps.map((c) => <div key={c.key}>{c.label}</div>) : <div className="text-ink-faint">None</div>}</div>
        <div className="text-[11px] text-ink-faint">{ROLE_LABEL[role]} role plus this person’s exceptions.</div>
      </div>
    </div>
  )
}

/* ============================ Permission reference ============================ */

const REFERENCE_ROLES: Role[] = [...MANAGED_ROLES, 'super_admin']

export function PermissionReferenceTab() {
  const policy = useStore((s) => s.accessPolicy)
  const [category, setCategory] = useState('All')
  const [q, setQ] = useState('')
  const roles = REFERENCE_ROLES
  const byRole = useMemo(() => Object.fromEntries(REFERENCE_ROLES.map((r) => [r, new Set(rolePermissions(policy, r))])), [policy])
  const modules = ACCESS_MODULES.filter((m) => category === 'All' || m.category === category)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <CategoryFilter value={category} onChange={setCategory} />
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" />
          <Input className="h-9 w-56 pl-8 text-[13px]" placeholder="Find a section…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="text-[12px] text-ink-muted">
        Letters are what each role holds by default (with any saved role changes):{' '}
        {ACCESS_ACTIONS.map((a) => <span key={a} className="mr-2"><span className="num font-bold text-ink">{LETTER[a]}</span> {ACTION_LABEL[a]}</span>)}
        Person-level exceptions are on the User access tab.
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-[12.5px] min-w-[980px]">
          <thead>
            <tr className="text-left text-[10.5px] uppercase tracking-wider text-ink-faint border-b border-line">
              <th className="px-4 py-2.5">Section</th>
              {roles.map((r) => <th key={r} className="px-2 py-2.5 text-center">{ROLE_LABEL[r]}</th>)}
            </tr>
          </thead>
          <tbody>
            {modules.map((m) => {
              const sections = m.sections.filter((s) => !q || `${m.label} ${s.label}`.toLowerCase().includes(q.toLowerCase()))
              if (!sections.length) return null
              return (
                <Fragment key={m.key}>
                  <tr className="bg-surface-2/70 border-y border-line">
                    <td colSpan={roles.length + 1} className="px-4 py-1.5 font-display font-bold text-[13px]">
                      {m.label} <span className="font-sans font-normal text-[11px] text-ink-faint">{m.category}{m.extendable ? ' · can be lent' : ''}</span>
                    </td>
                  </tr>
                  {sections.map((s) => (
                    <tr key={s.id} className="border-b border-line/70">
                      <td className="px-4 py-1.5 font-semibold">{s.label}</td>
                      {roles.map((r) => {
                        const held = s.actions.filter((a) => byRole[r].has(permKey(s.id, a)) || (m.fixedView && a === 'view'))
                        return (
                          <td key={r} className="px-2 py-1.5 text-center num">
                            {held.length ? <span className="font-bold tracking-wide">{held.map((a) => LETTER[a]).join('')}</span> : <span className="text-ink-faint/60">—</span>}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ================================ Changes ================================ */

export function AccessChangesTab() {
  const events = useStore((s) => s.auditEvents)
  const users = useStore((s) => s.users)
  const policy = useStore((s) => s.accessPolicy)
  const now = useStore((s) => s.now)
  const rows = events.filter((e) => e.action.startsWith('access.'))
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? (id === 'system' ? 'System' : id)
  const today = isoDay(now)
  const people = Object.entries(policy.users)
  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
      <div className="card divide-y divide-line">
        <div className="px-4 py-3 font-display font-bold">Every access change</div>
        {rows.length === 0 && <div className="px-4 py-8 text-center text-sm text-ink-muted">No access changes yet.</div>}
        {rows.map((e) => (
          <div key={e.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-faint">
              <span className="num">{relTime(e.at, now)}</span> · <span className="font-semibold text-ink">{nameOf(e.actorId)}</span>
              <Chip tone={e.action.startsWith('access.role') ? 'steel' : 'ember'} className="h-5 text-[10.5px]">
                {e.action.startsWith('access.role') ? 'Role defaults' : 'Person'}
              </Chip>
            </div>
            <div className="text-[13px] mt-1"><strong>{e.target}</strong> — {e.detail}</div>
          </div>
        ))}
      </div>
      <div className="card p-4">
        <div className="font-display font-bold mb-2">People with exceptions</div>
        {people.length === 0 && <div className="text-[12.5px] text-ink-muted">Nobody — everyone is on their role.</div>}
        <div className="space-y-2">
          {people.map(([id, rec]) => {
            const u = users.find((x) => x.id === id)
            const ended = !!rec.until && rec.until < today
            return (
              <div key={id} className="text-[12.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{u?.name ?? id}</span>
                  <Chip tone={ended ? 'neutral' : 'ember'} className="h-5 text-[10px] px-1.5">{ended ? 'ended' : rec.until ? `until ${fmtDate(rec.until)}` : 'no end date'}</Chip>
                </div>
                <div className="text-ink-faint">{u ? ROLE_LABEL[u.role] : ''} · {rec.overrides.length} section change{rec.overrides.length === 1 ? '' : 's'}
                  {Object.keys(rec.extended).length ? ' · extended settings' : ''}</div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

