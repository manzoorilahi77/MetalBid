# 08 — AI Implementation Master Plan (FerroBid)

Version 2, 2026-12-06. Branch for all work: `shafwan_prototype6`. This document is self-contained: a coding AI can implement from it without repeating the audit. Evidence and root causes are in `04 — Complete Defect Report.md` (FB-001 to FB-019) and `appendices/E — Defects FB-020 to FB-067.md` (FB-020 to FB-073; part 4 holds the six defects from the independent second pass, appendix D). Source-level fix specs, with file and line references, are in `appendices/A` (backend), `appendices/B` (frontend) and the compliance research in `appendices/C`. Business choices that the owner has not made are in `05` and are marked CLIENT DECISION here; nothing in this plan invents them.

## 0. Ground rules

### 0.1 Owner restrictions (current)

- Work only on `shafwan_prototype6`. Do not change or push `main`, `shafwan_prototype5` or any earlier branch. Do not merge `shafwan_prototype6` anywhere without explicit approval.
- Do not create or edit CI/CD pipelines or `.github/workflows/*`, do not trigger any workflow, do not configure automatic deployment, do not deploy to GitHub Pages, cPanel, a VPS or the live site. Build and test locally only. (Pushing `shafwan_prototype6` triggers no existing workflow: `ci.yml` runs on pushes to `main` and on pull requests; `deploy-pages.yml` runs on pushes to `main` and manual dispatch. Do not open a pull request, because that would trigger `ci.yml`.)
- Never use credentials in committed files. Demo passwords stay in environment variables and in the (to be removed) constants file.
- Test destructive, load or rate-limit scenarios only on the local isolated stack (section 9), never on the live demo.

### 0.2 Approved exception to the refactor exclusions

`CLAUDE.md` lists `placeBid`, `fundEmd`, the scheduler core, `sessionSlice.ts`, `guest1/` and schema/migrations as permanent exclusions for the behaviour-preserving DDD refactor. The owner explicitly approved, on 2026-12-06, necessary modifications to `placeBid` and `fundEmd` to fix FB-001 and FB-003 and the closely tied FB-014/FB-015. The scope of the exception:

- Allowed: `server/src/api/bidding.mjs` (`placeBid`, `fundEmd`, `creditWallet`), the client wrappers `placeBid` and `fundEmd` in `src/store/slices/buyerSlice.ts` and `src/store/internal.ts` (`applyBid`) only as far as needed to stop optimistic local mutation of server-owned data (FB-054), `server/src/api/mutate.mjs` (`saveWallet`, `saveSelection`), `server/src/jobs/scheduler.mjs` only for revalidating eligibility in `closeOneLot` and for server-side notifications.
- Not covered by the exception (needs its own approval before touching): floor controls (pause, resume, extend, cancel, void), `sessionSlice.ts`, `guest1/` auth pages beyond FB-007/FB-008/FB-006, schema changes beyond the migrations listed in section 5.
- Must preserve (regression suite R1): concurrent bid serialization (`SELECT ... FOR UPDATE`), exactly-one-accept under parallel bids, minimum next bid rule, anti-sniping extension, scheduled closure, reserve comparison (`>= reserve` sold, below reserve subject to approval, no bid unsold), winner selection, delivery-order creation, token rotation, upload validation, role-based API restrictions, DTO disclosure rules.
- Do not remove working behaviour to resolve a defect. Where a fix would change visible behaviour, keep the old behaviour behind the same API shape and add the new rule.

### 0.3 Method

Test first (write the failing test), fix, run the verification block (section 8.1), review the diff, commit. One commit per task, message `fix(<area>): FB-0xx <summary>`. Work in the phase order of section 4: later phases depend on earlier ones.

## 1. System facts the implementer needs

- Frontend: `prototype_v2/ferrobid` — React 19, TypeScript, Vite, Tailwind, Zustand store (127 mutating actions), `HashRouter` (URLs look like `/#/path`). Persistence is store-diff based (`src/api/persist.ts` diffs slices and posts batches to `POST /api/mutate`); only bids and EMD are server-computed. `src/guest1/` is an untyped `.jsx` public site under `#/home/*`; it uses the same sign-in path (`signInRemote` → `POST /api/auth/login`).
- Backend: `server/` — Node, Express 5, mysql2. Key files: `src/server.mjs` (routes, rate limits), `api/bidding.mjs`, `api/policy.mjs` (`authorizeOps`, `OWNERSHIP`, `STAFF_ONLY_FIELDS`, `APPEND_ONLY`, `ADMIN_ONLY`), `api/mutate.mjs` (`applyMutations`, `saveWallet`, `saveSelection`), `api/entities.mjs` (entity registry), `jobs/scheduler.mjs` (`closeOneLot`, `notify`, `notifyRole`, `audit`), `auth/*`, `realtime/bus.mjs`, `cms/*`, `security/*`. 12 migrations exist (`server/migrations`).
- Nine roles: buyer, seller, field_exec, exec_manager (Operation Manager), auction_manager, finance_admin, sub_admin, ceo, super_admin, plus guest.
- Local verification stack (section 9) reproduces everything in this plan.

