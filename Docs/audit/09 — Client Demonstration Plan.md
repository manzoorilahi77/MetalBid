# 09 — Client Demonstration Plan

Based on what was observed on 2026-12-06 on https://ferrobid.famysys.com. Where a step needs a fix first, it is listed under "Must fix before showing".

## Must fix before showing the client (demo blockers)

1. FB-008 — public catalogue detail white-screens. Any visitor clicking a live auction card will hit it. Half-day fix.
2. FB-004 and FB-007 — registration, KYC submission and deposit claims appear to work but lose data. Do not demo these flows live until fixed; if they cannot be fixed in time, demo with pre-seeded accounts only and do not click Submit on those forms.
3. FB-001 / FB-002 / FB-003 — if the client's technical staff test the API, they will find that anyone can bid. Fix, or avoid opening the network tab during the demo.
4. FB-006 / FB-010 — remove the "Prototype — all data is simulated" and unsupported claims if the client reads the sign-in page closely; decide deliberately whether the quick-login panel stays for the demo (it is convenient, and should be removed for any real pilot).
5. FB-019 — wallet entries dated January 2027 look odd next to today's date.

## Accounts

Quick-login buttons on `#/home/auth`: Buyer (`u-buyer-9`, wallet ₹16,50,000), Seller (`u-seller-8`, unverified), Operation Manager, Field Executive, Auction Manager, Finance Administrator, CEO / MD, Sub-Admin. Super Admin has no working login.

## Demo data

Twelve forward-auction catalogues exist (AUC-2424 live now; AUC-2445 … AUC-2481 upcoming), 131 lots: coal washery rejects, unburnt coal, fly ash, used transformer oil, HMS 1&2 and others (mostly Ramagundam yards). For a Karnataka audience add three catalogues with Karnataka yards (Bengaluru/Peenya, Hubballi, Ballari) with HMS 1&2, aluminium cuttings, copper armature, and CRC scrap, created by the Auction Manager before the meeting.

QA records created by this audit that should be removed or hidden before a client demo: catalogue `cat-QAAUDIT-1`, lots `lot-QAAUDIT-001`/`002`, their bids, delivery order `do-uQz8rf4Q_CjFq_Ph`, and a QA selection row for buyer `u-buyer-9`. See doc 10 for the cleanup status.

## Suggested sequence (about 20 minutes, assuming blockers fixed)

| # | Persona | Action | Expected result |
|---|---|---|---|
| 1 | Guest | Open the site, browse marketplace, open a live catalogue, view lots and terms | Catalogue page renders with lots, terms, inspection and documents tabs |
| 2 | Seller | Log in; show workspace, My lots, Live monitor | Dashboard loads, no console errors |
| 3 | Seller | Create lot (verified seller account needed; verify `sell@gmail.com` first or use a verified seed seller) | Lot enters inspection queue; Exec gets a notification |
| 4 | Field exec | Open assigned catalogue, inspect lot, submit report | Report visible to Exec |
| 5 | Exec | Approve lot, build catalogue, assign terms | Catalogue appears as upcoming |
| 6 | Auction manager | Set EMD eligibility, publish, open bidding room | Catalogue live |
| 7 | Buyer | Shortlist, fund EMD from wallet, bid with an auto-bid | Wallet shows EMD locked; bid accepted |
| 8 | Second buyer (`buyer2@ferrobid.in`, set a password first) | Outbid the first buyer | First buyer gets an outbid notification |
| 9 | Auction manager | Live monitor and bid monitor; close | Lot sold; delivery order created |
| 10 | Buyer | Auction status shows won; deposit claim for the balance | Claim visible to Finance |
| 11 | Finance | Verify the claim, record payment, issue invoice | Wallet credited; invoice listed |
| 12 | CEO | Dashboard and approvals | Numbers match the transactions just made |

Steps 3, 4, 5, 6, 10 and 11 were not executed by the audit and must be rehearsed once; steps 7 and 9 were validated at API level only.

## Scenarios with realistic numbers

- HMS 1&2 scrap, 20 MT, start ₹33,000/MT, increment ₹250, reserve ₹34,500: three bids to ₹34,750, sold above reserve.
- Aluminium cuttings, 5 MT, start ₹1,45,000/MT, reserve above the final bid: moves to "subject to approval" to show that path.
- A lot with no bids: closes unsold.
Check each against the tax settings (flat 18% GST and 1% TCS today) before showing invoices to a tax-aware audience (FB-017).

## Do not show

The quick-login panel's break-glass references, the network tab, `#/admin` screens (not tested), the registration form, KYC submission, deposit claim submission.
