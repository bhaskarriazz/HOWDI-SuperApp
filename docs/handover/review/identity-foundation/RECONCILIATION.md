# Architecture reconciliation — dependency and migration map

Founder batch of 25 Oct 2026 (follows the accepted checkpoint `ea223a2`). This is the **reconciliation and design-review
checkpoint**: nothing below has been migrated, deleted or backfilled. Every consumer reference was read from the code in this
worktree (`S:` = `backend/server.js` line; other paths relative to `backend/`). Nothing was pushed, merged or deployed.

## Status discipline

| Gate | Status |
|---|---|
| ARCHITECTURE | DEFINED — canonical structures named (section 2), per-structure matrices (section 3) |
| IMPLEMENTATION | NOT STARTED for migrations (by direction). Two corrections landed: 0033 policy fix + test (section 6), School S8 test (section 8) |
| RUNTIME VERIFIED | targeted: org-pg 31 (new) 2/2, 19 + 29 + 01 31/31, 10 + 02 with every migration 23/24 (R1 see 6.2), school-pg 08 3/3 |
| SECURITY VERIFIED | NOT — defects in section 6 are open; no independent review |
| ACCESSIBILITY / VISUAL VERIFIED | NOT STARTED — no screens built; inventory only (section 9) |
| FOUNDER APPROVED | NOT GRANTED |
| PRODUCTION READY | NO |

Local SHAs this batch: `35ff6b5` (School S8 test), `1f75346` (0033 + test), plus this document's commit. Tree clean after each.

---

## 1. What is preserved, unchanged

- **School functionality**: `howdi_school_*` tables, `/api/v8/school/*`, roster import, staff/guardian/student invites, guardian links and
  consents, attendance/marks/fees — all untouched. `HOWDI_ORG_ACTIVE_KINDS=school` remains the only switch.
- **Guardian relationships**: both `howdi_school_guardian_links` (0004) and `howdi_guardian_relationships` (0032) keep their rows; no
  cross-write, no backfill.
- **Historical records**: no table is dropped or rewritten. `howdi_v8_account_deletions` kept. Ten retention record classes still pending legal review.
- **Tenant isolation**: every `howdi_org` table stays behind RLS in its own database; org-pg 02 isolation suite passes with every migration applied.
- **Kinds**: 19 catalogued, **store only active by default**; `online_seller, startup, company, enterprise, brand, service_company,
  vehicle_showroom, event_org, school, college, university, coaching_institute, training_institute, ngo, fpo, pharmacy, ambulance_provider, other`
  stay disabled until capabilities and compliance are approved (`org-tenants.cjs:21-23`, read per call).
- **Commerce gate**: `/api/v8/commerce/*` only with `HOWDI_V8_CUSTOMER_PREVIEW=1`, sandbox on, non-production, `_preview` database;
  `commerce_adjustments.money_movement` CHECK `'none'`; no `activate` route for priced entitlements (only free items activate at confirm);
  `HOWDI_ADMIN_MONEY_ENABLED` never set; SR-01 closes legacy Learn payments; SR-02 holds money-vocabulary writes; v8 wallet/transfer stubbed off.
  Known residual exception (pre-existing): SR-02's reviewed list still permits a session-bound debit of the caller's own legacy wallet
  (`security-sr02.cjs:45-46`) — founder decision F10.

## 2. Canonical shared structures (target; no data moved yet)

| Concern | Canonical | Why this one |
|---|---|---|
| Human identity | `users` (one row = one human) + `identity_audit`, `identity_link_requests` | every authenticated request already resolves through `users` (`getSessionUserFromRequest` S:9396) |
| Public name | `howdi_connect_profiles.public_username` | the only store used for handle→user resolution across org, school, works, me-v8, admin |
| Account status | `users.account_status` + `users.is_active` (+ `howdi_users_revoke_sessions` trigger) | the only status the auth path reads (S:9396-9410, `accountMayAct`) |
| Sessions | `user_sessions` (customer), `howdi_admin_sessions` (staff) | `user_device_sessions` is a cosmetic list no auth path reads |
| Personas | `user_personas` + `user_onboarding` (11 personas) | a persona is intent, never a grant |
| Platform capability | `user_roles` → `roles` (deny by default) | the only grant every gate checks (`howdiRequireAppRoleR2`, `isTeacher`, V166C) |
| Organisation | `howdi_org.howdi_org_tenants` (+ `howdi_org_kinds`) | one kernel, RLS, audit chain, review flow |
| Unit | `howdi_org_branches` (+ licences 0032) | branch/campus/store/showroom/service area are one table with `unit_kind` |
| Membership and org role | `howdi_org_memberships` → `howdi_org_role_bundles` | one person, many organisations, many roles |
| Operational permission | `howdi_org_branch_licences`, `howdi_org_member_verifications` | HOWDI-decided, expiring; never by kind or persona |
| Invitation | `howdi_org_invitations` (+ `howdi_org_import_jobs/rows`) | one state machine (pending/accepted/expired/revoked), hashed one-time code, identity or contact target |
| Guardian | `howdi_guardian_relationships` | relationship between two identities, scoped (view/pay/consent), not a school row |
| Context | `howdi_org_active_contexts` + `X-HOWDI-Space` | server-stored, re-checked per request |
| Order / entitlement / adjustment | `commerce_orders`, `commerce_order_items`, `commerce_entitlements`, `commerce_adjustments` (preview) | payer ≠ beneficiary, states as records, money movement forbidden by CHECK |

