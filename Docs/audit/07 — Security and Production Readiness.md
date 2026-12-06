# 07 — Security and Production Readiness

Second version, 2026-12-06. Non-destructive checks ran against the live demo; intrusive checks ran only on the isolated local stack (disposable MySQL, local API and UI). No readiness percentage is claimed; readiness is the list of open items below.

## Results by area

| Area | Result | Defects |
|---|---|---|
| Authentication | Token rotation with reuse detection, generic errors, forged and `none`-algorithm JWTs rejected. The live login limiter returned 429 after 10 failures, so production mode is on. Account lockout can be triggered by anyone against any account | FB-033 |
| Session | Access token remains valid after logout until expiry (15 minutes); no session-id claim | FB-018 |
| Password and recovery | Change password and forgot password are client-only; `must_change_password` not enforced | FB-038, FB-023 |
| Registration and OTP | Client-only; any OTP accepted | FB-007 |
| RBAC at the API | 19 endpoints × 9 principals match the intended matrix | none |
| Privilege escalation | A Sub-Admin can set any user, himself included, to `super_admin` (reproduced locally) | FB-027 |
| Object-level authorization | `/api/buyer/:id`, `/api/seller/:id` refuse non-owners. Customer ownership is enforced on insert and update, but customers can delete their own financial records, edit financial fields after review, and attach uploads to other sellers' lots | FB-021, FB-022, FB-012 |
| Mass assignment | `lots`, `catalogues` fields not locked by status; `emdFundedLotIds` and wallet balances accepted from clients | FB-002, FB-003 |
| Approvals | CEO approvals can be forged by Finance, Auction, Operations and Sub-Admin (second pass) | FB-068 |
| Staff forgery | Staff can insert bids and set the lot leader through mutate; a seller can reassign their lot; a buyer can rewrite own order amounts | FB-070, FB-071, FB-069 |
| Audit trail | Any role can write `auditEvents` with any actor (forgery reproduced locally) | FB-016 |
| Money | `POST /api/wallet/credit` has no idempotency key or cap; wallet writes are absolute and non-atomic | FB-035, FB-003 |
| Maker-checker | Not enforced on the server | FB-028 |
| Settings | `financeConfig` accepts any JSON; one partial write breaks dashboards and thresholds (reproduced locally) | FB-055 |
| Input validation | Bid rate (1e15 → 500, null → 0); `/api/mutate` has no per-field validation; DB error codes are echoed (`ER_DUP_ENTRY` with key name seen) | FB-014, FB-024 |
| Injection | Parameterized queries; identifiers come from a static registry. Array parameters can produce 500 | FB-024 |
| XSS and CSRF | Tokens are bearer headers (no cookies), React escapes by default; stored free text was not exercised end to end because customer writes fail (FB-004). Re-test after P3 | re-test |
| CORS and headers | API headers good; HTML host lacks HSTS and CSP; API responses lack `Cache-Control: no-store` | FB-013, FB-034 |
| Secrets in the client | Shared demo password, break-glass credentials and one-click role login ship in the bundle | FB-006 |
| Information disclosure | `/api/home` returns every user name and firm; leader identity and tender data leak to anonymous SSE | FB-011, FB-020 |
| SSE | Browsers cannot authenticate the stream; private events never delivered; unauthenticated per-IP connection exhaustion reproduced locally | FB-032 |
| Rate limiting | Global limiter 600 per minute per user; works, but the client retry storm after a rejected write drives legitimate users into it | FB-054, FB-036 |
| File upload | Content sniffing and size limits good | FB-012 |
| Payments | No gateway; wallet "top-up" is fake; card/UPI/CVV fields exist in a fake subscription funnel | FB-037, FB-039 |
| Dependencies | `npm audit --omit=dev`: server 3 (1 critical `proxy-addr`, 1 high `body-parser`, 1 moderate `qs`); frontend 4 high (`react-router`, `react-router-dom`, `d3-color`, `source-map-js`). Output in `testing/results/` | FB-046 |
| Tests | Frontend vitest: 413 passed, 2 failed, 8 skipped. Server integration suite not run (needs a MySQL on 127.0.0.1:3306 with the test user; see doc 08 phase P0) | FB-046 |
| Build | `npm run build` fails at `tsc` (`src/pages/cms/Blocks.tsx:547`) | FB-057 |
| Performance | Local: `/api/home` p50 65 ms, p95 113 ms at concurrency 10; `/api/buyer` p50 34 ms; `/api/finance` 2.4 MB per load, p50 298 ms; `/api/auction` 2.2 MB; frontend bundle 5.7 MB | FB-066 |
| Accessibility and responsive | Overflow at 375 px on four buyer pages and `/auction/schedule`; 70 unnamed controls on the buyer dashboard; unlabeled inputs on almost every page | FB-067 |
| Backups and recovery, monitoring | Not accessible from this environment; required before launch | launch gate |
| CI/CD | Out of scope by owner instruction until requested | none |

## What worked well (keep)

Bid serialization and minimum-next-bid rules, anti-snipe, scheduler closure and order creation, role-gated routes, refresh-token rotation and reuse detection, login limiter in production mode, upload validation, generic 500 messages with request ids on unexpected errors, parameterized SQL.

## Production blockers

1. Auction integrity: FB-001, FB-002, FB-003, FB-014, FB-035.
2. Persistence and notification fan-out: FB-004, FB-005, FB-036, FB-054.
3. Identity: FB-006, FB-007, FB-009, FB-027, FB-038.
4. Policy gaps: FB-016, FB-021, FB-022, FB-028, FB-050, FB-051, FB-055.
5. Finance correctness: FB-017, FB-052, FB-053, FB-064; legal and tax confirmation (Appendix C).
6. Disclosure and hardening: FB-011, FB-013, FB-020, FB-032, FB-046.
7. Operations: automated DB backups with a tested restore, error tracking, uptime and scheduler health (surface `job_runs` in `/api/health`), separate staging and production databases (the README notes a shared dev MySQL with a 150-connection cap), CERT-In six-hour incident procedure, real OTP/e-mail/SMS with DLT templates.

## Launch criteria (evidence based)

All P0 and P1 defects closed and their regression tests passing locally; a clean second pass of Workflows A to G with two buyers and two sellers; a restore drill; CA-confirmed tax treatment and counsel-reviewed payment structure; DPDP notices live; an external penetration test of the finished build. CI/CD is not part of this audit and will be handled separately when the owner asks.

## Intrusive tests run (local stack only)

Forged audit rows by a customer; Sub-Admin promoting a user to `super_admin`; wallet credit without idempotency and without a cap; wallet overwrite via mutate; SSE connection exhaustion per IP; login lockout; settings overwrite; invoice number collision; request-storm behaviour after a rejected write. Scripts `testing/l1.mjs` to `l6.mjs`, `wfG.mjs`. None of these were run against the live demo.
