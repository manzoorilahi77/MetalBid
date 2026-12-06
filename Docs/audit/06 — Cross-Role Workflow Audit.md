# 06 — Cross-Role Workflow Audit

Second version, 2026-12-06. Workflows A to G were run on the isolated local stack (seed data, real UI store actions driven through Playwright with real sign-ins, plus direct API calls), then verified against the database with SQL. The live demo was used only for read-only checks. Scripts: `Docs/audit/testing/wf*.mjs`, `kpi.mjs`, `resp.mjs`, `perf.mjs`; results in `testing/results/`.

Status key: PASS (works as intended), PASS-WITH-DEFECT, FAIL (blocked or wrong), NOT BUILT, NOT RUN. Every FB id is explained in doc 04 or Appendix E.

## Workflow A — Registration, KYC, approval — FAIL

| Step | Result | Defects |
|---|---|---|
| Guest creates a buyer account | The form accepts any OTP and opens a fake signed-in buyer; no request reaches the server, no user row | FB-007 |
| Forgot password | Toast says a reset link was sent; no request | FB-038 |
| Unverified seller opens Create lot | Correctly refused: "Complete seller verification before submitting a lot." | none |
| Seller submits KYC (UI action `submitKyc`) | Status flips to "pending" locally; the server answers 403 to every batch (about 33 retries in 2.5 s). Database row unchanged (`kyc_status = none`). Form fields (GSTIN, PAN, bank) are never sent | FB-004, FB-005, FB-009, FB-036 |
| Sub-Admin KYC review, approved/rejected/suspended states | Cannot be driven from a real submission because none exists | blocked by the above |
| Staff approves a seller directly (`decideSellerKyc`) | Persists (staff write path works) | none |
| Duplicate registration prevention | NOT BUILT (no server registration) | FB-007 |

## Workflow B — Seller lot to live auction — PASS-WITH-DEFECT (works only through staff paths and after reloads)

Executed on seeded draft catalogue `cat-8` (AUC-2430, five lots, assigned to field executive `u-field-1`).

| Step | Result | Defects |
|---|---|---|
| Field executive files an inspection report (verified) | Persisted (`inspection_reports` +1 per lot) | |
| Same, by an unassigned field executive (`u-field-3`) and by the Operation Manager | Accepted: assignment is not enforced | FB-061 |
| Operation Manager approves lots | Persisted; status `approved`; "catalogue ready" notification sent to Auction Managers | |
| Auction Manager tries to publish while his session is open | "5 lots still need approval": his data is stale until a page reload | FB-065 |
| Publish an above-threshold catalogue (₹58,48,000 against ₹50,00,000) | Correctly refused; Auction Manager sends a CEO sign-off request (persisted, status pending) | |
| CEO approves | Persisted (`ceo_approvals.status = approved`) | |
| Publish after approval | Still refused for Auction Manager, Operation Manager and Sub-Admin: their sessions never receive `ceoApprovals`. Works only after the Sub-Admin opens a Finance page | FB-051 |
| Server-side enforcement of the publish threshold | Not present (client-only check) | FB-051, FB-002 |
| "Publish now" | Catalogue and lots go live; broadcast and staff notifications created; EMD deadline set to the publish instant, so no buyer can fund EMD | FB-062 |
| Seller edits a live lot's reserve, increment, end time (API) | Allowed | FB-002 |

## Workflow C — Buyer discovery, EMD, shortlist — PASS-WITH-DEFECT

| Step | Result | Defects |
|---|---|---|
| Public browse | Marketplace renders; opening a lot card throws a TypeError; catalogue detail white-screens | FB-058, FB-008 |
| Fund EMD after cut-off | Returns false (window rule works) | |
| EMD ledger and balance checks | Server-computed `fundEmd` path not exercised after cut-off; free funding via `/api/selections` and wallet writes remain | FB-003, FB-035 |
| Wallet "Add funds" | Local credit only; Finance never sees a claim | FB-037 |
| Deposit claim (UI action) | Local success; server answers 403 "You can only create records for yourself" (staff notifications in the batch); no claim row | FB-004, FB-036 |
| Terms acceptance | Memory only | FB-041 |

## Workflow D — Live bidding — PASS-WITH-DEFECT (the engine is sound, eligibility is missing)

Two buyers (`u-buyer-9` and `u-buyer-1`) on lot-093 (start 27,000, increment 150, reserve 29,800).