Explicitly **not** canonical (kept running, to retire or bridge per section 3): `identity_master`, `identity_accounts`, `account_types`,
`users.role`, `users.account_type_id`, `vibe_creator_profiles.public_username`, `user_device_sessions`, `learning_teacher_profiles` as an
identity, `howdi_vendors`/`vendor_profiles` as identities, `howdi_v8_role_apps` as a role store, legacy `invited` membership rows,
`howdi_school_invites`, `howdi_org_event_registrations.status='invited'`, `orders` (UUID) family, v162b/v162d/v163b/v163c islands, three batch sets.

---

## 3. Per-structure matrices

Legend — **Risk**: L low / M medium / H high. **Decision**: the founder decision needed before any migration starts (numbered F1…).

### 3.1 Person classification (three systems + legacy columns)

| Legacy structure | Existing implementation | Proposed canonical replacement | Consumers | Migration risk | Rollback | Decision |
|---|---|---|---|---|---|---|
| `identity_master`, `identity_accounts`, `identity_status_history` | written at both signups and by `PUT /api/admin/users/:id/status` (S:29330); read only by `/api/admin/users*` which no app calls; `POST /api/vendor/auth/register` skips them | `users` + `identity_audit`; admin user list reads `users` directly | S:29071-29277 (admin list/detail/status), signup-flow.cjs:147-151, S:33315-33360 | **L** — write-only layer; risk is only the admin status route and tests (`sr01-closeout-pg`, `signup-pg`) | leave tables in place, stop writing (feature flag in the two signup paths and admin route); re-enable writes to roll back | **F1** freeze writes now and drop later, or keep as a read-only archive |
| `account_types`, `users.account_type_id` (DEFAULT 1) | seeded CUSTOMER/VENDOR/TEACHER; register looks up CUSTOMER; echoed in login/profile responses; nothing filters on it | none — personas + memberships express type | S:33252-33280, signup-flow.cjs:129-139, admin joins S:29069/29148, response echoes (S:33473, 33899…) | **M** — column rides on every `user` object; removing it breaks handlers that read `user.account_type_id` | keep column, stop joining; never drop in this phase | **F2** keep column nullable or drop after a consumer scan |
| `users.role` (always `'customer'`) | duplicate DDL S:1663 / S:57011; echoed in ~12 responses; **no authorisation reads it** | none | response echoes only | **L** | n/a (no behaviour change if left) | F2 |
| `user_roles`/`roles` vs `user_personas` semantics | `PUT /api/onboarding/persona` deletes `user_roles` rows via `user_persona_grants` on primary change (onboarding-personas.cjs:117); `POST /api/me/identity/personas` never grants; `GET /api/my-howdi/roles` self-heals CUSTOMER on a GET (S:60744); boot re-inserts CUSTOMER for all users (S:2299) | one rule: personas never touch `user_roles` except the two verification-free grants (CUSTOMER, LEARNER); GET never writes | HomeAccount.jsx, App.jsx role center, V8Learn, ZenWorkApply, BecomeWorker, admin RoleVerification | **M** — the primary-persona revoke path is the Kisan-correction behaviour the founder approved; changing it needs re-approval | behaviour change behind a flag; revert flag | **F3** confirm the persona↔grant rule, then unify the two persona writers |
| Account status in four places | `users.account_status`+`is_active` (auth), `identity_master`, `identity_accounts`, session tables. account-lifecycle writes `DEACTIVATED`/`DELETION_PENDING` which the admin route (S:29243) and the identity_* CHECKs don't allow; deny-list checks (S:19650, rides-v8.cjs:51) don't cover `DEACTIVATED` (session filter does) | `users.account_status` only, one vocabulary (ACTIVE, SUSPENDED, BLOCKED, DEACTIVATED, DELETION_PENDING, DELETED, INACTIVE), deny-by-default checks | every gate listed in evidence §D; ~20 test fixtures | **H** — touches the auth path; wrong vocabulary = lockout or bypass | staged: (1) widen admin allow-list + CHECKs to the union, (2) convert deny-lists to allow-lists, (3) stop writing identity_* ; each step independently revertible | **F4** approve the single vocabulary (this is a security decision) |
| Public handle duplicated in `vibe_creator_profiles.public_username` | created by CREATOR activation from email/full name (reads non-existent `user.username`), independent uniqueness, no tests | `howdi_connect_profiles.public_username` (Vibes reads it through a view or join) | ~54 Vibes refs in S; App.jsx:888/917 | **M** — collisions between the two stores already possible; HPay handle derives from Connect | add a sync-on-write first (Vibes handle = Connect handle), then switch readers | **F5** confirm Vibes uses the Connect handle |
| `user_device_sessions` | written by `/api/security/sessions*` which no frontend POSTs; read only by one GET; trigger ends them on status change | `user_sessions` (already carries device info for `/api/auth/sessions/me`) | App.jsx:12108/12129 (read only), sr01-closeout-pg | **L** | keep table; point the GET at `user_sessions` | F1 |

