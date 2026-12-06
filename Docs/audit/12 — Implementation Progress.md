# 12 — Implementation Progress Tracker

Last updated: 2026-12-06, at the owner's instruction to pause. Branch: `shafwan_prototype6` only. Nothing has been merged, deployed or pushed anywhere else. No CI/CD file was touched, no pull request was opened, no live system or live database was touched.

## State at pause

Work is **paused by the owner** (instruction received mid-session). Nothing is running except what is listed under "Local processes". The last action before the pause was fixing two timing assumptions in a new frontend test file; those two tests were failing at the moment of the pause (see "Known failing").

One preservation commit was made at the pause. It contains verified work (server) and unverified work in progress (frontend). The unverified part is labelled below and must not be counted as done.

## Numbers

| Measure | Value |
|---|---|
| Confirmed defects (audit) | 73 (FB-001 to FB-073) |
| Fixed and verified (automated tests green) | 31 (listed below) |
| Implemented, awaiting verification | 9 |
| Pending, decision-independent | 22 |
| Blocked by client decisions (enable step only) | 6 (FB-015, 062, 063, 029, 017, 048/049) |
| New defects found during implementation | 0 recorded yet (one subagent report, see below, lost at pause) |
| Server integration suite | 163 passed, 0 failed (local MySQL on 3306, disposable) |
| Frontend unit tests | 415 passed, 0 failed before this session's frontend edits (re-run needed) |
| Frontend build | `tsc -b` and `npm run build` passed at commit 500656d; `tsc -b` passed after the persistence edits; `npm run build` not re-run |
| Database migrations | 013 (indexes) and 014 (EMD holds, ledger idempotency) written and applied to the local test database only. 015 and 016 not written. Nothing applied to any shared or live database |

## Fixed and verified (tests pass)

Server write policy and money (server tests in `server/tests/integration`, 163 passing):

- FB-001 bid eligibility (role, self-bid, KYC, status, standing, EMD hold) and award-time revalidation in the scheduler. `bidding.eligibility.test.mjs`, `emd.ledger.test.mjs`
- FB-003 free EMD: `emd_holds` table is the source of truth, `saveSelection` ignores client funded flags, `saveWallet` ignores client balances, scheduler releases only held amounts. `emd.ledger.test.mjs`
- FB-014 rate validation (400 `invalid_rate`)
- FB-035 wallet credit: idempotency key, approved deposit claim required, ceiling, ledger first
- FB-002 lot and catalogue field locking (server), FB-005 forced initial status, FB-016 audit actor bound to session, FB-021 deletes, FB-022 post-review freezing, FB-024 DB errors mapped without leaking, FB-025 user status saves, FB-027 role escalation, FB-028 maker-checker (above the configured thresholds), FB-050 (server: delegation is writable by the CEO), FB-055 settings schema and merge, FB-061 inspector assignment, FB-068 CEO approvals, FB-069 buyer cannot rewrite order money, FB-070 no forged bids or leaders, FB-071 seller cannot reassign a lot. `policy.matrix.test.mjs`, `errors.test.mjs`
- FB-012 and FB-072 upload targets, ownership, structural content checks, evidence not deletable by the uploader. `uploads.policy.test.mjs`
- FB-011 and FB-020 public bootstrap and buyer endpoint mask bidders, sealed tenders hide rate, count and leader (server side). `hydration.test.mjs`
- FB-051 server side: Auction and Operations payloads now carry `ceoApprovals`; publishing above the CEO threshold needs an approved approval row on the server. `hydration.test.mjs`, `policy.matrix.test.mjs`
- FB-052 server side: Finance, CEO and Sub/Super Admin payloads carry `reserveRate` for closed lots (sold, sta, unsold) and `null` for open lots. `hydration.test.mjs`
- FB-004 server half: customer batches with a claim, audit row and staff notification succeed; notifications for the wrong recipients are dropped, not fatal
- FB-057 build error (`ui.tsx` Textarea typing). The two failing frontend tests were stale demo-user ids after commit 0bf8316, now corrected

## Committed by the paused subagent (its own verification not independently checked)

Commits `903c04b` (FB-008, FB-058: catalogue detail crash, error boundaries), `877b6c1` (FB-059: audit pack null-safety, real CSV), `64a89d6` (FB-056: mojibake). These commits passed the subagent's own `tsc` and `vitest` runs as it reported, but the lead has not re-run them. Treat as "implemented, awaiting verification".

