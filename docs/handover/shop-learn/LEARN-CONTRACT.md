# CW2 Learn completion handoff — 12 November 2026

Base: `35a95d64499e0a5f076d90056f336bf0e05f6004`. Isolated branch: `cw2/learn-completion-20261112`.

Reused existing course discovery, free enrolment, lessons/progress, quizzes, batches, doubts, practice submission and Skill Passport APIs. No second School or assessment database was created.

Implemented: module-local live-session fencing and account/session route/form reset; connected existing Teacher Workspace to real owned courses, learner practice, doubt threads/replies and saved batches; removed hardcoded learners/questions/timetables and optimistic local approval. Review/reply success requires confirmed backend success. Zero scores remain zero. Missing legacy inbox integration is labelled unavailable rather than claiming an empty authoritative inbox. Teacher tabs support Arrow/Home/End and roving focus. Course creation reuses the accepted ZSheet containment. Same-session refresh preserves the draft; a new account discards it. Existing TCH004/005/006/007 builders are reused under the guarded Learn router; their existing visual-proposal labels remain intact.

## Actual backend correction

`backend/learn-teach-v8.cjs`: work approval previously COMMITted submission and verified Passport evidence before writing the audit via the pool. An injected audit outage reproduced the defect over authenticated HTTP: status 500, but APPROVED and VERIFIED persisted. The audit now uses the transaction client before COMMIT. Reproduction: 11 pass / 2 fail before; 13/13 pass after, including rollback, recovery, score zero and revocation. No schema or migration change.

Existing teacher role/profile, ownership, private doubts, server-side quiz evaluation and test-before-income contracts are preserved. Submitting practice never auto-verifies it. Payment, payout and live-video paths remain unavailable.

## Tests and fixture safety

Root lockfile: `npm ci --ignore-scripts`; build `npm run build --workspace apps/customer`. Current repository has no backend lockfile; installed dependency versions are captured separately. No production reproducibility claim is made for unpinned backend installation.

`backend/tests/learn-review-atomic-pg.cjs` requires explicit `WORKER_PG_URL` and `TEST_RUNTIME_DATABASE_URL` for the SAME new loopback `cw2_*_preview` fixture. Existing owner bootstrap is run once with customer-preview/sandbox and `HOWDI_SCHEMA_BOOTSTRAP_ONLY=1`; restricted runtime uses `HOWDI_PREVIEW_SCHEMA_READY=1`, `MONEY_DISABLED=true`. No migration runner or disputed 0036. Fixture owner alone installs the temporary fault trigger; production requests run through the real server and restricted database role.

Browser fixture `/tests/browser/shop-learn/` mounts actual ZenHost and Learn/Teacher components. `MODULE_TARGET=learn`, `FIXTURE_BASE`, `EVIDENCE_DIR`, optional `PLAYWRIGHT_MODULE`/`CHROMIUM_PATH`; `FOCUS_CASE` and `FOCUS_WIDTH` select affected cases only. Browser data are synthetic intercepts, separate from real HTTP/PG acceptance. New source does not alter App, ZenHost, ZenKit, Work adapter, Move, Spark or School files.

## Remaining integration dependencies

The chosen active backend recovery base does NOT include Gemini's later School corrections `805d9d7` and `061916b`. Four School components differ: SchoolMore, SchoolScreens, SchoolShared and SchoolTools; schoolApi.js and the accepted School journey tests must travel with the original package. CW2 has not copied, rewritten or independently reimplemented those corrections. Gemini must reconcile that accepted package into the final integration lineage.

Shared-server preview policy still does not route privileged `/api/admin/v8/roles/*` decisions. Teacher approval/profile provisioning in HTTP fixtures was explicit synthetic owner setup; it is not end-to-end Admin onboarding acceptance. Privileged Teacher approval/course enforcement and protected integration require coordination with Main, not a new unauthorised role or route bypass. Hosted Learn verification remains outstanding.

## Existing reporting integration completed

The shared ContentReport control now connects products/courses to the existing `/api/connect/trust-moderation/report` endpoint and the existing Admin moderation queue. It reuses approved `REPORT_REASONS`, normalizes the self-harm label to the accepted `SELF_HARM` wire format, never supplies a reporter identity and uses the module's live session fence. Confirmed, error/retry, guest and pending-logout states are explicit. Reports do not promise automatic content removal. Labels have a minimum 44px target and the existing ZSheet contains focus.

Authenticated restricted-PG HTTP: 14/14 PASS, including spoofed reporter ignored, retry deduplication, product/course persistence, revoked session refusal and visibility in the existing individual-MFA/global-grant Admin queue. Mounted browser: seven new report cases per module (four widths, two stale-dispatch boundaries, error/retry), zero page errors. No shared handler, schema or Admin source was modified. Remaining Admin dependencies concern new Shop review intake/UI and privileged Teacher approval/course enforcement, rather than the already working report queue.
