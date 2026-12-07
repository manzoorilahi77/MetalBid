/* The generic store-diff write path, shortlists and platform settings. */
import { applyMutations, saveSelection } from '../persistence/mutate.mjs'
import { authorizeOps } from '../persistence/policy.mjs'
import { settleForOps } from '../auction/autobid.mjs'
import { saveSettingChecked } from '../services/settings.mjs'
import { requireAuth, refuseWhenImpersonated } from '../auth/middleware.mjs'
import { rateLimit, byUserOrIp } from '../security/ratelimit.mjs'
import { route } from './helpers.mjs'

/** Everything the store persists that is not bidding or money. */
export function registerPersistenceRoutes(app) {
  /* Persistence for everything else — the store's own result, whitelisted by
     entities.mjs for shape and by policy.mjs for permission, applied in one
     transaction. */
  app.post('/api/mutate', requireAuth,
    rateLimit({ name: 'mutate', limit: 240, windowMs: 60_000, key: byUserOrIp }),
    route(async (req, res) => {
      const ops = req.body?.ops
      if (!Array.isArray(ops)) {
        return res.status(400).json({ error: 'invalid_request', message: 'ops must be an array' })
      }
      const { ops: clean, effects } = await authorizeOps(ops, req.auth)
      const result = await applyMutations(clean, effects)
      /* An auto-bid that was just set answers on the server, at once (D5). */
      await settleForOps(clean)
      res.json(result)
    }))

  /* A selection is a buyer's own shortlist, so the buyer on it is the caller. */
  app.post('/api/selections', requireAuth, refuseWhenImpersonated, route(async (req, res) => {
    res.json(await saveSelection({ ...req.body, buyerId: req.auth.userId }))
  }))

  /* Platform settings — rates, windows, delegation. The company's top role holds
     these; see the roles decision in the Content Atlas. */
  app.post('/api/settings/:key', requireAuth, refuseWhenImpersonated, route(async (req, res) => {
    res.json(await saveSettingChecked({ auth: req.auth, key: req.params.key, value: req.body?.value }))
  }))
}
