# Frontend audit (read-only) - FerroBid
Repo S:\FamySys\MetalBid, frontend `prototype_v2/ferrobid` (FE), server `server/src/api`. Paths are relative to `prototype_v2/ferrobid/src` unless prefixed `server/`.
Evidence is source-level. "Unverified" = reasoned from code, not run in a browser.

## 0. Command results
| Command | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.app.json` | FAIL, 1 error: `src/pages/cms/Blocks.tsx(547,17) TS2322 Property 'ref' does not exist on type TextareaHTMLAttributes` (a Textarea given `ref` that the component does not forward). `npm run build` runs `tsc -b`, so a clean production build fails on this. Local dist is dated Dec 3. |
| `npm test` (vitest) | 2 failed, 413 passed, 8 skipped (423 tests, 24 files, 2 files failed). Failures: `tests/store/session.characterization.test.ts:10` expects `u-buyer-1`, gets `u-buyer-9`; `tests/store/admin_workflows.characterization.test.ts:453` expects 'approved', gets 'pending'. Cause: the recent commit repointed `ROLE_DEMO_USER` (`store/constants.ts:23-33`, buyer = `u-buyer-9`) and tests were not updated (second failure probably the same cause, unverified). |
| `npm audit --omit=dev` (FE) | Default registry URL is plain http and npm answers 426; re-run with `--registry=https://registry.npmjs.org/`. 4 high: `react-router` / `react-router-dom` (7.12.0-pre.0 to 7.18.4; advisories mostly RSC/SSR, but open-redirect and meta-refresh XSS ones exist), `d3-color` (ReDoS, via d3-scale/recharts), `source-map-js`. `npm audit fix` available. |
| `npm audit --omit=dev` (server) | 3: `proxy-addr` CRITICAL (IP spoofing via IPv4-mapped IPv6 trust subnet; relevant to IP-keyed rate limits and login throttling behind nginx), `body-parser` high (DoS on compressed body), `qs` moderate. `npm audit fix` available. |

## 1. FB-004 silent loss - persist.ts anatomy
How batches are built (`api/persist.ts`):
- `startPersistence()` subscribes to the zustand store; `diffSlice()` compares object identity before/after per slice and emits `{entity, op, row}` (L77-100; subscriber L195-230). Ops go to `queue`; wallets to `walletQueue`; selections to `selectionQueue`; settings to `settingQueue`. `schedule()` is a 120 ms debounce (L186).
- `flush()` (L150): one `POST /api/mutate {ops}` (atomic on the server), then `POST /api/wallets` per wallet (L167), `/api/selections`, `/api/settings/:key`.
- A store action calls `get().audit()`, `notify()`, `notifyRole()` after `set()`. They write the `auditEvents` and `notifications` slices, so they land in the SAME batch as the business row.

Failure handling (L170-185):
```
} catch (err) {
  queue = [...ops, ...queue]                       // L174 batch put back at the FRONT
  for (const w of wallets) walletQueue.set(...)    // L175
  setStatus({ pending: queue.length, failed: err instanceof ApiError ? err.message : 'Could not save changes' })
} finally {
  inFlight = false
  if (queue.length && !timer) schedule()           // L184
}
```
Why the UI shows success:
1. Optimistic: the store `set()` already ran and the page rendered "Under review" before any request. There is no rollback for `/api/mutate` failures (rollback exists only for `placeBid`/`fundEmd` inside `installServerActions`).
2. The failure goes only into module state `status.failed`. `usePersistStatus()` (L276) is exported but NEVER imported by any component (grep: the only importer of persist exports is `main.tsx:4`, which takes `flushNow, installServerActions, startPersistence`). The header comment promises "an indicator in the header"; it does not exist.
3. Retry is unbounded and has no backoff: every ApiError (including 403/400 that can never succeed) is re-queued and `finally` re-schedules at 120 ms while ops remain. It loops until reload, bounded only by the 240/min mutate rate limit (then 429s).
4. Head-of-line poison pill: re-queued ops sit in front of every later action. After one customer action that includes a staff notification, every later valid write in that session (e.g. a watchlist toggle) is merged into the same rejected batch, so nothing saves for the rest of the session. A reload drops both the in-memory queue and the optimistic state.
5. `SERVER_OWNED` is named in the header comment (L22) but is not defined anywhere. So `fundEmd`, `topUpWallet`, `requestWithdrawal`, `cancelWithdrawal` change the `wallets` slice, the diff queues the wallet, and `POST /api/wallets` is `requireRole('finance_admin', ADMIN_ROLES)` (`server/src/server.mjs:307`), so a buyer always gets 403 on that step (N-102, N-103).
6. `postJson` (L289) is the only place a server rejection produces a rollback and toast, and only for bids and EMD.

