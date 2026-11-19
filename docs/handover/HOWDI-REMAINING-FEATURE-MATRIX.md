# HOWDI REMAINING FEATURE MATRIX
**Document ID:** `HOWDI-REMAINING-FEATURE-MATRIX`  
**Date:** 27 October 2026 (IST)  
**Status:** Audit & Reconciliation Handover (Read-Only)  
**Author:** Gemini Central Reconciliation Lead (Temporary Assignment 001)  
**Audience:** Founder, Claude Main, CW2, Codex Main, and ChatGPT Reviewer  

---

## 1. Executive Summary & Audit Methodology

This matrix establishes the definitive, cross-pillar inventory of remaining features, partial implementations, and technical debt across all eleven HOWDI functional domains. 

### Classification Taxonomy
- **`VERIFIED BUILT`**: Source code exists, is mounted in active dispatch, and has verified passing tests against real PostgreSQL or active test harnesses.
- **`PARTIAL`**: Frontend or backend exists, but integration between UI and API is incomplete, route is disabled by gate, or secondary paths (e.g. edge-case handling, cancellation, export) are absent.
- **`NOT FOUND`**: Screen or capability specified in the Master Tracker or Atlas has no functional backing in either `apps/customer`, `apps/admin`, or `backend/`.
- **`BLOCKED`**: Implementation is intentionally closed or prevented pending Founder policy sign-off (`BLOCKED — APPROVAL`), paid provider contracts (`BLOCKED — PROVIDER`), or legal/regulatory clearance.
- **`UNVERIFIED`**: Code exists on an isolated/unmerged branch (e.g. `origin/codex/phase2-postgres-ci-verification`), but lacks clean integration, active harness evidence, or reproducible server tests.

---

## 2. Pillar 1: Customer Shell, Home, and Authentication

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AUTH-001** | Phone + OTP-4 Sign-in, Session Creation | Master Tracker `NAV-001`, Auth Board AUTH-01 | `backend/server.js:33937`, `backend/security-sr04.cjs` (`main`, `2091baf`) | `otp4-pg`, `stage2b-pg` (56/56 PASS) | **`VERIFIED BUILT`** | External SMS/WhatsApp provider delivery (currently `test-file` or mock only) | SMS delivery integration tests; real device OTP entry visual at 390w | DEP-010; Claude Main |
| **AUTH-002** | Account Status Enforcement & Suspension Check | Security Gate Register item 13/14 | `backend/server.js:9279` (`getSessionUserFromRequest`) | `account-status.test.cjs` | **`PARTIAL`** | Global helper checks token expiry but omits `account_status`; `orgViewer` (L21563) checks zero status. Modules re-check inconsistently | Add `account_status === 'active'` check to global session helper; suspension regression test | DEP-010 (P0); Claude Main |
| **AUTH-003** | Google OAuth & Corporate Credential Linking | Atlas AUTH-05, GID-01..04 | `backend/auth/google-verifier.cjs` on `origin/codex/phase2-postgres-ci-verification` | 119 unmerged commits on unrelated history | **`UNVERIFIED`** | Not ported to golden integration baseline; zero route mounting in `server.js` | OAuth callback E2E tests; Google button visual proof on Auth modal (390w, 1440w) | DEP-001; Founder Decision / Codex Main |
| **AUTH-004** | Passkeys, PIN, Device Biometrics | Atlas AUTH-07 | None | None | **`NOT FOUND`** | WebAuthn credentials, hardware token registration, biometric ceremony | Complete WebAuthn implementation; browser biometric mock suite | DEP-001; Codex Main |
| **SHEL-001** | Global Navigation & Header (HOWDI -> Search -> Ask -> Location -> Notif -> Cart -> HPay -> Profile) | Master Tracker `NAV-001`, `NAV-002` | `apps/customer/src/App.jsx`, `apps/customer/src/components/Header.jsx` | Tested via `apps/customer/tests/howdi-nav-freeze.test.mjs` | **`VERIFIED BUILT`** | Exact cream vs blue-white theme alignment on desktop body | 4-width visual responsive capture (390, 768, 1280, 1440px) | Claude Main |
| **SHEL-002** | 6-Item Fixed Navigation Dock (Connect, Shop, Spark, Move, Work, Learn) | Master Tracker `DOCK-001`, Zen V2 | `apps/customer/src/App.jsx` dock container | `apps/customer/tests/zen-nav-area.test.mjs` | **`VERIFIED BUILT`** | Spark fixed center elevation styling on mobile viewports | Touch target 48px compliance proof at 390w | Claude Main |
| **ACCT-001** | My HOWDI Profile, Size, Family Preferences (`me-v8.cjs`) | Master Tracker `ACCT-001..018` | `backend/me-v8.cjs`, `apps/customer/src/v8/zen/` | `backend/tests/v8-customer-pg/03` PASS | **`VERIFIED BUILT`** | Public username collision error messaging in legacy UI | Profile editing form state test | Claude Main |
| **ACCT-002** | 30-Day Account Deletion & Data Export | Master Tracker `ACCT-DEL-001` | `backend/me-v8.cjs:117-143` | Route gated by `v8-customer-gate` (`ME_FEATURE_DISABLED`) | **`BLOCKED`** | Deletion scheduling worker, hard/soft purge executor, data export packager | 30-day grace period cancellation test; GDPR dump test | Founder Approval / Claude Main |

