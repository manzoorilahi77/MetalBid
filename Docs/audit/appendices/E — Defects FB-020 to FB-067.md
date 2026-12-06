# Appendix E — Defect register FB-020 to FB-067

Audit date: 2026-12-06. Environment for reproduction: the isolated local stack (API :4100, Vite :5173, MySQL :3399, seeded copy of the schema and demo data). Where a defect was also confirmed on the live demo (read-only), it says so. No application source was changed. FB-001 to FB-019 are in `04 — Complete Defect Report.md`; their fix specs are in Appendix A (backend) and Appendix B (frontend).

Priority scale: P0 security, financial integrity, auction correctness or application failure. P1 major workflow failure or client-demo blocker. P2 important before production. P3 optional.

Evidence key: [L] reproduced on the local stack by script or UI. [LIVE] also confirmed read-only on the live demo. [S] source-verified only. Script names refer to `Docs/audit/testing/`.

## Part 1 — Defects found by source audit, mapped from the appendix tables

For these entries the verified root cause, file and line references, and the detailed fix are already in Appendix A section 2 (N-ids) or Appendix B section 10 (N-1xx ids). The acceptance criteria below are the pass conditions for the fix.

| ID | Pri | Title | Source id | Evidence | Acceptance criteria |
|---|---|---|---|---|---|
| FB-020 | P1 | Public leak of leading-bidder identity and sealed tender prices (SSE `lot.close` carries `winnerId`) | A:N-2 | [S] | Anonymous `/api/home`, SSE and `/api/lot` responses contain no bidder id and no tender price. Test asserts the shape per role. |
| FB-021 | P1 | Customers can DELETE records with cascades (delivery orders, deposit claims, bank accounts) | A:N-3 | [S] | DELETE by a customer is refused on every entity except watchlist, autoBids and own notifications. Finance-reviewed rows are never deletable. |
| FB-022 | P1 | Customers can edit financial fields of their own records after review (bank IFSC after verification, claim amount after verification, order amounts, `bank_account_id` on a withdrawal) | A:N-4 | [S] | Once `status` leaves `pending`, every financial field is read-only for the owner. Editing a verified bank account resets it to `pending`. `bank_account_id` must belong to the caller (FK plus check). |
| FB-023 | P2 | `must_change_password` is not enforced server-side | A:N-6 | [S] | A session flagged `must_change_password` can call only `/api/auth/password` and `/api/auth/me` until it rotates. |
| FB-024 | P2 | DB error codes leak in responses; constraint errors return 500 | A:N-7; also this audit: invoice duplicate returned `ER_DUP_ENTRY` with the key name (script wfG) | [L] | No response body contains an `ER_` code or a key name. Constraint errors map to 409 or 400 with a stable `code`. |
| FB-025 | P1 | Account status changes (`suspend`, `status`) may never reach the DB because `users.fields` lacks `status` | A:N-8 | [S] needs UI proof; verify in Phase 2 | Suspending a user in the UI sets `users.status` in the DB and the user's next request is refused. |
| FB-026 | P2 | Pause/resume is client-only; `placeBid` ignores `catalogues.paused` | A:N-9 | [S] | A bid on a paused catalogue returns 409. This touches the floor-control exclusion. See the approval note in doc 08. |
| FB-027 | P0 | Sub Admin can promote any user, including themselves, to `super_admin` | A:N-10 | [L] earlier session (sub_admin → super_admin promotion succeeded) | Only `super_admin` may set `role` to `sub_admin`, `super_admin` or `ceo`. Role changes bump `token_version`, invalidate sessions and write a server-generated audit row. |
| FB-028 | P1 | Maker-checker (four-eyes) is client-only; the same actor can create and approve | A:N-11 | [S] | Server rejects approve when `decided_by == requested_by` for refunds, forfeitures, withdrawals, CEO approvals, bid voids. |
| FB-029 | P1 | Server never executes auto-bids; they run only in the owner's open browser; there is no persisted outbid notification | A:N-12; this audit | [L] (wfD2: autobid row saved, a rival bid below its max produced no counter-bid; no `kind='bid'` outbid notification row was created) | A scheduler-side or in-transaction proxy bidder places the counter-bid within the same serialized path. Outbid writes a `notifications` row for the previous leader. Client `runProxyBids` and `runBots` are disabled when the server is connected (see FB-042). Needs a client decision on proxy semantics. |
| FB-030 | P1 | CMS CEO-gate bypass through rollback or unpublish | A:N-13 | [S] | `rollbackBlock` on a CEO-signed page returns the block to `ceo_pending`. Anonymous `/api/cms/sections` hides disabled sections and user ids. |
| FB-031 | P1 | Impersonation lacks audit, flag persistence and sensitive-action block | A:N-14 | [S] | Impersonation writes an audit row with reason, notifies the target, keeps `impersonated_by` through refresh, and is refused on money-moving endpoints. |
| FB-032 | P1 | SSE cannot authenticate: private events never arrive; no per-IP connection cap | A:N-15 | [S]; per-IP exhaustion reproduced locally earlier | Single-use stream ticket, per-IP cap, and `bid.outbid` reaches the target user. |
| FB-033 | P2 | Account lockout enables targeted denial of service | A:N-17 | [S] | Lockout is per account and per IP with back-off. Staff accounts are not hard-locked by third parties. |
| FB-034 | P3 | Low-severity backend items: role-agnostic `/api/field|buyer|seller/:id`, seller sees bidder ids, `password_resets.password` column, terms acceptance not stored, no `Cache-Control: no-store`, scheduler corner cases, reset endpoint without rate limit | A:N-18..N-24 | [S] | Each sub-item has its own test in the suite listed in doc 08 phase P6. |
| FB-035 | P0 | `POST /api/wallet/credit` has no idempotency key and no cap; wallets written by absolute balance | local test, A:N-16 | [L] | Credits require an idempotency key, a ledger row and a Finance-approved source. Concurrent credits sum correctly. |
| FB-036 | P0 | Persistence poison pill: a rejected batch is re-queued at the front and retried every 120 ms forever | B:N-101 | [L] this audit: see FB-054 for the user-visible effect | A 4xx response drops or parks the failing op, surfaces it in the UI and lets later ops proceed. Retries use back-off. |
| FB-037 | P0 | Wallet "Add funds" is a fake instant credit | B:N-102/N-103 | [S]; UI path | The top-up button creates a deposit claim only. Balance changes only from server ledger rows. |
| FB-038 | P1 | "Forgot password" and "Change password" are toasts with no server call | B:N-104, N-106 | [S]; fake flows confirmed in the click-through | Both call real endpoints. Change password revokes other sessions. |
| FB-039 | P1 | Paid-subscription funnel is fake and collects card, UPI and CVV into React state | B:N-105 | [S] | Remove or replace with a real gateway integration (client decision). No card field may exist without PCI-compliant hosted fields. |
| FB-040 | P1 | Seller price decision (`seller_decision`) never persists, blocking commission settlement | B:N-108 | [S] | Seller accept/reject persists via an owner-writable field or a dedicated endpoint. Settlement can proceed. |
| FB-041 | P2 | Terms acceptance is memory-only | B:N-109, A:N-21 | [S] | `terms_acceptances` row per user, catalogue and terms version, required before bidding. |
| FB-042 | P1 | Client auction simulation (bots, proxy bids, local close) runs in production browsers | B:N-110 | [L] stale-state behaviour seen (local `sta` closure); [S] for bots | Simulation disabled whenever `serverStatus === 'connected'`. Only the countdown remains. |
| FB-043 | P2 | QA time-travel widget is rendered in the production header | B:N-111 | [S]; visible in UI | Widget is excluded from production builds. Clock offset cannot affect EMD windows in production. |
| FB-044 | P1 | Seller disputes, bank accounts, withdrawals, wallet and delivery orders are not hydrated for sellers | B:N-112 | [S] | A seller's records survive reload. |
| FB-045 | P1 | Notifications hydrate for buyers only | B:N-113 | [S]; staff inboxes empty in the click-through | Every role's inbox is hydrated from the server. |
| FB-046 | P2 | Dependency health: `proxy-addr` critical, `body-parser` high, `qs` moderate (server); `react-router`, `react-router-dom`, `d3-color`, `source-map-js` high (frontend); 2 failing unit tests | B:N-114 | [L] `npm audit` run, output in `testing/results/npm-audit-*.txt`; vitest 413 pass / 2 fail | `npm audit --omit=dev` reports no high or critical. Both failing tests fixed or retired with reason. |
| FB-047 | P2 | `API_BASE` silently defaults to `http://localhost:4000` if `VITE_API_URL` is unset at build | B:N-115 | [S] | Build fails if `VITE_API_URL` is missing for a production build. |
| FB-048 | P1 | Payments and escrow: pooled EMD may need an RBI-authorised payment-aggregator or escrow structure; "escrow" wording in legal copy | Appendix C | Research, not a code defect; needs a lawyer | Client decision recorded before launch. See doc 05. |
| FB-049 | P2 | DPDP Act and Rules 2025: consent, notice, retention, grievance and breach handling absent | Appendix C | Research | Privacy notice, consent capture, retention schedule and breach runbook exist before launch. |