Minimal fix spec (FE):
- (a) In `flush` catch: if `err instanceof ApiError` with status 400-499 except 401/408/429, do not re-queue; revert the touched slices (re-run the role hydration hook or restore `previous` rows) and push a danger toast with `err.message`. Re-queue only status 0, 5xx, 429, with exponential backoff (1s, 2s, 4s, cap 30s, max 5 attempts).
- (b) Mount `usePersistStatus()` in `layout/Chrome.tsx` and show a sticky banner when `failed != null`.
- (c) Stop customers queuing notifications addressed to other users: in `diffSlice`, drop `notifications` ops whose `userId !== currentUser.id` (server fans out instead, per FB-004 fix).
- (d) Define `SERVER_OWNED = ['wallets']` for non-finance roles so wallet diffs are not posted by customers.
- (e) vitest case: stub `apiPost` to reject with `ApiError('forbidden', 403)`; assert no re-queue, `status.failed` set, state reverted.

### 1.1 Table: customer-fired actions -> entities written -> expected server verdict
Verdicts apply `authorizeOps` (`server/src/api/policy.mjs` L113-206). Rules: `writableBy` (entities.mjs); `notifications` is `['*']` but OWNERSHIP forces `user_id == caller` on insert, else `deny('You can only create records for yourself')` (policy.mjs L173); `auditEvents` is `['*']` with no OWNERSHIP, so accepted (and forgeable, FB-016); `STAFF_ONLY_FIELDS` are silently stripped (L188-193); `users` is not writable by customers; the first violation aborts the whole batch (HTTP 403). "Batch 403" = whole `/api/mutate` batch rejected.

| Action (file:line) | Role | Entities written by the diff | Expected server verdict |
|---|---|---|---|
| submitDepositClaim (buyerSlice.ts:260) | buyer | depositClaims, auditEvents, notifications to every finance_admin user (`notifyRole('finance_admin')` L269) | Batch 403 "You can only create records for yourself" (matches the audit evidence). |
| registerBankAccount (buyerSlice.ts:251) | buyer, seller | bankAccounts (status stripped), auditEvents, notifications to finance | Batch 403 (L257). Without the notify it would still risk a NOT NULL `status` error (FB-005 class, unverified). |
| requestWithdrawal (buyerSlice.ts:273) | buyer, seller | withdrawalRequests, wallets (local debit), auditEvents, notifications to finance | Batch 403 (L301); wallets step would also 403. UI shows balance already debited. |
| cancelWithdrawal (buyerSlice.ts:305) | buyer | withdrawalRequests (`status` stripped so the cancel is ignored), wallets (local refund), audit, notifications to finance + self | Batch 403 (L319); wallets 403. Local wallet shows a refund that never persisted. |
| requestEmdExemption (buyerSlice.ts:323) | buyer | emdExemptionRequests, audit, notifications to auction_manager/exec_manager/sub_admin + self | Batch 403 (L335). |
| bookInspectionSlot (buyerSlice.ts:161) | buyer | inspectionSlots, audit, notifications to exec/sub (+ field exec) | Batch 403 (L168-169). |
| submitKyc (buyerSlice.ts:172; BecomeSeller.tsx:239) | buyer, seller | users (`kycStatus` 'pending'), audit, notifications self + exec/sub | `users` not writable by buyer/seller: 403 "Your role cannot change users" (policy.mjs L136). Form data is never read (N-107). |
| recordWeighment (buyerSlice.ts:214) | buyer declares weight | deliveryOrders (weighed_qty/weighed_by_id/at stripped), audit, notifications to exec/sub | Batch 403 (L233). |
| completeLifting (buyerSlice.ts:238) | buyer | deliveryOrders (`stage` stripped), audit, notifications to exec/sub | Batch 403 (L248). |
| advanceDeliveryOrder (buyerSlice.ts:187; AuctionStatus.tsx:349,359) | buyer | deliveryOrders `stage` | 200 but `stage` stripped: silent no-op. UI advances, DB does not. |
| toggleLiftingChecklistItem (buyerSlice.ts:199) | buyer | deliveryOrders.liftingChecklist (own rows) | 200 OK. |
| fundEmd (buyerSlice.ts:76; wrapper in persist.ts) | buyer | wallets, selections, notifications (self); plus server-owned `/api/emd/fund` | `/api/emd/fund` is the real path; the diff also posts `/api/wallets` -> 403 and `/api/selections` -> 200. Loops (N-103). |
| topUpWallet (buyerSlice.ts:137; Wallet.tsx:593-604) | buyer | wallets, notification (self) | `/api/wallets` 403. Fake credit (N-102). |
| toggleShortlist (buyerSlice.ts:19) | buyer | selections | `/api/selections` 200 (but see FB-003: client supplies `emdFundedLotIds`). |
| toggleWatchlist (buyerSlice.ts:50) | buyer | watchlist (OWNERSHIP buyer_id) | 200. |
| setAutoBid (buyerSlice.ts:128) | buyer | autoBids | 200. |
| acceptTerms (buyerSlice.ts:154) | buyer | `termsAccepted` (not in ENTITY_OF_SLICE) | Never sent (N-109). |
| createDispute (miscSlice.ts:36) | buyer, seller | disputes (status etc. stripped), audit, notifications to sub_admin/exec_manager + self | Batch 403 (L52). |
| submitTestimonial (miscSlice.ts:56) | buyer, seller | testimonials, notifications to sub_admin | Batch 403 (L61). |
| markNotificationsRead (miscSlice.ts:29) | any | notifications (own, update) | 200. |
| createLot (sellerSlice.ts:9) | seller | lots (status, catalogue_id stripped), audit, notifications to exec/sub + self | Batch 403 (L20); hits before the FB-005 HTTP 500. |
| setSellerLotDecision (opsSlice.ts:150) | seller | lots.sellerDecision (`seller_decision` is in STAFF_ONLY lots, policy.mjs L73-75), audit, notifications to ops or finance | Batch 403 (L160-163); even without notify the field is stripped (N-108). |
| recordCommissionSettlement (opsSlice.ts:172; seller/SettlementPayment.tsx) | seller | commissionSettlements (status stripped), audit, notifications to finance | Batch 403 (L178). |
| registerAccount (sessionSlice.ts, ~L215-251) | guest | wrapped in `withoutPersisting` | No request at all (FB-007). |
| placeBid, fundEmd (server leg) | buyer | server-owned | Excluded from this audit. |
Rule of thumb: any customer action whose plan has an `opsNotification`, `deskNotification`, `supportNotification` or any notification with another user's id is in the failing set.

