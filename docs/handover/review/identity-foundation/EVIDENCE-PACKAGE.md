# Shared Identity, Account Creation, Membership & Organisation Foundation — evidence package

Founder batch of 24 Oct 2026. Stop condition reached: the common foundation is implemented and evidenced; no deep role-specific
feature work was started. All work is local; nothing was pushed, merged or deployed.

## Status discipline (independent statuses; none inferred from another)

| Gate | Status | Basis |
|---|---|---|
| ARCHITECTURE | DEFINED | this document, sections 1–23 |
| IMPLEMENTATION | BUILT | commits below |
| RUNTIME VERIFIED | VERIFIED (targeted) | org-pg 29/30, v8-customer-pg 16, identity-restore (live backend), persona suites |
| SECURITY VERIFIED | PARTIAL | RLS, isolation, no-id-leak and migration-privilege scans pass; no independent security review yet |
| ACCESSIBILITY VERIFIED | NOT APPLICABLE / NOT STARTED | this batch added no customer screens; existing screens unchanged |
| VISUAL VERIFIED | NOT STARTED | no new screens; missing domain screens are FOUNDER VISUAL APPROVAL PENDING (section 24) |
| FOUNDER APPROVED | NOT GRANTED | awaiting founder review of this package |
| PRODUCTION READY | NO | preview-gated features, unresolved founder decisions, no production migration run |

## Exact local SHAs and tree
- `ff464b5` Shared identity foundation A–I (identity view, persona catalogue, org kinds, contexts, invitations, employees, bulk import, offboarding)
- `333326c` Domain foundations J–P (guardian relationships, teacher linking, licences and operational verification, member capabilities, ambulance eligibility)
- `8abc6a9` Commerce foundation Q–S (payer/beneficiary, entitlement states, cancellation/refund/transfer/replacement as records)
- `e7cfb4a` Identity view under RLS; cross-device restore and session lifecycle test
- Working tree: clean of tracked changes after `e7cfb4a` (untracked handover artefacts from earlier batches remain untracked, as before).

---

## 1. Identity schema (existing; reconciled, not replaced)
- One human = one `users` row (`id`, `identity_uuid`, `phone` UNIQUE, `email` UNIQUE, `password_hash` nullable, `password_enabled`, `account_status`, `is_active`). Side tables from the earlier identity work (`identity_master`, `identity_accounts`, `account_types`, `user_roles`) are unchanged.
- Public handle: `howdi_connect_profiles.public_username` (unique, case-insensitive). All new APIs name people by `@handle` only; internal ids never leave the server (every new test runs the no-leak scan).
- Optional password (unchanged rule): skip ⇒ `password_enabled = false`, `password_hash = NULL`, CHECK `users_passwordless_consistent`. No hidden password.
- New: `identity_audit` (append-only, trigger-enforced), `identity_link_requests` (duplicate-identity link requests; never merged automatically).
- Google sign-in: **not implemented on the server** (UI shows "Not connected yet"). Unchanged in this batch.

## 2. Persona schema
- `user_personas (user_id, persona, status)` widened to 11 personas: PERSONAL, STUDENT, GUARDIAN, TEACHER, CREATOR, KISAN, WORKER, SELLER, RIDER, EMPLOYEE, ORGANISATION. Staff types (Manager, Finance staff, Support staff) are organisation memberships or HOWDI staff accounts, never personas.
- Rule kept from the Kisan work: selecting a persona grants nothing privileged. Only PERSONAL→CUSTOMER and STUDENT→LEARNER (verification-free) grant, and only as the primary persona. KISAN stays a profile on the Customer base capability (unchanged; `kisan-grant`/`kisan-security` suites green).
- `POST /api/me/identity/personas` adds a persona to the SAME identity (no new identity), records `PERSONA_ADDED` in `identity_audit`, and returns the domain flow that gives the capability (`next`).