## 2. Defect inventory and priority

P0 security, financial integrity, auction correctness, or crash. P1 workflow failure or demo blocker. P2 pre-production. P3 optional. Full text for FB-001 to FB-019 is in doc 04; FB-020 to FB-067 in Appendix E.

| Group | IDs |
|---|---|
| Auction integrity and money | FB-001, FB-002, FB-003, FB-014, FB-015, FB-035, FB-016, FB-063, FB-062 |
| Persistence and notifications | FB-004, FB-005, FB-036, FB-054, FB-044, FB-045, FB-065 |
| Identity, registration, secrets | FB-006, FB-007, FB-009, FB-018, FB-023, FB-027, FB-031, FB-033, FB-038, FB-039, FB-073 |
| Authorization and policy gaps | FB-068, FB-069, FB-070, FB-071, FB-072, FB-012, FB-021, FB-022, FB-025, FB-028, FB-030, FB-040, FB-041, FB-050, FB-051, FB-061 |
| Finance, tax, reporting | FB-017, FB-052, FB-053, FB-055, FB-059, FB-064, FB-048, FB-049 |
| Crashes and UX | FB-008, FB-056, FB-057, FB-058, FB-060, FB-067, FB-043 |
| Information disclosure and hardening | FB-010, FB-011, FB-013, FB-020, FB-024, FB-029, FB-032, FB-034, FB-042, FB-046, FB-047, FB-066, FB-019 |

Mandatory-before-client-demo: FB-008, FB-057, FB-058, FB-059, FB-052, FB-054/036, FB-004/005 (at least the bid, deposit-claim and KYC paths), FB-050, FB-051, FB-006 (demo-login decision), FB-010 wording, FB-056.
Mandatory-before-any-real-user: everything P0 and P1, plus FB-017, FB-048, FB-049, FB-046 after counsel and tax confirmation.

## 3. Client decisions that block specific tasks (do not invent answers)

| # | Decision | Blocks |
|---|---|---|
| D1 | Bid increment rule: minimum step or exact multiple; maximum jump | FB-015 |
| D2 | EMD policy: percent, cap, forfeiture rules, refund timing, who may hold funds (pooled escrow vs direct) | FB-003, FB-048, FB-062 |
| D3 | Tax treatment: HSN list per category, GST rate per HSN, RCM for unregistered sellers, TCS rate and who collects, e-invoice and e-way bill applicability | FB-017, FB-053, FB-064 |
| D4 | Payment model: confirm buyers pay sellers directly, platform collects commission only; commission basis (hammer value or value above reserve) | FB-052, FB-064 |
| D5 | Whether leaders may re-bid on their own lot; proxy (auto-bid) semantics | FB-029, FB-063 |
| D6 | Whether "publish now" is allowed and the minimum EMD window | FB-062 |
| D7 | Real OTP/e-mail/SMS providers and DLT templates; which identity checks (GSTIN, PAN API) are mandatory | FB-007, FB-009, FB-038 |
| D8 | Demo access: keep one-click role login for the client demo only, behind a build flag, or remove | FB-006 |
| D9 | Trust claims, subscription funnel and legal copy (Pan-India, escrow wording, CIN/GSTIN) | FB-010, FB-039, FB-048 |
| D10 | Data retention periods and grievance officer for DPDP | FB-049 |

A phase that depends on a decision is split into "build" (can proceed with a configurable default) and "enable" (needs the answer).

## 4. Phases (dependency-aware, with measurable acceptance)

Legend: Files are relative to `prototype_v2/ferrobid/` for `src/...` and to repo root for `server/...`. "Test" lists the test files to add. Each acceptance bullet is a pass/fail check.

### Phase P0 — Baseline and safety net (0.5 day)

1. Record current results: `npx vitest run` in `prototype_v2/ferrobid` (413 pass, 2 fail: `delegateCeoApprovals lets the delegate sign` and `session ... signs a demo account in with the shared demo password`); `npm run build` (fails at `tsc`, FB-057); server integration suite against a disposable local DB (needs `server/.env.test`, a MySQL on 127.0.0.1:3306 with the test user).
2. Add the regression suite R1 (section 6) as server integration tests before any fix. It must pass on the unchanged code.
3. Acceptance: R1 green on the baseline; the two failing unit tests are listed in the commit message as known failures.