| Case | Result |
|---|---|
| First bid at start rate | accepted |
| Bid below minimum, equal to current, negative, fractional (28000.555), string rate | rejected with the exact minimum (409) |
| Unknown lot | 404 |
| Bid jump above reserve | accepted |
| Leader bids against self | accepted (FB-063) |
| Buyer with no EMD and no wallet bids and wins | accepted (FB-001) |
| Each UI bid | `POST /api/bids` 200, then local `lots`/`bids` writes are posted to `/api/mutate`, rejected 403 in a loop, then 429 for the user (FB-054, FB-036) |
| Auto-bid saved, then rival bids below its maximum | `auto_bids` row stored; no counter-bid (server never executes auto-bids) (FB-029) |
| Outbid notification | Only an SSE event; no persisted notification row (FB-029) |
| Concurrency | Not retested here beyond sequential calls; R1 concurrency suite required in P0 |

## Workflow E — Close, winner, order — PASS-WITH-DEFECT

With `ends_at` set 20 seconds ahead (UTC), the scheduler closed lots on its own within a minute: lot-093 sold at 30,500 (winner `u-buyer-1`, no EMD held), lot-094 sold at exactly the reserve (28,000), lot-095 below reserve became `sta` (subject to approval), lot-096, which I left with a later end time, stayed live. The unsold-without-bids path was not exercised in this run (covered earlier by code review). Delivery orders were created for the two sold lots with stage `payment_pending`, `gst_amount = 0`, `tcs_amount = 0`. Winner eligibility is not revalidated before awarding (FB-001). Tax columns are not filled (FB-064, FB-017). The manual scheduler trigger `/api/jobs/tick` is forbidden for the Auction Manager (by design).

## Workflow F — Payment, invoice, handover — PASS-WITH-DEFECT

| Step | Result | Defects |
|---|---|---|
| Finance confirms buyer payment with reference "QA-REF" | Order moved to `dd_issued` with `paid_amount` = full value; no deposit claim or bank line required | FB-064 |
| Invoice with client-supplied tax (gst 1, tcs 99,999,999) | Saved; total ₹10,11,28,500 for a ₹11,28,500 order | FB-053 |
| Two staff issue invoices at the same moment | Number collision: one invoice lost; HTTP 500 with a raw `ER_DUP_ENTRY` message and the client retries | FB-053, FB-024 |
| Second invoice for the same order | Accepted | FB-053 |
| Handover before lifting | Correctly refused ("The material has not been lifted yet") | |
| Commission settlement | Not completed: seller decision does not persist, and NaN commission on dashboards | FB-040, FB-052 |
| Refund and withdrawal desks | Click-through loaded; maker-checker not enforced server-side | FB-028 |

## Workflow G — Disputes, RFQ, reverse auction — NOT BUILT / NOT RUN

Dispute creation by customers is rejected for the same reason as other staff-notifying writes (FB-004). RFQ and reverse auction do not exist (client decision in doc 05).

## Dashboard verification (staff KPIs against SQL, local data)

| KPI | Dashboard | SQL | Verdict |
|---|---|---|---|
| Live catalogues (Sub-Admin, Auction) | 2 | 2 | match |
| Live lots (Auction) | 12 | 12 | match |
| Pending inspection (Exec, Sub-Admin) | 7 | 7 | match |
| Waiting for CEO signature (CEO) | 5 | 5 | match |
| Bids in the last hour | Auction 9, Sub-Admin 10 | not equal across roles | inconsistent definition (note for the fix phase) |
| Profit, income, commission owed (CEO, Finance) | ₹NaN | not computable client-side | FB-052 |
| EMD held | ₹42.90 L | consistent between Finance, CEO, Sub-Admin | not independently reconciled to the ledger |
| Orders | CEO and Finance counts consistent with 678 orders | 678 | match |

## UI click-through summary (all nine roles, authorised routes)

2,093 controls pressed (2,068 across eight customer and staff roles plus 25 on Super Admin screens, cap of 25 per route). Per role counts of controls with no visible effect, console errors and failed API calls are in `testing/results/ui-clickthrough-summary.txt`; the controls to review are in `ui-no-effect-buttons.txt`. Findings: FB-050 (CEO delegation 403), FB-058 (home card crash), FB-059 (finance export crash), FB-060 (dead profile controls), FB-056 (mojibake).

## State synchronization findings

1. A rejected write leaves the client showing success while the database is unchanged (FB-004, FB-036, FB-054).
2. Staff sessions do not learn about other roles' changes until a reload (FB-065) and miss some data entirely (FB-051, FB-044, FB-045).
3. Wallet and EMD state can diverge between browser and database for a buyer who bypasses EMD (FB-001, FB-003, FB-037).
4. Dashboard money figures depend on fields the endpoint intentionally hides (FB-052).