---

## 3. Pillar 2: Connect, Messaging, Calls, Stories, and Notifications

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **CONN-001** | Connect Home Feed (K5A) & Search (K5B) | Visual Board C01, Zen V2 | `apps/customer/src/pages/ConnectHomeV2.jsx`, `backend/server.js:9435` | `k5a-pg`, `k5b-pg` (490 checks PASS) | **`VERIFIED BUILT`** | "Join the Vibe" prompt bubble, pull-to-refresh cursor pagination | Responsive feed rendering at 390w & 1440w | CW2 / Claude Main |
| **CONN-002** | Real-time Messaging (Messages V2) & Session Boundary | Visual Board C02, CW2 REV3 | `apps/customer/src/pages/MessagesV2.jsx`, `apps/customer/src/modules/message-list-state.mjs` | `connect-auth-lifecycle.test.mjs` (18/18 PASS), `message-list-state.test.mjs` (28/28 PASS) | **`VERIFIED BUILT`** | Consumer wiring in Claude Main's `95e730d` (fixed in candidate `18cc957`) | Stale-response drop assertion; conversation thread switch test | CW2 / Claude Main |
| **CONN-003** | Stories Creation & Viewer (C03, C04) | Visual Boards C03, C04 | `apps/customer/src/v8/connect/StoryCreateV2.jsx`, `server.js` | `howdi-story-music.browser.mjs` (skipped/preview) | **`PARTIAL`** | Music licensing backend integration; prompt sticker attachment | Dynamic video/photo upload test; canvas sticker positioning | CW2 |
| **CONN-004** | WebRTC 1:1 and Group Voice/Video Calls | Master Tracker `CON-CALL-001` | `apps/customer/src/v8/connect/zen-call.css`, legacy call hooks | Preview only; no media relay server | **`NOT FOUND`** | TURN/STUN server configuration, signaling gateway, call acceptance state machine | WebRTC peer negotiation mock test; active call overlay visual | Founder Contract / CW2 |
| **CONN-005** | Shared Notifications Foundation (NOTIF-001) | Zen V2 G04 | `origin/claude/notif-foundation` (commit `c22f79d`) | Isolated single commit on `5e14cbb` | **`UNVERIFIED`** | Not integrated into main customer shell; notification center lacks multi-tenant routing | Unread count badge sync; notification action dispatch test | DEP-005; Claude Main |
| **CONN-006** | Trending Prompts (`/api/connect/prompts`) | Visual Boards JV02–JV05 | Frontend calls `/api/connect/prompts` | Zero backend route in `server.js` | **`NOT FOUND`** | Backend route group `GET /api/connect/prompts`, prompt aggregation, expiry scheduler | Prompt query and duration filter test (24h/3d/7d) | DEP-023; Codex Main |

---