## 3. Organisation schema (one kernel)
- `howdi_org.howdi_org_tenants.kind` now references the catalogue `howdi_org.howdi_org_kinds` (19 kinds, 7 families): store, online_seller, startup, company, enterprise, brand, service_company, vehicle_showroom, event_org (business); school, college, university (education); coaching_institute, training_institute (institute); ngo, fpo (nonprofit); pharmacy (health, regulated); ambulance_provider (mobility, regulated); other.
- Each kind has `unit_label` (Store / Branch / Showroom / Campus / Centre / Pharmacy branch / Service area) and `regulated`.
- Role bundles exist for every kind (copied from the family template) plus shared people bundles (employee, finance, support, reviewer, auditor; teacher/student/guardian for education and institutes; pharmacist; ambulance driver and medical staff; showroom sales).
- Activation stays gated per deployment by `HOWDI_ORG_ACTIVE_KINDS` (store only by default). The catalogue switches nothing on. The review flow (details, representative, verified contact, evidence, four checks, approve / correction / reject, reviewer independence, declaration) is reused unchanged.

## 4. Branch schema
- `howdi_org_branches` gains `unit_kind` (branch, campus, store, showroom, centre, service_area, pharmacy_branch, office), address fields and `verification_status` (not_required, pending, verified, expired, suspended, revoked). Departments stay in `howdi_org_departments`. No branch is a separate organisation.
- `howdi_org_branch_licences`: per-branch licences with public `LIC-` codes, hashed numbers (the number stays only in the evidence document), issuer, validity, HOWDI-decided status. The organisation can never set its own operational state (admin-scope policies added in 0032).

## 5. Membership schema
- Unchanged kernel table `howdi_org_memberships (tenant_id, user_id, bundle_id, status invited/active/suspended/ended)`, bundle must match the organisation kind (trigger), unique per (tenant, user, bundle): one person, many roles, many organisations.
- `howdi_org_employees` gains `employee_code`, `designation`, `manager_user_id`, `work_type`, `ended_on`.
- `howdi_org_member_verifications`: verified, expiring capability records (pharmacist, emergency_driver, emergency_medical, vehicle_sales, teacher) per member per organisation. A role never implies the capability.

## 6. Invitation schema
- `howdi_org_invitations`: one table for employee / teacher / student / guardian / member / partner; states pending / accepted / expired / revoked; target = an existing identity (`user_id`, linked at creation when the handle / phone / e-mail is known) or a contact hash matched at claim; one-time claim code stored as a hash only; one open invitation per person+role per organisation; `import_ref` ties rows to bulk jobs; `payload` carries non-sensitive role details.
- RLS: the organisation sees its own; the invitee sees those addressed to them; a contact-based one resolves only by its claim code. The invitee may see the inviting organisation's name / kind / code only (policy `tenants_select_invitee`).

## 7. Permission architecture
- Unchanged: backend authoritative, deny by default. Platform capabilities in `user_roles`; organisation capabilities through role bundles → capabilities, checked per request by `resolveSpace` (`ctx.can`); HOWDI staff through `howdi_staff_grants` (`verification.review`, `org.admin`, `audit.read`, `staff.grant`, `org.reviewer_identity.approve`).
- New rule layer: operational permission = verified, unexpired record (branch licence / member capability), decided by a HOWDI supervisor, never by the organisation, never by kind or persona.

## 8. Context-switching architecture
- `GET /api/v8/org/contexts`: personal + one context per active membership of an active organisation (with unit label). `POST /api/v8/org/contexts { organisation, branch? }` stores the choice server-side (`howdi_org_active_contexts`, RLS: own row only); refused for non-members.
- Every organisation request still re-checks membership and capabilities (`resolveSpace`); the stored context stands in for a missing `X-HOWDI-Space` header, the header wins when present. Suspension / ending a membership clears the stored context. No data crosses contexts (test C1, R12).

