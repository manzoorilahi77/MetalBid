# 08 — AI Implementation Master Plan

For a coding AI working in `S:\FamySys\MetalBid`. Read `CLAUDE.md` first. Companion documents: `04 — Complete Defect Report.md` (symptoms and evidence, IDs FB-001 … FB-019) and `06`. This plan covers only what the first audit pass proved; items marked "re-test" depend on fixes and must be re-audited.

## 0. Rules and things to preserve

- The repo's `CLAUDE.md` marks `placeBid`, `fundEmd`, the scheduler (`tick`, `closeDueLots`, live-sale controls) and `sessionSlice.ts`/`guest1/` auth as permanent refactor exclusions. Those exclusions govern behaviour-preserving refactors. This plan is a behaviour-change plan, so the owner must approve touching `placeBid` and `fundEmd` explicitly (FB-001, FB-014). Do not refactor them while fixing.
- Preserve: concurrency handling in `placeBid` (`FOR UPDATE`), anti-snipe, scheduler close logic, refresh-token rotation, upload sniffing, role-endpoint gating, buyer-feed pseudonymisation, DTO disclosure rules (`dto.mjs`), hash router, the characterization tests.
- Do not change the DB schema destructively. New columns need a numbered migration (013+) with a rollback note.
- Every fix ships with a test written first. Server integration tests live in `server/tests/integration/*.test.mjs` (run `npm run test:integration` in `server/`); frontend tests with `npm test` in `prototype_v2/ferrobid`.
- After each task: `npx tsc --noEmit`, `npm test`, `vite build`, server integration tests, then `git diff --stat`.

## 1. Dependency order

```
T1 policy foundation (FB-005, FB-004 server half, FB-016, FB-002, FB-012)
  → T2 EMD integrity (FB-003)
    → T3 bidding eligibility + validation (FB-001, FB-014, FB-015)
T4 client persistence + notifications (FB-004 client half)      (needs T1)
T5 registration/auth (FB-007, A6)                                (independent; needs provider decision)
T6 KYC (FB-009)                                                  (needs T1, T4)
T7 public site (FB-008, FB-010, FB-011)                          (independent, do first for demo)
T8 security hardening (FB-006, FB-013, FB-018)                   (FB-006 last: removes demo login)
T9 tax/invoicing (FB-017)                                        (needs owner decisions)
T10 data and seeds (FB-019)
T11 second audit pass
```

## 2. Tasks

### T7 — Demo blockers on the public site (do first, about half a day)

1. `src/guest1/pages/CatalogueDetail.jsx` lines 147 and 310: use `(cat.documents ?? [])`. Add a React error boundary around the guest router in `src/guest1/Guest1App.tsx` so a render error shows a "Something went wrong — Reload" page.
   Acceptance: `#/home/catalogue/cat-5` renders for every real id; a thrown error in a child shows the fallback and other routes still work. Test: Vitest + React Testing Library render with a catalogue lacking `documents`.
2. `GET /api/home` (`server/src/api/home.mjs`, `dto.mjs`): return `users` limited to `{id, firm}` for sellers referenced by visible lots; drop buyers, staff, `bidderId`, `city` of individuals. Check what the guest pages read from `users` first (grep `users` in `src/guest1` and `src/pages/Browse.tsx`) and keep those fields.
   Acceptance: anonymous response contains no buyer or staff names; Marketplace and Catalogue pages still render.
3. Sign-in page copy (`src/guest1/pages/Auth.jsx`) and footer: remove claims that cannot be substantiated (see FB-010) after the owner decides.

### T1 — Server write policy (`server/src/api/policy.mjs`, `entities.mjs`)

1. Customer INSERT must set owner and forced defaults rather than strip. Add a map `FORCED_ON_INSERT = { lots: { status: 'pending_inspection', catalogue_id: null }, depositClaims: { status: 'submitted' }, withdrawalRequests: {status:'submitted'}, refundRequests: {...}, bankAccounts: {...}, disputes: {...}, emdExemptionRequests: {...}, testimonials: {...}, deliveryOrders: {...}, commissionSettlements: {...} }` (take the initial statuses from the client actions that create each record; grep the store slices). Apply after the owner overwrite in step 3 and before the strip in step 4.
   Acceptance (integration tests): seller inserts a lot with hostile `status:'live'` and gets `pending_inspection`; every entity in the map inserts without `ER_NO_DEFAULT_FOR_FIELD`.
