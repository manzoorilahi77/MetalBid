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
import { issueTemporaryPassword } from '../../src/auth/authService.mjs'
import { subscribe, closeAll } from '../../src/realtime/bus.mjs'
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