### Phase P1 — Build health and crash fixes (1 day) — FB-057, FB-008, FB-058, FB-059, FB-056, FB-060 (part), FB-067 (part)

1. FB-057: `src/pages/cms/Blocks.tsx:547` — make the target Textarea component a `forwardRef` (or use a callback ref on a native `<textarea>`). Acceptance: `npm run build` exits 0 locally.
2. FB-008: `src/guest1/pages/CatalogueDetail.jsx` lines 147 and 310 use `(cat.documents ?? [])`; add `<ErrorBoundary>` at the root of `src/guest1/Guest1App.tsx` and around each route in `src/App.tsx`; add loading, empty, error and not-found states for every data page that reads hydrated slices. Test: render with a catalogue lacking `documents`; throw in a child and see the fallback. Acceptance: all 171 routes that were blank in the audit (doc 02 matrix) render content, a not-found or a redirect; zero uncaught exceptions in the crawl `testing/crawl.mjs` rerun.
3. FB-058: find the `.length` of undefined on the home lot card (stack trace via Playwright click on a card), default arrays, add boundary. Acceptance: clicking each of the 12 home cards opens detail or a clear message.
4. FB-059: `src/pages/finance/Reports.tsx` (and shared export builder) — null-safe `.replace`; implement real CSV/XLSX export of Audit pack. Acceptance: export totals equal SQL.
5. FB-056: fix the three double-encoded strings in `src/pages/exec/Pipeline.tsx` (156, 245, 247 and banner), save UTF-8. Acceptance: `grep -rn "Â" src` returns nothing.
6. FB-060: for each row in `Docs/audit/testing/results/ui-no-effect-buttons.txt` decide implement, remove or false positive; implement the profile "Add mobile / firm / GSTIN / PAN / base / contact" editors (writes through the self-service `users` path of P3) and copy-to-clipboard feedback.
7. FB-067: fix the 375 px overflow on buyer pages and `/auction/schedule`; add accessible names to the 70 unnamed controls on `/buyer`; label form inputs; one `h1` and a `main` landmark per page. Add `@axe-core/playwright` to a local Playwright test; acceptance: zero critical axe violations on the 60 checks in `testing/resp.mjs`.
8. Acceptance for the phase: `npx tsc --noEmit`, `npm test`, `npm run build` green; Playwright smoke across nine roles with zero `pageerror`.

### Phase P2 — Persistence correctness (2 days) — FB-036, FB-054, FB-004 (client half), FB-044, FB-045, FB-065

1. `src/api/persist.ts`: classify responses. 4xx other than 408/429: park the failing batch in a `failed` list, roll back the affected slices to the snapshot taken before the action, expose through `usePersistStatus`, show a banner or toast "Your change was not saved: <server message>". 429 and 5xx and network errors: retry with exponential back-off (start 1 s, cap 30 s) and jitter. Never retry the same 4xx.
2. Implement `SERVER_OWNED` (documented in the header comment, not coded): `bids`, `lots` (for buyer and seller sessions), `wallets` (all roles except Finance, whose endpoint is the only writer), `deliveryOrders` stage fields. These slices are excluded from the diff. After `POST /api/bids` succeeds, update local state from the response (not optimistic local mutation); `src/store/internal.ts applyBid` stops writing `bids` and `lots` when `serverStatus === 'connected'`.
3. Hydrate the missing data: sellers get `disputes`, `bankAccounts`, `withdrawalRequests`, `wallets`, `deliveryOrders`, `notifications`, `refundRequests` (`server/src/api/seller.mjs`, `src/api/useSellerData.ts`); every role gets its own `notifications` (server `notifications` query by `user_id`, hydrate in each `use*Data.ts`). Return `ceoApprovals` per FB-051 (P4).
4. Cross-role freshness (FB-065): add SSE event `entity.changed {entity, id}` on accepted mutations (`realtime/bus.mjs publish`) and refetch the role's hydration endpoint on route change and on that event, debounced.
5. Acceptance: (a) with the server rejecting a write, the UI shows the error and the failed row disappears from "Your claims"; (b) a 30-bid buyer session produces zero `/api/mutate` calls and zero 403/429; (c) a record created by a seller survives reload; (d) a change by role A shows in role B's open page within 5 s; (e) all R1 tests still green.
6. Tests: `tests/store/persist.test.ts` (4xx parked, 5xx backed off, server-owned slices excluded), integration test for hydration payloads per role, Playwright two-browser freshness test.

