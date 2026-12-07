# FerroBid — architecture overview

This describes what is in the repository today. Where something is a known compromise it says so.

## 1. Shape of the system

```
 browser (React 19 SPA, HashRouter)                       MySQL 8
 ┌──────────────────────────────────┐   HTTPS/JSON       ┌─────────────┐
 │ pages ─ components ─ Zustand     │ ─────────────────▶ │ Express 5   │ ───▶ │ tables │
 │ store (domain rules, instant UI) │   + SSE stream     │ API         │      └─────────────┘
 │ api/ (hydrate, persist, client)  │ ◀───────────────── │ + scheduler │
 └──────────────────────────────────┘                    └─────────────┘
```

* The **frontend** keeps a full copy of the business rules in a Zustand store so the UI answers instantly.
* The **backend** is the authority for money and bidding and re-checks every write. When the two disagree, the server wins and the client applies what the server returns.
* One **scheduler** runs inside the API process and opens, closes and settles auctions (see `auction-and-money.md`).

Technology: React 19, TypeScript, Vite, Tailwind 4, Zustand, React Router (HashRouter); Node 22, Express 5, mysql2 (no ORM); MySQL 8. No other runtime dependencies on the server (`cors`, `express`, `mysql2`).

## 2. Repository layout

The paths `prototype_v2/ferrobid` and `server` are referenced by the existing CI workflows, so they keep their names.

```
MetalBid/
├── README.md                     start here
├── CLAUDE.md                     rules for AI-assisted refactors (kept for the team)
├── Docs/
│   ├── README.md                 map of all documentation
│   ├── architecture/             this folder: how the system works today
│   ├── audit/                    FB-001…FB-076 audit, decisions D1–D10, readiness reports, test scripts
│   ├── specs/                    approved screen/role specification
│   └── history/                  superseded requirements, feature designs, prompts, refactor decisions
├── prototype_v2/ferrobid/        the web app
│   ├── src/
│   │   ├── main.tsx, App.tsx     entry point and the route tree (roles → layouts → pages)
│   │   ├── pages/<role>/         one folder per role: buyer, seller, field, exec, auction, finance, ceo, sub, admin, cms, profile, rfq (helpers shared within a role live in that folder's shared.tsx)
│   │   ├── pages/*.tsx           pages shared by several roles or public (Browse, AuctionDetail, BiddingRoom, Legal, Help…)
│   │   ├── layout/               Chrome (header, nav, footer), role navigation tables
│   │   ├── components/           reusable UI (ui.tsx kit, domain.tsx cards, gates, error boundary)
│   │   ├── store/                Zustand store: store.ts, slices/*, seed, constants, demo access
│   │   ├── application/          pure use-case planners the store actions call (no React, no I/O)
│   │   ├── api/                  HTTP client, persistence queue, hydration; api/hooks/ = per-role data loaders
│   │   ├── lib/                  pure helpers: money, format, validators, csv, emd, lot status
│   │   ├── types/                shared TypeScript types (index.ts) and ambient declarations
│   │   ├── data/                 mock JSON used only when no API is configured; category metadata
│   │   └── guest1/               the public marketing site and sign-in/registration (untyped JSX, own CSS)
│   ├── tests/                    vitest: store characterization tests, lib and UI-logic tests
│   └── scripts/                  mock-data generators, store dump for seeding, production-bundle secret check
└── server/
    ├── src/
    │   ├── server.mjs            process entry: listen, scheduler, graceful shutdown
    │   ├── app.mjs               builds the Express app: middleware order, error handler
    │   ├── routes/               HTTP layer — one file per area, each route carries an explicit guard
    │   ├── auth/                 sessions, tokens, passwords, OTP, role sets, auth middleware, sign-in/registration services
    │   ├── security/             security headers, request id/log, rate limiter
    │   ├── persistence/          the generic write path: entities (whitelist) → policy (who may write what) → mutate (transaction)
    │   ├── auction/              bidding (placeBid, fundEmd, creditWallet), auto-bidding, catalogue terms
    │   ├── finance/              tax, tax rules, invoices, simulated top-up (demo only)
    │   ├── readmodels/           per-role read payloads that hydrate the client store, and the DTO mappers
    │   ├── services/             settings, enquiries/grievances inbox, retention & data requests, RFQ, uploads
    │   ├── cms/                  site content: handlers (validation) → service (rules) → repository (SQL)
    │   ├── jobs/scheduler.mjs    auction lifecycle job
    │   ├── realtime/bus.mjs      server-sent events for live ladders
    │   ├── notify/provider.mjs   OTP/notification delivery (memory outbox in dev; no provider wired)
    │   ├── http/                 error → response mapping, request validators
    │   ├── db/pool.mjs           the single mysql2 pool
    │   ├── config/env.mjs        .env reader (no process.env mutation)
    │   └── lib/                  time (IST/UTC), identifiers (GSTIN/PAN/IFSC), server-authored records (audit, notifications)
    ├── migrations/               001…020, forward-only SQL, applied by scripts/migrate.mjs
    ├── scripts/                  migrate, seed (fixture + demo), set-password, smoke test, pool check
    └── tests/integration/        node:test against a disposable MySQL (.env.test)
```

## 3. Frontend → backend request flow

