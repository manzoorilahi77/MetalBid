import { describe, expect, it } from 'vitest'
import { freshStore } from '../helpers/freshStore'
import {
  ACCESS_MODULES, ALL_KEYS, EMPTY_POLICY, MANAGED_ROLES, borrowedSections, defaultPermissions, effectivePermissions,
  effectiveSettings, lockReason, pagesForAccess, pathAccess, permKey, rolePermissions, sectionForPath,
} from '../../src/lib/access'
import type { AccessPolicy } from '../../src/types'

/** New feature (A1 — role defaults + per-person exceptions), not a refactor
 *  phase: these assert the new behaviour, and — the part that matters most —
 *  that with no saved policy nothing anyone can open has changed. */

const SUPER = ['super@gmail.com', 'FamySys@123'] as const
const SUB = ['sub@gmail.com', 'FerroBid@Dev2026'] as const
const NOW = Date.parse('2026-12-08T10:00:00Z')

describe('access catalogue — defaults mirror today’s routes', () => {
  it('every section path resolves back to its own section', () => {
    for (const m of ACCESS_MODULES) for (const s of m.sections) for (const p of s.paths) {
      expect(sectionForPath(p.replace('/*', ''))?.section.id).toBe(s.id)
    }
  })

  it('a role holds View on exactly the sections its routes reach', () => {
    for (const role of MANAGED_ROLES) {
      const perms = new Set(defaultPermissions(role))
      for (const m of ACCESS_MODULES) for (const s of m.sections) {
        expect(perms.has(permKey(s.id, 'view')), `${role} ${s.id}`).toBe(s.reach.includes(role))
      }
    }
  })

  it('no default carries a locked permission', () => {
    for (const role of MANAGED_ROLES) for (const k of defaultPermissions(role)) expect(lockReason(role, k), `${role} ${k}`).toBe('')
  })

  it('the Super Admin holds every key', () => {
    expect(rolePermissions(EMPTY_POLICY, 'super_admin')).toEqual(ALL_KEYS)
  })

  it('with no saved policy every menu is the registry, unchanged', async () => {
    const useStore = await freshStore()
    const pages = useStore.getState().pageRegistry
    for (const role of [...MANAGED_ROLES, 'super_admin' as const]) {
      const perms = effectivePermissions(EMPTY_POLICY, role, undefined, NOW)
      expect(pagesForAccess(pages, role, perms)).toEqual(pages)
    }
  })

  it('with no saved policy no page on a role’s own menu is a closed door', async () => {
    const useStore = await freshStore()
    const pages = useStore.getState().pageRegistry
    for (const role of MANAGED_ROLES) {
      const perms = effectivePermissions(EMPTY_POLICY, role, undefined, NOW)
      for (const p of pages.filter((x) => x.roleKey === role && !x.hidden)) {
        expect(pathAccess(perms, p.to), `${role} ${p.to}`).not.toBe('denied')
      }
    }
  })

  it('Finance keeps every approval it has today, with no ceiling until one is set', () => {
    expect(defaultPermissions('finance_admin')).toContain('finance.refunds:approve')
    expect(defaultPermissions('finance_admin')).toContain('finance.payments:approve')
    const s = effectiveSettings(EMPTY_POLICY, 'finance_admin', undefined, NOW)
    expect(s.limits).toEqual({ refund: 'unlimited', payment: 'unlimited', withdrawal: 'unlimited' })
  })
})

