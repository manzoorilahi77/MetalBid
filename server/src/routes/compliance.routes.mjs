/* Public enquiry and grievance forms, the staff inbox, retention and data requests. */
import * as inbox from '../services/inbox.mjs'
import * as compliance from '../services/compliance.mjs'
import { requireAuth, requireRole, refuseWhenImpersonated } from '../auth/middleware.mjs'
import { ADMIN_ROLES } from '../auth/roles.mjs'
import { rateLimit, clientIp } from '../security/ratelimit.mjs'
import { PRODUCTION, public_, route } from './helpers.mjs'

/** Front doors for the public, the staff inbox and DPDP data-subject requests. */
export function registerComplianceRoutes(app) {
  /* ---- public front doors (D9, D10): enquiries, grievances, contact details ---- */

  const publicForm = (name, limit) => rateLimit({ name, limit: PRODUCTION ? limit : 500, windowMs: 60 * 60_000, key: clientIp })
  app.post('/api/enquiries', public_, publicForm('enquiry', 10), route(async (req, res) => {
    res.status(201).json(await inbox.submitEnquiry({ body: req.body, ip: clientIp(req) }))
  }))
  app.post('/api/grievances', public_, publicForm('grievance', 10), route(async (req, res) => {
    res.status(201).json(await inbox.submitGrievance({ body: req.body, ip: clientIp(req) }))
  }))
  app.get('/api/grievances/track', public_,
    rateLimit({ name: 'grievance-track', limit: PRODUCTION ? 30 : 500, windowMs: 15 * 60_000, key: clientIp }),
    route(async (req, res) => {
      res.json(await inbox.trackGrievance({ ref: req.query.ref, email: req.query.email }))
    }))
  app.get('/api/public/contact', public_, route(async (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60')
    res.json(await compliance.getPublicContact())
  }))

  /* ---- staff inbox ---- */
  const INBOX = requireRole(...inbox.INBOX_ROLES)
  app.get('/api/inbox', INBOX, route(async (req, res) => { res.json(await inbox.listInbox({ auth: req.auth })) }))
  app.post('/api/inbox/enquiries/:id', INBOX, route(async (req, res) => {
    res.json(await inbox.updateEnquiry({ auth: req.auth, id: req.params.id, status: req.body?.status, note: req.body?.note }))
  }))
  app.post('/api/inbox/grievances/:id', INBOX, route(async (req, res) => {
    res.json(await inbox.updateGrievance({ auth: req.auth, id: req.params.id, status: req.body?.status, reply: req.body?.reply, isPublic: req.body?.public }))
  }))

  /* ---- retention policy and data requests (D10) ---- */
  app.get('/api/retention', requireRole(ADMIN_ROLES), route(async (_req, res) => { res.json(await compliance.listRetention()) }))
  app.post('/api/retention', requireRole(ADMIN_ROLES), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await compliance.saveRetention({ auth: req.auth, ...(req.body ?? {}) }))
  }))
  app.get('/api/retention/report', requireRole(ADMIN_ROLES), route(async (req, res) => { res.json(await compliance.retentionReport({ auth: req.auth })) }))
  app.post('/api/retention/run', requireRole(ADMIN_ROLES), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await compliance.runRetention({ auth: req.auth, dryRun: req.body?.dryRun !== false }))
  }))
  app.get('/api/data-requests', requireAuth, route(async (req, res) => { res.json(await compliance.listDataRequests({ auth: req.auth })) }))
  app.post('/api/data-requests', requireAuth, refuseWhenImpersonated, route(async (req, res) => {
    res.status(201).json(await compliance.fileDataRequest({ auth: req.auth, kind: req.body?.kind, reason: req.body?.reason }))
  }))
  app.get('/api/data-requests/export', requireAuth, route(async (req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="my-ferrobid-data.json"')
    res.json(await compliance.exportMyData({ auth: req.auth }))
  }))
  app.post('/api/data-requests/:id', requireRole(ADMIN_ROLES), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await compliance.decideDataRequest({ auth: req.auth, id: req.params.id, decision: req.body?.decision, note: req.body?.note }))
  }))
}
