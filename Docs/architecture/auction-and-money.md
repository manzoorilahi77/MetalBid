# Auctions, bidding, EMD, wallets, invoices and RFQs

How the money-bearing parts actually work. File names are under `server/src/` unless stated.

## 1. Auction lifecycle

```
seller submits lot ──▶ pending_inspection ──▶ Field Executive files report ──▶ inspected | flagged | rejected
                                                         │ flagged/rejected go back to the inspector queue
inspected ──▶ Operation Manager approves ──▶ approved ──▶ placed in a catalogue (draft)
catalogue ──▶ Auction Manager schedules ──▶ upcoming ──▶ (CEO approval above the publish-value threshold) ──▶ published
upcoming ──[starts_at]──▶ live ──[ends_at, incl. anti-snipe extensions]──▶ lot closes: sold | sta | unsold
sold ──▶ delivery order (payment_pending) ──▶ paid ──▶ lifting/handover ──▶ completed
sta  = "subject to approval": highest bid below the reserve; the seller accepts or rejects
```

* The state machine is enforced twice: `persistence/policy.mjs` refuses illegal transitions and field edits on `/api/mutate` (lots and catalogues freeze once live), and `jobs/scheduler.mjs` performs the time-driven transitions.
* The scheduler (`tick`) takes a named MySQL lock (`GET_LOCK`), so two processes cannot close the same lot. Every statement is conditioned on the state it expects, so a tick that died half way finishes the job on the next run. Each lot closes in its own transaction.
* `tick` steps: open due catalogues → close due lots → close catalogues whose lots all resolved → flag overdue payments → expire RFQs → prune sessions. It runs in-process every 15 s (`SCHEDULER_INTERVAL_MS`) or from cron via `POST /api/jobs/tick` with `SCHEDULER=off`.

## 2. Bidding

`auction/bidding.mjs#placeBid`, called only from `POST /api/bids`:

1. `bidderId` comes from the token, never the body. The route requires good standing and refuses impersonated sessions.
2. One transaction. The lot row is locked `FOR UPDATE`, so two simultaneous bids serialise and the second is judged against the first's result.
3. `assertEligibleBidder`: the account is a registered buyer, is not the seller of the lot or catalogue, is active and not a defaulter, has KYC verified, and (where the catalogue requires EMD) has a `held` row in `emd_holds` for this lot.
4. Rate rules: finite positive number with at most two decimals; above the current rate by the increment; the platform's jump limits (`bidMaxJumpPct` refuses, `bidConfirmJumpPct` asks for confirmation). A lot's own limits override its catalogue's, which override the platform's.
5. **Anti-sniping.** A bid in the last `anti_snipe_minutes` of a lot pushes `ends_at` out by that many minutes and increments `extensions`. Tender lots have no visible countdown and are exempt.
6. The accepted bid, the lot's new rate/leader/count and the audit row are written together; an event is published to the realtime bus after commit.

Clients may send a bid `type`, but the server records only `manual`, `auto` or `proxy` and treats anything else as manual.

### Auto-bidding (`auction/autobid.mjs`)

A buyer stores a confidential maximum per lot (`auto_bids`). `settleProxies` is closed-form — one pass reaches the final state and repeating it changes nothing:

* participants: every eligible auto-bid plus the current leader (whose standing bid counts as a maximum of its own rate);
* ranked by maximum, ties to the earliest auto-bid (`seq`); a leader without an auto-bid keeps the lead on a tie;
* the winner pays the second-highest maximum plus one increment, capped at their own maximum; if nobody competes the price does not rise;
* it runs inside the lot lock, in the same transaction as the bid or auto-bid change that triggered it, so it serialises with manual bids and with the anti-snipe extension.

The maximum is only ever returned to its owner; the bids it places show the rate only.

## 3. EMD and wallets

