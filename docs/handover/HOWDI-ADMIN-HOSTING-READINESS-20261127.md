# HOWDI Admin backend release readiness | 27 November 2026

**Decision: NO-GO for hosted Admin.** This is the Admin readiness track, separate from Customer Issue #139. The source base is `release/candidate-20261127` at `cc245e303ce23d7c0756e2f758395e84000fc4ce`. The change in this branch requires platform grants for known global handlers. Named staff acceptance, the serving PostgreSQL identity and grants, and protection of all ingress paths still require verification.

## Source and permissions

- The Admin Vite app uses same-origin API calls in [live.js](../../apps/admin/src/live.js). Vite's proxy is local development configuration. [server.js](../../backend/server.js) serves the Admin routes and uses the shared Customer pool for staff, sessions and grants, with a separate Organisation pool for tenant data.
- The named staff contract is `POST /api/admin/staff/login`, then the applicable MFA operation (`POST /api/admin/staff/mfa/enroll`, `/confirm` or `/verify`). Use `GET /api/admin/staff/me` to establish the staff identity, `POST /api/admin/staff/me/step-up` for a privileged action, and `POST /api/admin/staff/logout` to revoke the current session. These are Admin sessions carried in `X-Howdi-Admin-Token`. Customer bearer sessions are a separate credential.
- The server matches the token hash to an active, unexpired session and checks active staff status and verified MFA. Named sessions last up to eight hours. Privileged writes generally require MFA verified in the preceding five minutes. Production rejects the shared login path, including when its development override is set. Source: [admin-staff.cjs](../../backend/admin-staff.cjs) and [server.js](../../backend/server.js).
- Each request needs the action and scope authorized by [admin-authz.cjs](../../backend/admin-authz.cjs) and [admin-route-policy.cjs](../../backend/admin-route-policy.cjs). An applicable explicit global grant can authorize an organisation check. A grant for one organisation must never authorize another organisation or platform data. Missing or inactive staff and missing grants are denials. Templates are reference sets and do not confer grants.
- The corrected route policy requires platform scope for categories, subcategories and products, the vendor applications queue and status changes, the teacher list and review actions, and payment transactions and their refund-control reads. Those handlers use shared lists or query records without a tenant predicate. Money mutation remains disabled. Other legacy handlers still require route-by-route approval before exposure.
- The Admin candidate already carries the support case implementation at `55269e2`. PR #109 remains open and its head is outside this candidate's ancestry. Compare its remaining changes by path and contract before selective reconciliation. PR #121 is open as the reconciliation reference. PR #110 is closed as superseded. Keep each implementation authoritative in one place.

| Staff classification | Expected authority | Native acceptance |
| --- | --- | --- |
| Founder | Named MFA session, explicit platform grants, separate Founder-only controls and dual control where required | Blocked |
| Super Admin | Named session and explicit grants. The label alone grants nothing. | Blocked |
| Manager | No `manager` role key exists. Obtain Founder approval for the intended role and action/scope mapping before assignment. | Decision pending |
| Operations | Explicit grants for approved actions. An organisation grant does not confer access to a global queue or catalogue. | Blocked |
| Finance | Explicit `finance.read` and route-specific scope. Payment mutations unavailable. Review the actual read handlers before exposing them. | Blocked |
| Customer Support | `support` role with explicit case/access grants. Platform queue requires platform scope. Review the masked DTO and access-consent contract. | Blocked |
| Reviewer | Explicit `verification.review`, `audit.read` or other approved grants. Organisation reviewer identity and independence checks still apply. | Blocked |

CW2 should use the session and grant contracts already present in [live.js](../../apps/admin/src/live.js). Treat `401` as expired or invalid Admin session, `403 STEP_UP_REQUIRED` as an MFA challenge, other `403` results as permission denial, and `503` as dependency unavailable. Preserve the session epoch fence and server DTOs. The current local logout advances the epoch immediately, discarding the in-flight acknowledgement. Keep old responses fenced and surface revocation confirmation separately from clearing local session state. Verify with a native logout followed by rejection of the old session and an independent second staff session that remains valid.