Merged ids: A:N-1 into FB-016; B:N-116 into FB-010; B:N-107 into FB-009; A:N-5 into FB-005.

## Part 2 — Defects found by running the workflows and click-throughs in this audit

Each entry has the full set of fields requested.

### FB-050 — CEO delegation and report-range controls write a setting the CEO is not allowed to write

- Priority P1. Classification: confirmed defect. Roles: ceo (and sub_admin where the control is shared).
- Reproduction [L]: sign in as CEO, open `/ceo/delegate` and press "Let Aatif sign until 2027-01-05"; open `/ceo/reports` and press "This month", "This quarter", "This financial year", "All time" or "Export"; open `/admin/finance`. Every press posts `POST /api/settings/ceoDelegation` and gets HTTP 403. The UI click-through counted 52 failed API calls and 54 console errors for the CEO role. The existing unit test `delegateCeoApprovals lets the delegate sign` also fails.
- Existing behaviour: the control appears to work, no error is shown, the delegation is never saved. Because of FB-036 the rejected write is retried continuously.
- Expected: delegation saves and takes effect, or the control is hidden for roles that may not use it.
- Root cause: `ceoDelegation` is in `SETTING_SLICES` (`src/api/persist.ts:87`), so the diff posts it whenever the slice changes, and the server route `POST /api/settings/:key` (`server/src/server.mjs:318`) is `requireRole(ADMIN_ROLES)`, which does not include the CEO. Why the report-period buttons also trigger the post was observed but not traced; find it in the fix phase.
- Files: `prototype_v2/ferrobid/src/api/persist.ts`, `src/pages/ceo/Delegate.tsx`, `src/pages/ceo/Reports.tsx`, `src/store/slices/ceoSlice.ts` (`delegateCeoApprovals`, `clearCeoDelegation`), `server/src/server.mjs` settings route and its role list. DB: `app_settings` (key `ceoDelegation`).
- Fix: (1) allow `ceo` and `super_admin` to write `ceoDelegation` only; validate the value shape (`toUserId`, `until`, `note`, `until` in the future, delegate must be an active finance or sub-admin user, and the delegate may not be the CEO). (2) Stop the report-period buttons from mutating persisted state. (3) Audit each delegation server-side. Fix after FB-036 so failures stop looping.
- Dependencies: FB-036.
- Security/financial: delegation lets another person sign CEO approvals, so it needs server validation and an audit row, otherwise any role that can write the key could grant themselves signing power.
- Acceptance: CEO saves a delegation and the delegate sees CEO approvals; a non-CEO write returns 403; report-period buttons produce no mutation requests.
- Tests: unit (`delegateCeoApprovals`), integration (settings route roles and validation), E2E (CEO delegates, delegate approves, delegate expiry ends it).

