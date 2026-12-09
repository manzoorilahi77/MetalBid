import { afterEach, describe, expect, it } from 'vitest'
import { freshStore } from '../helpers/freshStore'
import {
  AUTH_PERMISSIONS, AUTH_RULES, checkAuth, permissionFor, registerAccessResolver, type AuthCheckKey,
} from '../../src/application/authorization'
import { LOT_WRITER_PERMISSIONS, LOT_WRITER_RULES, checkLotWriterRole, type LotWriterKey } from '../../src/application/lotTransitions'
import { EMPTY_POLICY, MANAGED_ROLES, accessContextFor, defaultPermissions, lockReason } from '../../src/lib/access'
import type { AccessPolicy, Role } from '../../src/types'

/** A1 phase 2 — actions, limits and capabilities enforced. New behaviour, so
 *  these assert it; the first block is the guarantee that an untouched policy
 *  changes nothing anyone could do before. */

const PASS = 'FerroBid@Dev2026'
const NOON_IST = Date.parse('2026-12-08T06:30:00Z')
const NIGHT_IST = Date.parse('2026-12-08T16:30:00Z') // 22:00 in India

const ALL_ROLES: Role[] = [...MANAGED_ROLES, 'super_admin']
const authKeys = Object.keys(AUTH_RULES) as AuthCheckKey[]
const lotKeys = Object.keys(LOT_WRITER_RULES) as LotWriterKey[]

afterEach(() => registerAccessResolver(null))

describe('an untouched policy is exactly today’s role rules', () => {
  it('every role keeps every action its rules allow', () => {
    for (const [k, ref] of Object.entries(AUTH_PERMISSIONS)) {
      for (const role of AUTH_RULES[k as AuthCheckKey].roles) {
        if (role === 'super_admin') continue
        const key = permissionFor(ref, role)!
        if (key.startsWith('cap:') || lockReason(role, key)) continue
        expect(defaultPermissions(role as never), `${role} ${k} → ${key}`).toContain(key)
      }
    }
    for (const [k, key] of Object.entries(LOT_WRITER_PERMISSIONS)) {
      for (const role of LOT_WRITER_RULES[k as LotWriterKey].roles) {
        if (role === 'super_admin' || lockReason(role, key)) continue
        expect(defaultPermissions(role as never), `${role} ${k} → ${key}`).toContain(key)
      }
    }
  })

  it('every check answers the same with and without the policy, day or night', () => {
    for (const now of [NOON_IST, NIGHT_IST]) {
      for (const role of ALL_ROLES) {
        registerAccessResolver(null)
        const before = [...authKeys.map((k) => checkAuth(k, role)), ...lotKeys.map((k) => checkLotWriterRole(k, role))]
        registerAccessResolver(() => accessContextFor(EMPTY_POLICY, role, 'u-x', now))
        const after = [...authKeys.map((k) => checkAuth(k, role)), ...lotKeys.map((k) => checkLotWriterRole(k, role))]
        expect(after, role).toEqual(before)
      }
    }
  })
})

describe('the resolver, one person at a time', () => {
  const withUser = (role: Role, rec: Partial<AccessPolicy['users'][string]>, roles: AccessPolicy['roles'] = {}): AccessPolicy => ({
    version: 1, roles,
    users: { me: { overrides: [], extended: {}, reason: 'Covering', updatedAt: '', updatedBy: '', ...rec } },
  })
  const as = (role: Role, policy: AccessPolicy, now = NOON_IST) =>
    registerAccessResolver(() => accessContextFor(policy, role, 'me', now))

  it('a removed action is refused, naming it', () => {
    as('finance_admin', withUser('finance_admin', { overrides: [{ key: 'finance.refunds:approve', mode: 'remove' }] }))
    expect(checkAuth('decideRefund', 'finance_admin')).toMatch(/Refunds › Approve/)
    expect(checkAuth('processRefund', 'finance_admin')).toBeNull()
  })

  it('a lent action is allowed outside the role; View alone is not', () => {
    as('exec_manager', withUser('exec_manager', { overrides: [{ key: 'finance.refunds:approve', mode: 'grant' }] }))
    expect(checkAuth('decideRefund', 'exec_manager')).toBeNull()
    expect(checkAuth('processRefund', 'exec_manager')).toMatch(/Only Finance/)
    as('exec_manager', withUser('exec_manager', { overrides: [{ key: 'finance.refunds:view', mode: 'grant' }] }))
    expect(checkAuth('decideRefund', 'exec_manager')).toMatch(/Only Finance/)
  })

  it('a role-level change applies to everyone holding the role', () => {
    const base = defaultPermissions('finance_admin').filter((k) => k !== 'finance.invoices:void')
    as('finance_admin', withUser('finance_admin', {}, {
      finance_admin: { permissions: base, settings: accessContextFor(EMPTY_POLICY, 'finance_admin', 'me', NOON_IST) as never, reason: 'x', updatedAt: '', updatedBy: '' },
    }))
    expect(checkAuth('cancelInvoice', 'finance_admin')).toMatch(/Void/)
  })

  it('after hours is refused only for someone without the after-hours capability', () => {
    const off = withUser('finance_admin', { extended: { caps: { afterhours: false } } })
    as('finance_admin', off, NIGHT_IST)
    expect(checkAuth('decideRefund', 'finance_admin')).toMatch(/9:00 and 20:00/)
    as('finance_admin', off, NOON_IST)
    expect(checkAuth('decideRefund', 'finance_admin')).toBeNull()
  })

  it('the Super Admin is never narrowed', () => {
    registerAccessResolver(() => { throw new Error('never asked') })
    expect(checkAuth('decideRefund', 'super_admin')).toBeNull()
  })
})