## 9. Account-creation matrix
| Account type | Path | Identity | Capability comes from |
|---|---|---|---|
| Personal | signup (phone OTP, optional password, handle, persona) | shared | CUSTOMER base |
| Student / Learner | persona STUDENT | shared | LEARNER (verification-free) |
| Parent / Guardian | persona GUARDIAN + guardian relationship | shared | the active relationship's scopes |
| Teacher | persona TEACHER + teacher application; institute invitation (kind teacher) | shared | review / per-institute verification |
| Creator | persona CREATOR; Role Center instant | shared | CREATOR (instant, unchanged) |
| Kisan | persona KISAN + profile | shared | Customer base (unchanged) |
| Worker | persona WORKER + works application | shared | WORKER after review (unchanged) |
| Seller / Vendor | persona SELLER + vendor application | shared | VENDOR after approval (unchanged); the business = organisation kind store / online_seller |
| Rider | persona RIDER + rides application (preview) | shared | approved application (unchanged) |
| Employee / Manager / Finance / Support staff | organisation invitation or bulk import → membership with the role bundle | shared | bundle capabilities |
| Organisation Owner | organisation application → review → activation → owner membership | shared | owner bundle |
| School, College, Institute, Startup, Company, NGO, FPO, Store, Online seller, Showroom, Pharmacy, Event org, Brand, Enterprise, Service company, Ambulance provider | one organisation kernel, catalogued kind | n/a (organisation) | memberships + verification |
- Routes: `GET /api/me/identity`, `GET/POST /api/me/identity/personas`, `POST /api/me/identity/duplicates/check`, `GET/POST /api/me/identity/link-requests`, `GET /api/v8/org/kinds`.

## 10–11. Employee provisioning and bulk employee flow
- Add employee: `POST /api/v8/org/people/employees { handle | phone | email, designation, employee_code, branch, work_type, joining_date }` → invitation (existing identity linked; otherwise matched at claim). Acceptance creates the membership (employee bundle) and the employee record. `POST .../employees/update` sets employee id, designation, manager (must be a member), branch, department, work type.
- Bulk: `POST /api/v8/org/people/imports { kind: employee, rows[], idempotency_key }` → `validate` → `apply`. Per-row outcomes: valid, invalid, duplicate, existing_user, conflict, success, failed, partial completion row by row, idempotent create and apply, wrong organisation and unauthorised importer refused, audited (`import.created/validated/applied`). Apply creates pending invitations only, never active accounts.

## 12–13. Student provisioning and bulk student flow
- Same invitation table and import jobs with `kind: student` (student id, admission number, name, class, section, course, batch, guardian contact). Claim → identity verification by contact → membership (student bundle). A school's roster import (0004) remains for school-specific records; both link to the one identity, never a duplicate human.

## 14. Guardian relationship model
- `howdi_guardian_relationships`: guardian ↔ learner identities, relation, `status` proposed/active/withdrawn/rejected, `proposed_by`, `scopes` (view, pay, consent), consent by the other side; many-to-many; RLS to the two parties (and the proposing organisation). Routes `GET/POST /api/v8/org/guardians`, `/respond`, `/end`. Guardian permission comes from the relationship, never from payment (test J1).

## 15. Teacher model
- One identity, many institutes: invitation kind teacher → membership per institute; per-institute capability verification (`teacher`) requested by the institute, decided by HOWDI (test K1).

## 16. Vendor / store model
- Unchanged legacy vendor application → VENDOR (PENDING until verification). The business is an organisation of kind store / online_seller with branches, staff memberships (shared employee bundle plus catalog / packing / delivery) and the existing store module. SELLER persona grants nothing (test L1).

## 17. Showroom model
- Kind vehicle_showroom; showroom branches; `dealer_authorisation` licence per branch; sales staff membership; public profile separate from licences (test M1). Vehicle catalogue and enquiries: not in this batch (foundation only).

## 18. Medical / pharmacy onboarding model
- Kind pharmacy (regulated). Organisation approval ≠ operation: each pharmacy branch needs a verified `drug_licence*`; expiry takes it out of operation; the profile cannot publish before (test N1). Pharmacist capability per member. The existing non-dispensing pharmacy module (0013) is unchanged; no prescription commerce exists.