### FB-051 — CEO signature is invisible to the desk that must publish, so above-threshold catalogues cannot be published

- Priority P1 (blocks Workflow B for any catalogue at or above the ₹50,00,000 reserve threshold). Classification: confirmed defect / disconnected workflow.
- Reproduction [L] (wfB2, wfC, wfC2, wfC4, wfC5): AUC-2430 (reserve value ₹58,48,000) was sent for CEO sign-off by the Auction Manager, signed by the CEO (`ceo_approvals.status='approved'`), and then publish still failed for the Auction Manager, Operation Manager and Sub-Admin with "above the ₹50,00,000 publish threshold. Send it for the CEO's signature first." Publishing succeeded only after the Sub-Admin opened a Finance page first (which loads `/api/finance`).
- Root cause: `ceoApprovals` is returned only by `/api/finance` and `/api/ceo` (`server/src/api/finance.mjs:174`, `ceo.mjs`). `/api/auction` and `/api/exec` do not return it, so `planPublishDraftCatalogue` (`src/application/catalogue.ts`) never sees an approved row in those sessions.
- Fix: return the caller's own relevant `ceoApprovals` (kind `auction_publish` for catalogues the role can publish) from `/api/auction` and `/api/exec`. Better: enforce the gate on the server as well (see below).
- Server enforcement gap [S]: the publish gate is a client-side check; a direct `/api/mutate` on `catalogues.status` is not blocked by the threshold. Add a server rule: a catalogue may move to `upcoming` or `live` only if reserve value is below the threshold or an approved `auction_publish` approval exists for that id.
- Dependencies: FB-002 (field locking and state transitions).
- Acceptance: after a CEO signs, the Auction Manager can publish without opening any other page; an unsigned above-threshold publish is refused by the server even through a crafted request.
- Tests: integration (publish with and without approval, per role), E2E (the full A→B chain in doc 06).