describe('store actions honour the policy', () => {
  const signInAs = async (email: string) => {
    const useStore = await freshStore()
    useStore.getState().signIn(email, PASS)
    useStore.setState({ now: NOON_IST })
    return useStore
  }
  const forMe = (useStore: Awaited<ReturnType<typeof freshStore>>, rec: Partial<AccessPolicy['users'][string]>) => {
    const id = useStore.getState().currentUser!.id
    useStore.setState({ accessPolicy: { version: 1, roles: {}, users: { [id]: { overrides: [], extended: {}, reason: 'Covering', updatedAt: '', updatedBy: '', ...rec } } } })
  }

  it('a refund above the person’s limit is not approved; one within it is', async () => {
    const useStore = await signInAs('finance@gmail.com')
    forMe(useStore, { extended: { limits: { refund: '50k' } } })
    const seeded = new Set(useStore.getState().refundRequests.map((r) => r.id))
    useStore.getState().raiseRefund({ userId: 'u-buyer-1', amount: 80_000, source: 'overpayment', reason: 'Overpaid' })
    useStore.getState().raiseRefund({ userId: 'u-buyer-1', amount: 20_000, source: 'overpayment', reason: 'Overpaid' })
    const [big, small] = useStore.getState().refundRequests.filter((r) => !seeded.has(r.id)).sort((a, b) => b.amount - a.amount)
    useStore.getState().decideRefund(big.id, true)
    useStore.getState().decideRefund(small.id, true)
    const after = (id: string) => useStore.getState().refundRequests.find((r) => r.id === id)!.status
    expect(after(big.id)).toBe('pending')
    expect(after(small.id)).toBe('approved')
    expect(useStore.getState().toasts.some((t) => t.title === 'Refund not approved' && /approval limit of ₹50,000/.test(t.body ?? ''))).toBe(true)
  })

  it('a removed approval stops the decision both ways — approving and refusing are one permission', async () => {
    const useStore = await signInAs('finance@gmail.com')
    const seeded = new Set(useStore.getState().refundRequests.map((r) => r.id))
    useStore.getState().raiseRefund({ userId: 'u-buyer-1', amount: 20_000, source: 'overpayment', reason: 'Overpaid' })
    const id = useStore.getState().refundRequests.find((r) => !seeded.has(r.id))!.id
    forMe(useStore, { overrides: [{ key: 'finance.refunds:approve', mode: 'remove' }] })
    useStore.getState().decideRefund(id, true)
    expect(useStore.getState().refundRequests.find((r) => r.id === id)!.status).toBe('pending')
    useStore.getState().decideRefund(id, false, 'Not ours to pay')
    expect(useStore.getState().refundRequests.find((r) => r.id === id)!.status).toBe('pending')
  })

  it('a platform-wide announcement needs the broadcast capability; an auction notice does not', async () => {
    const useStore = await signInAs('auction@gmail.com')
    forMe(useStore, { extended: { caps: { broadcast: false } } })
    const platform = useStore.getState().sendAnnouncement({ scope: 'platform', title: 'Notice', body: 'Everyone', severity: 'info' } as never)
    expect(platform.ok).toBe(false)
    expect(platform.error).toMatch(/Send announcements to everyone/)
    const cat = useStore.getState().catalogues[0]
    expect(useStore.getState().sendAnnouncement({ scope: 'catalogue', catalogueId: cat.id, title: 'Notice', body: 'Bidders', severity: 'info' } as never).ok).toBe(true)
  })

  it('a Sub Admin without the reset capability cannot reset a password', async () => {
    const useStore = await signInAs('sub@gmail.com')
    forMe(useStore, { extended: { caps: { resetpw: false } } })
    const buyer = useStore.getState().users.find((u) => u.role === 'buyer')!
    const r = await useStore.getState().resetUserPassword(buyer.id, 'auto', '')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/Reset other users’ passwords/)
  })
})

