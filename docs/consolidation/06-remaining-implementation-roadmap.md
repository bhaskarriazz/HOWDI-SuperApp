# 6. Remaining implementation roadmap (proposal — nothing here is authorised)

Sequencing principle: shared infrastructure and P0/P1 integrity items first, then module completion that reuses them, then provider adapters without activation, then approval-dependent features, then verification. Batch numbers are placeholders for ordering; the founder may split or merge them. Each batch must begin with a read-first step and end with a local commit, focused tests and the standard report.

## Batch 27 — Security prelude, Work lifecycle, shared support, profile categories (Wave A)
Matches the handoff's proposed Batch 27 with the reconciliation findings added. **Preconditions from handoff §10 are now met except founder approval**: Work routes confirmed (works-worker-me-pg 19/19), duplicates identified (DEP-041), support infrastructure mapped (DEP-022), profile-category access rules identified as needing a founder decision (DEP-057 — Claude will connect categories only, not reputation/social graph).

| Part | Objective | Screens | Reuse | New routes / migrations | Security | Tests | Done when |
|---|---|---|---|---|---|---|---|
| 27-0 Security prelude | Close DEP-011 (Razorpay path under a code gate, 503 until approved), DEP-012 (remove/guard arbitrary self-credit), DEP-010 (account_status check in `getSessionUserFromRequest` or a single shared viewer; verify first), DEP-014 (`/api/db-test` behind admin), port DEP-002 (vendor-register fix) onto HEAD | none | existing gates, `admin-route-policy` | none | all four are integrity items | new asserts in v8-customer-gate / security-batch2 / stage2b; adm-routes | each gap has a failing-then-passing test |
| 27-A Work | Non-financial job lifecycle on `works-v8.cjs`: customer request → worker accept/decline → arrangement (hourly/daily) → check-in/out evidence → completion → customer confirmation → dispute record; wire TA01/W* screens | W01–W12, TA01, ZenWorkWorker/Book | works-v8 bookings/reschedule/notices, `notify-gate`, works audit events, consent pattern | extend `works_*` tables (new migration under the works ensureSchema or `backend/migrations/0028_*`); no wage/payout | worker privacy, location consent, PIN integrity | **new real-server suite** for the lifecycle (DEP-054) | lifecycle test green; legacy `quote-response`/`reschedule-response` either implemented or UI path retired (DEP-056) |
| 27-B Shared support | Decide and implement one case contract (shape of `howdi_ride_cases` + event log) with module/reference fields; add staff reader + resolution for Works issues/reports; leave the three legacy `support_tickets` untouched | RID008, Works issue screens, SUPACC1 (read) | rides-v8 cases, admin-moderation claim/assign pattern, admin route policy (`support.case.*` actions exist) | `backend/migrations/0028_support_cases.sql` or extend rides SQL; `GET /api/v8/support/cases` (own), admin `/api/admin/v8/support/cases*` | opener-only read; staff via route policy; no customer PII in list rows | rides-driver-pg extension + new admin suite | Move + Works cases visible to staff with audit |
| 27-C Profile categories | Connect `GET/PATCH /api/connect/profile-categories` to the approved profile-edit screen; owner-only edits | G24 / ADR1 / connectPrefs | existing route (server.js:48221) | none | no reputation/social-graph exposure (DEP-057 decision pending) | k5e-pg extension | category edit round-trips |
| 27-T Test repair | Fix or retire the 7 stale hermetic harnesses and the stale `org-pg/server/actual-server` fixture (DEP-074, DEP-052) | — | — | — | — | — | red = real |

Exclusions: payouts, settlement, publishing, new identity systems, minors, redesign, deployment.

## Batch 28 — Notifications and audit consolidation (Wave A)
Route all emitters through `notify-gate`/`NT.emit` (me-v8, works-v8), remove dead shadowed `/api/notifications` handlers, make one "my notifications" read, define a notification-kind registry, evaluate `origin/claude/notif-foundation` for the Zen bell (DEP-005, DEP-015). Add a cross-module audit reader over the org chain plus an adapter for flat event tables (DEP-029). Tests: k5e notification suites, org-pg 04, new reader tests.

