# Code review readiness

Scope: the cleanup, structure and security pass done on branch `shafwan_prototype6` after the demo-readiness work (`15 — Demo Readiness Report.md`). Nothing here changes a business rule, an API contract or a route; where behaviour did change on purpose it is listed under "Intentional changes".

## 1. What changed

### Structure (behaviour-preserving)

| Area | Before | After |
|---|---|---|
| `server/src` | ~40 files flat in `src/` plus a 1,000-line `server.mjs` that built the app and held every route | grouped by responsibility: `routes/`, `auth/`, `security/`, `persistence/`, `auction/`, `finance/`, `readmodels/`, `services/`, `cms/`, `jobs/`, `realtime/`, `notify/`, `http/`, `db/`, `config/`, `lib/`. `server.mjs` only listens, starts the scheduler and shuts down; `app.mjs` builds the app |
| Web `src/types.ts` | one file | `src/types/index.ts` (same import path) |
| Web data hooks | `src/api/use*.ts` mixed with the HTTP client | `src/api/hooks/` |
| Repo root | tracked browse log, screenshot, `.DS_Store`, empty lockfile | removed; `.gitignore` covers them |

Verified: the registered route table is identical before and after (method + path + guard), and the 323 integration tests that existed before pass unchanged. Folder names `prototype_v2/ferrobid` and `server`, and every script path used by CI, are unchanged; no CI or workflow file was edited.

Dead code removed (found with a `tsc checkJs` unused-symbol pass and read by hand): unused imports and locals in `scripts/seed-demo.mjs`, `scripts/pool-check.mjs`, `auth/authService.mjs`, `services/uploads.mjs` and two tests. Stale file-path comments (`api/errors.mjs`, `api/auth.mjs`, …) were updated. The doc comment for `placeBid` had drifted onto another function and was moved back.

### Security (intentional fixes, each with a test in `server/tests/integration/security.hardening.test.mjs`)

| # | Weakness | Fix |
|---|---|---|
| 1 | A Sub Admin could issue a temporary password for the CEO and sign in as them | the guard that already protected other administrators now covers the CEO; only a Super Admin (or the person themself) can |
| 2 | Simulated wallet top-up could be switched on in production by a stray `DEMO_MONEY=1` | refused when `NODE_ENV=production` |
| 3 | `NODE_ENV` was read from the env file, so a file could relax production behaviour | read from the real process environment first |
| 4 | An approved approval could be re-pointed (kind, target, amount) by any role that can write the row | the request fields are dropped once a decision exists |
| 5 | Two-person rule could be skipped by inserting a forfeiture already "applied" | maker-checker also runs on insert |
| 6 | An impersonated session could set an auto-bid, forfeiture or CEO approval | added to the impersonation block-list |
| 7 | Upload bodies were buffered before the caller was authenticated | session required before the raw body is read; body limits per route |
| 8 | `entity: "constructor"` and similar reached object internals | own-property lookups only |
| 9 | One address could take every live-stream slot | 60 per address |
| 10 | Bid `type` came from the client | `/api/bids` records `manual` |
| 11 | CSV exports could carry spreadsheet formulas | cells starting `= + - @ tab CR` are prefixed with `'` |

### Features completed

* **Inspection photos.** The field form now uploads real JPEG/PNG/WebP files (15 MB each, four slots) through the existing uploads API (kind `inspection`, owner-checked, magic-byte sniffed). The CEO/Operation Manager review screen lists them. Previously the capture was simulated.
* **Payout window on the server.** A withdrawal request created outside the configured IST window is refused with `outside_withdrawal_window`, matching what the web app already did. With no window configured nothing is enforced. While doing this a defect was found and fixed: saving the window through the settings endpoint silently dropped its `days`, leaving a window that could never be open (or crashed readers). `days` is now validated (weekday numbers 0–6) and stored.
* **Unverified company details removed.** The legal page and footers no longer name a company, grievance officer or address that nobody had confirmed; they point to the in-app grievance form and data-request flow. The public contact settings (`publicContact`) remain the place for an administrator to enter verified details.

### Documentation

