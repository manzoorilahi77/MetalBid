# 06 — Cross-Role Workflow Audit

Status key: EXECUTED (run end to end), PARTIAL (some steps run), BLOCKED (cannot proceed because of a defect), NOT RUN.
Where the UI chain was blocked, the backend step was exercised through the API using the same endpoints and role tokens the UI uses. API-driven steps are labelled "API".

## Workflow A — Registration and approval: BLOCKED at step 1

| Step | Role | Result |
|---|---|---|
| Create account (buyer) | guest | UI accepts the form, shows an OTP screen, accepts any digits, opens `#/buyer` with a fabricated identity. No request reaches the server; the account does not exist (login 401). FB-007 |
| Seller KYC submission | seller (`u-seller-8`, `kycStatus:none`) | UI walks three steps and reports "KYC under review". Server rejects every write with 403; `/api/auth/me` still `kycStatus:none`. GSTIN/PAN not validated; documents not uploaded. FB-004, FB-009 |
| Sub-Admin review of KYC | sub_admin | NOT RUN — nothing to review |
| Pending / approved / rejected / suspended states | all | NOT RUN. State sync cannot be verified until FB-004 and FB-007 are fixed |

## Workflow B — Seller creates an auction: BLOCKED for the seller, PARTIAL via staff

| Step | Result |
|---|---|
| Unverified seller opens Create lot | Form shown with banner "Seller verification needed"; Submit disabled. Correct gate |
| Seller inserts lot (API, as the UI would) | 500 `ER_NO_DEFAULT_FOR_FIELD` (FB-005) |
| Exec inspection → approval → catalogue builder → Auction publish (UI) | NOT RUN |
| Staff (auction_manager) creates catalogue `cat-QAAUDIT-1` and two live lots (API) | OK |
| Lot appears publicly (`/api/home`, `#/home/marketplace`) | OK; QA lot visible with start rate ₹1,700 current |
| Seller edits live lot reserve/increment/end | Allowed — defect FB-002 |

Fields to verify after the fix (not examined in UI): category/grade lists, quantity tolerance, images, inspection details, commercial terms. The create-lot form has Metal, Category, Grade, Description, Indicative qty, UOM (MT/KG/PCS/LOT), Start rate, Suggested increment, EMD yes/no and amount, Yard, Hazardous, Photos. It has no reserve price field (reserve is set by Ops), no closing time, no GST/HSN, no district.

## Workflow C — Buyers discover and bid: PARTIAL (API)

| Step | Result |
|---|---|
| Public browse and search | Marketplace page renders; public catalogue detail crashes (FB-008) |
| Eligibility | Not enforced by the server (FB-001) |
| EMD funding | `POST /api/emd/fund` not exercised against a real window; `POST /api/selections` allows a free flag (FB-003) |
| Valid bids | Accepted; concurrency safe |
| Bid visible to seller / admin / other buyers | Seller sees `{id, bidderId}`; buyer feed pseudonymised (`rival-<hash>`). Visibility in the seller and auction UI dashboards NOT RUN |
| Outbid notification | SSE event `bid.outbid` published by code; client display NOT RUN |

## Workflow D — Auction engine

| Rule | Result |
|---|---|
| First valid bid, below minimum, non-numeric, negative | OK |
| Invalid increment | Accepted (FB-015) |
| Duplicate and simultaneous | OK |
| Reserve not reached → STA path | Code reviewed (`status = 'sta'` when H1 < reserve); not run |
| No bids → unsold | Code reviewed; not run |
| Cancellation, void bid, pause/resume/extend | Not run (listed in the permanent-exclusion set of the refactor; staff UI not exercised) |
| Anti-snipe | OK |
| Bid before start | Not run (lot must be `live`; catalogue `upcoming` rejects with "Lot is not live" by code) |
| Bid after close | OK, 409 |
| Browser refresh / network interruption | Not run |
| Winner selection and tie handling | Winner = last highest valid bid (rates must exceed the previous, so equal-rate ties cannot occur); verified in one lot |
| Server authority | Confirmed for min-rate, timing and concurrency; not confirmed for eligibility (FB-001) |

Mechanisms present: forward ascending auction; sealed tender (one offer per buyer per lot). Reverse auction: absent.

## Workflow E — Completion: PARTIAL

Lot `lot-QAAUDIT-002` closed by the scheduler at its (extended) end time: status `sold`, `result_h1_rate 5000`, delivery order `do-uQz8rf4Q_CjFq_Ph` created, winner notified, post-close bid refused. Not checked: seller notification, losing-bidder status screen, admin records UI, catalogue closure when all lots close.

## Workflow F — Commercial transaction: NOT RUN beyond order creation

Order creation values: ₹50,000 material, GST ₹9,000 (18%), TCS ₹500 (1%), lifting deadline 7 days, status `payment_pending`. Deposit claim → Finance verification → wallet credit chain is broken at the first step (FB-004). Invoice generation, commission settlement, weighment, handover, refund and dispute resolution were not exercised. Tax logic needs review (FB-017).

## Workflow G — Buyer requirements / RFQ / reverse auction

Not implemented. No route, table or API. Classified in doc 05 as a client decision (optional unless the client's buyers need to source material).

## State synchronization findings

1. Optimistic client state diverges from the database after a rejected write (FB-004). Every role that depends on a customer's submission (Finance, Sub-Admin, Exec) will see nothing.
2. A public bidder identity (`bidderId`) is exposed with real names in `/api/home` (FB-011).
3. Wallet, EMD and delivery-order state for a buyer who bypassed EMD are inconsistent (FB-001).