describe('resolver — exceptions on top of the role', () => {
  const policy: AccessPolicy = {
    version: 1, roles: {},
    users: {
      u1: {
        overrides: [{ key: 'auction.results:view', mode: 'grant' }, { key: 'finance.bank:edit', mode: 'remove' }],
        extended: { limits: { refund: '1l' } }, reason: 'Covering', updatedAt: '', updatedBy: '',
      },
      u2: {
        overrides: [{ key: 'auction.results:view', mode: 'grant' }],
        extended: {}, reason: 'Covering', until: '2026-12-01', updatedAt: '', updatedBy: '',
      },
    },
  }

  it('adds and removes against the role', () => {
    const p = effectivePermissions(policy, 'finance_admin', 'u1', NOW)
    expect(p.has('auction.results:view')).toBe(true)
    expect(p.has('finance.bank:edit')).toBe(false)
    expect(effectiveSettings(policy, 'finance_admin', 'u1', NOW).limits.refund).toBe('1l')
  })

  it('an expired record stops applying', () => {
    expect(effectivePermissions(policy, 'finance_admin', 'u2', NOW).has('auction.results:view')).toBe(false)
  })

  it('a lent section appears on the menu under Extra access and opens', async () => {
    const useStore = await freshStore()
    const pages = useStore.getState().pageRegistry
    const perms = effectivePermissions(policy, 'finance_admin', 'u1', NOW)
    expect(borrowedSections(perms, 'finance_admin').map((b) => b.section.id)).toEqual(['auction.results'])
    const menu = pagesForAccess(pages, 'finance_admin', perms)
    const extra = menu.filter((p) => p.roleKey === 'finance_admin' && p.category === 'Extra access')
    expect(extra.map((p) => p.to)).toEqual(['/auction/results'])
    expect(pathAccess(perms, '/auction/results')).toBe('allowed')
    expect(pathAccess(perms, '/auction/live')).toBe('denied')
  })

  it('a removed View drops the page from the menu and closes the route', async () => {
    const useStore = await freshStore()
    const pages = useStore.getState().pageRegistry
    const p: AccessPolicy = { ...EMPTY_POLICY, users: { u3: { overrides: [{ key: 'finance.refunds:view', mode: 'remove' }], extended: {}, reason: 'x', updatedAt: '', updatedBy: '' } } }
    const perms = effectivePermissions(p, 'finance_admin', 'u3', NOW)
    expect(pagesForAccess(pages, 'finance_admin', perms).some((x) => x.roleKey === 'finance_admin' && x.to === '/finance/refunds')).toBe(false)
    expect(pathAccess(perms, '/finance/refunds')).toBe('denied')
  })

  it('a locked permission cannot be granted, even if it is in the record', () => {
    const p: AccessPolicy = { ...EMPTY_POLICY, users: { u4: { overrides: [{ key: 'ceo.approvals:approve', mode: 'grant' }], extended: {}, reason: 'x', updatedAt: '', updatedBy: '' } } }
    expect(effectivePermissions(p, 'finance_admin', 'u4', NOW).has('ceo.approvals:approve')).toBe(false)
  })
})

