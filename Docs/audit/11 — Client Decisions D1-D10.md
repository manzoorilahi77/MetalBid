# 11 — Client Decisions D1–D10 (for owner review)

Prepared 2026-12-06 on branch `shafwan_prototype6`. These ten decisions are commercial, financial, tax or legal choices. The implementation does not finalize any of them. Where a fix depends on one, the code is built with a configurable setting, server-side validation and an audit trail, and a conservative default that preserves today's behaviour. The "enable" step waits for the owner's answer. Items marked CA or counsel must be confirmed by a Chartered Accountant or a lawyer; nothing here is tax or legal advice.

All rupee figures in the examples are illustrative. They use a realistic Karnataka B2B scrap auction: a Peenya (Bengaluru) fabricator selling 100 MT of HMS 1&2 steel scrap at a reserve of ₹36,000 per MT, bought by a Ballari re-roller.

Current configurable defaults in the app (`DEFAULT_FINANCE_CONFIG`): EMD 5% of lot value, minimum ₹10,000, cap ₹5,00,000; GST 18% flat; TCS 1%; payment window 7 days; buyer premium 1%; seller commission 10% of the amount above the seller's reserve; CEO sign-off needed for publishing catalogues of ₹50 lakh or more, refunds from ₹2.5 lakh, forfeitures from ₹1.5 lakh; second Finance user for withdrawals from ₹2 lakh.

---

## Summary table

| ID | Decision | Recommended option | Confirmation mandatory? | Fixes it unblocks |
|---|---|---|---|---|
| D1 | Bid increment rule | Minimum step (today), plus an optional maximum jump per lot | Yes | FB-015 |
| D2 | EMD policy | Platform-held EMD ledger, forfeiture only on CEO-approved default, release within 24 hours | Yes, with counsel | FB-003 (enable), FB-048, FB-062 |
| D3 | Tax treatment | Tax rules table per category and HSN, calculated on the server; rates entered by the CA | Yes, with CA | FB-017, FB-053, FB-064 |
| D4 | Payment model and commission basis | Buyers pay sellers directly; platform charges commission only; commission on the amount above reserve (today) | Yes | FB-052, FB-064 |
| D5 | Leader re-bid and auto-bid semantics | Block manual re-bid by the current leader; server-side proxy bidding with a visible maximum | Yes | FB-029, FB-063 |
| D6 | Publish-now rule and EMD window | No publish-now; minimum 24 hours between publication and bidding start | Yes | FB-062 |
| D7 | OTP, e-mail, SMS providers and identity checks | E-mail and SMS OTP through a DLT-registered provider; GSTIN format and checksum now, API verification later | Yes | FB-007, FB-009, FB-038 |
| D8 | Demo access | Keep one-click role login only in a build flagged `VITE_DEMO=1`, never in the production build | Yes | FB-006 |
| D9 | Trust claims, subscription funnel and legal copy | Remove unsubstantiated claims and the fake paid subscription; counsel approves the rest | Yes, with counsel | FB-010, FB-039, FB-048 |
| D10 | Data retention and grievance officer (DPDP) | Retention table by data class and a named grievance officer; counsel to confirm periods | Yes, with counsel | FB-049 |

---

## D1 — Bid increment rule

**Current behaviour.** The server accepts any bid that is at least the current rate plus the lot's increment (the first bid must be at least the start rate). A bid of ₹36,437 on a ₹36,000 lot with a ₹500 increment, then ₹36,500 minimum, is refused; a bid of ₹36,537 is accepted. Tender lots are sealed single bids and are not affected.

**Problem.** The platform's own text and some seller expectations suggest bids should move in exact steps (₹36,500, ₹37,000). With the current rule, odd amounts such as ₹36,537 are allowed, and a very large jump (for example ₹3,60,000 per MT by a typing mistake) is also accepted, because there is no upper bound. Both create disputes.

**Options.**
- A. Keep the minimum-step rule (today). Simple and flexible.
- B. Exact multiples: bid must equal start rate plus a whole number of increments.
- C. Minimum step plus a maximum jump (for example no more than 20% above the current rate without a confirmation step).
- D. B and C together.

