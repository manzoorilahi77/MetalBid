# Repository guide

This guide explains every folder and file in the FerroBid repository: what it is for, how the parts connect, and where to start reading. It is written so that someone new to the project can understand it and explain it to others. For a shorter picture of the system, read `Docs/architecture/overview.md` first.

Contents:

* A. The complete folder tree
* B. What each top-level folder is for
* C. File-by-file explanation
* D. How the main flows work (with the files responsible)
* E. Repository cleanup summary
* F. Suggested reading order

## How the repository is organised, in one paragraph

FerroBid has three parts. The **web app** (`prototype_v2/ferrobid/`) is what people use in the browser: a React application with a page for every screen of every role, plus the public website and sign-in page. The **API** (`server/`) is a Node.js program that the web app talks to over HTTP. It checks who the caller is and what they may do, holds the rules for money and bidding, runs the auction clock, and is the only thing that talks to the **database** (MySQL). The database structure is defined by numbered SQL files in `server/migrations/`. Everything else is documentation (`Docs/`), the two GitHub workflow files (`.github/workflows/`) and a few repository settings at the root.

The web-app folder is still called `prototype_v2/ferrobid` because the existing CI workflows (`ci.yml`, `deploy-pages.yml`) use that path, and those workflows must not be changed in this branch. Renaming it to `frontend/` is listed under deferred improvements (section E).

## A. Complete folder tree

Every file tracked in Git is listed below. Not listed, because they are generated or personal and are ignored by Git:

