# HOWDI — PENDING INTEGRATION & HANDOFF REGISTER
**Last Updated:** 26 November 2026 (Founder explicitly authorized restricted HPay Gate 1 local disposable DB execution; execution evidence pending)  
**Integration Authority:** Gemini Antigravity  
**Accepted Candidate Baseline:** `integrate/role-application-guard-20261126`  
**HEAD Commit:** `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`  
**Overall Release Status:** **STRICT NO-GO** (Release holds enforced)

---

## 1. Verified Integration Baseline Summary

* **Branch:** `integrate/role-application-guard-20261126` (HEAD: `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`)
* **Base Reconciliation Checkpoint:** `42d70009a9cccb0c5616879ac7000118f337a685` on `origin/reconcile/isolated-reconciliation-20261126`
* **Codex Role-Security Status:** 4 role-security corrections reconciled and locked:
  1. Generic Role Center `POST /apply` closed $\rightarrow$ explicit 409 redirect flow.
  2. Teacher approval + active-grant conjunctive gate (`teacherRoleCenterStatus`).
  3. Customer-facing public capability allowlist (internal staff roles `ADMIN`, `FINANCE`, `CUSTOMER_SUPPORT` filtered).
  4. Active-only onboarding capability reporting (`ur.role_status = 'ACTIVE'`).
* **Runtime Verification:** 11/11 live role-guard checks pass, 52/52 browser/API checks pass, 38/38 contract tests pass, 100% clean production build.
* **Dormant Modules:** 13 unmounted modules remain unpruned per Founder instruction with zero execution paths.

---

## 2. Pending Handoff Tracks

| Track ID | Program / Workstream | Owner | Baseline / Prerequisite | Current Status & Action Required |
| :---: | :--- | :---: | :--- | :--- |
| **TRK-01** | **Global My HOWDI Functionality** | **CW2 implementation; Antigravity integration** | CW2 `4921a94a24a8b467b9e1fa537552eda48214e1b4`; integrated candidate `integrate/cw2-global-myhowdi-20261126` @ `131651d4ccb61b8e6bb81e81cd554a03c898ea1c`, one commit after role baseline `144b9d78` | **INTEGRATED IN ISOLATED CANDIDATE, NOT RELEASE-READY.** GitHub confirms source/docs/evidence committed (30 files). Antigravity reports 35/35 authenticated disposable-backend checks, 24/24 browser fixture, 21/21 routes, 17/17 role tests and successful customer build; tests not independently rerun. Exact 305-row register remains: 91 PARTIAL, 81 BLOCKED_BACKEND, 85 IMPLEMENTED_UNVERIFIED, 43 MISSING, 3 BLOCKED_PROVIDER, 2 BLOCKED_APPROVAL, 0 VERIFIED_WORKING. CW2 retains scoped missing/partial frontend; Codex domain-dependent backend contracts; production NO-GO. |
| **TRK-02** | **20X Role Lifecycle Acceptance** | **Codex Main** | Role application policies & verification pipelines | **RUNTIME ACCEPTANCE OPEN.** Generic entry and role guard accepted in isolated integration; Vendor/Worker/Teacher and organisation full role lifecycles require domain-backed tests. Rider capability and Institute/Startup ownership decisions remain open. |
| **TRK-03** | **Razorpay / Cashfree / HOWDI Turbo Sandbox** | **Codex Main (source); designated DB/infra and provider operators (preparation); Antigravity later integration** | Published `codex/hpay-razorpay-cashfree-sandbox-20261126` @ `a56d5eb71ccd30ba1fd7ff5973443d9922915c6e` | **PREPARATION APPROVED BY FOUNDER, EXECUTION NO-GO.** Approved: develop operator-ready plan, identify and validate proposed fresh disposable PostgreSQL target/roles/schema/rollback, configure protected test-only secret provisioning workflow and isolated HTTPS webhook host registration plan. Not authorized: database creation/DDL, key insertion, provider API calls, webhook registration against live or beta hosts, test transactions, migrations, protected merges or deployment. No provider keys shared in chat. Source security review PASS reported; 25/25 focused tests reported. `MONEY_DISABLED=true`. |
| **TRK-04** | **School Program Governance** | **Independent** | PR #137 | **HELD.** Kept strictly independent and unmerged pending separate Founder review. |
| **TRK-05** | **Hosting & Release Governance** | **Founder / Joint** | Final security audit & release criteria | **STRICT NO-GO.** Operating on disposable PG16 (`55439`). No production migrations, no protected merges, live payment disabled. |
| **TRK-06** | **Spark Music V1** | **CW2 implementation; Gemini Web architecture; Antigravity future integration** | `HOWDI-SPARK-MUSIC-01` Gemini Web proposal; GitHub Copilot blocked by unmounted repository and removed from task | **REASSIGNED TO CW2; NOT YET IMPLEMENTED.** Must use separate worktree/branch, verify baseline and existing Spark code, keep My HOWDI acceptance commitments, implement licensed/rights-cleared creator audio plus compliant official YouTube embeds only. No Metrolist source copying, unofficial InnerTube, paid activation, migrations or protected shared-file edits. |