describe('masking personal data (phase 3)', () => {
  it('keeps the last four characters, the country code and the spacing', async () => {
    const { maskTail } = await import('../../src/lib/access')
    expect(maskTail('+91 98200 41775')).toBe('+91 ••••• •1775')
    expect(maskTail('27AAECM4321Q1ZP')).toBe('•••••••••••Q1ZP')
    expect(maskTail('')).toBe('')
  })

  it('every staff role sees contact details in full until an admin says otherwise', async () => {
    const { effectiveSettings } = await import('../../src/lib/access')
    for (const role of ['field_exec', 'exec_manager', 'auction_manager', 'finance_admin', 'sub_admin', 'ceo'] as const) {
      expect(effectiveSettings(EMPTY_POLICY, role, undefined, NOON_IST).caps.unmask, role).toBe(true)
    }
  })
})

describe('data scope (phase 6)', () => {
  const yards = [{ id: 'y1', name: 'BSP Scrap Yard 3', region: 'Bhilai, CG', address: '' }, { id: 'y2', name: 'Burma Mines Yard', region: 'Jamshedpur, JH', address: '' }] as never
  const cats = [
    { id: 'c1', region: 'Bhilai, CG', yardName: 'BSP Scrap Yard 3', assignedFieldExecId: 'f1' },
    { id: 'c2', region: 'Jamshedpur, JH', yardName: 'Burma Mines Yard', assignedFieldExecId: null },
  ] as never[]
  const lot = (id: string, catalogueId: string, yard: string) => ({ id, catalogueId, yard }) as never
  const settings = (over: object) => ({ scope: 'all', regions: [], yards: [], limits: {}, caps: {}, ...over }) as never

  it('reads the zone from a “City, ST” region', async () => {
    const { zoneOf } = await import('../../src/lib/access')
    expect(zoneOf('Bhilai, CG')).toBe('Central')
    expect(zoneOf('Yamunanagar, HR')).toBe('North')
    expect(zoneOf('Trichy, TN')).toBe('South')
    expect(zoneOf('Somewhere')).toBeNull()
  })

  it('an empty pick covers everything — today’s defaults filter nothing', async () => {
    const { scopeFor, effectiveSettings } = await import('../../src/lib/access')
    for (const role of MANAGED_ROLES) {
      expect(scopeFor(effectiveSettings(EMPTY_POLICY, role, 'u', NOON_IST), role, 'u', { yards, catalogues: cats as never }).active, role).toBe(false)
    }
  })

  it('region, yard and assigned scopes narrow catalogues and lots', async () => {
    const { scopeFor } = await import('../../src/lib/access')
    const data = { yards, catalogues: cats as never }
    const region = scopeFor(settings({ scope: 'region', regions: ['East'] }), 'exec_manager', 'e1', data)
    expect(cats.map((c) => region.catalogue(c as never))).toEqual([false, true])
    expect(region.lot(lot('l1', 'c1', 'BSP Scrap Yard 3'))).toBe(false)
    expect(region.lot(lot('l2', 'c2', 'Burma Mines Yard'))).toBe(true)
    const yard = scopeFor(settings({ scope: 'yard', yards: ['BSP Scrap Yard 3'] }), 'field_exec', 'f2', data)
    expect(yard.lot(lot('l1', 'c1', 'BSP Scrap Yard 3'))).toBe(true)
    expect(yard.catalogue(cats[1] as never)).toBe(false)
    const assigned = scopeFor(settings({ scope: 'assigned' }), 'field_exec', 'f1', data)
    expect(assigned.lot(lot('l1', 'c1', 'x'))).toBe(true)
    expect(assigned.lot(lot('l2', 'c2', 'x'))).toBe(false)
  })

  it('a lot decision outside the person’s scope is refused by the store', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn('executive@gmail.com', PASS)
    useStore.setState({ now: NOON_IST })
    const s = useStore.getState()
    const { zoneOf, REGIONS } = await import('../../src/lib/access')
    const yardZone = new Map(s.masterYards.map((y) => [y.name, zoneOf(y.region)]))
    const target = s.lots.find((l) => l.status === 'inspected' && yardZone.get(l.yard)) ?? s.lots.find((l) => yardZone.get(l.yard))!
    const elsewhere = REGIONS.filter((r) => r !== yardZone.get(target.yard))
    const id = s.currentUser!.id
    useStore.setState({ accessPolicy: { version: 1, roles: {}, users: { [id]: { overrides: [], extended: { scope: 'region', regions: elsewhere }, reason: 'North desk only', updatedAt: '', updatedBy: '' } } } })
    const r = useStore.getState().decideLot(target.id, 'approved')
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/outside your data scope/) })
  })
})
