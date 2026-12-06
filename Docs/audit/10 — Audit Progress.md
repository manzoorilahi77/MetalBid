# 10 — Audit Progress

Last updated: 2026-12-06 (end of session 1). Status: IN PROGRESS, first pass complete, second pass not started. The audit is not complete.

## Environment and access

- Live demo: https://ferrobid.famysys.com (authorized for testing by the owner; demo data, preserve existing records).
- Logins: quick-login buttons on `#/home/auth`, or `POST /api/auth/login` with `<role>@gmail.com` (`buy`, `sell`, `field`, `executive`, `auction`, `finance`, `sub`, `ceo`) and the shared demo password in `src/store/constants.ts`. Super Admin: no working credential.
- Tooling used: Node scripts for API probes, Playwright (`channel: 'msedge'`) for UI. Scripts are in the session scratchpad `C:\Users\91807\AppData\Local\Temp\claude\s\249393562919\scratchpad` (`lib.mjs`, `harness.mjs`, `crawl.mjs`, `t1`–`t10.mjs`, `p1`–`p15.mjs`, `mkxlsx.mjs`, `clean.mjs`, `crawl.json`, `matrix.json`). Copy anything worth keeping into the repo.
- The gstack browse binary could not start (Playwright chromium revision mismatch); a download of `chromium_headless_shell-1208` may still be in progress/unused.
- Source: `S:\FamySys\MetalBid`, branch `shafwan_prototype5`. Not modified. New files only under `Docs/audit/` (untracked).

## Completed

- [x] Source inventory: architecture, roles, API list, entities and write policy, scheduler, uploads.
- [x] Route inventory and persona access crawl: 121 routes × 9 personas = 1,089 probes (doc 02 matrix).
- [x] API RBAC matrix: 19 endpoints × 9 principals.
- [x] Auth/session checks; bidding engine checks; scheduler close; uploads; headers/CORS.
- [x] UI flows exercised: login page, public marketplace, public catalogue (crash), registration, seller KYC wizard, seller create-lot gate, buyer deposit claim.
- [x] Documents 01–10 drafted. 19 defects (FB-001 … FB-019).
- [x] QA data cleanup: catalogue, lots (bids cascaded), delivery order, buyer notification, selection row, two uploads removed. Wallet unchanged (₹16,50,000, locked ₹0). Verified `/api/home` shows 0 QA lots/catalogues.

## Not done (next actions, in order)

1. Re-run Workflows A–G through the UI after FB-004/FB-007 are fixed, or on a copy: seller KYC → Sub-Admin approval states; lot → inspection → approval → catalogue → publish; second buyer (log in `buyer2@ferrobid.in` after `npm run db:passwords`).
2. Functional pass over every staff screen (Finance, Exec, Auction, CEO, Sub-Admin, Field): every button, form, filter, table, export. Only route access was checked.
3. Super Admin screens (needs a credential).
4. Responsive (375/768/1280) screenshots and accessibility (keyboard, contrast, labels) for each role's main pages.
5. Staging-only intrusive tests listed in doc 07 (waiting for owner to confirm scope; the instruction message was cut off at "Perform intrusive security,").
6. Confirm the "payments/EMD refund" path: `fundEmd` window rules, scheduler EMD release, forfeiture, refunds, withdrawals.
7. Notifications UI (bell, preferences), SSE outbid event, auto-bid.
8. Karnataka/India compliance verification against official sources (list in doc 05 B).
9. Source audit items not yet read: `auth/sessions.mjs`, `auth/tokens.mjs` (token signing and secret handling), `platform.mjs`, `finance.mjs`, `cms/*`, migrations 004–012 constraints and indexes.
10. Dependency audit (`npm audit`) in both packages; run the existing test suites.
11. Second independent pass over everything above.

## Open questions for the owner

- Confirm intrusive-testing scope (and whether a staging copy exists).
- Are `buyer2@ferrobid.in` / `seller2@ferrobid.in` passwords available?
- Increment rule, EMD policy, tax treatment (doc 05 C).

## Test record identifiers

All QA records used the `QAAUDIT`/`QA-AUDIT` prefix: `cat-QAAUDIT-1`, `lot-QAAUDIT-001`, `lot-QAAUDIT-002`, bids on them, delivery order `do-uQz8rf4Q_CjFq_Ph`, uploads `upl-_JVOr8_79hu1UVVv`, `upl-v6Rv-kAV_4v5jt30` (a third upload on `lot-061` was deleted during the test). All removed. UI attempts that created no server records: registration `qa-audit-buyer@example.com`, KYC `QA-AUDIT Metals Pvt Ltd`, deposit claim `QA-AUDIT-UTR-0001` (all rejected by the server).

## Coverage counts (see doc 03)

Discovered: 121 routes, 9 personas, about 60 API endpoints/entities. Test cases recorded 86: passed 55, failed 28, blocked 3. Route probes 1,089: rendered 264, redirected 654, blank 171 (cascade of FB-008). Defects 19: P0 4 (FB-001/002/003/004), P1 6 (FB-005 … FB-010 with FB-006 also launch P0), P2 6, P3 2, plus 1 unverified (FB-016) counted under P2.
