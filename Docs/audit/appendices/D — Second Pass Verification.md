# D — Second Pass Verification (independent re-test, local stack only)

Scope: local API (4100), UI (5173) and audit MySQL only. No application source was changed. Every claim was reproduced fresh, before reading the defect report. All QA2- records and side effects were reverted afterwards (see end).

## Claim verdicts

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| 1 | Any signed-in user can bid and win; scheduler raises a delivery order | CONFIRMED | POST /api/bids returned 200 for the lot's own seller, finance, CEO and a buyer with no EMD. All four held the lead. After ends_at was set to +20s, all four lots became `sold` and four delivery_orders (`payment_pending`, 11,000 + 1,980 GST) were created, including one for the seller. A body `bidderId` is ignored (token wins). |
| 2 | Seller can mutate reserve, increment, endsAt on a live lot | CONFIRMED | `/api/mutate` lots as the owner: reserve 1100 to 1, increment 50 to 1, endsAt +10 days, all 200 and persisted. `status`/`currentRate` were correctly stripped. Another seller's lot gives 403. |
| 3 | Buyer can fund EMD / mint wallet money via selections, wallets, wallet/credit | PARTIAL | `/api/wallets` and `/api/wallet/credit` give 403 for a buyer. But `/api/selections` with `emdFundedLotIds` set `emd_funded=1` with no debit. When the lot closed unsold the scheduler "released" it: wallet 1,650,000 to 1,700,000 plus an `emd_release` ledger row, with no matching lock. Money was minted. |
| 4 | Customer actions that notify staff fail as a batch (403) and the client retries forever, then 429 | CONFIRMED | API: a batch with one own notification and one for a staff user gives 403 "You can only create records for yourself". UI: a real `submitKyc()` fired 45 failed `/api/mutate` calls in 6 seconds. API replay: 236 x 403 then 429 at attempt 237; a legitimate write was then also 429. Code: `persist.ts flush()` re-queues on any error and re-schedules at 120ms. |
| 5 | Registration and OTP are fake | CONFIRMED | No register/OTP endpoint exists (all 404). `guest1/pages/Auth.jsx handleOtpSubmit` accepts any 6 digits after a timeout and calls `registerAccount`, which creates a client-only user (the code comment says there is no server row). |
| 6 | Invoice amounts client-supplied; duplicate number gives raw 500 | CONFIRMED | Finance posted taxable 5, gst -100000, tcs 777, total 42: 200, stored as sent. A second row with the same number returned 500 `ER_DUP_ENTRY ... uq_invoices_number`. |
| 7 | Partial financeConfig accepted; Finance/CEO dashboards NaN | PARTIAL | Server accepts `{gstPct:18}`, a string and null as financeConfig, with no schema check. `/api/finance` and `/api/ceo` lots have 0 of 1,297 with `reserveRate` (`/api/exec` has all). UI: finance page showed 16 "NaN" strings and CEO page 19 ("₹NaN"). The dashboard breakage from a partial config was not exercised in the UI. |
| 8 | CEO cannot POST ceoDelegation | CONFIRMED | CEO gets 403 "Your role cannot access this"; super_admin gets 200. Route is `requireRole(ADMIN_ROLES)`. |
| 9 | Auto-bids never executed server-side | CONFIRMED | Auto-bid max 5000 saved for buyer A. Buyer B outbid. After 35s the lead stayed with B. No auto-bid code exists in the server or scheduler; only `runProxyBids` in the browser. |
| 10 | Outbid has only an SSE event | CONFIRMED | The outbid event reached only the outbid user's open stream. `notifications` had 0 outbid rows. |
| 11 | ceoApprovals not hydrated for Auction Manager | CONFIRMED | `/api/auction` and `/api/exec` have no `ceoApprovals`; only finance, ceo, sub and admin do. The publish guard in `application/catalogue.ts` needs it. |

## New findings

