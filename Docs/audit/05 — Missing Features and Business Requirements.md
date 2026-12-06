# 05 — Missing Features and Business Requirements

Three classes are kept apart: (A) required for the product to work as designed, (B) legal or regulatory items to confirm, (C) optional enhancements and client decisions. Section B was NOT verified against government sources in this session; each line is a question to settle with a GST/tax professional and the official portals (CBIC/GST portal, Income Tax Department, Karnataka government), not a statement of law.

## A. Needed for the existing design to work

| # | Item | Why | Evidence |
|---|---|---|---|
| A1 | Registration endpoint, real OTP, pending-approval state | Nobody can join | FB-007 |
| A2 | Server-side notification fan-out and customer self-service writes | Deposits, KYC, lot submission do not persist | FB-004 |
| A3 | Real KYC document upload and review; GSTIN/PAN/IFSC validation | Seller onboarding | FB-009 |
| A4 | Bidder eligibility, EMD enforcement and conflict-of-interest rules on the server | Auction integrity | FB-001, FB-003 |
| A5 | Lot term locking after catalogue | Auction integrity | FB-002 |
| A6 | Password reset request by email (only admin-issued temporary passwords exist) | Account recovery | No `/api/auth/forgot` |
| A7 | Email/SMS/WhatsApp delivery for outbid, win, payment due, KYC result | Notifications exist only in-app | No provider code found |
| A8 | Invoice document (PDF) with numbering | `invoices` entity exists; no generator found | Not tested |
| A9 | Catalogue documents (terms, inspection reports, annexures) | The public page expects `cat.documents` | FB-008 |
| A10 | Error boundary and a visible "write failed" state in the client | Silent data loss | FB-004, FB-008 |
| A11 | Super Admin working credential and tests of `/admin/*` | Untested screens | Not tested |

## B. Karnataka / India items to confirm (not verified)

- GSTIN: format, checksum and state code (29 for Karnataka) at registration; verification through the GST portal or an approved GSP.
- PAN consistency with the GSTIN, and PAN/Aadhaar-based identity where required.
- Tax on sales: rate by commodity (ferrous scrap, non-ferrous, coal, fly ash, chemicals, used oil), HSN codes, CGST+SGST for intra-state and IGST for inter-state supply, place of supply, whether the platform or the seller is the invoicing party, and whether reverse charge applies to any seller class. The code uses a single 18% and a single 1% TCS on the pre-GST value, rounded to whole rupees, and cites 206C(1H) in a label. Confirm section, rate and base.
- E-invoicing and e-way bill: applicability thresholds for each party and consignment; weighbridge and vehicle data capture for e-way bills.
- Commission: platform's own GST on commission, and TDS provisions on payments to sellers if applicable.
- IT Act / DPDP Act obligations for stored KYC and bank data; the privacy policy and terms pages exist but their legal text was not reviewed.
- Auction rules: EMD forfeiture and refund timelines, bid validity period, dispute resolution venue, grievance officer (a Grievance page exists).
- Hazardous material handling and registrations (the form has a "Hazardous / regulated" toggle; no further fields).
- Time zone: all timestamps are stored in UTC ISO strings; confirm IST display everywhere (the dev database note says the shared MySQL runs on EDT).
- Number format: INR with Indian grouping is used (`₹16,50,000`); confirm on every screen and export.

## C. Client decisions and optional enhancements

1. Increment rule: exact multiples versus minimum step; whole rupees (FB-015).
2. Whether sellers may bid on other sellers' lots, and whether staff may ever bid (recommended: no).
3. Reverse auctions / RFQs / tenders for buyers: only the sealed `tender` catalogue type exists. Decide if buyer-initiated requirements are in scope.
4. Payment model: manual UTR claims versus a gateway or virtual accounts per buyer. Resolve the "escrow" wording (FB-010).
5. EMD policy: amount basis (code default is a per-lot figure, the form hints "~5% of lot value"), refund timing, forfeiture rules and exemptions.
6. Kannada UI (no localisation framework exists; strings are hardcoded English).
7. Karnataka location master data: districts and industrial areas (yards are free text, master yards table exists).
8. Material specifications: category and grade lists are fixed in the form; decide whether grades should come from a master list with specifications (IS/BIS references), tolerances and photo requirements.
9. Weighbridge integration, loading/transport responsibility fields and quantity tolerance bands.
10. Mobile app (footer badges) versus responsive web.
11. Seller-side analytics and exports; CSV bulk upload is shown on Create lot ("Bulk upload (CSV + photos)") and was not tested.
12. Social login (buttons present, no server route).

## D. Additions after session 2 (2026-12-06)

Section B is now researched in `appendices/C — India Karnataka Compliance Research.md` (public sources, items marked unverified need a CA or counsel). The client decisions in section C are numbered D1 to D10 in `08 — AI Implementation Master Plan.md` section 3, with the defects each one blocks.

Missing functionality found by running the workflows (all needed for the existing design to work):

| # | Item | Evidence |
|---|---|---|
| A12 | Server-side proxy (auto) bidding and a persisted outbid notification | FB-029 |
| A13 | Server-authoritative invoice service with numbering sequence, tax engine and PDF | FB-053, FB-017 |
| A14 | Payment evidence: link payment confirmation to a verified deposit claim or bank-statement line; partial payments | FB-064 |
| A15 | EMD ledger with holds, release, application and forfeiture; refund workflow | FB-003, FB-035 |
| A16 | Visible persistence status (saved, saving, failed) and failure recovery in the UI | FB-036, FB-054 |
| A17 | Cross-role live refresh (entity-changed events) | FB-065 |
| A18 | Server-side publish gate for above-threshold catalogues and visible CEO approvals to the publishing desk | FB-051 |
| A19 | Hydration of notifications and seller records for every role | FB-044, FB-045 |
| A20 | Profile editors (mobile, firm, GSTIN, PAN, base, contact) and notification preference persistence | FB-060 |
| A21 | Audit export that works and matches the ledger | FB-059 |
| A22 | Assignment enforcement for field inspections | FB-061 |
| A23 | Terms acceptance records per user, catalogue and version | FB-041 |
| A24 | Staff pagination, filters and server-side aggregation for KPIs | FB-066, FB-052 |
| A25 | Backups, restore drill, monitoring and scheduler health | doc 07 |
