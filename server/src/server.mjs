/* ---------------------------------------------------------------------------
   FerroBid API — process entry point.

   Builds the app (app.mjs), listens, starts the auction scheduler and shuts down
   cleanly on SIGINT/SIGTERM. Run with `npm start` or `npm run dev`.
--------------------------------------------------------------------------- */
import { env } from './config/env.mjs'
import { closePool } from './db/pool.mjs'
import { formatIst } from './lib/time.mjs'
import { createApp } from './app.mjs'
import { ensureUploadDir, UPLOAD_ROOT } from './services/uploads.mjs'
import { closeAll as closeStreams } from './realtime/bus.mjs'
import { startScheduler, stopScheduler } from './jobs/scheduler.mjs'

const PORT = Number(env.PORT ?? 4000)
const app = createApp()

await ensureUploadDir()

const server = app.listen(PORT, () => {
  console.log(`FerroBid API on http://localhost:${PORT}`)
  console.log(`  auth      POST /api/auth/login · refresh · logout · password   GET /api/auth/me`)
  console.log(`  public    GET  /api/health · /api/home · /api/cms/page · /api/stream`)
  console.log(`  scoped    GET  /api/buyer/:id · /api/seller/:id · /api/field/:id   (self or back office)`)
  console.log(`  staff     GET  /api/exec · /api/auction · /api/finance · /api/sub · /api/admin · /api/ceo`)
  console.log(`  writes    POST /api/bids · /api/emd/fund · /api/mutate · /api/uploads`)
  console.log(`  cms       GET/POST/PATCH /api/cms/*`)
  console.log(`  uploads   ${UPLOAD_ROOT}`)
  console.log(`  started   ${formatIst(new Date())} IST`)
})

/* The scheduler runs in-process by default. Set SCHEDULER=off and drive it with
   `POST /api/jobs/tick` from cron when the API runs in more than one process
   and you would rather one machine own the clock. */
if ((env.SCHEDULER ?? 'on') !== 'off') {
  startScheduler({ intervalMs: Number(env.SCHEDULER_INTERVAL_MS ?? 15_000) })
} else {
  console.log('[scheduler] disabled — drive it with POST /api/jobs/tick')
}

let shuttingDown = false
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`\n[api] ${sig} — shutting down`)
    stopScheduler()
    closeStreams()
    server.close(async () => {
      await closePool()
      process.exit(0)
    })
    /* A stream that will not close, or a query mid-flight, must not hold the
       process open forever — the host will SIGKILL it anyway, less tidily. */
    setTimeout(() => process.exit(0), 10_000).unref()
  })
}

/* An unhandled rejection anywhere means a promise chain lost its error. Log it
   with enough context to find, and keep serving: killing the process over one
   dropped rejection takes every live bidder down with it. */
process.on('unhandledRejection', (reason) => {
  console.error('[api] unhandled rejection', reason)
})
