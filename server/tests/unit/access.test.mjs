/* Unit tests for auth/access.mjs — no database: the pure parts only. */
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { isLentModule, viewsOnModule, validateAccessPolicyChange, EMPTY_POLICY } = await import('../../src/auth/accessPolicy.mjs')

const reason = 'Covering the desk this month'
const roleOf = (map) => async (ids) => Object.fromEntries(ids.map((id) => [id, map[id]]))

test('a person lent one finance section may read the finance module', () => {
  const policy = { version: 1, roles: {}, users: { u1: { overrides: [{ key: 'finance.refunds:view', mode: 'grant' }], extended: {}, reason } } }
  assert.equal(isLentModule(policy, { userId: 'u1', role: 'auction_manager' }, 'finance', '2026-12-08'), true)
  assert.equal(isLentModule(policy, { userId: 'u2', role: 'auction_manager' }, 'finance', '2026-12-08'), false)
})

test('an expired loan no longer opens the module', () => {
  const policy = { version: 1, roles: {}, users: { u1: { overrides: [{ key: 'finance.refunds:view', mode: 'grant' }], extended: {}, reason, until: '2026-12-01' } } }
  assert.equal(isLentModule(policy, { userId: 'u1', role: 'auction_manager' }, 'finance', '2026-12-08'), false)
})

test('a role-level loan opens the module for everyone holding the role', () => {
  const policy = { version: 1, roles: { finance_admin: { permissions: ['auction.results:view'], settings: {}, reason } }, users: {} }
  assert.deepEqual([...viewsOnModule(policy, { userId: 'x', role: 'finance_admin' }, 'auction', '2026-12-08')], ['auction.results:view'])
})

test('customers and personal desks are never lent', () => {
  const policy = { version: 1, roles: {}, users: { b1: { overrides: [{ key: 'finance.refunds:view', mode: 'grant' }], extended: {}, reason } } }
  assert.equal(isLentModule(policy, { userId: 'b1', role: 'buyer' }, 'finance', '2026-12-08'), false)
  assert.equal(isLentModule(policy, { userId: 'b1', role: 'auction_manager' }, 'ceo', '2026-12-08'), false)
})

const grantDoc = (userId, extra = {}) => ({
  version: 1, rev: 1, roles: {}, users: { [userId]: { overrides: [{ key: 'finance.refunds:view', mode: 'grant' }], extended: {}, reason, ...extra } },
})

test('a Super Admin may change anyone but a Super Admin', async () => {
  await validateAccessPolicyChange(EMPTY_POLICY, grantDoc('c1'), { role: 'super_admin', userId: 's' }, roleOf({ c1: 'ceo' }))
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, grantDoc('s2'), { role: 'super_admin', userId: 's' }, roleOf({ s2: 'super_admin' })))
})

test('a Sub Admin may not change a CEO, another Sub Admin, or themselves', async () => {
  const actor = { role: 'sub_admin', userId: 'me' }
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, grantDoc('c1'), actor, roleOf({ c1: 'ceo' })), /Super Admin/)
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, grantDoc('s1'), actor, roleOf({ s1: 'sub_admin' })), /Super Admin/)
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, grantDoc('me'), actor, roleOf({ me: 'auction_manager' })), /own access/)
  await validateAccessPolicyChange(EMPTY_POLICY, grantDoc('a1'), actor, roleOf({ a1: 'auction_manager' }))
})

test('a Sub Admin may not grant impersonation or a limit above ₹5 lakh', async () => {
  const actor = { role: 'sub_admin', userId: 'me' }
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, grantDoc('f1', { extended: { caps: { impersonate: true } } }), actor, roleOf({ f1: 'finance_admin' })), /Log in as/)
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, grantDoc('f1', { extended: { limits: { refund: '25l' } } }), actor, roleOf({ f1: 'finance_admin' })), /5 lakh/)
  await validateAccessPolicyChange(EMPTY_POLICY, grantDoc('f1', { extended: { limits: { refund: '1l' } } }), actor, roleOf({ f1: 'finance_admin' }))
})