### FB-052 — Finance and CEO dashboards show ₹NaN for profit, income, commission earned and amounts owed

- Priority P1. Classification: confirmed defect. [L] and [LIVE].
- Reproduction: sign in as Finance or CEO; the dashboard shows "NET PROFIT ₹NaN", "MONEY WE EARNED ₹NaN", "COMMISSION OWED ₹NaN", "OWED TO US ₹NaN". Live read-only check: `/api/finance` returns 1,290 lots, none with `reserveRate`.
- Root cause: `commissionFor()` (`src/lib/money.ts:36`) computes commission on the amount above reserve, using `lot.reserveRate`. The Finance and CEO endpoints deliberately do not disclose reserve prices (API disclosure rule), so `reserveRate` is `undefined` and every commission is `NaN`, which poisons `commissionOwed`, `commissionEarned`, `income` and profit (`src/pages/shared/finance.tsx:163-188`). The sum was NaN on 979 sold or subject-to-approval lots in the local data.
- Expected: finite, correct figures.
- Fix: compute commission server-side. Add a `commission_due` value to the lot or settlement payload (calculated in SQL or in `finance.mjs` where reserve is available) and have the client read it. Do not expose reserve prices to Finance. Guard every arithmetic selector with `Number.isFinite` and display an explicit "not available" state, never "NaN".
- Dependencies: decision on the commission basis (client decision in doc 05 section C: percent of hammer value or of value above reserve).
- Security/financial: wrong or NaN finance figures are a reporting and tax risk. Reserve disclosure must stay hidden.
- Acceptance: the dashboard totals equal an independent SQL calculation to the rupee for the same period; no rendered text contains "NaN".
- Tests: unit (`commissionFor` with missing reserve, `useBooks`), integration (finance payload contains `commissionDue`), E2E (dashboard KPI equals SQL).

### FB-053 — Invoices: numbers are generated by the browser and collide with a raw database error; tax amounts are whatever the client sends

- Priority P1 (P0 for tax correctness at launch). Classification: confirmed defect. [L] (wfF, wfG).
- Reproduction: Finance issued an invoice with `gst: 1` and `tcs: 99,999,999` for a ₹11,28,500 order; it was saved with total ₹10,11,28,500. Finance and Sub-Admin issued invoices at the same moment from two sessions: both computed number `FB/INV/26/1659` locally; the second write failed on `uq_invoices_number`, the server returned HTTP 500 with `ER_DUP_ENTRY ... invoices.uq_invoices_number`, and that invoice was lost (the batch retries because of FB-036). Two invoices were also accepted for one delivery order.
- Root cause: `planIssueInvoice` (`src/application/invoicing.ts`) builds `number = FB/INV/26/${1001 + invoiceCount}` from the browser's local count and takes `taxable`, `gst`, `tcs` from the caller. The server (`mutate.mjs` with `invoices` writable by finance_admin) stores them as given.
- Fix: new `POST /api/invoices` (server-authoritative): number from a DB sequence (`invoice_sequences` per financial year), taxable value from the delivery order, GST and TCS computed from the rules in FB-017, one invoice per delivery order and kind (unique index), issued invoices immutable (cancel or credit-note only). Remove `invoices` from the generic mutate allow-list for create.
- Dependencies: FB-017 (tax rules), FB-024.
- Security/financial: tax invoices are statutory documents; client-supplied amounts and numbers are a compliance and fraud risk.
- Acceptance: concurrent issuance yields unique, gapless numbers; a request with altered tax is ignored or rejected; a second invoice for the same order is refused.
- Tests: unit (tax calculator), integration (concurrency, duplicate, immutability), E2E (order → invoice PDF numbers match).

### FB-054 — Placing a bid triggers a rejected `lots` write, and the retry loop locks the buyer out of the API

