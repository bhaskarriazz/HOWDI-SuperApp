# Shared backend infrastructure — map (HEAD 11b1f46)

Read-only recon of `backend/`. All paths are relative to `backend/`. `server.js` is a 61,792-line monolith; the `*.cjs` modules
are wired from it at `server.js:9713-9717` (admin) and `server.js:21431-21571` (V8 modules, Organisation OS, School OS).
Two database pools exist: the legacy `pool` (public schema, `CREATE TABLE IF NOT EXISTS` at boot) and `orgPool`
(`HOWDI_ORG_DATABASE_URL`, schema `howdi_org`, versioned migrations only — `server.js:21562`).

---

## 1. Identity & sessions

**Owner:** `server.js` (no module). `users` table `server.js:1612-1627` (id BIGSERIAL, full_name, email UNIQUE, phone UNIQUE,
password_hash, role, is_active, howdi_id UNIQUE, identity_uuid UUID, master_id, account_type_id, account_status VARCHAR(50)
DEFAULT 'ACTIVE'). Allowed statuses `PENDING|ACTIVE|SUSPENDED|BLOCKED|INACTIVE|DELETED` (CHECK at `server.js:2168`, normaliser
`server.js:1652-1659`, admin change route `server.js:28964-29041` — `normalizeAccountStatus`).

**Customer session:** `user_sessions` `server.js:2307-2320` (UUID id, session_token UNIQUE, device/browser/ip, is_active,
expires_at NOT NULL default +30 days — migration block `server.js:2323-2330`, revoked_at, revoked_reason).
`getSessionUserFromRequest(req)` `server.js:9279-9295`: Bearer token → `SELECT u.* FROM user_sessions s JOIN users u … WHERE
session_token=$1 AND is_active AND expires_at>NOW()`, bumps `last_seen_at`. **It does NOT check `account_status` or
`is_active`** — each consumer re-checks:
- `requireCustomerSessionV152X` `server.js:19489-19493` (rejects SUSPENDED/BLOCKED/DELETED);
- `ridesHelpers.viewer` `server.js:21455-21461` and `works-v8-support.cjs:81-87` `viewer()` (require `ACTIVE`);
- `orgViewer` `server.js:21563` passes `{id}` through with **no status check** (Organisation OS/School OS trust membership only);
- `connect-home-k5a` / search use SQL fragment `ACTIVE_USER` (`global-search-k5b.cjs:27`).
Also `user_device_sessions` `server.js:3558-3573` (a second, UI-facing device list, not the auth token store) and
`user_account_activity` / `user_security_events` (`server.js:3544`, `2293`).

**Auth code paths** (all in `server.js`, all password/OTP — **no Google or OAuth code path exists**; the only "google" hit is a
UA sniff at `server.js:9130`): `/api/auth/register` `:32740`, `/api/auth/login` `:33428` (email|phone|username + password),
`/api/auth/otp/request` `:33656` and `/api/auth/otp/verify` `:33721` (table `auth_otp_codes` `:2340`),
`/api/auth/change-password` `:33125`, `/api/auth/sessions/me` `:33269`, `/api/auth/security-history/me` `:33385`.
**Revocation:** `/api/auth/logout` `:33306` (`is_active=FALSE, revoked_at=NOW(), revoked_reason='LOGOUT'`),
`/api/auth/logout-all-devices` `:33333`, per-session revoke `:33222`, admin revoke from Learn & Earn Security Center `:43367`.

**Public @handle:** lives on `howdi_connect_profiles.public_username` (table `server.js:6430`, unique lower index `:7153`),
NOT on `users`. Resolution is duplicated at least 9 times:
- `k5eResolveUsername` `server.js:9534-9539` (Connect);
- `createProfileHandleResolver` / `createProfileHandleLookup` `org/org-routes-v8.cjs:265-284` (ids→`@handle` map, handle→id) —
  injected into org routes, org admin API and `school/school-routes-v8.cjs:createHandleResolver` (`server.js:21564-21570`);
- `handleOf` copies: `me-v8.cjs:40-41` (+`uidOf`), `rides-v8.cjs:45`, `sports-v8.cjs:56`, `studio-v8.cjs:56`,
  `works-v8.cjs:165` (returns `'someone'` fallback), `customer-safety.cjs:19` (format check only);
- a parallel handle namespace `vibe_creator_profiles.public_username` (`server.js:14605, 18350, 23280`) resolved separately;
  `works-v8-support.cjs:43-56` `authorCols` COALESCEs both.
Opaque user references for Connect (`K5E_REF_*`, Feistel-permuted ids) `server.js:9311-9345`; `howdi_v8_refs2` public codes
(`BKG-/ORD-/CRS-…`) `works-v8-support.cjs:139-155, 192`.