**Recommendation.** A plus an optional per-lot maximum jump, with a confirmation prompt in the interface for large jumps (a combination of A and C). Exact multiples (B) add friction in a market where buyers quote round per-MT prices.

**Reason.** It keeps working behaviour, removes the fat-finger risk, and every setting is per lot and configurable, so B can be turned on later without code changes.

**Example.** Lot of 100 MT HMS at ₹36,000 per MT, increment ₹500. Buyer A bids ₹36,500. Buyer B mistypes ₹365,000. Today the server accepts it and B becomes the leader, with a contractual liability of about ₹3.65 crore. With C, B gets a confirmation prompt and the server refuses jumps above the configured limit.

**Financial and operational implications.** No money moves differently. A maximum jump reduces disputes and EMD forfeiture arguments. Sellers see slightly slower price discovery on lots that move fast.

**Affected roles.** Buyer, Seller, Auction Manager (sets increment and jump at lot or catalogue level), Operation Manager (reviews lot terms).

**Defects and dependencies.** FB-015 (rate validation, which is already planned in FB-014 and is not blocked). Needs a new optional column for the jump, in migration 013.

**Confirmation mandatory?** Yes, because it changes the rules bidders agree to.

---

## D2 — EMD policy

**Current behaviour.** EMD is computed as 5% of lot value, within ₹10,000 to ₹5,00,000, and is "funded" from a buyer's wallet balance. Today the client can mark a lot as funded without any debit (FB-003), and the scheduler can release a hold that never existed, adding money to the wallet. There is no forfeiture workflow tied to the failure to pay; forfeiture needs a CEO sign-off above ₹1.5 lakh. The wallet top-up is not connected to a bank.

**Problem.** The EMD policy (how much, who holds it, when it is lost, when it is returned) is not decided, so the code cannot be both correct and compliant. A platform that holds buyer money in its own account may be operating a payment or escrow arrangement that is regulated (see Appendix C; counsel to confirm).

