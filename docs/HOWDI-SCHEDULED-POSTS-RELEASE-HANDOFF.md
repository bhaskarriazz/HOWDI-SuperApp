# SCHED-01 release handoff

## Authority decision

**Approved revision-bound publication issuer or revoker in the current repository: none.** No route or RBAC grant in this batch authorizes either action. Operational RBAC reads explicit active grants from `howdi_staff_grants`; role labels and template entries confer no permission. The worker role is an executor of already approved revisions.

| Existing source | Current authority | Consequence for scheduling |
| --- | --- | --- |
| `backend/admin-authz.cjs`, catalogue and `can()` | `moderation.manage` is sensitive and global-only. Effective authority requires an unrevoked grant and active staff. | This is an available prerequisite for a future global reviewer, subject to Founder approval of the scheduled workflow. |
| `backend/admin-route-policy.cjs`, moderation Report rules; `backend/admin-moderation.cjs` | Native staff can act on reports with `moderation.manage`; `moderation.assign` assigns reports. Report outcomes maintain report state. | Confirmed or dismissed reports, assignments and ordinary content flags cannot create a positive publication approval. |
| `backend/admin-route-policy.cjs`, legacy Connect rule | Legacy Connect is classified under `content.moderate`. It is a standard action and lacks the explicit staff-only and platform-only controls at this prefix. The action can appear in organisation-oriented templates. | Keep publication authorization out of this prefix's inherited permission. |
| `backend/server.js`, `getAdminSessionFromRequest()`; `backend/admin-staff.cjs`, `routeGate()` | Native staff sessions use active, unexpired server records, active staff, MFA, and a five-minute step-up window for sensitive mutations. The route gate can explicitly require staff and platform scope. | Reuse the verified staff session and step-up check. Shared Admin and Customer sessions cannot authorize a publication decision. |

### Founder and database-owner decisions before mounting

1. Founder must approve the named issuance and revocation authorities and their exact platform permissions. Recommended explicit actions are the proposed `connect.schedule.approve` and `connect.schedule.revoke`, scoped to platform staff with a current global `moderation.manage` grant. These proposed names are absent from the catalogue. Do not add them to role templates or issue implicit Founder, Super Admin, Operations, moderator or worker grants. Do not treat this proposal as delegation.
2. The exact proposed native staff mutation routes are `POST /api/admin/connect/scheduled-publications/:postRef/approve` and `POST /api/admin/connect/scheduled-publications/:postRef/revoke`. If authorized, reserve exact route and method rules before the broad Connect rule, with `staffOnly`, `platformOnly`, and fresh MFA. The body carries expected revision and a bounded review reason/reference. Derive the actor and scope exclusively from the verified staff session and the typed Post ref. The service must establish that the reviewer is separate from the author through a verified staff-to-Customer identity relation if independence is required by the approved policy. A missing relation cannot satisfy that policy.
3. The approved writer must return a stable decision receipt. Issue records only an eligible, owner-enrolled pending revision after independently establishing positive moderation, audience, safety and author publication authority. Browser claims and pre-existing report decisions cannot supply those facts. Use an explicit, finite approval expiry and an attributable audit event. Revocation applies to that exact pending revision. If publication committed first, return `409 POST_ALREADY_PUBLISHED`. Published-content moderation is a separate workflow. A second mutation for an already revoked approval should return its recorded result or a stable conflict, under the reviewed receipt contract.
4. Under one transaction, authorize and lock the relevant staff session, staff and global grant records at the mutation boundary and lock the pending target post before its eligibility row. Maintain a common lock order with authority-revocation paths. The eligibility and audit writes commit together. Expiring a login after a valid commit does not undo the decision. An authority change that invalidates outstanding approvals must write revocation in the same durable ordering as the permission change, or the worker must lock and revalidate the exact approval authority before release. The existing worker checks the target author's active state and the approval row. It does not track a staff grant or invalidate an issuance authority automatically. Approve this linkage before enabling a writer or worker.
5. Each Customer operation must derive the account from the existing native Customer session. The proposed typed Post `POST /api/connect/posts/:postRef/schedule` takes action, expected revision and a single idempotency key, plus the scheduled instant for schedule or reschedule. The current unmounted owner adapter only implements cancel and reschedule. Initial enrollment and scheduling must use a separate reviewed authority to move an eligible draft into the managed lifecycle. No route can mint its own moderation evidence. When returning a successful historical replay, leave the current post unchanged and have the client refresh current state.