**/api/v8/me/* family** — `me-v8.cjs` (`createMeV8`, wired `server.js:21541-21544`; gate `v8-customer-gate.cjs:34-35, 58-61`):
- `GET|PATCH /api/v8/me/profile` `me-v8.cjs:106-115` (writes `users.full_name`, `howdi_connect_profiles.headline/about`).
- `GET|POST|DELETE /api/v8/me/deletion` `:117-141` — table `howdi_v8_account_deletions` `:32` (status pending|cancelled,
  `scheduled_for = NOW()+30 days`, GRACE_DAYS `:18`). Blockers = open Shop orders/sales; confirm by typing own @handle.
  **No executor exists**: nothing else references `howdi_v8_account_deletions` (grep), no `setInterval` touches it.
  Route is **closed** by gate (`ME_FEATURE_DISABLED`, `v8-customer-gate.cjs:35,60`).
- `GET /api/v8/me/export` `:143-156` — JSON of profile, addresses, Shop orders, reviews, wishlist, `howdi_v8_ledger`, rewards,
  size, roles. **Closed** by gate.
- `/api/v8/me/family[/invite|respond|remove|leave]` `:158-216` — `howdi_v8_families`, `howdi_v8_family_members` `:33-34`
  (max 6, relations list `:20`). Open in preview.
- `GET|PUT|DELETE /api/v8/me/size` `:218-234` — `howdi_v8_size_profiles` `:35`, consent required. Open in preview.
- `/api/v8/me/rewards[/redeem|/seller-setting]` `:236-266` — `howdi_v8_rewards` `:36` (kind EARN|REDEEM|REVERSE, points,
  reference, funded_by howdi|seller, expires 1y, available after 7d), `howdi_v8_vendor_reward_settings` `:38`; redeem credits
  `howdi_v8_wallets` + `howdi_v8_ledger` `:253-255`. **Closed** by gate; `wallet()` is always null in this preview
  (`v8-customer-support.cjs:24`) so redeem would 503 `PAYMENT_PROVIDER_REQUIRED` anyway.
- Admin reported-reviews queue `:271-297` (`/api/admin/v8/reviews/reports`) — **not routed** (`v8-customer-gate.cjs:28`).

**Admin session** (separate identity): `howdi_admin_sessions` `server.js:2365-2378` (username, token_hash, staff_id,
auth_method shared|staff, mfa_verified_at — columns added `admin-staff.cjs:60-62`), `getAdminSessionFromRequest`
`server.js:9695-9712` (header `x-howdi-admin-token`; staff sessions need active staff + MFA; shared sessions die when
`HOWDI_ADMIN_REQUIRE_STAFF=1`).

---

## 2. Organisation tenancy & roles

**Owner:** `org/org-db.cjs`, `org/org-tenants.cjs`, migrations `0001-0003`.

- `createOrgDb(pool)` `org/org-db.cjs:31-59` → `asUser(userId, fn)`, `asTenant({tenantId,userId}, fn)`, `asAdmin(admin, fn)`.
  Every call is one transaction; `setScope` `:16-29` runs `set_config('howdi_org.scope|tenant_id|user_id|admin', …, true)`
  (transaction-local). `createReadiness` `:62-96` refuses (503 `ORG_NOT_READY`) unless runtime role is non-superuser,
  non-BYPASSRLS, no CREATEDB/CREATEROLE/REPLICATION, owns nothing, RLS forced on the 3 core tables, capabilities seeded.
- RLS functions `migrations/0002_org_rls.up.sql:15-26` — `ctx_scope()`, `ctx_tenant()`, `ctx_user()`, `ctx_is_admin()`; policies
  per table (tenants `:33-44`, memberships `:47-58`, audit append-only `:61-70+`). Each later migration adds RLS to its tables
  (e.g. `0023:9-13`).
- Schema `0001_org_core.up.sql`: `howdi_org_tenants` `:6-17` (public_code `ORG-XXXXXX`, kind store|school|college|startup|other,
  status 11-state lifecycle), `howdi_org_capabilities` `:21-24`, `howdi_org_role_bundles` `:26-32` (tenant_kind, code, label),
  `howdi_org_bundle_capabilities` `:34-38`, `howdi_org_memberships` `:40-52` (invited|active|suspended|ended; UNIQUE
  tenant,user,bundle), `howdi_org_audit_events` `:55-73`. Trigger enforces bundle kind = tenant kind `:76-92`.
- `org/org-tenants.cjs`: `TRANSITIONS` `:17-29`, `REASON_CODES` (no free text) `:37-48`, `createTenantApplication` `:64-85`,
  `listSpaces` `:88-96`, **`resolveSpace(db,userId,code)`** `:100-116` → `{tenantId, code, kind, userId, bundles, can(cap)}` —
  this is the tenant context every org/school module receives (header `X-HOWDI-Space: ORG-XXXXXX`, re-checked each request,
  `org/org-routes-v8.cjs:17-20`). `listMembers` `:119`, `addMembership` `:130-148` (emits `ORG_INVITE`), `setMembershipStatus`
  `:150-169`, `transitionTenant` `:172-219` (admin; idempotency key stored in audit detail, handover creates owner membership),
  `listRoles` `:223-239`, `listAudit` `:243-255` (re-verifies chain).
- Membership self-service (invitations accept/decline, join requests) `org/org-membership.cjs` (+ `0016 howdi_org_join_requests`).
- Active kinds gate: `HOWDI_ORG_ACTIVE_KINDS` (`org-tenants.cjs:11-13`), store always on.

**Capability catalogue (grep `INSERT INTO howdi_org.howdi_org_capabilities`):**
| migration | capabilities | new role bundles |
|---|---|---|
| `0003_org_seed.up.sql:4` | members.view, members.manage, audit.view | store: owner, manager, catalog, packing, delivery (`:9-14`) |
| `0004_school_core.up.sql:279` | school.structure, roster.import, guardian.link, attendance.mark/.view, homework.manage/.view, notice.draft/.publish, marks.enter/.review/.approve/.publish, fees.view/.record, admission.view/.decide, child.view, self.view | school: owner(Correspondent), principal, school_admin, hod, teacher, accountant, guardian, student (`:300-308`) |
| `0007_org_structure_hr.up.sql:80` | structure.view/.manage, hr.view/.manage, self.work | — |
| `0008_org_store_ops.up.sql:87` | stock.view, stock.manage | — |
| `0009_org_pos.up.sql:60` | pos.view, pos.sell, pos.manage, pos.approve | — |
| `0010_org_crm.up.sql:59` | crm.view, crm.sell, crm.manage | store: sales (`:63`) |
| `0011_org_grocery.up.sql:59` | gro.view, gro.manage, gro.order, gro.pick, gro.deliver | — |
| `0012_org_hospitality.up.sql:78` | hot.view, hot.front, hot.kitchen, hot.manage | store: front_desk, kitchen (`:83`) |
| `0013_org_pharmacy.up.sql:28` | pharm.view, pharm.manage | — |
| `0014_org_website.up.sql:40` | web.view, web.edit | — |
| `0015_org_hr_workflows.up.sql:72` | hr.recruit, hr.roster, hr.docs, hr.review | — |
| `0020_org_events_community.up.sql:4-9` | events.view, events.manage, community.post, community.moderate, community.manage (students/guardians excluded `:10-16`) | — |
| `0027_org_housekeeper_roomcharge.up.sql:2` | hot.housekeep | store: housekeeper (`:3`) |
Total 50 capability codes. `0026_org_operations` adds no capability (reuses structure.*, stock.*, hr.*).

**Admin v1 org API:** `org/org-admin-api-v1.cjs` base `/api/admin/v1/org` (`:21-23`): `GET /health/contract`,
`GET /applications`, `GET /tenants/{code}`, `POST /tenants/{code}/transitions` (Idempotency-Key, reason_code), `GET
/tenants/{code}/audit`. Roles `org_reviewer|org_supervisor|org_auditor` come only from `devAdminRoles()` `:33-60`
(`HOWDI_ORG_ADMIN_DEV=1`, identities must start `test.`) — **no production role mapping exists**. Platform route policy also
requires `org.admin` (`admin-route-policy.cjs:34`).

**Consumers:** every `org/org-*.cjs` and `school/*.cjs` module (`org/org-routes-v8.cjs:24-56` MODS table; `school/school-routes-v8.cjs`),
`admin-authz.cjs:60-68` `validateOrg()` reads `howdi_org_tenants.status` via `orgPool` for org-scoped staff grants.

---

## 3. Permissions for platform staff

**Owner:** `admin-authz.cjs`, `admin-staff.cjs`, `admin-route-policy.cjs`, `admin-support-access.cjs`.

- **Actions catalogue** `admin-authz.cjs:15-40` (`CATALOG`): ~70 actions with `risk standard|sensitive|money`, `checker`
  (maker/checker pairs: `ops.config.change.*`, `subscriptions.change.*`, `finance.refund.*`, `finance.payout.*`), `global_only`
  (`staff.invite.founder`, `staff.manage.founder`, `staff.grant.global`, `moderation.*`). Money actions `:37-39`
  (`finance.refund.*`, `finance.payout.*`, `hpay.manage`, `settlement.run`). Role templates `:44-51` (founder, super_admin,
  operations, support, finance, reviewer); non-global roles are bound to ONE organisation at invite.
- **Grants:** `howdi_staff_grants` `:72-76` (staff_id, action, organization_id NULL=platform, revoked_at); `can(session, action,
  {organizationId})` `:86-103` — default deny, no cache, `MONEY_DISABLED` unless `HOWDI_ADMIN_MONEY_ENABLED=1` (`:52`, nothing sets
  it), shared (non-staff) sessions only pass `SHARED_BOOTSTRAP` actions until `HOWDI_ADMIN_REQUIRE_STAFF=1`. Org scope validated
  against `howdi_org_tenants.status='active'` via orgPool (`:60-68`), fail closed. Maker/checker `howdi_admin_approvals` `:77-83`,
  `propose/decide` `:127-149` (self-approval refused, payload hash, 24h TTL).
- **Staff identity** `admin-staff.cjs`: `howdi_staff` `:44-52` (STF- code, scrypt password, AES-GCM-sealed TOTP secret, status
  invited|active|suspended|revoked, never deleted — trigger `:54-55`), `howdi_staff_pending` `:56`, `howdi_staff_audit` append-only
  `:58-61`, `howdi_staff_recovery_codes` `:66-67`. Routes `/api/admin/staff/*`, `/api/admin/authz/*` (`handle` `:300-306`).
  Actor string `staffActor()` `:38` (`staff:STF-…#sess8`).
- **Route policy** `admin-route-policy.cjs:11-61` `RULES` → `classify(method, path)` `:62-69` returns
  `self | money | action{action, readAction, staffOnly} | unclassified`. Money families `:15-25` (hpay, payments, payouts,
  settlements, refunds, escrow, wallet, ledger, v165c/finance, Vibe admin commerce). `staffOnly` families `:27-32, 48` (boosts,
  subscriptions, smartview, moderation, support-access). Enforcement `admin-staff.cjs:routeGate` `:311-345`: unclassified → 403
  `UNCLASSIFIED_ROUTE`; money non-read → 403 `MONEY_DISABLED` for everyone; money read needs `finance.read`; every org id found in
  query or JSON body (depth ≤6) must be individually authorised `:326-343`; shared sessions pass non-staffOnly classified routes
  until enforcement. Invoked from `server.js:9738`, `21258`, `21350`, `21390`, `21663`, `61026` (`req.adminSession`).
- **Admin security audit:** `auditAdminSecurity` `server.js:9718-9723` → `howdi_admin_security_audit` `server.js:2381-2392`.
- **Support access ("view as", never impersonation)** `admin-support-access.cjs`: `howdi_support_access` `:21-25` (code SAC-,
  user_id, staff_id, case_ref, reason, scopes ⊂ {profile, ride_trips}, state requested|granted|declined|revoked|ended|expired,
  5-60 min), `howdi_support_access_events` append-only `:26-29`. Staff routes `/api/admin/support-access*` `:50+` (staff session
  only, `support.access.request`); customer routes `/api/v8/support-access*` `:92+` (customer approves scopes/duration, can revoke).
  `viewData` `:39-48` masks email/phone and reads `howdi_rides` only.

---

## 4. Notifications

There are **at least six independent in-app notification stores** and three write paths; the Home screen stitches them together.

| store | DDL | writer | reader |
|---|---|---|---|
| `user_notifications` (UUID id, notification_type, icon, title, message, is_read) | `server.js:2800-2811` (re-declared `:3108`, `:3514` with different columns) | `notify-gate.cjs:22`; legacy `server.js:30762, 51889, 52742, 52807` | `GET /api/communications/user/me` `server.js:51097-51106`; `/api/notifications/:id` `:51856` (legacy numeric path), `/api/notifications/summary/:id` `:53402` |
| `customer_notifications` (action_label/path, reference_type/id, read_at) | `server.js:3747-3761` | `server.js:51206` (POST /api/notifications) | **`GET /api/notifications/me`** `server.js:51171-51186` |
| `howdi_v8_notifications` (kind, title, body, route, actor_user_id, read_at) | `works-v8-support.cjs:198` (preview only) | `notify()` `works-v8-support.cjs:172-180` (dedupe: same unread kind+route+actor is refreshed) | `GET /api/v8/works/notifications` `works-v8.cjs:407-413` (kind LIKE 'WORKS\_%' only) |
| `howdi_connect_notifications` (notification_type, entity_type/id, message) | `server.js:8021-8031` | Connect handlers in server.js | `GET /api/connect/notifications` `server.js:50250`, unread-count `:50260`, read `:50265-50274`; list SQL `:9228`, `:9271-9277` |
| `howdi_ride_notices` (ref, message) | `rides-v8.sql:17` | `notice()` `rides-v8.cjs:47` | embedded in `GET /api/v8/rides/me` payload `rides-v8.cjs:208` (`notices:`) |
| `works_notifications` / `howdi_works_notifications` (legacy Works) | `server.js:13342`, `:58109` | legacy Works | `/api/works/customer/notifications` `:27728`, `/api/worker/works/notifications` `:28132` |
| also: `vibe_engagement_notifications` `:14543`, `vibe_creator_commerce_notifications` `:18927`, `commerce_document_notifications` `:20555`, `howdi_shop_seller_notifications_v162c` `:58818`, `howdi_learning_notifications_v163a` `:59132`, `howdi_unified_notifications_v165a` `:60076` (UUID user_id — a 7th "unified" attempt, unused by V8). |

**Write paths:**
1. `notify-gate.cjs` `createNotifyGate({pool, notify})` `:8-28` — THE intended shared door. Checks `user_notification_preferences`
   (`server.js:2815-2830`: orders/offers/wallet/rewards/messages/account/email/push/sms/quiet hours) with mapping
   `GROCERY_* → orders_enabled`, everything else → `account_enabled` (`:9-10`); writes `user_notifications` (type `orders|account`,
   emoji icon by kind prefix `:11`, dedupe on unread same title) then best-effort `howdi_v8_notifications`. In-app only.
   Wired `server.js:21531`; consumers: `sports-v8`, `studio-v8`, `learn-v8` (`:21533-21537`), and Organisation OS via
   `org/org-notify.cjs` `setNotifier` (`:21532`).
2. `org/org-notify.cjs` `NT.emit(list)` `:9-16` — dedupes `userId|kind|route`, best effort, after commit. Callers:
   `org-tenants.cjs:146` (ORG_INVITE), `org-membership.cjs:92` (ORG_JOIN), `org-events.cjs:86,103,127,246,256`
   (EVENT_INVITE/CHANGED/CANCELLED/SEAT), `org-community.cjs:132,183` (ORG_COMMENT, VOLUNTEER_CANCELLED),
   `org-grocery.cjs:269,283,345` (GROCERY_ORDER), `org-ops.cjs:141` (HR_EXPENSE). School modules emit **nothing**.
3. `works-v8-support.notify` directly (bypassing the gate): `works-v8.cjs` (WORKS_* kinds), `works-v8-onboarding.cjs`
   (WORKER_APP_*), `me-v8.cjs` (REWARD_EARNED, ACCOUNT_DELETION*, FAMILY_*, REVIEW_HIDDEN — wired with raw `v8CustomerSupport.notify`
   `server.js:21542`, so **me-v8 ignores preferences**).

**Kinds in use** (grep): ORG_INVITE, ORG_JOIN, ORG_COMMENT, EVENT_INVITE/CHANGED/CANCELLED/SEAT, VOLUNTEER_CANCELLED, GROCERY_ORDER,
HR_EXPENSE, LEARN_ENROLLED/COMPLETED/CERTIFICATE, ROLE_APP_SUBMITTED/INFO/APPROVED/REJECTED, STUDIO_REQUEST(_REPLY),
SPORTS_RESULT_CONFIRMED/DISPUTED (sports builds kind strings), WORKS_JOB_OFFER/ACCEPTED/DECLINED/CONFIRMED/EN_ROUTE/ARRIVED/
STARTED/COMPLETED/CANCELLED/EXPIRED/RESCHEDULE(_D/_DECLINED)/MESSAGE/ISSUE/PAID/PIN_LOCKED/REVIEW, WORKER_APP_*, REWARD_EARNED,
ACCOUNT_DELETION(_CANCELLED), FAMILY_INVITE/JOINED/DECLINED/REMOVED/LEFT/CLOSED, REVIEW_HIDDEN. No central enum.

**UI:** `apps/customer/src/v8/zen/home/HomeMain.jsx:140` fans out to five endpoints (`/api/notifications/me`,
`/api/communications/user/me`, `/api/works/customer/notifications`, `/api/connect/notifications`, `/api/v8/works/notifications`) and
merges client-side; mark-all hits four endpoints `:152`. Rides notices and org notices-through-gate reach Home via
`/api/communications/user/me` (user_notifications) — not via `/api/notifications/me`.

---

## 5. Audit

**Primary shared chain:** `org/org-audit.cjs` `appendAudit(q, ev)` `:42-70` — per-tenant advisory lock, `seq` +1,
`content_hash = SHA256("howdi_org.audit.v1\n"+canonical JSON)`, `hash = SHA256(prev_hash||content_hash)`; `verifyChain` `:73-92`,
`chainHead` `:95-99`. Table `howdi_org_audit_events` `0001:55-73` (actor_kind member|howdi_admin|system, action regex
`^[a-z]+(\.[a-z_]+)+$`, subject_type/ref, detail JSONB, idempotency index), append-only trigger `0002:66+`. Consumers: every
`org/*.cjs` (local `audit()` wrappers e.g. `org-store.cjs:12`), `school/*.cjs` (students pseudonymised `school-core.cjs:42-44`),
`org-admin-api-v1.cjs` (admin reads are themselves audited). Member view `listAudit` `org-tenants.cjs:243-255`.

**Other audit-like tables (each its own shape, none hash-chained):**
- Platform admin: `howdi_admin_security_audit` `server.js:2381-2392` (`auditAdminSecurity` `:9718`); `howdi_staff_audit`
  `admin-staff.cjs:58-61` (append-only trigger); `howdi_admin_audit_v165c` `server.js:60506-60511` (UUID admin_user_id,
  before/after JSON — v165 Express-shim era); `howdi_support_access_events` `admin-support-access.cjs:26-29`;
  `howdi_moderation_events` `admin-moderation.cjs:39-40` (append-only); `howdi_admin_approvals` (maker/checker record).
- Customer: `user_account_activity` `server.js:3544`, `user_security_events` `:2293`, `identity_status_history`.
- Move: `howdi_ride_events` `rides-v8.sql:16` (ref, actor, action, detail JSONB) — written by `event()` in `rides-v8.cjs`.
- Works V8: `howdi_v8_works_events` `works-v8.cjs:65`, `howdi_v8_works_release_log` `:63` (PII release), `howdi_v8_worker_app_events`,
  `howdi_v8_role_app_events` (learn-v8), legacy `works_job_journey_events`, `works_offer_events`, `howdi_works_sla_events`.
- Sports/Studio: `howdi_sports_events` `sports-v8.cjs:51`, `howdi_studio_events` `studio-v8.cjs:53` (actor_user_id, action, …).
- Connect: `howdi_connect_space_moderation_log` `server.js:6973`, `howdi_connect_trust_events`, `howdi_connect_article_history`.
  The "connect k5e audit" (`tests/connect-k5e-audit.test.cjs`) is a **test-time route inventory**, not a table.
- School: no own table — uses `howdi_org_audit_events` through `appendAudit` (4 call sites in `school/*.cjs`).
- Commerce/HPay/Vibe: ~90 further `*_events` / `*_audit*` tables (full list from grep in recon notes; e.g. `hpay_audit_logs`,
  `vibe_platform_audit_events`, `howdi_security_route_audit_v166c`, `learning_governance_events`).

---

## 6. Media / file storage

**Confirmed:** `.gitignore:5` lists `backend/private_uploads/`; `git ls-files backend/private_uploads` returns nothing; `git
check-ignore -v` matches. Local dirs present: `learning_evidence`, `studio_media`, `teacher_demo_videos`, `worker_applications`.
`backend/data/` is also ignored (`.gitignore:4`) and holds `v8/`, `vendor_kyc_private`, `vendor_product_media_public`,
`vibe_media_public`.

All storage is **local filesystem, base64 data-URL uploads, no object store, no retention job**:

| area | dir | writer | read / access check |
|---|---|---|---|
| Works V8 KYC + selfie | `DATA_DIR/v8-private` (`works-v8-support.cjs:121`) | `savePrivate` `:122-126` (magic-byte sniff `:109-114`, 5 MB images / 20 MB video `:100`) | `readPrivate` `:127-130`; admin only, audited `works-v8-onboarding.cjs:171-176` (`V8_WORKER_APP_DOCUMENT_VIEW`); `deletePrivate` `:131` |
| Works V8 public media | `DATA_DIR/v8` (`:95`) `saveMedia` → URL `/api/v8/media/{name}` `:118` | — | **no `/api/v8/media/` route exists in server.js** (grep empty) — only `savePrivate` is used on this baseline |
| Studio | `private_uploads/studio_media` (`studio-v8.cjs:25`), MIME list `:21` | `POST /studio/media` | owner-only `GET /studio/media/{MED}/file` `:176` (`Cache-Control: private, no-store`), remove `:181` unlinks file |
| Learn evidence (V8) | `private_uploads/learning_evidence` (`learn-teach-v8.cjs:24`, MIME `:25`) | `POST /courses/{CRS}/work` | teacher of that course `GET /api/v8/learn/teach/work/file?ref=` `:229-233` |
| Learn evidence (legacy) | same dir, `server.js:13758-13779` (`saveLearningEvidenceFile`, 8 MB) | legacy Learn & Earn | `learningEvidencePath` `:13775` |
| Teacher demo video | `private_uploads/teacher_demo_videos` `server.js:13756, 13780-13792` (7 MB) | `POST /api/teacher/profile/demo-video` `:35658` | admin learn-earn routes |
| Legacy worker applications | `private_uploads/worker_applications` `server.js:13754, 13888, 13953` | legacy onboarding | admin `/api/admin/works/applications` `:56303` |
| Vendor KYC | `data/vendor_kyc_private` `server.js:13794-13808` (3 MB) | vendor KYC submit | admin |
| Vendor product media (public) | `data/vendor_product_media_public` `:13820` | `POST /api/vendor/product-media` `:30431` | served `GET /media/vendor-products/*` `:27240` |
| Vibe media (public) | `data/vibe_media_public/<user>/` `:14208-14242` | Vibe upload `:23664` | served `/media/vibes/*` `:14232` (path-traversal guard `:14241-14242`) |
| Connect avatars / space covers | **inline in DB**: `howdi_connect_profiles.avatar_data` / `profile_image` `server.js:7023,7030`, `howdi_connect_social_spaces.avatar_data, cover_data` `:47966`; `mediaUrl()` accepts ≤16 KB data URLs (`works-v8-support.cjs:24-31`, `connect-home-k5a.cjs:53-59`) | | |
| School notes | **text only** (`howdi_school_notes.body VARCHAR(4000)`, `0024:10-15`) — no attachments | | |
| Org community/events | text only; no media columns in `0020`/`0025` | | |

Retention: none anywhere (only explicit delete on remove/decision). Size caps differ per area (3/5/7/8/20 MB).

---

## 7. Scheduling / time slots (independent models — listed, not merged)

| model | table(s) | shape | routes / functions |
|---|---|---|---|
| Grocery delivery/pickup slots | `howdi_org_gro_slots` `0011:15-18` | per branch: `day DATE, starts_at TIME, ends_at TIME, mode delivery|pickup, capacity 1-1000, status open|closed` | `org-grocery.cjs` `listSlots :80`, `createSlot :88`, `closeSlot`; shopper view `org-shop.cjs:slots :34` |
| Restaurant table bookings | `howdi_org_hot_tables` `0012:27-29`, `howdi_org_hot_table_bookings` `0012:30-36` (`starts_at/ends_at TIMESTAMPTZ`, party, status booked|seated|completed|cancelled|no_show) | computed slots from weekly hours | `org-hospitality.cjs:availability :97`; guest `org-guest.cjs:tableSlots :35` |
| Hospitality weekly hours | `howdi_org_hot_hours` `0023:5-8` (weekday 0-6, opens/closes TIME, NULL=closed) + `hot_settings.slot_minutes/slot_step` `0023:3-4`; `online_bookings` switch `0022:4` | weekly | `org-hospitality.cjs listHours :413, setHours :422` |
| Hotel room reservations | `howdi_org_hot_reservations` `0012:15-22` (`check_in/check_out DATE`, status booked|checked_in|checked_out|cancelled|no_show) | nightly | `org-hospitality.cjs`, guest `org-guest.cjs bookRoom` |
| Generic branch hours | `howdi_org_branch_hours` `0026:12-14` (same shape as hot_hours, different table) | weekly | `org-ops.cjs listHours :69, setHours :78` |
| HR shifts | `howdi_org_hr_shifts` `0015:25-28` (user, day DATE, starts/ends TIME, status) | per day | `org-hr2.cjs` |
| Org event sessions | `howdi_org_event_sessions` `0025:3-8` (`starts_at/ends_at TIMESTAMPTZ`, room) | absolute | `org-events.cjs` |
| Sports venue bookings | `howdi_sports_venue_bookings` `sports-v8.cjs:41` (`day DATE, start_min, end_min SMALLINT`, status requested|…) | minutes-of-day | `/venues/{VEN}/availability?day=`, `/book` `:172` |
| Sports academy sessions | `howdi_sports_academy_sessions` `sports-v8.cjs:49` (`starts_at/ends_at TIMESTAMPTZ`, capacity) | absolute | `/academies/{ACD}/sessions` `:313`, `/sessions/{TRS}/join|leave|cancel|attendance` `:322` |
| School timetable | `howdi_school_timetable` `0024:3-9` (section, weekday 1-6, period 1-12, starts/ends TIME, subject, room) | weekly periods | `school-academics.cjs setTimetable :459, sectionTimetable :490`; routes `school-routes-v8.cjs:71-72` |
| Works worker availability | `howdi_v8_works_hours` `works-v8.cjs:67` (weekday 0-6, start_min, end_min), `howdi_v8_works_timeoff` `:68` (day) | weekly minutes + day blocks | `hoursOf :114`, `slotsFor(wid, days) :118`, `GET /workers/{code}/slots :311`, `/worker/hours :450` |
| Works reschedule | `howdi_v8_works_reschedules` `works-v8.cjs:53-60` (original/requested starts_at, status PENDING→…, immutable history trigger) | request/accept/decline | `/bookings/{BKG}/reschedule[/cancel|/accept|/decline]` `:551-588`; auto-lapse `:198` |
| Legacy Works | `works_worker_availability_events`, V16.1C reschedule tables (`server.js:57890+`) | | |

Five distinct time encodings (DATE+TIME, TIMESTAMPTZ pair, weekday+TIME, weekday+minutes, weekday+period). `hot_hours` and
`branch_hours` are byte-identical shapes in two tables.

---

## 8. Inventory ledger

**One ledger:** `howdi_org_stock_movements` `0008_org_store_ops.up.sql:37-56` — kind `inward|transfer_out|transfer_in|adjustment|sale|return|void_restore`,
signed `qty` with sign CHECK per kind `:52`, batch_code, expiry_on, supplier_id, ref, note, created_by; append-only triggers `:54-57`.
Stock on hand = `SUM(qty)` (`org-store.cjs:onHand :28-32`); per-(item,branch) advisory lock `:34`; **`S.move(q, ctx, m)`
`org-store.cjs:35-37`** is the single insert. Exported `:190`.

Writers through `S.move` (all confirmed): store ops itself (`stockInward :120`, `stockTransfer :137`, `stockAdjust :156`);
POS `org-pos.cjs:266` (sale), `:292` (void_restore), `:318` (return); grocery `org-grocery.cjs:253` (sale on order), `:372`
(return receipt, `0026 howdi_org_gro_returns`); purchase orders / goods receipts `org-ops.cjs:208` (inward, `0026
howdi_org_purchase_orders/_lines/_goods_receipts`). Pharmacy `org-pharmacy.cjs:40-63` **reads** the ledger only (stock, nearest
expiry; `sale: 'not_available'` `:56`). Hospitality menu/kitchen does not touch stock.

**Separate stock concepts (not ledgered):** legacy Shop `vendor_products.stock INTEGER` + `low_stock_threshold` (`server.js:1783-1784`),
`vendor_product_variants.stock` (read by search `global-search-k5b.cjs:47`), `howdi_inventory_batches` (warehouse
`quantity_received/available`, `server.js:1972-1985`), Vibe `vibe_inventory_reservations/_events/_alerts` `server.js:18596-18614`,
`order_items.inventory_restored_at` `:19156`. Shop writes are closed under S3 (`v8-customer-gate.cjs`), so these are frozen counters.

---

## 9. Support cases

| table | owner | fields | who opens | owner check | staff resolution |
|---|---|---|---|---|---|
| `howdi_ride_cases` | `rides-v8.sql:19`, `rides-v8.cjs` | code RC-, ride_code, user_id, kind (support, lost_item, incident, refund, fee_review, appeal, late, no-show, cash_dispute `rides-v8.cjs:259`), reason, state open→resolved, resolution | customer or driver on `/api/v8/rides/{code}` action support|late|no-show `:257-264` (+ `howdi_ride_events` case_opened, `howdi_ride_notices`) | `GET /api/v8/rides/cases` lists own only `:186-189` | `POST /api/admin/v8/rides/cases/{RC}` `:333-341` (`rides.manage`; staff identity via `howdi_ride_staff_identity`; refund/release needs dual review `:330`) |
| `howdi_v8_works_issues` | `works-v8.cjs:71` | work_order_id, raised_by customer|worker, reason, details, status OPEN | customer dispute on booking `:657` (sets booking DISPUTED) | booking party | **none** — no admin route reads it (`/api/admin/v8/works/*` is onboarding only `works-v8-onboarding.cjs:14-15`) |
| `howdi_v8_works_reports` | `works-v8.cjs:70` | reporter_user_id, worker_id, work_order_id, reason, details, status OPEN | `POST /workers/{code}/report` `:328` | reporter | **none** |
| `howdi_support_access` | `admin-support-access.cjs:21-25` | see §3 — a consent/access case, carries external `case_ref` text | staff | customer decides | staff ends; customer revokes |
| `howdi_org_community_reports` / `_comment_reports` | `0020:44-47`, `0025:15-18` | post/comment_id, reporter_user_id, reason, status open|actioned|dismissed, decided_by | member with community.post (`org-community.cjs report :66, reportComment :201`) | tenant RLS | tenant moderators (community.moderate) `decide :79`, `decideComment :214`; audited |
| `howdi_connect_trust_moderation_queue` | `admin-moderation.cjs:32-37` (+ `server.js:7839`) | reporter/target user, entity_type/id, reason, details, trust_weight, status OPEN|IN_REVIEW|ESCALATED|RESOLVED, assignee, evidence snapshot, outcome dismiss|confirmed | `POST /api/v8/safety/reports` `customer-safety.cjs:69`; `POST /api/connect/trust-moderation/report` `server.js:49416-49433` | n/a | `/api/admin/moderation/reports/MOD-n/claim|assign|release|escalate|decide` (`admin-moderation.cjs:3-9`), staffOnly + moderation.* global grants |
| `howdi_connect_space_reports` | `server.js:6665` | community_id, reporter, target, reason, details, status, resolution_note | Connect member `:47152` | space owner/mods resolve `:47890` | — |
| `vibe_reports` | `server.js:14438` | vibe_id, reporter, reason, description, status, reviewed_by | `:23799` | Vibe admin `:23995` | |
| `howdi_v8_review_reports` | `me-v8.cjs` admin block `:271-297` | product_id, reviewer_id, reporter_id, reason, status open|kept|hidden | Shop (closed) | | admin decide keep|hide — **not routed** |
| Legacy tickets (three incompatible `support_tickets` DDLs) | `howdi_support_tickets` `server.js:2836-2849`; `support_tickets` `:3458-3474` (category_id FK, CHECKed status/priority, `support_ticket_messages` `:3476-3485`); `support_tickets` again `:3686-3700` (category text) | ticket_code/ticket_number, subject, message/description, priority, status OPEN… | `/api/support/tickets/me` `:51027-51054`, `/api/support/tickets/user/:id` `:51361-51385`, `/api/support/tickets/:id` `:51995-52081`, `/api/help/...` `:53271-53294` | session | none in V8 |
| `howdi_admin_support_queue_v165c` | `server.js:60493`, route `app.post /api/admin/v165c/support` `:60598-60608` (module, user_id, reference_type/id, subject, priority, assigned admin, sla_due_at, internal_notes) | | admin only (`support.case.update` per route policy `:49`) | | admin |

**Assessment (describe, not decide):** the closest thing to a reusable shared contract is the shape shared by `howdi_ride_cases`
and `howdi_admin_support_queue_v165c`: `{public code, module/kind, reference (ride_code / reference_type+id), opener user_id,
reason/subject, state, resolution, created_at}` plus an append-only event log (`howdi_ride_events` pattern) and an owner-only
"my cases" read. `howdi_ride_cases` already has owner read + staff resolve + dual-review refund guard + notices, but is
preview-only (`HOWDI_RIDES_PREVIEW`) and keyed to `ride_code`. `howdi_v8_works_issues/_reports` have no resolution path at all;
the three legacy `support_tickets` DDLs conflict on column names. The `admin-moderation` queue has the richest staff workflow
(claim/assign/escalate/decide, evidence freeze, pseudonymous reporter) but is specific to trust reports and `global_only`.

---

## 10. Financial foundations (records only)

- **Shared sandbox ledger:** `ledger-v8-schema.cjs` `ensureLedgerSchema(pool)` `:24-39` → `howdi_v8_ledger` (txn_code, user_id,
  direction CREDIT|DEBIT, amount NUMERIC(14,2), kind, counterparty_user_id, reference, note, status) — additive migration,
  unique txn_code only when clean. Created **only** when `sandboxEnabled()` (Works preview) `works-v8-support.cjs:197`;
  `howdi_v8_wallets` (balance, currency, sandbox BOOLEAN) `:194`, seeded 2000 in sandbox `wallet() :184-187`;
  `howdi_v8_hpay_pins` `:193` + `checkPin` `:157-167`. In the V8 customer preview `wallet()` is always null and `transfer()`
  refuses (`v8-customer-support.cjs:24-26`, `PAYMENTS_OFF` 503 `PAYMENT_PROVIDER_REQUIRED`). `server.js:21551` notes "no ledger
  table here by design".
- **me-v8 rewards/wallet:** points in `howdi_v8_rewards`; redeem/earn/reverse write `howdi_v8_wallets` + `howdi_v8_ledger`
  (`me-v8.cjs:60-75, 253-255`) — closed by gate.
- **POS:** `howdi_org_pos_bills.tender ∈ cash|upi|card` is a label (`org-pos.cjs:3, 252`); `total_paise`; "RECORDS ONLY" `NOPAY`
  marker `:136`. Cash count per shift `:99`.
- **Hospitality:** `howdi_org_hot_bills` / `_bill_lines` `0012:47-56` (status open|final|void, unit_paise) — records; room
  charge (0027). `rate_paise` on reservations.
- **Move:** `howdi_rides.payment_state` (pending|paid|failed|refunded) and `payout_state` (held|released…) `rides-v8.sql:12`;
  `howdi_ride_ledger` `:18` (`payment IN ('cash','hpay_test')`); `pay` action is a test outcome switch `rides-v8.cjs:250-253`;
  staff release needs dual review `:330`. Preview-only.
- **Expense claims, PO, grocery orders, CRM quotes/orders, school fees** — all paise/record columns, explicit "no payment" notes
  (`org-ops.cjs:141`, `school-academics.cjs:8`).
- **Legacy HPay:** `hpay_accounts` `server.js:9912-9929`, `hpay_transactions` `:9956`, ~25 `hpay_*` event tables; internal
  wallet, no provider; `/api/hpay/*` error sanitiser `:56514`; `/api/v8/hpay/*` always 503 `HPAY_UNAVAILABLE`
  (`v8-customer-gate.cjs:31,57`). `app.post /api/hpay/v164b/webhooks/:provider` `server.js:60011-60030` only stores
  `howdi_hpay_webhook_events_v164b` rows (admin-session gated by `requiresAdminSessionForAppRouteR2` `:9742+`).
- **Provider SDKs:** `package.json` dependencies are only `dotenv` and `pg` — **no razorpay/stripe/cashfree/paytm package**.
  However `server.js:14091-14110` hand-rolls Razorpay REST (`https.request` to `api.razorpay.com`) for legacy Learn & Earn:
  `GET /api/learning/razorpay/status` `:39886`, `POST /api/learning/course-purchases/:id/razorpay-order` `:39891-39907`, verify
  `:39918-39931`. These are gated **only** by env (`RAZORPAY_KEY_ID/SECRET` unset → 503; `.env.example:27-29` leaves them blank),
  not by the S3 closure (which covers `/api/orders/**`, Vibes checkout, vendor orders — `v8-customer-gate.cjs:76-147`,
  `tests/S3-CLOSURE-POLICY.md`). A generic "payment adapter" (`HOWDI_PAYMENT_PROVIDER` + `HOWDI_PAYMENT_ADAPTER_SECRET`,
  `server.js:14115-14192`) and `POST /api/orders/payment-provider-event` `:35242` exist; the latter is closed by S3 (503,
  Retry-After 3600 `v8-customer-gate.cjs:81-84`). Shiprocket webhook `/api/webhooks/shiprocket` `:31608` is logistics, not money.
  **Conclusion:** with the shipped env nothing captures live money; the Learn Razorpay path is the one latent live-money route.
- Admin money routes are refused platform-wide (`MONEY_DISABLED`, §3). Tests: `tests/hpay-pg/01-public-handles.cjs` covers only
  @handle exposure on legacy HPay payloads.

---

## 11. Search / discovery

- **`GET /api/search?q=&type=`** `global-search-k5b.cjs:172` (`createGlobalSearchK5B`, wired `server.js:21435`). Types `:3`:
  people, creators, posts, articles, vibes, groups, channels, products, workers, teachers. Visibility fragments reproduced
  verbatim from `connect-home-k5a.cjs` (`k5aFragments :26-40`): ACTIVE_USER, NOT_BLOCKED, AUTHOR_FLOOR (requires
  `howdi_connect_profiles.public_username`, `discoverable` default TRUE `server.js:7007`, private profiles only for approved
  viewers), POST_VISIBLE (published/scheduled, not subscriber-only, audience scope). Sources: `vendor_products` (published,
  moderation APPROVED, variant stock>0 `:41-48`), `works_workers` `:49`, `learning_teacher_profiles` (+ `discoverable`
  `server.js:5808`) `:55-60`, `howdi_community_posts` `:74`, `howdi_connect_social_spaces` (PUBLIC, slug) `:78`, `vibes`
  (published/public) `:130`. Guests get viewer id 0. Tests pin fragment equality with Home (`tests/global-search-k5b.test.cjs`).
- **Not searchable:** organisations/Spaces, grocery stores, hospitality properties, events, sports, studio, school. Each has
  its own code-based lookup instead:
  - Org store/guest: exact `ORG-` code → `org-shop.cjs:16` (`storeInfo`), `org-guest.cjs:18-24` (branches with
    `hot_settings.online_bookings` `0022:4` AND hotel|restaurant);
  - Events: `visibility members|code` `0020:20`; code lookup via RLS setting `howdi_org.lookup_event` `0020:77`, `org-events.cjs
    lookup :191`;
  - Sports: `GET /api/v8/sports/find?kind=players|teams|venues|tournaments|academies&sport=&city=` `sports-v8.cjs:94-97`, only rows
    with `discoverable=TRUE` (default off) and only to signed-in adults;
  - Org website builder `0014` is `status='draft'` only (`CHECK (status='draft')` `0014:6`) — nothing is published;
  - `howdi_org_settings.about/city/notice` `0026:4-6` exists but no public listing reads it.

---

## 12. Moderation queues

| queue | table | intake | decision surface | permission |
|---|---|---|---|---|
| Platform trust/profile reports | `howdi_connect_trust_moderation_queue` | `customer-safety.cjs:69` (`/api/v8/safety/reports`, dedupe + daily cap), `server.js:49416` | `admin-moderation.cjs` claim/assign/release/escalate/decide (MOD-n), `howdi_moderation_events` | staffOnly, `moderation.read/manage/assign` global_only (`admin-route-policy.cjs:31-32`, `admin-authz.cjs:35`) |
| Org community posts / comments | `howdi_org_community_reports`, `_comment_reports` | members | `org-community.cjs decide :79` (hide/remove/dismiss), `decideComment :214`, audited | tenant `community.moderate` |
| Shop review reports | `howdi_v8_review_reports` | Shop (closed) | `me-v8.cjs:271-297` keep|hide, notifies REVIEW_HIDDEN | `content.moderate` — **not routed** (`v8-customer-gate.cjs:28`) |
| Connect Spaces | `howdi_connect_space_reports` `server.js:6665`, `howdi_connect_space_moderation_log` `:6973` | members `:47152` | space owner/mods `:47890` | space role |
| Vibes | `vibe_reports` `server.js:14438` | `:23799` | Vibe admin `:23995` | `vibes.admin.manage` |
| Shop product moderation | `howdi_shop_product_moderation_v162c` (gates catalogue visibility, `global-search-k5b.cjs:44`) | | admin token routes (S2 guard `server.js:21330+`) | |
| v165 admin queue | `howdi_admin_moderation_queue_v165c` `server.js:60487`, `app.post /api/admin/v165c/moderation` `:60587` | admin | | `content.moderate` (`admin-route-policy.cjs:47`) |
| Sports | **none** — only match result `dispute` (`sports-v8.cjs:277-300`, `result_state disputed`) resolved between teams; no report table | | | |
| Works V8 | `howdi_v8_works_reports` (worker reports) — no queue/decision | | | |
| SmartView / safety | `admin-services.cjs` (`/api/admin/smartview`, `safety.manage`) | | | |

---

## Duplicates and gaps

**Implemented more than once**
1. `@handle → id` and `id → @handle` resolution: 9+ copies (§1) across two handle namespaces (`howdi_connect_profiles` vs
   `vibe_creator_profiles`).
2. Session viewer with status check: `works-v8-support.viewer`, `ridesHelpers.viewer`, `requireCustomerSessionV152X`, SQL
   `ACTIVE_USER`; `orgViewer` has no status check at all.
3. In-app notification stores: `user_notifications` (3 DDLs), `customer_notifications`, `howdi_v8_notifications`,
   `howdi_connect_notifications`, `howdi_ride_notices`, legacy Works ×2, `howdi_unified_notifications_v165a`, plus 5 domain ones;
   two different "read my notifications" routes read two different tables; preferences honoured only by notify-gate (me-v8 and
   works-v8 bypass it).
4. `support_tickets` created three times with incompatible columns (`server.js:2836, 3458, 3686`); plus `howdi_ride_cases`,
   works issues/reports, v165c queue — no shared case model.
5. Audit: tamper-evident chain only in `howdi_org_audit_events`; ~100 flat `*_events`/`*_audit` tables elsewhere with 4+ distinct
   actor encodings (staff label, admin username, UUID admin_user_id, user bigint, free text).
6. Weekly hours: `howdi_org_hot_hours` (0023) and `howdi_org_branch_hours` (0026) are the same shape in two tables; five time
   encodings across 12 scheduling models (§7).
7. Response helpers `ok/fail/stripInternal` duplicated in `org/org-http.cjs`, `works-v8-support.cjs:78-80`, `rides` helpers
   `server.js:21448-21465`, `admin-*.cjs` each; the `FORBIDDEN_KEY_RE` strip list is copied verbatim (`server.js:21447`,
   `works-v8-support.cjs:34`).
8. Media upload: six independent save functions with six size limits and MIME lists; data-URL avatars stored inline in two profile tables.
9. Stock counters outside the ledger (`vendor_products.stock`, variants, `howdi_inventory_batches`, Vibe reservations) vs the
   one `howdi_org_stock_movements` ledger.
10. Admin identity: shared token sessions vs `howdi_staff`; org admin roles (`org_reviewer…`) are a third role system mapped only
    in dev (`org-admin-api-v1.cjs:33-60`).
11. Public code generators: `newPublicCode` (`org-tenants.cjs:55`), `newCode` (`org-events.cjs`, `sports-v8`, `studio-v8`,
    `learn-teach-v8.cjs:27`), `howdi_v8_refs2` issue (`works-v8-support.cjs:141`), `code('RC')` (rides), `MOD-n`, `SAC-`, `STF-`.

**Shared needs with no owner**
- Account deletion execution (30-day request is recorded, nothing deletes; route closed).
- A notification kind registry / preference category mapping beyond `GROCERY_*→orders`; email/push/SMS delivery (preferences
  columns exist, nothing sends).
- Media retention / purge and a served route for `/api/v8/media/*` (saveMedia URLs are dead).
- Case/ticket contract with staff resolution for Works issues & reports (tables exist, no reader).
- Org/Space discovery (no searchable organisation entity; website builder cannot publish).
- Production role mapping for the org Admin API; executing `HOWDI_ADMIN_REQUIRE_STAFF` cut-over.
- School notifications (School OS emits none) and school media (notes are text only).
- A single "money off" switch: S3 closure, `MONEY_DISABLED`, `PAYMENTS_OFF`, `HPAY_UNAVAILABLE`, sandbox flags and the
  env-gated Learn Razorpay path are five separate mechanisms.