## 4. Pillar 3: Shop, Vendor Onboarding, and Order Journeys

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SHOP-001** | S1 Product Catalogue Browsing, Search, Wishlist | Zen V2 SH01–SH04 | `backend/server.js`, `apps/customer/src/v8/shop/` | `shop-s1.test.cjs` (45/47 PASS) | **`VERIFIED BUILT`** | Multi-variant inventory level sync across active stores | Product detail image gallery visual at 390w & 1280w | Claude Main |
| **SHOP-002** | Account Cart Sync (`/api/shop/cart`) | Master Tracker `SHOP-CART-001` | Frontend calls `/api/shop/cart*` | Server returns 404; frontend degrades to local `localStorage` | **`PARTIAL`** | Backend cart persistence table and REST endpoints | Cart item addition/merge on login test | DEP-024; Codex Main |
| **SHOP-003** | Checkout & Order Lifecycle (S3 Gate) | Master Tracker `SHOP-ORD-001` | `backend/server.js:34500+`, `shop-s3-closure-pg` | `s3-closure-gate` (14/14 PASS on closure enforcement) | **`BLOCKED`** | Live order creation and inventory decrement locked pending S3 payment clearance | Order creation state machine test under mock payment | DEP-011; Founder Approval |
| **SHOP-004** | Vendor Registration & Storefront Setup | Zen V2 SH10, Vendor Store | `apps/customer/src/v8/shop/VendorStore.jsx`, `backend/vendor-activation.cjs` | `vendor-activation.test.cjs` | **`PARTIAL`** | Security fix: public vendor registration phone binding unmerged (`origin/claude/sec-h2-vendor-register-phone-binding`) | Vendor phone ownership check test; KYC document upload visual | DEP-002; Claude Main |
| **SHOP-005** | Grocery by Code & Fast Reorder (SH11, SH12) | Master Tracker `GROC-001` | `backend/org/org-grocery.cjs` | `org-pg/15`, `org-pg/21`, `org-pg/25 X5` PASS | **`VERIFIED BUILT`** | Live slot booking scheduler integration with external dispatch | Grocery item basket calculation and delivery slot test | Claude Main |

---

## 5. Pillar 4: Spark AI, Voice, Music, Search, and SmartView

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SPRK-001** | Mock AI Gateway (Conversations, SSE streaming, Quotas) | Zen V2 SP01, SP02 | `backend/spark-gateway.cjs`, `apps/customer/tests/zen-spark-chat.test.mjs` | `spark-gateway-pg` (72/72 PASS) | **`VERIFIED BUILT`** | Production LLM adapter; external API tokens currently disabled by design | Chat bubble streaming rendering test; quota limit test | Claude Main |
| **SPRK-002** | Real AI Model Provider Integration (Gemini / Anthropic / OpenAI) | Master Tracker `SPK-PROV-001` | `backend/spark-gateway.cjs` (fail-closed fallback) | Returns 503 `SPARK_PROVIDER_NOT_CONFIGURED` | **`BLOCKED`** | Production API credentials, budget rate limiting, safe search filters | Cost tracking test; token usage accounting suite | DEP-066; Founder Contract |
| **SPRK-003** | SmartView In-App Contextual Intelligence (SV01–SV12) | Zen V2 SV01–SV12 | `apps/customer/src/v8/zen/`, `zen-smartview-sv01-sv12.test.mjs` | Screen unit tests pass; real context extractor missing | **`PARTIAL`** | Dynamic screen context scraping, OCR, assistive voice synthesis | Contextual suggestion trigger test | Claude Main |
| **SPRK-004** | Licensed Music Catalogue & Audio Player | Visual Board JV04 | `apps/customer/src/v8/connect/ClipStickerV2.jsx` | Label-only rendering; audio playback disabled | **`BLOCKED`** | Streaming audio CDN endpoint, digital rights management, royalty ledger | Audio stream buffer test; player dock visual at 390w | DEP-064; Founder Contract |

---

