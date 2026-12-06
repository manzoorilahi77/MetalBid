# Raw findings log (feeds doc 04). Env: https://ferrobid.famysys.com (demo). Date 2026-12-06.
Evidence scripts: scratchpad rbac.mjs, t1-t5.mjs (API-level, deployed host).

- F-001 SEC P1: demo password <DEMO_PASSWORD> + break-glass pair (super@gmail.com / <BREAK_GLASS_PASSWORD>) hardcoded in shipped JS bundle assets/index-*.js. Demo pw logs in all 8 roles on deployed host. Break-glass login returns 401 on deployed host (not valid there, still shipped). Src: prototype_v2/ferrobid/src/store/constants.ts:159-179.
- F-002 BUG P1: seller lot creation fails. POST /api/mutate lots insert as seller -> 500 ER_NO_DEFAULT_FOR_FIELD. Cause: policy.mjs STAFF_ONLY_FIELDS.lots strips status/catalogue_id for non-staff; lots.status is NOT NULL no default (migration 002). Real client row (lotSubmission.ts planCreateLot) identical to payload tested (status pending_inspection). Verify in UI.
- F-003 AUCTION P0: POST /api/bids has no eligibility check. Accepted bids from buyer with no EMD funded on lot, from the lot's own seller (shill), from finance_admin, ceo, field_exec. bidding.mjs placeBid checks only lot/catalogue live + time + min rate. No role, EMD-funded, KYC, seller!=bidder check. Evidence lot-QAAUDIT-001.
- F-004 BUG P2: rate 1e15 -> 500 ER_WARN_DATA_OUT_OF_RANGE (no upper bound validation). rate null/"" coerced to 0 -> misleading min-bid message.
- F-005 BIZ P2/client decision: increment not enforced as step; 1301 and 1351.555 accepted at increment 50 (only >= current+increment). Fractional paise-level rates accepted.
- OK: concurrent bids serialized correctly (FOR UPDATE); duplicate parallel bids -> single accept; anti-snipe extends; bidderId from token not body; lot id SQL-ish string safe; bidder identity pseudonymised in buyer feed (rival-<hash>).
- F-006 SEC P2: public GET /api/home returns users[] (122 users: name, firm, city, role, bidderId) without auth.
- RBAC GET matrix (rbac.mjs): admin endpoint /api/admin 403 for sub_admin and all others (only super_admin; no working super_admin login). /api/sub only sub_admin. No horizontal gaps found in GET matrix for role endpoints. buyer can GET /api/seller/<own id> and /api/field/<own id> (own id) fine.
- F-007 SEC P2: policy.mjs auditEvents writableBy '*' so any customer can insert audit rows with arbitrary actor/text (forgeable audit trail). To verify.
- F-008 DATA P3: seed wallet ledger entries dated 2027-01-12 (future vs server time 2026-12-06).

## Added later in session 1
- RETRACTED: "blank page at /home/auth" was a false alarm. App uses HashRouter (/#/home/auth). Direct path URLs are not app routes.
- F-009 AUCTION P0: seller can edit own LIVE lot via /api/mutate: reserveRate, increment, startRate, endsAt all accepted (set endsAt 2031 on QA lot, increment 1, start 1). policy.mjs STAFF_ONLY_FIELDS.lots omits these. Bait-and-switch, reserve tampering after bids. Confirmed on lot-QAAUDIT-001.
- F-011 AUCTION P0: POST /api/selections lets a buyer set emd_funded=1 for any lot with no payment (200). saveSelection trusts emdFundedLotIds. Scheduler later releases emd_funded locks at close (scheduler.mjs ~L279-298) so can mis-credit; not yet exploited.
- F-012 SEC P2: frontend HTML (nginx) sends no HSTS and no CSP; only X-Frame-Options SAMEORIGIN, nosniff, referrer-policy. API has good headers. CORS correctly refuses unknown origin. SPA fallback returns 200 text/html for any unknown path including *.map and dotfiles (no leak, but wrong status).
- F-014 SEC P2: /api/uploads accepts entityType/entityId with no ownership check: seller uploaded lot_photo onto another seller's lot-061 and it appeared in public list (deleted my upload). Upload sniffing (rejects html-as-png) and filename sanitising work.
- F-015 UX/CRED P1: login page claims "CERT-In compliant, ISO 27001 certified, 256-bit SSL, 100% KYC Verified, 10,000+ verified users, Rs 500 Cr traded, Escrow-protected payments". Unsubstantiated; platform design says buyers pay sellers directly (no escrow). Client decision / compliance.
- F-016 LAUNCH P0: public "Quick demo access" one-click login for all 8 staff/customer roles on /#/home/auth, shared password in bundle. Must be removed/gated before production.
- Session: refresh rotation with reuse detection works; logout revokes refresh but access token stays valid until 15 min expiry (P3). alg=none and forged-payload JWTs rejected (401).
- Engine OK end to end: lot-QAAUDIT-002 closed by scheduler -> status sold (H1 5000 >= reserve 1500), delivery_order created (material 50000, GST 9000 = 18%, TCS 500 = 1%), winner notification. Post-close bid -> 409 Lot is not live. BUT winner had no EMD (see F-003).
- F-017 UNVERIFIED: deposit-claim insert by buyer returned 500 ER_NO_DEFAULT_FOR_FIELD but my payload used wrong field name (at vs createdAt). Not a defect until retested via UI.

## QA records to clean at end
cat-QAAUDIT-1, lot-QAAUDIT-001, lot-QAAUDIT-002 (+ delivery order, bids, notifications), lot-QAAUDIT-00? ; uploads upl-_JVOr8_79hu1UVVv, upl-v6Rv-kAV_4v5jt30; selection row for buyer-9 on cat-QAAUDIT-1.
## Held back (intrusive scope truncated in user message): forged audit rows, role self-escalation, wallet overwrite, finance credit without maker-checker, cross-tenant writes on real demo records.