The support case workflow at `/api/admin/support-cases` needs its platform support grant and [schema owner approval](../../backend/schema-proposals/ADM-CASE-WORKFLOW.md). It reports `503 ADMIN_CASE_SCHEMA_NOT_READY` when the schema or restricted grants are unavailable. Keep it distinct from the read-only support queue. Finance exceptions and the Finance oversight CSV are separate read-only candidates that still require an explicit platform `finance.read` grant and readiness proof.

## PostgreSQL and migration status

- `0036_referral_schema_bootstrap` and `0045_customer_auth_identities` remain held. They are Customer migrations and neither is a basis for approving Admin MFA or RBAC. Their applied status on the serving database remains unverified. The working tree contains their SQL. This work applied none.
- Confirm both database names, cluster identities and effective `current_user` under the exact connection profiles to be used by the service. The restricted application accounts must be non-owner, non-superuser, non-BYPASSRLS, without role or database creation or owner-role membership. Verify named-staff, grant, session, pending/recovery, audit and enabled domain table/sequence privileges. Keep owner/migration credentials separate. Verify Organisation FORCE RLS and positive and negative results using the restricted role. The raw active-organisation status lookup in `admin-authz.cjs` has no transaction-local RLS context. Verify it under the intended role before offering scoped access and fix the lookup under the approved Organisation policy if it cannot see the correct active tenant.
- Ask the DB owner for a read-only ledger/catalog receipt for both exact targets. The Organisation migration runner's `status` mode sets its owner role, acquires a lock and can create the ledger. It is unsuitable for read-only preflight. The mixed migration directory also contains an unpaired `0037_customer_email_verification.up.sql`. Avoid the directory-wide runner. Use owner-reviewed ordered migrations, a schema/ACL receipt, and separate authorization for any DDL.
- The preview prepared-schema flag is rejected for production and for databases outside its preview rule. The ordinary boot path includes DDL and backfills through the application pool. Inspect and exercise the exact production configuration on an approved disposable target with restricted permissions before starting the release. The safe prerequisite is owner-prepared schema plus a verified restricted production boot path. Giving the serving account DDL/ownership or selecting a preview mode is not an acceptable deployment configuration.

## Build and protected ingress configuration

Use lockfile installs from the source revision approved for hosting. Vite 8.2.2 permits Node 20.19+ on the 20 release line or Node 22.12+. Use one pinned Node version across CI and hosting. The focused checks in this branch used Node 24.21.0.

```sh
npm ci
npm run build --workspace apps/admin
npm --prefix backend ci
npm --prefix backend run check
```

Antigravity starts `npm --prefix backend start` only after the DB and ingress gates pass. Deliver `apps/admin/dist` and the same revision's backend as separate artifacts. The Node server binds to `127.0.0.1`. The private ingress must reach it in the same host/network namespace. Keep the Admin browser and API on the same protected origin. The Admin Vite proxy does not provide production routing.

| Configuration | Release setting / dependency |
| --- | --- |
| `NODE_ENV`, `PORT` | Production mode. Allocate and attest the private loopback origin and port. |
| `DATABASE_URL`, `HOWDI_ORG_DATABASE_URL` | Protected, restricted database connections. Organisation scopes need the dedicated Org pool. |
| `HOWDI_STAFF_SECRET_KEY`, `HOWDI_STAFF_SECRET_KEY_PREVIOUS` | Provision the current key from the approved secret store. Previous keys only for an approved rotation. |
| `ADMIN_SESSION_HOURS`, `HOWDI_ADMIN_SHARED_ALLOWED` | Approved duration within the named-staff bound. Leave the shared override unset. |
| `MONEY_DISABLED`, `HOWDI_ADMIN_MONEY_ENABLED` | `true` and unset, respectively. |
| `HOWDI_TRUSTED_PROXIES`, `HOWDI_ALLOWED_ORIGINS` | Pin only verified immediate ingress peers and approved origins. Ingress must clean forwarded headers and enforce same-origin Admin access. Several server paths still emit permissive CORS headers. |
| `HOWDI_PREVIEW_SCHEMA_READY`, `HOWDI_SCHEMA_BOOTSTRAP_ONLY` | Neither is a production readiness switch. Resolve the startup/DDL blocker above. |