### Phase P3 — Server write policy and field locking (3 days) — FB-005, FB-002, FB-016, FB-012, FB-021, FB-022, FB-024, FB-025, FB-027, FB-028, FB-050, FB-051, FB-055, FB-061, FB-004 (server half)

Implement in `server/src/api/policy.mjs`, `entities.mjs`, `mutate.mjs` (details and line references in Appendix A section 1 and N-3, N-4, N-5, N-7, N-8, N-10, N-11).

1. Forced-on-insert map (FB-005, N-5): customer inserts set owner and initial `status` instead of stripping to NULL. Initial statuses are taken from the client action that creates each record (`src/store/slices/*` and `src/application/*`). Acceptance: seller inserts a lot with hostile `status:'live'` and gets `pending_inspection`; all six affected entities (`lots`, `depositClaims`, `withdrawalRequests`, `bankAccounts`, `disputes`, `emdExemptionRequests`) insert without `ER_NO_DEFAULT_FOR_FIELD`.
2. Field locking and state machine (FB-002): `loadExisting` also selects `status, catalogue_id`. The freeze matrix (Appendix A, FB-002) defines, for lots and catalogues, which fields each role may change in each status. For customers, once `catalogue_id` is set or status leaves the pre-catalogue set, return 403 (not silent strip) on `reserve_rate, start_rate, increment, ends_at, extensions, pre_bid_emd, indicative_qty, uom, sale_basis`. Status transitions only along the allowed graph; the publish gate (CEO threshold) is enforced on the server (FB-051). Acceptance: matrix test {seller, field_exec, exec_manager, auction_manager} × {pending_inspection, inspected, approved, live, sold}.
3. Financial fields on customer rows (FB-022): extend `STAFF_ONLY_FIELDS` and add post-review immutability for `deliveryOrders`, `bankAccounts` (editing resets to pending), `depositClaims`, `withdrawalRequests` (`bank_account_id` ownership plus FK, migration 013).
4. No customer deletes (FB-021): refuse DELETE for customers except `watchlist`, `autoBids`, own `notifications`; staff deletes become soft-delete with an audit row.
5. Audit trail (FB-016): `auditEvents` insert forces `actor_id = auth.userId`, server timestamp, ignores client `severity`; generate audit rows server-side from accepted ops (Appendix A, FB-016/N-1). Customers may not write audit events directly.
6. Role escalation (FB-027): only `super_admin` may set `role` to `sub_admin`, `super_admin`, `ceo`; role changes bump `token_version`, call `invalidateUser`, write an audit row.
7. Maker-checker (FB-028): for refunds, forfeitures, withdrawals, bid voids, CEO approvals, `decided_by` or `reviewed_by` must differ from the requester; invoices immutable after issue.
8. Users status mapping (FB-025): add `status` to `users.fields`; UI test that suspending a user blocks the user.
9. Uploads (FB-012): in `storeUpload`, `entityType` allow-list; for `lot` require owner or staff; same for `user` and `dispute`.
10. Settings (FB-050, FB-055): per-key JSON schema validation and role matrix for `POST /api/settings/:key`; `ceoDelegation` writable by `ceo` and `super_admin` only; changes to `financeConfig` need a CEO sign-off row; before/after audit.
11. Inspection assignment (FB-061): only `catalogues.assigned_field_exec_id` may file inspection reports for that catalogue's lots; inspector id taken from the session.
12. Error mapping (FB-024): map `ER_*` codes to 400/409 with stable `code`, never echo DB codes; add per-field validation to `/api/mutate` (types, lengths, enums, non-negative amounts) using `validate.mjs`.
13. Notification fan-out (FB-004 server half): new `server/src/api/fanout.mjs` `notificationsFor(op, auth)`; a customer's op batch no longer carries staff notifications (drop `notifications` ops whose `userId !== auth.userId`); the server inserts the staff notifications in the same transaction. Rules table (Appendix A, FB-004: 20 customer write paths): deposit claim → finance_admin; lot submit → exec_manager and sub_admin; KYC submit → sub_admin; withdrawal → finance_admin; dispute → sub_admin and exec_manager; EMD exemption → auction_manager. Copy wording and hrefs from the client's current `notify`/`notifyRole` calls so protected notification text does not change.
14. Customer self-service on `users` (profile, KYC): a narrow path for `firm, phone, city, gstin, pan, address, bank fields`, server sets `kyc_status='submitted'`, all `STAFF_ONLY_FIELDS.users` remain blocked.
15. Second-pass additions: (a) FB-068 `ceoApprovals`: requesters insert only `status=pending` with `requested_by` = session user; only `ceo`, a valid delegate or `super_admin` may update `status/decided_by/decided_at`, the server stamps them; consumers (publish, refund, forfeiture) verify the approval row server-side. (b) FB-069 `deliveryOrders`: customers may write only the lifting checklist; all rate, quantity, value, tax and deadline columns are read-only for customers. (c) FB-070: no role may insert `bids` or write `lots.current_rate, leading_bidder_id, bid_count, result_h1_rate` through `/api/mutate`. (d) FB-071: on update by a customer the ownership column is pinned (apply to every `OWNERSHIP` entry). (e) FB-072: KYC upload listing back-office only; strengthen upload content sniffing beyond three bytes. Acceptance: role × field matrix tests for each; the forged-approval, order-rewrite, forged-bid and reassign requests from Appendix D return 403 or are ignored.
16. Acceptance for the phase: the 20-path table in Appendix A passes end to end (deposit claim batch returns 200, creates the claim, three finance notifications and an audit row); role matrix tests for every entity; R1 green.
17. Tests: `server/tests/integration/policy.*.test.mjs` per item above; one test per row of the freeze matrix.

