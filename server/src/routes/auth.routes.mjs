/* Sign-in, registration, recovery, sessions and impersonation. */
import * as auth from '../auth/authService.mjs'
import * as registration from '../auth/registration.mjs'
import { requireAuth, requireRole, refuseWhenImpersonated } from '../auth/middleware.mjs'
import { ADMIN_ROLES } from '../auth/roles.mjs'
import { rateLimit, byUserOrIp, clientIp } from '../security/ratelimit.mjs'
import { PRODUCTION, public_, route } from './helpers.mjs'

/** Public sign-in and recovery endpoints are rate limited by address; the rest need a session. */
export function registerAuthRoutes(app) {
  /* ================================ auth ==================================== */

  /* Tighter than the global limiter and counted by address, because the thing
     being protected is the guess rate. `countFailuresOnly` is what keeps it from
     also punishing success: an office behind one NAT address signs in all day,
     and only wrong passwords should count toward a lockout. The durable half of
     this lives in the database — see the IP failure count in auth/authService.mjs, which
     survives a restart. */
  const loginLimit = rateLimit({
    name: 'login',
    /* Loosened outside production so repeated wrong-password testing doesn't
       lock out the whole dev box for 15 minutes at a time. */
    limit: PRODUCTION ? 10 : 200,
    windowMs: 15 * 60_000,
    key: clientIp,
    countFailuresOnly: true,
  })

  app.post('/api/auth/login', public_, loginLimit, route(async (req, res) => {
    res.json(await auth.login({
      identifier: req.body?.identifier ?? req.body?.email ?? req.body?.username,
      password: req.body?.password,
      ip: clientIp(req),
      userAgent: req.headers['user-agent'],
    }))
  }))

  app.post('/api/auth/refresh', public_,
    rateLimit({ name: 'refresh', limit: 60, windowMs: 15 * 60_000, key: clientIp }),
    route(async (req, res) => {
      res.json(await auth.refresh({
        refreshToken: req.body?.refreshToken,
        ip: clientIp(req),
        userAgent: req.headers['user-agent'],
      }))
    }))

  app.post('/api/auth/logout', public_, route(async (req, res) => {
    res.json(await auth.logout({
      refreshToken: req.body?.refreshToken,
      userId: req.auth?.userId,
      everywhere: req.body?.everywhere === true,
    }))
  }))

  app.get('/api/auth/me', requireAuth, route(async (req, res) => {
    res.json(await auth.me(req.auth))
  }))

  /* ---- registration and recovery (FB-007, FB-038). Public, so tightly limited. ---- */

  app.post('/api/auth/register', public_,
    rateLimit({ name: 'register', limit: PRODUCTION ? 10 : 200, windowMs: 60 * 60_000, key: clientIp }),
    route(async (req, res) => {
      res.status(201).json(await registration.register({
        ...(req.body ?? {}), ip: clientIp(req), userAgent: req.headers['user-agent'],
      }))
    }))

  app.post('/api/auth/verify-otp', public_,
    rateLimit({ name: 'verify-otp', limit: PRODUCTION ? 30 : 500, windowMs: 15 * 60_000, key: clientIp }),
    route(async (req, res) => {
      res.json(await registration.verifyRegistration({
        email: req.body?.email, code: req.body?.code, ip: clientIp(req), userAgent: req.headers['user-agent'],
      }))
    }))

  app.post('/api/auth/resend-otp', public_,
    rateLimit({ name: 'resend-otp', limit: PRODUCTION ? 10 : 200, windowMs: 60 * 60_000, key: clientIp }),
    route(async (req, res) => {
      res.json(await registration.resendRegistrationCode({ email: req.body?.email, ip: clientIp(req) }))
    }))

  app.post('/api/auth/forgot', public_,
    rateLimit({ name: 'forgot', limit: PRODUCTION ? 5 : 200, windowMs: 60 * 60_000, key: clientIp }),
    route(async (req, res) => {
      res.json(await registration.forgotPassword({ identifier: req.body?.identifier ?? req.body?.email, ip: clientIp(req) }))
    }))

  app.post('/api/auth/recover', public_,
    rateLimit({ name: 'recover', limit: PRODUCTION ? 10 : 200, windowMs: 15 * 60_000, key: clientIp }),
    route(async (req, res) => {
      res.json(await registration.recoverPassword({
        identifier: req.body?.identifier ?? req.body?.email, code: req.body?.code, newPassword: req.body?.newPassword,
      }))
    }))

  app.delete('/api/auth/sessions/:id', requireAuth, route(async (req, res) => {
    res.json(await auth.revokeSession({ auth: req.auth, sessionId: req.params.id }))
  }))

  app.post('/api/auth/password', requireAuth, refuseWhenImpersonated,
    rateLimit({ name: 'password', limit: 5, windowMs: 60 * 60_000, key: byUserOrIp }),
    route(async (req, res) => {
      res.json(await auth.changePassword({
        auth: req.auth,
        currentPassword: req.body?.currentPassword,
        newPassword: req.body?.newPassword,
        keepOtherSessions: req.body?.keepOtherSessions === true,
      }))
    }))

  app.post('/api/auth/reset', requireRole(ADMIN_ROLES), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await auth.issueTemporaryPassword({
      auth: req.auth, userId: req.body?.userId, password: req.body?.password ?? null,
    }))
  }))

  app.post('/api/auth/impersonate', requireRole(ADMIN_ROLES), route(async (req, res) => {
    res.json(await auth.impersonate({
      auth: req.auth, userId: req.body?.userId, reason: req.body?.reason,
      ip: clientIp(req), userAgent: req.headers['user-agent'],
    }))
  }))
}