## Implemented, awaiting verification

- FB-008, FB-058, FB-059, FB-056 (above, subagent commits)
- FB-036 / FB-054 client persistence: `src/api/persistCore.ts` (error classification, back-off, rollback, server-owned slices) and `src/api/persist.ts` rewritten; bids are never posted by clients; refused changes are undone and reported with a toast; transient failures retry with back-off. New file `tests/store/persist.test.ts`: 10 of 12 tests pass, 2 fail (see below)
- FB-044 / FB-045 hydration: server returns notifications for every role and the seller's disputes, payout accounts, withdrawals, refunds and wallet; client hooks merge them via `src/api/hydrateExtras.ts`. `tsc` passes; no test yet
- FB-051 client side: hooks now hydrate `ceoApprovals` through `extrasUpdate` (same untested state)
- Sealed-tender stream event handling in `useLiveStream.ts`
- `Idempotency-Key` on the EMD funding request (`client.ts`, `persist.ts`)

## Uncommitted-before-pause work of the stopped subagent (unverified, mid-task)

The subagent was stopped part way through FB-060 and FB-067. Its edits are in the preservation commit and are **unreviewed**: changes in `guest1/` (AuctionCard, CatalogueDetail, Marketplace, pages.css), `components/domain.tsx`, `ui.tsx`, `layout/Chrome.tsx`, several pages (AuctionDetail, NotificationPrefs, admin/Finance, auction/Schedule, buyer/Dashboard, cms/Sections, finance/Reconciliation, profile/kit, seller/CreateLot, shared/finance, sub/OpsConsole), `src/lib/clipboard.ts`, two new tests (`tests/ui/a11yPrimitives.test.ts`, edits to `tests/ui/catalogueDetail.test.ts`), `package.json` and `package-lock.json` (an accessibility test dependency was probably added), and under `Docs/audit/testing`: `axe.mjs`, `results/axe-before.json`, `results/ui-no-effect-classified.md` (partial classification of the 214 "no effect" controls). Its final report was lost when it was stopped. Next step for this block: run `tsc -b`, `vitest`, review the diff file by file, then keep or revert each file.

## Known failing at the pause

- `tests/store/persist.test.ts`: "a refusal (403) is undone on screen..." and "a server error (500) is retried with back-off...". Cause under investigation: the test double must raise the same `ApiError` class the module under test imports (fixed in the last edit, not yet confirmed green), and the second test's timing window was too strict. These are test-code problems found so far, not yet confirmed as such. Re-run `npx vitest run tests/store/persist.test.ts` from a path with an uppercase drive letter (see "Environment notes").

## Deviations from the master plan (decided during implementation, for owner review)

1. An approved `emd_exemption_requests` row does **not** waive EMD at bid time. In `fundEmd` an exemption only reopens the funding window after the deadline; treating it as a waiver would let anyone request one and bid free. Whether some buyers should bid with no EMD is decision D2.
2. Finance and CEO receive the reserve of **closed** lots only. The audit plan said to hide it entirely and send a server-computed commission, but the Finance Commission and CEO screens display reserve and uplift. This keeps the live floor secret and removes the NaN. It changes regression requirement R1 item 9 (updated in test `hydration.test.mjs`); the owner should confirm (D4).
3. FB-028 maker-checker applies at or above the CEO refund and forfeiture thresholds, matching the owner's stated policy that below the threshold one Finance user may raise and decide.
4. FB-004: staff notifications written by a customer's client are accepted only when the batch also carries the record that explains them, only for the roles that handle that record, capped, and text-sanitised. The plan asked for fully server-authored notifications; that remains an improvement (it needs the notification wording moved to the server).
5. FB-055: financeConfig changes are validated, merged and audited (before and after). A CEO sign-off row for every financeConfig change was not added; that is a policy choice not found in the owner's decisions.
6. FB-002: the lot and catalogue status transition graph is only partly enforced (catalogue status never goes backwards, customers cannot set status). A complete graph needs a workflow specification the audit did not have.
7. Changing the old characterization tests: `creditWallet` tests now supply an idempotency key and an approved claim (intentional behaviour change, FB-035).