test('a Sub Admin may not edit the Sub Admin or CEO role', async () => {
  const doc = { version: 1, rev: 1, roles: { ceo: { permissions: ['ceo.dashboard:view'], settings: {}, reason } }, users: {} }
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, doc, { role: 'sub_admin', userId: 'me' }, roleOf({})), /Super Admin/)
})

test('a customer never holds a staff screen', async () => {
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, grantDoc('b1'), { role: 'super_admin', userId: 's' }, roleOf({ b1: 'buyer' })), /Customer/)
})

test('malformed documents are refused', async () => {
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, { version: 2 }, { role: 'super_admin' }, roleOf({})), /version 1/)
  const noReason = { version: 1, rev: 1, roles: {}, users: { a: { overrides: [], extended: {}, reason: '' } } }
  await assert.rejects(validateAccessPolicyChange(EMPTY_POLICY, noReason, { role: 'super_admin' }, roleOf({ a: 'buyer' })), /reason/)
})

test('a save from a stale copy is refused as a conflict', async () => {
  const stored = { ...grantDoc('a1'), rev: 5 }
  await assert.rejects(validateAccessPolicyChange(stored, { ...grantDoc('a2'), rev: 1 }, { role: 'super_admin', userId: 's' }, roleOf({ a2: 'auction_manager' })), /changed since/)
  await validateAccessPolicyChange(stored, { ...grantDoc('a1'), rev: 7 }, { role: 'super_admin', userId: 's' }, roleOf({ a1: 'auction_manager' }))
})

/* ---------------------------- phase 2: actions ---------------------------- */

const { isLentWriter, writesOnModule, hasCapability, ROLE_DEFAULT_SETTINGS } = await import('../../src/auth/accessPolicy.mjs')
const DAY = '2026-12-08'

test('a lent action lets a staff account write that desk’s records, and only those', () => {
  const policy = { version: 1, roles: {}, users: { u1: { overrides: [{ key: 'finance.refunds:approve', mode: 'grant' }], extended: {}, reason } } }
  const am = { userId: 'u1', role: 'auction_manager' }
  assert.equal(isLentWriter(policy, am, 'refundRequests', DAY), true)
  assert.equal(isLentWriter(policy, am, 'bids', DAY), false)
  assert.equal(isLentWriter(policy, am, 'companyBankAccounts', DAY), false)
  assert.equal(isLentWriter(policy, am, 'users', DAY), false)
})

test('View alone, a customer or an expired loan never writes', () => {
  const view = { version: 1, roles: {}, users: { u1: { overrides: [{ key: 'finance.refunds:view', mode: 'grant' }], extended: {}, reason } } }
  assert.equal(isLentWriter(view, { userId: 'u1', role: 'auction_manager' }, 'refundRequests', DAY), false)
  const grant = { version: 1, roles: {}, users: { b1: { overrides: [{ key: 'finance.refunds:approve', mode: 'grant' }], extended: {}, reason } } }
  assert.equal(isLentWriter(grant, { userId: 'b1', role: 'buyer' }, 'refundRequests', DAY), false)
  const old = { version: 1, roles: {}, users: { u1: { overrides: [{ key: 'finance.refunds:approve', mode: 'grant' }], extended: {}, reason, until: '2026-12-01' } } }
  assert.equal(isLentWriter(old, { userId: 'u1', role: 'auction_manager' }, 'refundRequests', DAY), false)
})

test('a personal removal takes back a role-level loan', () => {
  const policy = {
    version: 1,
    roles: { exec_manager: { permissions: ['finance.payments:approve'], settings: {}, reason } },
    users: { u1: { overrides: [{ key: 'finance.payments:approve', mode: 'remove' }], extended: {}, reason } },
  }
  assert.equal(writesOnModule(policy, { userId: 'u2', role: 'exec_manager' }, 'finance', DAY).size, 1)
  assert.equal(writesOnModule(policy, { userId: 'u1', role: 'exec_manager' }, 'finance', DAY).size, 0)
})

