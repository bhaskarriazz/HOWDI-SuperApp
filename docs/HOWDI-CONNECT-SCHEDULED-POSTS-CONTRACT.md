# SCHED-01 Connect scheduled posts

The candidate includes an unmounted owner edit adapter, a bounded worker tick, and two unapplied PostgreSQL proposals. The visibility corrections are isolated code for review. A worker tick publishes only eligible plain-text General Posts. Initial managed scheduling, owner cancellation and rescheduling routes, and the worker remain unmounted.

## Source and immediate blocker

Connect posts use `howdi_community_posts.post_status` and `scheduled_for`. At the starting checkpoint four read paths could expose due `SCHEDULED` rows before a commit. This candidate changes Feed, K5A Home, K5B search, and the shared post visibility predicate to require `PUBLISHED`. Past schedule timestamps no longer make rows discoverable. Both SQL and the Home/Search application projections apply the new rule. The author still has the existing authenticated owner lists and numeric Article draft/schedule detail. That Article detail derives the viewer from the verified session.

The legacy Post create and Article create/edit paths now return `503 SCHEDULED_PUBLICATION_UNAVAILABLE` for a new scheduled write. They do not silently publish or save it as scheduled. A replay of an existing Post creation still resolves its original record. The existing creator `/api/connect/scheduled-announcements/run-due` remains a separate notification feature. Article publication and Story expiry are outside the worker scope.

Legacy due rows that were already public become hidden from the affected reads if this patch is deployed. Review their disposition with the Founder before cutover. The proposal does not enroll those rows or transition them to `PUBLISHED`. Ordinary published content, audience, private-profile, block and subscriber rules remain in place. The original read variant keeps its historical `created_at` basis and references no unapplied columns. The managed read variant uses the verified `schedule_published_at` column for feed freshness/display and ordinary search ordering, with creation-time fallback. DATE-01 Posts/Articles retains its explicit `created_at` basis and Vibe retains its own `published_at`. See [the incremental release handoff](HOWDI-SCHEDULED-POSTS-RELEASE-HANDOFF.md) for the approval decision, legacy inventory and exact timestamp hunks.

## Exact server.js handoff for Antigravity

Use the review commit's `git show --format= <review-sha> -- backend/server.js` to obtain only these hunks. Reconcile each against the actual integration head and the dirty local server changes in a separate worktree. Apply the Home and Search changes with the matching server changes.

| Anchor in `backend/server.js` | Contract |
| --- | --- |
| `connectPostVisibleSql` | Default is `PUBLISHED`. A single explicit owner opt-in accepts DRAFT/SCHEDULED for the verified owner. Audience and block expressions stay in the same predicate. |
| `GET /api/connect/feed` projection, WHERE and ORDER BY | Require `PUBLISHED`, preserve `scheduled_for` in the response shape as null, and use creation time with ID tie-break until schema-aware ordering is approved. |
| `POST /api/connect/posts` status handling / INSERT / success | Refuse new `SCHEDULED` at 503 after the existing replay lookup. Store no planned time in newly created ordinary posts. |
| `POST /api/connect/articles` and numeric Article PATCH | Refuse `SCHEDULED` at 503 while the managed route is unavailable. |
| Numeric Article GET | Resolve the actor through `getSessionUserFromRequest` and opt into owner draft preview. No identity from URL parameters. |

## Proposed route and DTO

Use a versioned action on an existing Connect Post and its current typed `PST-` key. Proposed `POST /api/connect/posts/:public_key/schedule` accepts `{ action, expected_revision, scheduled_for? }` and a single `Idempotency-Key`. The adapter separates `action` before calling `normalizeScheduleCommand`. Schedule and reschedule require a valid future offset-bearing date-time. Cancel has no `scheduled_for`. Normalize to UTC, retaining an instant through browser timezone changes. For an explicit edit, present the selected region/disambiguation in the caller before converting to an instant. Never infer a timezone from an offset-free string. The verified Customer session supplies the actor. Resolve the typed post reference and lock/verify the row by its owner. Do not accept an account ID in the DTO.

