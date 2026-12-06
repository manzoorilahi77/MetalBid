# 01 — Executive Summary

FerroBid audit, second version, 2026-12-06. Evidence-based. No application source was modified. The independent second pass (Appendix D) is merged: all eleven claims re-tested, nine confirmed outright and two partly (FB-003, FB-055), and six new defects found, including forged CEO approvals (FB-068).

## Overall condition

FerroBid has a broad feature set (nine account roles, about 120 routes, a server-authoritative bidding engine, a working scheduler, role-gated APIs, hardened uploads and token handling). The core auction mechanics behave correctly when called in isolation: concurrent bids are serialized, the minimum next bid is enforced, anti-sniping extends the lot, the scheduler closes lots on time and creates delivery orders, and reserve comparison puts lots below reserve into "subject to approval".

The weak points sit around that core:

1. Who may bid and how EMD is proven. The server lets any signed-in account bid, including the lot's own seller and finance, CEO and field staff. A buyer without EMD or a wallet won a lot and received a delivery order.
2. How the browser and the server agree on what was saved. Many customer actions and some staff actions show success while the server rejects them. A retry loop then floods the API and locks the user out (a single bid triggers it).
3. Money and tax. Invoices accept client-supplied tax, finance dashboards show NaN for profit and commission, payment confirmation needs no evidence, the wallet top-up is fake and wallet writes are not ledger-based.
4. Identity and secrets. Registration and OTP are client-only, the demo password and break-glass credentials ship in the public bundle, and a Sub-Admin can make anyone Super Admin.
5. Crashes and finish. The production build does not compile, the public catalogue page white-screens, several buttons throw or do nothing.

## Counts

| Measure | Count |
|---|---|
| Defects recorded | 73 (FB-001 to FB-073) |
| P0 (security, financial integrity, auction correctness, crash) | 10 |
| P1 | 35 |
| P2 | 21 |
| P3 | 7 |
| Recorded test cases (doc 03) | 124: 66 pass, 55 fail, 3 blocked |
| Roles exercised | 9 plus guest |
| Routes / route probes | 121 / 1,089 |
| UI controls pressed | 2,093 |
| API RBAC probes | 171 plus about 90 targeted requests |
| Workflows A to G | A fail; B to F pass-with-defect; G not built |
| Responsive and accessibility checks | 60 |
| Existing frontend tests | 413 passed, 2 failed, 8 skipped |
| `npm audit` (production dependencies) | server 3, frontend 4 |

The P-level counts follow the table in doc 04 (addendum) and Appendix E; the individual priorities are the authority.

## Top risks

- FB-001/002/003/014/035: auction and wallet integrity. A bidder can be ineligible and still win; sellers can rewrite live lots; EMD can be marked funded for free; wallet credits are not idempotent.
- FB-027/016: a Sub-Admin can become Super Admin and any user can forge the audit trail.
- FB-004/005/036/054: the persistence layer retries a rejected write forever and locks the user out. This is the single largest cause of "it looked saved but was not".
- FB-052/053/064/017: finance output cannot be trusted yet (NaN, client-supplied tax, unevidenced payment confirmation, flat tax rules).
- FB-007/006: no real registration; credentials in the public bundle.
- FB-057/008: the production build fails and the public catalogue page crashes.

## Client demonstration readiness

Not ready as-is. A rehearsed guided demo is feasible after the demo gate in doc 08 section 8.2: build fix (FB-057), crash fixes (FB-008, 058, 059), the persistence fix (FB-036/054), NaN fix (FB-052), the CEO sign-off visibility fix (FB-051) and the sign-in page wording. Doc 09 lists the sequence and what to avoid until then.

## Production readiness

Not ready, and not claimed to be. Launch blockers are the P0 and P1 list in doc 08 sections 2 and 8.3, tax and payment-structure confirmation by a CA and counsel (Appendix C), real OTP/e-mail/SMS, no demo credentials, backups with a tested restore, monitoring, and a clean second independent test pass.

## What the owner needs to decide

Ten decisions block specific fixes (doc 08 section 3): increment rule, EMD policy, tax treatment, payment model and commission basis, self-outbid and auto-bid semantics, publish-now rule, OTP/e-mail providers, demo access, legal copy, and data retention.

## Scope notes

- Intrusive tests (forged audit, role escalation, wallet and settings overwrite, SSE exhaustion, lockout, request storms) ran only on the isolated local stack. The live demo received read-only checks in this session.
- Session 1 QA records on the live demo were removed. Session 2 created none there.
- CI/CD, deployment and branch merges are outside this audit by owner instruction.
- Compliance statements in Appendix C come from public sources and are marked where unverified; they are not legal or tax advice.