## 2. FB-007 registration / OTP and the other fake auth flows
Real login: `guest1/pages/Auth.jsx` `handleLoginSubmit` L242-266 -> `signInRemote` -> `api/auth.ts signIn` -> `POST /api/auth/login`. Everything else on that page is simulated:
- `handleRegSubmit` L290-308: validates, then `setTimeout(1800)` -> `setOtpStep(true)`. No request.
- `handleOtpSubmit` L335-355: any 6 digits; `setTimeout(1500)` -> `registerAccount({name,email,phone,firm,role})` (`store/slices/sessionSlice.ts` ~L215-251). That builds a `User` with `id: uid('u')`, client-generated bidder/seller id (`genBidderId`), all inside `withoutPersisting`, then `set({ role, currentUser: user })` (fabricated identity, no token), `audit('account.register')`, `notifyRole(...)`; the page then sets `window.location.hash = ROLE_HOME[regRole]`. Result: signed-in-looking UI with no session, 401s (matches FB-007).
- `handleForgotSubmit` L310-322: `setTimeout(1500)` -> "A password reset link has been sent to <email>". No server call and no endpoint exists (N-104).
- Second fake registration funnel: `guest1/pages/Subscribe.jsx pay()` L95-111 ("Stands in for the gateway round-trip", `setTimeout(2100)`, collects UPI/card number/expiry/CVV into React state, says "We never store card details" L242) -> sessionStorage `savePendingSubscription` -> `guest1/pages/Onboarding.jsx finish()` (`setTimeout(1500)` -> `registerAccount`), "active for the next 12 months" (N-105).
- After this, what sessionSlice does: `registerAccount` writes `role/currentUser` directly. The legitimate path is `adoptSession`, called only by `useRestoredSession` (`main.tsx:32-68`) and `signInRemote`. `hydrateStore` re-points `currentUser` to the matching `users` row; the fabricated user is not in the DB so `/api/buyer/:id` returns 401 and `OfflineNotice` ("Server not connected - nothing to show", App.tsx:201-209) appears.
- Dead but dangerous: `signIn` (local, `sessionSlice.ts:45-110`) honours `BREAK_GLASS_ID/PASSWORD` and sets `role:'super_admin'` with no token. Nothing in `src` calls it (grep); only tests do. `login(phone)` (L~120) is also local-only and dead.
- Change password is fake: `pages/profile/common.tsx` `ChangePasswordModal.submit` (~L305) only toasts "Password changed ... every other session was signed out (demo)". `api/auth.ts changePassword()` is never called (grep). `mustChangePassword` returned by `signInRemote` is ignored by Auth.jsx, so a Support-issued temporary password is never forced to rotate (N-106).
Fix spec (FB-007): server `POST /api/auth/register` and `/api/auth/verify-otp` (doc 04). FE: `Auth.jsx handleRegSubmit` -> `apiPost('/api/auth/register')`; `handleOtpSubmit` -> `apiPost('/api/auth/verify-otp')`; adopt a session only from server-issued tokens via `adoptSession`; delete the local-identity body of `registerAccount` (or make it throw); hide `/subscribe`, `/onboarding` and the Pricing CTA behind a flag until a gateway exists; wire forgot-password to a real endpoint or remove the form.