## Batch 29 — Identity hardening decision batch (Wave A / C)
Founder decision on DEP-001 first. If adopt: port `backend/auth/*` and `backend/identity/*` from `codex/phase2` onto HEAD as modular handlers (no merge of unrelated history), with their PG tests; email OTP and Google linking remain disabled until provider/consent contracts. Deduplicate @handle resolution into one helper (DEP-040). Session revocation/suspension end-to-end test.

## Batch 30 — Organisation completion (Wave A/B)
Config Studio storage + permission-aware publish (design note first, DEP-032); production org-admin role mapping and `HOWDI_ADMIN_REQUIRE_STAFF` cut-over (DEP-033); housekeeper invite label; `branch_hours` vs `hot_hours` decision (DEP-043); org reports/exports with export permission. Tests: org-pg 06/25 extensions.

## Batch 31 — Store, Grocery, Hospitality operations (Wave B)
Reorder→PO suggestions, PO amendments, inventory alerts, cross-branch reports (DEP-059); batch-tracked return inspection/restock, post-delivery disputes via the Batch 27 case contract, Shop↔Grocery inventory reconciliation design (DEP-060, DEP-028); hospitality early checkout/mid-stay changes, overnight hours (DEP-058). Tests: org-pg 12/13/15/16/25 extensions.

## Batch 32 — School/College and Learn (Wave A/B)
College structures (semesters, credits, programmes, enrolment, transcripts) as a School OS extension (DEP-062); timetable substitutions; notes attachments (needs DEP-021 media route); School notifications via notify-gate; teacher-authoring real-server suite (DEP-050); `/api/teacher/*` retire-or-cover decision (DEP-051). Tests: school-pg, v8-customer-pg/12.

## Batch 33 — Connect, Creator, Events, Community, Sports (Wave A/B)
Per-capability contract review of the 10 BACKEND-ONLY Connect routes (DEP-025) and `/api/connect/prompts` (DEP-023); Vibes dead UI paths retire-or-implement (DEP-024); creator rights human review queue on `admin-moderation` (DEP-064); sports moderation/verification and player reporting (DEP-063); event/community operational enhancements. Tests: k5e-pg, v8-customer-pg/14–15, admin-moderation-pg.

## Batch 34 — Media and search foundations (Wave B)
Serving route for `/api/v8/media/*` with owner/tenant checks, one upload policy, retention plan (DEP-021); organisation/event/hospitality search types in K5B behind opt-in flags (DEP-031). Tests: new media-pg, k5b-pg.

## Wave C — Provider adapters, no activation (each its own batch, founder-ordered)
Spark provider adapter interface + mock conformance tests (DEP-066); SMS/email/push delivery adapter behind notify-gate (DEP-030); Move real-time/location contract stubs (DEP-067); payment adapter in isolated test environment **only when authorised** (DEP-003, DEP-072). Every adapter ships disabled with a test proving the off state.

## Wave D — Approval-dependent (blocked until separately approved)
HPay live activity; public website publishing; regulated pharmacy; minors/guardian lifecycle; deceased/memorial; permanent deletion; paid ticketing/creator payouts/commissions; professional verification. Not scheduled.

## Wave E — Final integrated verification
See `07-final-verification-and-release-gate-plan.md`.

## Explicit founder decisions needed before scheduling
1. DEP-001 adopt/port/retire the `codex/phase2` auth+identity work.
2. DEP-004 git history purge (requires force-push).
3. DEP-041/042/051 retirement schedule for legacy Works and Learn generations and `/api/teacher/*`.
4. DEP-057 access contract for reputation/social-graph exposure.
5. DEP-024/056 retire the legacy Vibes/Works UI paths with no backend.
6. DEP-031 public directory policy.
7. Visual acceptance of the 180 PROPOSAL-LIVE screens (ledger 04), in whatever order the founder prefers.