### Restricted PostgreSQL privileges

| Principal | Minimum reviewed scope |
| --- | --- |
| Existing attested schema and post-table owner | Apply the reviewed proposals only after exact disposable authorization. Own the narrow publication function and approved DB guards. The serving process must use a restricted login. |
| Scheduled worker login `howdi_connect_schedule_worker` | Exact disposable connection and `EXECUTE` on `public.howdi_connect_publish_due_v1(integer)` only for scheduling. No read or write of source tables, eligibility records or receipts and no staff or author role. No role memberships, BYPASSRLS, ownership or schema creation privileges. |
| Existing Customer runtime `howdi_b0_runtime` | For managed Feed/Home display, only column SELECT on `schedule_published_at` in addition to the existing readers. For owner mutations, require a reviewed narrow executor or exact ownership-bound privileges for only the required post transition and receipt fields. The isolated direct edit adapter currently locks the author row with `FOR SHARE`. Review how to implement that lock under the restricted role before mounting. Do not grant broad `users` UPDATE or eligibility writes to make the adapter pass. |
| Designated staff writer service | Proposed execution-only access to narrowly scoped approval/revocation transactions. Add durable staff/session/grant provenance, audit and retry constraints in a separately approved proposal. Never grant the application or worker general direct INSERT/UPDATE on the eligibility table. |

All writer endpoints, approved action/catalogue changes, managed enrollment, SQL proposals, effective grants and worker activation remain held. Before applying the proposed columns, verify that SQL wildcard reads or RETURNING clauses in existing post routes cannot expose revision, approval or other scheduling bookkeeping through their DTOs. No timed visibility fallback exists under the candidate read rules.

## Legacy due rows before cutover

Use `backend/schema-proposals/connect-scheduled-legacy-inventory-v1.sql` only after the DB owner authorizes the exact inventory target. Collect aggregate counts. Distinct legacy Feed, Home/Search and Article predicates can make different sets eligible. Eligibility is not proof that a row was delivered. Correlate aggregate evidence with separately approved response or audit records if prior visibility matters.

After approval, run `psql -X -v ON_ERROR_STOP=1 -f backend/schema-proposals/connect-scheduled-legacy-inventory-v1.sql` through the protected, approved disposable connection. Supply the attested target metadata as startup settings `howdi.schedule_inventory_database`, `howdi.schedule_inventory_database_oid`, and `howdi.schedule_inventory_session_role`. The proposal verifies loopback port 55433, the exact cluster, database, OID, native nonprivileged login and required schema. It runs under repeatable-read read-only isolation with bounded waits, fails on RLS-filtered totals, and rolls back. A role that cannot read the required catalog or source columns produces no receipt. The output contains no identifiers, post body, media or profile data. It includes original status buckets for Post, Article and all other types.

Recommended transition is to keep every historical row intact, remove automatic public visibility for anything still marked `SCHEDULED`, retain authorized owner retrieval, and let the Founder decide the affected categories:

- **Due and eligible under a former public read:** review possible prior audience exposure and whether to notify or offer author review. Keep hidden from public reads at cutover unless a separate authorized publishing decision is made.
- **Due and scoped, inactive, blocked where applicable, or otherwise restricted:** retain original restrictions and records. Decide whether the author needs a private notice or repair path. Keep private until that decision.
- **Due Article or unsupported post type:** preserve the record for the owning workflow. No automatic conversion into a worker-supported post.
- **Missing, non-finite, or inconsistent time, future schedule, or already managed flag:** quarantine from legacy automated publishing. Review invalid records separately, communicate that future legacy schedules will not fire automatically, and treat already managed rows as a separate attestation cohort. No record is automatically enrolled, published, deleted, or rewritten.