## 3. FB-006 demo credentials in the bundle and how to gate them
Where they live:
- `store/constants.ts:159-169` `DEMO_LOGINS` (8 emails to roles) and `DEMO_PASSWORD = process.env.FB_DEMO_PW`; L178-179 `BREAK_GLASS_ID = 'super@gmail.com'`, `BREAK_GLASS_PASSWORD = process.env.FB_BG_PW`; L187 `ENFORCE_LOGIN_PASSWORD`; L23-33 `ROLE_DEMO_USER` (also used by `store/internal.ts:480` `notifyRole` fallback).
- Re-exported in `store/store.ts:61-63`; imported by `guest1/pages/Auth.jsx:10`; used at L29-40 (`QUICK_LOGIN_ROLES`, `DEMO_EMAIL_BY_ROLE`), `quickLogin()` L270-287 (`signInRemote(email, DEMO_PASSWORD)`), and the "Quick demo access" grid L828-852.
- `store/slices/sessionSlice.ts:8-12` imports `BREAK_GLASS_*`, `DEMO_*` for the dead local `signIn`.
- `components/ui.tsx:428` `MockPayModal` prints a bank account "ferroBid Escrow A/c 50200077881234 IFSC HDFC0000060" (a hard-coded account number in the bundle).
- Local `dist/assets/index-cdXKdRAq.js` (Dec 3 build, may differ from live) contains `<DEMO_PASSWORD>`, `<BREAK_GLASS_PASSWORD>`, `super@gmail.com`, `50200077881234`, "Prototype". The mock JSON seed (e.g. arvind@mehtametals.in) is not in it.
Gate spec:
1. Move `DEMO_LOGINS`, `DEMO_PASSWORD`, quick-login config to `src/demo/demoAccess.ts`. Use it only under `if (import.meta.env.VITE_DEMO === '1') { ... }` (static replacement at build, so the branch and a dynamic `import()` chunk are eliminated when unset).
2. Delete `BREAK_GLASS_*`, local `signIn` and `login(phone)` (and `store/types.ts:138,140`); migrate the two tests that call `signIn` (session, admin_workflows) to a test helper.
3. Same flag for `TimeTravelButton` (Chrome.tsx:286), `MockPayModal`/`MockOtpModal`, the "Prototype" footer, "(demo)" toasts.
4. CI bundle scan after `vite build` with `VITE_DEMO` unset:
   `! grep -RIlE "<DEMO_PASSWORD>|<BREAK_GLASS_PASSWORD>|super@gmail\.com|50200077881234|Quick demo access|Prototype . all data" dist/` and `! grep -RIlE "[A-Za-z0-9._%+-]+@gmail\.com" dist/assets`; fail the job on any hit. In the demo pipeline (`VITE_DEMO=1`) assert the strings ARE present, to catch a silently broken flag.
5. `API_BASE` (`api/client.ts:31-32`) falls back to `http://localhost:4000` if `VITE_API_URL` is missing at build time: throw in `vite.config.ts` for production mode without it.

## 4. FB-008 crash and other assumptions about the /api/home payload
`/api/home` (`server/src/api/home.mjs:22-65`) returns only: `serverTime, catalogues, lots, users, announcements, testimonials`. `toCatalogue` (`server/src/api/dto.mjs:71-83`) has no `documents`; `inspectionContact` is `c.inspection_contact ?? null`. `termsSets`, `inspectionReports`, `selections` are not in the payload (only per-role endpoints return them).
Crash, `guest1/pages/CatalogueDetail.jsx`:
- L147 `{ key: 'documents', label: 'Documents', count: cat.documents.length }` in the always-evaluated `<Tabs tabs=[...]>`: TypeError on first render (white screen).
- L310 `cat.documents.map(...)`.
- L275-278 `cat.inspectionContact.name/.role/.phone`: crashes when `inspection_contact` is NULL (DTO returns null). Unverified against live data.
Other unguarded assumptions:
- `pages/AuctionDetail.tsx:415-418` `cat.inspectionContact.*` (L239, L450 already use `?? []`).
- `pages/field/CatalogueDetail.tsx:62-63`, `pages/field/LotDetail.tsx:75` `cat.inspectionContact.name`; `store/store.ts:764` `seedMasterYards` (local seed only).
- `guest1/pages/CatalogueDetail.jsx:54-55` `Math.min(...catLots.map(l => l.preBidEmd))`: NaN if any `preBidEmd` is null (`dto num()` returns null).
- Terms tab: `CatalogueDetail.jsx:232 {tab==='terms' && terms && ...}` is guarded, but guests never receive `termsSets`, so the Terms & Conditions tab is silently empty for every public visitor (`AuctionDetail.tsx:346` same). `components/BidroomGate.tsx:252-253` returns `null` when terms are missing.
- `lot.reserveRate` is not sent to buyers/guests (`LOT_COLUMNS`). `store/internal.ts` `closeDueLots` (~L299-302) does `lot.currentRate >= lot.reserveRate` which is false when reserve is undefined, so the browser's local tick closes every ended lot as `'sta'` for buyers/guests (unverified at runtime; see N-110).
- Loading/empty/error: every role layout reads only `const { error } = useXData()` (App.tsx L230, 236, 242, 247, 252, 259, 271, ...), so `loading` is never shown. guest1 pages never read `serverStatus`; a deep link to `#/home/catalogue/cat-5` shows "Catalogue not found" (`CatalogueDetail.jsx:36-46`) until `/api/home` resolves. Only `pages/Home.tsx:158` (not routed) has an offline banner. Not-found pages do exist (guest1 `NotFound` App.jsx:896; App.tsx `NotFound`).
Error boundaries: none. `grep ErrorBoundary|componentDidCatch|errorElement` over `src` = 0 hits. Needed at minimum: (1) root, `main.tsx:85-93`; (2) around `<Suspense><Routes>` in `guest1/App.jsx:869-898` (also catches a failed lazy chunk `import()` of `Guest1App`/pages); (3) the `<Route element={<Chrome/>}>` Outlet in App.tsx; (4) each role layout (Buyer, Seller, Field, Exec, Auction, Finance, FinanceConfig, Ceo, SubAdmin, SuperAdmin); (5) `BiddingRoom`, `AuctionDetail` (live). Reset the boundary on `location.pathname` change so navigation recovers (today a crash unmounts the root and later navigation stays blank, as FB-008 saw).
Fix for FB-008: `(cat.documents ?? [])` at L147 and L310 and `cat.inspectionContact?.name` (or default `documents: []` and a non-null `inspectionContact` in `toCatalogue`).

