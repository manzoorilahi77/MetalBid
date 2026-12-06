# 01 — Executive Summary

Audit of FerroBid demo deployment (https://ferrobid.famysys.com), first pass, 2026-12-06. Evidence-based; no source files were modified. This is an interim report: the audit is NOT complete (see the coverage section and doc 10).

## Overall condition

The platform is broad: 9 account roles, about 120 routes, a server-authoritative bidding engine, a working scheduler, role-gated APIs, hardened uploads and token handling. The core auction mechanics that were tested (concurrency, minimum rate, anti-snipe, close, reserve comparison, order creation) behave correctly.

The weak points sit around that core: who is allowed to bid, how customer actions are saved, and how people get onto the platform. Three auction-integrity defects, one systemic data-loss defect and a non-functional registration flow were reproduced on the live host.

## Critical findings (all reproduced)

1. Any signed-in account can bid on any lot, including the lot's own seller, finance, CEO and field staff, and buyers with no EMD. A buyer without EMD won a lot and an order was created (FB-001).
2. A seller can change reserve, increment, start rate and closing time of a live lot (FB-002).
3. A buyer can mark their EMD as funded without paying (FB-003).
4. Customer actions that notify staff (deposit claims, KYC submission, lot submission and likely others) are rejected by the server as a batch while the screen says "Under review". Nothing is saved (FB-004).
5. Registration is client-only; any OTP is accepted and the user gets a fake session (FB-007).
6. The public catalogue page white-screens the whole app (FB-008).
7. The demo password and a break-glass credential ship in the public JS bundle, and a one-click login for all roles is on the sign-in page (FB-006).

19 findings are recorded in doc 04, with root causes, fixes and acceptance criteria.

## Client demonstration readiness

Not ready as-is for a live walkthrough. A guided demo is feasible after fixing FB-008 (hours) and avoiding the flows that lose data (FB-004, FB-007), or after the one-week fix set T7, T1, T4 in doc 08. Specific steps and blockers are in doc 09.

## Production readiness

Not ready, and not claimed to be. The launch blockers are the P0/P1 list above plus real OTP/email, tax and invoicing rules confirmed by a professional, removal of demo access, backups with a tested restore, monitoring and a second independent test pass. Doc 07 lists criteria.

## Coverage actually achieved (counts, no percentages)

| Measure | Count |
|---|---|
| Functional/security test cases recorded | 86 |
| Passed / Failed / Blocked | 55 / 28 / 3 |
| API access probes inside those cases | 171 (19 endpoints × 9 principals) plus about 60 targeted requests |
| UI route probes (121 routes × 9 personas) | 1,089: 264 rendered, 654 redirected, 171 blank (all blank results are the FB-008 cascade) |
| Roles with login tested | 8 of 9 (Super Admin has no working credential) |
| Workflows A–G | A blocked, B partial, C partial, D largely done at API level, E partial, F not run beyond order creation, G not implemented |
| Not tested | Listed in the "Not tested" sheet of doc 03: staff approval UIs, Finance chain, responsive/accessibility, load, backups, Kannada, notifications channels |

The route crawl shows access and render only; it does not prove each page works. The majority of the roughly 100 authenticated pages have not been functionally exercised.

## Scope notes

- The authorization message was cut off before the intrusive-security paragraph. Non-destructive tests were run; intrusive items (forged audit rows, privilege escalation attempts, wallet overwrite, load) were held back and listed in doc 07.
- QA data created: one catalogue, two lots, 11+ bids, one delivery order, three uploads (two remain) and a selection row. Cleanup status is in doc 10.
- A first reading of a blank page at a path URL was a false alarm (hash router) and was retracted.

## Recommendations

1. Fix in this order: FB-008 → FB-005/FB-004 (policy and persistence) → FB-001/002/003 (auction integrity, needs owner approval to touch `placeBid`/`fundEmd`) → FB-007 and KYC → hardening. Detailed in doc 08.
2. Decide the business questions in doc 05 (increment rule, EMD policy, tax treatment, payment model, trust claims).
3. Re-run this audit after the fixes, including Workflows A–G with two buyers and two sellers on a staging copy.