## Pending, decision-independent (not started)

- P1 remainder: FB-060 (dead profile controls and the 214-control review), FB-067 (responsive overflow and accessibility, axe), FB-043 widget gating, FB-047
- P2 remainder: cross-role freshness (FB-065, server event `entity.changed`), seller and field hydration tests, Playwright two-browser check
- P3 remainder: users profile editing in the UI paths; Sub/Super split checks in the UI
- P4 remainder: `Idempotency-Key` on bid requests, `/api/bids` returning the authoritative lot to all callers (done), forfeiture and winner-EMD handling (needs D2), `/api/selections` route role check
- P5 identity: FB-006, FB-007, FB-009, FB-018, FB-023, FB-031, FB-033, FB-038, FB-073, migration 015
- P6 finance: FB-053, FB-064, FB-017 (build only), migration 016, server-authoritative invoices and numbering
- P7: FB-010, FB-013, FB-019, FB-026, FB-030, FB-032, FB-034, FB-040 (server rule added; client untested), FB-041, FB-042, FB-046 (`npm audit fix`), FB-066
- P8: independent second pass, workflow A to G rerun, route crawl, responsive and axe rerun, client demo data

## Blocked by client decisions (D1 to D10, doc 11)

FB-015 (D1), FB-062 (D6), FB-063 and FB-029 (D5), FB-017 enable and FB-053 tax values (D3), FB-048 and FB-049 (D2, D9, D10), provider choice for FB-007 (D7), demo access for FB-006 (D8). None of these has been answered yet.

## Remaining client-demonstration blockers

FB-008/058/059/056 re-verification, FB-036/054 verification in the browser, FB-052 and FB-051 client verification, FB-050 client verification (delegation button), FB-006 demo-login decision, sign-in page wording (D9), a rehearsed run with zero 4xx on write calls.

## Remaining production-launch blockers

Everything in doc 08 section 8.3, plus identity and registration (P5), invoicing and tax (P6), the independent second pass (P8), tested backups, monitoring, DPDP notices, CA and counsel sign-off.

## Local processes at the pause

Local MySQL instances (user processes, not services): the integration-test instance on 127.0.0.1:3306 and the audit instance on 3399 (stopped earlier in the session, may be restarted by the steps below). They are shut down at the pause. No API server, Vite server or test browser is intentionally left running.

## Environment notes for resuming

- Windows quirk: run vitest from a shell whose working directory uses an **uppercase drive letter** (`cd "S:/FamySys/..."`). With lowercase `s:` every suite fails with "Cannot read properties of undefined (reading 'config')".
- Files in `server/src` use CRLF line endings; edit them with an EOL-preserving tool.
- Start the integration-test MySQL: `mysqld --datadir=<scratchpad>/mysql-test/data --port=3306 --bind-address=127.0.0.1 --mysqlx=OFF` (data directory is in the session scratchpad and may be cleared by a reboot; recreate with `mysqld --initialize-insecure`, create the database and the test user from `server/.env.test`, then `ENV_FILE=.env.test node scripts/migrate.mjs`). Run the suite with `npm run test:integration` in `server/`.
- The Windows MySQL80 service cannot be started without administrator rights; a user-level `mysqld` is used instead.
- Audit stack: MySQL on 3399, API on 4100 (`ENV_FILE=.env.audit node src/server.mjs`), Vite on 5173 with `VITE_API_URL=http://localhost:4100` (see doc 08 section 9).

## Exact next steps when the owner says resume

1. Restart the test MySQL, run `npm run test:integration` in `server/` (expect 163 passing) and `npx tsc -b`, `npx vitest run` from an uppercase-drive path in `prototype_v2/ferrobid`.
2. Finish `tests/store/persist.test.ts` (two tests), then run the full vitest suite.
3. Review the unverified subagent changes file by file (`git diff HEAD~1` for the preservation commit); keep what passes `tsc`, `vitest` and `npm run build`; revert or redo the rest.
4. Run `npm run build`, then a Playwright pass of Auction, Exec, Finance, CEO, Buyer and Seller screens against the local stack to verify FB-051, FB-052, FB-044, FB-045, FB-036, FB-054.
5. Continue with P5 (identity, migration 015), then P6 (finance, migration 016), then P7 and P8, updating this tracker and docs 04, 08 and 10 after each phase.
6. Ask the owner for decisions D1 to D10 again if still unanswered when the decision-dependent work is reached.