## 5. FB-009 / FB-010 locations
FB-009 `pages/buyer/BecomeSeller.tsx` (routes `/buyer/kyc`, `/seller/verification`):
- `step1Ok = firm.trim() && gstin.trim() && pan.trim() && address.trim()` (L51); `step3Ok = account.trim() && ifsc.trim() && declared` (L53). No format checks (only `maxLength` at L155, 158, 204).
- Documents: `step2Ok = DOCS.every(d => attached[d.key])` (L52); click handler L171-177 toggles `attached` and toasts "Demo upload - no file leaves your browser." `apiUpload` is imported only by `pages/cms/Blocks.tsx:52,584`.
- Submit L238-246: `submitKyc()` takes no arguments (`buyerSlice.ts:172`, `application/buyerRegistration.ts:24 planSubmitKyc`), so GSTIN/PAN/bank/IFSC typed into the form are discarded (N-107). The FE writes `kycStatus: 'pending'` (buyerSlice.ts:177) while doc 04 shows the server using 'submitted' (value mismatch, unverified).
- A working validator already exists at `guest1/checkout/plan.js:54` (`check.gstin/pan/pincode/ifsc/account`), used only by Onboarding. Reuse (move to `lib/validators.ts`), add the GSTIN checksum and PAN-inside-GSTIN cross-check.
FB-010 strings:
- `guest1/pages/Auth.jsx:857` "256-bit SSL Encrypted · CERT-In Compliant · ISO 27001 Certified"; L363-366 stats `25+ States Covered`, `2,400+ Lots Auctioned`, `₹500 Cr+ Total Traded`, `10,000+ Verified Users`; L370-373 "100% KYC Verified Marketplace", "Escrow-protected Payments", "Pan-India Logistics Network"; L677 "Join 10,000+ verified metal traders across India". These contradict `guest1/pages/Pricing.jsx:16` "Karnataka-only launch".
- "Escrow" claims (contradict the recorded rule that buyers pay sellers directly and deposits are manual): `guest1/pages/FAQs.jsx:133,148`, `HowItWorks.jsx:133`, `AboutUs.jsx:544,783`, `PrivacyPolicy.jsx:138,187`, `TermsAndConditions.jsx:132`, `data/blogPosts.js:44,77,83,90-97`, `guest1/App.jsx:788,791`, `guest1/components/hero/AssuranceCard.tsx:10`, `HowItWorksCard.tsx:13`.
- Footer "Prototype — all data is simulated." is `layout/Chrome.tsx:343` (the signed-in/typed app footer). The public guest1 footer (`guest1/App.jsx:369-370`) shows only "© 2026 ferroBid Technologies Pvt Ltd." and "GSTIN 27AAICF9021P1ZX · CIN U74999MH2024PTC431180" (Maharashtra codes while the product says Karnataka-only).
- `guest1/components/WhatsAppCommunityModal.jsx:17` `// TODO: swap for the real community invite before launch.` (placeholder URL `https://chat.whatsapp.com/`).

