# 02 — Application Inventory

Audit date 2026-12-06. Sources: source code in `S:\FamySys\MetalBid`, live probes of https://ferrobid.famysys.com.

## 1. Architecture

| Layer | Detail |
|---|---|
| Frontend | `prototype_v2/ferrobid` — React 19, TypeScript, Vite 8, Zustand 5, react-router 7 using a hash router (`/#/…`), Tailwind 4, recharts, framer-motion. 299 source files. Built with `base: './'`. |
| Two front-end worlds | (a) typed app (`src/App.tsx`) for signed-in roles and some public pages; (b) untyped `src/guest1/` for the public site under `#/home/*`, with its own auth page. |
| State model | The Zustand store holds the business logic (127 mutating actions). `src/api/persist.ts` diffs the store and posts changed rows to `POST /api/mutate`. Only bids and EMD funding are server-computed. |
| Backend | `server/` — Node, Express 5, mysql2. Files: `server.mjs`, `api/*` (admin, auction, auth, bidding, buyer, cms, dto, entities, exec, field, finance, home, mutate, platform, policy, seller, uploads, validate), `auth/*`, `cms/*`, `jobs/scheduler.mjs`, `realtime/bus.mjs` (SSE), `security/*`. |
| Database | MySQL 8, 12 migrations (`001_utf8mb4` … `012_impersonation`). |
| Scheduler | `jobs/scheduler.mjs`: opens due catalogues, closes due lots, closes catalogues, flags overdue payments, prunes, reads finance config. Observed running on the live host (a test lot closed automatically). |
| Realtime | `GET /api/stream` (SSE), public subscribe, events filtered per subscriber. |
| Tests present | `server/tests/integration` (bidding and CMS characterization), `prototype_v2/ferrobid/tests`. Not run in this audit. |
| Deployment | nginx in front of Node; static SPA at `/`, API at `/api/*`; HTTPS; rate limit header `600/min`. |

## 2. Roles

| Role key | Purpose | Home route | Demo login |
|---|---|---|---|
| guest / guest1 / guest_buyer | Anonymous visitors (shells, not accounts) | `#/home` | none |
| buyer | Bids, funds EMD, pays | `#/buyer` | `buy@gmail.com` |
| seller | Declares lots, monitors, agrees price, pays commission | `#/seller` | `sell@gmail.com` |
| field_exec | Inspects lots, uploads reports | `#/field` | `field@gmail.com` |
| exec_manager (Operation Manager) | Lot pipeline, catalogue builder, settlement, logistics, handover | `#/exec` | `executive@gmail.com` |
| auction_manager | Schedule, EMD eligibility, live rooms, bid monitor, results | `#/auction` | `auction@gmail.com` |
| finance_admin | Deposits, payments, commission, EMD ledger, bank accounts, withdrawals, refunds, invoices, reconciliation | `#/finance` | `finance@gmail.com` |
| sub_admin | Company's highest role: ops console, approvals, users, master data, CMS, disputes, field executives | `#/sub` | `sub@gmail.com` |
| ceo | P&L, growth, risk, approvals, delegation | `#/ceo` | `ceo@gmail.com` |
| super_admin | Vendor break-glass superset of sub_admin; roles, sub-admins, emergency override, audit, control tower | `#/admin` | none working (see FB-006) |

All demo logins use the shared password in `src/store/constants.ts`. The accounts present in the seed (`server/seed-data/clean-dump.json`): buyers `u-buyer-9`, `u-buyer-10`; sellers `u-seller-8`, `u-seller-9`; plus one of each staff role. `buyer2@ferrobid.in` and `seller2@ferrobid.in` have no quick-login button.

User statuses (from code): `status` (active …), `standing` (good / defaulting), `kycStatus` (none, submitted, …), `sellerVerified` boolean. Lot statuses seen: `pending_inspection`, `approved`, `live`, `sold`, `unsold`, `sta`. Catalogue statuses: `upcoming`, `live`, `closed`. Delivery order stage seen: `payment_pending`.

Auction types: `forward` (all 12 live catalogues) and `tender` (sealed, one offer per buyer per lot, no revision, no anti-snipe). Reverse auctions / RFQs: not implemented (see doc 05).

## 3. API inventory (from `server/src/server.mjs`)

