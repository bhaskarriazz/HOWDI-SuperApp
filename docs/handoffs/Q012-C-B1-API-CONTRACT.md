# Q-012-C-B1 API contract handoff

Source baseline: `0194dcd755434e2d9e7043a7b6b4abe4e064f8d3` (Studio API candidate). This document records existing server contracts for the customer journey and the Website Studio slice; it does not assert PostgreSQL/HTTP runtime acceptance.

## Authentication conventions

- Customer APIs use the existing bearer session, never a body-supplied actor ID. Authentication failures return HTTP 401.
- Tenant Website Studio APIs additionally require `X-HOWDI-Space: <organisation public code>`. The server resolves the caller's active membership and capability in that Space. `web.view` gates reads; `web.edit` gates writes. The header selects a tenant; it does not grant access.
- Never persist client-supplied `userId` / `user_id` as actor attribution. The backend derives actor identity from the verified session.

## Website Studio (implemented at this source baseline)

All paths are under `/api/v8/org/web/`.

| Method and path | Request | Success |
|---|---|---|
| `GET studio/catalogue` | `X-HOWDI-Space` | `200 {space, item:{templates, themes, premium:"not_available", publishing:"not_available"}}` |
| `GET studio/drafts` | `X-HOWDI-Space` | `200 {space, rows:[{code,title,template_id,theme,revision,updated_at}]}` |
| `GET studio/draft?code=S…` | `X-HOWDI-Space` | `200 {space,item:{code,status:"draft",revision,draft}}` |
| `POST studio/drafts` | `{templateId,title?,requestKey?}` | `201 {space,item:{code,status:"draft",revision:1,draft}}`; idempotent retry returns the same draft |
| `POST studio/drafts/save` | `{code,expectedRevision,draft}` | `201 {space,item:{code,status:"draft",revision,draft}}` |
| `GET studio/versions?code=S…` | `X-HOWDI-Space` | `200 {space,rows:[{number,note,created_at}]}` |
| `POST studio/versions` | `{code,note?}` | `201 {space,item:{code,number,note}}` |
| `POST studio/versions/restore` | `{code,number,expectedRevision}` | `201 {space,item:{code,restored,backup_version,revision,draft}}` |

`draft` is schema version 1: `{schemaVersion:1,templateId,title,theme,sections,nextSectionId}`. Themes are `zen-blue-light` and `zen-blue-dark`; section types and every nested field are allowlisted and bounded by `validateStudioDraft`. Saves use optimistic revision checks. A cross-tenant or unknown site code is a non-disclosing 404. Stale revision/key reuse returns 409. Invalid data returns 400. Missing tenant header returns 400 `SPACE_REQUIRED`; missing membership returns 403 `NOT_A_MEMBER`; insufficient module capability is denied by the module gate. Drafts remain unpublished; this contract has no publish, domain, premium purchase or custom-code execution operation.

Source: `backend/org/org-routes-v8.cjs` (`MODS['/web/']`, authenticated dispatch and `X-HOWDI-Space` resolution); `backend/org/org-website.cjs` (`studioCatalogue`, create/list/read/save/version/restore and `validateStudioDraft`); migration `backend/migrations/0034_org_web_studio_drafts.up.sql`.

## Customer account and journey APIs already present

| Capability | Contract/source |
|---|---|
| Phone OTP signup | `POST /api/auth/signup/start {phone}` → opaque `signup_token`, masked phone, resend delay; `POST /verify {signup_token,code}`; `GET /status` with `X-Signup-Token`; `POST /resend`; `POST /complete {signup_token,name,password}` or explicit `{passwordless:true}`. OTP is not returned. Source `backend/signup-flow.cjs`; server dispatch around `backend/server.js` signup wiring. |
| Login/password | `POST /api/auth/login`; existing phone/password and passwordless sign-in flows are server-side. `POST /api/auth/password/*` owns the existing add/reset contract. Do not introduce alternate credentials or session tables. |
| Sessions | `GET /api/auth/sessions/me` returns active sessions with opaque `ref`, device/browser labels, timestamps and `current`; no row ID, bearer token, token hash or IP. `POST /api/auth/sessions/revoke {ref}` revokes only another active session owned by the signed-in account; own-current ref returns 409 `CURRENT_DEVICE`; missing/foreign/already revoked ref returns 404; malformed ref returns 400. `POST /api/auth/logout` ends the current bearer session. PG evidence runner: `backend/tests/onboarding-persona-pg/sessions.cjs`; related hardening `backend/security-sr04.cjs`. |
| Privacy preferences | `GET/PUT /api/privacy/preferences/me`; session-derived account scope. `backend/server.js` around the privacy preferences dispatch (search `api/privacy/preferences/me`). |
| Address book | `GET /api/addresses/me`; create/update/default/delete are account-scoped address routes. `backend/server.js` around the address dispatch (search `api/addresses/me`). |
| Security activity | `GET /api/security/activity/me?limit=1..100` returns only the caller's entries. `backend/server.js` around `api/security/activity/me`; session guard is `k5eRequireSelf`. |
| Orders/payment history | `GET /api/orders/me`; `GET /api/orders/:uuid`; `GET /api/orders/:uuid/resolution-center`. Responses are customer-owned and payment history is read-only. No client-provided balance is accepted. Source `backend/server.js` order/customer routes; PG coverage includes `backend/tests/v8-customer-pg/16-commerce-foundation.cjs`. |
| Work bookings | `GET /api/works/customer/bookings`, `GET /api/works/customer/history`, plus booking-code lifecycle, invoice and reschedule paths. The session actor is used for customer ownership; do not add a `userId` selector. Sources `backend/works-v8.cjs`, `backend/server.js`; tests `backend/tests/works-booking-auth-pg/run.cjs` and `backend/tests/works-privacy-pg/run.cjs`. |
| Teacher application | `GET /api/teacher/portal`; `PUT /api/teacher/profile`; `POST /api/teacher/profile/submit`; KYC/payout application endpoints are separately gated and not payment authorization. Server derives profile ownership from the session. Source `backend/server.js` teacher routes; related bridge `backend/teacher-profile-bridge.cjs`. |

The newer generic device table routes `/api/security/sessions/*` are not the customer-session revocation contract. Frontends that need to end an actual login session must use the opaque-reference `/api/auth/sessions/*` contract above.

## Q-011 read-only product discovery

`GET /api/v8/money/catalogue` returns product families for Plus, Pro, Boost, Creator Tips and HPay Wallet. Every item has `price:null`; response has `purchase_enabled:false`. Prices, creator tip creation, wallet product availability and provider processing remain closed pending their separate policy/compliance gates. This route does not create intents or mutate any financial record.

Existing customer membership endpoints remain the implementation path for the current Free membership lifecycle: `GET /api/memberships/plans`, `GET /api/memberships/user/me`, `POST /api/memberships/subscribe`, `POST /api/memberships/renewal`, and `POST /api/memberships/cancel`. Writes use bearer-session identity; paid-plan subscription remains `402 PAYMENT_REQUIRED` while the hold applies. Subscription replacement/cancel/renewal state and its `membership_activity` record now share a transaction serialized by session account. This is not a Plus/Pro pricing or provider settlement implementation, and it does not enable paid memberships.

## Runtime acceptance

PostgreSQL 16/17, authenticated HTTP, account A/B isolation and tenant-RLS acceptance were not run for this handoff. Existing runner locations above identify the executable evidence paths; a safe authorized disposable PostgreSQL environment is still required.