describe('store actions', () => {
  const firstOf = (users: { id: string; role: string }[], role: string) => users.find((u) => u.role === role)!

  it('refuses anyone but a Sub Admin or Super Admin', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn('finance@gmail.com', 'FerroBid@Dev2026')
    const r = useStore.getState().resetRoleAccess('buyer', 'some reason here')
    expect(r).toEqual({ ok: false, error: 'Accounts are administered by a Sub Admin or a Super Admin' })
  })

  it('a Super Admin lends a section to one person, with a reason, audited and notified', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn(...SUPER)
    const target = firstOf(useStore.getState().users, 'finance_admin')
    const before = useStore.getState().auditEvents.length
    const r = useStore.getState().saveUserAccess(target.id, {
      overrides: [{ key: 'auction.results:view', mode: 'grant' }], extended: { limits: { refund: '1l' } },
      reason: 'Covering refund approvals while Priya is on leave', until: '2026-12-31',
    })
    expect(r).toEqual({ ok: true })
    const s = useStore.getState()
    expect(s.accessPolicy.users[target.id].overrides).toEqual([{ key: 'auction.results:view', mode: 'grant' }])
    expect(s.accessPolicy.users[target.id].extended).toEqual({ limits: { refund: '1l' } })
    /* Every save moves the revision on, so the server can refuse a stale copy. */
    expect(s.accessPolicy.rev).toBe(1)
    expect(s.auditEvents.length).toBe(before + 1)
    expect(s.auditEvents.some((e) => e.action === 'access.user' && e.severity === 'critical')).toBe(true)
    expect(s.notifications.some((n) => n.userId === target.id && n.title === 'Your access changed')).toBe(true)
  })

  it('needs a reason', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn(...SUPER)
    const target = firstOf(useStore.getState().users, 'finance_admin')
    const r = useStore.getState().saveUserAccess(target.id, { overrides: [{ key: 'auction.results:view', mode: 'grant' }], extended: {}, reason: ' ' })
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/reason/)
  })

  it('a Sub Admin cannot change the CEO role, a CEO, or grant beyond their own role', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn(...SUB)
    const s = useStore.getState()
    expect(s.role).toBe('sub_admin')
    expect(s.resetRoleAccess('ceo', 'some reason here').error).toMatch(/Super Admin/)
    const ceo = firstOf(s.users, 'ceo')
    expect(s.saveUserAccess(ceo.id, { overrides: [], extended: { caps: { unmask: false } }, reason: 'some reason here' }).error).toMatch(/Super Admin/)
    const am = firstOf(s.users, 'auction_manager')
    /* Finance › Refunds › Approve is not something the Sub Admin role holds. */
    expect(s.saveUserAccess(am.id, { overrides: [{ key: 'finance.refunds:approve', mode: 'grant' }], extended: {}, reason: 'some reason here' }).error)
      .toMatch(/only give access the Sub Admin role holds/)
    /* A personal desk is never lent, whoever asks. */
    expect(s.saveUserAccess(am.id, { overrides: [{ key: 'ceo.reports:view', mode: 'grant' }], extended: {}, reason: 'some reason here' }).error)
      .toMatch(/cannot be lent/)
    /* Finance › Refunds › View is. */
    expect(s.saveUserAccess(am.id, { overrides: [{ key: 'finance.refunds:view', mode: 'grant' }], extended: {}, reason: 'some reason here' })).toEqual({ ok: true })
  })

  it('a Sub Admin cannot grant impersonation or a limit above ₹5 lakh', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn(...SUB)
    const s = useStore.getState()
    const fin = firstOf(s.users, 'finance_admin')
    expect(s.saveUserAccess(fin.id, { overrides: [], extended: { caps: { impersonate: true } }, reason: 'some reason here' }).error).toMatch(/Log in as another user/)
    expect(s.saveUserAccess(fin.id, { overrides: [], extended: { limits: { refund: '25l' } }, reason: 'some reason here' }).error).toMatch(/5 lakh/)
  })

  it('a role edit replaces the defaults and a reset puts them back', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn(...SUPER)
    const role = 'finance_admin' as const
    const base = rolePermissions(useStore.getState().accessPolicy, role)
    const settings = effectiveSettings(useStore.getState().accessPolicy, role, undefined, NOW)
    const r = useStore.getState().saveRoleAccess(role, { permissions: base.filter((k) => k !== 'finance.refunds:approve'), settings, reason: 'Refunds go to the CEO this quarter' })
    expect(r).toEqual({ ok: true })
    expect(rolePermissions(useStore.getState().accessPolicy, role)).not.toContain('finance.refunds:approve')
    expect(useStore.getState().resetRoleAccess(role, 'Back to how it shipped')).toEqual({ ok: true })
    expect(useStore.getState().accessPolicy.roles[role]).toBeUndefined()
  })

  it('refuses a locked permission on a role', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn(...SUPER)
    const base = rolePermissions(EMPTY_POLICY, 'finance_admin')
    const settings = effectiveSettings(EMPTY_POLICY, 'finance_admin', undefined, NOW)
    const r = useStore.getState().saveRoleAccess('finance_admin', { permissions: [...base, 'auction.bidmonitor:void'], settings, reason: 'Trying a lock' })
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/void a bid stays/)
  })
})

describe('settings changes count regions and yards (phase 6)', () => {
  it('picking a region on a role is a change, saved and audited', async () => {
    const useStore = await freshStore()
    useStore.getState().signIn(...SUB)
    const s = useStore.getState()
    const st = effectiveSettings(s.accessPolicy, 'exec_manager', undefined, NOW)
    const r = s.saveRoleAccess('exec_manager', { permissions: rolePermissions(s.accessPolicy, 'exec_manager'), settings: { ...st, scope: 'region', regions: ['East'] }, reason: 'Operations split by zone' })
    expect(r).toEqual({ ok: true })
    expect(useStore.getState().accessPolicy.roles.exec_manager?.settings.regions).toEqual(['East'])
  })
})