| Path | What it is | Why it is not in Git |
|---|---|---|
| `prototype_v2/ferrobid/node_modules/`, `server/node_modules/` | Third-party packages installed by `npm install` from each `package-lock.json` | Recreated by `npm install` / `npm ci` |
| `prototype_v2/ferrobid/dist/` | The production build of the web app (`npm run build`) | Generated; the Pages workflow builds its own |
| `server/seed-data/` | `store-dump.json` (and `clean-dump.json`) produced by `scripts/dump-store.ts` and `scripts/make-clean-dump.mjs`; input to `npm run db:seed` | Generated, about 5 MB |
| `server/var/uploads/` | Files users upload at run time (inspection photos, KYC documents, CMS images); `UPLOAD_DIR` points here | Real user content |
| `server/var/backup/` | Local database backups taken by hand before risky maintenance | Contains real data |
| `server/.env`, `.env.test`, `.env.audit`, `.env.local`; `prototype_v2/ferrobid/.env.local` | Per-machine settings and secrets (database password, `AUTH_SECRET`). `.env.test` points the integration tests at a disposable database; `.env.audit` points at the local demonstration database | Secrets; only the `.env.example` templates are tracked |
| `.claude/`, `.gstack/`, `.impeccable/` | Personal AI-assistant settings, caches and browser logs | Not needed to build, run or test; recreated by the tools |
| `*.log`, `*.jsonl` | Log output (for example the CI smoke test's `server.log`) | Generated |

```text
MetalBid/
├── .gitignore
├── CLAUDE.md
├── README.md
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── deploy-pages.yml
├── Docs/
│   ├── README.md
│   ├── architecture/
│   │   ├── auction-and-money.md
│   │   ├── database.md
│   │   ├── foreign-key-proposal.md
│   │   ├── overview.md
│   │   ├── repository-guide.md
│   │   └── session-tokens.md
│   ├── audit/
│   │   ├── 01 \342\200\224 Executive Summary.md
│   │   ├── 02 \342\200\224 Application Inventory.md
│   │   ├── 03 \342\200\224 Test Cases and Results.xlsx
│   │   ├── 04 \342\200\224 Complete Defect Report.md
│   │   ├── 05 \342\200\224 Missing Features and Business Requirements.md
│   │   ├── 06 \342\200\224 Cross-Role Workflow Audit.md
│   │   ├── 07 \342\200\224 Security and Production Readiness.md
│   │   ├── 08 \342\200\224 AI Implementation Master Plan.md
│   │   ├── 09 \342\200\224 Client Demonstration Plan.md
│   │   ├── 10 \342\200\224 Audit Progress.md
│   │   ├── 11 \342\200\224 Client Decisions D1-D10.md
│   │   ├── 12 \342\200\224 Implementation Progress.md
│   │   ├── 13 \342\200\224 Decision Register and Production Activation.md
│   │   ├── 14 \342\200\224 Stage 1 Plan and Stage 2 Tracker.md
│   │   ├── 15 \342\200\224 Demo Readiness Report.md
│   │   ├── 16 \342\200\224 Code Review Readiness.md
│   │   ├── findings-raw.md
│   │   ├── README.md
│   │   ├── appendices/
│   │   │   ├── A \342\200\224 Backend Source Audit and Fix Specs.md
│   │   │   ├── B \342\200\224 Frontend Source Audit and Fix Specs.md
│   │   │   ├── C \342\200\224 India Karnataka Compliance Research.md
│   │   │   ├── D \342\200\224 Second Pass Verification.md
│   │   │   └── E \342\200\224 Defects FB-020 to FB-067.md
│   │   └── testing/
│   │       ├── axe.mjs
│   │       ├── chk.mjs
│   │       ├── chkLive.mjs
│   │       ├── chkLive2.mjs
│   │       ├── crawl.mjs
│   │       ├── f1.mjs
│   │       ├── harness.mjs
│   │       ├── kpi.mjs
│   │       ├── l1.mjs
│   │       ├── l2.mjs
│   │       ├── l3.mjs
│   │       ├── l4.mjs
│   │       ├── l5.mjs
│   │       ├── l6.mjs
│   │       ├── lib.mjs
│   │       ├── mkxlsx.mjs
│   │       ├── nan.mjs
│   │       ├── nan2.mjs
│   │       ├── p1.mjs
│   │       ├── p10.mjs
│   │       ├── p11.mjs
│   │       ├── p12.mjs
│   │       ├── p13.mjs
│   │       ├── p14.mjs
│   │       ├── p15.mjs
│   │       ├── p2.mjs
│   │       ├── p3.mjs
│   │       ├── p4.mjs
│   │       ├── p5.mjs
│   │       ├── p5b.mjs
│   │       ├── p6.mjs
│   │       ├── p7.mjs
│   │       ├── p8.mjs
│   │       ├── p9.mjs
│   │       ├── perf.mjs
│   │       ├── pw.mjs
│   │       ├── rbac.mjs
│   │       ├── README.md
│   │       ├── resp.mjs
│   │       ├── sql.sh
│   │       ├── sumui.mjs
│   │       ├── t1.mjs
│   │       ├── t10.mjs
│   │       ├── t2.mjs
│   │       ├── t3.mjs
│   │       ├── t4.mjs
│   │       ├── t5.mjs
│   │       ├── t6.mjs
│   │       ├── t7.mjs
│   │       ├── t8.mjs
│   │       ├── t8b.mjs
│   │       ├── t9.mjs
│   │       ├── ui.mjs
│   │       ├── wf.mjs
│   │       ├── wfA.mjs
│   │       ├── wfB.mjs
│   │       ├── wfB2.mjs
│   │       ├── wfC.mjs
│   │       ├── wfC2.mjs
│   │       ├── wfC3.mjs
│   │       ├── wfC4.mjs
│   │       ├── wfC5.mjs
│   │       ├── wfD.mjs
│   │       ├── wfD0.mjs
│   │       ├── wfD2.mjs
│   │       ├── wfE.mjs
│   │       ├── wfF.mjs
│   │       ├── wfG.mjs
│   │       ├── results/
│   │       │   ├── axe-before.json
│   │       │   ├── npm-audit-frontend.txt
│   │       │   ├── npm-audit-server.txt
│   │       │   ├── responsive-a11y.json
│   │       │   ├── ui-clickthrough-summary.txt
│   │       │   ├── ui-no-effect-buttons.txt
│   │       │   └── ui-no-effect-classified.md
│   │       └── shots/
│   │           ├── resp-auction_manager-_auction_schedule-375.png
│   │           ├── resp-buyer-_bidding_cat_5-375.png
│   │           ├── resp-buyer-_buyer_wallet-375.png
│   │           ├── resp-buyer-_buyer-375.png
│   │           └── resp-buyer-_buyermarketplace-375.png
│   ├── history/
│   │   ├── README.md
│   │   ├── content/
│   │   │   └── guest2-page-copy.md
│   │   ├── feature-designs/
│   │   │   ├── 2026-08-08-field-inspection-catalogue-assignment-design.md
│   │   │   ├── 2026-08-08-field-inspection-catalogue-assignment-plan.md
│   │   │   ├── 2026-08-09-buyer-preauction-flow-plan.md
│   │   │   ├── 2026-08-09-guest-marketplace-real-data-design.md
│   │   │   └── 2026-08-09-guest-marketplace-real-data-plan.md
│   │   ├── prompts/
│   │   │   ├── ferrobid-buyer-flow-v2.md
│   │   │   ├── ferrobid-buyer-flow.md
│   │   │   └── staff-on-behalf-of-buyer-seller-prompt.md
│   │   ├── refactor-decisions/
│   │   │   ├── phase-17.md
│   │   │   ├── phase-21.md
│   │   │   ├── phase-25.md
│   │   │   └── phase-28-step1.md
│   │   └── requirements/
│   │       ├── v1.0.0/
│   │       │   └── MetalBid_Prototype_Requirements_WBS.md
│   │       ├── v1.0.1/
│   │       │   └── MetalBid_Prototype_Requirements_WBS.md
│   │       └── v1.0.2/
│   │           ├── req_v1.md
│   │           └── Requirement.md
│   └── specs/
│       ├── ferrobid-screen-specification.html
│       ├── ferrobid-screen-specification.md
│       └── README.md
├── prototype_v2/
│   └── ferrobid/
│       ├── .env.example
│       ├── .gitignore
│       ├── .npmrc
│       ├── ARCHITECTURE.md
│       ├── index.html
│       ├── package-lock.json
│       ├── package.json
│       ├── README.md
│       ├── tsconfig.app.json
│       ├── tsconfig.json
│       ├── tsconfig.node.json
│       ├── tsconfig.test.json
│       ├── vite.config.ts
│       ├── vitest.config.ts
│       ├── public/
│       │   ├── ai.jfif
│       │   ├── aluminium_scrap.png
│       │   ├── favicon.jpg
│       │   ├── ferrobid-icon.png
│       │   ├── footericon.png
│       │   ├── global.jfif
│       │   ├── headericon.png
│       │   ├── hero.jpg
│       │   ├── hero.png
│       │   ├── hiw_bid.png
│       │   ├── hiw_discover.png
│       │   ├── hiw_lift.png
│       │   ├── hiw_pay.png
│       │   ├── hiw_register.png
│       │   ├── image.png
│       │   ├── logo.png
│       │   ├── rubber_scrap.png
│       │   ├── transparent.jfif
│       │   ├── zaid.jpg
│       │   ├── zaid.png
│       │   ├── badges/
│       │   │   ├── app-store.svg
│       │   │   └── google-play.svg
│       │   └── images/
│       │       ├── auction_cat_excavator.png
│       │       ├── auction_copper_cathodes.png
│       │       ├── auction_steel_coils.png
│       │       ├── buyer_hero.jpg
│       │       ├── buyer_tools.jpg
│       │       ├── exec_arjun.jpg
│       │       ├── exec_david.jpg
│       │       ├── exec_kenji.jpg
│       │       ├── exec_lars.jpg
│       │       ├── exec_omar.jpg
│       │       ├── exec_rafael.jpg
│       │       ├── executive_michael.png
│       │       ├── hero_3d.png
│       │       ├── hero_assets.jpg
│       │       ├── hero_bidding_facility.jpg
│       │       ├── hero_bidding_premium.jpg
│       │       ├── hero_coils.png
│       │       ├── hero_copper.png
│       │       ├── hero_dark_industrial.png
│       │       ├── hero_factory.png
│       │       ├── hero_metal_tech.png
│       │       ├── hero_real.jpg
│       │       ├── hero_render3d.png
│       │       ├── hero_steel_mill.png
│       │       ├── hero_titanium.png
│       │       ├── howitworks_hero.jpg
│       │       ├── inspection.jpg
│       │       ├── seller_hero.jpg
│       │       ├── seller_inspect.jpg
│       │       ├── seller_monitor.jpg
│       │       ├── success_story_yard.png
│       │       ├── tile_aluminium.jpg
│       │       ├── tile_copper.jpg
│       │       ├── tile_pipes.jpg
│       │       ├── tile_steel.jpg
│       │       ├── why_ai_fraud.png
│       │       ├── why_ai_real.jpg
│       │       ├── why_global_real.jpg
│       │       ├── why_global.png
│       │       ├── why_transparent_real.jpg
│       │       ├── why_transparent.png
│       │       └── auctions/
│       │           ├── aluminium_scrap.png
│       │           ├── brass_borings.png
│       │           ├── copper_wire.png
│       │           ├── cr_coil.png
│       │           ├── hms_scrap.png
│       │           └── zinc_dross.png
│       ├── scripts/
│       │   ├── check-bundle-secrets.mjs
│       │   ├── dump-store.ts
│       │   ├── generate-history.mjs
│       │   ├── generate-mock.mjs
│       │   └── verify-persistence.ts
│       ├── src/
│       │   ├── App.tsx
│       │   ├── index.css
│       │   ├── main.tsx
│       │   ├── api/
│       │   │   ├── auth.ts
│       │   │   ├── client.ts
│       │   │   ├── cmsAdmin.ts
│       │   │   ├── hydrateExtras.ts
│       │   │   ├── identity.ts
│       │   │   ├── inspectionPhotos.ts
│       │   │   ├── persist.ts
│       │   │   ├── persistCore.ts
│       │   │   ├── proofUpload.ts
│       │   │   ├── publicApi.ts
│       │   │   ├── rfq.ts
│       │   │   └── hooks/
│       │   │       ├── useAdminData.ts
│       │   │       ├── useAuctionData.ts
│       │   │       ├── useBuyerData.ts
│       │   │       ├── useCmsPage.ts
│       │   │       ├── useExecData.ts
│       │   │       ├── useFieldData.ts
│       │   │       ├── useFinanceData.ts
│       │   │       ├── useHomeData.ts
│       │   │       ├── useLiveStream.ts
│       │   │       └── useSellerData.ts
│       │   ├── application/
│       │   │   ├── accountDetails.ts
│       │   │   ├── accountLifecycle.ts
│       │   │   ├── announcements.ts
│       │   │   ├── authorization.ts
│       │   │   ├── buyerRegistration.ts
│       │   │   ├── catalogue.ts
│       │   │   ├── ceoApprovals.ts
│       │   │   ├── contentPublishing.ts
│       │   │   ├── deliveryHandover.ts
│       │   │   ├── disputeLifecycle.ts
│       │   │   ├── disputeReply.ts
│       │   │   ├── emdForfeiture.ts
│       │   │   ├── financeConfig.ts
│       │   │   ├── financeEligibilityDesk.ts
│       │   │   ├── financePayments.ts
│       │   │   ├── financeSettlement.ts
│       │   │   ├── invoicing.ts
│       │   │   ├── lotResolution.ts
│       │   │   ├── lotSubmission.ts
│       │   │   ├── lotTransitions.ts
│       │   │   ├── masterData.ts
│       │   │   ├── moderation.ts
│       │   │   ├── opsInspection.ts
│       │   │   ├── pageRegistry.ts
│       │   │   ├── reconciliation.ts
│       │   │   ├── refunds.ts
│       │   │   ├── roleRegistry.ts
│       │   │   ├── sellerWorkflow.ts
│       │   │   ├── structuralRollback.ts
│       │   │   ├── subAdminWorkflow.ts
│       │   │   ├── userStanding.ts
│       │   │   ├── withdrawal.ts
│       │   │   └── withdrawalDesk.ts
│       │   ├── components/
│       │   │   ├── BidroomGate.tsx
│       │   │   ├── domain.tsx
│       │   │   ├── EmdExemption.tsx
│       │   │   ├── EmdReminder.tsx
│       │   │   ├── ErrorBoundary.tsx
│       │   │   ├── GuestGate.tsx
│       │   │   ├── ImpersonationBanner.tsx
│       │   │   ├── InspectionPhotos.tsx
│       │   │   ├── MarketInsights.tsx
│       │   │   ├── RequireRole.tsx
│       │   │   ├── TimeTravelModal.tsx
│       │   │   └── ui.tsx
│       │   ├── data/
│       │   │   ├── categoryImages.ts
│       │   │   ├── categoryMeta.ts
│       │   │   └── mock/
│       │   │       ├── anchor.json
│       │   │       ├── announcements.json
│       │   │       ├── auditEvents.json
│       │   │       ├── autoBids.json
│       │   │       ├── bankAccounts.json
│       │   │       ├── bids.json
│       │   │       ├── catalogues.json
│       │   │       ├── companyBankAccounts.json
│       │   │       ├── deliveryOrders.json
│       │   │       ├── demandDrafts.json
│       │   │       ├── depositClaims.json
│       │   │       ├── disputes.json
│       │   │       ├── inspectionReports.json
│       │   │       ├── inspectionSlots.json
│       │   │       ├── lots.json
│       │   │       ├── notifications.json
│       │   │       ├── selections.json
│       │   │       ├── termsSets.json
│       │   │       ├── users.json
│       │   │       ├── wallets.json
│       │   │       ├── watchlist.json
│       │   │       └── withdrawalRequests.json
│       │   ├── guest1/
│       │   │   ├── App.jsx
│       │   │   ├── Guest1App.tsx
│       │   │   ├── Guest1Gate.tsx
│       │   │   ├── shims.d.ts
│       │   │   ├── checkout/
│       │   │   │   ├── ui.jsx
│       │   │   │   └── validators.js
│       │   │   ├── components/
│       │   │   │   ├── AnnouncementsSection.jsx
│       │   │   │   ├── AppComingSoonModal.jsx
│       │   │   │   ├── AuctionCard.jsx
│       │   │   │   ├── HowItWorksAnimationController.jsx
│       │   │   │   ├── HowItWorksSection.jsx
│       │   │   │   ├── IndustryInsightsSection.jsx
│       │   │   │   ├── LegalDoc.jsx
│       │   │   │   ├── PageShell.jsx
│       │   │   │   ├── Sparkline.jsx
│       │   │   │   ├── TestimonialsSection.jsx
│       │   │   │   ├── WhatsAppCommunityModal.jsx
│       │   │   │   ├── hero/
│       │   │   │   │   ├── AssuranceCard.tsx
│       │   │   │   │   ├── FloatingCard.tsx
│       │   │   │   │   ├── HeroIllustration.tsx
│       │   │   │   │   ├── HeroImage.tsx
│       │   │   │   │   ├── HowItWorksCard.tsx
│       │   │   │   │   └── MarketplaceCard.tsx
│       │   │   │   └── icons/
│       │   │   │       ├── AnimatedBidIcon.jsx
│       │   │   │       ├── AnimatedDeliveryIcon.jsx
│       │   │   │       ├── AnimatedDiscoverIcon.jsx
│       │   │   │       ├── AnimatedPayIcon.jsx
│       │   │   │       ├── AnimatedRegisterIcon.jsx
│       │   │   │       └── palette.js
│       │   │   ├── data/
│       │   │   │   └── blogPosts.js
│       │   │   ├── hooks/
│       │   │   │   ├── useGuest1Theme.ts
│       │   │   │   ├── useHoverCapable.d.ts
│       │   │   │   ├── useHoverCapable.js
│       │   │   │   ├── usePageActive.ts
│       │   │   │   ├── usePrefersReducedMotion.d.ts
│       │   │   │   ├── usePrefersReducedMotion.js
│       │   │   │   ├── usePublicContact.js
│       │   │   │   └── useRotatingIndex.ts
│       │   │   ├── lib/
│       │   │   │   └── marketplaceAdapter.js
│       │   │   ├── pages/
│       │   │   │   ├── AboutUs.jsx
│       │   │   │   ├── AuctionCalendar.jsx
│       │   │   │   ├── Auth.jsx
│       │   │   │   ├── Blog.jsx
│       │   │   │   ├── BlogPost.jsx
│       │   │   │   ├── CatalogueDetail.jsx
│       │   │   │   ├── ContactUs.jsx
│       │   │   │   ├── FAQs.jsx
│       │   │   │   ├── Grievance.jsx
│       │   │   │   ├── HelpCenter.jsx
│       │   │   │   ├── HowItWorks.jsx
│       │   │   │   ├── KnowledgeCenter.jsx
│       │   │   │   ├── Marketplace.jsx
│       │   │   │   ├── MarketReports.jsx
│       │   │   │   ├── Pricing.jsx
│       │   │   │   ├── PrivacyPolicy.jsx
│       │   │   │   ├── RequestAccess.jsx
│       │   │   │   ├── Roles.jsx
│       │   │   │   └── TermsAndConditions.jsx
│       │   │   ├── styles/
│       │   │   │   ├── about.css
│       │   │   │   ├── auth.css
│       │   │   │   ├── blog.css
│       │   │   │   ├── checkout.css
│       │   │   │   ├── enterprise.css
│       │   │   │   ├── index.css
│       │   │   │   ├── pages.css
│       │   │   │   ├── Pricing.css
│       │   │   │   ├── resources.css
│       │   │   │   └── support.css
│       │   │   └── utils/
│       │   │       ├── asset.js
│       │   │       └── random.ts
│       │   ├── layout/
│       │   │   ├── Chrome.tsx
│       │   │   ├── nav.ts
│       │   │   └── ScrollToTop.tsx
│       │   ├── lib/
│       │   │   ├── auditPack.ts
│       │   │   ├── clipboard.ts
│       │   │   ├── cmsContent.tsx
│       │   │   ├── confetti.ts
│       │   │   ├── csv.ts
│       │   │   ├── emd.ts
│       │   │   ├── format.ts
│       │   │   ├── lotStatus.ts
│       │   │   ├── money.ts
│       │   │   ├── useTick.ts
│       │   │   └── validators.ts
│       │   ├── pages/
│       │   │   ├── AuctionDetail.tsx
│       │   │   ├── BiddingRoom.tsx
│       │   │   ├── Browse.tsx
│       │   │   ├── Disputes.tsx
│       │   │   ├── Help.tsx
│       │   │   ├── Legal.tsx
│       │   │   ├── Noticeboard.tsx
│       │   │   ├── NotificationPrefs.tsx
│       │   │   ├── Profile.tsx
│       │   │   ├── admin/
│       │   │   │   ├── Audit.tsx
│       │   │   │   ├── Blacklist.tsx
│       │   │   │   ├── ChangeHistory.tsx
│       │   │   │   ├── Compliance.tsx
│       │   │   │   ├── Content.tsx
│       │   │   │   ├── ControlTower.tsx
│       │   │   │   ├── Dashboard.tsx
│       │   │   │   ├── Finance.tsx
│       │   │   │   ├── MasterData.tsx
│       │   │   │   ├── PageManager.tsx
│       │   │   │   ├── Roles.tsx
│       │   │   │   ├── SubAdmins.tsx
│       │   │   │   ├── TaxRules.tsx
│       │   │   │   └── Users.tsx
│       │   │   ├── auction/
│       │   │   │   ├── Announcements.tsx
│       │   │   │   ├── BiddingRoomOperator.tsx
│       │   │   │   ├── BiddingRooms.tsx
│       │   │   │   ├── BidMonitor.tsx
│       │   │   │   ├── Dashboard.tsx
│       │   │   │   ├── EmdEligibility.tsx
│       │   │   │   ├── History.tsx
│       │   │   │   ├── LiveAuctions.tsx
│       │   │   │   ├── Reports.tsx
│       │   │   │   ├── Results.tsx
│       │   │   │   ├── Schedule.tsx
│       │   │   │   └── shared.tsx
│       │   │   ├── buyer/
│       │   │   │   ├── AuctionStatus.tsx
│       │   │   │   ├── BecomeSeller.tsx
│       │   │   │   ├── BidNowAuctions.tsx
│       │   │   │   ├── BidNowLots.tsx
│       │   │   │   ├── Bids.tsx
│       │   │   │   ├── Dashboard.tsx
│       │   │   │   ├── Marketplace.tsx
│       │   │   │   ├── Shortlist.tsx
│       │   │   │   ├── ShortlistCatalogue.tsx
│       │   │   │   └── Wallet.tsx
│       │   │   ├── ceo/
│       │   │   │   ├── Approvals.tsx
│       │   │   │   ├── AuctionPerformance.tsx
│       │   │   │   ├── Dashboard.tsx
│       │   │   │   ├── Delegate.tsx
│       │   │   │   ├── Growth.tsx
│       │   │   │   ├── Issues.tsx
│       │   │   │   ├── ProfitLoss.tsx
│       │   │   │   ├── Reports.tsx
│       │   │   │   ├── Risk.tsx
│       │   │   │   └── shared.tsx
│       │   │   ├── cms/
│       │   │   │   ├── Blocks.tsx
│       │   │   │   ├── Overview.tsx
│       │   │   │   └── Sections.tsx
│       │   │   ├── exec/
│       │   │   │   ├── CatalogueBuilder.tsx
│       │   │   │   ├── Handover.tsx
│       │   │   │   ├── Logistics.tsx
│       │   │   │   ├── LotApproval.tsx
│       │   │   │   ├── Pipeline.tsx
│       │   │   │   └── Settlement.tsx
│       │   │   ├── field/
│       │   │   │   ├── CatalogueDetail.tsx
│       │   │   │   ├── InspectLot.tsx
│       │   │   │   ├── LotDetail.tsx
│       │   │   │   └── Queue.tsx
│       │   │   ├── finance/
│       │   │   │   ├── BankAccounts.tsx
│       │   │   │   ├── Commission.tsx
│       │   │   │   ├── Dashboard.tsx
│       │   │   │   ├── Deposits.tsx
│       │   │   │   ├── EmdLedger.tsx
│       │   │   │   ├── Invoices.tsx
│       │   │   │   ├── Payments.tsx
│       │   │   │   ├── ProfitLoss.tsx
│       │   │   │   ├── Reconciliation.tsx
│       │   │   │   ├── Refunds.tsx
│       │   │   │   ├── Reports.tsx
│       │   │   │   ├── shared.tsx
│       │   │   │   └── Withdrawals.tsx
│       │   │   ├── profile/
│       │   │   │   ├── common.tsx
│       │   │   │   ├── kit.tsx
│       │   │   │   ├── staff.tsx
│       │   │   │   └── trade.tsx
│       │   │   ├── rfq/
│       │   │   │   └── Rfq.tsx
│       │   │   ├── seller/
│       │   │   │   ├── CreateLot.tsx
│       │   │   │   ├── LiveMonitor.tsx
│       │   │   │   ├── MyLots.tsx
│       │   │   │   ├── Reports.tsx
│       │   │   │   ├── Settlement.tsx
│       │   │   │   ├── SettlementPayment.tsx
│       │   │   │   └── Workspace.tsx
│       │   │   └── sub/
│       │   │       ├── Approvals.tsx
│       │   │       ├── BidMonitor.tsx
│       │   │       ├── Content.tsx
│       │   │       ├── Disputes.tsx
│       │   │       ├── FieldExecutives.tsx
│       │   │       ├── Inbox.tsx
│       │   │       ├── MyActivity.tsx
│       │   │       ├── OpsConsole.tsx
│       │   │       ├── PaymentActivity.tsx
│       │   │       ├── Reports.tsx
│       │   │       ├── SellerVerification.tsx
│       │   │       ├── shared.tsx
│       │   │       └── WorkQueue.tsx
│       │   ├── store/
│       │   │   ├── constants.ts
│       │   │   ├── demoAccess.ts
│       │   │   ├── internal.ts
│       │   │   ├── seed.ts
│       │   │   ├── store.ts
│       │   │   ├── types.ts
│       │   │   └── slices/
│       │   │       ├── accountLifecycleSlice.ts
│       │   │       ├── accountStandingSlice.ts
│       │   │       ├── auctionFloorSlice.ts
│       │   │       ├── buyerSlice.ts
│       │   │       ├── ceoSlice.ts
│       │   │       ├── contentPublishingSlice.ts
│       │   │       ├── engineSlice.ts
│       │   │       ├── financeEligibilityDeskSlice.ts
│       │   │       ├── financeSlice.ts
│       │   │       ├── masterDataSlice.ts
│       │   │       ├── miscSlice.ts
│       │   │       ├── opsSlice.ts
│       │   │       ├── pageRegistrySlice.ts
│       │   │       ├── roleRegistrySlice.ts
│       │   │       ├── sellerSlice.ts
│       │   │       ├── sessionSlice.ts
│       │   │       ├── structuralRollbackSlice.ts
│       │   │       ├── subAdminSlice.ts
│       │   │       └── withdrawalDeskSlice.ts
│       │   └── types/
│       │       ├── index.ts
│       │       └── svg-maps.d.ts
│       └── tests/
│           ├── setup.ts
│           ├── helpers/
│           │   └── freshStore.ts
│           ├── lib/
│           │   ├── auditPack.test.ts
│           │   ├── sourceEncoding.test.ts
│           │   └── validators.test.ts
│           ├── store/
│           │   ├── account_lifecycle.characterization.test.ts
│           │   ├── admin_workflows.characterization.test.ts
│           │   ├── authorization_gaps.characterization.test.ts
│           │   ├── bidding.characterization.test.ts
│           │   ├── buyer_workflows2.characterization.test.ts
│           │   ├── buyer.characterization.test.ts
│           │   ├── content.characterization.test.ts
│           │   ├── disputes.characterization.test.ts
│           │   ├── eligibility_and_admin_tail.characterization.test.ts
│           │   ├── emd_exemption.characterization.test.ts
│           │   ├── finance_workflows.characterization.test.ts
│           │   ├── financial_calcs.characterization.test.ts
│           │   ├── lot_resolution.characterization.test.ts
│           │   ├── lot_writer_rules.characterization.test.ts
│           │   ├── masterdata.characterization.test.ts
│           │   ├── notifications.characterization.test.ts
│           │   ├── ops_inspection.characterization.test.ts
│           │   ├── ops_workflows2.characterization.test.ts
│           │   ├── persist.test.ts
│           │   ├── publish_catalogue.characterization.test.ts
│           │   ├── rbac_structure.characterization.test.ts
│           │   ├── scheduler_tick.characterization.test.ts
│           │   ├── seller.characterization.test.ts
│           │   ├── session.characterization.test.ts
│           │   └── withdrawal.characterization.test.ts
│           └── ui/
│               ├── a11yPrimitives.test.ts
│               ├── catalogueDetail.test.ts
│               └── publicSite.test.ts
└── server/
    ├── .env.example
    ├── package-lock.json
    ├── package.json
    ├── README.md
    ├── migrations/
    │   ├── 001_utf8mb4.sql
    │   ├── 002_home_core.sql
    │   ├── 003_lots_ends_at_nullable.sql
    │   ├── 004_buyer_core.sql
    │   ├── 005_buyer_complete.sql
    │   ├── 006_seller_core.sql
    │   ├── 007_auction_finance.sql
    │   ├── 008_admin_ceo.sql
    │   ├── 009_auth_security.sql
    │   ├── 010_cms.sql
    │   ├── 011_testimonials.sql
    │   ├── 012_impersonation.sql
    │   ├── 013_hardening.sql
    │   ├── 014_money.sql
    │   ├── 015_identity.sql
    │   ├── 016_tax_invoices.sql
    │   ├── 017_bidding_policy.sql
    │   ├── 018_inbox_compliance.sql
    │   ├── 019_rfq.sql
    │   └── 020_terms_per_catalogue.sql
    ├── scripts/
    │   ├── make-clean-dump.mjs
    │   ├── migrate.mjs
    │   ├── pool-check.mjs
    │   ├── reseed-page-registry.mjs
    │   ├── seed-cms.mjs
    │   ├── seed-demo.mjs
    │   ├── seed.mjs
    │   ├── set-password.mjs
    │   ├── smoke-auth.mjs
    │   └── test-connection.mjs
    ├── src/
    │   ├── app.mjs
    │   ├── server.mjs
    │   ├── auction/
    │   │   ├── autobid.mjs
    │   │   ├── bidding.mjs
    │   │   └── terms.mjs
    │   ├── auth/
    │   │   ├── authService.mjs
    │   │   ├── middleware.mjs
    │   │   ├── otp.mjs
    │   │   ├── password.mjs
    │   │   ├── registration.mjs
    │   │   ├── roles.mjs
    │   │   ├── sessions.mjs
    │   │   └── tokens.mjs
    │   ├── cms/
    │   │   ├── handlers.mjs
    │   │   ├── inventory.mjs
    │   │   ├── repository.mjs
    │   │   └── service.mjs
    │   ├── config/
    │   │   └── env.mjs
    │   ├── db/
    │   │   ├── guard.mjs
    │   │   └── pool.mjs
    │   ├── finance/
    │   │   ├── demoMoney.mjs
    │   │   ├── invoices.mjs
    │   │   ├── tax.mjs
    │   │   └── taxRules.mjs
    │   ├── http/
    │   │   ├── errors.mjs
    │   │   └── validate.mjs
    │   ├── jobs/
    │   │   └── scheduler.mjs
    │   ├── lib/
    │   │   ├── identifiers.mjs
    │   │   ├── records.mjs
    │   │   └── time.mjs
    │   ├── notify/
    │   │   └── provider.mjs
    │   ├── persistence/
    │   │   ├── entities.mjs
    │   │   ├── mutate.mjs
    │   │   └── policy.mjs
    │   ├── readmodels/
    │   │   ├── admin.mjs
    │   │   ├── auction.mjs
    │   │   ├── buyer.mjs
    │   │   ├── dto.mjs
    │   │   ├── exec.mjs
    │   │   ├── field.mjs
    │   │   ├── finance.mjs
    │   │   ├── home.mjs
    │   │   ├── platform.mjs
    │   │   └── seller.mjs
    │   ├── realtime/
    │   │   └── bus.mjs
    │   ├── routes/
    │   │   ├── auth.routes.mjs
    │   │   ├── cms.routes.mjs
    │   │   ├── compliance.routes.mjs
    │   │   ├── helpers.mjs
    │   │   ├── money.routes.mjs
    │   │   ├── persistence.routes.mjs
    │   │   ├── reads.routes.mjs
    │   │   ├── system.routes.mjs
    │   │   ├── trading.routes.mjs
    │   │   └── uploads.routes.mjs
    │   ├── security/
    │   │   ├── headers.mjs
    │   │   └── ratelimit.mjs
    │   └── services/
    │       ├── compliance.mjs
    │       ├── inbox.mjs
    │       ├── rfq.mjs
    │       ├── settings.mjs
    │       └── uploads.mjs
    └── tests/
        └── integration/
            ├── bidding.characterization.test.mjs
            ├── bidding.eligibility.test.mjs
            ├── bidding.policy.test.mjs
            ├── cms.characterization.test.mjs
            ├── db.guard.test.mjs
            ├── emd.ledger.test.mjs
            ├── errors.test.mjs
            ├── hydration.test.mjs
            ├── identity.test.mjs
            ├── inbox.test.mjs
            ├── invoices.test.mjs
            ├── policy.matrix.test.mjs
            ├── rfq.test.mjs
            ├── security.hardening.test.mjs
            ├── setup.env.mjs
            ├── uploads.policy.test.mjs
            └── helpers/
                └── reset.mjs
```

## B. What each top-level folder is for

| Folder or file | What it is | How it relates to the application |
|---|---|---|
| `README.md` | Front page of the repository | How to install, run, test and find documentation |
| `CLAUDE.md` | Rules for AI-assisted refactoring of this codebase | Read by AI coding assistants; also a useful summary of what must never change during a refactor |
| `.gitignore` | Which files Git must never track | Keeps secrets, generated output and personal tooling out of the repository |
| `.github/workflows/` | Two GitHub Actions workflows: `ci.yml` (build, syntax check, database migration and smoke test) and `deploy-pages.yml` (publishes the web app build to GitHub Pages) | They run only on pushes to `main` and on pull requests, never on this branch. They fix the paths `prototype_v2/ferrobid` and `server` |
| `prototype_v2/ferrobid/` | The web app (React, TypeScript, Vite) | Everything that runs in the browser |
| `prototype_v2/ferrobid/src/` | Web-app source, organised by responsibility: `pages/` (screens, one folder per role), `components/` and `layout/` (shared UI), `store/` (application state and actions), `application/` (business-rule planning functions with no UI), `api/` (talking to the server), `lib/` (small pure helpers), `types/`, `data/` (mock data for offline mode), `guest1/` (the public website and sign-in) | See section C |
| `prototype_v2/ferrobid/public/` | Static images copied into the build unchanged | Used by the public website and the app |
| `prototype_v2/ferrobid/tests/` | Vitest tests: store behaviour (`tests/store/`), helpers (`tests/lib/`), screen logic (`tests/ui/`) | `npm test`; 535 tests |
| `prototype_v2/ferrobid/scripts/` | Small Node tools: mock-data generators, the store dump that seeds the database, a persistence check, and the production-bundle secret check | Run by hand or by CI; not part of the app |
| `server/` | The API (Node.js, Express) | Everything that runs on the server |
| `server/src/` | API source, one folder per responsibility: `routes/` (HTTP endpoints), `auth/`, `security/`, `persistence/` (generic write path and permissions), `auction/`, `finance/`, `readmodels/` (data sent to each role), `services/`, `cms/`, `jobs/` (auction clock), `realtime/`, `notify/`, `http/`, `db/`, `config/`, `lib/` | See section C |
| `server/migrations/` | SQL files `001` to `020` that build the database step by step | Applied in order by `npm run db:migrate`; never edited after they are applied |
| `server/scripts/` | Database and operations tools: migrate, seed (fixture, CMS, development passwords, demonstration data), connection and pool checks, and the security smoke test | Run by hand or by CI |
| `server/tests/integration/` | `node:test` tests that call the real API code against a disposable MySQL database | `npm run test:integration`; 347 tests |
| `Docs/` | All project documentation | `architecture/` (how it works today), `specs/` (approved screens and roles), `audit/` (audit, decisions and readiness reports, with the scripts used), `history/` (superseded material) |

The database itself is not a folder in the repository: its structure is the migrations, its starting data comes from `server/scripts/seed*.mjs`, and its connection settings come from `server/.env` (see `server/.env.example`). Demonstration data (`scripts/seed-demo.mjs`, `DEMO_MONEY=1`, `VITE_DEMO=1`) is kept apart from production settings: the API refuses simulated money when `NODE_ENV=production`, and `npm run check:bundle` fails a build that carries the demonstration sign-in panel or password. `seed-demo.mjs` has no guard of its own; it is documented as local-only and must only be pointed at a throwaway database with `ENV_FILE`.

## C. Folder-by-folder and file-by-file explanation

Each table lists every tracked file in that folder. "Important dependencies" names the main modules or packages a file relies on.

### C1. Repository root and workflows

#### Root files

Files at the repository root that every developer meets first.

| File | Purpose | Status |
|---|---|---|
| `README.md` | Project front page: what FerroBid is, tech stack, folder layout, local quick start, demo setup, test commands, environment notes, documentation map, known limits. | current |
| `CLAUDE.md` | Standing rules for AI assistants on the behaviour-preserving DDD/SOLID refactor: what must never change, what is off limits, test-first method, commit message pattern. | current |
| `.gitignore` | Keeps dependencies, build output, secrets, uploaded files, generated seed dump, logs and personal tool folders out of git. | tooling |

#### .github/workflows/

GitHub Actions pipelines. They run against the `prototype_v2/ferrobid` and `server` folders, so those names must not change.

| File | Purpose | Status |
|---|---|---|
| `ci.yml` | CI on pushes to `main` and on pull requests: frontend type check and build, `node --check` on every server `.mjs` file, and a smoke test against a real MySQL (migrate, seed, start API, check it answers). | tooling |
| `deploy-pages.yml` | On push to `main` (or by hand) builds the web app and publishes it to GitHub Pages as the demo site. | tooling |

### C2. Web app: configuration, scripts, tests and core source

How the pieces fit, in one paragraph: the browser app keeps all its data in one in-memory store (`src/store`). Store actions hand the real business rules to small planning functions (`src/application`), which use pure helpers (`src/lib`). Changes made in the store are automatically sent to the server by a background queue (`src/api/persist.ts`); the server is the real database owner. Screens (`src/pages`, excluded here) read from the store.

#### prototype_v2/ferrobid/ (root files)

Build, install and type-check settings, plus the two human-written guides for the app.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `.env.example` | Template for build-time settings; only one: the API address (`VITE_API_URL`, default localhost:4000). | Configuration | Vite env; server `ALLOWED_ORIGINS` |
| `.gitignore` | Ignores `*.local` files (e.g. `.env.local`); the main ignore rules live in the repo-root `.gitignore`. | Repo hygiene | Root `.gitignore` |
| `.npmrc` | Sets `legacy-peer-deps=true`, the setting the lockfile was generated with, so `npm ci` resolves the same everywhere. | Install | `package-lock.json` |
| `ARCHITECTURE.md` | Rules for building pages: no sidebars, design tokens, UI-kit cheat sheet, store-selector rules. | Developer guide | `components/ui.tsx`, `layout/Chrome.tsx` |
| `README.md` | How to run, build and test; environment variables; a map of the source folders. | Developer guide | npm scripts |
| `index.html` | The single HTML page; loads Google fonts and starts `src/main.tsx`. | App entry | `src/main.tsx` |
| `package-lock.json` | Exact versions of every installed library, so installs are repeatable. | Install | npm |
| `package.json` | App name, npm scripts (dev, build, test, `typecheck` for app and tests, mock data, bundle check) and library list. | Build / tooling | React 19, Vite, Zustand, vitest |
| `tsconfig.json` | Top-level TypeScript file; points to the app and node configs only. | Type-checking | `tsconfig.app.json`, `tsconfig.node.json` |
| `tsconfig.app.json` | Strict TypeScript rules for everything in `src/` (unused code is an error). | Type-checking | TypeScript |
| `tsconfig.node.json` | TypeScript rules for `vite.config.ts` only. | Type-checking | Node types |
| `tsconfig.test.json` | TypeScript rules covering `src` and `tests`; used by `npm run typecheck` / `typecheck:tests` so the tests are type-checked too (kept out of `npm run build`, which CI runs). | Type-checking (tests) | TypeScript |
| `vite.config.ts` | Vite build setup: relative base path, React and Tailwind plugins. | Build | `@vitejs/plugin-react`, `@tailwindcss/vite` |
| `vitest.config.ts` | Test runner setup: forces local seed data on, runs test files one at a time, 30s timeout. | Testing | `tests/setup.ts` |

#### prototype_v2/ferrobid/scripts/

Command-line helpers run by developers, not shipped to users: they make mock data, check builds and test saving.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `check-bundle-secrets.mjs` | Scans the built `dist/` folder and fails if demo passwords or similar strings are in it. | Release safety (`npm run check:bundle`) | `dist/` output |
| `dump-store.ts` | Runs the store's seeding in Node and prints the result as JSON, used to load the database. | Database seeding | `src/store/store.ts` |
| `generate-history.mjs` | Adds 12 months of invented past trading (prefixed `h`) on top of the mock JSON files. | Mock data (`npm run mock:history`) | `src/data/mock/*.json` |
| `generate-mock.mjs` | Builds the main demo scenario (catalogues, lots, wallets, bids) into the mock JSON files. | Mock data (`npm run mock`) | `src/data/mock/*.json` |
| `verify-persistence.ts` | Runs the real store with a fake network and prints what each action would send to the server. | Persistence check (manual) | `src/api/persist.ts`, store |

#### prototype_v2/ferrobid/src/

The three files that start the app: the page shell and routes, the entry point, and the global styles.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `App.tsx` | The route tree: every URL, which role may see it, and the per-role layouts that load that role's data. | Routing / role access | `react-router-dom`, `components/RequireRole`, `api/hooks/*` |
| `index.css` | Tailwind setup and the design tokens (colours, fonts, card style, animations) for the whole product. | Look and feel | Tailwind v4 |
| `main.tsx` | Starts React, restores a saved login, loads public data, starts saving, and picks the public site or the main app. | App entry | `api/persist`, `api/auth`, `guest1/Guest1Gate` |

#### prototype_v2/ferrobid/src/api/

Everything that talks to the server: logging in, sending requests, saving store changes in the background, and a few uploads.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `auth.ts` | Sign in, sign out, change password, restore a session, and staff "log in as" another user. | Login / sessions | `client.ts` |
| `client.ts` | The HTTP helper: base URL, GET/POST/upload calls, token handling and refresh, impersonation snapshot. | Server access | `fetch`, browser storage |
| `cmsAdmin.ts` | Editor-side calls for the website content system: sections, blocks, publish, unpublish, roll back. | Content management (CMS) | `client.ts`, `hooks/useCmsPage.ts` |
| `hydrateExtras.ts` | Small shared piece that merges notifications and CEO approvals into every role's data load. | Data loading | `types` |
| `identity.ts` | Registration, email code check, resend and password recovery calls (used by the public sign-up pages). | Registration / recovery | `client.ts` |
| `inspectionPhotos.ts` | Upload, list and open inspection photos for a lot; checks file type and size first. | Field inspection | `client.ts` |
| `persist.ts` | Watches the store, works out which rows changed, and sends them to the server in batches; also swaps in server-checked bidding. | Saving changes | `persistCore.ts`, `store/store.ts` |
| `persistCore.ts` | The pure rules behind saving: which row changed, retry or give up, wait times, undo of rejected changes. | Saving changes | `client.ts` |
| `proofUpload.ts` | Uploads a buyer's payment proof, retrying briefly while the claim is still being saved. | Buyer wallet | `client.ts` |
| `publicApi.ts` | Signed-out calls: enquiries, grievances, tracking a grievance, public contact details. | Public site | `client.ts` |
| `rfq.ts` | Calls for buyer requirements (RFQs) and seller quotes: list, create, quote, accept, close. | RFQ module | `client.ts` |

#### prototype_v2/ferrobid/src/api/hooks/

React hooks that load each role's data from the server into the store when a role's area opens, plus the live auction feed and website content reader.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `useAdminData.ts` | Loads Sub Admin, Super Admin and CEO data (three hooks sharing one loader) and replaces those store slices. | Admin / CEO workspaces | `client.ts`, `persist.ts` |
| `useAuctionData.ts` | Loads the Auction Manager's data; replaces most slices but keeps wallet statements. | Auction manager workspace | `hydrateExtras.ts`, store |
| `useBuyerData.ts` | Loads the signed-in buyer's data and merges it in, with different merge rules per slice. | Buyer workspace | `client.ts`, store |
| `useCmsPage.ts` | Reads website content blocks with a fallback to built-in text; caches and can refresh a page. | CMS (reading side) | `client.ts` |
| `useExecData.ts` | Loads the Operations Manager's data; replaces catalogues, lots, inspections and deliveries. | Operations workspace | `hydrateExtras.ts`, store |
| `useFieldData.ts` | Loads the field executive's assigned catalogues and lots and merges them in. | Field inspection workspace | `hydrateExtras.ts`, store |
| `useFinanceData.ts` | Loads the Finance Administrator's data, including full wallet statements. | Finance workspace | `hydrateExtras.ts`, store |
| `useHomeData.ts` | The start-up fetch: public catalogues, notices and user directory, loaded once for everyone. | Public bootstrap | `client.ts`, store |
| `useLiveStream.ts` | Listens to the server's live feed (`/api/stream`) so all bidders see the same auction state. | Live auction | `EventSource`, store |
| `useSellerData.ts` | Loads the seller's data; the seller's lots are replaced, other slices merged. | Seller workspace | `hydrateExtras.ts`, store |

#### prototype_v2/ferrobid/src/application/

The "business rules" layer: each file holds planning functions that check who may do an action and return what to change and who to notify. They do not touch the screen or network; the store applies the result. Most headers say the code was "moved verbatim" from a store slice.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `accountDetails.ts` | Plan for an admin correcting a user's own account details. | User administration | `authorization.ts` |
| `accountLifecycle.ts` | Plans for creating a Sub Admin account and changing an account's status. | User administration | `authorization.ts` |
| `announcements.ts` | Plan for sending a platform or auction notice. | Noticeboard | `authorization.ts` |
| `authorization.ts` | One shared table and checker for "is this role allowed" rules used across the plans. Takes `FINANCE_ROLES` (who may move money) from `store/constants.ts`. | Access control | `types`, `store/constants` |
| `buyerRegistration.ts` | Plans for seller KYC application, bank account, deposit claim and EMD-exemption request. | Buyer onboarding | `store/constants.ts` |
| `catalogue.ts` | Plans for publishing a draft catalogue, assigning inspectors and publishing. | Catalogue pipeline | `lib/emd`, `lib/money` |
| `ceoApprovals.ts` | Plans for the CEO sign-off queue: request, ask, delegate and decide. | CEO approvals | `authorization.ts` |
| `contentPublishing.ts` | Plans for the website-copy workflow: draft, publish, return. | Content workflow | `authorization.ts` |
| `deliveryHandover.ts` | Plans for booking a yard slot, recording weighment and completing lifting. | Delivery handover | `store/constants.ts` |
| `disputeLifecycle.ts` | Plans for opening and resolving a dispute (may raise a refund). | Disputes | `authorization.ts` |
| `disputeReply.ts` | Plan for a support-desk reply on a dispute. | Disputes | `authorization.ts` |
| `emdForfeiture.ts` | Plans for Finance/CEO to raise or waive an EMD forfeiture. | Finance / EMD | `lib/emd`, `authorization.ts` |
| `financeConfig.ts` | Plan for changing finance rates and CEO sign-off thresholds. | Finance settings | `store/constants.ts` |
| `financeEligibilityDesk.ts` | Plans for demand drafts, bank account checks, deposit claim and EMD-exemption decisions. | Buyer eligibility (Finance) | `authorization.ts` |
| `financePayments.ts` | Plan for Finance confirming a buyer's payment receipt. | Finance payments | `lib/money` |
| `financeSettlement.ts` | Plans for confirming or querying seller commission settlement and flagging overdue payments. | Finance settlement | `authorization.ts` |
| `invoicing.ts` | Plans to issue, reissue and cancel invoices. | Finance invoicing | `authorization.ts` |
| `lotResolution.ts` | Plans for four lot-status moves: resolve a flagged lot, approve or mark unsold a below-reserve (STA) lot, return a refused lot to the pipeline. | Lot pipeline | `lotTransitions.ts` |
| `lotSubmission.ts` | Plan for a seller submitting a new lot. | Seller lots | `lib/format` |
| `lotTransitions.ts` | Shared table of which role may move a lot from which status, for nine lot-status actions. | Lot pipeline / access control | `authorization.ts` |
| `masterData.ts` | Plans for editing categories, units, yards and terms versions, with undo snapshots. | Master data (Super Admin) | `authorization.ts` |
| `moderation.ts` | Plans for submitting and approving or rejecting testimonials. | Public-site moderation | `authorization.ts` |
| `opsInspection.ts` | Plans for field inspection, lot approve/flag/reject, inspection waiver, seller KYC decision, handover. Also defines the shared "notification plan" type. | Inspection / quality gate | `lib/lotStatus`, `authorization.ts` |
| `pageRegistry.ts` | Plans for renaming, hiding, moving and adding menu pages per role. | Page manager (Super Admin) | `store/constants.ts` |
| `reconciliation.ts` | Plans for matching or unmatching bank statement lines and flagging or escalating breaks. | Finance reconciliation | `authorization.ts` |
| `refunds.ts` | Plans to raise, decide and process refunds into the wallet (with a CEO threshold). | Finance refunds | `authorization.ts`, `lib/money` |
| `roleRegistry.ts` | Plans to add, remove, duplicate and restore roles. | Role manager (Super Admin) | `authorization.ts` |
| `sellerWorkflow.ts` | Plans for a seller accepting or rejecting a cleared price and recording commission settlement. | Seller post-auction | `authorization.ts` |
| `structuralRollback.ts` | Plans to undo one structural change or restore the platform to an earlier point. | Super Admin undo | `store/constants.ts` |
| `subAdminWorkflow.ts` | Plans for a Sub Admin reviewing another role's action and saving a handover note. | Sub Admin desk | `authorization.ts` |
| `userStanding.ts` | Plan to mark an account good, watchlist or defaulter. | Account standing | `authorization.ts` |
| `withdrawal.ts` | Plans for a buyer requesting or cancelling a wallet withdrawal. | Buyer wallet | `lib/format` |
| `withdrawalDesk.ts` | Plans for withdrawal review, release, failure and the withdrawal-window setting. | Finance withdrawals | `authorization.ts` |

#### prototype_v2/ferrobid/src/components/

Reusable screen parts shared by many pages: the basic UI kit, entry gates, route guards, banners and the error screen.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `BidroomGate.tsx` | The single door into the bidding room: checks shortlist, pending EMD and terms before entry. | Bidding access | `store`, `lib/emd` |
| `EmdExemption.tsx` | Button and form for a buyer who missed the EMD deadline to ask for reopening. | Buyer EMD | `store`, `components/ui` |
| `EmdReminder.tsx` | Banner warning a buyer that a shortlisted catalogue's EMD deadline is under 24 hours away. | Buyer EMD | `lib/emd`, `lib/useTick` |
| `ErrorBoundary.tsx` | Catches a page crash and shows a friendly message while the rest of the app keeps working. | Reliability | React |
| `GuestGate.tsx` | Controls "Browse as Guest": lets guests look, and stops actions that would make them a participant. | Guest access | `store`, router |
| `ImpersonationBanner.tsx` | Permanent bar shown while an admin is signed in as another user. | Support / admin | `api/auth` |
| `InspectionPhotos.tsx` | Shows the photos a field executive uploaded for a lot, for Operations to open. | Field inspection | `api/inspectionPhotos` |
| `MarketInsights.tsx` | Dashboard block with price benchmarks, clearing index, regional demand and momentum charts. | Super Admin dashboard | `recharts`, `@svg-maps/india` |
| `RequireRole.tsx` | Route guards: blocks pages for signed-out visitors or the wrong role; also lists the route role groups, including `FINANCE_DESK_ROLES` (who may open the Finance pages). | Access control | `store`, router |
| `TimeTravelModal.tsx` | QA-only dialog to move the app clock forward or back to test countdowns and closing. | Testing aid | `store/slices/engineSlice` |
| `domain.tsx` | Shared catalogue card and category tile used on Home, Browse and role pages. | Catalogue display | `store/store`, `lib/emd`, `data/*` |
| `ui.tsx` | The main UI kit: buttons, chips, modals, tabs, form fields, toasts, countdown, plus mock payment/OTP dialogs. | Shared UI | `store/store`, `lucide-react` |

#### prototype_v2/ferrobid/src/layout/

The shell around every page: top bar, menus, footer, and the default menu for each role.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `Chrome.tsx` | The sticky top navigation, user menu, notifications, footer and the `Page` wrapper every page uses. | App shell | `nav.ts`, store, router |
| `ScrollToTop.tsx` | Resets scroll position when the route changes (the hash router does not do it). | App shell | `react-router-dom` |
| `nav.ts` | The shipped default menu for every role; the store copies it into the editable page registry. | Navigation | `types` |

#### prototype_v2/ferrobid/src/lib/

Small pure helper functions with no screen or store of their own: money maths, formatting, validation, CSV, EMD timing.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `auditPack.ts` | Turns the Finance screen's figures and audit events into CSV rows, safe against missing fields. | Finance audit export | `csv.ts`, `format.ts` |
| `clipboard.ts` | Copies text and honestly reports success, with a fallback for browsers that block it. | Utility | Browser API |
| `cmsContent.tsx` | Turns a CMS block's raw value (text, link, image, rich text, Q&A) into on-screen output. | CMS rendering | React |
| `confetti.ts` | Draws a short confetti animation when a buyer wins a lot. | Bidding room | Browser canvas |
| `csv.ts` | The single CSV writer: quotes cells properly and triggers a download. | Exports | Browser API |
| `emd.ts` | Rules for EMD deadlines and windows, total EMD required and forfeiture amount. | EMD | `types` |
| `format.ts` | Indian-style rupee, number, date and countdown formatting, plus ID generators. | Utility | None |
| `lotStatus.ts` | Maps an inspection outcome (verified, flagged, etc.) to the lot status it produces. | Lot pipeline | `types` |
| `money.ts` | The money model: reserve, cleared value, commission, amounts due, overdue ageing, period ranges. | Finance maths | `types` |
| `useTick.ts` | A once-a-second timer hook that drives countdowns, bots and auction closing; also a `useNow` reader. | Live auction clock | `store/store` |
| `validators.ts` | Format checks for PAN, GSTIN, IFSC, phone and password, matching the server's rules. | Registration / KYC | None |

#### prototype_v2/ferrobid/src/store/

The app's in-memory database and all its actions (about 127), built with Zustand. This is where screens read and change data.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `constants.ts` | Shared role groups, labels, default finance settings, storage keys and small helpers (password mask, hash, generator). | Store support | `types` |
| `demoAccess.ts` | Demo logins, shared demo password and the emergency (break-glass) account, active only in demo builds. | Demo sign-in | `VITE_DEMO` flag |
| `internal.ts` | Shared store helpers for bidding, wallet and EMD moves, notification fan-out and structural undo snapshots. | Store support | `constants.ts`, `application/authorization` |
| `seed.ts` | Loads the mock JSON and shifts all times to "now"; returns empty data in a normal browser. | Offline / test data | `data/mock/*.json` |
| `store.ts` | The composition root: creates the store from all slices, and exports selectors such as bid ladders and menu builders. | Whole store | `slices/*`, `seed.ts`, `types.ts` |
| `types.ts` | The store's `State` type: every data field and action signature (`upsertMasterYard` takes an optional `id`: none means a new yard). | Store contract | `types/index.ts` |

#### prototype_v2/ferrobid/src/store/slices/

The store's actions, split into one file per area. Each action asks an `application/` planning function what to do, then updates data, writes the audit log and sends notifications.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `accountLifecycleSlice.ts` | Actions to create Sub Admins, set account status, correct user details and reset passwords. | User administration | `application/accountLifecycle`, `api/client` |
| `accountStandingSlice.ts` | Action to set a user's standing (good, watchlist, defaulter). | Account standing | `application/userStanding` |
| `auctionFloorSlice.ts` | Auction-floor actions: reschedule or return a catalogue, cancellation and bid-void requests, bid flags, announcements, result confirmation, below-reserve (STA) referrals. | Auction control | `application/announcements` |
| `buyerSlice.ts` | Buyer actions: shortlist, EMD, wallet, KYC, bank accounts, deposits, withdrawals, yard slots, weighment. | Buyer | `application/withdrawal`, `lib/emd` |
| `ceoSlice.ts` | CEO actions: request sign-off, ask for info, delegate, decide. | CEO approvals | `application/ceoApprovals` |
| `contentPublishingSlice.ts` | Actions for a Super Admin to publish or return website content drafts. | Content workflow | `application/contentPublishing` |
| `engineSlice.ts` | The one-second `tick` (countdowns, bots, closing lots) and the test clock offset. | Auction engine | `store/constants` |
| `financeEligibilityDeskSlice.ts` | Actions for demand drafts, bank and deposit verification, EMD exemption decisions, company bank accounts. | Finance eligibility | `application/financeEligibilityDesk` |
| `financeSlice.ts` | Finance actions: payments, forfeiture, finance config, settlement, refunds, invoices, reconciliation. | Finance | several `application/finance*` files |
| `masterDataSlice.ts` | Actions to edit categories, units, yards and terms versions. | Master data | `application/masterData` |
| `miscSlice.ts` | Small leftovers: open a dispute, submit and moderate testimonials. | Disputes / moderation | `application/disputeLifecycle`, `moderation` |
| `opsSlice.ts` | Operations actions: inspections, lot decisions, seller KYC, catalogue publish and assign, seller decisions, and live-sale controls (pause, resume, extend, cancel, void bid). | Operations pipeline | `application/opsInspection`, `catalogue` |
| `pageRegistrySlice.ts` | Actions to rename, hide, move, attach and add menu pages. | Page manager | `application/pageRegistry` |
| `roleRegistrySlice.ts` | Actions to add, remove, duplicate and restore roles. | Role manager | `application/roleRegistry` |
| `sellerSlice.ts` | Single action: a seller creates a lot. | Seller | `application/lotSubmission` |
| `sessionSlice.ts` | Sign in, sign out, adopt a server session, impersonation and demo role switching. | Login / session | `api/auth`, `store/demoAccess` |
| `structuralRollbackSlice.ts` | Actions to undo one structural change or restore the platform to a point in time. | Super Admin undo | `application/structuralRollback` |
| `subAdminSlice.ts` | Sub Admin actions: dispute reply and resolve, content drafts, review actions, handover notes. | Sub Admin desk | `application/disputeLifecycle`, `subAdminWorkflow` |
| `withdrawalDeskSlice.ts` | Finance withdrawal approve, process, fail and the withdrawal-window setting. | Finance withdrawals | `application/withdrawalDesk` |

#### prototype_v2/ferrobid/src/types/

Shared TypeScript definitions for the whole app.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `index.ts` | All domain types: roles, catalogues, lots, bids, wallets, disputes, invoices, audit events and more. | Domain model | None |
| `svg-maps.d.ts` | Small type declaration so the India map package compiles. | Typing fix | `@svg-maps/india` |

#### prototype_v2/ferrobid/src/data/

Fixed reference data used by the interface: metal categories and their stock photos.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `categoryImages.ts` | Web links to stock photos (Wikimedia) for each metal category, with a lookup function. | Catalogue display | `types` |
| `categoryMeta.ts` | The list of metal categories (key, label, colour hue) used by the store and cards. | Master data | `types` |

#### prototype_v2/ferrobid/src/data/mock/

Sample data in JSON form, used only for offline UI work and tests (`VITE_LOCAL_SEED=1`); a normal browser starts empty and fills from the server. Rebuilt by the scripts. All 22 files are read by `store/seed.ts`.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `anchor.json` | The single reference date; all other times are shifted so this becomes "now". | Seed timing | `seed.ts` |
| `announcements.json` | Sample platform and auction notices. | Noticeboard | `seed.ts` |
| `auditEvents.json` | Sample audit log entries (about 3,650 lines). | Audit trail | `seed.ts` |
| `autoBids.json` | One sample auto-bid setting for a buyer. | Bidding | `seed.ts` |
| `bankAccounts.json` | Empty list (no buyer bank accounts in the sample). | Buyer wallet | `seed.ts` |
| `bids.json` | Sample bid history (about 52,700 lines). | Bidding | `seed.ts` |
| `catalogues.json` | Sample auction catalogues (about 7,000 lines). | Catalogues | `seed.ts` |
| `companyBankAccounts.json` | The platform's own bank accounts, shown as payment targets. | Finance | `seed.ts` |
| `deliveryOrders.json` | Sample post-sale delivery orders and amounts (about 27,400 lines). | Delivery / finance | `seed.ts` |
| `demandDrafts.json` | Empty list. | Finance | `seed.ts` |
| `depositClaims.json` | Empty list. | Buyer wallet | `seed.ts` |
| `disputes.json` | Sample dispute tickets. | Disputes | `seed.ts` |
| `inspectionReports.json` | Sample field inspection reports (about 42,500 lines). | Field inspection | `seed.ts` |
| `inspectionSlots.json` | Sample yard-inspection bookings by buyers. | Delivery handover | `seed.ts` |
| `lots.json` | Sample lots (about 63,000 lines, the largest file). | Lots | `seed.ts` |
| `notifications.json` | Sample user notifications. | Notifications | `seed.ts` |
| `selections.json` | Sample buyer shortlists of lots per catalogue. | Buyer shortlist | `seed.ts` |
| `termsSets.json` | Sample terms and conditions versions. | Legal terms | `seed.ts` |
| `users.json` | Sample users for all roles. | Accounts | `seed.ts` |
| `wallets.json` | Sample buyer wallets with ledger entries (about 10,500 lines). | Wallet / EMD | `seed.ts` |
| `watchlist.json` | Sample buyer watched catalogues. | Buyer watchlist | `seed.ts` |
| `withdrawalRequests.json` | Empty list. | Wallet withdrawals | `seed.ts` |

#### prototype_v2/ferrobid/tests/

Test setup shared by all tests: a browser stand-in for Node.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `setup.ts` | Adds minimal browser stand-ins (storage, page object) so the real store runs under Node. | Test setup | `vitest.config.ts` |

#### prototype_v2/ferrobid/tests/helpers/

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `freshStore.ts` | Loads a brand-new, freshly seeded copy of the store for each test. | Test helper | `vitest`, `store/store` |

#### prototype_v2/ferrobid/tests/lib/

Tests for the pure helper code.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `auditPack.test.ts` | Checks the Finance audit export does not crash on missing fields and matches the screen. | Finance export | `lib/auditPack` |
| `sourceEncoding.test.ts` | Fails if any source file has garbled text (double-encoded UTF-8) or a BOM. | Code hygiene | Node `fs` |
| `validators.test.ts` | Checks PAN, GSTIN, IFSC, phone and password rules against the same cases the server uses. | Registration / KYC | `lib/validators` |

#### prototype_v2/ferrobid/tests/store/

"Characterization" tests: they record how the store behaves today, so the code can be reorganised without changing results. File names mostly show the area; some also name the refactor phase.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `account_lifecycle.characterization.test.ts` | Pins creating a Sub Admin and changing account status. | User administration | `freshStore` |
| `admin_workflows.characterization.test.ts` | Pins testimonial moderation, CEO sign-off queue and returning content drafts. | Admin desks | `freshStore` |
| `authorization_gaps.characterization.test.ts` | Pins four role checks that had no wrong-role test before. | Access control | `freshStore` |
| `bidding.characterization.test.ts` | Pins bid rules: minimum step, live-only, pause, anti-snipe, sealed tenders. | Bidding | `freshStore` |
| `buyer.characterization.test.ts` | Pins shortlist, EMD funding and wallet top-up. | Buyer | `freshStore` |
| `buyer_workflows2.characterization.test.ts` | Pins yard booking, seller KYC, weighment, bank accounts and deposit claims. | Buyer | `freshStore` |
| `content.characterization.test.ts` | Pins the content-draft publish and return workflow. | Content workflow | `freshStore` |
| `disputes.characterization.test.ts` | Pins opening, replying to and resolving disputes (with or without refund). | Disputes | `freshStore` |
| `eligibility_and_admin_tail.characterization.test.ts` | Pins finance eligibility, master data, account-detail edits and Sub Admin review. | Finance / admin | `freshStore` |
| `emd_exemption.characterization.test.ts` | Pins the missed-EMD-deadline exemption request path. | Buyer EMD | `freshStore` |
| `finance_workflows.characterization.test.ts` | Pins settlement, refunds, invoicing and reconciliation, including exact thresholds. | Finance | `freshStore` |
| `financial_calcs.characterization.test.ts` | Pins EMD totals, reserve value, forfeiture amount and inspection-to-lot-status mapping. | Finance maths | `freshStore` |
| `lot_resolution.characterization.test.ts` | Pins the four guarded lot-status moves. | Lot pipeline | `freshStore` |
| `lot_writer_rules.characterization.test.ts` | Proves the shared lot-status rules table gives the same results as the old inline checks. | Lot pipeline | `freshStore` |
| `masterdata.characterization.test.ts` | Pins master-data editing (Super Admin only) and its change log. | Master data | `freshStore` |
| `notifications.characterization.test.ts` | Pins per-user and broadcast notifications and read state. | Notifications | `freshStore` |
| `ops_inspection.characterization.test.ts` | Pins field inspection then Operations approve, flag or reject. | Inspection | `freshStore` |
| `ops_workflows2.characterization.test.ts` | Pins seller KYC decisions, handover close-out, catalogue assembly and inspector assignment. | Operations | `freshStore` |
| `persist.test.ts` | Tests the saving queue's rules: retry vs give up, back-off, row diffing, rollback. | Persistence | `api/persistCore`, `api/client` |
| `publish_catalogue.characterization.test.ts` | Pins publishing a draft catalogue (guards, schedule mode, CEO gate). | Catalogue pipeline | `freshStore` |
| `rbac_structure.characterization.test.ts` | Pins role and page registry changes and the undo / restore-to-point system. | Role and page manager | `freshStore` |
| `scheduler_tick.characterization.test.ts` | Pins the store's tick that closes lots past their end time. | Auction engine | `freshStore` |
| `seller.characterization.test.ts` | Pins seller lot submission gated on verification. | Seller | `freshStore` |
| `session.characterization.test.ts` | Pins demo sign-in and session behaviour. | Login | `freshStore` |
| `withdrawal.characterization.test.ts` | Pins a buyer's wallet withdrawal request and cancel. | Buyer wallet | `freshStore` |

#### prototype_v2/ferrobid/tests/ui/

Screen tests: pages are drawn to text on the server side (no browser) and checked.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `a11yPrimitives.test.ts` | Checks shared controls carry accessible names and states, and the copy helper reports truthfully. | Accessibility | `components/ui`, `lib/clipboard` |
| `catalogueDetail.test.ts` | Checks the public catalogue page survives real API payloads and a crashing page shows a fallback. | Public catalogue | `guest1/pages/CatalogueDetail`, `ErrorBoundary` |
| `publicSite.test.ts` | Checks public pages make no unsupported claims and the enquiry form is wired to the API. | Public site | `guest1/pages/*` |

### C3. Web app: screens (`src/pages/`)

Routes are declared in `prototype_v2/ferrobid/src/App.tsx` (HashRouter, so every path is used as `#/path`). Role gates come from `src/components/RequireRole.tsx`. "exec" means the Operation Manager (`exec_manager`). Where a gate also lets in other roles, they are listed after the main role.

#### prototype_v2/ferrobid/src/pages/ (top level)

Screens that are not owned by one role: the public catalogue pages, the bidding room, help and legal pages, and the account pages every signed-in user has.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `AuctionDetail.tsx` | Catalogue detail: facts strip, lots list with filters and shortlist, terms, inspection, documents | Any (buyers use it most) | `/catalogue/:id` |
| `BiddingRoom.tsx` | Live per-lot bidding screen: rate ladder, quick bid, auto-bid, EMD check, anti-snipe timer | Buyer | `/bidding/:catalogueId` |
| `Browse.tsx` | Browse catalogues in Live / Upcoming / Closed tabs with search and filters | Any, incl. visitors | `/browse` |
| `Disputes.tsx` | Raise a support or dispute ticket and follow the replies | Buyer, Seller | `/disputes` |
| `Help.tsx` | How FerroBid works by role, FAQ list, support contacts | Public | `/help`, `/help/faqs` |
| `Legal.tsx` | Terms of Use, Privacy Policy and auction terms on one tabbed page | Public | `/legal`, `/legal/privacy`, `/legal/terms` |
| `Noticeboard.tsx` | List of platform and catalogue announcements | Any | `/noticeboard` |
| `NotificationPrefs.tsx` | Per-event notification switches and delivery channels (saved locally, shows a toast) | Any signed-in user | `/settings/notifications` |
| `Profile.tsx` | One profile page for every role: identity card, key figures, then account, security and preference panels. It assembles the panels from `profile/` | Any signed-in user | `/profile` |

#### prototype_v2/ferrobid/src/pages/profile/

Building blocks for `Profile.tsx`. These are not screens; each file supplies panels or styling for the profile page.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `kit.tsx` | Design kit for the profile page: role accent colours, identity plate, tab rail, `Panel`, `Row`, `SaveBar` | Helper, all roles | — |
| `common.tsx` | Panels every role has: account form, change-password dialog, security, preferences, plus form helpers | Helper, all roles | — |
| `trade.tsx` | Buyer and seller panels: verification documents, bidding settings, selling defaults | Helper, Buyer and Seller | — |
| `staff.tsx` | Panels for the seven staff desks: field kit and coverage, ops, auction, finance, sub admin, super admin and CEO authority, delegation | Helper, staff roles | — |

#### prototype_v2/ferrobid/src/pages/buyer/

The buyer's workspace: find auctions, shortlist lots, fund EMD, bid, track wins, handle the wallet. It also holds the KYC wizard that sellers reuse.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Dashboard.tsx` | Buyer home: action feed (next auction to bid in, EMD deadlines) and a calendar | Buyer | `/buyer` |
| `Marketplace.tsx` | Browse and shortlist catalogues as a photo card grid with filters and sort | Buyer | `/buyermarketplace` |
| `Shortlist.tsx` | My shortlisted catalogues, soonest EMD deadline first | Buyer | `/buyer/shortlist` (old `/buyer/emd-shortlisted-catalogue` redirects here) |
| `ShortlistCatalogue.tsx` | One shortlisted catalogue: pick lots and fund the EMD | Buyer | `/buyer/shortlist/:catalogueId` |
| `BidNowAuctions.tsx` | Picker of live auctions where the buyer has shortlisted lots, soonest closing first | Buyer | `/buyer/bid-now` |
| `BidNowLots.tsx` | Pick lots in one live auction, then go to the bidding room | Buyer | `/buyer/bid-now/:catalogueId` |
| `Bids.tsx` | My bids and results: active, won, all (including lost and subject-to-approval) | Buyer | `/buyer/bids` |
| `AuctionStatus.tsx` | After a win: tracker from payment and DD to lifting, gate pass and completion | Buyer | `/buyer/auction-status` |
| `Wallet.tsx` | Wallet: deposits, withdrawals, bank accounts, refunds, ledger statement (money movement is simulated, checked by people) | Buyer | `/buyer/wallet` |
| `BecomeSeller.tsx` | KYC wizard: business details, documents, bank. Used by buyers and sellers | Buyer, Seller | `/buyer/kyc`, `/seller/verification` |

#### prototype_v2/ferrobid/src/pages/seller/

The seller's workspace: create lots, follow them through approval and auction, then settle and pay commission.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Workspace.tsx` | Seller overview: my catalogues, pipeline and live actions | Seller | `/seller` |
| `CreateLot.tsx` | Create a lot with a single form, or a bulk CSV mode (placeholder) | Seller | `/seller/create-lot` |
| `MyLots.tsx` | My lots and batches by stage: pipeline, approved, in auction, closed | Seller | `/seller/lots` |
| `LiveMonitor.tsx` | Read-only view of my live catalogues | Seller | `/seller/monitor` |
| `Reports.tsx` | Results and reports: realised price across my closed catalogues | Seller | `/seller/reports` |
| `Settlement.tsx` | Accept or reject cleared prices per auction, then settle FerroBid's commission | Seller | `/seller/settlement` |
| `SettlementPayment.tsx` | Two dialogs used by `Settlement.tsx`: pay commission by bank transfer, or net it from the EMD | Seller (dialogs) | — |

#### prototype_v2/ferrobid/src/pages/rfq/

Requirements board ("RFQ"). One file holds three screens, one per audience.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Rfq.tsx` | Exports `BuyerRfq` (post a need, compare quotes, accept or close), `SellerRfq` (browse needs, quote, revise, withdraw) and `StaffRfq` (see all, cancel with a reason) | Buyer, Seller, staff | `/buyer/rfq`, `/seller/rfq`, `/exec/rfqs`, `/sub/rfqs` |

#### prototype_v2/ferrobid/src/pages/field/

The Field Executive's mobile-first screens for visiting yards and inspecting lots. Gate also admits exec, Sub Admin and Super Admin.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Queue.tsx` | Inspection queue and this role's dashboard: catalogues assigned to me, plus history | Field Executive | `/field` |
| `CatalogueDetail.tsx` | One assigned catalogue: context and its lot list | Field Executive | `/field/catalogue/:catalogueId` |
| `LotDetail.tsx` | Full lot facts: specs, photos, logistics, checklist preview, seller trust | Field Executive | `/field/lot/:lotId` |
| `InspectLot.tsx` | Per-lot inspection form with checklist | Field Executive | `/field/inspect/:lotId` |

#### prototype_v2/ferrobid/src/pages/exec/

The Operation Manager's pre-auction and post-auction desk. Gate also admits Sub Admin and Super Admin.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Pipeline.tsx` | Kanban board of lots from pending inspection to resolved | Operation Manager | `/exec` |
| `LotApproval.tsx` | Approve, bypass inspection, send back or reject a lot | Operation Manager | `/exec/approvals` |
| `CatalogueBuilder.tsx` | Four-step wizard that builds a private draft catalogue from lots and routes it for inspection | Operation Manager | `/exec/catalogue-builder` |
| `Settlement.tsx` | After-auction desk: subject-to-approval decisions and delivery-order status | Operation Manager | `/exec/settlement` |
| `Logistics.tsx` | Lifting and logistics board, and where the gross weighment is recorded | Operation Manager | `/exec/logistics` |
| `Handover.tsx` | Final handover and closure of a sale once material is weighed and lifted | Operation Manager | `/exec/handover` |

#### prototype_v2/ferrobid/src/pages/auction/

The Auction Manager's desk: schedule and publish, run the live floor, confirm results. Gate also admits exec, Sub Admin and Super Admin. Voiding a bid is not done here.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Dashboard.tsx` | Is anything wrong, what needs me today; sale-day strip | Auction Manager | `/auction` |
| `Schedule.tsx` | Schedule and publish catalogues (the line between private and public) | Auction Manager | `/auction/schedule` |
| `EmdEligibility.tsx` | Decide late-EMD requests from buyers who want in anyway | Auction Manager | `/auction/emd-eligibility` |
| `LiveAuctions.tsx` | Intervention desk: pause, resume, extend, or ask Super Admin to cancel | Auction Manager | `/auction/live` |
| `BiddingRooms.tsx` | List of running rooms, the way into one | Auction Manager | `/auction/rooms` |
| `BiddingRoomOperator.tsx` | One room from the operator side: every lot, ladder and participant | Auction Manager | `/auction/rooms/:catalogueId` |
| `BidMonitor.tsx` | Flagged bids and the live bid stream; dismiss or send a void request to Super Admin | Auction Manager | `/auction/bid-monitor` |
| `Announcements.tsx` | Send and keep a record of notices to bidders | Auction Manager | `/auction/announcements` |
| `Results.tsx` | Confirm outcomes of closed sales; opens the seller's accept-or-reject step | Auction Manager | `/auction/results` |
| `History.tsx` | Finished sales and every intervention made during them | Auction Manager | `/auction/history` |
| `Reports.tsx` | How the sales performed (clearance, extensions, interventions); no money figures | Auction Manager | `/auction/reports` |
| `shared.tsx` | Helpers for this desk: `useAuctionRows()` (one row per auction), status flags, `SectionTitle`, `ScopeNote`, `ReasonModal` | Helper | — |

#### prototype_v2/ferrobid/src/pages/finance/

The Finance Administrator's twelve screens: money in, money out, records and reports. Gate also admits CEO, Sub Admin and Super Admin. Buyers pay sellers directly; the platform books only deposits, EMD and commission.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Dashboard.tsx` | Is anything wrong, what needs me today; follows the money | Finance Admin | `/finance` |
| `ProfitLoss.tsx` | Profit and loss with every figure open to its source; income counted only when money arrives | Finance Admin | `/finance/pnl` |
| `Deposits.tsx` | Approve buyer deposits against an actual bank credit | Finance Admin | `/finance/deposits` |
| `Payments.tsx` | Buyer payments and delivery orders; confirming a receipt releases lifting | Finance Admin | `/finance/payments` |
| `Commission.tsx` | Confirm commission received from sellers; chase unpaid | Finance Admin | `/finance/commission` |
| `EmdLedger.tsx` | All EMD held, and forfeiture decisions | Finance Admin | `/finance/emd` |
| `BankAccounts.tsx` | Verify payout bank accounts (needed before a withdrawal) | Finance Admin | `/finance/bank-accounts` |
| `Withdrawals.tsx` | Withdrawals in two lists: awaiting review, awaiting processing (maker-checker) | Finance Admin | `/finance/withdrawals` |
| `shared.tsx` | Helpers for money screens: `useBooks()` (the one source of profit figures), finance queues, money display parts, `ReadOnlyBanner`, `MoneyReasonModal` | Helper, Finance and CEO | — |
| `Refunds.tsx` | Raise, decide and process refunds; large ones go to the CEO | Finance Admin | `/finance/refunds` |
| `Invoices.tsx` | Register of invoices and receipts; corrections replace, never overwrite | Finance Admin | `/finance/invoices` |
| `Reconciliation.tsx` | Match bank statement lines to platform records | Finance Admin | `/finance/reconciliation` |
| `Reports.tsx` | Exportable statements: cash flow, EMD, commission, tax, outstanding, audit pack | Finance Admin | `/finance/reports` |

#### prototype_v2/ferrobid/src/pages/ceo/

The CEO / MD workspace, built around four questions: are we making money, is the business growing, is anything at risk, what needs my signature. Only the approvals screen has action buttons. Gate also admits Super Admin.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Dashboard.tsx` | Landing page that summarises all four questions | CEO | `/ceo` |
| `ProfitLoss.tsx` | Plain-words profit and loss (same numbers as Finance) | CEO | `/ceo/pnl` |
| `Growth.tsx` | Is the platform growing: sales, material moved, buyers, repeat buyers | CEO | `/ceo/growth` |
| `AuctionPerformance.tsx` | How well the sales worked: sell-through, price above floor, turnout | CEO | `/ceo/auctions` |
| `Risk.tsx` | Money held, owed and in transit, with ageing | CEO | `/ceo/risk` |
| `Issues.tsx` | Things that already went wrong (forfeits, complaints, etc.) | CEO | `/ceo/issues` |
| `Approvals.tsx` | Signature queue: refunds, forfeits, large catalogues, rate changes | CEO | `/ceo/approvals` |
| `Delegate.tsx` | Hand the signature queue to one named person until a date | CEO | `/ceo/delegate` |
| `Reports.tsx` | CSV report packs of the same figures the screens show | CEO | `/ceo/reports` |
| `shared.tsx` | Helpers: hooks `useGrowth`, `useAuctionPerformance`, `useRisk`, `useIncidents`, `useSignatureQueue`; small display parts; CSV download; re-exports `useBooks` | Helper | — |

#### prototype_v2/ferrobid/src/pages/sub/

The Sub Admin's workspace (head of operations). Gate is Sub Admin and Super Admin. The pipeline and auction screens are not repeated here; this role uses the Operation Manager's and Auction Manager's own routes.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `OpsConsole.tsx` | Ops console: is anything wrong, what needs me today, ranked by SLA | Sub Admin | `/sub` |
| `WorkQueue.tsx` | Work board where an item can be claimed so two people do not answer the same customer | Sub Admin | `/sub/queue` |
| `Approvals.tsx` | After-the-fact review of approvals made by all roles | Sub Admin | `/sub/approvals` |
| `BidMonitor.tsx` | Flag a bid, then request a void with evidence (only Super Admin voids) | Sub Admin | `/sub/bid-monitor` |
| `PaymentActivity.tsx` | Read-only view of EMD and payment activity; Finance owns the money | Sub Admin | `/sub/payments` |
| `Content.tsx` | Write copy as drafts; Super Admin publishes; no numbers allowed in copy | Sub Admin | `/sub/content` |
| `Reports.tsx` | Operational reports (counts and liabilities, not profit) | Sub Admin | `/sub/reports` |
| `MyActivity.tsx` | This account's own action trail | Sub Admin | `/sub/activity` |
| `SellerVerification.tsx` | Seller KYC decisions with a typed reason on rejection | Sub Admin | `/sub/seller-verification` |
| `Inbox.tsx` | Enquiries, membership requests and grievances from the public forms | Sub Admin, Super Admin | `/sub/inbox` |
| `FieldExecutives.tsx` | Field team board: assign catalogues and see each person's load | Sub Admin | `/sub/field-executives` |
| `Disputes.tsx` | Staff side of `/disputes`: reply, resolve, raise a refund for Finance | Sub Admin | `/sub/disputes` |
| `shared.tsx` | Helpers: the work board (`useWorkBoard`), review feed, SLA chip, claim control, work list | Helper | — |

#### prototype_v2/ferrobid/src/pages/cms/

The company's content editor for portal text. Three components serve all thirteen CMS menu entries. Routed in the Sub Admin block (Super Admin sees the same screens).

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Overview.tsx` | CMS home: unpublished items, waiting for CEO, switched off, recent change log | Sub Admin, Super Admin | `/cms` |
| `Sections.tsx` | Switch portal sections on or off; locked ones explain why | Sub Admin, Super Admin | `/cms/sections` |
| `Blocks.tsx` | Block editor for any page; the page key comes from the URL | Sub Admin, Super Admin | `/cms/page/:pageKey` |

#### prototype_v2/ferrobid/src/pages/admin/

Platform administration. The folder mixes two groups by route block: screens only Super Admin can open, and screens shared with Sub Admin that happen to live here. Each row says which.

| File | Screen / purpose | Role | Route |
|---|---|---|---|
| `Dashboard.tsx` | Super Admin dashboard: platform state, escalations, structural changes with undo | Super Admin | `/admin` |
| `Roles.tsx` | Define roles; removing a role suspends holders, never deletes | Super Admin | `/admin/roles`, `/admin/team` (old link) |
| `SubAdmins.tsx` | Create and manage Sub Admin accounts | Super Admin | `/admin/sub-admins` |
| `Content.tsx` | Publish content written by Sub Admin; pricing and legal copy need CEO | Super Admin | `/admin/content` |
| `ControlTower.tsx` | Emergency override: void bids, approve cancellations, bypass exceptions, live floor controls | Super Admin | `/admin/control-tower` |
| `Audit.tsx` | Read-only audit trail with filters and CSV export | Super Admin | `/admin/audit` |
| `Users.tsx` | All user accounts: verify, suspend, reset password | Sub Admin, Super Admin | `/admin/users` |
| `MasterData.tsx` | Categories, units, yards and terms lists used to build catalogues | Sub Admin, Super Admin | `/admin/master-data` |
| `PageManager.tsx` | Rename, move or lend pages between roles without a release | Sub Admin, Super Admin | `/admin/pages` |
| `Blacklist.tsx` | Defaulter standing and permanent-ban process | Sub Admin, Super Admin | `/admin/blacklist` |
| `ChangeHistory.tsx` | Undo structural changes or restore to a point in time (never business data) | Sub Admin, Super Admin | `/admin/change-history` |
| `Compliance.tsx` | Public contact and grievance officer, data-retention policy, data requests | Sub Admin, Super Admin | `/admin/compliance` |
| `TaxRules.tsx` | GST and TCS rules by date; add a new rule rather than edit one | Sub Admin, Super Admin | `/admin/tax-rules` |
| `Finance.tsx` | Financial configuration: commission, thresholds, rates the whole app reads | Finance Admin, CEO, Sub Admin, Super Admin (gate) | `/admin/finance` |

### C4. Web app: public website (`src/guest1/`) and static images (`public/`)

#### `prototype_v2/ferrobid/src/guest1/` (top level)

The public marketing website, mostly plain `.jsx`. `Guest1Gate.tsx` decides whether the URL hash starts with `#/home`; if so it shows this site, otherwise the main manager app. `App.jsx` holds the route table, the navbar, the footer, the homepage (`Home`) and the 404 page. All routes below are relative to `#/home`.

| File | Purpose | Used by |
|---|---|---|
| `Guest1Gate.tsx` | Switch at the top of the app. Shows the public site for `#/home/*`, the manager app otherwise. Also rewrites a bare URL to `#/home`. | `src/main.tsx` |
| `Guest1App.tsx` | Root of the public site. Loads fonts and global CSS and gives it its own router with base `/home`. | `Guest1Gate.tsx` (lazy import) |
| `App.jsx` | Route table, `Navbar`, `Footer`, 404 page and the homepage `Home` (route `#/home`). Routes: `/marketplace`, `/catalogue/:id`, `/how-it-works`, `/about-us`, `/privacy`, `/terms`, `/roles`, `/pricing`, `/request-access`, `/calendar`, `/auth`, `/contact`, `/faqs`, `/help-center`, `/grievance`, `/blog`, `/blog/:slug`, `/knowledge-center`, `/market-reports`. `/subscribe` and `/onboarding` redirect. | `Guest1App.tsx`; `Navbar` and `Footer` are exported |
| `shims.d.ts` | Type stub so the typed code can import `.jsx` files without `allowJs`. | TypeScript build |

#### `prototype_v2/ferrobid/src/guest1/pages/`

One file per page of the public site. Each page owns its content and uses the shared styles in `styles/`.

| File | Purpose | Used by |
|---|---|---|
| `AboutUs.jsx` | Company story page with scroll animations. Route `#/home/about-us`. | `App.jsx` |
| `AuctionCalendar.jsx` | Calendar of upcoming auctions. Route `#/home/calendar`. | `App.jsx` |
| `Auth.jsx` | Sign-in, register, OTP and forgot-password page, plus demo-account quick sign-in. Route `#/home/auth` (the only sign-in page). | `App.jsx` |
| `Blog.jsx` | Blog list with search and category filters. Route `#/home/blog`. | `App.jsx` |
| `BlogPost.jsx` | One article, picked by slug. Route `#/home/blog/:slug`. | `App.jsx` |
| `CatalogueDetail.jsx` | Read-only catalogue and lot detail for visitors; bidding is replaced by a sign-in prompt. Route `#/home/catalogue/:id`. | `App.jsx` |
| `ContactUs.jsx` | Enquiry form and published contact details. Route `#/home/contact`. | `App.jsx` |
| `FAQs.jsx` | Searchable FAQ list with category counts. Route `#/home/faqs`. | `App.jsx` |
| `Grievance.jsx` | Grievance process, escalation steps and complaint form. Route `#/home/grievance`. | `App.jsx` |
| `HelpCenter.jsx` | Help page that routes people by what they want to do. Route `#/home/help-center`. | `App.jsx` |
| `HowItWorks.jsx` | Step-by-step guide with a buyer/seller switch. Route `#/home/how-it-works`. | `App.jsx` |
| `KnowledgeCenter.jsx` | Reference material: scrap grade table, checklists, glossary. Route `#/home/knowledge-center`. | `App.jsx` |
| `MarketReports.jsx` | Scrap price tables with basis, spreads and method. Route `#/home/market-reports`. | `App.jsx` |
| `Marketplace.jsx` | Public marketplace preview with filters, search and paging. Route `#/home/marketplace`. | `App.jsx` |
| `Pricing.jsx` | "Fees and access" page; says no price is published. Route `#/home/pricing`. | `App.jsx` |
| `PrivacyPolicy.jsx` | Privacy policy content. Route `#/home/privacy`. | `App.jsx` |
| `RequestAccess.jsx` | Membership enquiry form that is stored on the server. Route `#/home/request-access`. | `App.jsx` |
| `Roles.jsx` | Static list of platform roles (CEO and others). Route `#/home/roles`. No link to it was found anywhere in `src`, so it is reachable only by typing the URL. | `App.jsx` |
| `TermsAndConditions.jsx` | Terms and conditions content. Route `#/home/terms`. | `App.jsx` |

#### `prototype_v2/ferrobid/src/guest1/components/`

Shared building blocks for the homepage and pages: homepage sections, modals and page wrappers.

| File | Purpose | Used by |
|---|---|---|
| `AnnouncementsSection.jsx` | Announcements carousel on the homepage, read from the store. | `App.jsx` |
| `AppComingSoonModal.jsx` | "App launching soon" dialog opened from the footer store badges. | `App.jsx` |
| `AuctionCard.jsx` | One auction card (image, location, status). | `App.jsx`, `pages/Marketplace.jsx` |
| `HowItWorksAnimationController.jsx` | Runs the one-time five-step animation timing for the How It Works row. | `HowItWorksSection.jsx` |
| `HowItWorksSection.jsx` | Homepage "How it works" row of five animated step cards. | `App.jsx` |
| `IndustryInsightsSection.jsx` | Homepage news section: one featured story plus headline list (hard-coded). | `App.jsx` |
| `LegalDoc.jsx` | Shared layout for legal pages: contents rail, progress bar, clause summaries. | `pages/PrivacyPolicy.jsx`, `pages/TermsAndConditions.jsx` |
| `PageShell.jsx` | Shared page pieces: breadcrumb, section header, accordion, reveal animations. | `pages/BlogPost.jsx`, `pages/Grievance.jsx` |
| `Sparkline.jsx` | Tiny SVG trend line. | `pages/MarketReports.jsx` |
| `TestimonialsSection.jsx` | Homepage testimonial deck; shows only approved testimonials from the store. | `App.jsx` |
| `WhatsAppCommunityModal.jsx` | WhatsApp community invite popup styled like a chat. | `App.jsx` |

#### `prototype_v2/ferrobid/src/guest1/components/hero/`

The animated hero picture on the homepage: one background image with floating info cards on top.

| File | Purpose | Used by |
|---|---|---|
| `HeroIllustration.tsx` | Puts the hero image and four cards together and runs the highlight timing. | `App.jsx` |
| `HeroImage.tsx` | Draws `hero.jpg` and covers the old baked-in cards. | `HeroIllustration.tsx` |
| `FloatingCard.tsx` | Frame for one floating card (position, entrance, glow). | `HeroIllustration.tsx` |
| `AssuranceCard.tsx` | Card listing platform assurances (KYC, EMD ledger, direct payment). | `HeroIllustration.tsx` |
| `HowItWorksCard.tsx` | Card that steps through the trade journey. | `HeroIllustration.tsx` |
| `MarketplaceCard.tsx` | Card that steps through the four metal categories. | `HeroIllustration.tsx` |

#### `prototype_v2/ferrobid/src/guest1/components/icons/`

Animated SVG icons for the five "How it works" steps.

| File | Purpose | Used by |
|---|---|---|
| `AnimatedDiscoverIcon.jsx` | Animated "discover" step icon. | `HowItWorksSection.jsx` |
| `AnimatedRegisterIcon.jsx` | Animated "register and KYC" step icon. | `HowItWorksSection.jsx` |
| `AnimatedBidIcon.jsx` | Animated "bid" step icon. | `HowItWorksSection.jsx` |
| `AnimatedPayIcon.jsx` | Animated "pay" step icon. | `HowItWorksSection.jsx` |
| `AnimatedDeliveryIcon.jsx` | Animated "delivery" step icon. | `HowItWorksSection.jsx` |
| `palette.js` | Shared colours and tint helper for the five icons. | The five icon files above |

#### `prototype_v2/ferrobid/src/guest1/checkout/`

Form helpers for the enquiry page. The folder name is a leftover from a retired paid-subscription flow; it now serves only `/request-access`.

| File | Purpose | Used by |
|---|---|---|
| `ui.jsx` | Shared form field, error line and choice controls. | `pages/RequestAccess.jsx` |
| `validators.js` | Simple email, phone and required-field checks (server re-checks). | `pages/RequestAccess.jsx` |

#### `prototype_v2/ferrobid/src/guest1/data/`

Static content for the public site.

| File | Purpose | Used by |
|---|---|---|
| `blogPosts.js` | All blog articles, authors and categories as plain data. | `pages/Blog.jsx`, `pages/BlogPost.jsx` |

#### `prototype_v2/ferrobid/src/guest1/hooks/`

Small React hooks. The `.d.ts` files only add types for the matching `.js` hooks.

| File | Purpose | Used by |
|---|---|---|
| `useGuest1Theme.ts` | Light/dark theme for the public site, stored under its own key. | `App.jsx` |
| `useHoverCapable.js` | True on devices with a real hover pointer. | `components/HowItWorksSection.jsx` |
| `useHoverCapable.d.ts` | Type declaration for `useHoverCapable.js`. | TypeScript build |
| `usePageActive.ts` | True while the browser tab is visible. | `components/hero/HeroIllustration.tsx` |
| `usePrefersReducedMotion.js` | True if the visitor asked for reduced motion. | `AppComingSoonModal.jsx`, `WhatsAppCommunityModal.jsx`, `HowItWorksAnimationController.jsx`, `IndustryInsightsSection.jsx`, `hero/HeroIllustration.tsx` (all in `components/`) |
| `usePrefersReducedMotion.d.ts` | Type declaration for `usePrefersReducedMotion.js`. | TypeScript build |
| `usePublicContact.js` | Fetches the published contact details once. | `pages/ContactUs.jsx`, `pages/Grievance.jsx` |
| `useRotatingIndex.ts` | Cycles a highlight through a list on a timer. | `hero/HowItWorksCard.tsx`, `hero/MarketplaceCard.tsx` |

#### `prototype_v2/ferrobid/src/guest1/lib/` and `utils/`

Small helpers: one data adapter and two utilities.

| File | Purpose | Used by |
|---|---|---|
| `lib/marketplaceAdapter.js` | Turns real catalogue, lot and seller data from the store into the card shape the marketplace expects; picks the category image. | `App.jsx`, `pages/Marketplace.jsx` |
| `utils/asset.js` | `asset('/x.png')` adds the Vite base URL to a `public/` path. | Most guest1 files that show an image |
| `utils/random.ts` | Random number helpers for hero timing. | `components/hero/HeroIllustration.tsx` |

#### `prototype_v2/ferrobid/src/guest1/styles/`

Plain CSS for the public site. `index.css` holds the design tokens and Tailwind import; the rest are per-page or shared sets.

| File | Purpose | Used by |
|---|---|---|
| `index.css` | Design tokens ("Industrial Forge"), Tailwind import and homepage styles. | `Guest1App.tsx` |
| `pages.css` | Shared page hero and enterprise component styles. | `Guest1App.tsx` |
| `auth.css` | Sign-in page styles. | `App.jsx` |
| `enterprise.css` | Shared scaffolding for footer and secondary pages. | `PageShell.jsx`, `LegalDoc.jsx`, and several pages |
| `support.css` | Styles for FAQs, Terms, Privacy, Grievance. | `LegalDoc.jsx`, `FAQs.jsx`, `Grievance.jsx`, `HelpCenter.jsx`, `Blog.jsx` |
| `resources.css` | Styles for Knowledge Center, Help Center, Market Reports, Contact, How it works. | Those pages, plus `Blog.jsx` and `Marketplace.jsx` |
| `about.css` | About Us page styles. | `pages/AboutUs.jsx` |
| `blog.css` | Blog list and article styles. | `pages/BlogPost.jsx` |
| `checkout.css` | Request-access page and form styles; its own header says some rules are leftovers from the retired subscription flow. | `pages/RequestAccess.jsx` |
| `Pricing.css` | Fees and access page styles. | `pages/Pricing.jsx` |

#### `prototype_v2/ferrobid/public/` (root)

Static files served as-is by Vite at the site root. The public site reaches them through `asset()`. Many are not referenced in code; they may still be used by CMS content stored in the database.

| File | Purpose | Used by |
|---|---|---|
| `ai.jfif` | Image about AI. | Not referenced in code (may be referenced by CMS content in the database) |
| `aluminium_scrap.png` | Aluminium scrap photo (older copy; the live one is in `images/auctions/`). | Not referenced in code (may be referenced by CMS content in the database) |
| `favicon.jpg` | A favicon-style image. The page icon actually used is `image.png`. | Not referenced in code (may be referenced by CMS content in the database) |
| `ferrobid-icon.png` | FerroBid icon / logo mark. | `components/WhatsAppCommunityModal.jsx`, `src/pages/seller/MyLots.tsx` |
| `footericon.png` | Logo shown in the footer and on the sign-in page. | `App.jsx`, `pages/Auth.jsx`, `src/layout/Chrome.tsx` |
| `global.jfif` | Image about global reach. | Not referenced in code (may be referenced by CMS content in the database) |
| `headericon.png` | Logo shown in the navbar and on the sign-in page. | `App.jsx`, `pages/Auth.jsx`, `src/layout/Chrome.tsx` |
| `hero.jpg` | Homepage hero picture; also the fallback image on auction cards. | `components/hero/HeroImage.tsx`, `components/AuctionCard.jsx` |
| `hero.png` | Large hero picture (6.3 MB), older version. | Not referenced in code (may be referenced by CMS content in the database) |
| `hiw_bid.png` | "How it works: bid" picture. | Not referenced in code (may be referenced by CMS content in the database) |
| `hiw_discover.png` | "How it works: discover" picture. | Not referenced in code (may be referenced by CMS content in the database) |
| `hiw_lift.png` | "How it works: lift (collect)" picture. | Not referenced in code (may be referenced by CMS content in the database) |
| `hiw_pay.png` | "How it works: pay" picture. | Not referenced in code (may be referenced by CMS content in the database) |
| `hiw_register.png` | "How it works: register" picture. | Not referenced in code (may be referenced by CMS content in the database) |
| `image.png` | Browser tab icon (favicon). Name does not say so. | `index.html` |
| `logo.png` | FerroBid logo (410 KB). Only mentioned in a comment in `asset.js`. | Not referenced in code (may be referenced by CMS content in the database) |
| `rubber_scrap.png` | Rubber scrap photo. | Not referenced in code (may be referenced by CMS content in the database) |
| `transparent.jfif` | Image about transparency. | Not referenced in code (may be referenced by CMS content in the database) |
| `zaid.jpg` | Photo of a person (named Zaid). | Not referenced in code (may be referenced by CMS content in the database) |
| `zaid.png` | Same kind of photo as `zaid.jpg`, 7.4 MB. | Not referenced in code (may be referenced by CMS content in the database) |

#### `prototype_v2/ferrobid/public/badges/`

App-store badges for the "app coming soon" buttons.

| File | Purpose | Used by |
|---|---|---|
| `app-store.svg` | Apple App Store badge. | `App.jsx`, `AppComingSoonModal.jsx`, `src/layout/Chrome.tsx`, `src/components/ui.tsx` |
| `google-play.svg` | Google Play badge. | `App.jsx`, `AppComingSoonModal.jsx`, `src/layout/Chrome.tsx`, `src/components/ui.tsx` |

#### `prototype_v2/ferrobid/public/images/`

General marketing and story pictures. Only about a third are used by code.

| File | Purpose | Used by |
|---|---|---|
| `auction_cat_excavator.png` | News picture: excavator. | `components/IndustryInsightsSection.jsx` |
| `auction_copper_cathodes.png` | News picture: copper cathodes. | `components/IndustryInsightsSection.jsx` |
| `auction_steel_coils.png` | News picture: steel coils. | `components/IndustryInsightsSection.jsx` |
| `buyer_hero.jpg` | Buyer page banner. | Not referenced in code (may be referenced by CMS content in the database) |
| `buyer_tools.jpg` | Buyer tools picture. | Not referenced in code (may be referenced by CMS content in the database) |
| `exec_arjun.jpg` | Executive portrait. | Not referenced in code (may be referenced by CMS content in the database) |
| `exec_david.jpg` | Executive portrait. | Not referenced in code (may be referenced by CMS content in the database) |
| `exec_kenji.jpg` | Executive portrait. | Not referenced in code (may be referenced by CMS content in the database) |
| `exec_lars.jpg` | Executive portrait. | Not referenced in code (may be referenced by CMS content in the database) |
| `exec_omar.jpg` | Executive portrait. | Not referenced in code (may be referenced by CMS content in the database) |
| `exec_rafael.jpg` | Executive portrait. | Not referenced in code (may be referenced by CMS content in the database) |
| `executive_michael.png` | Executive portrait. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_3d.png` | Hero option: 3D render. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_assets.jpg` | Hero option: assets. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_bidding_facility.jpg` | Hero option: bidding facility. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_bidding_premium.jpg` | Hero option: premium bidding. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_coils.png` | Hero option: coils. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_copper.png` | Hero option: copper. Byte-identical to `hero_dark_industrial.png`. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_dark_industrial.png` | Hero option: dark industrial. Byte-identical to `hero_copper.png`. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_factory.png` | Hero option: factory. Byte-identical to `hero_steel_mill.png`. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_metal_tech.png` | Hero option: metal tech. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_real.jpg` | Hero option: real photo. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_render3d.png` | Hero option: 3D render. | Not referenced in code (may be referenced by CMS content in the database) |
| `hero_steel_mill.png` | News picture: steel mill. | `components/IndustryInsightsSection.jsx` |
| `hero_titanium.png` | Hero option: titanium. | Not referenced in code (may be referenced by CMS content in the database) |
| `howitworks_hero.jpg` | How-it-works banner. | Not referenced in code (may be referenced by CMS content in the database) |
| `inspection.jpg` | Lot inspection photo. | Not referenced in code (may be referenced by CMS content in the database) |
| `seller_hero.jpg` | Seller page banner. | Not referenced in code (may be referenced by CMS content in the database) |
| `seller_inspect.jpg` | Seller inspection photo. | Not referenced in code (may be referenced by CMS content in the database) |
| `seller_monitor.jpg` | Seller monitoring photo. | Not referenced in code (may be referenced by CMS content in the database) |
| `success_story_yard.png` | Success story yard photo. | Not referenced in code (may be referenced by CMS content in the database) |
| `tile_aluminium.jpg` | Aluminium tile picture. | `pages/AboutUs.jsx` |
| `tile_copper.jpg` | Copper tile picture. | `pages/AboutUs.jsx` |
| `tile_pipes.jpg` | Pipes tile picture. | `pages/AboutUs.jsx` |
| `tile_steel.jpg` | Steel tile picture. | `pages/AboutUs.jsx`, `components/IndustryInsightsSection.jsx` |
| `why_ai_fraud.png` | "Why us" picture: AI fraud checks. | Not referenced in code (may be referenced by CMS content in the database) |
| `why_ai_real.jpg` | "Why us" picture: AI, photo version. | Not referenced in code (may be referenced by CMS content in the database) |
| `why_global.png` | "Why us" picture: global reach. | Not referenced in code (may be referenced by CMS content in the database) |
| `why_global_real.jpg` | "Why us" picture: global, photo version. | Not referenced in code (may be referenced by CMS content in the database) |
| `why_transparent.png` | "Why us" picture: transparency. | Not referenced in code (may be referenced by CMS content in the database) |
| `why_transparent_real.jpg` | "Why us" picture: transparency, photo version. | Not referenced in code (may be referenced by CMS content in the database) |

#### `prototype_v2/ferrobid/public/images/auctions/`

Photos of scrap types used on marketplace cards and blog posts.

| File | Purpose | Used by |
|---|---|---|
| `aluminium_scrap.png` | Aluminium scrap photo. | `lib/marketplaceAdapter.js`, `data/blogPosts.js` |
| `brass_borings.png` | Brass borings photo. | `lib/marketplaceAdapter.js` |
| `copper_wire.png` | Copper wire photo. | `lib/marketplaceAdapter.js`, `data/blogPosts.js` |
| `cr_coil.png` | Cold-rolled coil photo; used for stainless steel. | `lib/marketplaceAdapter.js`, `data/blogPosts.js` |
| `hms_scrap.png` | Heavy melting scrap photo; the default image. | `lib/marketplaceAdapter.js`, `data/blogPosts.js` |
| `zinc_dross.png` | Zinc dross photo. | `lib/marketplaceAdapter.js` |

### C5. API, database migrations, scripts and tests (`server/`)

Node 22, Express 5, mysql2 (no ORM), ES modules (`.mjs`), tests with `node:test` against a real MySQL database. `src/server.mjs` starts `src/app.mjs`. Only three runtime dependencies: `express`, `cors`, `mysql2`. Password hashing, tokens, rate limiting and security headers are hand-written on `node:crypto`.

#### server/

The package root: dependency list, npm scripts, environment template and the backend's own readme.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `package.json` | Declares the ES-module package, npm scripts (dev, start, db:migrate, db:seed, test:integration) and 3 dependencies. | Project setup | express, cors, mysql2 |
| `package-lock.json` | Locks exact versions of every installed npm package. | Project setup | npm |
| `.env.example` | Template listing every setting: database, AUTH_SECRET, token lifetimes, scheduler, uploads, proxy count. Real `.env` is gitignored. | Configuration | `src/config/env.mjs` |
| `README.md` | How to run the API and frontend, list of npm scripts, and notes on the server. | Documentation | Docs/architecture |

#### server/migrations/

Numbered SQL files that build and evolve the MySQL schema. `scripts/migrate.mjs` applies them in order and records each one, so re-running does nothing. All times are `DATETIME(3)` in UTC.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `001_utf8mb4.sql` | Changes the database default character set to utf8mb4 so emoji and Indic text store correctly. | Database setup | none |
| `002_home_core.sql` | Creates `users`, `catalogues`, `lots`, `lot_photos` for the homepage. | Marketplace core | none |
| `003_lots_ends_at_nullable.sql` | Alters `lots` so `ends_at` can be empty until the lot is scheduled. | Lots / scheduling | `lots` |
| `004_buyer_core.sql` | Creates `wallets`, `wallet_ledger`, `bids`, `auto_bids`, `watchlist`, `selection_lots`, `terms_sets`, `delivery_orders`, `emd_exemption_requests`; alters `catalogues`, `lots`. | Buyer workspace, bidding, wallet | 002 |
| `005_buyer_complete.sql` | Creates `notifications`, `disputes`, `app_settings`, bank/deposit/withdrawal tables, `inspection_slots`, `catalogue_documents`; alters `catalogues`, `lots`. | Buyer money-in/out, support | 002, 004 |
| `006_seller_core.sql` | Creates `inspection_reports` and `commission_settlements`. | Seller workspace, field inspection | 002, 004 |
| `007_auction_finance.sql` | Creates `announcements`, `audit_events`, `invoices`, `refund_requests`, `emd_forfeitures`, `bank_statement_lines`, `ceo_approvals`, cancel/void/STA/result-confirmation tables. | Auction floor, finance desk | 002, 004 |
| `008_admin_ceo.sql` | Creates `role_registry`, `page_registry`, `master_*` tables, `password_resets`, `handover_notes`, `action_reviews`, `content_drafts`, `structural_changes`. | Admin, Super Admin, CEO queue | 002 |
| `009_auth_security.sql` | Creates `sessions`, `login_attempts`, `job_runs`; alters `users`, `catalogues`, `delivery_orders`; adds indexes. | Authentication, scheduler | 002 |
| `010_cms.sql` | Creates `cms_block`, `cms_block_versions`, `section_registry`, `content_change_log`, `uploads`; alters `lot_photos`. | CMS and file uploads | 002 |
| `011_testimonials.sql` | Creates `testimonials`, written by portal users and moderated by Sub Admin. | CMS / homepage | 010 |
| `012_impersonation.sql` | Alters `sessions` to record who started a staff "log in as" session. | Support impersonation | 009 |
| `013_hardening.sql` | Adds two indexes (`idx_bids_lot_bidder`, `idx_do_lot_buyer`) for the new policy queries. | Performance | `bids`, `delivery_orders` |
| `014_money.sql` | Creates `emd_holds` (source of truth for locked EMD), adds ledger idempotency key to `wallet_ledger`. | EMD and wallet | 004 |
| `015_identity.sql` | Creates `otp_challenges`, `terms_acceptances`; alters `users` for real registration; adds GSTIN/phone indexes. | Registration, recovery | 009 |
| `016_tax_invoices.sql` | Creates `invoice_sequences` and `tax_rules`; alters `invoices` for server-issued numbers and tax. | Tax and invoices | 007 |
| `017_bidding_policy.sql` | Alters `lots`, `catalogues`, `auto_bids` for bid-jump limits, confirm threshold, per-catalogue EMD. | Bidding policy | 004 |
| `018_inbox_compliance.sql` | Creates `enquiries`, `grievances`, `grievance_updates`, `retention_policies`, `data_requests`. | Enquiries, grievances, data privacy | none |
| `019_rfq.sql` | Creates `rfqs` and `rfq_quotes` for buyer requirements. | RFQ | `users` |
| `020_terms_per_catalogue.sql` | Alters `terms_acceptances` to add `catalogue_id` and an index. | Catalogue terms | 015 |

#### server/scripts/

Command-line tools run by hand, not part of the running API: migrate, seed data, set passwords, check the connection and smoke-test security. Every script that writes calls `src/db/guard.mjs` before its first query: a local database is allowed, a remote one needs `FERROBID_REMOTE_DB_CONFIRM=<DB_NAME>` in the shell, and scripts that wipe or load demo data are local-only and refuse `NODE_ENV=production`.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `migrate.mjs` | Applies `migrations/*.sql` in order and records each in `_migrations`; refuses empty migrations. Remote databases need the name confirmed. | Database setup | `db/pool`, `db/guard`, `lib/time` |
| `test-connection.mjs` | Opens a connection with `.env` and prints server version and table count. | Database diagnostics | mysql2, `.env` (own parser) |
| `pool-check.mjs` | Read-only burst of queries to show how many shared-server connections the pool uses. | Database diagnostics | `db/pool`, `lib/time` |
| `seed.mjs` | Loads the database from the frontend store dump (`seed-data/store-dump.json`); wipes tables. Local, non-production databases only. | Seeding | `lib/time`, `db/guard`, `db/pool` (dynamic import) |
| `make-clean-dump.mjs` | Builds `clean-dump.json`: eleven accounts and reference data only, no transactions. | Seeding / test data | `seed-data/store-dump.json` |
| `seed-demo.mjs` | Builds a believable demo marketplace through the app's own functions; local, non-production database only. | Demo data | `db/guard`, `auction/bidding`, `jobs/scheduler`, `finance/invoices`, `services/rfq` |
| `seed-cms.mjs` | Seeds `section_registry` and opening CMS blocks; idempotent, with `--check` and `--reset` (`--reset` is local-only). | CMS seeding | `db/guard`, `cms/inventory`, `auth/tokens` |
| `reseed-page-registry.mjs` | Refreshes only the `page_registry` table from the store dump; supports `--dry-run`. Remote databases need the name confirmed. | Navigation registry | `db/guard`, `seed-data/store-dump.json` |
| `set-password.mjs` | Lists accounts, sets or generates passwords (remote needs the name confirmed), seeds dev logins (local-only, refuses production). | Authentication admin | `auth/password`, `db/guard`, `config/env` |
| `smoke-auth.mjs` | Hand-run checklist against a live server proving the pre-009 security holes are closed. | Auth smoke test | running API, seeded accounts |

#### server/src/

The two files that start the server. `server.mjs` listens and starts the scheduler; `app.mjs` builds the Express app.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `server.mjs` | Process entry: creates the app, ensures the upload folder, starts the scheduler, shuts down cleanly on SIGINT/SIGTERM. | Startup | `app`, `jobs/scheduler`, `realtime/bus`, `db/pool` |
| `app.mjs` | Builds the Express app: CORS, security headers, auth, rate limits, body parsers, mounts all route modules, error handler. | App assembly | `routes/*`, `auth/middleware`, `security/*`, `http/errors` |

#### server/src/config/

Reads environment settings once at startup.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `env.mjs` | Minimal `.env` reader (file chosen by `ENV_FILE`) exporting `env` and `PRODUCTION`; does not touch `process.env`. | Configuration | node:fs |

#### server/src/db/

The single MySQL connection pool and transaction helper, and the guard that keeps scripts and tests away from remote, shared and production databases.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `guard.mjs` | Checks the configured database before a script or test writes: local is allowed; remote needs `FERROBID_REMOTE_DB_CONFIRM=<DB_NAME>` in the shell; wipe/demo scripts are local-only and refuse production. Not used by the running API. | Database safety | `config/env` |
| `pool.mjs` | Creates the small (8-connection) mysql2 pool; exports `pool`, `query`, `transaction`, `closePool`. | Database access | mysql2, `config/env` |

#### server/src/http/

Request-level helpers shared by every endpoint: input checks and error-to-response mapping.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `errors.mjs` | Turns any thrown error into a safe HTTP status and body; hides database error details. | Error handling | none |
| `validate.mjs` | Small hand-written input checkers (`str`, `id`, `money`, `int`, `email`, `oneOf`, ...) that throw 400 errors. | Input validation | none |

#### server/src/security/

Protection applied to every request: response headers, request ids and rate limiting.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `headers.mjs` | Security headers, request id, slow-request log and a JSON-body check. | Security headers, logging | none |
| `ratelimit.mjs` | In-process fixed-window rate limiter plus `clientIp` and `byUserOrIp` key helpers. | Rate limiting | none |

#### server/src/lib/

Small shared utilities with no web or route knowledge.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `time.mjs` | UTC storage and IST display helpers; converts to and from `DATETIME(3)`. | Time handling | Intl |
| `identifiers.mjs` | Checks the shape of GSTIN, PAN and IFSC numbers. | Identity validation | none |
| `records.mjs` | Writes notification and audit rows inside a caller's transaction; re-exports `newId`. | Notifications, audit | `lib/time`, `auth/tokens` |

#### server/src/notify/

The outbound-message seam for codes and recovery links.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `provider.mjs` | Sends messages through a driver: console (dev), memory (tests) or none (production default). | One-time codes | `config/env` |

#### server/src/realtime/

Live updates pushed to browsers.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `bus.mjs` | In-process Server-Sent Events hub: `publish`, `subscribe`, `closeAll` for bid and lot updates. | Live bidding room | none |

#### server/src/auth/

Identity: login, tokens, sessions, registration, passwords, one-time codes, roles and the request guards that decide who may call what.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `authService.mjs` | Login with lockout, refresh, logout, impersonation, password change and reset, login-attempt pruning. | Sign-in / sessions | `sessions`, `tokens`, `password`, `middleware` |
| `middleware.mjs` | `authenticate` plus guards `requireAuth`, `requireRole`, `requireSelfOrRole`, `requireGoodStanding`; caches account rows. | Request guards | `tokens`, `sessions`, `roles` |
| `otp.mjs` | Issues and checks one-time codes (HMAC-stored, expiring, limited attempts). | Verification codes | `db/pool`, `tokens` |
| `password.mjs` | scrypt password hashing, strength rules and temporary-password generator. | Passwords | node:crypto |
| `registration.mjs` | Sign-up, e-mail verification, resend code, forgot and recover password. | Registration / recovery | `otp`, `authService`, `notify/provider`, `lib/identifiers` |
| `roles.mjs` | The server's list of roles and role groups (staff, admin, CEO, auction control). | Role-based access | none |
| `sessions.mjs` | Refresh-token sessions: issue, rotate with reuse detection, revoke, list, prune. | Sessions | `tokens`, `db/pool` |
| `tokens.mjs` | Signs and verifies hand-made HS256 access tokens; refresh-token helpers, token lifetimes, `newId`. | Tokens | `config/env`, node:crypto |

#### server/src/auction/

Server-owned bidding rules: placing bids, funding EMD, wallet credit, auto-bids and catalogue terms.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `bidding.mjs` | `placeBid`, `fundEmd`, `creditWallet`, bidder eligibility and rate checks under row locks. | Bidding, EMD, wallet | `db/pool`, `autobid`, `services/settings`, `realtime/bus` |
| `autobid.mjs` | Settles proxy (auto) bids in one closed-form pass and announces the result. | Auto-bidding | `bidding` (circular), `readmodels/dto`, `realtime/bus` |
| `terms.mjs` | Records and reads a buyer's acceptance of a catalogue's terms. | Catalogue terms | `db/pool`, `lib/records` |

#### server/src/finance/

Money documents and tax: invoices, tax calculation and tax rules, and the demo top-up.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `invoices.mjs` | Issues, cancels and reissues invoices with gap-free numbers and server-computed amounts. | Invoicing | `tax`, `services/settings`, `lib/records` |
| `tax.mjs` | Whole-paise GST and TCS calculation, rule lookup, financial year. | Tax calculation | `db/pool` |
| `taxRules.mjs` | Lists and saves effective-dated tax rules (a new row supersedes an old one). | Tax rules admin | `lib/records`, `http/validate` |
| `demoMoney.mjs` | Simulated wallet top-up, only when `DEMO_MONEY=1` and not production. | Demo wallet | `auction/bidding` (`creditWallet`), `config/env` |

#### server/src/persistence/

The generic write path: the browser store sends changed rows, and these files decide which tables, columns and users are allowed.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `entities.mjs` | Whitelist of writable entities and columns, mapped to tables; the shape boundary. | Write registry | none |
| `policy.mjs` | Decides who may write what: roles, ownership, initial status, KYC and business checks per entity. | Write authorization | `entities`, `auth/roles`, `auction/bidding`, `services/settings` |
| `mutate.mjs` | Applies a batch of row changes in one transaction; also saves wallets, selections and settings. | `/api/mutate` | `entities`, `policy`, `auth/middleware`, `db/pool` |

#### server/src/readmodels/

Read-only queries that build each role's data payload for the frontend, with per-role rules on reserve price and bidder identity.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `dto.mjs` | Shared SQL column lists and row-to-JSON mappers; keeps reserve price out of public queries. | Shared mapping | node:crypto |
| `platform.mjs` | Shared loaders (users, lots, wallets, audit, approvals, settings, notifications) composed by whole-platform roles. | Shared read loaders | `dto`, `db/pool` |
| `home.mjs` | Public bootstrap payload: live and upcoming catalogues, lots, announcements, user directory. | Public marketplace | `dto` |
| `buyer.mjs` | One buyer's own data; hides reserve, pseudonymises rival bidders. | Buyer workspace | `dto`, `auction/terms` |
| `seller.mjs` | One seller's lots, bids, reports and settlements; shows reserve, hides bidder identity. | Seller workspace | `dto` |
| `field.mjs` | A field executive's assigned catalogues, lots and inspection reports. | Field workspace | `dto` |
| `exec.mjs` | Operation Manager's whole-pipeline read, including reserve price. | Exec workspace | `dto`, `platform` |
| `auction.mjs` | Auction Manager's floor data with real bidder identity and all buyers' EMD state. | Auction desk | `dto`, `platform` |
| `finance.mjs` | Finance admin's books: deposits, withdrawals, invoices, reserve only for closed lots. | Finance desk | `dto`, `platform` |
| `admin.mjs` | Sub Admin, Super Admin and CEO payloads composed from `platform.mjs`. | Admin and CEO | `platform`, `dto` |

#### server/src/services/

Business features that are not bidding or money: settings, uploads, RFQ, enquiries and grievances, data retention.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `settings.mjs` | Reads and validates platform settings (financeConfig, withdrawal window, CEO delegation) with audit. | Platform settings | `auth/roles`, `lib/records` |
| `uploads.mjs` | Stores files on disk with type checks and visibility rules; read, list and delete. | File uploads | `auth/tokens`, `auth/roles`, `config/env` |
| `rfq.mjs` | Buyer requirements: post, quote, accept, close, expire; confidential quotes. | RFQ | `lib/records`, `auth/roles` |
| `inbox.mjs` | Public enquiries and grievances, grievance tracking, staff inbox updates. | Inbox / grievances | `notify/provider`, `auth/registration` |
| `compliance.mjs` | Data-retention policies and report, and data export and deletion requests. | Data privacy (DPDP) | `auth/sessions`, `auth/middleware`, `settings` |

#### server/src/cms/

The content management system for public pages, split into handler (validate and authorize), service (rules) and repository (SQL).

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `handlers.mjs` | Validates CMS requests and checks the caller's role, then calls the service. | CMS (handler layer) | `service`, `http/validate`, `auth/roles` |
| `service.mjs` | Publishing rules: versioning, no figures in copy, CEO sign-off for pricing and legal pages. | CMS (rules layer) | `repository`, `auth/tokens` |
| `repository.mjs` | The only CMS file that runs SQL on blocks, sections and the change log. | CMS (data layer) | `db/pool` |
| `inventory.mjs` | Data list of every page section and opening content block, used to seed the CMS. | CMS content atlas | none (used by `seed-cms`) |

#### server/src/jobs/

Background work that runs on a timer.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `scheduler.mjs` | `tick`: opens due catalogues, closes lots (winner, delivery order, EMD release), closes catalogues, flags overdue payments, expires RFQs, prunes old rows. | Auction lifecycle | `finance/tax`, `services/rfq`, `auth/sessions`, `realtime/bus` |

#### server/src/routes/

Express route registrations. Each file exports one `register...Routes(app)` function that app.mjs calls; every route names its guard explicitly (`public_`, `requireAuth`, `requireRole`).

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `helpers.mjs` | `route()` async-error wrapper, `public_` explicit-open guard, `PRODUCTION` flag. | Route helpers | `config/env` |
| `auth.routes.mjs` | `/api/auth/*`: login, refresh, logout, me, register, verify/resend OTP, forgot, recover, password, reset, impersonate. | Authentication | `auth/authService`, `auth/registration` |
| `reads.routes.mjs` | `GET /api/home`, `/api/buyer/:id`, `/api/seller/:id`, `/api/field/:id`, `/api/exec`, `/api/auction`, `/api/finance`, `/api/sub`, `/api/admin`, `/api/ceo`. | Role data payloads | `readmodels/*` |
| `persistence.routes.mjs` | `POST /api/mutate`, `/api/selections`, `/api/settings/:key`. | Generic store writes | `persistence/*`, `services/settings` |
| `money.routes.mjs` | `/api/bids`, `/api/emd/fund`, `/api/wallet/*`, `/api/wallets`, `/api/invoices*`, `/api/tax-rules`. | Bids, wallet, invoices | `auction/bidding`, `finance/*` |
| `trading.routes.mjs` | `POST /api/terms/accept` and `/api/rfqs*` (post, quote, accept, close). | Terms and RFQ | `auction/terms`, `services/rfq` |
| `compliance.routes.mjs` | `/api/enquiries`, `/api/grievances*`, `/api/public/contact`, `/api/inbox*`, `/api/retention*`, `/api/data-requests*`. | Inbox and privacy | `services/inbox`, `services/compliance` |
| `cms.routes.mjs` | `/api/cms/page`, `/sections`, `/blocks*` (publish, rollback, sign), `/changes`. | CMS | `cms/handlers` |
| `uploads.routes.mjs` | `/api/uploads` (upload, list), `/api/uploads/:id` (download, delete). | File uploads | `services/uploads` |
| `system.routes.mjs` | `GET /api/health`, `GET /api/stream` (live events), `POST /api/jobs/tick`. | Operations | `realtime/bus`, `jobs/scheduler` |

#### server/tests/integration/

Integration tests that run real functions against a disposable local MySQL (`.env.test`); run with `npm run test:integration`. Test counts are approximate `test(` calls.

| File | Purpose | Feature / module | Important dependencies |
|---|---|---|---|
| `setup.env.mjs` | Preload: points the process at `.env.test` and uses the in-memory message outbox. | Test setup | `config/env` |
| `helpers/reset.mjs` | Wipes tables and reloads fixed-id fixture data before each test; refuses to load unless the test database is local and not production. | Test fixtures | `db/pool`, `db/guard` |
| `db.guard.test.mjs` | The database guard's rules, and the real migrate/seed scripts stopping before they connect to a (deliberately unresolvable) remote host (10 tests). | Database safety | `db/guard`, `scripts/*` |
| `bidding.characterization.test.mjs` | Records current `placeBid`, `fundEmd`, `creditWallet` behaviour (22 tests). | Bidding | `auction/bidding` |
| `bidding.eligibility.test.mjs` | Who may bid and what a valid rate is (17 tests). | Bidding eligibility | `auction/bidding` |
| `bidding.policy.test.mjs` | Bid jump limits, leader re-bid, server auto-bid, notice before bidding (28 tests). | Bidding policy | `auction/bidding`, `autobid` |
| `cms.characterization.test.mjs` | Records current CMS handler behaviour (34 tests). | CMS | `cms/handlers` |
| `emd.ledger.test.mjs` | Wallet balance and EMD hold invariants (21 tests). | EMD / ledger | `auction/bidding` |
| `errors.test.mjs` | Database errors map to safe 4xx/5xx responses (4 tests). | Error handling | `http/errors` |
| `hydration.test.mjs` | What each desk's read endpoint returns, including reserve rules (5 tests). | Read models | `readmodels/*` |
| `identity.test.mjs` | Registration, OTP, recovery, token expiry, impersonation, validators (47 tests). | Authentication | `auth/*` |
| `inbox.test.mjs` | Enquiries, grievances, retention, data requests (16 tests). | Inbox / compliance | `services/inbox`, `compliance` |
| `invoices.test.mjs` | Tax calculator and invoice issue, cancel, reissue (24 tests). | Tax / invoices | `finance/*` |
| `policy.matrix.test.mjs` | Write-policy rules for `/api/mutate` by role and entity (44 tests). | Write authorization | `persistence/*` |
| `rfq.test.mjs` | Who may post, quote, see, accept and cancel requirements (14 tests). | RFQ | `services/rfq`, `jobs/scheduler` |
| `security.hardening.test.mjs` | Pins fixed weaknesses: CEO reset, re-pointed approvals, impersonated bids (14 tests). | Security | `auth/*`, `persistence/*` |
| `uploads.policy.test.mjs` | What a file may attach to and what counts as a file (7 tests). | Uploads | `services/uploads` |

### C6. Documentation (`Docs/`)

Status words: current = describes the repo as it is now; approved reference = signed-off source of truth; historical = a record of past work, not kept up to date; tooling = scripts, config or raw data.

#### Docs/

The documentation entry point.

| File | Purpose | Status |
|---|---|---|
| `README.md` | One-page map of the Docs folders (architecture, audit, specs, history) with the status of each. | current |

#### Docs/architecture/

How the system works today, written from the code. The files are short and cross-linked; read `overview.md` first.

| File | Purpose | Status |
|---|---|---|
| `overview.md` | Big picture: browser app, Express API, MySQL, scheduler, folder layout, and known compromises. | current |
| `repository-guide.md` | This guide: every folder and file, the main flows with the files responsible, the cleanup record and a reading order. | current |
| `auction-and-money.md` | Auction lifecycle, bidding and auto-bid rules, EMD (deposit) holds, wallets, invoices, RFQs, the scheduler. | current |
| `database.md` | MySQL setup, the 20 forward-only migrations by range, and the seed commands. | current |
| `session-tokens.md` | How login tokens and support (impersonation) sessions work, the remaining risk, and a recommendation to move the refresh token into an HttpOnly cookie. | current |
| `foreign-key-proposal.md` | Proposal to add 24 foreign keys to six newer tables, with orphan-row checks and a rehearsal result. Not applied; no migration exists. | current (proposal) |

#### Docs/specs/

The approved screen and role specification for all nine roles. Read before building or changing any role.

| File | Purpose | Status |
|---|---|---|
| `README.md` | Says how to use the spec (which Part answers which question) and the two fixed rules: no left sidebar, nothing public until Publish. | approved reference |
| `ferrobid-screen-specification.md` | The working spec in Markdown: every page per role, actions, approvals, hand-offs. Re-audited against the code on 13 Aug 2026. | approved reference |
| `ferrobid-screen-specification.html` | The original styled version of the same spec, saved unchanged (about 200 KB), with colour-coded tags and the full Part 11 inventory. | approved reference |

#### Docs/audit/

The December 2026 audit of FerroBid (defects FB-001 onward), the client decisions that followed, progress logs, and two readiness reports. Numbered files are listed in reading order in its README.

| File | Purpose | Status |
|---|---|---|
| `README.md` | Recommended reading order and an index of every file in the folder. | current |
| `01 — Executive Summary.md` | Short overall verdict of the audit and the main weak points. | historical |
| `02 — Application Inventory.md` | Snapshot of the app as audited: layers, roles, routes, endpoints. Written when there were 12 migrations (there are now 20). | historical |
| `03 — Test Cases and Results.xlsx` | Spreadsheet of test cases with expected result, actual result, status and defect id. Built by `testing/mkxlsx.mjs`. | historical |
| `04 — Complete Defect Report.md` | Full defect list FB-001 to FB-019 with priority, evidence and fix advice. | historical |
| `05 — Missing Features and Business Requirements.md` | Missing features, split into needed, legal items to confirm, and optional. | historical |
| `06 — Cross-Role Workflow Audit.md` | Seven end-to-end workflows (registration to finance) run and graded pass or fail. | historical |
| `07 — Security and Production Readiness.md` | Security results by area and the open items before production. Partly superseded by doc 16. | historical |
| `08 — AI Implementation Master Plan.md` | Self-contained plan a coding AI could follow to fix the findings, including the owner's restrictions. | historical |
| `09 — Client Demonstration Plan.md` | What to fix before, and how to run, a client demo (as of the audit date). | historical |
| `10 — Audit Progress.md` | Work log of the audit itself: coverage counts and what was left. | historical |
| `11 — Client Decisions D1-D10.md` | Ten business, tax and legal decisions for the owner, with recommended options and example rupee figures. | approved reference |
| `12 — Implementation Progress.md` | Tracker written when the owner paused the fix work; says what was done and unverified. | historical |
| `13 — Decision Register and Production Activation.md` | Where each decision D1-D10 lives in the code, demo settings, and what must be switched on for production. | current |
| `14 — Stage 1 Plan and Stage 2 Tracker.md` | Splits remaining work into Stage 1 (client demo, built) and Stage 2 (deferred). | current |
| `15 — Demo Readiness Report.md` | How to start the demo locally, demo accounts, role-by-role sequence, verified results, known limits. | current |
| `16 — Code Review Readiness.md` | Structure and security clean-up done before technical review, with what was and was not changed. | current |
| `findings-raw.md` | Unedited first-pass notes (F-001 onward) that doc 04 was built from. | historical |

#### Docs/audit/appendices/

Detailed evidence behind the numbered audit reports.

| File | Purpose | Status |
|---|---|---|
| `A — Backend Source Audit and Fix Specs.md` | Read-only audit of the `server/` code with line references, corrections to doc 04 and fix specs. | historical |
| `B — Frontend Source Audit and Fix Specs.md` | Same for the web app, plus command results (type check, tests, `npm audit`). | historical |
| `C — India Karnataka Compliance Research.md` | Research checklist of tax and legal rules (TCS, GST and others) with sources. Not legal advice; needs CA review. | historical |
| `D — Second Pass Verification.md` | Independent re-test of eleven claims from the first pass, with verdicts. | historical |
| `E — Defects FB-020 to FB-067.md` | Defect register for FB-020 to FB-067 with priority, evidence and acceptance criteria. | historical |

#### Docs/audit/testing/

Node scripts (mostly Playwright browser drivers and HTTP probes) used to produce the audit evidence, plus the README that explains how to run them. Many are one-off probes. The intrusive ones (`l1`-`l6`, `t*`, `wf*`) must only run against a local throwaway stack.

| File | Purpose | Status |
|---|---|---|
| `README.md` | How to run the scripts, which env vars to set (`H`, `FB_DEMO_PW`), which are local-only. | tooling |
| `lib.mjs` | Shared helpers for API scripts: base URL, demo password, `req()` and `login()`. | tooling |
| `harness.mjs` | Shared browser helpers (`launch`, `newCtx`) for the UI scripts. Loads Playwright from a path on one developer's machine. | tooling |
| `wf.mjs` | Workflow driver: signs in as a role and calls real store actions from a browser page. | tooling |
| `sql.sh` | Runs a SQL query against the local audit database (reads the git-ignored `server/.env.audit`). | tooling |
| `mkxlsx.mjs` | Builds `03 — Test Cases and Results.xlsx` from a list of test rows. | tooling |
| `rbac.mjs` | Checks 19 endpoints against 8 roles on the demo host to confirm who may read what. | tooling |
| `chk.mjs` | Read-only check that each staff role can or cannot open the staff API endpoints. | tooling |
| `chkLive.mjs` | Prints the finance configuration returned by `/api/finance` on the demo host. | tooling |
| `chkLive2.mjs` | Reads the finance and CEO endpoints on the demo host to inspect lot data. | tooling |
| `crawl.mjs` | Opens every route in `App.tsx` as each persona and records what loads or fails. | tooling |
| `ui.mjs` | Clicks every button on every route for one role and records effects and errors. | tooling |
| `sumui.mjs` | Summarises the JSON output of `ui.mjs` into counts of no-effect, error and API-failure buttons. | tooling |
| `f1.mjs` | Buyer profile, watchlist and notifications check on the demo host. | tooling |
| `kpi.mjs` | Prints the dashboard text for CEO, Finance, Exec, Auction and Sub-Admin (used to find the NaN figures). | tooling |
| `nan.mjs` | Finds undefined or NaN values in the finance config (FB-052). | tooling |
| `nan2.mjs` | Finds which sold lots produce a NaN commission (root cause of FB-052). | tooling |
| `resp.mjs` | Loads 20 pages at three screen sizes and records overflow, unlabeled buttons and missing alt text. | tooling |
| `axe.mjs` | Runs the axe-core accessibility scanner on the same 60 page and size combinations (FB-067). | tooling |
| `perf.mjs` | Measures API latency and payload sizes under light load. | tooling |
| `pw.mjs` | Quick one-off Playwright check of the live sign-in page and console errors. | tooling |
| `l1.mjs` | Local-only attack probes: forged audit entries, role escalation, wallet overwrite via `/api/mutate`. | tooling |
| `l2.mjs` | Local-only probes: forged audit severity, script injection in notifications, wallet credit and idempotency. | tooling |
| `l3.mjs` | Local-only load test: opens 400 event-stream connections and checks `/api/health` still answers. | tooling |
| `l4.mjs` | Lists catalogues and live lots from `/api/home` to see the current auction state. | tooling |
| `l5.mjs` | Local-only probes: Sub-Admin promoting a user to Super Admin, and EMD flag minting via `/api/selections`. | tooling |
| `l6.mjs` | Local-only: login rate limiting (14 wrong logins) and an unauthenticated write. | tooling |
| `t1.mjs` | Seller creates a lot through `/api/mutate` (lot creation failure, FB-002 area). | tooling |
| `t2.mjs` | Seller creates a lot not linked to a catalogue. | tooling |
| `t3.mjs` | Auction manager creates a live test catalogue with lots on the local stack. | tooling |
| `t4.mjs` | Tries bids from many roles (seller, finance, CEO, field) on one lot (FB-001 eligibility). | tooling |
| `t5.mjs` | More bid tests from buyer, finance and CEO, including result messages. | tooling |
| `t6.mjs` | Tests which lot fields a seller or buyer can change on a live lot and the wallet. | tooling |
| `t7.mjs` | Tests deposit-claim writes by finance and by a buyer. | tooling |
| `t8.mjs` | Shows test lot status and rate after the scheduler closes them, and a bid after close. | tooling |
| `t8b.mjs` | Shorter version of `t8.mjs`: test lot status after close. | tooling |
| `t9.mjs` | Tests refresh-token rotation and reuse of an old refresh token. | tooling |
| `t10.mjs` | Tests file upload limits and types on `/api/uploads`. | tooling |
| `p1.mjs` | First look at the live site: home page links, sign-in page buttons, screenshots. | tooling |
| `p2.mjs` | Screenshot of the sign-in page. | tooling |
| `p3.mjs` | Opens public catalogue detail pages for several ids to reproduce the white screen (FB-008). | tooling |
| `p4.mjs` | Seller create-lot form: records the network calls it makes. | tooling |
| `p5.mjs` | Local-only: real registration with an e-mailed code, wrong code, password recovery. | tooling |
| `p5b.mjs` | Local-only: forced password change, seller KYC with real uploads, Sub-Admin document view, support session. | tooling |
| `p6.mjs` | Seller verification page: first step fields and network calls. | tooling |
| `p7.mjs` | Seller verification page: Continue and Back steps. | tooling |
| `p8.mjs` | Seller verification page: document upload step with a dummy PDF. | tooling |
| `p9.mjs` | Seller verification page: document buttons, file chooser and Continue enabling. | tooling |
| `p10.mjs` | Seller verification page: final step inputs, submit button and network calls. | tooling |
| `p11.mjs` | Seller identity check and the public user list in `/api/home`, then opens the register tab. | tooling |
| `p12.mjs` | Register tab: Create Account and OTP verify clicks, with network calls. | tooling |
| `p13.mjs` | Register tab: submit and OTP steps (shows any OTP is accepted, FB-007). | tooling |
| `p14.mjs` | Buyer wallet page controls. | tooling |
| `p15.mjs` | Buyer wallet deposit claim: submits a claim and records the write requests. | tooling |
| `wfA.mjs` | Workflow A: seller creates a lot unverified, submits KYC, checks the database. | tooling |
| `wfB.mjs` | Workflow B: inspection by field executive, approval by operation manager, publish with unresolved lots. | tooling |
| `wfB2.mjs` | Workflow B part 2: auction manager publishes a catalogue and notifications are checked. | tooling |
| `wfC.mjs` | Workflow C: request CEO sign-off, CEO decides, then publish. | tooling |
| `wfC2.mjs` | Workflow C retry: CEO approval seen in the store, decide and publish. | tooling |
| `wfC3.mjs` | Workflow C: which approvals the auction manager sees on the schedule page. | tooling |
| `wfC4.mjs` | Workflow C: approvals visible to exec manager and Sub-Admin. | tooling |
| `wfC5.mjs` | Workflow C: Sub-Admin tries to publish the catalogue. | tooling |
| `wfD.mjs` | Workflow D: bidding by two buyers (EMD cut-off, no EMD, bid jump) with database checks. | tooling |
| `wfD0.mjs` | Workflow D: one buyer places a single manual bid. | tooling |
| `wfD2.mjs` | Workflow D: further bids and auto-bid cases through the API, with wallet checks. | tooling |
| `wfE.mjs` | Workflow E: runs the scheduler tick and checks delivery orders, notifications, wallets, results. | tooling |
| `wfF.mjs` | Workflow F: deposit claim, payment confirmation, invoice with wrong tax, concurrent invoice numbers. | tooling |
| `wfG.mjs` | Workflow G: duplicate invoice number gives a raw server error. | tooling |

#### Docs/audit/testing/results/

Saved outputs from the scripts above. Raw evidence, not meant to be edited.

| File | Purpose | Status |
|---|---|---|
| `axe-before.json` | Accessibility scan result before fixes, per page and screen size. | tooling |
| `npm-audit-frontend.txt` | `npm audit` output for the web app at audit time. | tooling |
| `npm-audit-server.txt` | `npm audit` output for the API at audit time. | tooling |
| `responsive-a11y.json` | Output of `resp.mjs`: overflow and basic accessibility counts per page and size. | tooling |
| `ui-clickthrough-summary.txt` | Per-role totals from the button click-through (routes, buttons, no-effect, errors). | tooling |
| `ui-no-effect-buttons.txt` | The 206 controls that seemed to do nothing, listed by role and route. | tooling |
| `ui-no-effect-classified.md` | Row-by-row sorting of those 206 controls into real defects and false alarms (FB-060). | historical |

#### Docs/audit/testing/shots/

Phone-width (375 px) screenshots from the responsive check, for five pages. Only these five were kept.

| File | Purpose | Status |
|---|---|---|
| `resp-auction_manager-_auction_schedule-375.png` | Auction manager schedule page at phone width. | tooling |
| `resp-buyer-_bidding_cat_5-375.png` | Buyer bidding room for catalogue 5 at phone width. | tooling |
| `resp-buyer-_buyer-375.png` | Buyer dashboard at phone width. | tooling |
| `resp-buyer-_buyer_wallet-375.png` | Buyer wallet at phone width. | tooling |
| `resp-buyer-_buyermarketplace-375.png` | Buyer marketplace at phone width. | tooling |

#### Docs/history/

Records that were correct when written but no longer describe the system. Nothing here is used by the build, tests or the running app.

| File | Purpose | Status |
|---|---|---|
| `README.md` | Explains each history sub-folder and points to the current documents instead. | current |

#### Docs/history/content/

Public-page wording kept for reference.

| File | Purpose | Status |
|---|---|---|
| `guest2-page-copy.md` | Editable copy of three public "Guest 2" pages (hero, sections, call to action) written so it could be rewritten and handed back. Moved here from `prototype_v2/ferrobid/guest2-content.md`. | historical |

#### Docs/history/feature-designs/

Design specs and step-by-step plans for three early prototype features (August 2026). Written before the backend existed.

| File | Purpose | Status |
|---|---|---|
| `2026-08-08-field-inspection-catalogue-assignment-design.md` | Design for assigning a catalogue to a Field Executive before inspection. | historical |
| `2026-08-08-field-inspection-catalogue-assignment-plan.md` | Long task-by-task build plan for that design (about 1,600 lines). | historical |
| `2026-08-09-buyer-preauction-flow-plan.md` | Plan for the buyer's path to the bidding room: EMD deadline, one gate, "Bid Now". | historical |
| `2026-08-09-guest-marketplace-real-data-design.md` | Design to make the public marketplace use real store data and add a catalogue detail page. | historical |
| `2026-08-09-guest-marketplace-real-data-plan.md` | Build plan for that marketplace design. | historical |

#### Docs/history/prompts/

Prompts that were pasted into AI coding sessions to build features. They show intent, not the final design.

| File | Purpose | Status |
|---|---|---|
| `ferrobid-buyer-flow.md` | Prompt for the buyer pre-auction flow (dashboard, EMD deadline, Bid Now). | historical |
| `ferrobid-buyer-flow-v2.md` | Follow-up prompt: browse and shortlist split, EMD and payments page, wallet clean-up, tender auctions. | historical |
| `staff-on-behalf-of-buyer-seller-prompt.md` | Prompt for letting staff act for a buyer or seller on fulfilment steps. | historical |

#### Docs/history/refactor-decisions/

Records from the earlier behaviour-preserving refactor, kept by phase number.

| File | Purpose | Status |
|---|---|---|
| `phase-17.md` | States that no record of Phase 17 survives; documents the gap only. | historical |
| `phase-21.md` | Role and permission gap audit: 7 findings, 6 fixed in Phase 22, 1 left as is. | historical |
| `phase-25.md` | States that no record of Phase 25 survives; documents the gap only. | historical |
| `phase-28-step1.md` | List of every place a lot-status change is checked, done before building the shared transition table. | historical |

#### Docs/history/requirements/

The original requirements documents, oldest first. Folder names are version labels, not always the version inside the file.

| File | Purpose | Status |
|---|---|---|
| `v1.0.0/MetalBid_Prototype_Requirements_WBS.md` | First prototype requirements and work breakdown (document version 1.0). | historical |
| `v1.0.1/MetalBid_Prototype_Requirements_WBS.md` | Expanded requirements and work breakdown with admin governance (document says version 3.1). Same title as v1.0.0. | historical |
| `v1.0.2/Requirement.md` | Full feature list and app flow of the first prototype, written to hand to another AI. | historical |
| `v1.0.2/req_v1.md` | The build brief for the "ferroBid" clickable prototype: scope, hard constraints (frontend only). | historical |

## D. How the main flows work

Paths below are relative to the repository root. "Web app" means `prototype_v2/ferrobid/src/`, "API" means `server/src/`.

### D1. Web app to API

1. `index.html` loads `src/main.tsx`, which mounts `src/App.tsx`. `App.tsx` holds the whole route tree (HashRouter, so URLs look like `#/buyer/wallet`). The public website lives under `#/home/*` and is handed to `src/guest1/` by `src/guest1/Guest1Gate.tsx`.
2. Every HTTP call goes through `src/api/client.ts`. It adds the `Authorization: Bearer <access token>` header, and when the API answers 401 it refreshes the session once and retries.
3. **Reading data.** Each role's layout in `App.tsx` calls one hook from `src/api/hooks/` (`useBuyerData`, `useSellerData`, `useFinanceData`, `useAuctionData`, `useExecData`, `useFieldData`, `useAdminData`, `useHomeData`). The hook fetches that role's read model (`GET /api/buyer/:id`, `/api/finance`, `/api/home`, …) and merges the rows into the Zustand store (`src/store/store.ts`). On the API side these come from `routes/reads.routes.mjs` and the builders in `readmodels/` (one file per role, with shared mappers in `readmodels/dto.mjs`).
4. **Writing data.** Screens call store actions (`src/store/slices/*`), which use the planning functions in `src/application/` and update the store immediately. `src/api/persist.ts` (with `persistCore.ts`) notices which rows changed and sends them to `POST /api/mutate`. Bids, EMD funding, invoices, uploads, RFQs and settings have their own endpoints, because the server must compute those itself.

### D2. API to database

1. `server.mjs` starts the process (listens, starts the scheduler, shuts down cleanly). `app.mjs` builds the Express app: security headers and request logging (`security/headers.mjs`), CORS, authentication (`auth/middleware.mjs#authenticate`), rate limits (`security/ratelimit.mjs`), the route files in `routes/`, and the error handler (`http/errors.mjs`).
2. Every route file registers its endpoints with an explicit guard (`public_`, `requireAuth`, `requireRole(...)`, `requireSelfOrRole(...)`) taken from `auth/middleware.mjs` and `routes/helpers.mjs`.
3. All SQL goes through the single connection pool in `db/pool.mjs` (mysql2, no ORM, parameterised queries). Settings come from `config/env.mjs`, which reads `server/.env` (or the file named by `ENV_FILE`).
4. The generic write path: `routes/persistence.routes.mjs` → `persistence/entities.mjs` (which tables and columns may be written at all) → `persistence/policy.mjs#authorizeOps` (which role may make this change, and is the transition legal) → `persistence/mutate.mjs#applyMutations` (one transaction, then the side effects). Server-authored audit entries and notifications are written with `lib/records.mjs`.
5. The schema is created by `server/migrations/001…020` applied with `npm run db:migrate` (`scripts/migrate.mjs`, which records each file in a `_migrations` table so re-running does nothing).
6. Scripts and tests that write to the database first pass `db/guard.mjs`. A database on this machine is allowed. Any other host is refused unless the person running the script types the database name in the shell (`FERROBID_REMOTE_DB_CONFIRM=<DB_NAME>`), which is how a real deployment runs its migrations. Scripts that wipe tables or load demonstration data, and the integration-test reset, refuse any host but this machine and refuse `NODE_ENV=production`. The running API does not use the guard.

### D3. Sign-in and sessions

1. The only sign-in page is `src/guest1/pages/Auth.jsx` (`#/home/auth`). It calls `src/api/auth.ts`, which posts to `POST /api/auth/login` (`routes/auth.routes.mjs` → `auth/authService.mjs#login`).
2. The API checks the password (`auth/password.mjs`, scrypt), records the attempt, and issues a short-lived access token (`auth/tokens.mjs`, signed JWT: 15 minutes for customers, 5 for staff) and a refresh token (`auth/sessions.mjs`, stored hashed in the `sessions` table and replaced on every use).
3. The web app keeps the access token in memory and the refresh token in browser storage, and stores the signed-in user in the session slice (`src/store/slices/sessionSlice.ts`).
4. Registration and one-time codes: `POST /api/auth/register`, `/verify-otp`, `/resend-otp` (`auth/registration.mjs`, `auth/otp.mjs`); codes are delivered by `notify/provider.mjs` (a development outbox until an SMS/email provider is connected). Password recovery uses `/api/auth/forgot` and `/recover`.
5. Support sessions: a Sub or Super Admin can sign in as a buyer or seller with a written reason (`POST /api/auth/impersonate`). The session ends after 30 minutes and is audited from start to finish; money actions are refused. Details: `Docs/architecture/session-tokens.md`.

### D4. Roles and permissions

1. The roles are defined in `auth/roles.mjs` (API) and mirrored in `src/types/index.ts` and `src/components/RequireRole.tsx` (web app: `ADMIN_ROLES`, `CEO_ROLES`, …).
   Two finance lists exist on purpose because they answer different questions. `FINANCE_DESK_ROLES` in `RequireRole.tsx` (Finance Admin, CEO, Sub Admin, Super Admin) says who may *open* the Finance pages and matches the API's guard on `GET /api/finance`. `FINANCE_ROLES` in `src/store/constants.ts` (Finance Admin, Super Admin) says who may *move money* (verify a deposit, process a withdrawal or refund, issue an invoice) and is the only copy; `src/application/authorization.ts` imports it.
2. In the web app, `RequireRole` wraps each role's routes in `App.tsx`, and `src/layout/nav.ts` decides which menu items a role sees. This only controls what is shown.
3. The API is the real control: route guards in `routes/*.routes.mjs`, the per-entity, per-role rules in `persistence/policy.mjs`, and checks inside services (for example `finance/invoices.mjs` and `services/uploads.mjs` check the caller's role and ownership). The tested permission matrix is `server/tests/integration/policy.matrix.test.mjs`.
4. Administrators manage roles and page access through `src/pages/admin/Roles.tsx`, `PageManager.tsx` and `SubAdmins.tsx`, backed by the `role_registry` and `page_registry` tables.

### D5. Auction and bidding

1. A seller submits a lot (`src/pages/seller/CreateLot.tsx`); a Field Executive inspects it (`src/pages/field/InspectLot.tsx`, with photos through `src/api/inspectionPhotos.ts` → `POST /api/uploads` → `services/uploads.mjs`); the Operation Manager approves it and builds a catalogue (`src/pages/exec/LotApproval.tsx`, `CatalogueBuilder.tsx`); the Auction Manager schedules it (`src/pages/auction/Schedule.tsx`); the CEO approves high-value publications (`src/pages/ceo/Approvals.tsx`).
2. The auction clock is `jobs/scheduler.mjs#tick`. Every 15 seconds it opens catalogues that are due, closes lots whose time has passed (deciding sold, "subject to approval" or unsold), closes finished catalogues, flags overdue payments and expires RFQs.
3. Bidding happens in `src/pages/BiddingRoom.tsx`. A bid is sent by `src/api/persist.ts` to `POST /api/bids` (`routes/money.routes.mjs`) → `auction/bidding.mjs#placeBid`, which locks the lot row, checks eligibility, EMD and the increment, applies the anti-snipe extension, records the bid and triggers auto-bids (`auction/autobid.mjs`). Catalogue terms must be accepted first (`POST /api/terms/accept`, `auction/terms.mjs`).
4. Live updates: the API publishes events (new bid, extension, lot closed) on `realtime/bus.mjs`; browsers listen on `GET /api/stream` (server-sent events) through `src/api/hooks/useLiveStream.ts`.
5. Full rules: `Docs/architecture/auction-and-money.md`.

### D6. EMD (earnest money deposit) and wallet

1. Each buyer has a wallet (`wallets`, `wallet_ledger`). Buyers see it in `src/pages/buyer/Wallet.tsx`.
2. Funding EMD for a catalogue: `src/api/persist.ts` → `POST /api/emd/fund` (with an idempotency key) → `auction/bidding.mjs#fundEmd`, which moves money from available to locked and writes a ledger line, in one transaction.
3. Adding money: Finance credits a verified deposit (`src/pages/finance/Deposits.tsx` → `POST /api/wallet/credit` → `creditWallet`). In local demonstrations only, a simulated top-up exists (`finance/demoMoney.mjs`); it is refused in production.
4. At close the scheduler releases the EMD of buyers who did not win; forfeiture of a winner's EMD needs a second person above a threshold (`persistence/policy.mjs`, screen `src/pages/finance/EmdLedger.tsx`). Withdrawals: `src/pages/buyer/Wallet.tsx` → `withdrawalRequests` via `/api/mutate`, allowed only inside the configured withdrawal window (`services/settings.mjs#withinWithdrawalWindow`), processed in `src/pages/finance/Withdrawals.tsx`.

### D7. Payment and invoicing

1. When a lot is sold, the scheduler creates a delivery order with the winning rate, quantity, taxes (`finance/tax.mjs`, rules in `finance/taxRules.mjs` and the `tax_rules` table) and a payment deadline.
2. The buyer pays the seller directly; the platform earns a commission. Finance records the buyer's payment (`src/pages/finance/Payments.tsx`) and the seller's commission settlement (`src/pages/finance/Commission.tsx`, `src/pages/seller/Settlement.tsx`).
3. Invoices are issued by the server only: `POST /api/invoices`, `/cancel`, `/reissue` → `finance/invoices.mjs`. Numbers come from a gap-free sequence, amounts always come from the delivery order and the tax module, and an issued invoice is never edited (it is cancelled and reissued). Screen: `src/pages/finance/Invoices.tsx`.
4. After payment the Operation Manager hands the material over (`src/pages/exec/Handover.tsx`, `Logistics.tsx`, `Settlement.tsx`).

### D8. RFQ (buyer requirements)

1. A buyer posts a requirement and sellers quote on it in `src/pages/rfq/Rfq.tsx` (staff see the same list read-only). Calls go through `src/api/rfq.ts`.
2. API: `routes/trading.routes.mjs` (`/api/rfqs`, `/quotes`, `/accept`, `/close`) → `services/rfq.mjs` (create, list, quote, withdraw, accept, close). The scheduler expires old RFQs (`expireRfqs`). No payment or commission is attached; the parties trade directly.

### D9. Notifications and real-time updates

1. In-app notifications are rows in the `notifications` table. The API writes them with `lib/records.mjs#notifyUser` / `notifyRoles` (and the scheduler with its own helpers); store actions in the web app add them for client-side events. They are shown by the bell in `src/layout/Chrome.tsx`; users choose which to receive in `src/pages/NotificationPrefs.tsx`.
2. Real-time events (bids, extensions, lot and catalogue open/close) go through `realtime/bus.mjs` and `GET /api/stream`, received by `src/api/hooks/useLiveStream.ts`. The stream is in-process: a second API process would need a shared message bus (noted in the file).
3. Email and SMS are not connected to a provider yet; `notify/provider.mjs` is the single place to connect one.
4. Public enquiries and grievances arrive through `routes/compliance.routes.mjs` → `services/inbox.mjs` and are answered in `src/pages/sub/Inbox.tsx`.

## E. Repository cleanup summary

This section records the organisation pass done on branch `shafwan_prototype6` before technical review. No business rule, API contract, database schema, migration, screen or route was changed.

### Moved or renamed

| From | To | Why |
|---|---|---|
| `prototype_v2/ferrobid/src/pages/shared/finance.tsx` | `prototype_v2/ferrobid/src/pages/finance/shared.tsx` | It is the Finance workspace's helper module. Every other role keeps its helpers in `pages/<role>/shared.tsx`; `pages/shared/` held only this one file |
| `prototype_v2/ferrobid/guest2-content.md` | `Docs/history/content/guest2-page-copy.md` | Page copy for a second public site that no longer exists; it is a document, not part of the web app |
| `Docs/v1.0.0/`, `v1.0.1/`, `v1.0.2/` | `Docs/history/requirements/` | Superseded requirements |
| `Docs/plans/`, `Docs/superpowers/plans/`, `Docs/superpowers/specs/` | `Docs/history/feature-designs/` (plans renamed with a `-plan` suffix) | Early feature designs; "superpowers" was the name of the AI tool that produced them, not a description |
| `Docs/prompt/`, `Docs/staff-on-behalf-of-buyer-seller-prompt.md` | `Docs/history/prompts/` | Implementation briefs |
| `Docs/refactor-decisions/` | `Docs/history/refactor-decisions/` | Decisions from finished refactor phases |

All imports, the test that imports the finance helpers, and the documentation links were updated.

### Removed

| File | Reason |
|---|---|
| `src/pages/Home.tsx`, `src/pages/CmsPage.tsx` (web app) | Not imported or routed anywhere (checked with an import-graph scan from `main.tsx`, the tests and the scripts). The real homepage is `src/guest1/App.jsx`. The removed homepage's testimonials and announcements features can be read in commit `ee833ec` when they are moved to the real homepage |
| `src/guest1/assets/.gitkeep`, `layouts/.gitkeep`, `hooks/.gitkeep`, `utils/.gitkeep` | Placeholders for empty folders; two of the folders were empty and the other two already had files |
| `d3-scale`, `world-atlas`, `react-simple-maps` (web app dependencies) | Not imported anywhere. Removing them deleted their entries from `package-lock.json` and changed no other version. `prop-types` is also never imported but was kept: it is what installs `react-is`, which the charts library `recharts` needs at build time (with `legacy-peer-deps` on, npm does not install that peer by itself). Replacing it with an explicit `react-is` dependency is a one-line follow-up |
| `prototype_v2/ferrobid/.impeccable/config.json` (from Git) | Settings for a personal AI design-review tool; not needed to build, run or test. The local copy was moved to the ignored root `.impeccable/` folder |

### Tooling consolidated (local, untracked)

* Three `.gstack/` folders (root, web app, API) held only browser logs from an AI browsing tool. They were deleted; the tool recreates its folder when used.
* Two `.impeccable/` folders (root, web app) held one settings file and caches. They are now one ignored folder at the root.
* `.claude/` (personal AI-assistant settings) stays local and ignored. `CLAUDE.md` stays tracked: it holds the project's rules for AI-assisted refactoring, which every contributor using an assistant should follow.

### Development tooling: what was kept or removed, and why

| Tool or file | Decision | Reason |
|---|---|---|
| `.github/workflows/ci.yml`, `deploy-pages.yml` | Kept, unchanged | Shared project automation; changing them is outside this branch's remit |
| `CLAUDE.md` | Kept, tracked | Project-specific rules for AI-assisted changes (what must never change, test-first method); useful to any contributor who uses an assistant |
| `.claude/` | Kept locally, ignored | One developer's assistant settings and permissions; not needed by anyone else and recreated by the tool |
| `.gstack/` (three copies) | Removed, ignored | Only browser-automation logs; regenerated on use; not needed to build, run or test |
| `.impeccable/` (two copies) and its tracked `config.json` | One local copy at the root, ignored; removed from Git | Personal design-review tool settings and caches; the tool finds its settings at the root |
| `Docs/audit/testing/*.mjs` | Kept, tracked | Evidence behind the audit reports, which cite the scripts by name; documented as audit tooling, not part of the app |
| `prototype_v2/ferrobid/scripts/` (mock generators, store dump, persistence check, bundle check) | Kept | The store dump feeds the database seed in CI; the bundle check guards production builds; the generators rebuild the mock data |
| `server/scripts/` | Kept; writers now guarded | Migrations, seeds and the smoke test are how a database is built and checked |
| `@axe-core/playwright` (web dev dependency) | Kept | Used by the accessibility audit script `Docs/audit/testing/axe.mjs` |
| `prop-types` | Kept | Never imported, but it installs `react-is`, which `recharts` needs at build time |
| `d3-scale`, `world-atlas`, `react-simple-maps` | Removed | Never imported |
| `.npmrc` (`legacy-peer-deps=true`) | Kept | The lockfile was generated with it; removing it would rewrite the lockfile |
| `tsconfig.test.json` | Kept, now used | `npm run typecheck` type-checks the tests with it |

### Newly ignored (root `.gitignore`)

`dist/`, `*.tsbuildinfo`, `*.log`, `*.jsonl`, `.impeccable/`, `.vscode/`, `.idea/`, `Thumbs.db`. The web app's own `.gitignore` now only adds Vite's `*.local` rule; everything else is in the root file. No tracked file became ignored.

### Comments and documentation corrected

* Comments that named files that no longer exist or had moved: `api/useCmsPage.ts` (ten public-site pages), `pages/CmsPage.tsx` (`lib/cmsContent.tsx`), `pages/Home.tsx` (`App.tsx`, `guest1/App.jsx`), `src/api/bidding.mjs`, `src/api/cms.mjs`, `src/env.mjs`, `src/db.mjs` (API test headers).
* Comments that described the system as it was before sign-in existed: `persistence/entities.mjs` (now points to `policy.mjs` as the authority) and `readmodels/buyer.mjs`.
* `pages/sub/Inbox.tsx` header named the wrong roles; `guest1/styles/Pricing.css` described a price that is no longer shown; `vitest.config.ts` described the store's size wrongly; `.npmrc` explained the setting with a package that is gone.
* `server/.env.example` held the real shared-hosting database and user names and described itself as the gitignored file; it now holds placeholders (`ferrobid`, `ferrobid_user`) and says it is a template. CI writes its own `.env` and is unaffected.
* `Docs/audit/testing/README.md` now lists the four scripts it did not mention and warns about machine-specific paths.
* `README.md`, `Docs/README.md` and `Docs/architecture/overview.md` describe the new `Docs/history/` folder; `Docs/history/README.md` is new.

### Intentionally kept

| What | Why |
|---|---|
| Folder names `prototype_v2/ferrobid` and `server` | `.github/workflows/ci.yml` and `deploy-pages.yml` use these paths, and workflows must not be changed on this branch |
| `Docs/audit/` file names (with the em dash and numbers) | Commit messages and reports refer to them by name |
| `Docs/audit/testing/*.mjs` (short names such as `p7.mjs`, `wfC3.mjs`) | Evidence for the audit reports, which cite them by name. Their README explains each group |
| `Docs/specs/ferrobid-screen-specification.html` next to the `.md` | The HTML is the original approved document; the Markdown is the working copy |
| 48 images in `public/` that no code refers to (including byte-identical pairs `hero_copper.png`/`hero_dark_industrial.png` and `hero_factory.png`/`hero_steel_mill.png`, and two large photos `hero.png` 6.3 MB and `zaid.png` 7.4 MB) | Content published through the CMS is stored in the database and may point to these files by path; that cannot be checked from the repository. Check first with `SELECT id, published_value FROM cms_block WHERE CAST(published_value AS CHAR) REGEXP '\.(png|jpe?g|jfif)'` (and the same on `draft_value` and on `cms_block_versions.value`) on the real database, then delete what is unused |
| `src/data/mock/*.json` (large) | The store seeds itself from them in local mode and in tests, and `scripts/dump-store.ts` turns them into the database fixture used by CI |
| `.npmrc` (`legacy-peer-deps=true`) | The lockfile was generated with it; turning it off would change the lockfile (see the file's comment) |
| `.env.test`, `.env.audit`, `.env.local` (untracked, per machine) | Each has a different purpose (test database, demonstration database, local overrides); none is tracked |
| `server/var/backup/` (untracked) | A developer's database backup; ignored by Git and left in place |

### Deferred (needs a decision or a change outside this pass)

* **Rename `prototype_v2/ferrobid` to `frontend`.** Needs the two workflow files changed in the same commit (`working-directory`, `cache-dependency-path`, the Pages artifact path). Everything else (scripts, docs) uses relative paths and is ready.
* **Type-check the tests in CI.** Locally, `npm run typecheck` now checks both the app and the tests. CI runs `npm run build` (`tsc -b`), which still checks only the app; adding the tests there means a workflow change, which is outside this branch.
* **Small duplications found during the review** (left unchanged because changing them is a code refactor, not organisation):
  * `CEO_ROLES` and `SUB_ADMIN_ROLES` still have copies in more than one file (the two finance lists were resolved in the correction pass below);
  * `PermissionError` is declared in five `application/` files;
  * `SectionTitle` and `ScopeNote` exist in both `pages/auction/shared.tsx` and `pages/finance/shared.tsx`;
  * a small `fail(status, code, message)` helper is repeated in eight API modules;
  * the scheduler has its own notification and audit helpers next to `lib/records.mjs`;
  * `creditWallet` (a wallet operation) lives in `auction/bidding.mjs`;
  * `auction/bidding.mjs` and `auction/autobid.mjs` import each other.
  Bidding and the scheduler are protected areas under `CLAUDE.md`; they need a separately approved change.
* **Large files:** `pages/BiddingRoom.tsx` (1,411 lines), `pages/profile/staff.tsx` (1,005), `server/src/persistence/policy.mjs` (988), `pages/ceo/shared.tsx` (887), `pages/ceo/Dashboard.tsx` (859), `pages/exec/CatalogueBuilder.tsx` (816). Splitting them is a refactor for later.
* **Foreign keys** are a written proposal only (`Docs/architecture/foreign-key-proposal.md`).

### Correction pass (after the organisation pass)

| Item | What was done |
|---|---|
| Database safety guard | New `server/src/db/guard.mjs`, called before the first query by `migrate.mjs`, `seed.mjs`, `seed-cms.mjs`, `seed-demo.mjs`, `set-password.mjs`, `reseed-page-registry.mjs` and the integration-test reset (`tests/integration/helpers/reset.mjs`). Local databases are allowed; remote ones need `FERROBID_REMOTE_DB_CONFIRM=<DB_NAME>` typed in the shell; wipe and demo scripts and the test reset are local-only and refuse `NODE_ENV=production`. `seed-demo.mjs` previously checked a host value that could differ from the one the pool used; it now uses the same source as the pool. New tests: `tests/integration/db.guard.test.mjs` (10) |
| `FINANCE_ROLES` | Three definitions were found. The copy in `application/authorization.ts` was identical in members and meaning to `store/constants.ts` (who may move money) and now imports it. The list in `components/RequireRole.tsx` has a different job (who may open the Finance pages, matching the API's `GET /api/finance` guard) and was renamed `FINANCE_DESK_ROLES` so the two cannot be confused. No list gained or lost a role |
| Test type errors | Three fixed: a test set a field to `undefined` where the type allows `null` (both mean "no field executive"); the store's declared type for `upsertMasterYard` required an `id` that the action itself treats as optional (type corrected; no runtime change); a test assigned to React's read-only `props` (now `Object.assign`) |
| Test type-checking | `npm run typecheck` (app and tests) and `npm run typecheck:tests` added; the root README uses `npm run typecheck` |

### Verification after the cleanup

Run on the local machine only (disposable test database, local demonstration database; never the live site):

| Check | Result |
|---|---|
| Web app type check (`npm run typecheck`: app and tests) | clean |
| Web app tests (`npm test`) | 535 passed, 0 skipped |
| Production build (`npm run build`) and secret check (`npm run check:bundle`) | build succeeds; bundle check clean |
| Import scan from `main.tsx`, tests and scripts | no unreachable source files left except type declarations (`*.d.ts`) |
| API syntax check (`node --check` on every `.mjs`) | clean |
| API integration tests (`npm run test:integration`) | 347 passed, 0 skipped (337 before this pass, plus 10 for the database guard) |
| Migrations on the local demonstration database | 20 files, 0 newly applied (no migration changed); on a freshly created local test database, all 20 applied through the new guard |
| Demonstration seed (`scripts/seed-demo.mjs`) | completes; refuses to start with `NODE_ENV=production` |
| API start-up on a spare port | health and home answer; finance, bids and uploads refuse anonymous callers |
| Documentation references | every tracked file is described in section C; links and paths in the READMEs and architecture documents resolve |
| Git tracking | no `.env` file, log, build output or AI-tool folder is tracked |

## F. Suggested reading order

For a new developer or a technical lead, about half a day end to end:

1. `README.md` (root): what the product is, how to run it, where the documents are.
2. `Docs/architecture/overview.md`: the shape of the system on one page.
3. This guide, sections B and D: the folders and the main flows.
4. **API entry and write path:** `server/src/server.mjs` → `app.mjs` → `routes/persistence.routes.mjs` → `persistence/entities.mjs` → `policy.mjs` → `mutate.mjs`.
5. **Money and auctions:** `Docs/architecture/auction-and-money.md` with `server/src/auction/bidding.mjs`, `autobid.mjs`, `jobs/scheduler.mjs`, `finance/tax.mjs`, `finance/invoices.mjs`.
6. **Sign-in and permissions:** `Docs/architecture/session-tokens.md`, `server/src/auth/authService.mjs`, `auth/middleware.mjs`, `auth/roles.mjs`.
7. **What is guaranteed:** `server/tests/integration/security.hardening.test.mjs` and `policy.matrix.test.mjs`.
8. **Web app:** `prototype_v2/ferrobid/ARCHITECTURE.md`, then `src/App.tsx` (routes), `src/store/store.ts` and `store/slices/`, `src/application/`, `src/api/client.ts` and `persist.ts`.
9. **Database:** `Docs/architecture/database.md` and the migrations in `server/migrations/` in number order.
10. **History and decisions:** `Docs/audit/README.md`, then `16 — Code Review Readiness.md`, `15 — Demo Readiness Report.md`, `11 — Client Decisions D1-D10.md` and `13 — Decision Register and Production Activation.md`.
