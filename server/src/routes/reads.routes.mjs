/* Read models: the public marketplace and each role's hydration payload. */
import { getHomeData } from '../readmodels/home.mjs'
import { getBuyerData } from '../readmodels/buyer.mjs'
import { loadMyNotifications, loadOwnMoneyAndSupport } from '../readmodels/platform.mjs'
import { getSellerData } from '../readmodels/seller.mjs'
import { getFieldData } from '../readmodels/field.mjs'
import { getExecData } from '../readmodels/exec.mjs'
import { getAuctionData } from '../readmodels/auction.mjs'
import { getFinanceData } from '../readmodels/finance.mjs'
import { getSubAdminData, getSuperAdminData, getCeoData } from '../readmodels/admin.mjs'
import { requireRole, requireSelfOrRole } from '../auth/middleware.mjs'
import { BACK_OFFICE_ROLES, ADMIN_ROLES, AUCTION_CONTROL_ROLES, CEO_ROLES } from '../auth/roles.mjs'
import { public_, route } from './helpers.mjs'

/** Every read is either public, the caller's own record, or a named role. */
export function registerReadRoutes(app) {
  /* ================================ reads =================================== */

  /* The public marketplace. No account needed — that is the product. */
  app.get('/api/home', public_, route(async (_req, res) => {
    res.json(await getHomeData())
  }))

  /* These were the hole: `/api/buyer/:buyerId` took any id from anyone. Now the
     caller is either that user or somebody whose job includes their record. */
  app.get('/api/buyer/:buyerId',
    requireSelfOrRole('buyerId', BACK_OFFICE_ROLES),
    route(async (req, res) => {
      const data = await getBuyerData(req.params.buyerId)
      if (!data) return res.status(404).json({ error: 'not_found', message: 'No such user' })
      res.json({ ...data, refundRequests: (await loadOwnMoneyAndSupport(req.params.buyerId)).refundRequests })
    }))

  app.get('/api/seller/:sellerId',
    requireSelfOrRole('sellerId', BACK_OFFICE_ROLES),
    route(async (req, res) => {
      const data = await getSellerData(req.params.sellerId)
      if (!data) return res.status(404).json({ error: 'not_found', message: 'No such user' })
      res.json({
        ...data,
        notifications: await loadMyNotifications(req.params.sellerId),
        ...(await loadOwnMoneyAndSupport(req.params.sellerId)),
      })
    }))

  app.get('/api/field/:userId',
    requireSelfOrRole('userId', ['exec_manager', 'sub_admin', 'super_admin']),
    route(async (req, res) => {
      const data = await getFieldData(req.params.userId)
      if (!data) return res.status(404).json({ error: 'not_found', message: 'No such user' })
      res.json({ ...data, notifications: await loadMyNotifications(req.params.userId) })
    }))

  /* No :userId — the Operation Manager's scope is the whole pipeline, not a
     subset keyed on who is asking. Which is exactly why the role check matters:
     there is no ownership to fall back on. */
  /* Every desk also receives the signed-in user's own notifications (FB-045). */
  const withMine = async (req, data) => ({ ...data, notifications: await loadMyNotifications(req.auth.userId) })

  app.get('/api/exec', requireRole('exec_manager', ADMIN_ROLES), route(async (req, res) => {
    res.json(await withMine(req, await getExecData()))
  }))

  app.get('/api/auction', requireRole(AUCTION_CONTROL_ROLES), route(async (req, res) => {
    res.json(await withMine(req, await getAuctionData()))
  }))

  app.get('/api/finance', requireRole('finance_admin', 'ceo', ADMIN_ROLES), route(async (req, res) => {
    res.json(await withMine(req, await getFinanceData()))
  }))

  app.get('/api/sub', requireRole(ADMIN_ROLES), route(async (req, res) => {
    res.json(await withMine(req, await getSubAdminData()))
  }))

  app.get('/api/admin', requireRole('super_admin'), route(async (req, res) => {
    res.json(await withMine(req, await getSuperAdminData()))
  }))

  app.get('/api/ceo', requireRole(CEO_ROLES), route(async (req, res) => {
    res.json(await withMine(req, await getCeoData()))
  }))
}