### Phase P4 — Auction integrity and money (4 days; uses the approved exception) — FB-001, FB-003, FB-014, FB-035, FB-054 (server half), FB-063, FB-015 and FB-062 (after D1/D6)

Migrations 013 (hardening) and 014 (money) from section 5 first.

1. FB-001 in `server/src/api/bidding.mjs placeBid`, inside the existing `FOR UPDATE` transaction after the lot and catalogue are loaded: role must be `buyer`; `lot.seller_id` (add to the SELECT) must differ from the bidder; user `status='active'`, KYC approved, `standing` not suspended or blacklisted; an EMD hold must exist for (bidder, lot): `selection_lots.emd_funded=1` backed by an `emd_holds` row of status `held`, unless an approved `emd_exemption_requests` row exists for (bidder, catalogue) or `lot.pre_bid_emd = 0`. Error codes: `bidder_not_buyer`, `seller_self_bid`, `not_approved`, `emd_required` (HTTP 403). Pass `role` from the route (`server.mjs` `/api/bids`). Do not alter the lock order, tender path or anti-snipe block.
2. Revalidate before winner and order creation: in `jobs/scheduler.mjs closeOneLot`, before awarding, re-check the leading bidder's eligibility (active, hold still `held` or exemption approved). If the leader is no longer eligible, award to the highest eligible valid bid; if none, `unsold`. Order creation stays idempotent.
3. FB-003 in `mutate.mjs saveSelection` and `saveWallet`: stop reading `emdFundedLotIds` and `balance`/`emdLocked` from the client. `saveSelection` keeps `emd_funded=1` only for rows already funded; refuses (409) to remove a funded lot; new rows are 0. `saveWallet` is removed from the generic mutate path (`/api/wallets` stays Finance-only and becomes a ledger operation). Only `fundEmd` and the scheduler change `emd_funded`.
4. `fundEmd` (`bidding.mjs`, route `/api/emd/fund`): one transaction: lock wallet row, check available balance, insert one `wallet_ledger` row per lot (`type=emd_lock`, `amount`, `ref`, `idempotency_key`), insert `emd_holds` (status `held`), update `wallets.balance/emd_locked` by delta, set `selection_lots.emd_funded=1`. Same `Idempotency-Key` returns the original result. Window rules (`emdWindowClosed/NotOpen`, exemption) enforced here and mirrored client-side. Refund and release (second pass: the scheduler currently credits an `emd_release` with no matching lock, minting money for a free `emd_funded` flag; release only against a `held` row): on lot close the scheduler marks non-winners' holds `released`, credits the wallet by ledger row (delta), and for the winner converts the hold into `applied` or `forfeited` per D2; forfeiture needs the CEO threshold (`ceoForfeitureFrom`).
5. FB-035 `creditWallet`: require `Idempotency-Key`, a source (`deposit_claim_id`), an upper limit from config, ledger row first, wallet update by delta in the same transaction; Finance-only; maker-checker for amounts above `withdrawalSecondSignatureFrom`.
6. FB-014 rate validation: `typeof rate === 'number'`, finite, `> 0`, `<= 999,999,999,999`, at most two decimals; `null`, empty string and strings return 400 `invalid_rate` (currently strings are coerced and 1e15 returns 500). Use integer paise arithmetic.
7. FB-015 (after D1): if exact increments chosen, `(rate - start_rate) % increment === 0` on non-tender lots, else keep the current minimum-step rule. FB-063 (after D5): leader's manual re-bid returns 409 `already_leading`. FB-062 (after D6): publish-now validation.
8. FB-054 server half: `POST /api/bids` returns the authoritative lot and bid so the client does not synthesize them.
9. Acceptance (all as automated tests): five ineligible bidders (seller, finance, CEO, field exec, unfunded buyer) each get 403 with the code above; a funded buyer, an exempt buyer and a zero-EMD lot succeed; three parallel bids yield exactly one accept; posting `emdFundedLotIds` or a larger `balance` changes nothing; replaying a `fundEmd` with the same key does not lock twice; a buyer whose hold was released after bidding cannot win (closeOneLot revalidation); wallet sum invariant: `balance + emd_locked = sum(ledger)` for every wallet after a 200-operation randomized test; R1 green.
10. Tests: `bidding.eligibility.test.mjs`, `emd.ledger.test.mjs`, `close.revalidation.test.mjs`, `wallet.idempotency.test.mjs`.