2. Lots update lock (FB-002): `loadExisting` must also select `status, catalogue_id` for `lots`. For a non-staff update, if `prior.catalogue_id` is not null or `prior.status` is not in the pre-catalogue set, strip (or 403) `reserve_rate, start_rate, increment, ends_at, extensions, pre_bid_emd, indicative_qty, uom, sale_basis`. Decide 403 vs strip: use 403 for lots already live so the seller gets a message.
   Acceptance: matrix test {seller, exec_manager} × {pending_inspection, approved, live, sold}.
3. Audit events (FB-016): in `authorizeOps`, for entity `auditEvents` force `actorId = auth.userId` for all roles except system; add `auditEvents` to `OWNERSHIP` with column `actor_id` for customers.
4. Uploads (FB-012): in `storeUpload`, when `entityType === 'lot'`, load the lot and require `seller_id = auth.userId` or `isStaff`; reject unknown `entityType` values (enumerate). Add similar checks for `user` and `dispute` types.
5. Notifications (FB-004 server half): in `authorizeOps`, for a customer, drop (do not reject) `notifications` ops whose `userId !== auth.userId`, and create the staff notifications server-side. Implement `server/src/api/fanout.mjs` exporting `notificationsFor(op, auth)` with rules: depositClaims insert → role `finance_admin` ("New deposit claim"), lots insert → `exec_manager`,`sub_admin`, users KYC submit → `sub_admin`, withdrawals → `finance_admin`, disputes → `sub_admin`,`exec_manager`, emdExemptionRequests → `auction_manager`. Copy titles/bodies/hrefs from the client's current `notify`/`notifyRole` calls so wording is unchanged (CLAUDE.md: notification wording and recipients are protected). Insert them in the same transaction as the accepted ops.
   Acceptance: the deposit-claim batch captured in FB-004 now returns 200 and creates the claim, three finance notifications and one audit row.
6. Customer self-service on `users`: add a narrow path. A customer may update their own row only for `firm, phone, city, gstin, pan, address, bank fields` (take the exact field names from `BecomeSeller`/`Profile` pages) and the server sets `kyc_status='submitted'`. Everything in `STAFF_ONLY_FIELDS.users` stays blocked.

### T2 — EMD integrity (FB-003)

`saveSelection` in `server/src/api/mutate.mjs`: stop reading `emdFundedLotIds`. Load existing rows; keep `emd_funded=1` for lots present in both; refuse (409) removal of an `emd_funded=1` lot; new rows get 0. Only `fundEmd` and the scheduler set 1.
Acceptance: posting `emdFundedLotIds` leaves `emd_funded` unchanged; funded lot removal returns 409; the `fundEmd` flow still works. This needs `fundEmd` approval under the exclusions.

### T3 — Bid eligibility and validation (FB-001, FB-014, FB-015)

In `placeBid` (`server/src/api/bidding.mjs`), pass `role` from the route. Inside the transaction, after the lot/catalogue checks, add: role is `buyer`; `lot.seller_id` (add to the SELECT) ≠ bidder; `selection_lots` row with `emd_funded=1` for (bidder, lot) unless an approved `emd_exemption_requests` row exists for (bidder, catalogue) or the lot has `pre_bid_emd = 0`; user `status='active'` and KYC approved. Return 403 with codes `bidder_not_buyer`, `seller_self_bid`, `emd_required`, `not_approved`.
Validate `rate`: `typeof rate === 'number'`, finite, > 0, ≤ 999,999,999,999, at most two decimals; else 400. If the owner chooses exact increments, enforce `(rate - start_rate) % increment === 0` for non-tender lots using integer paise arithmetic.
Acceptance: seeded tests for each rejection; funded buyer, exempt buyer and zero-EMD lot succeed; the existing concurrency and anti-snipe characterization tests pass unchanged.

### T4 — Client persistence (FB-004 client half, `src/api/persist.ts`)

On a 4xx response to `/api/mutate`, do not retry; mark the batch failed, restore the pre-action state for the affected slices (keep a snapshot per batch) and expose the failure through `usePersistStatus` with a visible toast/banner ("Your change was not saved: <message>"). Retry only network errors and 5xx with backoff.
Acceptance: with the server returning 403, the wallet page shows the error and the claim disappears from "Your claims"; with the server healthy the claim persists after reload. Test with a mocked `apiPost`.

### T5 — Registration and recovery (FB-007, A6)