Public: `GET /api/health`, `GET /api/home`, `GET /api/stream`, `GET /api/cms/page`, `GET /api/cms/sections`, `GET /api/uploads/:id` (public files), `GET /api/uploads?entityType&entityId`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`.
Authenticated: `GET /api/auth/me`, `POST /api/auth/password`, `POST /api/bids`, `POST /api/emd/fund`, `POST /api/mutate`, `POST /api/selections`, `POST /api/uploads`, `DELETE /api/uploads/:id`.
Role-scoped reads: `/api/buyer/:id`, `/api/seller/:id`, `/api/field/:id`, `/api/exec`, `/api/auction`, `/api/finance`, `/api/sub`, `/api/admin`, `/api/ceo`.
Staff writes: `POST /api/wallet/credit`, `POST /api/wallets`, `POST /api/settings/:key`, `POST /api/jobs/tick`, `POST /api/auth/reset`, `POST /api/auth/impersonate`, CMS block/section endpoints.
Not present: registration, OTP verification, forgot-password request, payment-gateway webhooks, invoice PDF generation, e-way bill, email/SMS sending.

`/api/mutate` entities (writable by role, enforced in `policy.mjs`): lots, catalogues, bids, users, deliveryOrders, inspectionReports, notifications, disputes, testimonials, bankAccounts, companyBankAccounts, depositClaims, withdrawalRequests, refundRequests, emdForfeitures, invoices, bankStatementLines, commissionSettlements, ceoApprovals, cancellationRequests, bidVoidRequests, resultConfirmations, staReferrals, emdExemptionRequests, announcements, auditEvents, inspectionSlots, demandDrafts, termsSets, autoBids, watchlist, actionReviews, handoverNotes, contentDrafts, passwordResets, roleRegistry, pageRegistry, structuralChanges, masterCategories, masterUoms, masterYards.

## 4. Approval processes found in code

Seller KYC (Sub-Admin approves) · lot inspection and approval (Exec) · catalogue publication (Auction/Exec) · EMD eligibility and exemption (Auction) · deposit verification (Finance) · withdrawals and refunds (Finance, CEO approvals for larger amounts) · bid void and catalogue cancellation requests (Auction) · STA (subject-to-approval) referral when H1 is below reserve (Auction/Exec) · result confirmation · commission settlement (seller confirms, Finance) · CEO delegation · CMS block publish/sign.

## 5. Payment and transaction model

Wallet per buyer with ledger; deposits are manual: buyer files a UTR claim, Finance matches against the bank statement (no gateway). EMD is locked from the wallet per lot. On sale a delivery order is created with `materialValue`, flat GST and TCS, payment window, lifting deadline, weighment and handover checklists. Commission settlement for sellers. Buyers pay sellers directly per project notes; the platform collects commission. No integrations with payment gateways, SMS, email, GST portal or e-way bill were found in the code.

## 6. Placeholder, mocked or hardcoded items found

- Quick demo login panel and shared password (FB-006).
- Client-only registration and OTP (FB-007).
- KYC document attach simulated (FB-009).
- Marketing numbers on the sign-in page (10,000+ users, ₹500 Cr, 25+ states) (FB-010).
- Footer: "Prototype — all data is simulated", CIN/GSTIN of a Maharashtra entity.
- Guest catalogue `documents` (FB-008).
- Social login buttons (Google, Facebook) on sign-in: no backend route exists; not clicked.
- Mobile app download badges in footer: not verified.

## 7. Route inventory and role access (121 routes × 9 personas)

Each cell is the result of loading `https://ferrobid.famysys.com/#<route>` after quick-login as that persona: `OK` = page rendered at that route, `R>x` = redirected to `x`, `BLANK` = empty page. All `BLANK` results are on `/home/*` and are a cascade from the white-screen crash on the public catalogue page (FB-008); they are not independent findings. Dynamic ids used: `cat-5`, `lot-061`, `home`, `x`.

Summary per persona (rendered / redirected / blank): guest 11/91/19, buyer 24/78/19, seller 21/81/19, field_exec 18/84/19, exec_manager 35/67/19, auction_manager 25/77/19, finance_admin 27/75/19, ceo 36/66/19, sub_admin 67/35/19. No customer or guest persona rendered any staff route. "Rendered" does not mean the page is functionally correct; only 4 flows were exercised functionally (see doc 06). Per-page functional status for the remaining routes is "inspected for access only / not functionally tested".

Super Admin was not probed (no working credential), so `/admin/roles`, `/admin/sub-admins`, `/admin/content`, `/admin/control-tower`, `/admin/audit` are "not tested".

### Route × persona matrix