## 19. Rider model
- Unchanged preview rides application (driver + vehicle documents, admin decision, nine checks); no role, no persona-based activation. Persona RIDER only records intent.

## 20. Ambulance provider model
- Kind ambulance_provider (regulated): service-area branches with `ambulance_permit` + `vehicle_fitness`; member capabilities emergency_driver / emergency_medical; eligibility rule = active provider + operational branch + ≥1 verified driver; medical categories (ALS, ICU, neonatal) only with verified medical staff; a normal rider is never eligible; explicit 108 fallback text (test P1). Dispatch, ETA and tracking: not in this batch.

## 21. Payer / beneficiary model
- `commerce_orders (payer_user_id)` → `commerce_order_items (beneficiary_user_id)`; buying for another person requires an active guardian relationship with scope `pay` (read under the payer's RLS scope); a beneficiary sees only their own items; a stranger sees nothing (test 16).

## 22. Course / entitlement model
- `commerce_entitlements` per item and beneficiary with states pending_activation, active, paused, transferred, cancelled, completed, partially_refunded, fully_refunded and a transition table; activation basis free / recorded_payment / admin_confirmed / transfer; append-only `commerce_entitlement_events`. A course is never a field on the profile.

## 23. Cancellation / refund model
- `commerce_adjustments` (cancel, refund_full, refund_partial, transfer_batch, transfer_course, replacement) with reason codes; `money_movement = 'none'` enforced by CHECK; the gated settlement step is named (`finance.refund.initiate`, admin money policy, disabled). Transfer / replacement end the old entitlement and start a new active one. The order stays valid (test 16: child 1 continues, child 2 cancelled, child 3 moved batch).

## 24. Lifecycle integration matrix
| State | Backend answer | Customer app (shared `useLifecycle` / `writeStatusView`, unchanged) |
|---|---|---|
| loading / slow / offline / timeout / request failed / unconfirmed write / retry / recovery | network layer (unchanged) | existing shared lifecycle handles all; new endpoints return the same `{status, code, message}` envelope |
| auth expired | 401 | existing |
| permission denied | 403 NOT_ALLOWED / NOT_A_MEMBER / FORBIDDEN | existing |
| empty | 200 with empty arrays | existing |
- No new one-off error system was created. **No new customer screens were built in this batch** (section 26).

## 25. Cross-device persistence evidence
- `tests/onboarding-persona-pg/identity-restore.cjs` on the live backend: personas, Kisan profile, organisation membership, employee record and active context restore on a new device (second real session) and after logout/login; the old token is refused; logout-all revokes every device; suspension and offboarding leave the identity intact; audit present. **20/20.**

## 26. Tenant isolation evidence
- RLS on every new table (FORCE, owner included); org-pg 29 (contexts never leak another organisation; invitations and import jobs invisible to other organisations, even their owners) and 30 (capability verification per organisation) pass; no-id-leak scan on every response in both files.

## 27. Audit coverage
- Organisation chain (hash-chained, append-only): invitation.created/accepted/declined/revoked, membership.created (via invitation), membership.status_changed, membership.offboarded, employee.updated, import.created/validated/applied, licence.submitted/decided, verification.member_requested/decided, profile.updated, plus the existing tenant/review events. All new events are in the admin audit allowlist (no personal data; subjects resolved to handles).
- Identity: `identity_audit` (persona added, duplicate check, link requested). Commerce: `commerce_entitlement_events`.
- Not yet audited here: account creation itself (existing signup audit unchanged), role assignment in legacy `user_roles` (unchanged).

## 28. Backfill / migration risks
- 0030 changes the `kind` CHECK to a foreign key; the down migration refuses while any tenant uses a new kind. Existing store / school tenants are untouched.
- 0031 and 0032 add tables and policies only; 0032 adds admin read/update policies on `howdi_org_branches` (0007 had tenant-only policies), which widens HOWDI admin visibility of branches by design.
- Commerce tables are created only in `_preview` databases (gate); no production schema change.
- Existing school guardian links (0004) are not migrated into the new relationship table (left as is; see decisions).

## 29. Existing implementation reused
- Organisation kernel (tenants, memberships, bundles, RLS, audit, review flow, reviewer independence), HR branches/departments/employees (0007), school roster import pattern, OTP delivery, persona module, Kisan profile, Learn/Me v8 preview gate, admin route policy and authorisation.

## 30. Duplicate architecture found (not removed in this batch)
1. Three classification systems for a person: `user_personas`/`user_onboarding`, `user_roles`/`roles`, `account_types`/`identity_accounts` (+ legacy `users.role`, `account_type_id`).
2. Account status in four places: `users.account_status`+`is_active`, `identity_master`, `identity_accounts`, two session tables.
3. Teacher onboarding twice (`learning_teacher_profiles` + `/api/teacher/*` vs `howdi_v8_role_apps` + `/api/v8/roles/teacher/*`); worker onboarding twice; vendor data in three tables with four alias routes; two public-handle stores; `users`/`vendor_profiles`/`works_workers`/`learning_teacher_profiles` DDL repeated in server.js; two registration paths (`/api/auth/register` email-first vs `/api/auth/signup/*` phone-first).
4. Three order structures (legacy `orders`, Shop v162b, org gro/hot/pos), three learning batch sets, duplicate course tables.
5. Three invitation mechanisms (org `invited` membership rows, school invites, event invites) — the shared invitation table is now the fourth; the other three were left running (migration is a decision).
6. School `addMembershipDirect` bypasses the owner guards of `addMembership`.

## 31. Remaining founder decisions
1. Which of the duplicate structures in section 30 to retire first, and in what order (each needs its own reviewed migration).
2. Whether the school's roster/guardian/invite tables migrate onto the shared invitation and guardian-relationship tables (they coexist today).
3. The legal licence list per regulated kind (`REQUIRED_LICENCES` holds a foundation list: pharmacy drug_licence; ambulance permit + vehicle fitness; showroom dealer authorisation) — not asserted complete.
4. Switching on kinds per deployment (`HOWDI_ORG_ACTIVE_KINDS`) and the review capacity that implies.
5. E-mail invitation delivery channel (recorded, not sent today) and Google sign-in (absent).
6. Who may act on `identity_link_requests` (an admin review screen does not exist yet).
7. Priced entitlement activation: the payment-recording step and its gate (today: free items activate; priced ones wait).
8. Visuals for the domain screens (section 32).
9. School suite S8.2/S8.3: a test "today" that straddles the IST/UTC midnight boundary fails on the committed code too (not introduced here); fix the test or the day rule.

## 32. FOUNDER VISUAL APPROVAL PENDING (no screens built; candidates composed from Atlas titles when scheduled)
- Context switcher (Personal / organisation / branch), Add persona, Guardian relationships, Invitations inbox and claim, Organisation people (employees, invitations, bulk import), Licences and operational state, Member capability verification, Public business profile, Reviewer identities (built earlier, pending approval), Emergency / ambulance customer flow (not started).

## 33. Test results (targeted; no full regression this batch by direction)
| Suite | Result |
|---|---|
| org-pg 29-people-foundation | 11/11 |
| org-pg 30-domain-foundations | 8/8 |
| org-pg 28-reviewer-independence, 07-regression (G3 wiring count), 01-migrations-privileges | 18/18, 1/1, 17/17 |
| org-pg full (after A–I) | 196 pass / 5 skipped / 0 fail |
| v8-customer-pg 16-commerce-foundation | 22/22; 01 and 07 gate suites unchanged; whole v8 runner 16/16 suites |
| onboarding-persona-pg identity-restore (live) | 20/20 |
| onboarding-persona-pg run / kisan-grant / kisan-security / sessions / password-add | 21, 16, 19, 18, 15 — all pass |
| adm-routes-pg / adm-authz-pg | 48/48, 78/78 |
| school-pg | 45/47 (S8.2, S8.3 fail on committed code: IST/UTC day boundary in the test) |