Require the approved staff access policy for the Admin domain, its API paths, and any preview/default aliases. Keep Node and database endpoints private. Route only the verified Admin method/path inventory, with same-origin proxying and app MFA/RBAC still active. The Customer/API origin needs its own allowlist and must keep privileged alternate families closed, including Vibe and Shop Admin paths. Keep legacy `/api/security/v166c/*` and `/api/platform/v166{d,f,g,h}/*` closed pending action-specific checks. Their shared role helper accepts a valid Admin session without a per-action grant. Keep the legacy `GET /api/admin/hpay/overview` closed as well. It calls a worker earnings synchronizer that can write financial state before reading aggregates. Use only reviewed read-only Finance endpoints. Require a separate approval for any later grant or route expansion.

Cloudflare control-plane evidence on 27 November shows a proxied CNAME for `admin.howdi.in` targeting a healthy Tunnel with remotely managed configuration. Its hostname rule forwards all paths to loopback port 5051 and has no origin-request Access JWT requirement. The matching self-hosted Access application has a 24-hour edge session and one email-based allow policy with no additional require rule. Preserve app MFA independently of the edge session. Antigravity must verify the actual 5051 service, serving artifact and rollback target, enforce the method/path allowlist through the private proxy, validate the expected Access audience at the protected hop, and confirm alias and direct-origin denial. The Pages project listing was unavailable in this connection. Product JSON containing staff data must be private and non-cacheable. Keep auth headers, request bodies, passwords and MFA codes out of access and application logs.

## Acceptance, monitoring and rollback

- Focused suite: **43 passed, 0 failed**, including 11 new route gate regressions. These cover mocked grant decisions, shared-session denial, protected write step-up, money denial, staff permission selection, support and audit behavior, and client session fencing. The initial invocation was missing Vite in the fresh worktree. The same suite passed after a lockfile install. The Admin production build and Node syntax checks passed.
- On 27 November the existing loopback backend on port 5050 returned `200` for `/api/health`, `/api/health/live` and `/api/db-test`, and a signed-out request to `/api/admin/staff/me` returned `401`. The public Admin hostname and its staff API path returned anonymous `302`. These checks establish basic reachability and a negative session result for the existing process. Its SHA, pool role, grant scopes and edge policy coverage remain unverified.
- Use `/api/health/live` for liveness. Keep database probes private. `/api/health/ready` attempts a telemetry insert, and `/api/db-test` can expose raw database failures. Configure readiness only after reviewing these semantics. Record source SHA and artifact digest per origin. Monitor latency, 5xx, readiness, staff login/MFA denials, revocation, scoped denials, and append-only audit delivery with sanitized correlation IDs.
- On an explicitly approved disposable PostgreSQL cluster, exercise real named-staff login and MFA, invalid/replayed MFA, lockout, expiry, step-up, revocation, same-browser staff switch, allowed and denied actions for each role, Tenant A/B positive and negative access under the restricted Org role, and audit persistence. Test older and alternate Admin API paths as well. Existing `backend/tests/adm-*-pg` and MFA suites include database creation, direct fixture sessions or both. Review the specific suite against the exact approved target before running it. No authenticated staff or PostgreSQL fixture results are asserted here.
- Keep the prior verified Admin static bundle, API image/source, environment references and exact protected route configuration paired. On an exposure, shut the Admin ingress first. Roll back only to an identified compatible artifact pair that preserves MFA, RBAC and the financial hold. Re-run edge denial, liveness and a named staff probe under the protected origin after switching. Leave data and migrations intact and keep ingress withdrawn if there is no safe rollback target.
