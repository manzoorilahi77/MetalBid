/* ---------------------------------------------------------------------------
   Database target guard for scripts and tests.

   Migration, seed and test-reset scripts write to whatever database the env
   file names. A wrong ENV_FILE, or simply forgetting it, used to be enough to
   point them at the shared development server or a live database. Every such
   script now calls `assertSafeDatabase()` before its first query.

   The rules:

   * A database on this machine (DB_HOST localhost, 127.0.0.1 or ::1) is
     always allowed, except that `localOnly` callers also refuse when
     NODE_ENV=production.
   * Any other host is refused unless the person running the script confirms
     the exact database name in the shell, not in a file:
         FERROBID_REMOTE_DB_CONFIRM=<DB_NAME> npm run db:migrate
     Reading it only from the process environment means an env file can never
     pre-authorise itself.
   * `localOnly` callers (anything that wipes tables or loads demonstration
     data: the fixture seed, the demo seed, development passwords, the test
     reset) never run against another host, and never with NODE_ENV=production,
     whatever is confirmed.

   The host and name checked are read from the same place the pool reads them
   (config/env.mjs), so the check and the connection can never disagree.
--------------------------------------------------------------------------- */
import { env, PRODUCTION } from '../config/env.mjs'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])

/** Whether a DB_HOST value names this machine. An empty host means the
 *  driver's default, which is localhost. */
export function isLocalHost(host) {
  const h = String(host ?? '').trim().toLowerCase()
  return h === '' || LOCAL_HOSTS.has(h)
}

/**
 * Decide whether `purpose` may run against the configured database.
 * Pure: returns `{ ok, reason }` so it can be tested without exiting.
 *
 * @param {object} o
 * @param {string} o.purpose          what is about to run, for the message
 * @param {boolean} [o.localOnly]     true for scripts that wipe or load demo data
 * @param {object} [o.target]         `{ host, name }`; defaults to the env file
 * @param {boolean} [o.production]    defaults to config/env.mjs PRODUCTION
 * @param {string} [o.confirm]        defaults to process.env.FERROBID_REMOTE_DB_CONFIRM
 */
export function checkDatabaseTarget({
  purpose,
  localOnly = false,
  target = { host: env.DB_HOST, name: env.DB_NAME },
  production = PRODUCTION,
  confirm = process.env.FERROBID_REMOTE_DB_CONFIRM,
}) {
  const where = `${target.name || '(no DB_NAME)'} on ${target.host || 'localhost'}`
  if (localOnly && production) {
    return { ok: false, reason: `${purpose} refuses to run with NODE_ENV=production (target: ${where}).` }
  }
  if (isLocalHost(target.host)) return { ok: true, reason: `local database ${where}` }
  if (localOnly) {
    return { ok: false, reason: `${purpose} only runs against a database on this machine; DB_HOST points at ${where}.` }
  }
  if (confirm && confirm === target.name) return { ok: true, reason: `remote database ${where}, confirmed` }
  return {
    ok: false,
    reason: `${purpose} would run against the remote database ${where}. ` +
      `If that is intended, confirm the database name in the shell: FERROBID_REMOTE_DB_CONFIRM=${target.name} ...`,
  }
}

/** Stop the process before any query when the target is not allowed. */
export function assertSafeDatabase(options) {
  const { ok, reason } = checkDatabaseTarget(options)
  if (!ok) {
    console.error(`\nRefusing to continue: ${reason}\n`)
    process.exit(1)
  }
  return reason
}
