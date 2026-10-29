# HOWDI integrated founder demo — evidence (29 Oct 2026)

Branch `integration/batch-c-candidate-20261021`. Journeys were run against the backend at commit `588eba9` and the Admin screen check at `93c198b`
(the commits between them change only `apps/admin/src/screens/StaffRoles.jsx`, its source test and documentation). Local commits only; nothing pushed,
merged, deployed or paid. Every person, phone number, school and organisation below is fictional.

## Environment (reproducible)

* PostgreSQL 16 created by the repository's own harness `backend/tests/school-pg/harness/pg-up.sh` (no safety check bypassed): three restricted roles
  (`howdi_org_owner` NOLOGIN, `howdi_migrator`, `howdi_app`), a `howdi_main` role for the legacy tables, one database `howdi_demo_preview`,
  Organisation OS migrations 0001–0033 applied by `howdi_migrator`. Port 54342.
* `backend/server.js` started by `demo-up.sh` (kept with the evidence archive) as `howdi_main` — not a superuser — with `HOWDI_ORG_DATABASE_URL`
  on the `howdi_app` role, `HOWDI_ORG_ACTIVE_KINDS=school`, the preview sandbox switches, `HOWDI_OTP_DELIVERY=test-file`, COD only, no payment
  provider. 1,001 tables created on first boot.
* Journeys: `journeys.cjs` (real HTTP, codes read from the server's test-file OTP log, state checked in PostgreSQL after every change).
  Result file `journeys-ntyx9.json`: **212 checks, 212 passed**, of which 3 are founder holds answering as designed, 13 are endpoint-only
  (a route answering, no state change proven), 3 are operator steps (below).
* Admin screen: `admin-ui-check.cjs` (Playwright, Chromium) — 17 checks passed, screenshots at 390/768/1280/1440.

## Completed end-to-end journeys (state verified in the database)

| Journey | What completed |
|---|---|
| Customer | signup start in the `+91 98xxx xxxxx` form → code from the test-file log → verify → complete → session → public @handle → logout → old session refused → password login with the `+91` form (ID-PHONE-01) → own orders and security history. Stored phone is the national number. |
| Admin | first Founder seeded by operator bootstrap (invited, non-money catalogue; shared login refused) → activation with the one-time token → password → authenticator enrolment → staff session identifies the individual → catalogue → `operations` refused at platform level (`ORG_REQUIRED`) → Founder invites a platform operator, an approver and a probe super_admin with **explicit** permissions (S2.2) → each activates and enrols → operator cannot mint a Founder → suspension ends the live session at once and blocks sign-in → reactivation → audit trail carries individual actors → money route refused for the Founder (`MONEY_DISABLED`). |
| Vendor | customer submits the vendor application → operator (vendors.review) sees and approves it → vendor profile created active (the VENDOR role stays PENDING until vendor activation) → vendor identity from the customer session → product created `published` → own product list → public catalogue shows it. No orders (held). |
| Shop | catalogue, products and cart-validate answer; **pricing quote and order creation are refused by the Shop S3 closure (`SHOP_FEATURE_DISABLED`), by design**. Not a demo of checkout. |
| Connect | post → appears in another member's feed with opaque refs → follow by ref → DM started by @handle → message sent and read by the other side → a third person refused → public group created, joined, posted in. |
| Spark | conversation opened → two turns with context kept → 4-turn history in order → another person cannot read it. |
| Move | operator opens the Auto class (all five pilot checks) → driver drafts the application, uploads six documents, submits → operator sees the queue and the evidence (audited) → decision refused until the staff login is linked to a HOWDI account (`STAFF_IDENTITY_REQUIRED`) → operator link (operator step) → approval → driver available → **instant ride: quote → booking → timed offer → accept → mutual consent → PIN → start → complete → cash recorded (sandbox `paid`, no money)** → history; scheduled ride: quote → booking → accept → consent → PIN → start refused outside the 15-minute window (`TOO_EARLY`). |
| Work | worker onboarding submitted → operator approves → worker record → service, mapping, KYC/skill verified, account active, online → customer books → worker accepts the offer → customer sees it accepted → work order row. |
| Learn | teacher application → submit → workspace refused before approval → operator (roles.review) approves → workspace opens → free course with two lessons published → learner opens, enrols, completes both lessons → certificate issued → listed for the learner → teacher sees the learner. |
| School | two members with @handles → kinds show `school` available → contact code → application with full registration details → evidence of authority → reviewer independence: Founder records the operator's verified identity, operator proves control of its HOWDI account with a code, an independent approver approves the link → `applied → under_verification → approved` (conflict-of-interest declaration, reviewer checks) `→ provisioned → handed_over → active` through Admin API v1 → applicant is Owner of the Space → role catalogue → owner invites @principal → principal accepts → members by @handle only → School OS overview → academic year 2027-28 created and activated → Class 6, section 6-A, Mathematics → audit trail. |

## Operator steps (no API by design; recorded as such)

1. First Founder: seeded directly as `invited` with the non-money catalogue grants, then activated through the normal activation route. There is no shared login.
2. Rides staff identity: `howdi_ride_staff_identity` links the operations staff login to its HOWDI account; keyed on the session-derived actor (see finding F-3).
3. Persistent data: the operator restricted test drivers from earlier runs through `POST /api/admin/v8/rides/applications/:code/restrict` (audited), and the driver declined stale instant offers through `POST /api/v8/rides/:code/decline`.

## Findings from the demo (not blockers for the demo itself)

* **F-1 Learn certificate lookup is owner-only.** `GET /api/v8/learn/certificates/:code` answers only for the certificate's owner (anonymous 401, another signed-in person 404), although the learner-facing copy says "Share or verify it any time". A public verification route does not exist yet. Owner: Claude (Learn), founder decision on public verification.
* **F-2 Vendor role after approval.** Approving a vendor application creates the vendor profile active and lets the vendor work, but the `VENDOR` row in `user_roles` stays `PENDING` until the separate vendor-activation step. Confirm this is intended. Owner: Claude.
* **F-3 Rides staff identity link.** No API creates `howdi_ride_staff_identity`; the link is keyed on the session-derived actor, so a new staff session needs a new link (already noted as a probe in `move-admin-rides-pg`). Founder decision on a sanctioned operator procedure. Owner: Claude (Admin).
* **F-4 Instant-ride matching with persistent test data.** Stale `requested` instant rides from earlier runs are offered first to any newly available driver; harmless in a sandbox, but a demo database should be reset between rehearsals or stale requests cancelled by their customers.

## Holds unchanged

Shop S3 closure (every write under `/api/orders`), SHOP-SEC-02 / Shop S2, HPay `MONEY_DISABLED`, last-Founder continuity, F19, F22, deployment. Stored phone numbers created through ID-PHONE-01 are not repaired (ID-PHONE-01-DATA). The Vibes reconcile-orders 500 (VIBES-RECON-01) is untouched.