## 6. FB-015 / FB-017 client copies of bid and money rules
(`src/domain/` does not exist; `src/application/*.ts` is the plan layer.)
- Increment rule: `store/internal.ts:211-213` `minRate = isTender ? lot.startRate : lot.currentRate == null ? lot.startRate : lot.currentRate + lot.increment; if (rate < minRate) ...` (minimum step only, no multiple or decimal check, same weakness as FB-015). `placeBid` runs it before the server call (`persist.ts installServerActions`), so a server-only change would leave the client accepting and then rolling back.
- Bots/proxy: `internal.ts:268` (`runProxyBids`) and `:273-292` (`runBots`, `BOT_IDS` from `constants.ts:189`).
- Tax: `internal.ts:327-328` `gstAmount: Math.round(materialValue * (financeConfig.gstPct/100))`, `tcsAmount: ... tcsPct`; defaults `store/constants.ts:210` (gstPct 18, tcsPct 1); mirror on the server at `server/src/jobs/scheduler.mjs:254-260`. Display-only: `pages/finance/Invoices.tsx:98-99`, `Payments.tsx:99-100`, `Reports.tsx:136-137`, `pages/admin/Finance.tsx:28,39,351`. Money helpers `lib/money.ts:21-72` (`commissionFor`, `doDue = materialValue + gstAmount + tcsAmount`, `buyerPremiumFor`).
Fix spec: the server scheduler is the only calculator; the browser only renders `deliveryOrders.*Amount`; remove the money branch of `closeDueLots` from the client; when FB-015 changes the rule, put `minNextBid(lot)` in one pure shared module imported by `bidding.mjs` and `internal.ts` (or drop the client pre-check).

## 7. FB-019 future-dated seed
`server/seed-data/store-dump.json` has `u-buyer-9.joinedAt = 2027-01-12T01:54:28.809Z`. The current `server/seed-data/clean-dump.json` has `2026-10-04...` for that user and empty ledgers (`wallets: [u-buyer-9, u-buyer-10]` with `ledger: []`), so the live DB (with ledger row `led-buyer9-001` dated 2027) was seeded from an older artifact, not from the current clean dump. `server/scripts/make-clean-dump.mjs:44` copies `joinedAt` from `store-dump.json`, so regenerating from that file reintroduces 2027. Fix: re-seed live from the current clean dump; make `make-clean-dump.mjs` rebase dates relative to now (as `store/seed.ts deepShift` does with `anchor.json` 2026-07-16); add a seed check "no timestamp > now + 1 day".
Related: the client clock is `Date.now() + clockOffset` (`store.ts:844`, `engineSlice.ts:10`) and a QA time-travel widget is rendered in the production header (`layout/Chrome.tsx:286`, `components/TimeTravelModal.tsx`, stored in `localStorage['fb.demo.clockOffset']`, `constants.ts:302`). It shifts countdowns, EMD-window guards (`lib/emd.ts`) and dashboard period KPIs (`lib/money.ts:103 periodBounds`) for every role (N-111).

