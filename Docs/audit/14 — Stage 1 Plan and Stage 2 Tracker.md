# 14 — Stage 1 plan (client demonstration) and Stage 2 tracker

Revised 2026-12-07 on branch `shafwan_prototype6`, after the owner split the remaining work into two stages. Stage 1 is everything the client will see working in a demonstration. Stage 2 is deferred until further approval. Nothing previously identified is discarded: every defect and requirement is either in Stage 1 or recorded in Stage 2 below.

## Where Stage 1 stands

Built and tested (server 280+ integration tests, frontend 530+ unit tests, build and bundle check clean):

- Security and write policy, EMD ledger and holds, bid eligibility, disclosure rules (phases P3 and P4).
- Identity: registration with e-mailed code, recovery, forced password change, session revocation, throttling, audited impersonation, KYC document upload and review (P5).
- Bidding rules: bid-jump confirmation and cap, leader re-bid block, server-side auto-bidding with a confidential maximum, minimum notice before bidding, per-catalogue EMD requirement (D1, D5, D6, D2).
- Tax engine, tax rules, server-issued invoices with gapless numbering, cancel and reissue (D3).
- Enquiries and grievances that persist and reach staff; grievance tracking; public contact settings; retention policy settings with legal-hold protection; data export and erasure requests (D9, D10 mechanisms).
- Real signed-in devices list; simulated (demo-money) top-up gated to demonstration servers; deposit proof upload that Finance can open.

## Stage 1 — what remains, in order

| # | Work | Why it matters to the demonstration | Estimate |
|---|---|---|---|
| 1 | Buyer RFQ workflow (new): buyer posts a requirement, verified sellers quote, buyer accepts or closes, everyone is notified | Named in the demonstration scope; does not exist yet | 5 to 6 h |
| 2 | Realistic Karnataka demonstration data and demo accounts (one script, repeatable): users per role, KYC states, catalogues in every stage, bids, orders, invoices, an RFQ | A demonstration on thin data looks broken | 3 h |
| 3 | Workflows A to G rerun in a real browser against the hardened server, fix every defect found: registration and KYC, seller lot to catalogue, approval and CEO sign-off, publishing, EMD and bidding, close, winner, order, payment verification, commission, invoice | The server rules changed a lot; screens written for the old rules may now be refused | 8 to 10 h |
| 4 | Cross-role live refresh (a change by one role shows for others without reload) and dashboard totals equal to SQL | "Accurate dashboard data" and "cross-role synchronization" | 3 to 4 h |
| 5 | Broken buttons, forms and navigation: the 214 no-effect controls, dead profile controls, blank pages, remaining crashes; route and control crawl for all nine roles and guest | "Every feature presented must work" | 5 to 6 h |
| 6 | Remaining P7 defects that show in the demonstration: pause/resume on the server, seller price decision persistence, terms acceptance stored, CMS gate bypass, SSE authentication, widgets gated, future-dated seed data | Correct behaviour in the live auction room | 4 to 5 h |
| 7 | Professional UI and mobile pass (responsive checks on the main screens of each role) | Presentation quality | 2 to 3 h |
| 8 | Final regression: full server and frontend suites, browser regression across nine roles and guest, independent second-pass check, demonstration readiness report | Evidence that it works | 3 to 4 h |

Realistic total: **about 33 to 41 working hours**, most of it sequential because every step changes the same running application and database. Calendar time depends on how long review and test runs take.

## What can safely run in parallel

Safe: read-only browser crawls that only report problems (control and route crawls, responsive and accessibility scans), documentation, and work in files nobody else is editing (for example the public guest pages, already handled by a separate helper).

Not safe: anything touching bidding, policy, mutate, the scheduler, migrations or the shared local database. Those are done one at a time by the lead, each followed by its tests. Helpers do not commit; the lead reviews and commits.

## Stage 2 tracker (deferred, not discarded)

| Area | Item | Source |
|---|---|---|
| Providers | Production e-mail provider integration and templates; SMS provider with DLT registration | D7, FB-007 |
| Verification | Paid GSTIN, PAN and bank-account verification APIs; government-verification wording | D7, FB-009 |
| Compliance | CA-confirmed tax rates, HSN list, TCS rules, reverse-charge cases, e-invoice and e-way thresholds; GST on commission | D3, FB-017, Appendix C |
| Compliance | Counsel-approved terms, privacy notice, auction rules, forfeiture clause, EMD custody structure | D2, D9, FB-048 |
| Retention | Automated retention and archival jobs; counsel-confirmed periods | D10, FB-049 |
| Money | Real payment collection, payment gateway, escrow or platform-held proceeds (needs separate approval) | D2, D4 |
| Performance | Load and soak testing; payload size reduction for staff screens (FB-066); code splitting of the 5.7 MB bundle; query tuning | FB-066, doc 07 |
| Hardening | Rate limits and WAF-style protections beyond the essentials; dependency audit fixes beyond critical and high (FB-046 remainder); backups, monitoring, alerting; secrets rotation process | doc 07 |
| Deployment | Production infrastructure, hosting, domains, environment separation, CI/CD, deployment of any branch | owner restriction |
| Security | Rotating passwords on the live demo site; removing break-glass credentials from the live deployment | FB-006 (live part) |
| Operations | Real SSO or two-factor beyond e-mail codes; hardware key support | removed controls (FB-060) |
| Finance | Payment confirmation against matched bank lines and partial payments (full FB-064 model) after the payment model is final | D4, FB-064 |
| Content | Substantiated marketing claims, case studies and market figures, once evidence exists | D9, FB-010 |
| Other | Anything found in Stage 1 that is not needed for the demonstration is added here with its defect number | — |