test('capabilities: role defaults, a role edit, a personal exception; Super Admin always', () => {
  const sub = { userId: 's1', role: 'sub_admin' }
  assert.equal(hasCapability(EMPTY_POLICY, sub, 'impersonate', DAY), true)
  assert.equal(hasCapability(EMPTY_POLICY, { userId: 'f1', role: 'finance_admin' }, 'impersonate', DAY), false)
  const off = { version: 1, roles: {}, users: { s1: { overrides: [], extended: { caps: { impersonate: false } }, reason } } }
  assert.equal(hasCapability(off, sub, 'impersonate', DAY), false)
  assert.equal(hasCapability(off, sub, 'resetpw', DAY), true)
  const role = { version: 1, roles: { sub_admin: { permissions: [], settings: { limits: {}, caps: { resetpw: false } }, reason } }, users: {} }
  assert.equal(hasCapability(role, sub, 'resetpw', DAY), false)
  assert.equal(hasCapability(off, { userId: 'x', role: 'super_admin' }, 'impersonate', DAY), true)
})

test('a Sub Admin saving a role whose default limit is already unlimited is not refused for it', async () => {
  const next = {
    version: 1, rev: 1, users: {},
    roles: { finance_admin: { permissions: ['finance.refunds:view'], settings: { scope: 'all', regions: [], yards: [], ...ROLE_DEFAULT_SETTINGS.finance_admin }, reason } },
  }
  await validateAccessPolicyChange(EMPTY_POLICY, next, { role: 'sub_admin', userId: 's1' }, roleOf({}))
})

/* ------------------------ phase 6: removed actions ------------------------ */

const { removedWriteRefusal, holdsKey } = await import('../../src/auth/accessPolicy.mjs')

test('an untouched policy refuses no staff write', () => {
  for (const role of ['finance_admin', 'exec_manager', 'auction_manager', 'sub_admin', 'ceo']) {
    for (const entity of ['invoices', 'demandDrafts', 'announcements', 'lots', 'refundRequests']) {
      assert.equal(removedWriteRefusal(EMPTY_POLICY, { userId: 'x', role }, entity, DAY), null, `${role} ${entity}`)
    }
  }
})

test('removing every action that writes a record refuses the write; keeping one allows it', () => {
  const all = { version: 1, roles: {}, users: { f1: { reason, extended: {}, overrides: [
    { key: 'finance.invoices:create', mode: 'remove' }, { key: 'finance.invoices:edit', mode: 'remove' }, { key: 'finance.invoices:void', mode: 'remove' },
  ] } } }
  const fin = { userId: 'f1', role: 'finance_admin' }
  assert.match(removedWriteRefusal(all, fin, 'invoices', DAY), /no longer includes/)
  assert.equal(removedWriteRefusal(all, fin, 'bankStatementLines', DAY), null)
  const one = { ...all, users: { f1: { ...all.users.f1, overrides: all.users.f1.overrides.slice(1) } } }
  assert.equal(removedWriteRefusal(one, fin, 'invoices', DAY), null)
})

test('a saved role record decides; a personal grant restores; customers and the Super Admin are never checked', () => {
  const policy = { version: 1, roles: { auction_manager: { permissions: ['auction.results:view'], settings: {}, reason } }, users: { a1: { reason, extended: {}, overrides: [{ key: 'auction.results:approve', mode: 'grant' }] } } }
  assert.match(removedWriteRefusal(policy, { userId: 'a2', role: 'auction_manager' }, 'resultConfirmations', DAY), /no longer/)
  assert.equal(removedWriteRefusal(policy, { userId: 'a1', role: 'auction_manager' }, 'resultConfirmations', DAY), null)
  assert.equal(removedWriteRefusal(policy, { userId: 'b', role: 'buyer' }, 'withdrawalRequests', DAY), null)
  assert.equal(holdsKey(policy, { userId: 's', role: 'super_admin' }, 'auction.results:approve', DAY), true)
})

test('demand drafts check the key of the desk that issues them', () => {
  const policy = { version: 1, roles: {}, users: { e1: { reason, extended: {}, overrides: [{ key: 'ops.settlement:edit', mode: 'remove' }] } } }
  assert.match(removedWriteRefusal(policy, { userId: 'e1', role: 'exec_manager' }, 'demandDrafts', DAY), /no longer/)
  assert.equal(removedWriteRefusal(policy, { userId: 'e1', role: 'finance_admin' }, 'demandDrafts', DAY), null)
})