| route | guest | field_exec | finance_admin | buyer | seller | ceo | auction_manager | sub_admin | exec_manager |
|---|---|---|---|---|---|---|---|---|---|
| /login | R>/home/auth | R>/home/auth | R>/home/auth | R>/home/auth | R>/home/auth | R>/home/auth | R>/home/auth | R>/home/auth | R>/home/auth |
| /bidding/cat-5 | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /help | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /legal | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /legal/privacy | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /legal/terms | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /help/faqs | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /disputes | R>/home/auth | OK | OK | OK | OK | OK | OK | OK | OK |
| /settings/notifications | R>/home/auth | OK | OK | OK | OK | OK | OK | OK | OK |
| /profile | R>/home/auth | OK | OK | OK | OK | OK | OK | OK | OK |
| /browse | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /noticeboard | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /catalogue/cat-5 | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /buyer | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyermarketplace | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/shortlist | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/emd-shortlisted-catalogue | R>/home/auth | R>/field | R>/finance | R>/buyer/shortlist | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/shortlist/cat-5 | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/bid-now | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/bid-now/cat-5 | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/bids | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/auction-status | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/wallet | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /buyer/kyc | R>/home/auth | R>/field | R>/finance | OK | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /seller | R>/home/auth | R>/field | R>/finance | R>/buyer | OK | R>/ceo | R>/auction | R>/sub | R>/exec |
| /seller/verification | R>/home/auth | R>/field | R>/finance | R>/buyer | OK | R>/ceo | R>/auction | R>/sub | R>/exec |
| /seller/create-lot | R>/home/auth | R>/field | R>/finance | R>/buyer | OK | R>/ceo | R>/auction | R>/sub | R>/exec |
| /seller/lots | R>/home/auth | R>/field | R>/finance | R>/buyer | OK | R>/ceo | R>/auction | R>/sub | R>/exec |
| /seller/monitor | R>/home/auth | R>/field | R>/finance | R>/buyer | OK | R>/ceo | R>/auction | R>/sub | R>/exec |
| /seller/reports | R>/home/auth | R>/field | R>/finance | R>/buyer | OK | R>/ceo | R>/auction | R>/sub | R>/exec |
| /seller/settlement | R>/home/auth | R>/field | R>/finance | R>/buyer | OK | R>/ceo | R>/auction | R>/sub | R>/exec |
| /field | R>/home/auth | OK | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /field/catalogue/cat-5 | R>/home/auth | OK | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /field/lot/lot-061 | R>/home/auth | OK | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /field/inspect/lot-061 | R>/home/auth | OK | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /exec | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /exec/approvals | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /exec/catalogue-builder | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /exec/settlement | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /exec/logistics | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /exec/handover | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | OK |
| /auction | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/schedule | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/emd-eligibility | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/live | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/rooms | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/rooms/cat-5 | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/bid-monitor | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/announcements | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/results | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/history | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /auction/reports | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | OK | OK | OK |
| /finance | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/pnl | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/deposits | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/payments | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/commission | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/emd | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/bank-accounts | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/withdrawals | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/refunds | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/invoices | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/reconciliation | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /finance/reports | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /ceo | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/pnl | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/growth | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/auctions | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/risk | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/issues | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/approvals | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/delegate | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /ceo/reports | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | OK | R>/auction | R>/sub | R>/exec |
| /sub | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/queue | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/approvals | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/bid-monitor | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/payments | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/content | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /cms | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /cms/sections | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /cms/page/home | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/reports | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/activity | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /admin/users | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /admin/master-data | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /admin/pages | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /admin/blacklist | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /admin/change-history | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /admin/finance | R>/home/auth | R>/field | OK | R>/buyer | R>/seller | OK | R>/auction | OK | R>/exec |
| /sub/seller-verification | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/field-executives | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /sub/disputes | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | OK | R>/exec |
| /admin | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /admin/roles | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /admin/sub-admins | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /admin/content | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /admin/control-tower | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /admin/audit | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /admin/team | R>/home/auth | R>/field | R>/finance | R>/buyer | R>/seller | R>/ceo | R>/auction | R>/sub | R>/exec |
| /home | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /home/marketplace | OK | OK | OK | OK | OK | OK | OK | OK | OK |
| /home/catalogue/cat-5 | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/how-it-works | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/about-us | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/privacy | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/terms | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/roles | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/pricing | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/subscribe | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/onboarding | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/calendar | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/auth | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/contact | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/faqs | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/help-center | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/grievance | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/blog | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/blog/x | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/knowledge-center | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
| /home/market-reports | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK | BLANK |