## 8. Architecture
### 8.1 Auth: guest1 vs main app
- One sign-in implementation: both worlds call `store.signInRemote` -> `api/auth.ts signIn` -> `POST /api/auth/login`. `/login` is `<Navigate to="/home/auth">` (App.tsx). The project memory note "two sign-in pages, change auth in both worlds" is out of date: there is one auth page, `guest1/pages/Auth.jsx`.
- guest1 is required: it hosts the only sign-in/register UI plus the public site (`guest1/App.jsx:870-896`: `/`, `/marketplace`, `/catalogue/:id`, `/how-it-works`, `/about-us`, `/privacy`, `/terms`, `/roles`, `/pricing`, `/subscribe`, `/onboarding`, `/calendar`, `/auth`, `/contact`, `/faqs`, `/help-center`, `/grievance`, `/blog`, `/blog/:slug`, `/knowledge-center`, `/market-reports`), all under `#/home/*`. `Guest1Gate.tsx` rewrites `""` and `/` to `/home`. Duplicates across the two worlds: catalogue detail (`guest1/pages/CatalogueDetail.jsx` vs `pages/AuctionDetail.tsx`), help/legal/FAQs, footer (`guest1/App.jsx` vs `layout/Chrome.tsx`), theme storage key, two HashRouters, two tick engines.
- Tokens (`api/client.ts`): access token in memory only (`session`, L58); refresh token in `localStorage['ferrobid.refresh']` (L34, L66), readable by any XSS; admin's own refresh token parked in `sessionStorage['ferrobid.impersonator']` during impersonation (L93-116). Role (`ROLE_KEY`), theme, clock offset, WhatsApp flags also use localStorage. No `dangerouslySetInnerHTML`/`innerHTML` in src (grep), and CMS content renders through React (`lib/cmsContent.tsx` header). The HTML host has no CSP/HSTS (FB-013) and `index.html` loads Google Fonts, so one injected script could read the refresh token. Mitigation: httpOnly SameSite cookie for refresh once same-origin, CSP, keep server rotation/reuse detection.
- Session persistence: `main.tsx useRestoredSession` -> `api/auth.ts bootstrapSession` -> `restoreSession` -> refresh; `sessionResolved()` fires in `finally` so guards never hang. `refreshSession` keeps the session on a network failure (client.ts L181-185).
### 8.2 Store vs API hydration
The browser store starts empty (`store/seed.ts:70-79`; `VITE_LOCAL_SEED=1` forces mock data). Hydration per hook (`api/use*Data.ts`):
| Hook | Slices hydrated |
|---|---|
| useHomeData (public) | catalogues, lots, users (public cols), announcements, testimonials (approved) |
| useBuyerData | catalogues, lots, users, termsSets, wallets, watchlist, selections, autoBids, deliveryOrders, emdExemptionRequests, notifications, disputes, bankAccounts, depositClaims, withdrawalRequests, inspectionSlots, companyBankAccounts, withdrawalWindow, financeConfig |
| useSellerData | lots, commissionSettlements, catalogues, bids, inspectionReports, companyBankAccounts, users, financeConfig |
| useFieldData | catalogues, lots, inspectionReports, users |
| useExecData | catalogues, lots, inspectionReports, deliveryOrders, termsSets, users |
| useAuctionData | catalogues, lots, bids, termsSets, selections, announcements, cancellationRequests, bidVoidRequests, resultConfirmations, staReferrals, emdExemptionRequests, users |
| useFinanceData | catalogues, lots, deliveryOrders, selections, wallets, bankAccounts, companyBankAccounts, depositClaims, withdrawalRequests, refundRequests, emdForfeitures, invoices, bankStatementLines, commissionSettlements, ceoApprovals, auditEvents, users, financeConfig, withdrawalWindow |
| useSubAdminData / useSuperAdminData / useCeoData (`applyCommon`, useAdminData.ts:34-50) | the long list there; no `notifications`, `inspectionSlots`, `watchlist` |
Screens showing local, default or non-DB data (defects):
1. Seller: no `disputes`, `bankAccounts`, `withdrawalRequests`, `wallets`, `deliveryOrders`, `notifications`, `refundRequests` hydrated, although sellers may write disputes, bank accounts, withdrawals. Records vanish after reload (N-112).
2. Notifications are hydrated for buyers only (`notifications` appears server-side only in `server/src/api/buyer.mjs`). Seller, field, exec, auction, finance, sub, ceo, admin inboxes never show server notifications (N-113).
3. `financeConfig` shows `DEFAULT_FINANCE_CONFIG` (`store/constants.ts:208+`: GST 18, TCS 1, commission 10%, buyer premium 1% ...) and `withdrawalWindow` the default, in any workspace whose hook does not return them (field, exec, auction, guest).
4. `roleRegistry`, `pageRegistry`, `masterCategories`, `masterUoms` are seeded in code in every mode (store.ts "stay seeded in every mode"), so nav and master lists come from the bundle until an admin/sub hook overwrites them.
5. Not persisted: `termsAccepted`, `workClaims`, `paused`, `toasts`; `selections.emdFundedLotIds` is client-supplied (FB-003).
6. Client-only simulations: tick/runBots/closeDueLots (N-110), wallet top-up (N-102), `MockPayModal`/`MockOtpModal` (`components/ui.tsx:~395-575`), seller commission "bank transfer" (`pages/seller/SettlementPayment.tsx:105,193`).
### 8.3 Dashboard KPIs: where each is computed
All KPIs are client selectors over hydrated slices, with no server aggregation: Finance `useBooks(period)` (`pages/shared/finance.tsx:101`: GST/TCS collected, commission owed, outstanding buyer payments, in-transit, refunds due) and `useFinanceQueues` (L314); CEO `pages/ceo/shared.tsx` `useGrowth` L81, `useAuctionPerformance` L285, `useRisk` L394, `useIncidents` L488, `useSignatureQueue` L645 (CEO Dashboard reuses `useBooks`, `ceo/Dashboard.tsx:251-252`); helpers `lib/money.ts` (`commissionFor`, `doDue`, `buyerPremiumFor`, `periodBounds` which uses client `now`); buyer wallet stats in `pages/buyer/Wallet.tsx` from `wallets`; auction/exec/field counts are filters in each role's Dashboard page. To verify against persisted records: fetch the role endpoint JSON (`/api/finance`, `/api/ceo`, `/api/sub`) and recompute in SQL (for example `SUM(material_value+gst_amount+tcs_amount-paid_amount)` per delivery_orders). Caveats: completeness of hydration (pagination unknown, unverified), `now` includes the time-travel offset, client local closing can change sold/sta counts (N-110), reserve rate absent for non-ops roles.

