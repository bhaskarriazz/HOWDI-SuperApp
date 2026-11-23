# School HOTS media API contract

**Status:** source contract added; persistence/provider/private-media/learner-policy adapters remain disabled pending owner review.
**Database:** review-only proposal at backend/schema-proposals/school-hots-media-v1.sql. Not a migration; do not execute.
**Scope:** School Space only, authenticated Customer session, tenant selected by X-HOWDI-Space. The header selects a Space; every request re-resolves membership and effective capabilities. Responses are Cache-Control: no-store.

## Routes

All routes are under /api/v8/school. JSON errors use the existing Org HTTP envelope.

| Method and route | Required capability | Request | Success contract |
|---|---|---|---|
| POST /hots/media-jobs | hots.media.request | {year,class,section,subject,topic,objective,age_band,original_asset_ref,idempotency_key} | Job DTO and replayed flag. Original asset ref must be a private library reference accepted by the server-side media store. |
| GET /hots/media-jobs?state=&cursor= | hots.media.read | Optional state queued/running/failed/ready, opaque cursor | {jobs:[safe job DTOs],next_cursor} |
| GET /hots/media-jobs/:code | hots.media.read | HVT-XXXXXX public code | Safe job DTO with captions/checkpoints only after generation is ready. |
| GET /hots/media-jobs/:code/preview | hots.media.review | Public job code | {job,playback:{session_id,expires_at}}; short-lived private playback session only, never a public URL or storage reference. |
| POST /hots/media-jobs/:code/generate | hots.media.generate | Empty body | Starts provider request with deterministic idempotency. |
| POST /hots/media-jobs/:code/retry | hots.media.retry | Empty body | Only a confirmed terminal provider failure can be retried. |
| POST /hots/media-jobs/:code/refresh | hots.media.generate | Empty body | Reconciles provider state; state is queued/running/failed/ready. |
| POST /hots/media-jobs/:code/cancel | hots.media.cancel | Empty body | Queued jobs can be cancelled locally; running jobs require provider-confirmed cancellation. |
| POST /hots/media-jobs/:code/review | hots.media.review | {outcome:reviewed/changes_requested/rejected,corrections?,captions?,checkpoints?} | Job DTO; requester cannot review own work. |
| POST /hots/media-jobs/:code/approval | hots.media.approve | {decision:approve/reject,reason_code} | Approval result; approver differs from requester and teacher reviewer. |
| POST /hots/media-jobs/:code/assignments | hots.media.assign | {year,class,section,student?}; student is school admission number | Assignment public code/status/age band/target; requires approved media and trusted learner-policy decision. |
| GET /hots/assignments/:code/content | self.view plus server-verified learner permission | Public assignment code | Approved learning package and short-lived playback session. No media URL, storage ref or internal ID. |
| POST /hots/assignments/:code/progress | self.view plus server-verified learner permission | {state:started/paused/completed,checkpoint_code?} | Assignment progress. Checkpoint must belong to the approved package. |

## Permission and fail-closed errors

- 401 SIGN_IN_REQUIRED: no authenticated HOWDI session.
- 400 SPACE_REQUIRED: missing Space selector.
- 403 NOT_A_MEMBER: selected school membership is not active.
- 403 NOT_ALLOWED: current server-derived capability is absent.
- 403 LEARNER_NOT_ELIGIBLE: trusted learner policy did not verify active school enrollment, age band and applicable permission.
- 403 GUARDIAN_OR_TEACHER_REQUIRED: age band 2-5 lacks verified adult operation and consent.
- 404 NOT_FOUND: job or assignment is absent in the resolved tenant; cross-tenant records appear missing.
- 409 ILLEGAL_TRANSITION, RETRY_NOT_ALLOWED, SECOND_PERSON_REQUIRED, ALREADY_ASSIGNED: state, independence or replay guard rejected the action.
- 422 ORIGINAL_ASSET_REJECTED / LEARNER_POLICY_REJECTED: private asset or assignment policy validation failed.
- 503 HOTS_SCHEMA_UNAVAILABLE: owner-approved proposal is not installed or required columns are missing.
- 503 HOTS_PRIVATE_MEDIA_UNAVAILABLE: approved private asset store is absent or rejected a reference.
- 503 HOTS_PROVIDER_UNAVAILABLE: no approved generation provider.
- 503 PROVIDER_OUTCOME_UNCERTAIN: provider outcome is ambiguous; never retry until lookup by provider job reference or saved idempotency key reconciles it.
- 503 HOTS_LEARNER_POLICY_UNAVAILABLE / PRIVATE_PLAYBACK_UNAVAILABLE: age/permission/consent or private playback adapter is not installed.

Permission checks precede tenant writes. Error messages omit provider details, personal data, storage references and internal IDs.

## Server-side adapter contracts

- hotsMediaStore.inspectOriginal({tenantCode,actorUserId,assetRef}) establishes ownership, school tenant, retention status, size and allowed video MIME. It returns only acceptance, tenant code, opaque artifact reference, SHA-256, MIME and size.
- hotsProvider.start({tenantCode,jobCode,topic,objective,ageBand,originalAsset,idempotencyKey}) must support idempotency. A timeout is uncertain, not a rejection. getStatusByIdempotency is required when start timed out before returning a provider job reference.
- hotsMediaStore.inspectGenerated validates provider output into a tenant-owned private artifact. No generated result is ready before this succeeds.
- hotsMediaStore.createPlaybackSession creates a viewer-bound short-lived private session identifier, not a public URL. Provider/storage tokens never enter API DTOs or audit.
- hotsLearnerPolicy.validateAssignment returns accepted tenant/age-band match and an opaque policy decision reference.
- hotsLearnerPolicy.resolveLearner binds the authenticated account to an active student and independently verifies permission and actual age band. The student content/progress routes deliberately reject the 2-5 band; teacher preview is the only source path for adult-operated review today. A guardian-operated content/progress route also needs an approved active-link and media-consent contract; current guardian consent scopes do not include HOTS. The current school student schema has no DOB/age-band field, so learner access remains disabled until trusted age and consent sources are approved.

## Synthetic fixtures for CW2

Use only synthetic records in a disposable organisation DB: School A / Section 4-A / subject MATH, synthetic teacher requester @teacher-a, different teacher reviewer @teacher-b, different principal approver @principal-a, learner A age band 6-9, learner B in another school, one private test original video, and provider mock returning queued/running/failed/ready or an ambiguous timeout. Do not create session rows directly; use authenticated HOWDI test login. Verify School B cannot enumerate School A records, learner B cannot read School A assignment, and runtime cannot access cross-tenant artifacts.

## Open deployment dependencies

1. School owner and DB owner review the DDL/RLS/trigger/grant proposal, then authorize disposable PostgreSQL validation. No persistent DDL is included in this change.
2. Approved video provider, private object store, retention/deletion adapter and secure playback proxy.
3. Trusted age/guardian-consent policy source. Existing howdi_school_students has no date-of-birth or verified age-band field; client-supplied age is never accepted.
4. School-owner-reviewed capability-to-role mapping and child-safety review/retention policy.