**Options.**
- A. Platform-held, pooled wallet ledger (money in the platform's bank account; each EMD is a ledger hold).
- B. Direct-to-seller EMD (buyer pays EMD to the seller's account; the platform only records it).
- C. Bank guarantee or other instrument in place of cash for large buyers.
- D. No EMD for approved repeat buyers (exemption list, which exists today).

**Recommendation.** Build the ledger for A so that every rupee is traceable, but keep the money-movement mode switchable (A, B or exempt) per catalogue. Enable A only after counsel confirms the structure. Forfeiture only on a documented default (no payment within the payment window), with CEO sign-off above the configured limit. Release non-winners' EMD within 24 hours of close (the configured `emdReleaseHours`).

**Reason.** It fixes the integrity defect now (no free EMD, no minted money), whichever legal structure is chosen, and avoids hardcoding a policy that counsel might change.

**Example.** Catalogue of 5 lots, total reserve ₹1.8 crore. A Ballari buyer funds ₹5,00,000 (cap) EMD for the 100 MT lot. They lose the auction: the hold is released to the wallet within 24 hours with a ledger row. They win but do not pay within 7 days: EMD of ₹5,00,000 is forfeited after a CEO-approved request, because the amount exceeds ₹1.5 lakh.

**Financial and operational implications.** Platform holds customer money in A, which needs a bank account, reconciliation, and possibly RBI-regulated arrangements. B has no platform liability but weakens enforcement. Finance needs daily reconciliation either way.

**Affected roles.** Buyer, Finance, CEO (forfeiture and refund sign-off), Auction Manager (exemptions), Super Admin (configuration).

**Defects and dependencies.** FB-003 (technical fix proceeds with the ledger regardless), FB-048 (compliance), FB-062 (window rule), FB-035 (wallet credit idempotency). Migration 014.

**Confirmation mandatory?** Yes, with counsel for the money-holding structure and the forfeiture clause.

---

## D3 — Tax treatment

**Current behaviour.** One flat GST rate (18%) and one flat TCS rate (1%) are applied from configuration. The server accepts invoice tax amounts typed by the client (FB-053). Place of supply, HSN codes and reverse charge are not modelled.

**Problem.** Scrap sales are taxed by HSN and by the status of the seller (registered or unregistered), and TCS rates and who collects them have changed (Appendix C notes a 2% TCS on scrap from 1 April 2026, which is not yet verified). A flat rate will be wrong for some lots, and client-supplied tax is a fraud risk.

**Options.**
- A. Configurable tax rules table: category and HSN, GST rate, effective dates, TCS rule; the server calculates all tax. CA fills in the values.
- B. Keep the flat rates and show them as "indicative", with tax calculated outside the platform.
- C. Platform acts only as a facilitator; the seller issues the tax invoice and the platform invoices only its commission.

**Recommendation.** A for the build (server-side calculation, rules table, intra-state versus inter-state split, reverse-charge flag, paise precision), with the values left for the CA. If the CA prefers C, the same table drives the commission invoice.

**Reason.** It removes client-supplied tax now and keeps all rates as data, so a rate change is not a code deployment.

**Example.** 100 MT of ferrous scrap sold by a registered Peenya seller to a Ballari buyer (both in Karnataka): CGST plus SGST apply. The same lot sold to a Chennai buyer is IGST. If the seller is unregistered, reverse charge may apply. The platform needs the correct HSN and rate for each case; the CA confirms them.

**Financial and operational implications.** Totals on invoices, delivery orders and dashboards change when real rules are loaded. E-invoicing and e-way bill thresholds may apply (CA to confirm).

**Affected roles.** Finance (invoicing), CEO (reports), Seller (settlement), Buyer (amount due).

**Defects and dependencies.** FB-017, FB-053, FB-064; migration 016. Build proceeds; enable after values are supplied.

**Confirmation mandatory?** Yes, with a CA, before any real invoice.

---

## D4 — Payment model and commission basis

**Current behaviour.** Buyers pay sellers directly. The platform collects only a commission (10% of the amount above the seller's reserve, on lots the seller accepted) and a 1% buyer premium. There is no seller payout screen. The Finance and CEO dashboards cannot calculate commission because the reserve price is hidden from their data feeds (FB-052, shown as ₹NaN).

**Problem.** The commission basis (above reserve versus total hammer value) and whether the platform ever touches sale proceeds are business choices. They change which numbers must be shown to Finance and the CEO and what documents are issued.

**Options.**
- A. Direct payment; commission on the amount above reserve (today).
- B. Direct payment; commission on the full hammer value.
- C. Platform collects the full sale price and pays the seller (escrow-like).

**Recommendation.** A, as the application already implements it, with the server computing commission and sending only the result to Finance and CEO (the reserve itself stays hidden from them).

**Reason.** It fixes the NaN defect without exposing reserve prices and without adding a regulated money-handling role. C requires counsel and a payments partner.

**Example.** 100 MT cleared at ₹38,000 per MT against a ₹36,000 reserve. Hammer value ₹38 lakh; amount above reserve ₹2 lakh; commission 10% = ₹20,000. Under B, 10% of hammer value would be ₹3.8 lakh, a very different outcome for the seller.

**Financial and operational implications.** The platform's revenue forecasts and the seller's expectations both depend on this. Under A there is no payout reconciliation but there is a collection risk on commission.

**Affected roles.** Seller, Finance, CEO, Buyer (premium), Super Admin (rates).

**Defects and dependencies.** FB-052, FB-064; D3 for the invoice content.

**Confirmation mandatory?** Yes.

---

## D5 — Leader re-bid and auto-bid semantics

**Current behaviour.** The current leading bidder can bid again on the same lot (self-outbid), which raises the price against themselves (FB-063). Auto-bid settings are saved but never executed by the server (FB-029); only the browser simulates them, so they do nothing when the buyer is offline.

**Problem.** Self-outbid wastes a buyer's money and can be used to inflate prices. Auto-bid that does not run is a broken promise to the buyer.

**Options.**
- A. Block manual re-bids by the leader; leader may only change their maximum (auto-bid).
- B. Allow re-bids (today).
- C. Implement server-side proxy bidding: the buyer sets a hidden maximum; the server bids the minimum needed up to that maximum.

**Recommendation.** A and C together, using the same serialized bid path, so proxy bids obey every eligibility and EMD rule and produce notifications.

**Reason.** It matches how buyers expect auctions to work and removes the browser-only simulation.

**Example.** Buyer A leads at ₹37,000 with a hidden maximum of ₹38,500. Buyer B bids ₹37,500. The server automatically raises A to ₹38,000 (B's bid plus one increment) and notifies B that they were outbid.

**Financial and operational implications.** More bids per lot, higher final prices on contested lots, and more load. The maximum counts toward EMD sizing if the policy ties EMD to the maximum (to be decided under D2).

**Affected roles.** Buyer, Auction Manager (visibility into proxy settings, not the maximum), Seller (benefits).

**Defects and dependencies.** FB-029, FB-063, FB-042; uses the approved `placeBid` exception.

**Confirmation mandatory?** Yes.

---

## D6 — Publish-now rule and EMD window

**Current behaviour.** An Auction Manager can publish a catalogue immediately, leaving buyers no time to deposit EMD before bidding opens (FB-062). The EMD window is controlled by catalogue dates and exemptions, but nothing enforces a minimum gap.

**Problem.** Bidders who have not had time to fund EMD are shut out, which is unfair and exposes the platform to disputes, particularly on high-value catalogues.

**Options.**
- A. Forbid publish-now; require a minimum gap (for example 24 or 48 hours) between publication and the first lot start.
- B. Allow publish-now for catalogues with no EMD requirement or only exempt buyers.
- C. Leave as is.

**Recommendation.** A with a configurable minimum gap (default 24 hours), and B for catalogues where every lot has no EMD.

**Reason.** Fair notice is the commonest basis for challenging an auction result.

**Example.** A catalogue of Hubballi foundry scrap published at 10:00 for a 11:00 start gives buyers one hour to fund EMD. With A it cannot start before 10:00 the next day.

**Financial and operational implications.** Slower time to market for urgent lots; fewer bidder disputes.

**Affected roles.** Auction Manager, CEO (sign-off above ₹50 lakh), Buyer, Seller.

**Defects and dependencies.** FB-062, FB-051 (CEO approval visibility), D2.

**Confirmation mandatory?** Yes.

---

## D7 — OTP, e-mail, SMS providers and identity checks

**Current behaviour.** Registration and OTP are client-only: any six digits are accepted and no server record is created (FB-007). Forgot password and change password are also client-only (FB-038). GSTIN and PAN are not validated (FB-009).

**Problem.** There is no real way to verify who a bidder is. Commercial SMS in India needs registration (TRAI DLT) with approved templates, and some checks (GSTIN, PAN, bank account) need a paid verification API or manual review.

**Options.**
- A. Provider choice: a DLT-registered SMS aggregator and an e-mail service, or e-mail OTP only at first.
- B. Identity checks: format and checksum validation only, with manual review by Sub-Admin; or automatic GSTIN/PAN API verification.
- C. Which checks are mandatory before a buyer may bid (GSTIN, PAN, bank account, address proof).

**Recommendation.** Build the provider abstraction and real server-side OTP with a development console driver now. In production use e-mail OTP first and SMS after DLT approval. Make GSTIN format and checksum, PAN format and a manual KYC document review mandatory; add API verification later. Required before bidding: approved KYC and (where required) an EMD.

**Reason.** It closes the fake-registration hole without waiting for provider contracts.

**Example.** A new Mangaluru buyer registers with an e-mail and mobile number, receives a six-digit OTP (hashed server-side, five attempts, ten-minute expiry), uploads GST and PAN documents, and a Sub-Admin approves the account before the first bid.

**Financial and operational implications.** Per-message SMS cost; manual review workload; faster onboarding if API verification is added.

**Affected roles.** All new customers, Sub-Admin (KYC), Super Admin (provider settings).

**Defects and dependencies.** FB-007, FB-009, FB-038, FB-023; migration 015.

**Confirmation mandatory?** Yes, for provider selection and the mandatory checks.

---

## D8 — Demo access

**Current behaviour.** The shared demo password and one-click role login ship in the public browser bundle (FB-006), so anyone can sign in as any role on the live demo, including Super Admin's break-glass account.

**Problem.** The same bundle must not ever reach real users. At the same time the client demonstration uses one-click role switching.

**Options.**
- A. Remove demo login entirely; use individual accounts for the client.
- B. Keep one-click demo login only in a separate demo build flagged `VITE_DEMO=1`, with unique passwords everywhere else and the production build checked by a script.
- C. Keep as is.

**Recommendation.** B. Rotate every seeded account password, remove the break-glass credential from the client, and add a build check that fails if the demo password or flag appears in a production bundle.

**Reason.** The client demonstration remains easy and the production risk is removed.

**Example.** For the owner's presentation in Bengaluru, the demo build shows the role grid; the production build at the real domain has a normal sign-in form only.

**Financial and operational implications.** None directly; avoids unauthorised actions that would have financial effect.

**Affected roles.** All.

**Defects and dependencies.** FB-006, FB-043 (time-travel widget), FB-047.

**Confirmation mandatory?** Yes.

---

## D9 — Trust claims, subscription funnel and legal copy

**Current behaviour.** The public site makes claims (Pan-India reach, escrow-style protection, company identifiers) that the application does not substantiate, and shows a paid-subscription flow with card, UPI and CVV fields that is not connected to a payment gateway (FB-010, FB-039).

**Problem.** Unsubstantiated claims and a fake payment form can mislead users and attract regulatory and consumer-protection exposure; collecting card details in a non-compliant form is a serious risk.

**Options.**
- A. Remove claims and the fake funnel until they are real.
- B. Keep claims after counsel and the client supply evidence (CIN, GSTIN, escrow arrangement, coverage list).
- C. Replace the funnel with a "contact us" request.

**Recommendation.** A and C now; B when evidence exists. Counsel approves terms of use, privacy notice and auction rules text.

**Reason.** Removing misleading content costs nothing and removes the exposure.

**Example.** The site says "Escrow-protected payments across India". Until an escrow arrangement exists (see D2), the sentence is replaced with "Registered buyers and sellers in Karnataka".

**Financial and operational implications.** Possible short-term loss of marketing appeal; no regulatory exposure.

**Affected roles.** Guests, Buyers, Sellers, CMS editors (Super Admin, CEO sign-off for pricing pages).

**Defects and dependencies.** FB-010, FB-039, FB-048.

**Confirmation mandatory?** Yes, with counsel.

---

## D10 — Data retention and grievance officer (DPDP)

**Current behaviour.** The application stores user, KYC, bid, financial and audit data indefinitely and has no deletion or export process, no consent record, and no named grievance officer (FB-049).

**Problem.** India's Digital Personal Data Protection Act and Rules (Appendix C) require notice, consent, a contact for grievances and defined retention. Tax and accounting records must also be retained for statutory periods, so deletion rules must be per data class.

**Options.**
- A. Retention table per data class (KYC documents, bids, invoices, audit log, OTP logs), with legal minimums and automatic archival.
- B. Retain everything and add an erasure request process.
- C. Appoint a grievance officer and publish a notice immediately, retention later.

**Recommendation.** C immediately and A after counsel supplies the periods. The build adds consent and terms acceptance records and a data export and erasure request workflow that respects statutory holds.

**Reason.** It meets the notice and grievance expectations first, and avoids deleting records that tax law requires.

**Example.** A Mysuru buyer closes their account. Their KYC documents are archived and removed after the retention period, but their invoices and bids remain for the accounting period.

**Financial and operational implications.** Storage and operational overhead; reduced breach liability.

**Affected roles.** Everyone with an account; Super Admin (operates requests), Sub-Admin (KYC records).

**Defects and dependencies.** FB-049, FB-041 (terms acceptance); migration 015.

**Confirmation mandatory?** Yes, with counsel.

---

## What proceeds while decisions are pending

Implementation continues on every defect that does not depend on a decision: build and crash fixes, persistence, server write policy, CEO approval security, privilege escalation, bid eligibility (seller, role, KYC, EMD hold from the existing ledger), EMD and wallet integrity, rate validation, invoice numbering and concurrency, NaN dashboards, secrets handling, hardening. Decision-dependent parts are built with a configurable setting and an audit trail and left disabled or on today's behaviour until the owner answers.