- Priority P0 for the demo (it hits the core buyer action). Classification: confirmed defect (user-visible form of FB-036). [L] (wfD0, wfD).
- Reproduction: sign in as a buyer and call `placeBid` through the store (the same path as the UI). `POST /api/bids` returns 200. The local store then also changed `lots` and `bids`, the persistence diff posts them to `/api/mutate`, the server answers 403 `Your role cannot change lots` (33 identical 403s in about 2.5 s), and after about a minute the user gets HTTP 429 on every call (global limiter is 600 requests per minute per user). Later saves in that session (watchlist, deposit claim, KYC) never reach the server and bids also return 429 until the window passes.
- Root cause: `applyBid` in `src/store/internal.ts` (around line 233) writes `bids` and `lots` locally even when the server accepted the bid; `persist.ts` diffs and posts those slices; `policy.mjs` correctly refuses buyers writing lots. Combined with FB-036.
- Fix: mark `bids` and `lots` as server-owned slices in `persist.ts` (`SERVER_OWNED` is documented in a comment but not implemented, Appendix B item 5) so they are never posted. After a successful `POST /api/bids`, refresh from the server response instead of mutating local state optimistically. Add a visible persistence-status banner (`usePersistStatus` exists but is unused).
- Dependencies: FB-036 (so any remaining rejection stops looping).
- Acceptance: a bid creates zero `/api/mutate` calls; no 403 or 429 appears in the browser network log during a 30-bid session; the placeBid concurrency tests still pass.
- Tests: unit (diff excludes server-owned slices), integration (placeBid unchanged), E2E (buyer places bids and then saves a watchlist entry successfully).

### FB-055 — Platform settings accept any JSON shape, so one partial write breaks tax, fees and thresholds for everyone