The cutover decision, owner experience, and evidence-preservation or notification actions are operational approvals. This handoff performs none of them.

## Committed publication time

The new read capability defaults off and verifies a single exact disposable startup target, runtime role, OID, PostgreSQL timestamp type and column SELECT privilege. It requires `HOWDI_PREVIEW_SCHEMA_READY=1`, `HOWDI_CONNECT_SCHEDULE_READS=1`, sandbox mode and an explicit non-production database allowlist entry. Provide the name and OID as `HOWDI_CONNECT_SCHEDULE_READ_DATABASE` and `HOWDI_CONNECT_SCHEDULE_READ_DATABASE_OID`. Missing configuration, schema or read permission keeps the original query variant. No query in that variant references the new column. The managed timestamp is the database clock value stored by the successful publication transaction and becomes visible with the post at commit. It is independent of the planned time and does not require PostgreSQL commit-timestamp tracking.

- **Feed:** Preserve `created_at` as creation time and expose `published_at`. The managed query uses `COALESCE(schedule_published_at, created_at)` for both the public timestamp and order. `scheduled_for` remains null in the public Feed. The current React Feed uses `created_at` for age and `scheduled_for || created_at` for freshness, so Antigravity should consume `published_at || created_at` for both after runtime acceptance.
- **K5A Home:** Use the same timestamp for public item display and detail, candidate freshness and tie ordering, the hero, and trending articles. Keep `id DESC` as deterministic tie-break. Existing feed cursor sessions keep their previously selected ordering until refresh; their item reads still enforce committed visibility.
- **K5B ordinary Search:** Keep relevance first, then committed time with the same legacy fallback and ID tie-break. DATE-01 Posts/Articles keeps its existing `created_at` filter, ordering, cursor position, and reported `timestamp_basis`. Vibe date search remains on Vibe `published_at`.

## Exact reconciliation guide

From the isolated review commit, extract only these hunks with `git show --format= <review-sha> -- backend/server.js backend/connect-home-k5a.cjs backend/global-search-k5b.cjs backend/preview-db-gate.cjs backend/connect-post-publication-time.cjs`. Review against the actual Antigravity integration base before applying. The three readers depend on the new helper, which uses the preview gate. Preserve unrelated running server, authentication, and React changes.

| File | Incremental hunks |
| --- | --- |
| `server.js` | Add the helper and committed-read state beside the existing K5A/K5B constructors. Compile the Feed timestamp and order at the existing Feed handler. Verify and enable both service variants after the existing skip-bootstrap preview checks, before listener startup. No staff, Customer write or worker route is added. |
| `connect-home-k5a.cjs` | Compile the existing public SQL with the validated timestamp expression. Apply it to the Feed, hero, trending and by-code projections while preserving the published state and audience predicates. |
| `global-search-k5b.cjs` | Change ordinary post and article ordering through the committed read variant. The DATE-01 query remains independently compiled with its original time basis. |
| `preview-db-gate.cjs` | Add only the dedicated scheduled-read flag to the existing exact non-production allowlist policy. The worker opt-in remains separately controlled. |

Do not merge this branch into the serving branch to transfer these changes. Compare the exact hunks against the integration worktree and have Antigravity validate the React timestamp consumer independently.

## Verification and held acceptance

The prior candidate reported 12/12 focused passes and 55/56 adjacent passes. The one adjacent failure is `backend/tests/k5a-home.test.cjs:143`, the legacy Home navigation regex. The assertion was false against `App.jsx` at the earlier starting commit `4a8c01133797c56a477c35489cf4c08daa6f5b6a`; the navigating JSX and assertion stay unchanged in this batch.

After exact disposable authorization, test the two-session publish versus cancel race in both orders, replay and changed-payload conflict, staff decision/revocation versus release, inactive authors, uncommitted and committed visibility through every read surface, and timestamps across the managed and original paths. Record only actual SQL and HTTP results from the authorized disposable run. Keep Personal Goals and its schema, grants, retention and Account A/B proof separate.