---

## 3. Active Release Holds & Boundaries

1. **`MONEY_DISABLED = true`** — Enforced globally across backend and client runtime.
2. **Zero Migrations** — No schema alterations or migrations applied to production databases.
3. **Protected Merges Blocked** — All work isolated to review/integration candidate branches.
4. **No Live Payments** — Gateways held in sandbox/mock modes until Codex provider package is received.
5. **Publication Visibility** — Public reads strictly require committed `PUBLISHED` status.
6. **Feature Holds** — Social History, Celebrate Today, and Community Events remain held per owner contracts.

---

## 4. Latest Owner Receipts and Next Acceptance Gates

- **CW2 / TRK-01:** Source is published at `4921a94a24a8b467b9e1fa537552eda48214e1b4`. CW2 branch diverges from accepted Antigravity candidate `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`; integration must be selective, not whole-file replacement. Synthetic fixture acceptance is not authenticated PostgreSQL acceptance.
- **Codex / TRK-03:** GitHub confirms pushed security-correction HEAD `12c651517507c8be50c404227efc727999ee2476`, one commit after `0147b294`, changing seven files. Codex reports 22/22 mocked/static tests and proposal of FORCE RLS, signed transaction-local account/webhook authorization, protected nonce and owner-bound event foreign keys; neither the SQL security properties nor runtime tests have been independently accepted. Proposed SQL remains UNAPPLIED; no real gateway calls or authenticated DB tests. Explicit owner approval and protected secret/callback provisioning are required. No deployment or financial activation.
- **CW2 / TRK-06:** GitHub Copilot's inaccessible worktree is a tool-access blocker; it is not an implementation defect. CW2 takes ownership on an isolated branch after confirming repository access and protecting its Global My HOWDI work.
- **Founder decisions pending:** Rider/Move capability and Institute/Startup application activation rules; music content-rights and selected provider approvals; financial database, merchant product permissions and live payment release remain separate gates.
- **Documentation governance:** This register is maintained only on the dedicated documentation tracking branch. Do not update accepted integration SHA or merge this documentation into release branches without explicit review.

## 5. TRK-03 Required Next Receipt

Codex to deliver a revised fail-closed SQL/RLS and transaction-scoping proposal (not executed), direct runtime-role negative access tests planned for Account A/B and event/refund rows, complete lost-response and cancellation limitation matrix, and exact provider sandbox secret/isolated HTTPS callback requests. Antigravity may inspect source in a separate review candidate only; no financial serving mount or checkout activation. Remote source publication alone does not authorize payment acceptance or deployment.

## 6. TRK-01 Authenticated Integration Receipt (26 November 2026)

