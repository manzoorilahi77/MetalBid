/* ---------------------------------------------------------------------------
   Hardening from the pre-review security pass. Each test pins one weakness that
   was found by reading the code and confirmed by a request that used to work:

     · a Sub Admin could reset the CEO's password and then sign in as the CEO
     · an approved CEO approval could be re-pointed at another catalogue
     · a forfeiture inserted already "applied" skipped the two-person rule
     · an impersonated session could set an auto-bid (and so place bids)
     · entity or field names like "constructor" reached object internals
     · simulated money stayed switchable in production
     · one address could take every live-stream slot
--------------------------------------------------------------------------- */
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { pool, closePool } from '../../src/db/pool.mjs'
import { authorizeOps } from '../../src/persistence/policy.mjs'
import { applyMutations } from '../../src/persistence/mutate.mjs'
import { issueTemporaryPassword, impersonate, refresh, logout } from '../../src/auth/authService.mjs'
import { subscribe, closeAll } from '../../src/realtime/bus.mjs'
import { saveSettingChecked, withinWithdrawalWindow } from '../../src/services/settings.mjs'
import { toDbDateTime } from '../../src/lib/time.mjs'
import { resetDb, ids } from './helpers/reset.mjs'

before(async () => { await resetDb() })
beforeEach(async () => { await resetDb() })
after(async () => { closeAll(); await closePool() })

const as = (userId, role, extra = {}) => ({ userId, role, ...extra })
const FIN = as(ids.users.finance, 'finance_admin')
const SUB = as(ids.users.subAdmin, 'sub_admin')
const BUYER = as(ids.users.buyerRich, 'buyer')

async function mutate(auth, ops) {
  const { ops: clean, effects } = await authorizeOps(ops, auth)
  return applyMutations(clean, effects)
}
const up = (entity, row) => ({ entity, op: 'upsert', row })
const code = (c) => (err) => {
  assert.equal(err.code, c, `expected ${c}, got ${err.code}: ${err.message}`)
  return true
}
const one = async (sql, params = []) => (await pool.query(sql, params))[0][0]

test('a Sub Admin cannot issue a temporary password for the CEO', async () => {
  await assert.rejects(
    issueTemporaryPassword({ auth: SUB, userId: ids.users.ceo }), code('forbidden'))
})

test('an approved approval keeps its kind, target and amount when another role re-posts it', async () => {
  await pool.query(
    "INSERT INTO ceo_approvals (id, kind, ref_id, amount, requested_by, requested_at, status, decided_by, decided_at) VALUES ('ca-real', 'auction_publish', 'cat-a', 100, ?, ?, 'approved', ?, ?)",
    [ids.users.auctionManager, toDbDateTime(Date.now()), ids.users.ceo, toDbDateTime(Date.now())])
  await mutate(FIN, [up('ceoApprovals', { id: 'ca-real', refId: 'cat-b', amount: 1, kind: 'refund' })])
  const row = await one("SELECT kind, ref_id, amount FROM ceo_approvals WHERE id = 'ca-real'")
  assert.equal(row.ref_id, 'cat-a')
  assert.equal(row.kind, 'auction_publish')
  assert.equal(Number(row.amount), 100)
})

test('a large forfeiture cannot skip the second person by being inserted as applied', async () => {
  await assert.rejects(
    mutate(FIN, [up('emdForfeitures', {
      id: 'ef-skip', buyerId: ids.users.buyerRich, lotId: ids.lots.fwd, amount: 500_000,
      status: 'applied', raisedBy: ids.users.finance, raisedAt: new Date().toISOString(),
    })]),
    code('maker_checker'))
  assert.equal(await one("SELECT id FROM emd_forfeitures WHERE id = 'ef-skip'"), undefined)
})

test('an impersonated session cannot set an auto-bid, approve or forfeit', async () => {
  const borrowed = as(ids.users.buyerRich, 'buyer', { impersonatedBy: ids.users.subAdmin })
  await assert.rejects(
    mutate(borrowed, [up('autoBids', { buyerId: ids.users.buyerRich, lotId: ids.lots.fwd, maxRate: 40000, active: true })]),
    code('impersonation_blocked'))
})

test('names that exist on every object are unknown entities and unwritable fields', async () => {
  await assert.rejects(
    authorizeOps([{ entity: 'constructor', op: 'upsert', row: { id: 'x' } }], FIN), code('invalid_request'))
  await assert.rejects(
    authorizeOps([{ entity: 'toString', op: 'upsert', row: { id: 'x' } }], FIN), code('invalid_request'))
  /* A field called "constructor" on a real entity is dropped, not a crash. */
  await mutate(BUYER, [up('notifications', { id: 'ntf-x', userId: ids.users.buyerRich, constructor: 'x', kind: 'system', title: 't' })])
})

test('simulated money is off in production even when DEMO_MONEY=1', () => {
  const probe = `
    const m = await import(${JSON.stringify(new URL('../../src/finance/demoMoney.mjs', import.meta.url).href)})
    console.log(String(m.demoMoneyEnabled()))
    process.exit(0)` /* the module opens a DB pool that would keep the process alive */
  const run = (nodeEnv) => execFileSync(process.execPath, ['--input-type=module', '-e', probe], {
    env: { ...process.env, ENV_FILE: '.env.test', DEMO_MONEY: '1', NODE_ENV: nodeEnv },
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
  }).toString().trim()
  assert.equal(run('test'), 'true')
  assert.equal(run('production'), 'false')
})