### 3.2 Duplicate onboarding flows

| Legacy structure | Existing implementation | Proposed canonical replacement | Consumers | Migration risk | Rollback | Decision |
|---|---|---|---|---|---|---|
| Teacher ×4: `learning_teacher_profiles` + `/api/teacher/*` (≈45 routes S:36002-45352, admin S:35870); `howdi_v8_role_apps` + `/api/v8/roles/teacher/*`; org invitation kind `teacher`; `howdi_org_member_verifications` type `teacher`; (5th) school staff invite role `teacher` | V8 approval never creates the legacy profile; `learn-teach-v8.cjs:243` and `identity-core.cjs:74` require the legacy profile; legacy UUID `id` is the FK behind calendar blocks, live bookings, incidents, compensation | identity: `users`; platform capability: `user_roles` TEACHER via the V8 application; per-institute role: `howdi_org_memberships` (teacher bundle) + member verification; the legacy profile table shrinks to a **profile** (payout/KYC), keyed by `user_id`, still created on V8 approval | no frontend calls `/api/teacher/*`; V8: ZenWorkApply.jsx, V8Learn.jsx, admin RoleVerification.jsx; tests k5b-pg/06, verified-skills-pg, v8-customer-pg/12, learn-e2e/03 | **H** — booking/calendar FKs on the legacy UUID; two admin decision paths can overwrite each other's `role_status` | step 1 (no data change): V8 approval also upserts a legacy profile row APPROVED; step 2: admin legacy decision routes read-only; revert = remove the upsert | **F6** V8 application is the one teacher onboarding; legacy portal routes frozen |
| Worker ×2 sharing `works_worker_applications`/`works_workers` (+ `howdi_v8_worker_app_meta/events`) | two status vocabularies in one table (`new/in_review` vs `draft/submitted/info_requested`); legacy approval → unverified worker, V8 approval → verified worker + WORKER ACTIVE; four alias POST paths S:56626; `howdi_onboarding_drafts` shared with VENDOR | V8 `/api/v8/works/application*` only; legacy aliases return 410 with a pointer | root App.jsx:1995 (aliases), customer App.jsx:2131, BecomeWorker.jsx; tests worker-pg/03, works-worker-hardening, works-worker-me-pg | **M** — rows in `new/in_review` must map to `submitted`; the `st()` mapper already does this on read | aliases behind a flag; data untouched | **F7** retire the legacy worker aliases and admin `PUT /api/admin/works/applications/:id/status` |
| Vendor ×3 (+ unused `howdi_shop_seller_profiles_v162c`) | `howdi_vendor_applications` (user_id) → approval writes `howdi_vendors` (**no user_id**); every seller surface reads `vendor_profiles` which **no production code inserts** (only tests); `HOWDI-VND-` codes generated in both tables can collide; ~30 FKs on `vendor_profiles(id)` incl. `order_items.vendor_profile_id` | the **business is an organisation** (kind `store`/`online_seller`); the person's VENDOR capability stays in `user_roles`; `vendor_profiles` becomes the bridge row created on approval (user_id + tenant public_code), `howdi_vendors` frozen | ZenBizA/B.jsx, VendorStore.jsx, rolesShared.jsx (all `/api/vendor/*`), admin S:56771-56786; tests stage2b-pg/08, vendor-register-phone-binding, security-batch1/2, sr05-pg | **H** — seller activation is broken today (defect D2), and 30 FKs depend on `vendor_profiles.id` | step 1: approval creates the `vendor_profiles` row (additive); step 2: link to an org tenant; both revertible by not creating rows | **F8** confirm "vendor = store organisation + VENDOR capability" and which table is the bridge |
| Rider (`howdi_ride_applications`, `/api/v8/rides/*`) | single flow, no `user_roles`, no persona activation; admin decide/restrict with expiry | keep as is; the ambulance `emergency_driver` capability remains **organisation-scoped and separate** | PartnerScreens.jsx, moveCore.jsx; rides-driver-pg, move-admin-rides-pg | **L** | n/a | none |
| Registration ×2 (`/api/auth/register` email-first, unverified optional phone; `/api/auth/signup/*` phone-first OTP) | register stores an unverified phone that OTP login and contact-hash invitation claims then trust (`org-people.cjs:139-142` trusts `users.phone`) | phone-first signup is canonical; register keeps working but stores phone only as `phone_unverified` (or requires OTP) | customer App.jsx:9707, root App.jsx; HowdiAuthV2.jsx; tests stage2b-pg, sr05-pg, otp4-pg, sr01-closeout-pg, sr03-pg, school e2e | **M** — security-relevant (phone binding), not data-heavy | flag the phone write; revert flag | **F9** decide whether register may accept a phone at all |
| V8 `institute`/`startup` role applications vs org kinds `college/coaching_institute/startup` | two unlinked concepts for the same thing | organisation application (review flow) is canonical; role application for `institute`/`startup` frozen | learn-v8.cjs:21-24; admin RoleVerification.jsx | **L** | hide the two kinds in the role-application UI | F6 |