The isolated edit adapter implements `cancel` and `reschedule`. Initial `schedule` remains unmounted. On success return HTTP 200 with `{status:"success", action, replayed, post:{public_key,post_status,revision,scheduled_for,published_at}}`. The nested object is the recorded mutation result, so after a replay refresh current state. A later publish does not rewrite an earlier cancel or reschedule receipt. No internal user or post IDs.

| Outcome | HTTP and code |
| --- | --- |
| Session absent or rejected | 401 `SIGN_IN_REQUIRED` |
| Missing post, deleted post or wrong owner | 404 `POST_NOT_FOUND` |
| Publication has committed or status is already `PUBLISHED` | 409 `POST_ALREADY_PUBLISHED`. Keep the published post. The client offers the ordinary separate owner controls if available. |
| Legacy record outside the reviewed schedule lifecycle | 409 `SCHEDULE_NOT_MANAGED` |
| No longer pending | 409 `SCHEDULE_NOT_PENDING` |
| Stale revision or last-moment change | 409 `SCHEDULE_VERSION_CONFLICT` or `SCHEDULE_WRITE_CONFLICT`. Refresh and confirm before a new operation. |
| Same key with different command | 409 `IDEMPOTENCY_KEY_COLLISION` |
| Invalid command/date or missing key | 400, or 428 `IDEMPOTENCY_REQUIRED` |
| Storage, receipt or clock unavailable | 503. Retry an uncertain request using the original key and command. |

## Atomic cancellation and rescheduling

- Cancel applies only to a managed, still-unpublished `SCHEDULED` post at the expected revision. It returns the same post to `DRAFT`, clears `scheduled_for` and increments the revision. It retains the post, its public ref, content and attachments. There is no delete, soft delete or unpublish operation in this path.
- Reschedule has the same owner, state and revision checks. It replaces `scheduled_for` using a future UTC instant and increments the revision. The target time is checked against the database clock after locking and again in the update. Old approval no longer matches the new revision.
- Use the same authoritative post row lock for publish, cancel, reschedule and content changes that invalidate eligibility. If publication commits first, cancel and reschedule return `409 POST_ALREADY_PUBLISHED` without changing the post. If cancel commits first, the publisher sees a draft. If reschedule commits first, the publisher rechecks the new revision, due time and approval. Neither can proceed from a snapshot read before taking the lock.
- The adapter locks the authenticated owner’s row through its typed ref before looking up the replay receipt. The write checks owner, expected revision, managed state, scheduled status and absence of actual publication in SQL. The receipt is claimed and finalized in the same transaction as the state change. A failed finalization rolls back both. An uncertain commit is resolved by retrying the same key and payload.

### Required storage review

- The proposed authoritative post-row fields used by the adapter are `schedule_managed BOOLEAN`, positive `schedule_revision INTEGER` and nullable `schedule_published_at TIMESTAMPTZ`. The managing workflow must persist these fields, bump revision on every relevant edit, and preserve actual publication evidence even when a later operation changes status. Legacy rows are not automatically enrolled. A legacy row whose due time made it visible through the old read paths needs a separate disposition before any rollout.
- The proposed `public.howdi_connect_schedule_operations` stores `owner_user_id`, `key_sha256`, `payload_sha256`, `result_status`, `result_revision`, `result_scheduled_for` and `completed_at`. Use a unique key on `(owner_user_id,key_sha256)` and constrain the all-pending versus completed receipt shapes. Completed cancellation has state `DRAFT` and no scheduled time. Completed rescheduling has state `SCHEDULED` and a scheduled time. Define the retention window before pruning receipts so uncertain commits remain replayable. Existing Connect create receipts do not store a scheduled edit response.
- The owner and worker must use reviewed privileges and a compatible lock order where both need account and post locks. Schema constraints, revision invalidation, eligibility, old-row visibility and native race proof remain the release gates. The proposed storage has not been applied.

## Durable worker and approval scope