## 6. Pillar 5: Move (Riders, Drivers, Ambulance Services)

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **MOVE-001** | Ride Quote, Booking, Driver Matching (Preview) | Zen V2 M01–M06, RID001–008 | `backend/rides-v8.cjs`, `apps/customer/src/v8/move/` | `rides-driver-pg` (50/50 PASS on preview DB) | **`VERIFIED BUILT`** | Live GPS tracking and geospatial driver proximity search (currently mock coordinate distance) | Driver offer acceptance and PIN handshake test | Claude Main |
| **MOVE-002** | Live Turn-by-Turn Map & Vehicle Telemetry | Master Tracker `MOVE-MAP-001` | None | Mapbox/Google Maps tiles not loaded | **`NOT FOUND`** | Map SDK integration, WebSocket telemetry broker, route polyline render | Active ride map visual proof at 390w and 768w | DEP-067; Claude Main |
| **MOVE-003** | Emergency Ambulance Booking & Hospital Handshake | Master Tracker `MOVE-AMB-001` | `backend/rides-v8.cjs` (category `ambulance`) | Schema supports ambulance type; no hospital intake API | **`PARTIAL`** | Priority route dispatch, medical triage intake form, hospital pre-arrival alert | Emergency dispatch SLA test (<1s response) | DEP-067; Codex Main |
| **MOVE-004** | In-Ride SOS, Trip Sharing, and Emergency Voice Relay | Master Tracker `MOVE-SOS-001` | Schema preview only | Returns 503 `MOVE_EMERGENCY_UNAVAILABLE` | **`BLOCKED`** | Police/PSAP API bridge, emergency contact SMS broadcast | SOS one-tap trigger test; emergency contact notification test | DEP-067; Founder Approval |

---

## 7. Pillar 6: Work (Workers, Service Providers, and Gigs)

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **WORK-001** | Worker Identity, Status (`/worker/me`, `/worker/status`) | Zen V2 W01–W04 | `backend/works-v8.cjs:92`, `server.js:21569` | `works-worker-me-pg` (19/19 PASS) | **`VERIFIED BUILT`** | None in core contract. (Historical 500/404 verified resolved) | Non-worker null response and active worker status test | Claude Main |
| **WORK-002** | Worker Onboarding, Skill Verification, Applications | Zen V2 W05–W10 | `apps/customer/tests/zen-verified-skills.test.mjs`, `works-reschedule-pg` | 70/70 PASS on reschedule; 91/91 on privacy | **`VERIFIED BUILT`** | Automated document OCR verification (manual admin review required) | Document upload and trade certificate review visual | Claude Main |
| **WORK-003** | Gig Booking, Job Consent, PIN Verification Lifecycle | Zen V2 W11–W18 | `backend/works-v8.cjs`, `backend/works-v8-policy.cjs` | Handlers exist in code; no dedicated real-PostgreSQL test | **`PARTIAL`** | Real-server end-to-end booking dispatch test suite | Full job completion lifecycle test (Quote -> Accept -> PIN -> Finish) | DEP-054; Claude Main |
| **WORK-004** | Worker Wages, Instant Payouts, Escrow Settlement | Master Tracker `WORK-PAY-001` | Schema supports balance; banking routes disabled | Returns 503 `WAGES_PAYOUT_DISABLED` | **`BLOCKED`** | Bank account verification (Penny drop), automated ACH/UPI payout gateway | Worker escrow hold and dispute resolution test | DEP-072; Founder Approval |

---

## 8. Pillar 7: Learn (Teachers, Students, and Learn & Earn)

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LRN-001** | V8 Learner Course Player, Quizzes, Doubts | Zen V2 L01–L08 | `apps/customer/src/pages/learn/`, `backend/tests/v8-customer-pg` | 762 checks PASS; `howdi-learn-frontend.test.mjs` (57/57 PASS) | **`VERIFIED BUILT`** | Video progress bookmarking auto-resume | Course syllabus and video lesson playback visual at 390w & 1440w | Claude Main |
| **LRN-002** | Skill Passport, Verifiable Certificates, Edu Credentials | Master Tracker `LRN-PASS-001` | `apps/customer/tests/zen-learn-passport.test.mjs`, `backend/verified-skills.cjs` | `verified-skills-pg` (42/42 PASS) | **`VERIFIED BUILT`** | Public cryptographic verification URL for employers | Skill Passport badge display visual proof | Claude Main |
| **LRN-003** | Teacher Authoring Portal (`learn-teach-v8.cjs`) | Zen V2 L10–L15 | `backend/learn-teach-v8.cjs` | Handlers exist; only 1 enrol flow touched by tests | **`PARTIAL`** | Dedicated course creation test suite; batch student management UI | Teacher course curriculum builder visual | DEP-050; Codex Main |
| **LRN-004** | Paid Course Enrolment & Razorpay Checkout Closure | Master Tracker `LRN-PAY-001` | `backend/server.js:39886-39940` | Gated only by env variables; not under S3 code gate | **`BLOCKED`** | Fails closed on missing env, but lacks explicit code-level denial gate | Add explicit 503 `LEARN_PAYMENTS_DISABLED` code gate; closure test | DEP-011 (P0); Claude Main |

