/* Health check, the realtime stream and the manual scheduler tick. */
import { pool } from '../db/pool.mjs'
import { requireRole } from '../auth/middleware.mjs'
import { ADMIN_ROLES } from '../auth/roles.mjs'
import { subscribe, subscriberCount } from '../realtime/bus.mjs'
import { clientIp } from '../security/ratelimit.mjs'
import { tick } from '../jobs/scheduler.mjs'
import { public_, route } from './helpers.mjs'

/** Operational endpoints: health, server-sent events, scheduler. */
export function registerSystemRoutes(app) {
  /* ============================== health ==================================== */

  app.get('/api/health', public_, route(async (_req, res) => {
    const [row] = await pool.query('SELECT 1 AS ok')
    // Number(): mysql2 returns BIGINT-typed results as strings under
    // bigNumberStrings, and that includes integer literals and COUNT(*).
    res.json({
      ok: Number(row[0].ok) === 1,
      serverTime: new Date().toISOString(),
      streams: subscriberCount(),
    })
  }))

  /* =============================== realtime ================================= */

  /* Anybody may watch — a guest sees a live ladder on the public catalogue page.
     What each subscriber receives is filtered per event in the bus, so a private
     event (an outbid notice) reaches one account only. */
  app.get('/api/stream', public_, (req, res) => {
    subscribe({
      req, res, ip: clientIp(req),
      userId: req.auth?.userId ?? null,
      role: req.auth?.role ?? 'guest',
      catalogueId: typeof req.query.catalogueId === 'string' ? req.query.catalogueId : null,
      lastEventId: req.headers['last-event-id'] ?? req.query.lastEventId,
    })
  })

  /* =============================== scheduler ================================ */

  /* Run a pass by hand — for an operator who needs a close to happen now, and for
     the case where this process runs with the scheduler disabled and cron pokes
     it instead. */
  app.post('/api/jobs/tick', requireRole(ADMIN_ROLES), route(async (_req, res) => {
    res.json(await tick())
  }))
}
