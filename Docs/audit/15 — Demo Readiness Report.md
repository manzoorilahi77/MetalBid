# 15 — Demonstration readiness report

Branch `shafwan_prototype6`, 2026-12-07. Everything below was run on the isolated local stack (local MySQL, local API, local web server). Nothing was deployed and no live system or database was touched.

## How to start the demonstration locally

1. Start the local MySQL instance used for the audit stack (port 3399, `server/.env.audit`).
2. `cd server` then `ENV_FILE=.env.audit DEMO_MONEY=1 node scripts/seed-demo.mjs` (wipes and refills the local demo data; it refuses any database that is not on this machine).
3. `ENV_FILE=.env.audit DEMO_MONEY=1 node src/server.mjs` (API on port 4100).
4. `cd prototype_v2/ferrobid` then `VITE_DEMO=1 VITE_API_URL=http://localhost:4100 npx vite --port 5173`.
5. Open `http://localhost:5173/#/home/auth`. The "Quick demo access" grid signs in as each role. Demo password for every demo account: `FerroBid@Dev2026` (this database only). Super Admin: `super@gmail.com` through the form.

`DEMO_MONEY=1` enables the simulated wallet top-up and exists only on a demonstration server. A normal production build contains none of the demo accounts or passwords (`npm run check:bundle` fails the build if it does).

## Verified working (each was exercised in a real browser against the running stack, and the database checked afterwards)

- **Buyer:** sign in; bidding room; a manual bid is accepted by the server and recorded; terms acceptance is stored and survives a reload; setting an auto-bid is executed by the server (it took the lead at the runner-up's maximum plus one step, the maximum stays confidential); requirements (RFQ) list with seller quotes, accept a quote.
- **Seller:** create a lot (saved as pending inspection under the seller); buyer requirements list and quoting; KYC wizard with real document upload (earlier run).
- **Operation Manager:** pipeline shows the new lot; approving an inspected lot is saved and audited.
- **Auction Manager:** publishing an approved catalogue is accepted by the server (24-hour notice rule passes); a catalogue above the CEO threshold shows "Ask the CEO".
- **CEO:** sees the signature request, approves it; the Auction Manager can then publish that catalogue.
- **Sub-Admin:** approves a pending applicant (KYC); document list and review panel.
- **Finance:** verifies a deposit against a bank statement line (wallet credited, ledger entry written, statement line matched); records a buyer's payment on an order and the server issues the invoice (numbered `FB/INV/26/1002`, amounts from the order); confirms a seller's commission against the bank and the server issues the receipt (`FB/RCP/26/1001`).
- **Buyer deposit claim with proof:** submitted from the Wallet screen; the claim is saved, the proof file is uploaded against it (after one expected retry while the claim is being saved), Finance sees the claim and downloads the proof.
- **Mobile:** the bidding room, requirements and wallet pages fit a 390 px screen (no horizontal overflow; bidding room reviewed visually).
- **Guest:** public pages without the removed claims; Request access form stores an enquiry and shows its reference.
- **Cross-checks:** the Finance payments page totals match the database (₹19.64 L owed, ₹41.89 L collected, ₹9.82 L tax).
- **Click-through of all nine roles and guest (about 190 page loads):** no failed API calls, no console errors, no NaN or undefined text, no page-level horizontal overflow at 390 px on a fresh load.
- **Automated suites at the last run:** server integration 321 passed, 0 failed; frontend 534 passed, 8 skipped; `tsc`, production build and bundle-secret check clean.

## Fixed during this pass

RFQ pages sat in the wrong role route group and redirected to the dashboard; "null" text for missing yard and profile fields; the simulated-competitors sentence in the bidding room; the browser-only time-travel button is hidden when a server is connected; EMD is reserved from the wallet without fake OTP and payment steps; wallet top-up is simulated only on a demonstration server and clearly labelled; deposit proof is a real upload Finance can open; terms acceptance is stored on the server.

## Not verified in a browser (covered by automated tests only, or not exercised)

- Field Executive inspection (nothing was left pending inspection in an assigned catalogue; the queue shows "All caught up").
- Withdrawals, refunds and EMD forfeiture screens (server rules are tested; the screens were only loaded, not driven through a decision).
- Mobile layouts beyond the load-and-overflow check (no visual review of each screen).
- A real e-mail provider (none exists; codes go to the server log in the demo).

## Known issues, deferred (not demonstration blockers)

- Sub-Admin seller verification header counts all verified accounts as "Verified sellers".
- The buyer marketplace opens on the Upcoming tab even when live sales exist.
- "Back" on the buyer KYC page and "Hide" in the Page manager did nothing in the click-through.
- If a runtime error occurs, the root error boundary does not reset on navigation (the page-level one does); a reload clears it.
- Finance and some other pages flash sample data for a moment before the server data arrives.
- Footer "ferroBid Technologies Pvt Ltd" name and the LinkedIn link are unverified; the registration identifiers that were in the footer were removed.
- Stage 2 items in `14 — Stage 1 Plan and Stage 2 Tracker.md`.

## Blockers

None found in security, bidding integrity or financial correctness. Real-money custody, tax rates, e-mail/SMS providers and legal text remain unconfirmed by design (see `13 — Decision Register and Production Activation.md`); the demonstration uses simulated money and flat demonstration tax rates, and says so on screen.

## Readiness

Ready for a guided client demonstration of the flows listed under "Verified working", run from the seeded local stack. Do not present the unverified items above as proven.
