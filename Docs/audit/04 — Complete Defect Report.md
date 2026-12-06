# 04 — Complete Defect Report

Environment: https://ferrobid.famysys.com (demo environment, authorized for testing). Audit date: 2026-12-06.
Source: `S:\FamySys\MetalBid` (branch `shafwan_prototype6` (created from the prototype5 state of main)). No source code was modified.
Evidence scripts are in the audit session scratchpad (`rbac.mjs`, `t1`–`t10.mjs`, `p*.mjs`, `crawl.mjs`); key outputs are quoted inline.

Priority scale: P0 = security / financial integrity / auction correctness / application failure. P1 = major workflow failure or client demo blocker. P2 = important before production. P3 = optional.

Every finding below was reproduced against the deployed host unless it says "source-verified only".

Index

| ID | Title | Priority | Classification |
|---|---|---|---|
| FB-001 | Any signed-in account can bid on any lot (no eligibility, EMD or conflict check) | P0 | Business logic defect |
| FB-002 | Seller can rewrite reserve, increment, start rate and end time of a live lot | P0 | Business logic defect / Security vulnerability |
| FB-003 | Buyer can mark EMD as funded for free through `/api/selections` | P0 | Security vulnerability |
| FB-004 | Customer writes that notify staff are rejected as a whole, but the UI reports success | P0 | Confirmed defect (systemic) |
| FB-005 | Seller lot insert fails with HTTP 500 (`lots.status` has no default) | P1 | Confirmed defect |
| FB-006 | Shared demo password and break-glass credentials ship in the public JS bundle; one-click demo login for all roles | P1 demo / P0 launch | Security vulnerability |
| FB-007 | Registration is client-only; any OTP creates a fake signed-in session | P1 | Confirmed defect |
| FB-008 | Public catalogue detail page crashes the whole app (white screen) | P1 | Confirmed defect |
| FB-009 | Seller KYC form has no GSTIN/PAN validation and "document attach" is simulated | P1 | Incomplete implementation |
| FB-010 | Login/footer make unsubstantiated trust claims and say "Prototype — all data is simulated" | P1 | Client decision required |
| FB-011 | Public `/api/home` returns every user's name, firm and city | P2 | Security vulnerability |
| FB-012 | Upload attach has no ownership check (photo added to another seller's lot) | P2 | Security vulnerability |
| FB-013 | Frontend HTML has no HSTS and no CSP | P2 | Security vulnerability |
| FB-014 | Bid rate validation: 1e15 returns 500, null/empty treated as 0 | P2 | Confirmed defect |
| FB-015 | Bid increment is a minimum step, not a multiple; fractional paise accepted | P2 | Client decision required |
| FB-016 | `auditEvents` writable by every role (forgeable audit trail) | P2 | Unverified (source-verified only) |
| FB-017 | Tax calculation is a single flat GST/TCS percentage with no HSN, no CGST/SGST/IGST | P2 | Compliance requirement (to verify) |
| FB-018 | Access token stays valid after logout until expiry (15 min) | P3 | Security improvement |
| FB-019 | Seed data dated in the future relative to server time | P3 | Data consistency defect |

---

## FB-001 — Any signed-in account can bid on any lot

- Module: Bidding engine (`server/src/api/bidding.mjs`, route `POST /api/bids` in `server/src/server.mjs:277`)
- Roles affected: all (buyer, seller, finance_admin, ceo, field_exec, others)
- Priority: P0. Classification: Business logic defect.
- URL: `POST https://ferrobid.famysys.com/api/bids`
- Preconditions: a live lot (QA lot `lot-QAAUDIT-001` in QA catalogue `cat-QAAUDIT-1`, created by an auction_manager). Demo logins.
- Steps:
  1. Log in as `buy@gmail.com` (buyer `u-buyer-9`, which has funded no EMD on this lot). POST `{"lotId":"lot-QAAUDIT-001","rate":1000}`.
  2. Log in as `sell@gmail.com` (`u-seller-8`, who is the seller named on the lot). POST rate 1100.
  3. Repeat as `finance@gmail.com`, `ceo@gmail.com`, `field@gmail.com`.
- Expected: only an approved buyer with EMD funded against that lot may bid; the lot's own seller, and all staff roles, are refused.
- Actual: all five requests returned HTTP 200 and were recorded as valid bids. The lot ended with `leadingBidderId = u-fin-3`, `bidCount = 9`. A second lot closed `sold` to the buyer who had no EMD, and a delivery order was created for them (`do-uQz8rf4Q_CjFq_Ph`, material ₹50,000, GST ₹9,000, TCS ₹500).
- Root cause (verified in source): `placeBid` checks only lot status, catalogue status, closing time and minimum rate. It never checks the bidder's role, `selection_lots.emd_funded`, KYC, standing beyond the `requireGoodStanding` middleware, or `lot.seller_id !== bidderId`. EMD is enforced only in the client's own copy of the rules.
- Files / endpoints: `server/src/api/bidding.mjs` (`placeBid`), `server/src/server.mjs` (`/api/bids`), `server/src/auth/middleware.mjs`.
- Database impact: invalid rows in `bids`; `lots.current_rate`, `leading_bidder_id`, `bid_count` polluted; scheduler creates `delivery_orders` for an ineligible winner.
- Recommended fix: inside the existing `FOR UPDATE` transaction in `placeBid`, after loading the lot and catalogue, add these checks, each failing with a 403 and a distinct `code`:
  1. `req.auth.role === 'buyer'` (pass role into `placeBid`; do not rely on the route).
  2. `lot.seller_id !== bidderId`.
  3. `SELECT 1 FROM selection_lots WHERE buyer_id=? AND lot_id=? AND emd_funded=1` returns a row, unless the catalogue is flagged EMD-exempt (see `emd_exemption_requests`, status `approved`, for the catalogue).
  4. Buyer is active and KYC-approved (`users.status='active'`, `kyc_status` approved) and not blacklisted.
  Keep the existing tender and anti-snipe logic untouched.
- Dependencies: FB-003 must be fixed first, otherwise check 3 can be satisfied for free.
- Acceptance criteria: each of the five bidders above receives 403 with a specific code; a funded buyer still bids successfully; concurrency test (3 parallel bids) still yields exactly one accept.
- Regression tests: add to `server/tests/integration/bidding.characterization.test.mjs`: seller-self-bid, staff-bid, unfunded-buyer, funded-buyer, exempt-buyer, concurrent bids, anti-snipe, post-close.

## FB-002 — Seller can rewrite terms of a live lot

- Module: `/api/mutate` authorization (`server/src/api/policy.mjs`)
- Roles: seller. Priority P0. Classification: Business logic defect / Security vulnerability.
- Steps: as `sell@gmail.com`, POST `/api/mutate` `{"ops":[{"entity":"lots","op":"upsert","row":{"id":"lot-QAAUDIT-001","reserveRate":1,"increment":1,"startRate":1,"endsAt":"2031-01-01T00:00:00.000Z"}}]}`.
- Expected: seller cannot change commercial terms after the lot is catalogued or live.
- Actual: HTTP 200 `rowsAffected:1`. Public `/api/home` then showed `increment:1, startRate:1, endsAt:2031-01-01`. A seller could lower the reserve after seeing bids, extend a closing time indefinitely, or change quantity.
- Root cause: `STAFF_ONLY_FIELDS.lots` strips `status, current_rate, leading_bidder_id, bid_count, result_h1_rate, inspection_*, waiver fields, catalogue_id, seller_decision` but not `reserve_rate, start_rate, increment, ends_at, indicative_qty, pre_bid_emd, extensions, sale_basis, uom`.
- Fix: in `policy.mjs`, for a non-staff caller updating an existing `lots` row, allow edits only while the row's current `status` is in a pre-catalogue set (`pending_inspection`, `inspected` — confirm names against `lotTransitions.ts`), and strip `reserve_rate, start_rate, increment, ends_at, extensions, pre_bid_emd` once `catalogue_id IS NOT NULL` or `status` is live/approved/closed. `loadExisting` must additionally select `status` and `catalogue_id` for `lots`.
- Acceptance: seller edit of a catalogued lot returns 403; seller edit of a not-yet-catalogued lot succeeds; staff edits unchanged.
- Regression: unit test the policy function with the matrix {seller, staff} × {pending, approved, live, sold}.

## FB-003 — Free EMD through `/api/selections`

- Module: `POST /api/selections` (`server/src/server.mjs:312`, `saveSelection` in `mutate.mjs`).
- Roles: buyer. P0. Security vulnerability.
- Steps: as buyer POST `{"catalogueId":"cat-QAAUDIT-1","lotIds":["lot-QAAUDIT-001"],"emdFundedLotIds":["lot-QAAUDIT-001"]}`.
- Expected: `emd_funded` can only be set by `fundEmd` after debiting the wallet.
- Actual: HTTP 200 `{ok:true,lots:1}`; the row is written with `emd_funded=1`; wallet unchanged (₹16,50,000 / locked ₹0).
- Root cause: `saveSelection` trusts the client's `emdFundedLotIds` and deletes then re-inserts the whole selection.
- Fix: `saveSelection` must (a) ignore `emdFundedLotIds` from the client and (b) when replacing rows, preserve existing `emd_funded=1` for lots that remain, and set 0 for new rows. Only `fundEmd` and the scheduler may set `emd_funded=1`. Also prevent a buyer un-shortlisting a funded lot (that would orphan locked EMD) — return 409.
- Acceptance: posting `emdFundedLotIds` has no effect on `emd_funded`; un-shortlisting a funded lot is refused.
- Note: the scheduler releases `emd_funded` locks at close (`scheduler.mjs` ~L279–298). A forged flag could therefore trigger a refund against a lock that never existed; not exploited in this audit.

## FB-004 — Customer writes that notify staff are rejected, UI still shows success

- Module: client persistence (`src/api/persist.ts`) + `/api/mutate` policy.
- Roles: buyer, seller (every customer action that notifies other users). P0 systemic. Confirmed defect.
- Steps:
  1. Log in as buyer (quick login). Open `#/buyer/wallet`.
  2. Enter amount 100000, UTR `QA-AUDIT-UTR-0001`, today's date, click Submit claim, then Confirm & submit.
- Expected: claim saved; Finance sees it in `#/finance/deposits`.
- Actual: the UI shows the claim as "Under review". The browser sent one batch of 5 ops: `depositClaims`, `auditEvents`, and three `notifications` for `u-fin-1`, `u-fin-2`, `u-fin-3`. The server responded `403 {"error":"forbidden","message":"You can only create records for yourself"}` four or more times (client retries). Nothing was stored; after reload the claim is gone.
- Same root cause reproduced for seller KYC (Seller verification → Submit): UI says "KYC under review", server answered `403 "Your role cannot change users"`, and `/api/auth/me` still shows `kycStatus:"none", sellerVerified:false`.
- Root cause: `policy.mjs` step 3 forces `notifications.user_id` to equal the caller and rejects any other value; the client store's `notify`/`notifyRole` helpers write notifications addressed to staff inside the same atomic batch. One rejected op rolls back the entire batch. `users` is writable only by sub_admin/super_admin, so customer self-service profile/KYC updates are rejected as well. The client keeps its optimistic state.
- Affected flows (inferred from the same code path, to be re-tested after the fix): deposit claims, withdrawal requests, bank accounts, disputes, EMD exemption requests, lot submission, KYC/profile edits, testimonials.
- Database impact: none written (good), but users believe actions succeeded. Money-intake and onboarding flows do not work end to end.
- Recommended fix (pick one and apply consistently):
  - (Preferred) Move notification fan-out to the server: when `authorizeOps` accepts an op on an entity that has a defined notification rule (deposit claim → finance_admin, lot submitted → exec_manager and sub_admin, etc.), the server inserts the notifications itself, and `authorizeOps` silently drops client-sent `notifications` rows whose `userId` is not the caller.
  - Or allow customers to create notifications for staff roles only, restricted to a whitelist of `kind` values and with a rate limit.
  - For `users` self-service: add a self-update path to policy that allows a customer to update only their own row's profile fields (`firm`, `phone`, `city`, `gstin`, KYC submission fields) and sets `kyc_status='submitted'` server-side; keep `role, standing, status, kyc_status approval, seller_verified, bidder_id, password_hash, token_version` admin-only.
  - Client: `persist.ts` must surface a rejected batch (revert the optimistic change or show a blocking error). A 403 must not be retried silently.
- Acceptance: the deposit-claim flow persists and Finance sees the claim; seller KYC submission persists with `kycStatus='submitted'`; a forced 403 produces a visible error and rolls back client state.
- Regression: end-to-end tests per customer action asserting rows in DB and notification rows for staff.

## FB-005 — Seller lot insert returns HTTP 500

- Module: `/api/mutate` + `lots` table. P1. Confirmed defect (blocked in the UI by KYC gating and FB-004, reproduced at API level).
- Steps: as `sell@gmail.com` POST `/api/mutate` upserting a new `lots` row exactly as `planCreateLot` builds it (`status:"pending_inspection"`, `catalogueId:null`).
- Expected: lot created in `pending_inspection`.
- Actual: `500 {"error":"ER_NO_DEFAULT_FOR_FIELD"}`. The same row inserted by an auction_manager (who is not stripped) succeeds.
- Root cause: `policy.mjs` removes `status` and `catalogue_id` from customer writes (`STAFF_ONLY_FIELDS.lots`); `lots.status` is `VARCHAR(24) NOT NULL` with no default (migration `002_home_core.sql`).
- Fix: in `authorizeOps`, for a customer INSERT (no `prior`), force `status='pending_inspection'` and `catalogue_id=NULL` instead of stripping, and force `seller_id` to the caller. Apply the same pattern to every entity where a stripped column is `NOT NULL` without default (check `depositClaims.status`, `withdrawalRequests.status`, `refundRequests.status`, `bankAccounts.status`, `disputes.status`, `emdExemptionRequests.status`, `testimonials.status`, `deliveryOrders.stage`, `commissionSettlements.status`). Return 4xx, not 500, for any remaining constraint error.
- Acceptance: seller can create a lot; the row is `pending_inspection` with `catalogue_id` NULL and the seller as owner; hostile `status` in the payload is ignored.

## FB-006 — Hardcoded credentials and one-click demo login

- Module: frontend bundle and auth page. P1 for the demo, P0 launch blocker. Security vulnerability.
- Evidence: `assets/index-Fk345i6O.js` on the live host contains the strings `<DEMO_PASSWORD>` (twice), `<BREAK_GLASS_PASSWORD>`, `super@gmail.com`. From `src/store/constants.ts:159–179`.
- Actual: `<DEMO_PASSWORD>` logs in all eight demo roles (buyer, seller, field, executive, auction, finance, sub, ceo) on the live API. The break-glass pair `super@gmail.com / <BREAK_GLASS_PASSWORD>` returned `401` on the live API, so it is not valid there, but it is shipped to every visitor. The public sign-in page also has a "Quick demo access" panel that logs in as any role with one click.
- Fix before production: delete `DEMO_LOGINS`, `DEMO_PASSWORD`, `BREAK_GLASS_*` and the quick-login grid from the production build (gate behind `import.meta.env.VITE_DEMO === '1'`); rotate any account whose password equals the dev password; never put an emergency credential in client code (the server already enforces real checks).
- Acceptance: production bundle contains none of the strings above (`grep` in CI); login page has no role buttons; all seed accounts have unique passwords.

## FB-007 — Registration is client-only

- Module: `#/home/auth?tab=register` (guest1 world). P1. Confirmed defect.
- Steps: choose "Buy — get a Bidder ID", fill name, phone `9876543210`, email `qa-audit-buyer@example.com`, firm `QA-AUDIT Traders`, password `QaAudit@2026x`, tick terms, Create Account, then enter any six digits in the OTP boxes and click Verify.
- Expected: server creates a pending user, sends a real OTP, and the user cannot act until approved.
- Actual: no API request is made at any step (network log empty). Any six digits are accepted. The app navigates to `#/buyer` and greets "Namaste QABUDS6" while showing "Server not connected — nothing to show. Sign in to continue". `POST /api/auth/login` with the new credentials returns `401`; no `QA` user exists in `/api/home` users.
- Root cause: there is no registration endpoint (`server/src/server.mjs` exposes only login, refresh, logout, me, password, reset, impersonate). The UI creates a local identity, which contradicts the project rule "never fabricate identity".
- Fix: add `POST /api/auth/register` (rate-limited, validated: email, phone, password policy from `password.mjs`), create `users` row `status='pending'`/`kyc_status='none'`, send OTP through a real provider (email/SMS) with expiry and attempt limit, and only then issue a session. Remove the local fake session.
- Acceptance: registering creates a DB row; wrong OTP is rejected; five wrong attempts lock the OTP; a pending user cannot bid or list.
- Dependencies: choice of email/SMS provider (client decision).

## FB-008 — Public catalogue page crashes the app

- Module: guest site `src/guest1/pages/CatalogueDetail.jsx`. P1 (demo blocker). Confirmed defect.
- URL: `https://ferrobid.famysys.com/#/home/catalogue/cat-5` (also `cat-13`, `cat-14`, `cat-24`, and the QA catalogue).
- Steps: open the URL in a fresh browser, no login.
- Expected: catalogue detail page.
- Actual: white screen. Console: `TypeError: Cannot read properties of undefined (reading 'length')`. The React root is unmounted, so navigating to any other route in the same tab (for example `#/home/marketplace`) stays blank until a full reload. An unknown id (`cat-nope`) renders a not-found page correctly.
- Root cause: lines 147 and 310 use `cat.documents.length` / `cat.documents.map`. The API's catalogue DTO never returns `documents` (not in `server/src/api/dto.mjs`), so it is `undefined`. The signed-in version (`pages/AuctionDetail.tsx:239,450`) already guards with `(cat.documents ?? [])`.
- Fix: use `(cat.documents ?? [])` in `CatalogueDetail.jsx` (both places), and add a route-level error boundary around the guest app so one page error cannot blank the whole app. Decide whether catalogue documents should be a real feature (see doc 05).
- Acceptance: the page renders for every catalogue id; an injected render error shows an error page, not a white screen.

## FB-009 — Seller KYC form is a simulation

- Module: `#/seller/verification` (`BecomeSeller`). P1. Incomplete implementation.
- Actual: GSTIN `123` and PAN `ABC` are accepted by "Continue", and a PAN that does not match the GSTIN is accepted. The three "documents" buttons switch to "attached ✓" on click with no file chooser and no `/api/uploads` call, although the server has a working `kyc` upload kind. Bank account "abc" is rejected (numeric check exists), IFSC `QQQQ0000000` is accepted.
- Fix: validate GSTIN with the 15-character pattern and checksum, and PAN `[A-Z]{5}[0-9]{4}[A-Z]`; require GSTIN characters 3–12 to equal the PAN; GSTIN state code `29` for Karnataka registrations; IFSC pattern `^[A-Z]{4}0[A-Z0-9]{6}$`. Wire the document buttons to `POST /api/uploads?kind=kyc` and store the upload ids on the user. Ideally verify the GSTIN against the GST portal API.
- Acceptance: invalid values block Continue with a field-level message; documents upload and appear to Sub-Admin in `#/sub/seller-verification`.

## FB-010 — Unsubstantiated trust claims

- Module: sign-in page and footer. P1. Client decision required.
- Actual: the sign-in page states "CERT-In Compliant · ISO 27001 Certified", "256-bit SSL", "100% KYC Verified Marketplace", "10,000+ verified users", "₹500 Cr+ total traded", "Escrow-protected payments". The footer says "Prototype — all data is simulated". The wallet page says deposits are verified manually against a bank reference, and project notes say buyers pay sellers directly, so "escrow" is not what the system does.
- Fix: remove or substantiate each claim; remove the "Prototype" footer for the client demo or keep it deliberately.

## FB-011 — Public user directory

- `GET /api/home` (no auth) returns `users[]` with 122 records: id, name, firm, role, city, bidderId. Includes the public Bidder ID next to a real person's name and firm.
- Fix: return only what the public pages need (seller firm name for catalogue pages); drop `bidderId`, personal names of buyers, and staff identities; keep pseudonyms consistent with the buyer feed (`rival-<hash>`).

## FB-012 — Upload attach has no ownership check

- `POST /api/uploads?kind=lot_photo&entityType=lot&entityId=lot-061` as seller `u-seller-8` returned 200, and the public `GET /api/uploads?entityType=lot&entityId=lot-061` listed the file (my upload was then deleted). `lot-061` belongs to `u-seller-5`.
- Fix: in `storeUpload`, when `entityType='lot'`, require `lots.seller_id = auth.userId` (or staff); likewise for other entity types.
- Passed checks: HTML disguised as PNG rejected with 415; filename `../../etc/passwd.pdf` sanitised to `.etcpasswd.pdf`; files are served as attachment with a locked-down CSP.

## FB-013 — Missing HSTS and CSP on the HTML host

- `curl -I https://ferrobid.famysys.com/` returns `server: nginx`, `x-frame-options: SAMEORIGIN`, `x-content-type-options`, `referrer-policy`; no `Strict-Transport-Security`, no `Content-Security-Policy`. The API itself has strong headers. Unknown paths (`/.env`, `/x.js.map`) return `200 text/html` (SPA fallback; no file is leaked) instead of 404.
- Fix: add HSTS (`max-age=31536000; includeSubDomains`), a CSP that allows the self origin, Google Fonts, and the API origin; return 404 for missing `/assets/*`.

## FB-014 — Bid rate validation

- `rate: 1000000000000000` → `500 ER_WARN_DATA_OUT_OF_RANGE`. `rate: null` is coerced to 0 by `Number(null)` and answered with "Minimum next bid is …" instead of a validation error.
- Fix: `placeBid` must validate `rate` is a finite positive number, at most the column limit (`DECIMAL(14,2)` ⇒ < 1e12), with at most 2 decimals; reject `null`/`""`/strings with 400.

## FB-015 — Increment semantics

- With increment 50 and current 1250, bids of 1301 and 1351.555 were accepted. Only `rate >= current + increment` is enforced.
- Decision needed: whether bids must be exact multiples of the increment from the start rate (common in Indian e-auctions) and whether rates are whole rupees. If yes, enforce `(rate - start_rate) % increment == 0` server-side.

## FB-016 — Audit events forgeable (source-verified only)

- `ENTITIES.auditEvents.writableBy = ['*']` and `auditEvents` is not in `OWNERSHIP`, so `authorizeOps` lets any customer insert audit rows with an arbitrary `actorId`, `action` and `detail`. Existing rows cannot be edited (append-only), but new false rows can be added. A forged-row test was not run because the scope of intrusive testing was not confirmed.
- Fix: server must stamp `actor_id = auth.userId` on insert and ignore the client's value; ideally generate audit rows server-side from the accepted ops.

## FB-017 — Tax calculation (compliance; verify)

- `scheduler.mjs:254–260` and `financeConfig`: one `gstPct` (default 18) and one `tcsPct` (default 1) applied to `materialValue` for every lot, rounded to whole rupees. No HSN code, no CGST/SGST vs IGST split, no place of supply, no seller-state/buyer-state logic, no invoice number series, no e-invoice or e-way bill fields. The label reads "TCS u/s 206C(1H)".
- These rules were NOT verified against official sources in this session; see doc 05 for the list to confirm with a GST/tax professional and the CBIC and Income Tax Department portals. Coal, fly ash, chemicals and oils are in the catalogue and may carry different rates than ferrous scrap.

## FB-018 — Token after logout

- After `POST /api/auth/logout`, the refresh token is revoked (401) but the access token still returned 200 on `/api/auth/me` until its 15-minute expiry. Acceptable for many apps; use a per-session check or shorter expiry for finance/admin roles.

## FB-019 — Future-dated seed data

- Wallet ledger entry `led-buyer9-001` is dated `2027-01-12`; `users.joinedAt` for demo users is `2027-01-12`, while server time is `2026-12-06`. Visible in the wallet "Recent activity" ("12 Jan"). Re-date the seed relative to `now()`.

---

## Verified working (do not "fix")

- Concurrent bids serialize under `SELECT … FOR UPDATE`; five identical parallel bids produced one accepted bid; three users bidding the same rate produced one accept.
- Anti-snipe extension works (a bid inside the window moved the close out by the configured minutes).
- Scheduler closes lots (`live` → `sold`), compares H1 to reserve, creates the delivery order, notifies the winner; a bid after close returns 409 "Lot is not live".
- Role endpoints enforce roles at the API (`/api/exec`, `/api/auction`, `/api/finance`, `/api/sub`, `/api/admin`, `/api/ceo`, `/api/cms/*` returned 403/401 correctly for every other role).
- Refresh-token rotation with reuse detection; `alg=none` and tampered-payload JWTs rejected; generic login error; CORS refuses an unknown origin.
- Buyer-facing bid feed pseudonymises other bidders.
- UI: an unverified seller cannot submit the Create lot form (button disabled).

## Not defects (retracted during the audit)

- "Blank page at `/home/auth`": the app uses a hash router (`/#/home/auth`); the path URL is not an app route.

---

## Addendum (second version, 2026-12-06): FB-020 to FB-067

The full entries for these defects, with root cause, files, endpoints, tables, fix, dependencies, acceptance criteria and tests, are in `appendices/E — Defects FB-020 to FB-067.md`. Fix specs with line references are in Appendix A (backend) and Appendix B (frontend).

Corrections made after local re-verification: (a) FB-016 (forged audit events) is now reproduced, not source-only; (b) FB-005 affects six tables, not only `lots`; (c) FB-003 includes the wallet-write path and the missing `emd_funded` ownership; (d) the live server is in production mode (login limiter 429 after 10 failures); (e) FB-005 and FB-004 share a client root cause, the persistence poison pill (FB-036), whose user-visible effect is FB-054.

| ID | Title | Priority |
|---|---|---|
| FB-020 | Public leak of leading-bidder identity and sealed tender prices | P1 |
| FB-021 | Customers can DELETE financial records | P1 |
| FB-022 | Customers can edit financial fields after review | P1 |
| FB-023 | `must_change_password` not enforced | P2 |
| FB-024 | DB error codes leak; constraint errors return 500 | P2 |
| FB-025 | Account status changes may never reach the DB | P1 |
| FB-026 | Paused catalogue does not stop bids | P2 |
| FB-027 | Sub Admin can promote any user to super_admin | P0 |
| FB-028 | Maker-checker is client-only | P1 |
| FB-029 | No server-side auto-bid; no persisted outbid notification | P1 |
| FB-030 | CMS CEO-gate bypass through rollback | P1 |
| FB-031 | Impersonation lacks audit and flag persistence | P1 |
| FB-032 | SSE cannot authenticate; per-IP exhaustion | P1 |
| FB-033 | Lockout allows targeted denial of service | P2 |
| FB-034 | Low-severity backend items | P3 |
| FB-035 | Wallet credit without idempotency or cap | P0 |
| FB-036 | Persistence poison pill and retry storm | P0 |
| FB-037 | Wallet "Add funds" is a fake credit | P0 |
| FB-038 | Forgot and change password are toasts | P1 |
| FB-039 | Fake paid-subscription funnel collecting card data | P1 |
| FB-040 | Seller price decision never persists | P1 |
| FB-041 | Terms acceptance not stored | P2 |
| FB-042 | Client auction simulation runs in production | P1 |
| FB-043 | QA time-travel widget in production header | P2 |
| FB-044 | Seller records not hydrated | P1 |
| FB-045 | Notifications hydrate for buyers only | P1 |
| FB-046 | Dependency vulnerabilities and failing tests | P2 |
| FB-047 | API base silently defaults to localhost | P2 |
| FB-048 | Payments and escrow structure (compliance) | P1 |
| FB-049 | DPDP compliance (compliance) | P2 |
| FB-050 | CEO delegation and report buttons return 403 | P1 |
| FB-051 | CEO signature invisible to the publishing desk | P1 |
| FB-052 | Finance and CEO dashboards show NaN | P1 |
| FB-053 | Invoice numbers client-generated; client-supplied tax | P1 |
| FB-054 | Bid placement triggers rejected writes and API lockout | P0 |
| FB-055 | Settings accept any JSON | P1 |
| FB-056 | Mojibake in the Operations pipeline | P3 |
| FB-057 | Production build fails (`Blocks.tsx:547`) | P1 |
| FB-058 | Home lot card click throws | P1 |
| FB-059 | Finance Audit pack / Export throws | P1 |
| FB-060 | Dead controls and profile editors | P2 |
| FB-061 | Inspection assignment not enforced | P2 |
| FB-062 | Publish "now" leaves no EMD window | P1 (decision) |
| FB-063 | Leader can outbid themselves | P3 |
| FB-064 | Payment confirmed without evidence; zero tax on order | P1 |
| FB-065 | Staff screens do not refresh across roles | P2 |
| FB-066 | 2.2 to 2.4 MB staff payloads; 5.7 MB bundle | P2 |
| FB-067 | Accessibility and responsive gaps | P2 |

FB-017 (tax) is extended: TCS on scrap is 2% from 1 April 2026 (Income-tax Act 2025), GST depends on HSN and category, reverse charge applies to unregistered metal-scrap suppliers; a CA must confirm (Appendix C).

| FB-068 | CEO approvals can be forged by four other roles | P0 |
| FB-069 | Buyer can rewrite financial fields of own delivery order | P1 |
| FB-070 | Staff can forge bids and the leading bidder through mutate | P1 |
| FB-071 | Seller can reassign own lot to another seller | P1 |
| FB-072 | Field Executive lists KYC upload metadata | P3 |
| FB-073 | Login timing enumerates accounts | P3 |

FB-068 to FB-073 come from the independent second pass (Appendix D); details in Appendix E part 4.

Totals: 73 defects. P0: FB-001, 002, 003, 004, 027, 035, 036, 037, 054, 068. The report in this file is the narrative for FB-001 to FB-019; Appendix E carries the rest.
