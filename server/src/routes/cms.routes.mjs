/* Public site content and its editing workflow. */
import * as cms from '../cms/handlers.mjs'
import { requireRole } from '../auth/middleware.mjs'
import { ADMIN_ROLES, CEO_ROLES, hasRole } from '../auth/roles.mjs'
import { public_, route } from './helpers.mjs'

/** Reading published content is public; everything else is an editor. */
export function registerCmsRoutes(app) {
  /* Reading published content is public — it is the public site. */
  app.get('/api/cms/page', public_, route(async (req, res) => {
    res.json(await cms.getPageContent({
      route: req.query.route,
      role: req.auth?.role ?? null,
    }))
  }))

  /**
   * The section list.
   *
   * Two audiences, two answers, and conflating them was a bug worth naming: a
   * page RENDERING itself wants only the sections its own role can see, but an
   * editor ADMINISTERING them has to see all of them — otherwise a Sub Admin
   * cannot switch off a section that only appears in the buyer's portal, which is
   * most of them.
   *
   * So an editor gets everything unless they ask for a role; everybody else is
   * scoped to their own.
   */
  app.get('/api/cms/sections', public_, route(async (req, res) => {
    const editing = hasRole(req.auth?.role, [...ADMIN_ROLES, ...CEO_ROLES])
    res.json(await cms.listSections({
      route: req.query.route ?? null,
      role: typeof req.query.role === 'string' ? req.query.role
        : editing ? null
        : (req.auth?.role ?? null),
    }))
  }))

  /* Everything below edits the site. */
  const editor = requireRole(ADMIN_ROLES, CEO_ROLES)

  app.get('/api/cms/blocks', editor, route(async (req, res) => {
    res.json(await cms.listBlocks({ pageKey: req.query.pageKey ?? null, status: req.query.status ?? null }))
  }))

  app.post('/api/cms/blocks', editor, route(async (req, res) => {
    res.json(await cms.saveBlock({ auth: req.auth, block: req.body }))
  }))

  app.post('/api/cms/blocks/:id/publish', editor, route(async (req, res) => {
    res.json(await cms.publishBlock({ auth: req.auth, blockId: req.params.id, note: req.body?.note }))
  }))

  app.post('/api/cms/blocks/:id/unpublish', editor, route(async (req, res) => {
    res.json(await cms.unpublishBlock({ auth: req.auth, blockId: req.params.id, reason: req.body?.reason }))
  }))

  app.post('/api/cms/blocks/:id/rollback', editor, route(async (req, res) => {
    res.json(await cms.rollbackBlock({ auth: req.auth, blockId: req.params.id, version: req.body?.version }))
  }))

  app.post('/api/cms/blocks/:id/sign', requireRole(CEO_ROLES), route(async (req, res) => {
    res.json(await cms.signBlock({
      auth: req.auth, blockId: req.params.id,
      approve: req.body?.approve, note: req.body?.note,
    }))
  }))

  app.post('/api/cms/sections', editor, route(async (req, res) => {
    res.json(await cms.upsertSection({ auth: req.auth, section: req.body }))
  }))

  /* The enable/disable switch — every page of every portal, not just Home. */
  app.patch('/api/cms/sections/enabled', editor, route(async (req, res) => {
    res.json(await cms.setSectionEnabled({
      auth: req.auth,
      route: req.body?.route, sectionKey: req.body?.sectionKey, role: req.body?.role ?? null,
      enabled: req.body?.enabled, reason: req.body?.reason,
    }))
  }))

  app.post('/api/cms/sections/reorder', editor, route(async (req, res) => {
    res.json(await cms.reorderSections({ auth: req.auth, route: req.body?.route, order: req.body?.order }))
  }))

  app.get('/api/cms/changes', editor, route(async (req, res) => {
    res.json(await cms.listChanges({
      target: req.query.target ?? null, targetId: req.query.targetId ?? null, limit: req.query.limit,
    }))
  }))
}