### Phase P5 — Identity, registration, secrets (3 days; provider decisions D7, D8) — FB-006, FB-007, FB-009, FB-018, FB-023, FB-031, FB-033, FB-038

1. FB-007 real registration: migration 015 adds `registrations` data (email unique, phone unique per verified identity, `otp_challenges` with hashed code, expiry, attempts), `terms_acceptances`, `kyc_documents`. Endpoints `POST /api/auth/register`, `/verify-otp`, `/resend-otp`, `/forgot`, `/reset`. Users are created `status='pending'`, `kyc_status='none'`; pending users are refused by `requireGoodStanding` on bid and EMD routes. Duplicate prevention on email, phone and GSTIN/PAN per account type. Provider abstraction `sendOtp(channel,to,code)` with a console driver for dev and a real driver after D7. Remove the local session fabrication in `src/guest1/pages/Auth.jsx` and the fake paid-subscription funnel (FB-039, after D9).
2. FB-009 KYC: validators in `src/lib/validators.ts` (GSTIN regex plus checksum, PAN, IFSC, GSTIN characters 3-12 equal PAN), wire the three document buttons to `POST /api/uploads?kind=kyc&entityType=user&entityId=<id>`, server repeats validators; Sub-Admin screen lists documents.
3. FB-006 secrets: delete `DEMO_LOGINS`, `DEMO_PASSWORD`, `BREAK_GLASS_*` from `src/store/constants.ts` and every consumer (`store.ts`, `Auth.jsx`, offline `signIn`), or keep a demo panel only when `import.meta.env.VITE_DEMO === '1'` (unset in production builds) per D8. Rotate every seeded account to a unique password (`npm run db:passwords`), rotate JWT/signing keys, and revoke sessions. Local bundle check script `scripts/check-bundle-secrets.mjs` (add to the repo, run in the local verification block): after `npm run build`, fail if `dist/` contains the demo password, `BREAK_GLASS`, or any string from a deny-list file.
4. FB-018: add a session id claim to access tokens and check `sessions.revoked_at` on privileged routes; staff access tokens 5 minutes.
5. FB-073: constant-time login path (dummy hash for unknown users, same work on the locked path). FB-023: enforce `must_change_password`; FB-038 real forgot/change password; FB-033 lockout per account+IP with back-off; FB-031 impersonation hardening (audit row with reason, target notification, flag kept through refresh, blocked on money-moving routes).
6. Acceptance: a new user row exists after registration; wrong OTP rejected, 5 attempts lock; unapproved user cannot bid; login works after approval; duplicate email/phone/GSTIN refused; `check-bundle-secrets` passes; old demo password is rejected by the server; session revocation takes effect within the access-token TTL.

### Phase P6 — Finance, tax, reporting (3 days build; enable after D3, D4) — FB-017, FB-052, FB-053, FB-055, FB-064, FB-059

1. Migration 016/tax: `tax_rules` (category, HSN, GST rate, effective dates), `invoice_sequences` per financial year and series; `invoices` gets unique index (`do_id`, `kind`) and immutability (cancel or credit note only).
2. Server-side tax calculator `server/src/api/tax.mjs`: place of supply from seller and buyer state codes (CGST/SGST vs IGST), GST per HSN, TCS per D3, RCM flag for unregistered sellers, paise precision. Used at order creation (fill `gst_amount`, `tcs_amount`, `material_value` on `delivery_orders`) and invoicing.
3. `POST /api/invoices` (server-authoritative; number from the sequence; amounts from the order; client values ignored). FB-064: payment confirmation must reference a verified deposit claim or matched bank-statement line; partial payments; second signature above threshold enforced.
4. FB-052: compute commission server-side without exposing reserve (`commission_due` on settlement or lot payload); all client money selectors guard `Number.isFinite`; show "not available" instead of NaN.
5. Acceptance: dashboard totals (Finance and CEO) equal SQL for the same period to the rupee in an automated check (`testing/kpi.mjs` extended with SQL assertions); concurrent invoice issuance yields unique gapless numbers; altered tax in a request is ignored; no rendered "NaN" anywhere (Playwright text scan across nine roles).