* `wallets` (one row per user): `balance`, `emd_locked`. `wallet_ledger`: append-only entries with a unique `(user_id, idempotency_key)`, so a retried request never posts twice.
* **Top-up** is a Finance act. A buyer files a `deposit_claims` row (with proof upload); Finance verifies it against a bank statement line and calls `creditWallet`, which locks the wallet row, writes a ledger entry and updates the balance in one transaction. In demonstrations only (`DEMO_MONEY=1` and never in production), `finance/demoMoney.mjs` can mint a simulated, auto-approved claim.
* **Funding EMD** (`fundEmd`, `POST /api/emd/fund`): for a set of lots in one catalogue, inside the catalogue's EMD window (`emd_opens_at` → `emd_deadline`, unless Finance approved an exemption), lock the wallet row, check the available balance (`balance - emd_locked`), then per lot insert an `emd_holds` row (unique per buyer and lot, amount = the lot's `pre_bid_emd`, which is derived from `emdPct`, `emdMin` and `emdCap` when the catalogue is built), raise `emd_locked` and write the ledger line. A retry with the same `Idempotency-Key` returns the original answer.
* **Release.** At close, every `held` hold on a lot whose buyer did not win is released: `emd_locked` falls, a `emd_release` ledger entry is written, the hold becomes `released`, the buyer is notified. A winner's hold stays against the delivery order.
* **Forfeiture** is a CEO-signed decision (`emd_forfeitures` + `ceo_approvals`). When the forfeiture becomes `applied`, `persistence/mutate.mjs#applyForfeitureMoney` moves the money in the same transaction (once only), writes an `emd_forfeit` ledger entry, marks the hold `forfeited` and puts a good-standing buyer on the watchlist. The client never edits wallets.
* **Payout window.** Withdrawals can only be *requested* inside an administrator-set IST window (`app_settings.withdrawalWindow`: weekdays 0–6, start inclusive, end exclusive). The web app disables the button outside it and `persistence/policy.mjs` refuses the request with `outside_withdrawal_window`. No window configured means no restriction. Finance processing of an already-requested withdrawal is not time-gated.
* **Withdrawals and refunds** are requested by the buyer, reviewed and processed by Finance. Large amounts need a second Finance signature (`withdrawalSecondSignatureFrom`) and CEO approval above the configured thresholds (`ceoRefundFrom`, `ceoForfeitureFrom`).

Money is stored as `DECIMAL`; calculation of tax is done in whole paise (see below).

## 4. Payment, commission, tax and invoices

* **Delivery order.** On close, for a sold lot the scheduler computes `material_value = h1_rate × quantity`, resolves the tax rates (`finance/tax.mjs#resolveRates`: a matching `tax_rules` row, otherwise the flat `gstPct`/`tcsPct` in `financeConfig`) and inserts the order with a payment window (`paymentWindowDays`).
* **Tax** (`finance/tax.mjs`): everything in integer paise. GST is split into CGST + SGST when the seller's and buyer's GSTIN state codes match, otherwise IGST; TCS is charged on the taxable value; reverse charge is a rule attribute. The rates are a decision for a Chartered Accountant (D3) and live as data in `tax_rules`.
* **Buyer payment.** Finance records a payment against the order; the server then issues the buyer invoice. Payment progress is tracked by `paid_amount`.
* **Invoices** (`finance/invoices.mjs`): number from `invoice_sequences` (`FB/INV/<FY>/<n>` for buyer invoices, `FB/RCP/<FY>/<n>` for commission receipts), bumped in the same transaction so the series has no gaps. Amounts always come from the delivery order and the tax module, never the request. One live invoice per order and kind (unique key); an issued invoice is never edited — it is cancelled or reissued (old one kept, marked superseded).
* **Commission.** The platform earns a seller commission (`sellerCommissionPct`, default 10 %) and buyer premium (`buyerPremiumPct`, default 1 %); buyers pay sellers directly, so Finance has no payout screen. Finance confirms a seller's commission against the bank (`commission_settlements`) and the server issues the commission receipt (no GST/TCS on the receipt — flagged for the CA).

## 5. RFQ (buyer requirements) — `services/rfq.mjs`

* A KYC-verified, active, good-standing buyer posts a requirement with a quote deadline.
* A verified seller quotes once per requirement while it is open; never on their own; sellers see only their own quote. The buyer appears to sellers as a Bidder ID until award.
* Only the posting buyer accepts a live quote: that quote is awarded, the others rejected, the requirement closed, everyone notified.
* The scheduler expires open requirements past their deadline. Staff may cancel with a reason.
* No commission or payment is attached to an RFQ; the trade proceeds directly between the parties and the award is the platform's record.

## 6. Approvals (CEO and delegates)

`ceo_approvals` rows are requested by staff and decided by the CEO or a live delegate (delegation is data in `app_settings.ceoDelegation`). `persistence/policy.mjs` stamps the decider and refuses decisions by the requester. Thresholds that route a decision to the CEO — publish value, refund, forfeiture, withdrawal second signature — are in `financeConfig` (`services/settings.mjs#DEFAULT_FINANCE_CONFIG`).