### 3.3 Order, batch and course structures

| Legacy structure | Existing implementation | Proposed canonical replacement | Consumers | Migration risk | Rollback | Decision |
|---|---|---|---|---|---|---|
| Legacy `orders` (UUID) family: `order_items`, shipments, returns, cancellation events, `payment_transactions`, legacy `commerce_payment_attempts`/`commerce_order_tax_lines`/`commerce_order_resolution_limits` (FK to `orders`, not `commerce_orders`); DDL in 3 places (S:2518/8234/57364); ~14 statuses, no CHECK | live customer orders UI (`/api/orders/*`, ShopOrders.jsx, VendorStore.jsx); real PAID/REFUNDED values | `commerce_orders` as the **record of who paid for whom**; fulfilment stays in the domain table; a mapping table `commerce_order_links (commerce_order_id, legacy_order_id UUID)` rather than a merge | ~97 SELECTs in S; zen-activity-v8, account-lifecycle, me-v8; tests v8-customer-pg 06/07/09, shop-s3-closure-pg, zen-activity-pg, sr02-pg | **H** — key types differ, money semantics (PAID) must not be re-interpreted as settlement; `commerce_*` name already used by legacy tables | link table only; never rewrite legacy rows | **F11** confirm "link, don't merge" and the name clash resolution |
| Org gro/hot/pos/crm/purchase orders (`howdi_org_*`, per tenant, RLS, other database, no FK to `users`) | operational states (picking, served, finalised…); records only | stay where they are; a `commerce_order_items.product_ref` may reference them by public code | orgSales.jsx, orgHospitality.jsx, orgStore.jsx, ShopGrocery.jsx; org-pg 13/15/16/21/23/25 | **H if merged** (breaks isolation) / **L if referenced** | n/a | F11 |
| v162b/v162d shop tables (UUID users, BIGINT orders, no FK; routes retired by `shopV162GuardR2`) and v163b/v163c courses/batches (BIGINT actor into UUID column — broken writes) | islands; admin Dashboard/Disputes read v162d | archive read-only; no replacement | admin Dashboard.jsx:21, Disputes.jsx:30; security-batch1/2, sr02 tests | **L** | n/a | **F12** archive-only or drop after export |
| Entitlements ×2: `learning_course_entitlements` (UNIQUE user+course, ACTIVE/REVOKED, ~25 readers gate lessons/certificates) vs `commerce_entitlements` (8 states, several rows per item) | activating a commerce entitlement grants **no** course access today | commerce entitlement = the canonical **state record**; `learning_course_entitlements` becomes a projection (ACTIVE iff a commerce entitlement for that course is active) maintained by one writer | learn-v8.cjs:64/80/222/262, S:14315/36204/40227/43756/44817; CourseTools.jsx; v8-customer-pg 02/10/11/12 | **H** — two sources of truth for access until the projection exists | projection written alongside, reads unchanged; revert = stop projecting | **F13** confirm commerce entitlement as source of truth for course access |
| Batches ×3: `learning_batches` (UUID, FULL exists), `learning_v8_batches` (BIGINT, BCH codes, no FULL), `howdi_learning_batches_v163c` (broken) — plus school sections (cohorts, not batches) | `transfer_batch` in commerce writes a free-text `to_ref`; no batch table updated | `learning_v8_batches` canonical; `transfer_batch` must move the member row there (capacity/waitlist respected) | App.jsx (legacy batches), CourseTools.jsx; learn-e2e 01/03, v8-customer-pg 11 | **M** | transfer stays record-only until the join is wired | **F14** confirm v8 batches canonical; legacy batch routes frozen |
| Courses ×2 (`learning_courses` + `howdi_teacher_courses_v163b`) | v8 Learn already reuses `learning_courses` | `learning_courses` | as above | **L** | n/a | F12 |

