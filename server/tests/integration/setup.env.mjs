/* Preloaded via `node --import` before any test file (and therefore before
 * src/config/env.mjs or src/db/pool.mjs) runs — see the test:integration script in
 * package.json. Points the whole process at .env.test's local, disposable
 * MySQL instance instead of the real server/.env, without touching anything
 * env.mjs did before this phase beyond the ENV_FILE override itself. */
process.env.ENV_FILE = '.env.test'

/* Messages go to an in-memory outbox the tests read; nothing is ever sent. */
process.env.OTP_DRIVER = 'memory'
process.env.OTP_RESEND_GAP_SECONDS = '0'