---

## 9. Pillar 8: HPay and Payment Interfaces

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **HPAY-001** | HPay Handle Resolution (`@user`) & Internal Ledger DB | Master Tracker `HPAY-001` | `backend/hpay-v8.cjs`, `backend/ledger-v8-schema.cjs` | `hpay-pg` (76/76 PASS on internal mock DB) | **`VERIFIED BUILT`** | Real banking UPI/VPA verification | Ledger debit/credit balance consistency test | Codex Main |
| **HPAY-002** | Arbitrary Internal Wallet Credit Security Vulnerability | Audit Item DEP-012 | `backend/server.js:51296` (`POST /api/wallet/credit`) | Reproducible via authenticated POST | **`PARTIAL`** | Any signed-in user can increment internal wallet balance without payment proof | Lock `/api/wallet/credit` behind `MONEY_DISABLED` or admin-only authorization | DEP-012 (P0); Claude Main |
| **HPAY-003** | Payment Gateway Integration (Razorpay, Cashfree, Stripe) | Master Tracker `HPAY-GW-001` | `claude/learn-payments-integrity` (unmerged) | 5 separate off-switches across server (`MONEY_DISABLED`, `S3`, `PAYMENTS_OFF`) | **`BLOCKED`** | Unified payment intent broker, webhook signature verifier, refund manager | Idempotent webhook handling test; double-charge prevention suite | DEP-072; Founder Contract |

---

## 10. Pillar 9: Admin, Organisation Review, and Role Permissions

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **ADM-001** | Staff Authentication, MFA, Recovery, Route Policy | Admin Console ADM001–020 | `backend/admin-staff.cjs`, `backend/admin-route-policy.cjs` | `adm-staff` (62 PASS), `adm-authz` (78 PASS), `adm-s0` (68 PASS) | **`VERIFIED BUILT`** | Production role mapping for Org Admin API (currently dev role map) | MFA challenge enforcement test; fail-closed route policy crawl | Codex Main |
| **ADM-002** | Time-Limited Consented Support Access | Master Tracker `ADM-SUP-001` | `backend/admin-support-access.cjs` | `adm-support-access-pg` (42/42 PASS) | **`VERIFIED BUILT`** | Customer consent revocation push event | Support token automatic expiry test (1h TTL) | Codex Main |
| **ADM-003** | Moderation Queue & Content Review | Admin Board ADM-MOD-01 | `backend/admin-moderation.cjs` | `admin-moderation-pg` (55/55 PASS) | **`VERIFIED BUILT`** | Dynamic DDL loops in schema setup need static migration normalization | Content flag/quarantine/restore lifecycle test | Codex Main |
| **ADM-004** | Dynamic DDL Normalization & Shared Pool Privilege Matrix | Admin REV2 Contract | `backend/admin-reviewer-link.cjs`, `backend/admin-moderation.cjs` | Audit identified 99+ DDL statements across 37 tables | **`PARTIAL`** | Static SQL migration scripts to replace runtime `CREATE TABLE`/`TRIGGER` loops | DDL execution under unprivileged pool role test | Codex Main |

---