- Priority P1. Classification: security / data-integrity defect. [L] (found because the local database held `{gstPct:0,tcsPct:0}` after an intrusive test; the Finance store then lost every other key).
- Reproduction: a Sub-Admin posted `POST /api/settings/financeConfig {value:{gstPct:0,tcsPct:0}}`; the server stored it. Finance sessions then had `financeConfig = {gstPct:0,tcsPct:0}` with no commission rate, EMD percent, CEO thresholds and so on. Restoring the full object repaired the config. (The live demo's value is intact.)
- Root cause: `/api/settings/:key` stores the body without schema validation, range checks or an approval step; `useFinanceData.ts` replaces the slice instead of merging with defaults.
- Fix: per-key JSON schema (required keys, numeric ranges, `gstPct` 0..28, `tcsPct` 0..5, EMD percent and caps, thresholds); merge into defaults on the client; changes to tax, commission and thresholds require a CEO sign-off (the `ceo-seed-fee` approval already models this) and write a server audit row with before and after values.
- Acceptance: partial or out-of-range bodies return 400; a valid change without sign-off stays pending; the audit row records both values.
- Tests: integration (schema, roles, sign-off), unit (client merge).

### FB-056 — Text encoding corruption on the Operations pipeline (`Â·`, `Â€”`)

- Priority P3. Classification: confirmed defect. [L] visible on `/exec`.
- Root cause: `src/pages/exec/Pipeline.tsx` lines 156, 245, 247 (and the banner text) contain double-encoded UTF-8 (`Â·` for `·`, `Â€”` for `—`).
- Fix: replace the bytes with the intended characters and save the file as UTF-8. Add a CI-independent local check: `grep -rn "Â" src` must return nothing (script in doc 08, phase P1).
- Acceptance: zero matches; the page renders `·` and `—`.

### FB-057 — The frontend production build does not compile (`tsc -b` fails)

- Priority P1 (blocks any build-based deployment). Classification: confirmed defect. [L] (`npm run build` stops at TypeScript).
- Root cause: `src/pages/cms/Blocks.tsx:547` passes a `ref` to a Textarea component that does not forward refs. This exists on `shafwan_prototype5` and `main`; it was not introduced by the audit.
- Fix: forward the ref in the Textarea component (`React.forwardRef`) or use a callback ref wrapper on a native element in `Blocks.tsx`. No behaviour change.
- Acceptance: `npm run build` exits 0 locally. Do not use any GitHub workflow to verify; build locally only.

### FB-058 — Clicking a lot card on the public home page throws an exception

- Priority P1. Classification: confirmed defect. [L] (click-through for seller, field_exec, auction_manager and sub_admin).
- Reproduction: open `/#/home` and click a lot card (for example "Chemicals Used Transformer Oil Ramagundam", "Minerals Fly Ash Ramagundam", "Coal Washery Rejects Ramagundam"). Console: `TypeError: Cannot read properties of undefined (reading 'length')`.
- Root cause: a guest1 component reads `.length` of a property that is absent in the lot DTO the public endpoint returns. Locate with the stack trace in the next phase (likely a `photos` or `documents` array that the public lot payload omits). Related to FB-008.
- Fix: default the array and add a route-level error boundary (FB-008).
- Acceptance: every lot card opens a detail view or a clear not-available message; zero page errors.

### FB-059 — Finance reports "Audit pack" and "Export the pack" throw an exception

- Priority P1. Classification: confirmed defect. [L] (finance_admin, sub_admin, ceo).
- Reproduction: `/#/finance/reports`, press "Audit pack" or "Export the pack": `TypeError: Cannot read properties of null (reading 'replace')`; nothing downloads.
- Root cause: the export builder calls `.replace` on a value that is `null` (probably a missing party firm or invoice number). Confirm in the fix phase.
- Fix: null-safe formatting and a real, tested export (CSV/XLSX). The export must contain values equal to the SQL totals.
- Acceptance: both buttons download a file whose totals match SQL; no console error.

### FB-060 — Dead controls and unsaved profile fields

- Priority P2. Classification: incomplete implementation. [L] click-through (`testing/results/ui-no-effect-buttons.txt`).
- Evidence: on `/profile` every role shows "Add mobile", "Add firm", "Add GSTIN", "Add PAN", "Add alt. mobile", "Add base", "Add contact" and nothing opens; "Copy Bidder ID", "Copy Employee code" show no confirmation; `/settings/notifications` has an unlabeled toggle with no effect; on `/buyermarketplace` "Add to watchlist" produced no visible change in one case; `/home/marketplace` "Reset" and page "1" did nothing; `/seller/create-lot` "Single lot" did nothing. Some "no effect" results are false positives (a tab that is already active); each row in the results file needs a manual yes or no in the fix phase.
- Fix: implement or remove every control; add a test per control.
- Acceptance: every visible control either changes state, navigates, or is absent.

### FB-061 — Inspection assignment is not enforced

- Priority P2. Classification: confirmed defect. [L] (wfB).
- Reproduction: catalogue `cat-8` was assigned to `u-field-1`; field executive `u-field-3` filed inspection reports for its lots and the server accepted them. The Operation Manager account also filed an inspection report.
- Root cause: `inspectionReports` is writable by every staff role that has the lot-writer permission, with no check against `catalogues.assigned_field_exec_id`.
- Fix: server rule: only the assigned field executive may file for that catalogue's lots; managers may waive or approve, not inspect. Record the inspector from the session, not from the client.
- Acceptance: unassigned field executive gets 403; reports carry the real inspector id.

### FB-062 — Publishing a catalogue "now" leaves no EMD window, so no new buyer can fund EMD

- Priority P1 (business decision). Classification: client decision required. [L] (wfC5).
- Evidence: after "publish now", `emd_deadline` equals the publish instant. `fundEmd` returns false for every buyer without an approved exemption.
- Decision needed (doc 05): disallow "publish now" unless an EMD window of at least N hours remains, or define an immediate-bidding mode where EMD is mandatory beforehand.
- Acceptance: the chosen rule is enforced on the server and shown in the UI.

### FB-063 — A leading bidder can outbid themselves

- Priority P3. Classification: confirmed behaviour. [L] (wfD2 step D7: `u-buyer-1` raised from 30,000 to 30,500 while already leading).
- Fix: reject a bid from the current leader unless it is an increase of the maximum on an auto-bid. Client decision on whether it is allowed.
- Acceptance: leader's manual bid returns 409 with a clear message, or the rule is documented as allowed.

### FB-064 — Buyer payment is confirmed without evidence and the order carries zero GST and TCS

- Priority P1. Classification: confirmed defect. [L] (wfF).
- Evidence: Finance pressed confirm with the reference "QA-REF"; the order moved to `dd_issued` with `paid_amount` equal to the full material value, `gst_amount` 0 and `tcs_amount` 0. No bank-statement line was matched and no deposit claim existed.
- Root cause: `planConfirmBuyerPayment` accepts any reference string and sets the full due amount; tax columns on `delivery_orders` are created as 0 by the scheduler and never filled.
- Fix: payment confirmation must reference a verified `deposit_claims` row or a matched `bank_statement_lines` row, record partial payments, and compute tax columns at order creation from the tax rules (FB-017). Second-signature thresholds already exist in `financeConfig` and must be enforced on the server.
- Acceptance: confirmation without a matched bank line is refused; partial payments leave the order in `part_paid`; tax columns are non-zero where tax applies.

### FB-065 — Staff screens do not refresh when other roles act; stale data leads to wrong blocking messages

- Priority P2. Classification: incomplete implementation. [L] (wfB/wfC).
- Evidence: after the Operation Manager approved five lots, the Auction Manager's open session still reported "5 lots still need approval" until a full page reload. After the CEO signed, the CEO's own session was fine but others never saw it (FB-051).
- Fix: refetch on route change and on a lightweight server event (SSE `entity.changed` carrying entity name and id) so open sessions update; keep optimistic writes only for the actor.
- Acceptance: a change by one role is visible to another role within 5 seconds without reload, covered by an E2E with two browsers.

### FB-066 — Staff API payloads are 2.2 to 2.4 MB per load; the JS bundle is 5.7 MB

- Priority P2. Classification: performance. [L] (`testing/perf.mjs`).
- Evidence: `/api/finance` 2,403,296 bytes, `/api/auction` 2,212,462 bytes, `/api/home` 148,803 bytes; p50 latency 298 ms for finance under 4 concurrent callers; the built `dist/assets` total is 5.7 MB.
- Fix: paginate and filter lists server-side (open work first, closed history on demand), add `ETag` and gzip/br, code-split pages. Targets: staff initial payload under 300 KB, main bundle under 1 MB gzip.
- Acceptance: measured payloads meet the targets; the dashboards still equal SQL.

### FB-067 — Accessibility and responsive gaps

- Priority P2. Classification: confirmed defect. [L] (`testing/resp.mjs`, results in `testing/results/responsive-a11y.json`, 60 viewport checks).
- Evidence: horizontal overflow at 375 px on the four buyer pages (page width 442 px) and on `/auction/schedule` (452 px); 70 interactive elements without an accessible name on the buyer dashboard and 4 on seller create-lot; an unlabeled input on nearly every page; the public catalogue detail page has no `<h1>` and no `<main>` (it is the FB-008 blank page); `lang="en"` is correct.
- Fix: label controls (`aria-label`), fix the buyer layout width at 375 px, ensure one `h1` per page and a `main` landmark; add an automated check (axe-core in Playwright) to the local test suite.
- Acceptance: no overflow at 375, 768 and 1280 for the listed pages; zero unnamed controls on the checked pages; axe critical violations equal zero.

## Part 3 — Verified working (regression list, nothing here may break)

Concurrent bid serialization and minimum-next-bid rule (409 with the exact minimum); anti-snipe extension; automatic scheduler close (sold at or above reserve, subject-to-approval below reserve, unsold when no bid); delivery order creation on sale; CEO sign-off request, decision and persistence; role-based denial on `/api/mutate` entities (buyer cannot write lots); token rotation and login limiter; upload validation; Super Admin screens render without console errors (15 routes, 25 controls). Server-side rate limit blocks request storms (and, through FB-054, hits legitimate users, which is what must be fixed, not the limiter).

## Part 4 — Defects found by the independent second pass (Appendix D) — FB-068 to FB-073

The file name keeps the original range; this part extends it to FB-073. Evidence is in `appendices/D — Second Pass Verification.md` (local stack only; all test records were removed and side effects reverted).

### FB-068 — CEO approvals can be forged by Finance, Auction Manager, Operation Manager and Sub-Admin

- Priority P0. Classification: security vulnerability. [L] second pass.
- Reproduction: `POST /api/mutate` with entity `ceoApprovals`, `status: 'approved'`, `decidedBy: <CEO id>` returned 200 for Finance and for the Auction Manager. This defeats every CEO threshold (catalogue publish at ₹50,00,000, refunds from ₹2,50,000, forfeitures from ₹1,50,000, fee changes, bans).
- Root cause: `ceoApprovals.writableBy` in `server/src/api/entities.mjs` (~line 213) includes the requesting roles, and `server/src/api/policy.mjs` has no rule on the `status`, `decided_by` or `decided_at` fields.
- Fix: requesters may INSERT only with `status='pending'` and `requested_by = session user`; only `ceo` (or a valid active delegate, see FB-050) and `super_admin` may update `status`, `decided_by`, `decided_at`, `decision_note`; the server sets `decided_by` and `decided_at` itself and writes the audit row; reject `decided_by` supplied by the client; enforce `decided_by != requested_by`. Consumers of an approval (publish, refund, forfeiture) must check the approval row on the server, not only in the client.
- Dependencies: FB-028 (maker-checker), FB-050, FB-051.
- Security/financial: bypasses the main internal control on money and publishing.
- Acceptance: Finance, Auction Manager, Exec Manager and Sub-Admin cannot set `status` to anything but `pending`; a forged `decidedBy` is ignored; the CEO and a valid delegate can approve; threshold-gated actions fail without a genuine approval.
- Tests: integration role × field matrix on `ceoApprovals`; E2E publish with forged approval refused.

### FB-069 — A buyer can rewrite the financial fields of their own delivery order

- Priority P1 (P0 once payment is real). Classification: security vulnerability. [L] second pass; extends FB-022.
- Reproduction: a buyer upserted their own delivery order with `h1Rate: 1`, `materialValue: 1`, `gstAmount: 0` and `liftingBy` 400 days ahead; 200 and persisted (stage and paid amount are stripped).
- Root cause: `STAFF_ONLY_FIELDS.deliveryOrders` in `policy.mjs` lists only `stage`, `paid_amount`, `dd_id` and the weighment fields. Rate, quantity, value, tax and the lifting deadline are customer-writable on an existing row.
- Fix: customers may write only the lifting checklist and their own weighment confirmation requests; every other column is read-only for customers; order rows are created only by the scheduler. Covered by phase P3 item 3 of doc 08.
- Acceptance: the same request leaves the order unchanged; the lifting checklist still saves.

### FB-070 — Staff can forge bids and the leading bidder directly through the generic write path

- Priority P1. Classification: security vulnerability. [L] second pass.
- Reproduction: an Auction Manager inserted a `bids` row and set `currentRate`, `leadingBidderId` and `bidCount` on a lot through `POST /api/mutate`, bypassing `placeBid`.
- Root cause: `bids` and `lots` are in the generic writable set for staff with no server recompute; `bids` is append-only for updates but not for inserts.
- Fix: `bids` insert through `/api/mutate` is refused for everyone (`/api/bids` is the only writer, and void is a status update by staff only through the approved void workflow); `lots.current_rate`, `leading_bidder_id`, `bid_count`, `result_h1_rate` are server-owned columns (STAFF_ONLY is not enough: no role may write them through mutate). This is consistent with the approved `placeBid` scope.
- Acceptance: mutate with those columns or a bid insert returns 403 for every role; R1 bidding tests unchanged.

### FB-071 — A seller can reassign their own lot to another seller

- Priority P1. Classification: security vulnerability. [L] second pass.
- Reproduction: owner update with `sellerId` set to a different seller returned 200.
- Root cause: ownership is checked against the stored row, but the owner column itself is not pinned on update (`policy.mjs`, update branch of step 3).
- Fix: on update by a customer, the ownership column in the payload must equal the stored owner or be dropped; reassignments by staff are explicit, audited actions.
- Acceptance: the same request leaves `seller_id` unchanged for every customer-owned entity (apply to all entries in `OWNERSHIP`).

### FB-072 — Field Executive can list KYC upload metadata

- Priority P3. [L] second pass. `listUploads` in `server/src/api/uploads.mjs` uses `isStaff` rather than a back-office check; file reads are correctly 404. Fix: restrict KYC listing to back-office roles. Acceptance: field_exec gets an empty list for `entityType=user`.

### FB-073 — Login timing reveals which accounts exist

- Priority P3. [L] second pass: about 110 ms for an existing user versus 50 ms for a missing one. Fix: always run one hash verification (dummy hash for unknown users) and equalise the locked-account path (see FB-033). Acceptance: the timing difference between known and unknown identifiers is below measurement noise over 200 samples.

## Corrections from the second pass

- FB-003: the free-EMD route is `POST /api/selections` with `emdFundedLotIds`; `/api/wallets` and `/api/wallet/credit` correctly return 403 for a buyer. The money minting happens in the scheduler: a lot marked `emd_funded=1` for free, when closed unsold, gets an `emd_release` ledger row and a wallet credit with no matching lock (wallet 1,650,000 became 1,700,000). The fix in doc 08 phase P4 (holds table, release only against a held amount) covers it.
- FB-001: delivery orders were created for the seller, finance, CEO and unfunded-buyer winners (four orders at ₹11,000 plus ₹1,980 GST in the test); a `bidderId` in the body is ignored because the token wins.
- FB-012: upload sniffing checks only the first three bytes (an HTML body with a JPEG prefix is accepted; it is served as an attachment with a sandbox CSP and `nosniff`, so the browser risk is mitigated). Strengthen the sniffing when ownership is fixed.
- FB-052: Finance and CEO endpoints return `reserveRate` for 0 of 1,297 lots; `/api/exec` returns it for all (so Operations sees reserve, which is intended).
- FB-055: the server also accepts a string or `null` for `financeConfig`.
- FB-029: the outbid event reaches only the outbid user's open stream; no persisted row.
- FB-066: `/api/sub` is 3.8 MB, `/api/exec` 2.6 MB.