1. **Sign-in** (`guest1/pages/Auth.jsx` → `api/auth.ts`) stores an access token (memory) and a refresh token (browser storage). `api/client.ts` adds `Authorization: Bearer …` and transparently refreshes on 401.
2. **Hydration.** After sign-in `App.tsx` mounts the layout for the role. Each layout calls one hook from `api/hooks/` (`useBuyerData`, `useFinanceData`, …) which GETs that role's read model (`/api/buyer/:id`, `/api/finance`, …) and **merges** the slices into the Zustand store. The public home page reads `/api/home` without a session.
3. **Actions.** A page calls a store action. The action runs the pure planner in `application/`, updates the store, and the UI re-renders at once.
4. **Persistence.** `api/persist.ts` subscribes to the store, diffs each slice (`persistCore.diffSlice`) and queues the changed rows. The queue posts batches to `POST /api/mutate`. Failures are classified (`persistCore.classifyError`): transient ones retry with back-off, permanent ones roll the screen back and toast the reason.
5. **Server-owned writes.** Bids (`/api/bids`), EMD funding (`/api/emd/fund`), wallet credit, invoices, uploads and auth go through dedicated endpoints; the client never posts those as store diffs. Roles listed in `persistCore.ROLE_READ_ONLY` do not write certain slices at all.
6. **Live updates.** `api/hooks/useLiveStream.ts` listens to `GET /api/stream` (SSE) and patches lot rates, bids and countdowns.

The write path on the server (`POST /api/mutate`):

```
routes/persistence.routes.mjs
  → authorizeOps (persistence/policy.mjs)   shape, role, ownership, initial state, field locking, maker-checker, EMD/publish gates
  → applyMutations (persistence/mutate.mjs) one transaction: rows via the entities whitelist, server-authored audit rows, effects
  → settleForOps (auction/autobid.mjs)      a just-saved auto-bid answers immediately
```

`persistence/entities.mjs` is the only place a table or column name can come from; client-supplied names never reach SQL.

## 4. Authentication and authorization

* **Tokens.** Access token: HS256 JWT, short-lived (staff shorter). Refresh token: random, stored hashed, rotated on every use; reuse of an old one revokes the whole family (`auth/sessions.mjs`, `auth/tokens.mjs`).
* **Passwords** are hashed with scrypt (`auth/password.mjs`) with a rehash path; OTPs are single-use, hashed, rate-limited (`auth/otp.mjs`).
* **Every request** passes `authenticate` (reads the bearer token, loads the *database* role and `token_version`, so a demoted or suspended account loses access immediately) and `enforcePasswordChange`.
* **Every route has an explicit guard** (`routes/*.routes.mjs`): `public_`, `requireAuth`, `requireSelfOrRole`, `requireRole`, `requireGoodStanding`, `refuseWhenImpersonated`.
* **A role grants a kind of work, never a record.** Ownership is checked in `persistence/policy.mjs` against the row as it exists in the database.
* **Impersonation.** Sub Admin / Super Admin can sign in as a buyer or seller with a written reason; the session is flagged, audited (`impersonation.start`, `.end`, `.expired`) and refused on money routes. It ends 30 minutes after it starts and refreshing never extends it. Staff accounts and the CEO cannot be impersonated. Token storage and the cookie recommendation are in `session-tokens.md`.

Role hierarchy (`auth/roles.mjs`):

| Group | Roles |
|---|---|
| Public | guest (no session) |
| Customers | buyer, seller (a buyer may become a seller after KYC) |
| Field and operations | field_exec, exec_manager (Operation Manager), auction_manager |
| Finance | finance_admin |
| Signing | ceo (approvals, delegation, CMS signing) |
| Administration | sub_admin (the company's highest operating role), super_admin (vendor break-glass superset; cannot act as CEO) |

## 5. Important modules

| Module | Responsibility |
|---|---|
| `auction/bidding.mjs` | `placeBid`, `fundEmd`, `creditWallet`: row-locked, idempotent, server-authoritative |
| `auction/autobid.mjs` | closed-form proxy bidding, runs in the same transaction as the triggering bid |
| `jobs/scheduler.mjs` | open/close catalogues and lots, release EMD, raise delivery orders, flag overdue payments, prune sessions |
| `persistence/policy.mjs` | the permission matrix for every store write (largest file; tests in `policy.matrix.test.mjs`) |
| `finance/invoices.mjs`, `finance/tax.mjs` | gap-free numbering, whole-paise tax, GST split by state, TCS |
| `services/rfq.mjs` | buyer requirements and seller quotes |
| `services/uploads.mjs` | raw-body uploads, magic-byte sniffing, per-kind visibility and ownership |
| `cms/*` | editable site content with draft → publish → CEO-sign workflow and version history |
| `readmodels/*` | what each role is allowed to see (reserve price and bidder identity are decided per endpoint) |

## 6. Known limitations

* The client still carries a complete copy of the domain rules (by design, for instant UI). The server re-checks money and permissions, but not every derived business rule.
* Notifications by email/SMS are not wired to a provider; OTPs go to an in-memory outbox in development.
* `guest1/` is plain JSX with its own styles and is outside the TypeScript build checks.
* Several unreferenced images remain in `public/` (kept because live CMS content may reference them by path).
