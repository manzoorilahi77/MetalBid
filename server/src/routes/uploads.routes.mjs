/* File uploads: inspection photos, KYC documents, CMS media. */
import * as uploads from '../services/uploads.mjs'
import { requireAuth } from '../auth/middleware.mjs'
import { rateLimit, byUserOrIp } from '../security/ratelimit.mjs'
import { public_, route } from './helpers.mjs'

/** Raw-body uploads (parsed before the JSON middleware) and their downloads. */
export function registerUploadRoutes(app) {
  app.post('/api/uploads', requireAuth,
    rateLimit({ name: 'upload', limit: 60, windowMs: 60_000, key: byUserOrIp }),
    route(async (req, res) => {
      /* express.raw() already buffered the body under the same cap. */
      res.json(await uploads.storeUpload({
        auth: req.auth,
        kind: req.query.kind,
        buffer: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
        filename: req.headers['x-filename'],
        entityType: req.query.entityType ?? null,
        entityId: req.query.entityId ?? null,
        altText: req.query.altText ?? null,
      }))
    }))

  app.get('/api/uploads/:id', public_, route(async (req, res) => {
    const file = await uploads.readUpload({ auth: req.auth ?? null, uploadId: req.params.id })
    res.setHeader('Content-Type', file.mime)
    res.setHeader('Cache-Control', file.cacheControl)
    /* attachment, always: a PDF or an image is never rendered inline from this
       origin, so a crafted file cannot execute in our security context. */
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename.replace(/"/g, '')}"`)
    res.send(file.buffer)
  }))

  app.delete('/api/uploads/:id', requireAuth, route(async (req, res) => {
    res.json(await uploads.deleteUpload({ auth: req.auth, uploadId: req.params.id }))
  }))

  app.get('/api/uploads', public_, route(async (req, res) => {
    res.json(await uploads.listUploads({
      auth: req.auth ?? null, entityType: req.query.entityType, entityId: req.query.entityId,
    }))
  }))
}