`backend/schema-proposals/connect-scheduled-posts-v1.sql` proposes state-shape checks, an indexed eligible queue, edit receipts, owner-controlled revision approvals, and a version trigger. Every managed row update invalidates the previous approval. The trigger fences ordinary pending-to-published edits and serializes poll attachment on the same post lock. The durable approval requires affirmative moderation, audience, safety and publish authority, plus a valid expiry. It binds to the exact revision and may only be revoked. No existing workflow is authorized to mint those positive approvals. A designated trusted approval authority and its revocation path are required before managed scheduling can be opened.

`backend/schema-proposals/connect-scheduled-post-worker-v1.sql` proposes the restricted `public.howdi_connect_publish_due_v1(integer)` function. In one READ COMMITTED transaction it selects an ordered batch of due, approved rows with `FOR UPDATE SKIP LOCKED`. With each post lock held, it reads and share-locks the active author and current approval in that order. It rechecks the supported scope under the post lock. The only publish mutation changes `SCHEDULED → PUBLISHED`, clears the planned field, stores the database clock value and increments revision. Cancel and reschedule use the same post lock. A crash before commit leaves work claimable. A retry after commit skips the published row. No notification, outbox or external effect is part of the tick.

The definer must be the approved existing post-table owner. The dedicated login `howdi_connect_schedule_worker` must be separately provisioned and attested, with no role memberships or direct source table privileges. Its proposed grant is EXECUTE on the worker function. The SQL checks the installed source relations and the receiver role, fixes the search path, and revokes PUBLIC execution in the same transaction. Ordinary creator permissions for schedule edit receipts and new post metadata require a separate least-privilege approval. The proposals contain no role creation and are outside `backend/migrations`.

`backend/connect-scheduled-post-worker.cjs` exports `createScheduledPostWorker({pool,env}).runOnce({limit})`. An authorized operator supplies a dedicated pool with connection and query deadlines. One explicit tick accepts 1–25 rows. It requires `HOWDI_CONNECT_SCHEDULE_WORKER=1`, sandbox mode, explicit non-production `NODE_ENV`, an exact existing preview allowlist entry, and `HOWDI_CONNECT_SCHEDULE_WORKER_DATABASE` and `HOWDI_CONNECT_SCHEDULE_WORKER_DATABASE_OID`. The live connection must match the name, OID, loopback endpoint, port 55433 and dedicated login. Importing the module starts no timer or connection.

Before any approved disposable installation, the owner must attest the exact cluster, database, OID, role and relation ownership, and configure `howdi.schedule_proposal_disposable_database` and `howdi.schedule_proposal_database_oid` in the isolated apply session. Review SQL dependencies and effective direct privileges first. If approved to clean up a disposable installation, first stop the tick and remove function access, then drop the worker functions and the schema proposal's triggers, functions, index, tables and added columns in dependency order after verifying the exact objects. Never relabel a published post as part of cleanup or rollback. A serving cutover needs separately approved recovery and preservation of publication evidence.

Required disposable PostgreSQL acceptance includes authorized writes and reads, old or wrong owner denial, two concurrent workers, cancellation/reschedule races, content edits invalidating approval, uncertain commit recovery, stable replay after a due time, author deactivation, and no public visibility before commit across all four read paths. Story expiry stays unchanged. A future Story worker must use one single actual-publication timestamp and an expiry 24 hours later in the same transaction.

Focused worker and visibility verification uses `node --test backend/tests/connect-scheduled-post-worker.test.cjs backend/tests/connect-scheduled-publication-visibility.test.cjs`. These tests use simulated Node transactions and inspect the SQL source. They do not parse or run the proposals on PostgreSQL. The existing `connect-scheduled-post-edit.test.cjs` covers the owner adapter. Native acceptance must run two real worker sessions, exercise edit and release in both lock orders, prove that late cancel preserves published content, confirm stale/expired/revoked approval and inactive author denial, and verify crash rollback and retry. Check guest, owner and second-account visibility through Feed, Home and search before and after commit. Worker activation remains held pending those receipts, the approval writer, the legacy-row decision, and integration of the actual publication timestamp.
