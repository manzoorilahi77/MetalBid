# 10 — Audit Progress

Last updated: 2026-12-06 (session 2). Status: first pass and local second-session pass complete; independent second-pass verification in progress (appendix D when finished). The audit is not declared complete until that appendix is merged and the open items below are closed.

## Environment and constraints

- Live demo: https://ferrobid.famysys.com. Read-only checks only from session 2 on. Intrusive and destructive tests: local isolated stack only (MySQL on :3399, API :4100, Vite :5173, seeded from `server/scripts`). Details: doc 08 section 9.
- Branch: all work on `shafwan_prototype6`. `main` and `shafwan_prototype5` both at `0bf8316` (existing implementation). Prototype6 has not been merged or deployed anywhere.
- Owner restrictions in force: no CI/CD changes, no workflow triggers, no deployment; build and test locally. Pushing prototype6 triggers no existing workflow (`ci.yml` runs on `main` and pull requests; `deploy-pages.yml` on `main` and manual dispatch); no pull request is to be opened.
- Source code: not modified. Only files under `Docs/audit/` were added.
- Approved exception: `placeBid` and `fundEmd` may be modified at implementation time for FB-001, FB-003 (doc 08 section 0.2).

## Coverage (counts)

| Measure | Count |
|---|---|
| Recorded test cases (doc 03) | 124: 66 pass, 55 fail, 3 blocked |
| Roles signed in and exercised | 9 of 9 plus guest (Super Admin via local seed) |
| Routes discovered | 121 |
| Route probes (121 × 9 personas) | 1,089: 264 rendered, 654 redirected, 171 blank (all FB-008 cascade) |
| API RBAC probes | 171 (19 endpoints × 9 principals) plus about 90 targeted requests |
| UI controls pressed (click-through, all roles) | 2,093; console and API error counts in `testing/results/ui-clickthrough-summary.txt` |
| Workflows A to G | A fail, B pass-with-defect, C pass-with-defect, D pass-with-defect, E pass-with-defect, F pass-with-defect, G not built (doc 06) |
| Responsive and accessibility checks | 60 (9 role groups × pages × 375/768/1280), results in `testing/results/responsive-a11y.json` |
| Performance probes | home, buyer, finance, auction endpoints (`testing/perf.mjs`) |
| Dependency audit | server 3, frontend 4 findings (`testing/results/npm-audit-*.txt`) |
| Existing tests run | frontend vitest 413 passed / 2 failed / 8 skipped; server integration suite not run (needs MySQL on 3306 test user) |
| Defects | 67 (FB-001 to FB-067); P0: 9 |
| Compliance items researched | Appendix C (needs CA and counsel confirmation) |

## Completed in session 2

- Branch restructure and push (main and prototype5 unchanged, prototype6 created and pushed; prototype5 upstream corrected to `origin/shafwan_prototype5`).
- Local isolated stack, baseline snapshot, restore procedure.
- Backend and frontend source audits (Appendices A, B) with fix specs for FB-001, 002, 003, 004, 006, 007, 008, 011, 012, 018.
- Intrusive security tests (local): forged audit, role escalation, wallet credit, SSE exhaustion, login lockout, settings overwrite.
- UI click-through for all roles; workflows A to G through the real store actions with SQL verification; KPI verification; responsive, accessibility, performance, npm audit.
- New defects FB-020 to FB-067 written (Appendix E); master plan rewritten (doc 08); docs 01, 04, 06, 07 updated.

## Open items

1. Independent second pass (agent) — merge result as Appendix D and update verdicts in doc 04 and Appendix E.
2. Review the 214 rows in `testing/results/ui-no-effect-buttons.txt`; some are false positives (already-active tabs). Needs a manual yes or no per row in the fix phase (FB-060).
3. Server integration suite and a concurrency regression run on a local MySQL on port 3306 (phase P0 of doc 08).
4. Reverse the unverified compliance rows in Appendix C with a CA or lawyer.
5. Items that need the owner: decisions D1 to D10 in doc 08 section 3; the live passwords for `buyer2`/`seller2` are not needed (local accounts used).
6. Karnataka-specific rules to confirm with counsel: stamp duty on e-auction agreements, Karnataka professional tax and labour registrations for yard operations, scrap-dealer licensing and E-way bill for intra-state movement.
7. Not tested: real SMS/e-mail providers, payment gateway, backups, Kannada localisation, browser matrix beyond Edge, screen-reader testing, large-scale load beyond the local single process.

## QA data

All QA records on the live demo from session 1 were removed (doc 10 version 1 lists identifiers). Session 2 created no records on the live demo. Local database changes are disposable; restore with `baseline.sql`.
