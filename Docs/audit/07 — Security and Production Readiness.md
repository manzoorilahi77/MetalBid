# 07 — Security and Production Readiness

Scope: non-destructive checks against the deployed demo plus source review. Intrusive checks listed at the end were held back. No readiness percentage is claimed.

## What was checked and the outcome

| Area | Result |
|---|---|
| Authentication | Token rotation with reuse detection, generic errors, forged/none-alg JWT rejected. Login rate limit is 10 failures per 15 minutes in production, 200 outside production (confirm `NODE_ENV=production` on the host; the limit was not stress-tested) |
| Session | Access token valid until expiry after logout (FB-018) |
| RBAC at the API | Role endpoints correct for all eight demo roles plus anonymous (171 probes) |
| Object-level authorization | `/api/buyer/:id`, `/api/seller/:id` returned 404 to a user who is not the owner. Cross-user write policy is ownership-based and mostly sound, with gaps: FB-002, FB-003, FB-012, FB-016. A second buyer was not logged in, so buyer-to-buyer isolation was tested only for seller↔buyer |
| Input validation | Bid rate (FB-014); KYC fields (FB-009); upload sniffing good |
| Injection | Parameterized queries observed; SQL-style identifiers returned 401/404, no errors leaked. `applyMutations` builds identifiers from a static entity registry (unknown entities and columns dropped) |
| XSS | Not tested end to end (needs persisted free text, blocked by FB-004). React escapes by default |
| CSRF | Bearer tokens in headers, no cookies for the API; low risk |
| CORS | Foreign origin gets no allow header (good). Methods list lacks PUT/HEAD only |
| Security headers | API good; HTML host lacks HSTS/CSP (FB-013) |
| Secrets in client | FB-006 |
| Information disclosure | FB-011; 500 responses use a generic message with a request id (good) |
| Rate limiting | Global `ratelimit-limit: 600` header seen; per-route limits in code (bids 120/min, mutate 240/min, upload 60/min, password 5/hour) |
| File upload | Good except FB-012 |
| Payment webhook verification | N/A — no gateway integrated |
| Auction manipulation | FB-001, FB-002, FB-003 are launch blockers |
| Admin action auditing | Audit rows are client-authored (FB-016) |
| Dependency vulnerabilities | `npm audit` not run |
| Backups / recovery | Not accessible |

## Production blockers (must fix before real money or real customers)

1. FB-001, FB-002, FB-003 auction integrity.
2. FB-004 persistence of customer actions, FB-005, FB-007 registration, FB-009 KYC.
3. FB-006 demo credentials and quick login removed; all seeded accounts re-keyed.
4. FB-013 headers; FB-011, FB-012, FB-016 hardening.
5. Real email/SMS OTP and password reset.
6. Tax and invoicing rules confirmed (FB-017).
7. Operational: automated DB backups with a tested restore, error tracking, uptime monitoring, health check on the scheduler (not only on the API), CI that runs `npm test`, `tsc`, build and the integration tests, a rollback procedure, separate staging and production databases (the README notes a shared dev MySQL with a 150-connection cap).

## Operational observations

- Health endpoint reports `streams` (SSE count) and DB round trip. It does not report the scheduler's last run. The `job_runs` table exists; surface it.
- The scheduler ran on the live host; a closed lot appeared within the minute after its end time.
- SSE `GET /api/stream` is public and rate-limited under the global limit; check connection limits behind nginx.
- Single Node process, 8-connection pool noted in code comments; capacity for concurrent auction participants not measured and not approved to measure.

## Held back (need written confirmation of intrusive scope)

Forging audit events as another user; self-escalating `users.role`; overwriting wallet balances through `/api/wallets`; Finance crediting wallets without maker-checker; mass assignment on other customers' records; brute-force and rate-limit exhaustion; large-payload and `ops` flooding on `/api/mutate` (MAX_OPS = 2000 per batch); race on EMD funding; SSE connection exhaustion.

## Launch criteria (evidence based)

All P0 and P1 items in doc 04 closed with the regression tests listed there passing in CI; a clean second audit pass of Workflows A–F against a staging copy; a restore drill; confirmed tax treatment from a professional; and a penetration test of the finished build.