## Resume log

### 2026-12-06 — resumed by the owner

- Local test MySQL restarted on 3306. Server integration suite: 163 passed, 0 failed.
- `npx tsc -b`: clean. `npx vitest run`: 29 files; the only failures were the two timing/toast assertions in `tests/store/persist.test.ts`. Both were test-code faults (the toast dismisses itself after 4.2 s and the test checked after 60 s; the back-off jitter made the timing window random). Fixed by checking the toast immediately and pinning jitter. `persist.test.ts` now 12 of 12.
- `npm run build`: passes.
- Still unverified: the stopped subagent's UI and accessibility edits (review next), Playwright checks of FB-051/052/044/045/036/054.

### 2026-12-06 — phase P5 (identity) implemented and verified

Fixed and verified (server tests: 221 of 221 passing; frontend 464 passing; build and bundle check clean; real browser run against the local stack):

- FB-007 registration with an e-mailed one-time code (`POST /api/auth/register`, `/verify-otp`, `/resend-otp`). Accounts are created `pending`, become `active` after the code; five wrong codes lock the challenge; duplicates of e-mail, mobile and GSTIN are refused; an unverified seller cannot list lots (`seller_not_verified`). The delivery provider is a seam (`server/src/notify/provider.mjs`): `console` in development, `memory` in tests, and `none` (registration closed, 503) in production until decision D7 picks a provider.
- FB-038 forgot password and reset by e-mailed code (`/forgot`, `/recover`); change password calls the real endpoint; the break-glass account is not recoverable by e-mail.
- FB-018 access tokens carry a session-family claim and stop working when the session is revoked; staff tokens live 5 minutes.
- FB-023 a session flagged `must_change_password` can reach only password change, me, logout and refresh. The sign-in page shows a forced-change form, also after a reload.
- FB-031 impersonation needs a stated reason (audit row, notification to the account holder), keeps its flag through refresh, cannot stack, and is refused on money routes and on money entities in `/api/mutate`.
- FB-033 lockout is per (account, address) with stepped waits, never hard-locks staff, and treats unknown accounts identically; a per-address ceiling remains.
- FB-073 unknown, suspended and locked paths do the same password work.
- FB-009 GSTIN (shape, state code, check character), PAN and IFSC validation on both client and server; KYC submission requires GSTIN, matching PAN, three uploaded documents (GST, PAN, cheque) and a GSTIN not held by another pending or verified account; the wizard uploads real files and registers the bank account; the Sub-Admin review panel lists the documents and can open them.
- FB-006 demo credentials moved to `src/store/demoAccess.ts`, compiled out unless `VITE_DEMO=1` (or the test runner); `npm run check:bundle` fails if the shared password, the break-glass pair or the demo panel text appear in a bundle. Confirmed both ways (production clean, demo build flagged). Rotating the passwords on any live system is not done and is not in scope for this branch work.

New defects found during this phase (all fixed in the same change unless noted):

- FB-074 a freshly registered account rendered the literal text "null" for its city on the buyer dashboard (pages now join only what exists; registration stores an empty city).
- FB-075 the Sub-Admin seller-verification screen offered Verify and Reject but its review panel (details and documents) could not be opened, so a seller could be verified without anyone seeing a document. A Review button now opens it.
- FB-076 password rules drifted: three screens told the user 8 characters while the server required 12. All now use the server rule (`src/lib/validators.ts`).

Deviation to note: the paid subscription funnel (`Subscribe`, `Onboarding`) still shows a simulated payment (decision D9, FB-039). Its final step now creates a real pending account and hands off to the e-mail code screen instead of fabricating a local session.

Browser evidence: `Docs/audit/testing/p5.mjs` (register, wrong code, right code, recovery) and `p5b.mjs` (seller KYC wizard with real uploads, Sub-Admin document view, impersonation with a reason, money route blocked, temporary password forcing a change). Both pass against the local audit stack.

Counts now: fixed and verified 41 (31 earlier + FB-006, 007, 009, 018, 023, 031, 033, 038, 073 and the three new ones, FB-008/056/057/058/059 re-verified by the full suites); new defects recorded 3 (FB-074 to FB-076).
