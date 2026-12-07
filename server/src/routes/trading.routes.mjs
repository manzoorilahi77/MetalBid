/* Catalogue terms acceptance and buyer requirements (RFQ). */
import { acceptCatalogueTerms } from '../auction/terms.mjs'
import * as rfq from '../services/rfq.mjs'
import { requireRole, refuseWhenImpersonated } from '../auth/middleware.mjs'
import { clientIp } from '../security/ratelimit.mjs'
import { route } from './helpers.mjs'

/** Terms acceptance and the RFQ workflow. */
export function registerTradingRoutes(app) {
  app.post('/api/terms/accept', requireRole('buyer'), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await acceptCatalogueTerms({ auth: req.auth, catalogueId: req.body?.catalogueId, ip: clientIp(req), userAgent: req.headers['user-agent'] }))
  }))

  /* ---- buyer requirements (RFQ) ---- */
  const RFQ_ANY = requireRole('buyer', 'seller', ...rfq.RFQ_STAFF)
  app.get('/api/rfqs', RFQ_ANY, route(async (req, res) => { res.json(await rfq.listRfqs({ auth: req.auth })) }))
  app.post('/api/rfqs', requireRole('buyer'), refuseWhenImpersonated, route(async (req, res) => {
    res.status(201).json(await rfq.createRfq({ auth: req.auth, body: req.body }))
  }))
  app.post('/api/rfqs/:id/quotes', requireRole('seller'), refuseWhenImpersonated, route(async (req, res) => {
    res.status(201).json(await rfq.submitQuote({ auth: req.auth, rfqId: req.params.id, body: req.body }))
  }))
  app.delete('/api/rfqs/:id/quotes', requireRole('seller'), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await rfq.withdrawQuote({ auth: req.auth, rfqId: req.params.id }))
  }))
  app.post('/api/rfqs/:id/accept', requireRole('buyer'), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await rfq.acceptQuote({ auth: req.auth, rfqId: req.params.id, quoteId: req.body?.quoteId }))
  }))
  app.post('/api/rfqs/:id/close', RFQ_ANY, refuseWhenImpersonated, route(async (req, res) => {
    res.json(await rfq.closeRfq({ auth: req.auth, rfqId: req.params.id, reason: req.body?.reason }))
  }))
}
