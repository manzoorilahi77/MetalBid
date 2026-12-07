# FerroBid (MetalBid)

A B2B e-auction marketplace for metal and scrap in India. Sellers list lots, field staff inspect them, operations and auction managers build and publish catalogues, buyers fund a refundable earnest-money deposit (EMD) and bid live, finance settles payments and issues GST invoices, and the CEO signs off high-value decisions.

Built by AspiraSys for Metal Bid Technologies. This repository is the working codebase: a React web app, a Node API and a MySQL schema, with an audit trail of the work done to harden them.

## Technology

| Layer | Stack |
|---|---|
| Web app | React 19, TypeScript, Vite, Tailwind 4, Zustand, React Router (HashRouter), Recharts |
| API | Node 22, Express 5, `mysql2` (no ORM). Runtime dependencies: `express`, `cors`, `mysql2` |
| Database | MySQL 8 (utf8mb4, UTC storage, IST display), forward-only SQL migrations |
| Tests | Vitest (web app), `node:test` integration tests against a disposable MySQL (API) |

## Repository layout

```
Docs/                       documentation (start at Docs/README.md)
  architecture/             how the system works today: overview, auction and money, database
  audit/                    FB-001…FB-076 audit, client decisions D1–D10, readiness reports, test scripts
  specs/                    approved screen and role specification
  history/                  superseded requirements, early feature designs and prompts (kept for reference)
prototype_v2/ferrobid/      web app (see its README)
server/                     API, migrations, seed scripts, integration tests (see its README)
.github/workflows/          CI and Pages workflows (not changed by development work)
```

`prototype_v2/ferrobid` and `server` keep these names because the CI workflows reference them.

## Quick start (local)

Prerequisites: Node 22, a local MySQL 8 you may freely wipe.

```bash
# 1. API
cd server
cp .env.example .env            # fill in DB_* and a random AUTH_SECRET (>= 32 chars); never commit .env
npm install
npm run db:migrate
npm run db:seed-cms
npm run db:seed-auth            # development accounts only; refuses NODE_ENV=production
npm run dev                     # http://localhost:4000

# 2. Web app (second terminal)
cd prototype_v2/ferrobid
npm install
npm run dev                     # http://localhost:5173
```

The database needs fixture data before first use: generate `server/seed-data/store-dump.json` with `npx tsx scripts/dump-store.ts` in the web app, then `npm run db:seed` in `server/` (this wipes and reloads the database).

### Demonstration setup

For a client walkthrough on a throwaway database:

```bash
cd server
ENV_FILE=.env.audit DEMO_MONEY=1 node scripts/seed-demo.mjs   # realistic data for all nine demo roles; local databases only
ENV_FILE=.env.audit DEMO_MONEY=1 node src/server.mjs          # simulated wallet top-up enabled
cd ../prototype_v2/ferrobid && VITE_DEMO=1 npm run dev         # one-click role sign-in
```

`ENV_FILE` points at a gitignored env file inside `server/`. The demo accounts and the role-by-role sequence are in `Docs/audit/15 — Demo Readiness Report.md`. `DEMO_MONEY` and `VITE_DEMO` must never be set for a real deployment; the production bundle check (`npm run check:bundle`) and the server's production guards enforce this.

## Tests and checks

```bash
# web app (prototype_v2/ferrobid)
npm run typecheck          # type check the app (tsc -b) and the tests (tsconfig.test.json)
npm run build              # production build
npm test                   # vitest
npm run check:bundle       # no demo credentials in dist/

# API (server) — uses server/.env.test, a disposable database; never point it at real data
npm run test:integration
node scripts/smoke-auth.mjs --url http://localhost:4000   # live security checklist against a running API
```

### Database safety guard

The migration, seed and test-reset scripts check where they are about to write before their first query (`server/src/db/guard.mjs`):

* a database on this machine (`DB_HOST` localhost, 127.0.0.1 or ::1) is allowed;
* any other host is refused unless you confirm its exact name in the shell, for example `FERROBID_REMOTE_DB_CONFIRM=<DB_NAME> npm run db:migrate` (a file cannot confirm on your behalf);
* scripts that wipe tables or load demonstration data (`db:seed`, `seed-demo.mjs`, `db:seed-auth`, `db:seed-cms -- --reset`, the integration-test reset) only ever run against a local database and never with `NODE_ENV=production`, whatever is confirmed.

## Environment configuration

* `server/.env.example` and `prototype_v2/ferrobid/.env.example` list every variable with its purpose. Real `.env*` files are gitignored.
* The API refuses to start without `AUTH_SECRET`. There is no development default.
* `NODE_ENV=production` tightens rate limits and error detail and disables the development password seeder.

## Documentation map

| Need | Read |
|---|---|
| Every folder and file, and how the main flows connect | `Docs/architecture/repository-guide.md` |
| How the system is put together | `Docs/architecture/overview.md` |
| Bidding, auto-bid, EMD, wallets, invoices, RFQ | `Docs/architecture/auction-and-money.md` |
| Tables, migrations, seeding | `Docs/architecture/database.md` |
| Sessions, refresh-token storage, support sessions | `Docs/architecture/session-tokens.md` |
| Proposed foreign keys (not applied) | `Docs/architecture/foreign-key-proposal.md` |
| API endpoints, auth, deployment notes | `server/README.md` |
| Web app conventions | `prototype_v2/ferrobid/README.md`, `ARCHITECTURE.md` |
| What was audited, decided and fixed | `Docs/audit/` (index in `Docs/README.md`) |
| Approved screens and roles | `Docs/specs/` |
| Superseded requirements and early designs | `Docs/history/` |

## Known limitations

* Email/SMS delivery is not connected to a provider; OTPs and notices go to an in-memory outbox in development.
* The web app carries a full copy of the business rules for instant UI; the server re-checks money and permissions but not every derived rule.
* Several items from the security review are documented but deliberately not changed (see `Docs/audit/16 — Code Review Readiness.md`).
* Production deployment (hosting, secrets, DNS, backups) is outside this repository's automation.