## 9. Placeholder / fake / no-op controls
- "(demo)" toast-only: catalogue PDF (`guest1/pages/CatalogueDetail.jsx:88`; `pages/AuctionDetail.tsx:181`; `components/domain.tsx:128`), document download (`CatalogueDetail.jsx:312`; `AuctionDetail.tsx:452`), delivery order PDF (`pages/buyer/AuctionStatus.tsx:345`), gate pass PDF (`:421`), closure certificate (`pages/exec/Handover.tsx:123`), seller "Export XLSX" (`pages/seller/Reports.tsx:39`), lots CSV template (`pages/seller/CreateLot.tsx:207`), CreateLot photos "click simulates upload" (`CreateLot.tsx:173`), KYC document attach (BecomeSeller L171-177), "Map preview (demo)" (`CatalogueDetail.jsx:299`; `AuctionDetail.tsx:439`).
- Profile (all roles): `pages/profile/common.tsx:158` "Profile updated (demo)" (nothing saved); `:306` password change; `:408,443,451,463,473,478` change mobile, hardware key, sign out everywhere, revoke session, export data, deactivate are all toasts. `pages/NotificationPrefs.tsx:3,63` "Local state only (demo)". `pages/profile/staff.tsx` has 14 `useSave(...)` handlers ending in "(demo)"; `pages/profile/trade.tsx:68,144,292`.
- `guest1/pages/Auth.jsx`: Google/Facebook buttons only show "sign-in isn't enabled yet"; forgot-password, OTP, Resend OTP are simulated.
- Fake money: Wallet "Add funds" (`Wallet.tsx:165,593-604`); EMD `MockPayModal` (`ShortlistCatalogue.tsx:438`); seller `TransferPaymentModal/EmdSettleModal`.
- `guest1/components/WhatsAppCommunityModal.jsx:17` TODO URL; app-store badges "coming soon" (acceptable).
- Dead/never shown: `usePersistStatus`; `pages/Home.tsx` (unrouted, per the App.tsx comment).

## 10. NEW defects (N-101 ...)
- N-101 (P1) Persistence poison-pill and retry storm: `persist.ts:174-184` re-queues any failed batch in front of later writes, no 4xx classification, unbounded 120 ms loop; one rejected action blocks all later saves in the session; `usePersistStatus` unused. Client half of FB-004.
- N-102 (P0 for demo integrity) Wallet "Add funds" is a fake instant credit: `Wallet.tsx:593-604` -> `topUpWallet` (`buyerSlice.ts:137-152`) adds to the local balance and ledger and toasts "Wallet top-up successful"; the server never receives it (`/api/wallets` is finance-only, N-101 loop) and Finance never sees a deposit claim. A buyer can show a balance that does not exist (EMD funding then fails against the DB wallet and rolls back).
- N-103 (P1) Every buyer EMD funding queues a forbidden wallet write: `fundEmd` mutates local `wallets` -> diff -> `POST /api/wallets` -> 403 -> N-101 loop; `SERVER_OWNED` is documented, not implemented. Same for `requestWithdrawal` and `cancelWithdrawal`.
- N-104 (P1) "Forgot password" announces a reset link with no request (`Auth.jsx:310-322`); no server endpoint.
- N-105 (P1) Paid-subscription funnel is fake (`Subscribe.jsx:95-111`, `Onboarding.jsx finish()`): UPI/card/CVV inputs, "payments are encrypted", "active for 12 months", creates a local identity; misleading commercial and PCI-looking surface.
- N-106 (P1) Change password is a toast (`pages/profile/common.tsx:~305`); `changePassword()` unused; `mustChangePassword` ignored, so temporary passwords are never rotated.
- N-107 (P1) BecomeSeller submits nothing: `submitKyc()` has no payload (`buyerSlice.ts:172`, `BecomeSeller.tsx:239`); GSTIN/PAN/bank/IFSC/doc flags are dropped.
- N-108 (P1) Seller cleared-price decision never persists: `seller_decision` is in `STAFF_ONLY_FIELDS.lots` (policy.mjs:73-75) while `setSellerLotDecision` is seller-only (`authorization.ts:111`); it also notifies staff (batch 403). Blocks settlement.
- N-109 (P2) `acceptTerms` is memory-only: no record of T&C acceptance per user/catalogue/version.
- N-110 (P1) Client auction simulation runs in production browsers: `Engine`/`useTick` -> `tick` -> `runBots` (random bot bids), `runProxyBids`, `closeDueLots`. Writes are not persisted but are displayed (phantom bids/leaders/"You won" notifications; lots closing locally as `sta` because buyers lack `reserveRate`). Disable when `serverStatus === 'connected'` (keep only countdown).
- N-111 (P2) QA `TimeTravelButton` rendered in the production header for every role (`Chrome.tsx:286`), offset persisted in localStorage; alters EMD windows, countdowns and period KPIs.
- N-112 (P1) Seller disputes, bank accounts, withdrawals (and wallet, delivery orders) are not hydrated for sellers; vanish after reload.
- N-113 (P1) Notifications hydrate for buyers only; the staff fan-out FB-004 asks for would still be invisible to recipients.
- N-114 (P2) Dependency/CI health: `proxy-addr` CRITICAL and `body-parser` high in server; `react-router-dom`, `d3-color`, `source-map-js` high in FE; `tsc` fails on `Blocks.tsx:547`; 2 characterization tests fail on stale demo ids.
- N-115 (P2) `API_BASE` silently defaults to `http://localhost:4000` if `VITE_API_URL` is unset at build; SSE (`useLiveStream.ts:18`) cannot send an Authorization header (how private events are authenticated is unverified).
- N-116 (P2) Marketing/legal inconsistency: "Pan-India / 25+ states" vs Karnataka-only pricing; footer CIN/GSTIN carry Maharashtra codes; "escrow" in ToS/Privacy/FAQ/blog while the design is buyer-pays-seller-directly and deposits are manual.
