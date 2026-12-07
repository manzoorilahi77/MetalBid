# Audit test scripts

Node (v20+) scripts used during the FerroBid audit. They need `playwright-core` (UI scripts) and a base URL.

- `H=http://localhost:4100` points API scripts at a local server; default is the demo host.
- `FB_DEMO_PW` must hold the demo password (see `src/store/constants.ts`); no credentials are stored in this folder.
- API probes: `lib.mjs`, `rbac.mjs`, `t*.mjs`, `p*.mjs`, `l1`-`l6` (intrusive, LOCAL ONLY).
- UI: `harness.mjs`, `crawl.mjs` (route x persona), `ui.mjs` (button click-through per role), `f1.mjs`.
- Run intrusive scripts (`l*.mjs`) only against an isolated local stack (see 07).

## Session 2 additions

- Workflow drivers (real store actions via a signed-in Playwright page, verified with SQL): `wf.mjs` (actor helper), `wfA.mjs` (registration/KYC), `wfB.mjs`, `wfB2.mjs`, `wfC*.mjs` (inspection, approval, CEO sign-off, publish), `wfD.mjs`, `wfD0.mjs`, `wfD2.mjs` (bidding, auto-bid), `wfE.mjs` (closing), `wfF.mjs`, `wfG.mjs` (finance, invoices).
- `sql.sh "<query>"` queries the LOCAL audit database (reads `server/.env.audit`, which is gitignored).
- `kpi.mjs` (dashboard text per role), `nan.mjs`, `nan2.mjs` (NaN root cause), `resp.mjs` (responsive and accessibility), `perf.mjs` (latency and payload sizes), `chk*.mjs` (read-only endpoint checks).
- `results/` holds the click-through summary, the no-effect control list, responsive/a11y data and `npm audit` output.
- The scripts need `FB_DEMO_PW` set to the local dev password; the intrusive and workflow scripts must only be pointed at the local stack (`H=http://127.0.0.1:5173` for UI, `H=http://localhost:4100` for API).
- Local time zone note: the database clock is not UTC for `now()`; the API stores UTC. Use `utc_timestamp(3)` when setting `ends_at` by hand.

## Other scripts and caveats

- `axe.mjs` runs the axe-core accessibility checks on the same pages and viewports as `resp.mjs` and writes `results/axe-<label>.json`.
- `mkxlsx.mjs` builds `../03 — Test Cases and Results.xlsx` from the recorded results (needs `exceljs`, which is not a project dependency).
- `sumui.mjs` summarises the per-role click-through output of `ui.mjs`.
- `pw.mjs` is a one-page smoke check of the browser driver (console errors on load).
- These are the scripts as they were used during the audit, kept as evidence. Some load `playwright-core` from the auditor's local tool folder or use absolute paths from the audit machine (`harness.mjs`, `pw.mjs`, `crawl.mjs`, `mkxlsx.mjs`); adjust those paths before running them elsewhere. `results/ui-no-effect-classified.md` mentions a `probe.mjs` that was a throwaway and was never committed.
- They are not part of the application, its build or its test suites.