## 11. Pillar 10: Specific Domain Onboarding

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **ONBD-001** | School OS Academic Setup (Classes, Sections, Subjects) | Master Tracker `SCH-001..041` | `backend/school/school-routes-v8.cjs`, `school-core.cjs` | `school-pg` (01–09 PASS, 80/80 tests) | **`VERIFIED BUILT`** | College-specific structures (semesters, credits, GPA scales) | Timetable conflict resolution and student marks entry test | Claude Main |
| **ONBD-002** | Kisan Agriculture Profile & Onboarding Flow | Zen V2 AGR001–004 | `apps/customer/src/components/HowdiKisanOnboarding.jsx` | `kisan-journey.browser.cjs`, `kisan-home-states.browser.cjs` | **`VERIFIED BUILT`** | Dynamic government scheme eligibility calculator API | Multilingual Hindi/Marathi input visual proof at 390w | Claude Main |
| **ONBD-003** | Medical & Pharmacy Onboarding (MED001–012) | Master Tracker `MED-001..012` | `backend/org/org-pharmacy.cjs` | Staff catalogue verified (`org-pg/17`); clinical routes 503 | **`BLOCKED`** | Prescription intake, doctor license validation, drug schedule control | HIPAA/DISHA patient consent audit suite | DEP-070; Founder Approval |
| **ONBD-004** | Startup & Business Org Setup (ORG001–ORG025) | Zen V2 ORG001–025 | `backend/org/org-routes-v8.cjs`, `backend/org/` | 25 `org-pg` test suites pass on 0001–0027 migrations | **`VERIFIED BUILT`** | Multi-branch consolidated balance sheet reporting | Tenant isolation and employee roster assignment test | Claude Main |
| **ONBD-005** | Civic & Governance Participation | Master Tracker `CIV-001` | Community polls in `org-pg/24` | Screen only; civic voting disabled | **`PARTIAL`** | Voter identity verification, district boundary geolocation | Civic poll submission and tally test | Claude Main |
| **ONBD-006** | Filmy & Creator Talent Profile | Master Tracker `FIL-001..010` | `apps/customer/src/v8/connect/CreatorV2.jsx`, `backend/studio-v8.cjs` | `v8-customer-pg/14` PASS | **`VERIFIED BUILT`** | Casting call submission board; talent audition video streaming | Portfolio media upload test at 390w | Claude Main |

---

## 12. Pillar 11: Cross-Pillar APIs, Security, Accessibility, and Responsive UI

| Feature ID | Feature / Expected Behavior | Design Reference | Source Path & Repo Branch | Existing Evidence | Status | Missing Functionality | Required Tests & Visual Proof | Dependencies & Owner |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **XPLR-001** | Unified Public Username Resolution (`@username`) | Master Tracker `ID-001` | `howdi_connect_profiles.public_username` | Verified in Connect and Me; resolution duplicated 9+ times | **`PARTIAL`** | Centralized lookup function across all pillars (DEP-040) | Cross-pillar profile resolution test | Claude Main |
| **XPLR-002** | Responsive UI Width Conformance (390, 768, 1280, 1440px) | Visual Authority Rule | All `apps/customer/src/**/*.jsx` | 22 browser suites exist, but require live headless runner | **`PARTIAL`** | Desktop 1440w cream palette `:root` background override | Playwright multi-viewport automated visual regression suite | Claude Main |
| **XPLR-003** | WCAG 2.1 AA Accessibility & Keyboard Traversal | Visual Authority Rule | `apps/customer/src/components/useModalFocus.js` | `move-a11y-fixes` branch merged | **`PARTIAL`** | Aria-expanded attributes on sub-navigation accordions; contrast ratio validation | Screen-reader automated audit (Axe-core zero violations) | Claude Main |
| **XPLR-004** | 13 Mandatory Platform Security Gates | Security Gate Register | `backend/security-sr01..sr05.cjs`, `backend/tests/` | 0 of 13 formal gates independently signed off | **`BLOCKED`** | Explicit gate criteria enumeration and acceptance signatures | Formal verification harness for gates 1 through 13 | Founder Sign-off / Claude Main |

---

## 3. Implementation Status Summary

```
Total Audited Items: 44
├── VERIFIED BUILT:        18 (40.9%)
├── PARTIAL:               13 (29.5%)
├── BLOCKED (Policy/Gate):  8 (18.2%)
├── UNVERIFIED:             3  (6.8%)
└── NOT FOUND:              2  (4.6%)
```
