# Audit test scripts

Node (v20+) scripts used during the FerroBid audit. They need `playwright-core` (UI scripts) and a base URL.

- `H=http://localhost:4100` points API scripts at a local server; default is the demo host.
- `FB_DEMO_PW` must hold the demo password (see `src/store/constants.ts`); no credentials are stored in this folder.
- API probes: `lib.mjs`, `rbac.mjs`, `t*.mjs`, `p*.mjs`, `l1`-`l6` (intrusive, LOCAL ONLY).
- UI: `harness.mjs`, `crawl.mjs` (route x persona), `ui.mjs` (button click-through per role), `f1.mjs`.
- Run intrusive scripts (`l*.mjs`) only against an isolated local stack (see 07).