### 3.4 Legacy invitations and guardian links

| Legacy structure | Existing implementation | Proposed canonical replacement | Consumers | Migration risk | Rollback | Decision |
|---|---|---|---|---|---|---|
| (a) membership rows with `status='invited'` (0016): `POST /api/v8/org/members`, `GET /api/v8/org/invitations`, `/accept`, `/decline`; `myInvitations`/`respondInvitation` in org-membership.cjs | the membership exists before acceptance; owner guards in `addMembership` | `howdi_org_invitations` (pending → accepted creates the membership) | org.jsx ORG008, orgBatch16.jsx; org-pg 02/10/19, adm-services-pg, v8-customer-pg/03 | **M** — UI reads `status='invited'` rows; two inboxes for one person today; 0031 had broken this path (fixed by 0033) | dual-write period: `POST /members` creates a shared invitation **and** keeps the legacy row until the UI moves; revert = stop dual-write | **F15** approve the dual-write/cut-over plan and the single inbox |
| (b) school invites `howdi_school_invites` (6-char INV-, BYTEA hashes `howdi.school.invite.v1|…`, FKs student_id/link_id, consents) with `addMembershipDirect` | claim creates membership + link activation + consents in one transaction; **claim does not compare the contact hash** (D3); `addMembershipDirect` bypasses owner guards and reactivates suspended members (D4) | `howdi_org_invitations` kind student/guardian/teacher with `payload.student_ref`; school keeps `link_id` and consents by reacting to the accepted invitation | schoolApi.js, SchoolScreens/Tools/More.jsx; school-pg 02/05/06/07/08/09/e2e | **H** — hash schemes incompatible (cannot convert without raw phones), code formats differ, three rows per claim | no migration of open invites: new invites use the shared table from a date; old ones expire naturally | **F16** approve "new school invites on the shared table from cut-over date; old ones expire"; fix D3/D4 first |
| (c) event invites (`howdi_org_event_registrations.status='invited'`) | invite + respond in org-events.cjs | leave as a **registration**, not a membership invitation (different concept) | connectEvents.jsx; org-pg 22 | **L** | n/a | none |
| Guardian: `howdi_school_guardian_links` (per school, student-scoped, BYTEA contact hash, consents) vs `howdi_guardian_relationships` (identity↔identity, scopes, `verified_method`) — no column links them | relation sets and hash formats differ; status vocabularies match | relationship is canonical for identity-level facts (who may pay/see); the school link keeps school consents and points at the relationship (`relationship_id` nullable FK, to be added) | school-people.cjs, school-academics.cjs:384, school-structure.cjs:193, schoolApi.js; org-domains.cjs, commerce-foundation.cjs:68 | **M** — claimed school links can be backfilled into relationships only where both identities are known (guardian_user_id not NULL) | additive FK column; backfill is idempotent and reversible by NULLing | **F17** approve adding `relationship_id` and backfilling claimed links |
| Student roster import ×2 (`howdi_school_import_jobs` 0004 vs `howdi_org_import_jobs` 0031) | both produce invitations (different tables) | `howdi_org_import_jobs` with `kind: student`; school import stays until F16 | SchoolTools.jsx | **M** | n/a | F16 |