- **GitHub-confirmed:** `integrate/cw2-global-myhowdi-20261126` @ `131651d4ccb61b8e6bb81e81cd554a03c898ea1c` is exactly one commit ahead of preserved `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c`; 30 changed files including 6 customer source, 3 test and evidence/documentation artifacts.
- **Antigravity-reported, not independently rerun:** 35/35 authenticated local disposable PostgreSQL checks, 24/24 Chromium component checks, 21/21 route checks, 17/17 role tests, production build pass; ten mounted-app screenshots committed. Tests demonstrate selected routes and account A/B scenarios, not all 305 functionality rows.
- **Remain pending:** 43 MISSING, 91 PARTIAL, 81 BLOCKED_BACKEND and remaining unverified/provider/approval rows. Do not change classifications to VERIFIED_WORKING en masse. Check individual row acceptance evidence, resolve actual frontend implementation gaps with CW2 and narrow backend contracts with Codex, preserving payment workstream priority.
- **Governance:** GO for isolated integration candidate only; NO-GO for release, deployment, protected merge, schema migration, and payment activation. No change to the existing 20X security integration checkpoint or `MONEY_DISABLED=true`.

## 7. Antigravity Preservation and Coordination Confirmation (26 November 2026)

- Antigravity **reports preserving** `integrate/cw2-global-myhowdi-20261126` @ `131651d4ccb61b8e6bb81e81cd554a03c898ea1c` atop role-guard `144b9d78bc3ac05ee54e9766cd16b9c3ef5ffc1c` and reconciliation `42d70009a9cccb0c5616879ac7000118f337a685`. Existing 35 authenticated checks remain evidence for **covered scenarios only**; no rerun planned absent relevant source changes.
- **305-row register unchanged:** 91 PARTIAL, 85 IMPLEMENTED_UNVERIFIED, 81 BLOCKED_BACKEND, 43 MISSING, 3 BLOCKED_PROVIDER, 2 BLOCKED_APPROVAL, 0 VERIFIED_WORKING. Global functional completion and production release remain **NO-GO**.
- **CW2:** owns pure-frontend completion within 43 MISSING and 91 PARTIAL rows, with dependencies separated by row; also owns independently isolated Spark Music and Spark Global Intelligence implementation packages. No claims that all 134 rows are immediately buildable without classification.
- **Codex Main:** retains backend ownership for genuine blocked contracts (support messages, session revocation, notification persistence, saved-folder CRUD and vendor/rider application status), alongside its Razorpay/Cashfree sandbox and 20X work. Requests must be narrowed to verified endpoint gaps to prevent duplicate APIs and conflicting priority.
- **Antigravity:** retains integration custody, later selectively receives separate CW2 Spark branches; no speculative integration, repeat audit, financial activation, migration, protected merge or hosting action until an actual source handoff or separately authorized release gate.
- **Preserve:** `MONEY_DISABLED=true`, School PR #137 independent hold, and existing approved integration checkpoints.

## 8. TRK-03 RLS Security Correction Receipt (26 November 2026)

- **Source verified via GitHub:** `codex/hpay-razorpay-cashfree-sandbox-20261126` @ `12c651517507c8be50c404227efc727999ee2476` descends directly from `0147b294460b6af7d83b8a2ab00d6a3d6146fcfa`; seven changed files including new `backend/sandbox-payment-db-context.cjs`, revised SQL, tests, and docs.
- **Codex claims, independently untested:** six FORCE-RLS tables; non-owner/non-BYPASSRLS runtime; signed transaction-local actor plus specific webhook context; short-lived one-use nonce scoped by backend PID and transaction; event account ownership/composite keys; 22/22 focused static/mock tests.
- **Unresolved:** authoritative disposable PG target/OID and exact owner/pool role; review of RLS policies, function SECURITY DEFINER/search_path privilege boundaries, signed actor provenance and nonce race conditions; test-only provider credentials through protected store; protected actor-context key provisioning; isolated HTTPS callback host; real provider calls and authenticated A/B, webhook, concurrency, rollback and privilege negative tests.
- **Recovery limitations:** lost Razorpay order-create response when no provider ID exists must remain uncertain/unpayable until manual reconciliation; Cashfree termination request remains uncertain unless confirmed; no unsupported cancellation; Turbo/settlement/payouts not accepted.
- **Next step:** Request an independent **read-only source/security review** of the seven-file isolated patch, with a specific actionable finding list. No SQL execution or serving integration until separate database owner and Founder authorization. Preserve `MONEY_DISABLED=true` and all release holds.

