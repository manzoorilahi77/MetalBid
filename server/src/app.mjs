/* ---------------------------------------------------------------------------
   FerroBid API — the Express application.

   Every route (see ./routes) carries an explicit guard. That is deliberate and it is the
   main change from the version of this file that had none: a route with no
   guard should be *visibly* unguarded — `public` says so in as many characters
   as `requireRole` does — rather than open because nobody remembered.

   The guards, in the order they get stricter:

     public                 anybody, signed in or not
     requireAuth            any account
     requireSelfOrRole      your own record, or a role whose job includes it
     requireRole(...)       a named set of roles
     requireGoodStanding    plus: not a defaulter (money and bidding only)

   Vite dev serves the frontend on 5173; this runs on PORT (4000 by default), so
   CORS is open to the dev origins only. Set ALLOWED_ORIGINS before deploying.
--------------------------------------------------------------------------- */
import express from 'express'
import cors from 'cors'
import { env, PRODUCTION } from './config/env.mjs'
import { describeError } from './http/errors.mjs'
import { authenticate, enforcePasswordChange, requireAuth } from './auth/middleware.mjs'
import { rateLimit, byUserOrIp } from './security/ratelimit.mjs'
import { securityHeaders, requestId, requestLog, requireJsonBody } from './security/headers.mjs'
import { MAX_UPLOAD_BYTES } from './services/uploads.mjs'

import { registerAuthRoutes } from './routes/auth.routes.mjs'
import { registerSystemRoutes } from './routes/system.routes.mjs'
import { registerReadRoutes } from './routes/reads.routes.mjs'
import { registerMoneyRoutes } from './routes/money.routes.mjs'
import { registerPersistenceRoutes } from './routes/persistence.routes.mjs'
import { registerTradingRoutes } from './routes/trading.routes.mjs'
import { registerComplianceRoutes } from './routes/compliance.routes.mjs'
import { registerCmsRoutes } from './routes/cms.routes.mjs'
import { registerUploadRoutes } from './routes/uploads.routes.mjs'

/** Build the Express app. Nothing is listening yet; server.mjs does that. */
export function createApp() {
  const app = express()

  /* cPanel and most managed hosts put a reverse proxy in front. Without this,
     every request appears to come from 127.0.0.1 and the per-IP rate limiter
     throttles the whole world as one caller. */
  app.set('trust proxy', Number(env.TRUST_PROXY ?? 1))
  app.disable('x-powered-by')

  const ALLOWED = (env.ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((s) => s.trim()).filter(Boolean)

  if (PRODUCTION && ALLOWED.some((o) => o.includes('localhost'))) {
    console.warn('[api] WARNING: ALLOWED_ORIGINS still contains a localhost origin in production')
  }

  app.use(cors({
    origin: ALLOWED,
    /* The frontend sends its access token in the Authorization header, so no
       cookie crosses the origin and credentials stay off. If this API is ever
       served same-origin with the frontend, move the refresh token to an
       httpOnly cookie and turn this on — see README. */
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Filename', 'Last-Event-ID'],
    maxAge: 86_400,
  }))

  app.use(requestId)
  app.use(securityHeaders)

  /* Who is calling, and a floor under everything, both BEFORE any body is read:
     an anonymous client must not be able to make the server buffer megabytes per
     request, and one client must not exhaust the 8-connection pool however it is
     authenticated. Per-route limits sit on top of this. */
  app.use(authenticate)
  app.use(requestLog())
  app.use(rateLimit({ name: 'global', limit: 600, windowMs: 60_000, key: byUserOrIp }))

  /* Uploads are raw bytes and must not meet the JSON parser, so they are mounted
     first. Only a signed-in caller may send a body here; anyone else is refused
     before the (up to 15 MB) buffer is read. Downloads (GET) stay public. */
  app.use('/api/uploads', (req, res, next) => (req.method === 'POST' ? requireAuth(req, res, next) : next()))
  app.use('/api/uploads', express.raw({ type: '*/*', limit: MAX_UPLOAD_BYTES }))

  /* 100kb (the express default) is too small for /api/mutate: the client sends
     one batch per user action, and a bulk decision touching a few hundred lots
     plus their audit rows clears 100kb easily. A 413 there surfaces as a save
     that retries forever. Every other route takes small bodies, so it gets a much
     lower ceiling. The first parser to run consumes the body; the second skips. */
  app.use('/api/mutate', express.json({ limit: '5mb' }))
  app.use(express.json({ limit: '1mb' }))
  app.use(requireJsonBody)

  app.use(enforcePasswordChange)

  /* ----- routes. Order matters only where paths overlap; none do. ----- */
  registerSystemRoutes(app)
  registerAuthRoutes(app)
  registerReadRoutes(app)
  registerMoneyRoutes(app)
  registerPersistenceRoutes(app)
  registerTradingRoutes(app)
  registerComplianceRoutes(app)
  registerCmsRoutes(app)
  registerUploadRoutes(app)

  /* ============================== not found ================================= */

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'No such endpoint' })
  })

  /* =============================== errors =================================== */

  app.use((err, req, res, _next) => {
    /* Rules the caller broke (bid too low, EMD over balance, wrong password) are
       expected outcomes, not faults — they carry their own status and are not
       logged as server errors. Anything else is ours. */
    const { status, body } = describeError(err, { production: PRODUCTION })
    if (!err.expected && (status >= 500 || String(err.code ?? '').startsWith('ER_'))) {
      console.error(`[api] [${req.id}]`, err)
    }
    /* A 500 says nothing about itself in production, and a database error is
       never echoed (http/errors.mjs): a driver message in a response body is a map
       of the system. */
    res.status(status).json({ ...body, requestId: req.id })
  })

  return app
}