### Phase P7 — Remaining hardening (2 days) — FB-010, FB-011, FB-013, FB-019, FB-020, FB-024, FB-026, FB-029, FB-030, FB-032, FB-034, FB-040, FB-041, FB-042, FB-043, FB-046, FB-047, FB-066

Short list with the acceptance for each:
- FB-011/FB-020: `/api/home` and SSE return no buyer or staff names and no bidder ids or tender prices to anonymous callers. Test asserts response schema per role.
- FB-013: HSTS and CSP at the web server (config file in the repo `deploy/nginx.conf.example`; applying it is a deployment step, not done now); API `Cache-Control: no-store` except public CMS and home.
- FB-019: seeds relative to `now()`.
- FB-029: server-side proxy bidding in the same serialized path and persisted outbid notification (after D5); disable client `runProxyBids`/`runBots` when connected (FB-042).
- FB-030 CMS rollback gate; FB-032 SSE ticket and per-IP cap; FB-034 low items; FB-040 seller decision persists; FB-041 terms acceptance stored and required before bidding; FB-043 remove the time-travel widget from production builds (`import.meta.env.DEV` only); FB-047 build fails if `VITE_API_URL` unset; FB-026 paused catalogue refuses bids (needs separate approval, touches floor controls).
- FB-046: `npm audit fix` for `proxy-addr`, `body-parser`, `qs` (server) and the four frontend packages, then rerun the whole suite; repair the two failing unit tests.
- FB-066: server-side pagination and filters; gzip/br; code-splitting; targets staff initial payload under 300 KB, main bundle under 1 MB gzip.
- FB-010: remove or substantiate trust claims after D9. FB-048/FB-049: compliance work items (Appendix C), no code until D2/D10.

### Phase P8 — Second pass and acceptance (2 days)

Re-run everything in section 7 on a fresh local database from the seed scripts, with two buyers and two sellers; re-run the 1,089-probe route crawl and the 171 blank-route retest; re-run RBAC matrix, intrusive tests (`testing/l1..l6`), load tests, responsive and axe checks; update `Docs/audit/10`. Exit criteria: no P0 or P1 open, every acceptance bullet above checked.

## 5. Migrations (additive only, each with a rollback note)

| No. | Content | Rollback |
|---|---|---|
| 013 hardening | defaults for `status` columns that lack them; FK `withdrawal_requests.bank_account_id → bank_accounts(id)`; unique `(lot_id, buyer_id)` on `delivery_orders`; `users.status` mapping check; drop `password_resets.password`; indexes for new policy queries | each statement has a counterpart `DROP`/`ALTER` listed in the file header |
| 014 money | `wallet_ledger` idempotency key unique; `emd_holds` (id, buyer_id, lot_id, catalogue_id, amount, status held/released/applied/forfeited, ledger refs, timestamps); `wallet_ledger.type` extended; constraint `balance >= 0` and `emd_locked >= 0`; reconciliation view | drop the new table and view; ledger data is retained |
| 015 identity | `otp_challenges`, `registrations`, `kyc_documents`, `terms_acceptances`, `users.phone_verified_at`, unique email and phone | drop new tables; users rows retained |
| 016 tax and audit | `tax_rules`, `invoice_sequences`, `invoices` unique/immutability, server-generated `audit_events` columns (`actor_id` not null for new rows, `request_id`) | drop new tables; old columns retained |

Rules: take a DB backup before each migration; every migration must work with the previous server release (expand/contract). Never edit an applied migration.

## 6. Regression requirements (suite R1 — must stay green throughout)

1. Concurrency: N parallel valid bids on one lot produce exactly one acceptance per rate level; no lost update; `bid_count` equals the number of `valid` bid rows.
2. Minimum next bid: `current + increment` (or `start_rate` when no bids) enforced with the exact message.
3. Anti-snipe: a bid inside the last `antiSnipeMinutes` extends `ends_at` by that amount and increments `extensions`.
4. Scheduler: after `ends_at`, a lot becomes `sold` when the final bid is `>=` reserve, `sta` when below, `unsold` without bids; `delivery_orders` row created once; notifications written; idempotent on repeat ticks.
5. Roles: the RBAC matrices (`testing/rbac.mjs`: 19 endpoints × 9 principals) unchanged except where a task changes them.
6. Auth: login limiter, refresh rotation and reuse detection, lockout.
7. Uploads: type sniffing, size limits, unauthorized download refused.
8. CEO sign-off request, decision and persistence; Super Admin screens render.
9. DTO disclosure: reserve price hidden from buyers, guests, Finance and CEO endpoints; bidder identity rules per role.
10. Frontend characterization tests (`tests/store/*.characterization.test.ts`) pass except the two known failures until repaired.