## 9. TRK-03 Independent Source Review Receipt (26 November 2026)

- **Antigravity review of** `12c651517507c8be50c404227efc727999ee2476`: eight source-level security criteria reported **PASS**, no identified RLS bypass, cross-account leak or privilege escalation in reviewed code. This is **not** PostgreSQL/runtime certification.
- **Three follow-ups recommended:** (1) add explicit EXECUTE privilege checks for `howdi_sandbox_payment_authorize_actor_context()` and `howdi_sandbox_payment_authorize_webhook_context()` at startup, (2) discard pooled connections on catastrophic/protocol failures rather than automatically returning them to pool, (3) decide whether to standardize handoff doc under `docs/handover/` without changing functional code.
- **Preflight dependency:** `backend/sql/phase3-sandbox-checkout.sql` is an identified prerequisite for two baseline checkout tables, but review acknowledgment does **not** authorize running it or any migration. Require exact owner-approved fresh disposable PG target and inspected schema/privileges before any DDL.
- **Security hygiene:** Never paste test secrets, real credentials, actor HMAC material or real phone numbers into chat, GitHub docs or logs; use protected secret store. Do not assume a suggested example test phone is provider-approved.
- **Next action:** Codex may implement bounded non-DB hardening fixes on isolated branch and report SHA. DB/provider acceptance remains blocked pending distinct owner/Founder approvals, infrastructure configuration and negative tests. No protected merge or deployment; `MONEY_DISABLED=true`.

## 10. TRK-03 Post-review Hardening Publication (26 November 2026)

- **GitHub-verified:** isolated HPay branch `codex/hpay-razorpay-cashfree-sandbox-20261126` @ `a56d5eb71ccd30ba1fd7ff5973443d9922915c6e`; one commit after source-reviewed `12c651517507c8be50c404227efc727999ee2476`; six files changed (context module, provider module, two test files, implementation document and new handoff README).
- **Codex-reported tests:** 8/8 database-context and 17/17 provider/wiring; 25 passing focused tests total, not independently rerun. Added authorization-function EXECUTE preflight checks and failed pool-client discard; documentation handoff location aligned.
- **Gate change:** Post-review source hardening **delivered**; **NOT** database/provider/runtime acceptance. All six SQL tables unapplied, no actual gateway requests or DDL; don't order another broad source review absent material new code or finding.
- **Next dependency action:** Named authorized DB owner must identify fresh disposable PostgreSQL target and grants/rollback; provider admins must provision *test-only* Razorpay/Cashfree secrets and isolated HTTPS webhook host through protected infrastructure, with safe synthetic test identities. Require explicit approval before any SQL execution or sandbox calls. Preserve `MONEY_DISABLED=true`, no protected merges/hosting/production deployment.

## 11. TRK-03 Operator-Ready Acceptance Checklist (26 November 2026)

- **Source preserved:** `codex/hpay-razorpay-cashfree-sandbox-20261126` @ `a56d5eb71ccd30ba1fd7ff5973443d9922915c6e`; 25/25 focused tests reported. Independent source review passes only source-level security, not database/provider acceptance.
- **Unprovisioned database prerequisites:** named authorized owner, fresh absent disposable DB with exact cluster, endpoint, name/OID, owner and pool role, schema/`pgcrypto` baseline, reviewed proposal SQL/hash, least-privilege grants, rollback/cleanup markers, and protected actor-context HMAC key plus DB owner-inserted matching record. No SQL execution authorized.
- **Unprovisioned provider prerequisites:** test-only Razorpay and Cashfree key/secret/webhook secret via protected store; provider-approved synthetic test phone; separate isolated HTTPS callback host for `/api/v8/sandbox/checkout/providers/razorpay/webhook` and `/api/v8/sandbox/checkout/providers/cashfree/webhook`. No provider request authorized.
- **Acceptance when separately authorized:** Account A/B row isolation and negative access, signed-context replay/expiry, webhook exact-order scope, concurrency/idempotency/refund caps, rollback/privileges, real provider status and callback/reconciliation scenarios; each result must distinguish PostgreSQL, gateway HTTP and authenticated E2E evidence.
- **Safety gates:** `MONEY_DISABLED=true`, `HOWDI_PREVIEW_SANDBOX=1`, `HOWDI_SANDBOX_CHECKOUT=1`, test-provider flags. Sandbox process only; no protected merge, production DDL, hosting, live funds, Turbo or settlement/payout activation. No further generic checklist/report required absent actual provisioning progress.