Root `README.md`, `Docs/README.md`, `Docs/architecture/{overview,auction-and-money,database}.md`, `Docs/audit/README.md`, `server/README.md` and the web app README/ARCHITECTURE were written or updated to match the code as it is now. No audit document was deleted or renamed.

## 2. Decisions and deliberate non-changes

* **CEO ban of a user: not implemented.** The approved permission model (`Docs/specs`) does not give the CEO authority to edit users; adding it would widen a role's power without a decision. It stays a documented limit.
* **Eight skipped frontend tests: kept.** Each is marked `BEFORE Phase 22` or `BEFORE Phase 28c` and records the behaviour of a bug as it was before the refactor phases fixed it (for example an action accepting a call from a buyer with no role check, or differently-cased emails creating duplicate accounts). They are skipped because the bug no longer exists; the fixed behaviour is asserted elsewhere. Re-enabling them would fail by design, and deleting them would lose the record of what was fixed.
* **Foreign keys.** Several newer tables (`invoices`, `emd_forfeitures`, `refund_requests`, `ceo_approvals`, `inspection_reports`, `uploads`) have no FK constraints. Adding them needs an orphan check on the real database, so it was not shipped blind. No migration was added in this pass.
* **Unreferenced images in `public/`** (about 45 files) are kept: CMS content in a live database may refer to them by path and that cannot be checked from here.
* **Permanent exclusions** from `CLAUDE.md` (server-authoritative bidding/EMD logic, scheduler engine, session slice, `guest1/`, schema) were not refactored; only comments, a doc-comment move and the listed security fixes touch the server-side bidding and policy modules.

## 3. Known issues not changed

* Impersonation sessions get the normal refresh lifetime (30 days). A shorter, fixed lifetime would be safer.
* Rate limiting and the live-stream cap are per process; behind several instances they need a shared store.
* The refresh token is kept in browser storage, so a cross-site-scripting bug would expose it. The web app does not use `dangerouslySetInnerHTML` anywhere; the API sends a strict `default-src 'none'` policy, but the HTML host of the single-page app must set its own Content-Security-Policy (not part of this repository).
* The web app keeps a full copy of the business rules; the server re-checks money and permissions, not every derived rule.
* Email/SMS delivery is not connected to a provider.
* Production operations (backups, monitoring, staging database, secret rotation) are outside this repository.

## 4. Verification

Run on the local isolated stack only (test MySQL, never the live site):

| Check | Result |
|---|---|
| `tsc -b` (web) | clean |
| `vitest run` (web) | 535 passed, 8 skipped (one new test: CSV formula guard) |
| `npm run build`, `npm run check:bundle` | build succeeds (chunk-size warning only); bundle check clean |
| `npm run test:integration` (server) | 333/333 (323 existing + 7 security + 3 payout window) |
| Migrations and demo seed | `db:migrate` reports 20 files, 0 new; `seed-demo.mjs` completes on the audit database |
| Smoke test of the new code on a spare port | health/home public; finance, bids and uploads refuse anonymous callers; entity `constructor` rejected; Sub Admin cannot reset the CEO password; buyer sign-in and read model work |
| Route table parity (method + path + guard) | identical before/after the restructure |

Work that was reviewed by reading only, not by an automated test: the wording of the legal page, the layout of the inspection upload form on small screens, and the architecture documents.

## 5. Suggested reading order for the lead developer

1. `README.md` (root) and `Docs/architecture/overview.md` — shape, request flow, roles.
2. `server/src/app.mjs`, `server/src/routes/persistence.routes.mjs`, then `persistence/entities.mjs` → `policy.mjs` → `mutate.mjs` — the generic write path and its permission matrix.
3. `server/src/auction/bidding.mjs`, `autobid.mjs`, `jobs/scheduler.mjs` with `Docs/architecture/auction-and-money.md`.
4. `server/src/finance/tax.mjs`, `invoices.mjs` — money maths.
5. `server/tests/integration/security.hardening.test.mjs` and `policy.matrix.test.mjs` — what is guaranteed.
6. `prototype_v2/ferrobid/ARCHITECTURE.md`, `src/store/`, `src/application/`, `src/api/persist.ts` — the client domain layer and persistence.
7. `Docs/audit/04`, `11`, `13`, `15` — defects, client decisions and what must be switched on for production.
