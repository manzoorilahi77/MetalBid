/* ---------------------------------------------------------------------------
   The database target guard (src/db/guard.mjs) keeps migration, seed and
   test-reset scripts away from remote, shared and production databases.

   The rule checks are pure. The script checks run the real scripts against an
   env file whose DB_HOST is in the reserved `.invalid` domain, which can never
   resolve, so nothing outside this machine is ever contacted: the guard must
   stop each script before it tries to connect.
--------------------------------------------------------------------------- */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { checkDatabaseTarget, isLocalHost } from '../../src/db/guard.mjs'

const serverDir = fileURLToPath(new URL('../../', import.meta.url))
const REMOTE = { host: 'shared-db.invalid', name: 'shared_db' }
const LOCAL = { host: '127.0.0.1', name: 'ferrobid_local' }

test('only this machine counts as local', () => {
  for (const h of ['localhost', '127.0.0.1', '::1', 'LOCALHOST', '', undefined]) assert.equal(isLocalHost(h), true, String(h))
  for (const h of ['ferrobid.example.in', '10.0.0.5', '127.0.0.2.example', 'db']) assert.equal(isLocalHost(h), false, h)
})

test('a local database is allowed; a local-only script still refuses production', () => {
  assert.equal(checkDatabaseTarget({ purpose: 'x', target: LOCAL, production: false, confirm: undefined }).ok, true)
  assert.equal(checkDatabaseTarget({ purpose: 'x', localOnly: true, target: LOCAL, production: false, confirm: undefined }).ok, true)
  assert.equal(checkDatabaseTarget({ purpose: 'x', localOnly: true, target: LOCAL, production: true, confirm: undefined }).ok, false)
})

test('a remote database needs the exact name confirmed in the shell', () => {
  const base = { purpose: 'Migration', target: REMOTE, production: false }
  assert.equal(checkDatabaseTarget({ ...base, confirm: undefined }).ok, false)
  assert.equal(checkDatabaseTarget({ ...base, confirm: 'other_db' }).ok, false)
  assert.equal(checkDatabaseTarget({ ...base, confirm: 'shared_db' }).ok, true)
  assert.match(checkDatabaseTarget({ ...base, confirm: undefined }).reason, /FERROBID_REMOTE_DB_CONFIRM=shared_db/)
})

test('a local-only script never runs against a remote database, even when confirmed', () => {
  const r = checkDatabaseTarget({ purpose: 'Seed', localOnly: true, target: REMOTE, production: false, confirm: 'shared_db' })
  assert.equal(r.ok, false)
})

/* ---- the real scripts stop before connecting ---- */

const ENV_NAME = '.env.guardtest'
writeFileSync(join(serverDir, ENV_NAME), [
  `DB_HOST=${REMOTE.host}`, 'DB_PORT=3306', `DB_NAME=${REMOTE.name}`, 'DB_USER=nobody', 'DB_PASSWORD=x',
  'AUTH_SECRET=guard-test-secret-guard-test-secret-0123', 'NODE_ENV=test',
].join('\n'))
after(() => rmSync(join(serverDir, ENV_NAME), { force: true }))

function run(script, args = [], extraEnv = {}) {
  const env = { ...process.env, ENV_FILE: ENV_NAME, ...extraEnv }
  delete env.FERROBID_REMOTE_DB_CONFIRM
  Object.assign(env, extraEnv)
  try {
    const out = execFileSync(process.execPath, [script, ...args], { cwd: serverDir, env, stdio: 'pipe', timeout: 20_000 })
    return { code: 0, text: out.toString() }
  } catch (err) {
    return { code: err.status, text: `${err.stdout ?? ''}${err.stderr ?? ''}` }
  }
}

for (const [script, args] of [
  ['scripts/migrate.mjs', []],
  ['scripts/seed-cms.mjs', []],
  ['scripts/seed-demo.mjs', []],
  ['scripts/set-password.mjs', ['--seed-dev']],
]) {
  test(`${script} ${args.join(' ')} refuses a remote database without confirmation`, () => {
    const r = run(script, args)
    assert.equal(r.code, 1, r.text)
    assert.match(r.text, /Refusing to continue/)
  })
}

test('the fixture seed refuses a remote database even when its name is confirmed', () => {
  const r = run('scripts/seed.mjs', [], { FERROBID_REMOTE_DB_CONFIRM: REMOTE.name })
  assert.notEqual(r.code, 0)
  assert.match(r.text, /Refusing to continue|seed-data/)
})

test('a confirmed migration gets past the guard (and then fails only because the host does not exist)', () => {
  const r = run('scripts/migrate.mjs', [], { FERROBID_REMOTE_DB_CONFIRM: REMOTE.name })
  assert.notEqual(r.code, 0)
  assert.doesNotMatch(r.text, /Refusing to continue/)
})