## 12. Founder HPay Preparation Authorization — PREPARE ONLY (26 November 2026)

Founder explicitly selected **Disposable PostgreSQL=prepare** and **Razorpay/Cashfree sandbox=prepare**. This authorizes planning, identifying owners, preparing isolated environment specifications, inspecting existing (read-only) configuration, and setting up a secure provisioning workflow **without applying or activating anything**.

- **DB/infra operator:** Identify named accountable owner and an **intended** fresh disposable PostgreSQL target, cluster/endpoint, proposed name, role membership/privilege baseline, prerequisite schemas, `pgcrypto` policy, SQL SHA, marker/OID validation and cleanup/rollback scope. If the database does not yet exist, OID is **not yet available**; record as pending. Do **not** create databases/roles/tables or run migration/DDL under this preparation approval.
- **Provider operators:** Identify approved test-only Razorpay and Cashfree accounts, proposed protected secret-store entries, provider-approved synthetic identity, isolated HTTPS callback hostname and exact callback paths. Do **not** paste test/live credentials into messages or Git; do **not** call provider APIs, register/activate callbacks, provision the actual HMAC key, or enable test transactions under this approval. Credential entry and callback configuration remain subject to a separate explicit authorized execution step.
- **Codex:** Hold source checkpoint `a56d5eb71ccd30ba1fd7ff5973443d9922915c6e` and provide only targeted answers needed by the authorized operator; no repeated static suites or unnecessary design documents.
- **Distinct subsequent gate:** Once the operator returns exact intended target, verified roles, credential-storage method, isolated callback host, and risk/rollback plan, seek the Founder's explicit authorization separately for (a) environment creation/provisioning and (b) SQL execution and provider-backed sandbox test requests. Neither has yet been granted.
- **Standing:** `MONEY_DISABLED=true`, production NO-GO; no protected merges, production migrations, hosting/deployment or money movement.

## 13. TRK-03 Antigravity Environment Preparation Receipt (26 November 2026)

- **Reported local environment:** PostgreSQL 16.6 on `127.0.0.1:55439` (scratch instance `scratch/local-pg16-auth`), application `127.0.0.1:5055`, gateway `127.0.0.1:5050`; latest note says background services idle after restart. Claims are operator-reported, not independently connected/verified here.
- **Proposed absent disposable target:** `howdi_disposable_payment_sandbox_20261126`; database OID pending creation; proposed owner `howdi_b0_dba`, pool `howdi_b0_runtime` (actual operators and role grants not yet verified). No database creation/SQL authorized.
- **Reported SQL hashes:** `backend/sql/phase3-sandbox-payment-providers.sql` SHA256 `44267642a83c33b52fb257f37a2c5f8525f6654f077a8e687ec8a0e916919f9d`; prerequisite `backend/sql/phase3-sandbox-checkout.sql` SHA256 `aa8ff2ff73efabe751ade65c7e375548264f77d33f2108febc86f93a3133cfb9`. No execution.
- **Unresolved execution prerequisites:** Confirm named authorized DB operator and actual role membership; reconcile proposed role/bootstrap sequence; validate scratch cluster/target absence and schema; protected actor-context key storage; test provider credentials and secrets; dedicated isolated HTTPS callback origin. Receipt is internally inconsistent on whether the synthetic Cashfree phone is provider-approved; confirm without sharing personal identifiers or secrets.
- **Founder approval to date:** preparation only. Separate explicit approval required before DB/role creation, prerequisite checkout schema, payment SQL, actor key insertion, gateway calls, callback activation, migrations, merges, or deployment. Preserve `MONEY_DISABLED=true` and all protected-environment holds.