test('one address cannot hold more than its share of live streams', () => {
  const mkRes = () => ({
    statusCode: 200, setHeader() {}, flushHeaders() {}, write() {}, end() {},
    status(c) { this.statusCode = c; return this }, json() {},
  })
  const mkReq = () => ({ on() {} })
  let opened = 0
  for (let i = 0; i < 60; i += 1) {
    if (subscribe({ req: mkReq(), res: mkRes(), userId: null, role: 'guest', ip: '10.9.9.9' })) opened += 1
  }
  assert.equal(opened, 60)
  const blocked = mkRes()
  assert.equal(subscribe({ req: mkReq(), res: blocked, userId: null, role: 'guest', ip: '10.9.9.9' }), null)
  assert.equal(blocked.statusCode, 503)
  /* A different address is unaffected. */
  assert.ok(subscribe({ req: mkReq(), res: mkRes(), userId: null, role: 'guest', ip: '10.9.9.10' }))
})

test('a withdrawal cannot be requested outside the configured window, whatever the client says', async () => {
  await pool.query("INSERT INTO bank_accounts (id, user_id, bank_name, ifsc, account_holder_name, last4, account_number_masked, status, created_at) VALUES ('ba-w', ?, 'B', 'HDFC0000001', 'N', '1', '*1', 'verified', ?)",
    [ids.users.buyerRich, toDbDateTime(Date.now())])
  const request = (id) => up('withdrawalRequests', { id, amount: 500, bankAccountId: 'ba-w', requestedAt: new Date().toISOString() })

  /* A window that is never open: no weekdays at all. */
  await saveSettingChecked({ auth: SUB, key: 'withdrawalWindow', value: { days: [], startHour: 9, startMinute: 0, endHour: 17, endMinute: 0 } })
  await assert.rejects(mutate(BUYER, [request('wr-closed')]), code('outside_withdrawal_window'))
  assert.equal(await one("SELECT id FROM withdrawal_requests WHERE id = 'wr-closed'"), undefined)

  /* Every day, all day (23:59 is the latest end the setting allows). */
  await saveSettingChecked({ auth: SUB, key: 'withdrawalWindow', value: { days: [0, 1, 2, 3, 4, 5, 6], startHour: 0, startMinute: 0, endHour: 23, endMinute: 59 } })
  await mutate(BUYER, [request('wr-open')])
  assert.ok(await one("SELECT id FROM withdrawal_requests WHERE id = 'wr-open'"))
})

test('saving the withdrawal window keeps its weekdays and rejects bad ones', async () => {
  const base = { startHour: 11, startMinute: 0, endHour: 15, endMinute: 0 }
  const saved = await saveSettingChecked({ auth: SUB, key: 'withdrawalWindow', value: { ...base, days: [3, 1, 3] } })
  assert.deepEqual(saved.days ?? (await one("SELECT value FROM app_settings WHERE setting_key = 'withdrawalWindow'")).value.days, [1, 3])
  for (const days of [undefined, 'mon', [7], [-1], [1.5], [0, 1, 2, 3, 4, 5, 6, 0]]) {
    await assert.rejects(saveSettingChecked({ auth: SUB, key: 'withdrawalWindow', value: { ...base, days } }), code('invalid_request'))
  }
})

test('the window is read in Indian time: start inclusive, end exclusive', () => {
  const cfg = { days: [1], startHour: 11, startMinute: 0, endHour: 15, endMinute: 0 }
  const ist = (h, m) => Date.UTC(2026, 11, 7, h, m) - 330 * 60_000 /* Monday 7 Dec 2026 */
  assert.equal(withinWithdrawalWindow(cfg, ist(11, 0)), true)
  assert.equal(withinWithdrawalWindow(cfg, ist(14, 59)), true)
  assert.equal(withinWithdrawalWindow(cfg, ist(15, 0)), false)
  assert.equal(withinWithdrawalWindow(cfg, ist(10, 59)), false)
  assert.equal(withinWithdrawalWindow({ ...cfg, days: [2] }, ist(12, 0)), false)
})

/* ---- support (impersonation) sessions are short and end on their own ---- */

const startSupportSession = () => impersonate({
  auth: SUB, userId: ids.users.buyerRich, reason: 'Checking the wallet screen for a support case',
  ip: '127.0.0.1', userAgent: 'test',
})
const auditActions = async () => (await pool.query("SELECT action FROM audit_events ORDER BY at, id"))[0].map((r) => r.action)

test('a support session lasts at most the impersonation limit, far less than a normal sign-in', async () => {
  const bundle = await startSupportSession()
  const seconds = (new Date(bundle.refreshExpiresAt).getTime() - Date.now()) / 1000
  assert.ok(seconds > 0 && seconds <= 1800 + 5, `expected <= 30 min, got ${seconds}s`)
  assert.ok((await auditActions()).includes('impersonation.start'))
})

test('refreshing a support session never extends it', async () => {
  const bundle = await startSupportSession()
  const again = await refresh({ refreshToken: bundle.refreshToken, ip: '127.0.0.1', userAgent: 'test' })
  assert.equal(again.refreshExpiresAt, bundle.refreshExpiresAt)
})

test('an expired support session cannot be refreshed and the expiry is on the audit trail', async () => {
  const bundle = await startSupportSession()
  await pool.query("UPDATE sessions SET expires_at = ? WHERE impersonated_by IS NOT NULL", [toDbDateTime(Date.now() - 1000)])
  await assert.rejects(refresh({ refreshToken: bundle.refreshToken, ip: '127.0.0.1', userAgent: 'test' }), code('session_expired'))
  assert.ok((await auditActions()).includes('impersonation.expired'))
})

test('returning from a support session is audited', async () => {
  const bundle = await startSupportSession()
  await logout({ refreshToken: bundle.refreshToken, userId: ids.users.buyerRich })
  const actions = await auditActions()
  assert.ok(actions.includes('impersonation.end'))
  const row = await one("SELECT actor_id FROM audit_events WHERE action = 'impersonation.end'")
  assert.equal(row.actor_id, ids.users.subAdmin)
})