---

## 4. Domain flows inside the shared architecture (no separate identity systems)

| Flow | Identity | Organisation | Role / membership | Operational permission | Status |
|---|---|---|---|---|---|
| Medical / Pharmacy | `users` | kind `pharmacy` (regulated, disabled) | pharmacist bundle | branch `drug_licence*` + member `pharmacist` verification; profile publish needs verified branch | foundation built; no dispensing commerce |
| School | `users` | kind `school` (active per deployment) | 0004 bundles | n/a | preserved as is |
| Institute (college/coaching/training) | `users` | kinds in families education/institute (disabled) | teacher/student/guardian shared bundles | member `teacher` verification | foundation |
| Showroom | `users` | `vehicle_showroom` (disabled) | sales bundle | `dealer_authorisation` licence, `vehicle_sales` capability | foundation |
| Vendor | `users` + VENDOR capability | `store` / `online_seller` | owner/staff bundles | KYC stays in the profile table (F8) | activation gap D2 |
| Worker | `users` + WORKER capability | none (platform) | n/a | works application decision | two flows (F7) |
| Rider | `users` | none (platform) | n/a | rides application decision + expiry | single flow |
| Ambulance | `users` | `ambulance_provider` (regulated, disabled) | driver/medical bundles | `ambulance_permit` + `vehicle_fitness` licences; `emergency_driver`/`emergency_medical` capabilities; eligibility rule; 108 fallback | foundation; no dispatch |

No flow above has, or will get, its own `users`-like table.

---

## 5. Identity-link review workflow (design; not built)

Purpose: decide an `identity_link_requests` row (`ILR-…`, matched on phone or e-mail, `pending → approved | rejected | withdrawn`)
without ever auto-merging, using the same independence and declaration controls as organisation review and reviewer-identity linking.