## 14. TRK-03 Approval-Readiness Receipt (26 November 2026)

- **Antigravity proposed bootstrap order:** verify scratch PG16 loopback `127.0.0.1:55439` and absent target `howdi_disposable_payment_sandbox_20261126`; provision `howdi_b0_dba`/`howdi_b0_runtime` subject to exact owner privileges; create target and capture OID; bootstrap `public.users`; apply prerequisite checkout SQL SHA256 `aa8ff2ff73efabe751ade65c7e375548264f77d33f2108febc86f93a3133cfb9`; apply payment proposal SQL SHA256 `44267642a83c33b52fb257f37a2c5f8525f6654f077a8e687ec8a0e916919f9d`; insert protected HMAC key row.
- **Approval status:** Sequence is a *proposal*, **not approved for execution**. Founder previously authorized environment preparation only. No DDL, secret provisioning, provider requests, merge or deployment.
- **Specific remaining execution-readiness issues:** the operator remains identified by role/title rather than accountable named/operator identity; proposed DBA/runtime roles and actual effective grants/membership must be confirmed before applying; precise approved core-identity bootstrap definitions or commands are not named; ensure creation-stage cluster/target guards independently enforce isolation before payment SQL preflight. Record database OID only after expressly authorized creation.
- **Cashfree synthetic phone:** Antigravity now explicitly confirms **PENDING** provider/merchant-operator validation; mock value `9999999999` is *not* authorized as a real sandbox identity. No real-world SMS or test provider activity before confirmation and separate approval.
- **Next Founder gate:** Request an explicit **narrow Gate 1 authorization** only once exact operator identity, verified role/bootstrap steps, target-absence checks and rollback are supplied. Gate 1 should not imply Gate 2 payment DDL/HMAC provisioning or Gate 3 provider requests. `MONEY_DISABLED=true` always.

## 15. TRK-03 Gate 1 Bootstrap Security Corrections (26 November 2026)

- **Source reviewed:** Antigravity Gate 1 SQL receipt is **a plan, not executed**; existing prerequisite `backend/sql/phase3-sandbox-checkout.sql` checked at Codex checkpoint `a56d5eb71ccd30ba1fd7ff5973443d9922915c6e`, and this checkout SQL has the disposable name allowlist and creates two account/order tables only.
- **P0 correction before approval:** Proposed `GRANT SELECT, REFERENCES (id) ON TABLE public.users TO howdi_b0_runtime` gives unrestricted `SELECT` to all columns, including `password_hash`; replace with minimum **column-level** grants needed by queries, e.g. `GRANT SELECT (id,is_active)`, and `REFERENCES(id)` only if required. Verify effective privileges with read-only checks after separately authorized provisioning.
- **Execution identity:** `howdi_b0_dba` has `NOLOGIN` by default. Supply exact privileged login to `SET ROLE howdi_b0_dba` or equivalent; confirm ownership/privileges on schema `public` and no superuser/BYPASSRLS for owner/runtime. Prove actual local `howdi_local_owner` and existing role membership. Cluster-level `CREATE ROLE` is not confined to a single database, so audit collisions and rollback scope.
- **Isolation/teardown:** enforce target absent before CREATE, record cluster system identifier + database OID + creation marker; before DROP recheck identity/OID and object scope, never drop a preexisting database merely because its name matches. Drop only roles demonstrably created by this Gate 1 and free of external dependencies; preserve preexisting cluster roles.
- **Gate decision:** Founder has approved preparation only. Do **not** authorize Gate 1 DDL until these targeted corrections are accepted. Cashfree synthetic test phone remains pending, but only blocks later provider acceptance. `MONEY_DISABLED=true`; no provider calls, secret provisioning, merges, deployment.