## 7. Verification and E2E checklist for each phase gate

Workflows (run on a seeded local DB; see doc 06 for step lists and results):
A seller registration, KYC and approval · B lot submission, inspection, approval, catalogue, CEO sign-off, publish · C EMD funding and shortlisting · D live bidding with two buyers, auto-bid, outbid notification · E closing, winner, delivery order · F payment confirmation, invoice, handover and lifting · G disputes, refunds, withdrawals, commission settlement.
For each: assert the persisted rows by SQL, the notification recipients, the audit rows and the dashboard KPIs. Plus: mobile (375), tablet (768), desktop (1280) screenshots for each role's main pages; keyboard-only run; axe-core; the route crawl; performance: `testing/perf.mjs` (p95 targets: home under 200 ms, buyer under 150 ms, staff dashboards under 500 ms after pagination).

## 8. Local verification block and release gates

### 8.1 Run after every task

```
cd prototype_v2/ferrobid && npx tsc --noEmit && npm test && npm run build && node scripts/check-bundle-secrets.mjs
cd server && node --check src/server.mjs && npm run test:integration
git diff --stat   # no unrelated files
```
Do not trigger or edit any workflow. Everything runs locally.

### 8.2 Client demo gate (all must be true)

FB-008, FB-057, FB-058, FB-059, FB-056, FB-052 fixed; FB-054/FB-036 fixed so bidding, deposit claim, KYC and watchlist persist; FB-050, FB-051 fixed; FB-004 server fan-out working for deposit claim, lot submission and KYC; FB-006 decision D8 applied (panel only on the demo build); sign-in page wording per D9; rehearsed script in doc 09 executed twice on a clean seed with zero console errors and zero 4xx/5xx on write calls (Playwright network log).

### 8.3 Production launch gate (all must be true)

All P0 and P1 closed; FB-017 and D3 signed off by a CA; D2/FB-048 reviewed by counsel; FB-049 notices live; real OTP/e-mail/SMS with DLT templates; no demo credentials; secrets rotated; backups with a tested restore; monitoring and alerting (errors, 5xx, login failures, queue age); CERT-In 6-hour incident procedure written; second independent test pass complete; load test at the agreed concurrency; accessibility critical violations zero.

## 9. Local test environment (how to recreate)

MySQL 8 on a user port with a throwaway database; `server/.env.audit` (gitignored) holds its credentials; `ENV_FILE=.env.audit node src/server.mjs` on :4100; Vite on 127.0.0.1:5173 with `VITE_API_URL=http://localhost:4100`; seed with `node scripts/migrate.mjs`, `seed.mjs`, `set-password.mjs --seed-dev`, `seed-cms.mjs`. Dev accounts `<buy|sell|buy2|sell2|field|executive|auction|finance|sub|ceo|super>@gmail.com` (`buy2` and `sell2` need `set-password.mjs --user <id> --email ...` locally). Test scripts are in `Docs/audit/testing/` (see its README); they read `FB_DEMO_PW` and `H` from the environment. Take `mysqldump` of the baseline before intrusive tests and restore it afterwards.

## 10. Deployment and rollback (for use only when the owner requests deployment)

This section is documentation; nothing here is to be executed or automated now.
1. Order: database backup → apply additive migrations → deploy the server → run the integration suite against staging → deploy the frontend build.
2. Keep the previous frontend `dist/` and the previous server release directory; rollback is swapping them back. Migrations are backward compatible with the previous server (expand/contract), so rolling back code does not require rolling back the schema.
3. After deploy: health check `/api/health`, one bid on a staging lot, one deposit claim, one KYC submission, and bundle secret scan.
4. Hosting mechanism for `ferrobid.famysys.com` is not in the repository; the owner will specify it. CI/CD is out of scope until requested.

## 11. Optional enhancements (not required for launch)

Server-side proxy bid strategies beyond the basic proxy; saved searches and price alerts; Kannada localisation; CSV/XLSX export in every table; buyer-side dispute timeline; real-time "viewers" counter; PDF catalogue brochure; seller commission statements by e-mail.

## 12. Task checklist for the implementing AI

1. P0 baseline and R1 · 2. P1 build and crash fixes · 3. P2 persistence · 4. P3 policy · 5. P4 auction integrity and money · 6. P5 identity and secrets · 7. P6 finance and tax · 8. P7 hardening · 9. P8 second pass. Update `Docs/audit/10 — Audit Progress.md` and the defect register at the end of each phase. Stop and ask the owner when a CLIENT DECISION (section 3) is needed.
