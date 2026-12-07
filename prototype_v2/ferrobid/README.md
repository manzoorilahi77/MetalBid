# FerroBid web app

React 19 + TypeScript + Vite single-page app for the FerroBid metal e-auction marketplace (buyers, sellers, field and operations staff, finance, CEO and administrators). It talks to the API in `../../server`. For how everything fits together read `../../Docs/architecture/overview.md`.

An auction is a **catalogue of lots**. Buyers shortlist lots, fund a refundable pre-bid **EMD per lot**, and bid a rate per unit; material sells as-is-where-is after field inspection.

## Run

```bash
npm install
npm run dev          # Vite on http://localhost:5173 (expects the API on http://localhost:4000)
npm run build        # tsc -b && vite build -> dist/
npm test             # vitest (store characterization, lib and UI-logic tests)
npm run check:bundle # fails if a demo credential is present in dist/
```

Environment (`.env.local`, never committed; see `.env.example`):

| Variable | Effect |
|---|---|
| `VITE_API_URL` | API base URL (default `http://localhost:4000`) |
| `VITE_DEMO=1` | **Demonstration builds only.** Shows one-click role sign-in on the login page. Absent from production builds; `check:bundle` enforces it. |
| `VITE_LOCAL_SEED=1` | Offline UI work: seed the store from `src/data/mock/*.json` instead of the API |

Without the API the store starts empty and every screen shows a "server not connected" notice; pages fill in when the server answers.

## Source map

| Path | What is there |
|---|---|
| `src/main.tsx`, `src/App.tsx` | entry point; the route tree (guest, buyer, seller, field, exec, auction, finance, CEO, sub-admin, super-admin) |
| `src/pages/<role>/` | the screens of one role; `src/pages/*.tsx` are shared or public pages |
| `src/layout/` | header/navigation/footer (`Chrome.tsx`) and per-role navigation tables (`nav.ts`) |
| `src/components/` | UI kit (`ui.tsx`), domain cards, route gates, error boundary |
| `src/store/` | Zustand store: `store.ts`, `slices/`, seed loader, constants, demo access |
| `src/application/` | pure use-case planners called by store actions (no React, no I/O) |
| `src/api/` | HTTP client, store-diff persistence queue (`persist.ts`, `persistCore.ts`), hydration; `api/hooks/` load each role's data |
| `src/lib/` | pure helpers (money, formatting, validators, CSV, EMD maths) |
| `src/types/` | shared types |
| `src/guest1/` | public marketing site and sign-in/registration (plain JSX with its own CSS) |
| `src/data/` | mock JSON (offline mode only) and category metadata |
| `tests/` | `store/` characterization tests, `lib/`, `ui/` |
| `scripts/` | mock generators, store dump used to seed the database, bundle secret check |

## Conventions

* No sidebars; every page renders inside `<Page>` from `layout/Chrome`. Design tokens and the UI kit are described in `ARCHITECTURE.md`.
* Select primitive slices from the store (`useStore((s) => s.lots)`); never return a fresh object from a selector.
* `verbatimModuleSyntax`, `noUnusedLocals` and `noUnusedParameters` are on; unused imports fail the build.
* Business rules live in `application/` and `lib/`, not in components.