## 16. TRK-03 Corrected Gate 1 Execution Proposal (26 November 2026)

- **Antigravity correction receipt:** No execution. Proposed identity permissions now revoke table-wide `SELECT` on `public.users` and grant runtime only `SELECT(id,is_active)`. Owner-side FK privileges remain with `howdi_b0_dba` and runtime gets no users REFERENCES permission. Negative privilege tests proposed for `password_hash`, `email` and `SELECT *`.
- **Proposed execution identity:** authenticated cluster admin `howdi_local_owner` with controlled `SET ROLE howdi_b0_dba` (NOLOGIN, NOSUPERUSER, NOBYPASSRLS); `howdi_b0_runtime` remains LOGIN restricted role with no DBA membership. These identities/role memberships must be inspected on the exact scratch cluster before execution.
- **Proposed target identity:** absent `howdi_disposable_payment_sandbox_20261126` on loopback PostgreSQL `127.0.0.1:55439`; before creation record cluster `system_identifier` and afterward record immutable database OID/name/owner. Verify before any teardown. **Important:** `DO` identity verification and subsequent `DROP DATABASE` are distinct statements, so fail-closed against time-of-check/time-of-use changes; no unattended name-only cleanup. Preserve existing cluster roles and databases.
- **Scope:** Gate 1 only covers approved creation-stage roles if absent, fresh disposable DB, minimal synthetic users bootstrap, and `phase3-sandbox-checkout.sql` prerequisite. It excludes payment-provider SQL, HMAC insertion, gateway requests, webhook activation, merges, hosting and deployment.
- **Current authorization:** PREPARE ONLY. Gate 1 execution requires separate explicit Founder consent. Cashfree provider-approved synthetic identity remains pending and is not a Gate 1 blocker. `MONEY_DISABLED=true`.

## 17. TRK-03 Founder Gate 1 Execution Authorization (26 November 2026)

**Explicit Founder authorization received:** Execute **Gate 1 only** on verified isolated local PostgreSQL cluster `127.0.0.1:55439`, for **fresh absent** database `howdi_disposable_payment_sandbox_20261126`: scoped role setup, new disposable database creation, minimal identity bootstrap with column-limited `public.users` access, and `backend/sql/phase3-sandbox-checkout.sql` prerequisite checkout tables (SHA256 `aa8ff2ff73efabe751ade65c7e375548264f77d33f2108febc86f93a3133cfb9`). Authorization does **not** certify the target exists or commands have executed.

**Execution safeguards (mandatory):** validate actual loopback endpoint, PG cluster system identifier, target database absent, operator/role identities and existing cluster-wide role collisions **before any mutation**; abort on mismatch. Record created database OID, owner and creation evidence. Use authenticated `howdi_local_owner` + `SET ROLE howdi_b0_dba` only as intended. Protect users columns (`GRANT SELECT(id,is_active)` only to runtime; no table-wide users SELECT/REFERENCES for runtime). Verify runtime negative privilege checks and lack of superuser/BYPASSRLS/owner membership. Existing roles/databases preserved. Record exact affected commands and rollback procedure; a standalone separate `DO` then `DROP DATABASE` is not a race-free authorization: do not use unattended cleanup without re-verifying identity immediately beforehand; stop on uncertainty.

**Absolutely excluded:** `backend/sql/phase3-sandbox-payment-providers.sql`, provider/order/event/refund/actor-key tables, context secrets or HMAC key rows, any Razorpay or Cashfree API calls, external HTTPS callbacks or webhook activation, test money movements, protected merges, deployments, migrations in shared/preview/prod DBs. `MONEY_DISABLED=true` enforced.

**Gate status:** **FOUNDER AUTHORIZED / EXECUTION NOT YET VERIFIED**. Require an operator-supplied Gate 1 receipt: actual cluster ID, database OID and owner, role privilege evidence, applied prerequisite SQL hash, effective runtime permission checks, current status of existing databases, error/rollback details. Gate 2 and Gate 3 remain HOLD pending separate explicit Founder authorizations; Cashfree synthetic identity remains pending approval.