| Sev | Finding | Repro | Root cause |
|---|---|---|---|
| CRITICAL | CEO approvals can be forged by Finance, Auction Manager, Exec Manager and Sub Admin | `/api/mutate` entity ceoApprovals with `status:'approved', decidedBy:<ceo id>` returned 200 for both finance and auction manager. This defeats the CEO publish and refund thresholds. | entities.mjs `ceoApprovals.writableBy`; policy.mjs has no status/decider field rule |
| HIGH | Audit log forgery by any signed-in user | A buyer upserts `auditEvents` with `actorId` = super admin and any action text: 200, stored | entities.mjs `auditEvents.writableBy:['*']`; policy.mjs has no actor binding |
| HIGH | Buyer can rewrite own delivery order financials | Buyer upserts own DO with `h1Rate:1, materialValue:1, gstAmount:0, liftingBy:+400d`: 200, persisted (stage and paidAmount are stripped) | policy.mjs `STAFF_ONLY_FIELDS.deliveryOrders` omits amounts, rate and lifting_by |
| HIGH | Anonymous bidder de-anonymisation | Unauthenticated `/api/home` returns `leadingBidderId` on 10 live lots plus the full 122-user directory (name, firm, city, bidderId). An anonymous SSE `lot.close` event includes `winnerId`. | dto.mjs `lotDto`; home.mjs users; scheduler.mjs `publish('lot.close')` |
| HIGH | Sub Admin can promote any user (self included) to super_admin | Sub sets a buyer's `role` to super_admin via `/api/mutate`; the buyer's token then got 200 on `/api/admin` within 6s. Reverted. | policy.mjs step 5 allows any admin to set role; no Super-Admin-exclusive rule |
| MEDIUM | Staff can forge bids and lot leader | Auction manager inserted a bid row and set `currentRate`/`leadingBidderId`/`bidCount` directly, bypassing placeBid | entities.mjs `bids`, `lots` writableBy; no server recompute |
| MEDIUM | A seller can reassign their own lot to another seller | Owner update with `sellerId` = another seller: 200. The ownership column is not pinned on update. | policy.mjs step 3 (update branch) |
| MEDIUM | SSE connection exhaustion | One IP opened 500 anonymous streams; the 501st got 503. Connections are not per-IP limited and the 600/min limiter allows it. | bus.mjs `MAX_SUBSCRIBERS`; server.mjs `/api/stream` |
| MEDIUM | Upload attached to any entity | A seller attached a public photo to another seller's lot; it is listed anonymously. Sniffing checks only 3 bytes: an HTML body with a JPEG prefix is accepted (served as an attachment with CSP sandbox and nosniff, so mitigated). | uploads.mjs `storeUpload` has no entity ownership check |
| LOW | Raw DB errors returned | `?limit=-1` on `/api/cms/changes` gives `ER_PARSE_ERROR`; array ids give a SQL syntax error; `/api/mutate` type confusion gives 500 with column names | server.mjs error handler; validate.mjs absent on mutate |
| LOW | Logout does not revoke the access token | `/api/auth/me` returned 200 after logout until it expires (15 min). The refresh token is correctly revoked. | sessions.mjs; the token version is not bumped on logout |
| LOW | Login timing enumerates accounts | 110ms for an existing user vs 50ms for a missing one | auth.mjs login |
| LOW | Field Exec can list KYC upload metadata they cannot read | `/api/uploads?entityType=user&entityId=...` lists 1 KYC file for field_exec (the file read itself is 404) | uploads.mjs `listUploads` uses `isStaff` rather than back office |
| LOW | Unbounded payloads | `/api/sub` 3.8 MB, `/api/exec` 2.6 MB, `/api/auction` 2.2 MB, `/api/finance` 2.4 MB, with 1,297 lots and no pagination | api/*.mjs data loaders |
| INFO | HSTS header absent in app code | Only nosniff, frame-deny, no-referrer, CSP; check the proxy | security/headers.mjs |

## Checked and sound
IDOR on `/api/buyer|seller|field/:id` (returns 404 for other users; only back office may read others); alg:none and tampered JWTs (401); refresh rotation with reuse detection (reuse kills the family); CORS (only the configured origin is echoed, no credentials); SQL and NoSQL injection through query params (parameterised); user mass-assignment of password_hash, token_version, login_email, status (columns are dropped); upload type, size (413 at 16 MB) and filename traversal; non-staff cannot write `users`.

## QA2 records and cleanup
Created: catalogue qa2-cat; lots qa2-lot-1 to qa2-lot-7; their bids and 5 delivery orders; invoice qa2-inv-1; ceo_approvals qa2-ceoappr-1/2; audit_events qa2-aud-1; notifications qa2-n-*; auto_bids, selection_lots and wallet_ledger rows for these lots; 2 uploads (a lot photo and a KYC file). All were deleted afterwards. Side effects reverted: the u-buyer-9 wallet (back to 1,650,000), the financeConfig, withdrawalWindow and ceoDelegation settings, and the u-buyer-9 role (back to buyer). The delivery order count is back to 678. Not reverted: the scheduler's win and release notifications were deleted by text match; login and session rows remain.
