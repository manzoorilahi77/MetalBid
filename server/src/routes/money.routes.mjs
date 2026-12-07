/* Server-authoritative money and bidding writes, invoices and tax rules. */
import { creditWallet, fundEmd, placeBid } from '../auction/bidding.mjs'
import { saveWallet } from '../persistence/mutate.mjs'
import * as invoices from '../finance/invoices.mjs'
import * as taxRules from '../finance/taxRules.mjs'
import { simulateTopUp, demoMoneyEnabled } from '../finance/demoMoney.mjs'
import {
  requireAuth, requireRole, refuseWhenImpersonated, requireGoodStanding,
} from '../auth/middleware.mjs'
import { ADMIN_ROLES } from '../auth/roles.mjs'
import { rateLimit, byUserOrIp } from '../security/ratelimit.mjs'
import { route } from './helpers.mjs'

/** Bids, EMD, wallet credit, invoices, tax rules and the demonstration top-up. */
export function registerMoneyRoutes(app) {
  /* Server-authoritative. These recompute from locked rows; the client applies
     whatever comes back. See bidding.mjs.

     `requireGoodStanding` is the addition: a defaulting account may read its
     history but may not bid or move money. And `bidderId` now comes from the
     token, never from the body — otherwise anybody could bid as anybody. */
  app.post('/api/bids', requireAuth, refuseWhenImpersonated, requireGoodStanding,
    rateLimit({ name: 'bid', limit: 120, windowMs: 60_000, key: byUserOrIp }),
    route(async (req, res) => {
      /* The bid type is the server's to record: only the auto-bidder places 'auto' or 'proxy'
       bids, and a hand-placed bid must not claim to be one (it would skip the
       leader-cannot-outbid-themselves rule). */
      res.json(await placeBid({ ...req.body, type: 'manual', bidderId: req.auth.userId }))
    }))

  app.post('/api/emd/fund', requireAuth, refuseWhenImpersonated, requireGoodStanding, route(async (req, res) => {
    res.json(await fundEmd({
      ...req.body, buyerId: req.auth.userId,
      idempotencyKey: req.get('idempotency-key') ?? req.body?.idempotencyKey ?? null,
    }))
  }))

  /* Crediting a wallet is Finance's act, not the account holder's: a buyer who
     could call this could type themselves a balance. A deposit CLAIM is what a
     buyer files, and it goes through /api/mutate for Finance to verify. */
  app.post('/api/wallet/credit', requireRole('finance_admin', ADMIN_ROLES), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await creditWallet({
      ...(req.body ?? {}), actorId: req.auth.userId,
      idempotencyKey: req.get('idempotency-key') ?? req.body?.idempotencyKey ?? null,
    }))
  }))

  /* Invoices are issued by the server only: number, tax and totals are never taken
     from the request (FB-053). */
  const FINANCE_DESK = ['finance_admin', ADMIN_ROLES]
  app.post('/api/invoices', requireRole(...FINANCE_DESK), refuseWhenImpersonated, route(async (req, res) => {
    res.status(201).json(await invoices.issueInvoice({
      auth: req.auth, clientId: req.body?.id, kind: req.body?.kind, doId: req.body?.doId,
      catalogueId: req.body?.catalogueId, partyId: req.body?.partyId, note: req.body?.note,
    }))
  }))
  app.post('/api/invoices/:id/cancel', requireRole(...FINANCE_DESK), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await invoices.cancelInvoice({ auth: req.auth, id: req.params.id, note: req.body?.note }))
  }))
  app.post('/api/invoices/:id/reissue', requireRole(...FINANCE_DESK), refuseWhenImpersonated, route(async (req, res) => {
    res.status(201).json(await invoices.reissueInvoice({
      auth: req.auth, id: req.params.id, clientId: req.body?.id, note: req.body?.note,
    }))
  }))

  /* Tax rules: the CA's rates, as data (decision D3). Finance and admins read them;
     only administrators change them. */
  app.get('/api/tax-rules', requireRole('finance_admin', 'ceo', ADMIN_ROLES), route(async (_req, res) => {
    res.json(await taxRules.listTaxRules())
  }))
  app.post('/api/tax-rules', requireRole(ADMIN_ROLES), refuseWhenImpersonated, route(async (req, res) => {
    res.status(201).json(await taxRules.saveTaxRule({ auth: req.auth, rule: req.body }))
  }))

  /* Demo money: only when the server is started for a demonstration (DEMO_MONEY=1). */
  app.get('/api/wallet/demo-money', requireAuth, route(async (_req, res) => { res.json({ enabled: demoMoneyEnabled() }) }))
  app.post('/api/wallet/simulated-topup', requireAuth, refuseWhenImpersonated, route(async (req, res) => {
    res.json(await simulateTopUp({
      auth: req.auth, amount: req.body?.amount, idempotencyKey: req.get('idempotency-key') ?? req.body?.idempotencyKey,
    }))
  }))

  app.post('/api/wallets', requireRole('finance_admin', ADMIN_ROLES), refuseWhenImpersonated, route(async (req, res) => {
    res.json(await saveWallet(req.body ?? {}))
  }))
}