| Element | Rule (mirrors existing control) |
|---|---|
| Who may review | HOWDI staff holding a new permission `identity.link.review` (granted by `staff.grant`; grant audited like `org.reviewer_identity.approve`) |
| Who may approve | a **different** staff member holding `identity.link.review` **and** `identity.link.approve` (approver ≠ reviewer, approver ≠ either account's verified staff identity, approver ≠ person who verified either staff identity — same three-way test as `admin-reviewer-link.cjs:175-178`) |
| Conflict of interest | versioned declaration (`coi-2026-10` text, `no_conflict: true`) required on approve / reject; recorded in the same transaction as the decision via the existing `review.declared` pattern; never on refused, failed or replayed decisions |
| Evidence shown | both accounts' masked contact, handles, creation dates, persona lists, membership counts, last sign-in; **never** raw phone/e-mail or internal ids |
| Fresh verification | before approval the requester re-verifies the matched contact (OTP purpose `identity_link`) within 15 minutes; no bypass |
| Effect of approval | **link, not merge**: a `identity_links (primary_user_id, linked_user_id, approved_by, approved_at)` row; the linked account's sessions are revoked; its memberships and personas are listed under the primary identity view with `via_link`; data rows keep their original `user_id`. Merge of rows is a separate, later founder decision |
| Cooling | 7 calendar days after a rejection before the same pair may be requested again; a released link may not be re-requested for 7 days (same constant pattern as `RELINK_COOLING_DAYS`) |
| Audit | `identity_audit` actions `LINK_REVIEW_STARTED`, `LINK_APPROVED`, `LINK_REJECTED`, `LINK_RELEASED` with actor staff code and declaration version; admin audit allowlist entries |
| Screen | admin app `IdentityLinks.jsx` next to `ReviewerIdentities.jsx`, same layout family — **FOUNDER VISUAL APPROVAL PENDING** |
| Tests required | approver = reviewer refused; approver = verifier refused; missing declaration refused (400 `COI_DECLARATION_REQUIRED`); declaration not recorded on refused decision; replay no duplicate; cooling enforced; linked sessions revoked; no raw contact in responses |

Decision needed: **F18** approve the permission names, the link-not-merge effect, and the cooling period.

---

## 6. Defects found during reconciliation

| # | Defect | Where | Severity | Action |
|---|---|---|---|---|
| D1 | 0031 dropped the 0016 branch of `tenants_select_invitee`: legacy `invited` members could not see the inviting organisation; older inbox dark | `migrations/0031:115-120` | High (functional regression introduced in the previous batch) | **Fixed** by `0033_org_invitee_tenant_policy_fix` (policy only) + `tests/org-pg/31-invitations-coexist.test.cjs` pinning the full migration chain. DB probe before fix: invitee saw 0 tenant rows; after: suite 2/2, legacy 19-membership 3/3 |
| D2 | Vendor activation gap: approval writes `howdi_vendors` (no `user_id`); seller screens read `vendor_profiles`, which nothing in production inserts | S:56775, S:9891, ZenBizA/B.jsx | High (feature) | proposal in 3.2 (F8); not changed |
| D3 | School invite claim never compares `contact_hash` with the claimant's verified phone — holding the code is enough | `school/school-people.cjs:319-332` | High (security) | targeted fix proposed: compare `C.contactHash(phone)` when the invite carries one; needs founder go-ahead because it changes a live School behaviour |
| D4 | `addMembershipDirect` (school) and `respondInvitation` (org-people, mine) upsert `status='active'` and so **reactivate suspended** memberships; school version also bypasses owner guards | `school-people.cjs:487-498`, `org/org-people.cjs:157-158` | Medium (security) | proposed: `WHERE status = 'invited'` / insert-only unless the existing row is `ended` and the inviter holds `members.manage`; org-people change is in the foundation code and can be made in the next batch |
| D5 | Account-status vocabulary mismatch (`DEACTIVATED`/`DELETION_PENDING` rejected by admin route and identity_* CHECKs; deny-list checks) | account-lifecycle.cjs:220, S:29243, S:19650, rides-v8.cjs:51 | Medium | F4 |
| D6 | V8 teacher approval does not create the legacy profile that `learn-teach-v8.cjs:243` requires → approved V8 teachers cannot teach | learn-v8.cjs:346 | Medium | F6 step 1 |
| D7 | `me-v8.cjs:41` compares a lower-cased handle against `public_username` without `LOWER()` while the index is on `LOWER()` → mixed-case handles don't resolve there | me-v8.cjs:41 | Low | one-line fix; left for the stabilisation phase |
| D8 | org-pg 10-screens R1 fails when **every** migration is applied: the store role list is now `owner, manager, catalog, packing, delivery, sales, front_desk, kitchen, employee, finance, support, reviewer, auditor` (module bundles from 0009–0012 plus the shared people bundles from 0030) against an expected five | tests/org-pg/10-screens.test.cjs R1 | Low (test expectation) | founder decision F19: are the shared people bundles meant to be offered to a plain store? If yes, update the test; if not, 0030 should not copy them to `store` |
| D9 | Register-path accounts carry an unverified phone that contact-hash claims trust | S:33160, org-people.cjs:139-142 | Medium (security) | F9 |
| D10 | `vibe_creator_profiles` handle created from a non-existent `user.username`; collisions with Connect handles possible | S:14779 | Low | F5 |

---

## 7. Migration principles for the next phase (when approved)

1. Additive first (new column / link table / dual-write), reads switched second, writes frozen third, drops never in this programme.
2. Each step is its own numbered migration with an exact down script; preview databases only until founder sign-off.
3. No backfill that needs raw phone numbers or e-mails (incompatible hash schemes); let open invitations expire instead.
4. Isolation suites (org-pg 02, school-pg 06) run with the **full** migration chain for every step (the 31-invitations-coexist pattern).
5. Status vocabularies are unified before any status-bearing row moves.

---

## 8. School IST/UTC test failure (S8.2, S8.3) — separate finding

- **Cause**: `tests/school-pg/08-homework-reports.test.cjs` computed one `TODAY` on the IST calendar and used it for both homework due date and attendance date. Production uses two clocks: homework lateness and fee overdue use the IST day (`school-reports.cjs:10 istDay`), while the attendance future-date guard uses the server's UTC day (`school-academics.cjs:551 today()`). Between 00:00 and 05:30 IST the IST date is one day ahead of UTC, the attendance POST was refused as "future", and the two report tests then saw 0 attendance rows. Reproduced at 01:45 IST on `ea223a2` (S8.2 expected 1 got 0; S8.3 expected 2 got 0).
- **Correction applied (test only, `35ff6b5`)**: attendance is marked on `TODAY_UTC` (the clock the guard uses), homework stays on the IST day (the clock lateness uses). Result at 01:50 IST: 3/3. Production date semantics unchanged.
- **Separate observation for the founder (not changed)**: the module itself mixes IST and UTC days (`school-academics.cjs` and `school-structure.cjs:177` UTC; `school-reports.cjs` IST; the customer app uses `istDay.mjs`). A teacher in India cannot mark today's attendance between midnight and 05:30 IST. Unifying on the IST day is a one-constant change (`today()` → IST) but it **is** a production semantics change — decision **F20**.

---

## 9. Domain-screen inventory (Zen V2; nothing built; every row FOUNDER VISUAL APPROVAL PENDING)

Approved frames reused where they exist (CA01–CA09, CAD1, Organisation Review, Reviewer Identities layout family). Proposed screens are
composed from Atlas titles with the Zen V2 kit (`apps/customer/src/v8/zen/ZenKit.jsx`, `zen-kit.css`) and carry the label
“ZEN V2 CONSISTENT — NEW PROPOSAL / FOUNDER VISUAL APPROVAL PENDING”.

| ID (proposed) | Screen | App / zone | Backend it would call (exists) | Nearest approved frame | Status |
|---|---|---|---|---|---|
| ID01 | Context switcher (Personal / organisation / branch) | customer, home shell | `GET/POST /api/v8/org/contexts` | HomeAccount | PENDING |
| ID02 | My identity (personas, memberships, devices, audit) | customer, home/account | `GET /api/me/identity` | HomeAccount / HomeSettings | PENDING |
| ID03 | Add a persona (same identity) | customer, roles | `POST /api/me/identity/personas` | ZenRoles | PENDING |
| ID04 | Duplicate account check + link request | customer, account | `/api/me/identity/duplicates/check`, `/link-requests` | HowdiAuthV2 states | PENDING |
| ID05 | Invitations inbox and claim by code | customer, home | `GET /api/v8/org/invites`, `/respond` (and legacy `/invitations` until F15) | orgBatch16 ORG001 | PENDING |
| ID06 | Guardian relationships (propose, respond, scopes, end) | customer, learn | `/api/v8/org/guardians*` | CA07 guardian | PENDING |
| ORG-P1 | People: employees list, add, update | customer, org zone | `/api/v8/org/people/employees*` | ORG008 members | PENDING |
| ORG-P2 | Bulk import (employees / students): upload, validate, per-row outcomes, apply | customer, org zone | `/api/v8/org/people/imports*` | School roster import proposal | PENDING |
| ORG-P3 | Licences and operational state per branch | customer, org zone | `/api/v8/org/domains/licences`, `/domains/state` | ORG settings | PENDING |
| ORG-P4 | Member capability verification requests | customer, org zone | `/api/v8/org/domains/members/verifications` | ORG008 | PENDING |
| ORG-P5 | Public business profile editor | customer, org zone | `/api/v8/org/domains/profile` | ShopStore | PENDING |
| ADM-1 | Licence and member-verification decisions | admin | `/api/admin/v1/org/tenants/{code}/licences/{LIC}/decide`, `/members/verifications/decide`, `/verification/expiry-sweep` | OrgReview | PENDING |
| ADM-2 | Identity-link review (section 5) | admin | to be built | ReviewerIdentities | PENDING (design only) |
| ADM-3 | Vendor / worker / rides application queues (no admin UI exists today) | admin | existing admin APIs | RoleVerification | PENDING |
| MOVE-E1 | Emergency / ambulance customer flow with 108 fallback | customer, move | `emergencyEligibility` (no dispatch) | RiderScreens | PENDING — not started; needs F21 |

Existing screens that will change shape when F15/F16 land (no change now): org.jsx ORG008, orgBatch16.jsx, SchoolTools.jsx (invites), schoolApi.js.

---

## 10. Founder decisions needed (consolidated)

F1 identity_* layer: freeze writes / archive · F2 `users.role`, `account_type_id` · F3 persona↔grant rule · **F4 single account-status vocabulary (security)** ·
F5 Vibes handle = Connect handle · **F6 V8 teacher application canonical; legacy portal frozen** · F7 retire legacy worker aliases ·
**F8 vendor = store organisation + VENDOR capability; bridge table** · **F9 phone on `/api/auth/register`** · F10 SR-02 own-wallet debit exception ·
F11 orders: link, don't merge · F12 archive v162/v163 islands · F13 commerce entitlement as source of truth for course access ·
F14 v8 batches canonical · **F15 invitation dual-write and single inbox** · **F16 school invites on the shared table from a date; fix D3/D4 first** ·
F17 `relationship_id` on school guardian links + backfill · F18 identity-link review permissions, link-not-merge, cooling ·
F19 shared bundles offered to plain stores? · F20 School day clock (IST) · F21 emergency flow scope.

Stop point reached: reconciliation and design-review checkpoint. No migration of legacy data will start without the decisions above.