Add `server/src/api/register.mjs` with `POST /api/auth/register` (validate with `validate.mjs`; unique email; password policy from `auth/password.mjs`; create user `status='pending'`, `kycStatus='none'`, role `buyer` or `seller`; wallet for buyers), `POST /api/auth/verify-otp` (store hashed OTP with expiry and attempts in a new table via migration 013), `POST /api/auth/forgot` and `/api/auth/reset-with-token`. Rate-limit all four. Provider abstraction: a single `sendOtp(channel, to, code)` function with a console driver for dev. Frontend (`src/guest1/pages/Auth.jsx`): call these endpoints; remove the local session fabrication; show server errors. Pending users must be refused by `requireGoodStanding`-style middleware on `/api/bids`, `/api/emd/fund`.
Acceptance: a new user row exists; wrong OTP rejected; 5 attempts lock; the user cannot bid until approved; login works after approval.

### T6 — KYC (FB-009)

Client: validators in `src/lib` for GSTIN (regex `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` plus checksum), PAN (`^[A-Z]{5}[0-9]{4}[A-Z]$`), IFSC (`^[A-Z]{4}0[A-Z0-9]{6}$`), cross-check GSTIN[2..12] = PAN, state-code 29 hint. Wire the three document buttons to `POST /api/uploads?kind=kyc&entityType=user&entityId=<id>`; keep returned ids. Server repeats the validators in the self-service `users` write path (T1.6). Sub-Admin screen `#/sub/seller-verification` must list uploaded documents (download via `/api/uploads/:id`, staff visibility already enforced).
Acceptance: invalid inputs blocked client- and server-side; documents appear for Sub-Admin; approve/reject/suspend change `sellerVerified` and permissions (re-test as Workflow A).

### T8 — Security hardening

1. FB-006: delete `DEMO_LOGINS`, `DEMO_PASSWORD`, `BREAK_GLASS_*` from `src/store/constants.ts` and every consumer (`store.ts`, `Auth.jsx`, offline `signIn`), or gate behind `import.meta.env.VITE_DEMO === '1'` which is unset in production builds. Add a CI step: `grep -R "<DEMO_PASSWORD>\|<BREAK_GLASS_PASSWORD>" dist/` must find nothing. Re-key every seeded account with a unique password via `npm run db:passwords`.
2. FB-013: nginx config — `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;` and a CSP (`default-src 'self'; connect-src 'self'; font-src 'self' https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:`) tested on the real pages; `location /assets/ { try_files $uri =404; }`.
3. FB-018: include a session id claim in the access token and check `sessions.revoked_at` on privileged routes, or cut access-token life to 5 minutes for finance/admin roles.

### T9 — Tax and invoicing (FB-017)

Blocked on owner/tax-professional decisions listed in doc 05 section B. Once decided: per-category HSN and rate table (new table `tax_rules`, migration 014), place-of-supply logic from seller and buyer state codes, CGST/SGST vs IGST on `delivery_orders` and `invoices`, paise precision (store `DECIMAL(16,2)` and avoid `Math.round` to rupees), invoice numbering series, PDF output.

### T10 — Seeds

`server/scripts/seed.mjs` and `make-clean-dump.mjs`: generate timestamps relative to `now()` instead of fixed 2027 dates (FB-019).

### T11 — Second pass

After T1–T6, re-run the whole audit: Workflows A–G through the UI with two buyers and two sellers (`buyer2@ferrobid.in`, `seller2@ferrobid.in` exist in the seed), then the held-back intrusive tests on a staging copy.

## 3. Regression checklist (run after every task)

1. Login as each role; open its home route; no console errors.
2. Staff creates a catalogue and a live lot; two funded buyers bid in parallel; one accept; anti-snipe extension; close; `sold`; delivery order; winner notification.
3. Unfunded buyer, seller-self, staff bids all refused.
4. Seller edit of live lot refused; edit of a pending lot allowed.
5. Deposit claim persists and Finance sees it; KYC persists and Sub-Admin sees it.
6. Public marketplace and catalogue pages render logged out.
7. Production bundle contains no demo credentials.

## 4. Deployment and rollback

Deploy the server and migrations first (migrations are additive), run the integration suite against staging, then ship the frontend build. Keep the previous frontend `dist/` and the previous server release directory for one-command rollback; database changes in 013/014 must be backward compatible with the previous server version. Take a DB backup before each migration.
