# School Video — rev 2 (aligned to the tracked School core)

Owner: Claude Code. GitHub: HOWDI-SuperApp #75. Status: implemented on an isolated branch and tested on a disposable database.
NOT merged, NOT pushed, NOT deployed, NO migration executed on any shared or production database.
Q-007 HOLD. M0.1-C BLOCKED.

## 1. Branches and SHAs

| Item | Value |
|---|---|
| Baseline (integration candidate, tracked School core and migrations 0001–0033) | `86a17a74602c4031899db81f5e75bdcca18f5ff4` (HOWDI-SuperApp; reachable from `claude/q009-q010-final-contracts`) |
| Original MVP, preserved unchanged | `claude/q014b-school-video-mvp` @ `f13acd8d567d4f4c816bb8fcc9a412189d620e3c` (base `9f4c05f`, a different history) |
| This rev-2 work | `claude/q014b-school-video-rev2`, a new local branch created from the baseline `86a17a7`. Commit SHA: see §11. |

The original `f13acd8` is not rewritten, not reset and not cherry-picked. Rev 2 re-implements the slice on the baseline, so it is a new commit, not a rebase. The protected `q012-b` commits are not present in this checkout and were not touched.

## 2. Changed files (rev 2, relative to the baseline)

| File | Change |
|---|---|
| `backend/migrations/0036_school_video_mvp.up.sql` | NEW. Six capabilities; grants to existing bundles; five tenant-scoped tables; tenant/year consistency triggers; FORCE RLS. |
| `backend/migrations/0036_school_video_mvp.down.sql` | NEW. Removes only what 0036 created (see §5). |
| `backend/school-video/school-video-service.cjs` | REWRITTEN for School-core identity, sections, subjects, students and guardian consent. |
| `backend/school-video/school-video-routes.cjs` | REWRITTEN. Prefix `/api/v8/school/video`. Section and membership routes removed (School core owns them). |
| `backend/school-video/school-video-storage.cjs`, `school-video-tokens.cjs` | Unchanged from `f13acd8`. |
| `backend/school-video/samples/sample-lesson.json` | Updated to the new routes and to core-owned setup. |
| `backend/school-video/samples/captions-en.vtt` | Unchanged. |
| `backend/tests/school-video-pg/*` | REWRITTEN for the baseline world (seven database suites plus the unit suite). |
| `backend/package.json` | One script line: `test:school-video`. |
| `docs/school/SCHOOL-VIDEO-REV2.md` | This document. |

Not changed: `server.js` (mount instructions in §8), any existing School-core or Organisation source, any existing migration (0001–0033), any existing test. `apps/customer/dist/` is an untracked build output that predates this work and is excluded from the commit.

## 3. Mapping to the School core (what was reused, what was removed)

| Slice concept | Previous (f13acd8) | Rev 2 (School core) |
|---|---|---|
| Identity | organisation membership id | account `users.id` (as the core keys people); role from the membership's bundle |
| Section | stand-in `howdi_school_video_sections` | `howdi_school_sections` (via class → year), selected by `{year, class, section}` like homework |
| Section membership | stand-in members table | removed. Student: `howdi_school_students` (`user_id`, `section_id`, `status='active'`). Teacher: `howdi_school_section_subjects.teacher_user_id` or `howdi_school_sections.class_teacher_user_id` |
| Subject | free text | `howdi_school_subjects` (FK, year-scoped), selected by code |
| Year | none | `howdi_school_years` (FK), selected by name; assignment requires the section's year to equal the lesson's year |
| Guardian | none | `howdi_school_guardian_links` (active, `guardian_user_id`) + newest `howdi_school_consents` row for scope `video_progress` granted |
| Progress | keyed by membership | keyed by the core student row (`howdi_school_students.id`) |
| Homework | none | none in this slice (see §9, D5) |
| Capabilities | `school.sections.manage` and bundle inserts | six `school.video.*` capabilities, granted to the existing core bundles only |

Reused without change: the Organisation tenancy, memberships, row-level security pattern, the audit chain, the readiness gate, the role bundles and the School-core routes.

## 4. Role grants (existing bundles; no bundle is created)

| Bundle (school kind) | Video capabilities granted |
|---|---|
| principal | view, review, publish, assign |
| school_admin | view, publish, assign |
| hod | view, author, review, assign |
| teacher | view, author, review, assign |
| student | view, progress |
| guardian | view (visibility still requires an active link and a granted `video_progress` consent) |
| owner, accountant | none |

Authoring also requires teaching the lesson's subject in that year. Assignment by a teacher requires teaching the section (subject teacher or class teacher).

## 5. Rollback safety (the check the directive asked for)

`0036_school_video_mvp.down.sql` removes only:
- its five tables, their triggers and its two functions;
- the six `school.video.*` capability rows and the grants that reference those codes.

It does not touch: any role bundle, any membership, any tenant, any School-core table or row, any Organisation table, row-level security on any existing table, or the School-core consent scope list. It contains no `NO FORCE`, no `DISABLE ROW LEVEL SECURITY` and no `DROP POLICY`.

Proven by suite `07-rollback-preserves-school-core.test.cjs`: content hashes of every School-core and Organisation table, the core capability and grant sets, RLS flags, and policies are identical before the rollback, after it, and after re-applying 0036. Only the video tables and the six video capabilities change.

## 6. Migration plan (no migration executed on any shared database)

1. Confirm the candidate line and the migration number (D1, D2). Provisional: `0036`. `0034` is not used. `0035` is unused on the baseline but is left free.
2. Apply `0001`–`0033` as they are on the candidate (unchanged).
3. Apply `0036_school_video_mvp` (rev 2). It is additive: no existing row or constraint changes.
4. Run `npm run test:school-video` and `npm run test:org` and `school-pg` against that environment's `_preview` database. Do not run against production.
5. Rollback, if ever needed on a disposable database: `down --to 0033 --confirm`. Verified in suite 07.

Renumbering: if Claude Main chooses another number, rename the two files and the `0036` references in §5 and in the suites; no other change is needed.

## 7. Routes (`/api/v8/school/video`, all require the session and `X-HOWDI-Space`)

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/me` | any member | Role and capabilities |
| GET | `/lessons` | any member | Lessons visible to the caller |
| POST | `/lessons` | author | Create a draft: `{title, year, subject, description?, board?, chapter?, topic?, language?}` |
| GET | `/lessons/{LSN}` | visible | Detail (video state and sections for the author and admins) |
| PATCH | `/lessons/{LSN}` | author | Edit metadata while draft or changes requested |
| POST | `/lessons/{LSN}/uploads` | author | Declare kind, type, size, language; returns an upload token |
| PUT | `/uploads/{token}` | token holder | Raw body; checks type, length and magic bytes |
| POST | `/lessons/{LSN}/submit` | author | Draft to in review |
| POST | `/lessons/{LSN}/review` | reviewer (not author) | `{decision, reason_code?, comment?}` |
| POST | `/lessons/{LSN}/publish` | principal, school_admin | Approved to published (captions required) |
| POST | `/lessons/{LSN}/unpublish` | principal, school_admin | Published to unpublished |
| POST | `/lessons/{LSN}/assignments` | assigner who teaches the section | `{year, class, section}` |
| POST | `/lessons/{LSN}/assignments/remove` | same | `{year, class, section}` |
| GET | `/lessons/{LSN}/playback` | visible | Short-lived stream paths (10 minutes) |
| GET | `/media/{token}` | token holder | Stream with byte ranges (206/416), `no-store` |
| GET, POST | `/lessons/{LSN}/progress` | student (own record) | Read or record progress |
| POST | `/ai-jobs` | author | Contract only: `503 AI_PROVIDER_NOT_CONFIGURED` |

Removed from f13acd8: `/sections`, `/sections/{SEC}/members`, `/lessons/{LSN}/assignments/{SEC}` (DELETE). School core owns sections and people.

Responses expose `LSN-` codes, School-core year, class and section names, and subject codes. They expose no internal ids, storage keys, paths or account ids.

## 8. Integration instructions (for the authorised candidate only)

Mount in `backend/server.js`, next to the existing School routes, and call it before the School handler so the prefix is matched first:

```js
const { createSchoolVideoV1 } = require('./school-video/school-video-routes.cjs');
const { createStorage } = require('./school-video/school-video-storage.cjs');
const schoolVideo = createSchoolVideoV1({
  pool, viewer: getCustomerSession, resolveUserByHandle,
  storage: createStorage({ driver: 'local', root: process.env.SCHOOL_VIDEO_STORAGE_DIR }),
  tokenSecret: process.env.SCHOOL_VIDEO_TOKEN_SECRET,
  maxVideoBytes: Number(process.env.SCHOOL_VIDEO_MAX_BYTES) || 200 * 1024 * 1024,
});
// in the dispatcher, before the School handler:
if (await schoolVideo.handle(req, res, url)) return;
```

Environment: `SCHOOL_VIDEO_TOKEN_SECRET` (32+ characters, secret store), `SCHOOL_VIDEO_STORAGE_DIR` (private, outside the web root). Do not set `S3` settings: the S3 driver is declared and refuses every call.

## 9. Open decisions (cannot be resolved in code)

| # | Decision | Owner | Effect if unresolved |
|---|---|---|---|
| D1 | Integration line: baseline `86a17a7` and re-application of this work as a new commit | Claude Main | No integration |
| D2 | Migration number. Ledger checked on 6 Nov across all 86 remote branches: `0034` is `org_web_studio_drafts` and `0035` is `org_web_theme_submissions` (Codex Q-012-C branches). `0036` to `0040` are unclaimed on every remote branch; `0072` is `admin_staff_audit_owner` on a Claude Main branch. `0036` stays provisional until Codex confirms unpushed local work. | Claude Main with Codex Main | Version clash if not settled |
| D3 | Map Gemini's `can_audit_school` (SC10). It exists nowhere (baseline or any remote branch). Closest real capability: `audit.view` (migration 0003; held by principal and owner in the School-core grants). Freeze and suspend actions need a new capability: not invented here. | Claude Main | SC10 has no authority |
| D4 | Add the `video_progress` consent scope (core migration on the School-core consent CHECK) | Claude Main | Guardian access stays closed (fail-closed by design) |
| D5 | Homework link (join table, not a column on the homework table) | Claude Main | Video is not linked to homework |
| D6 | Route prefix `/api/v8/school/video` | Claude Main | None expected |

Two further points for the founder: teachers can see every published lesson in their school (the library, for assignment), and `grade` is no longer a lesson field (it comes from the class).

## 10. Tests

| Suite | What it proves | Result |
|---|---|---|
| 00 storage and tokens (unit) | size and magic-byte checks; no leftover partial files; token expiry and tamper; range parsing | 10 pass |
| 01 identity and isolation | sessions and school selector; cross-school refusal; direct-code 404; database RLS without the application filter; forged body fields ignored; no internal ids; role selection; capability mapping; subject-teaching identity | pass |
| 02 permissions and lifecycle | student and owner refusals; review independence; captions gate; publish by principal only; locks; reviewer preview | pass |
| 03 uploads | kind, type, size and language; token binding; tamper and expiry; length and type mismatch; signature mismatch; replay; WebVTT check; no partial files | pass |
| 04 assignment and private playback | assignment only by a section teacher; roster-only and unassigned students refused; guardian with no consent refused; stream binding; range; unpublish cuts off streams | pass |
| 05 progress | student-owned records; monotonic positions; completion threshold; per-student isolation; forged identifiers ignored; only students write | pass |
| 06 audit and AI | lifecycle audit events; hash chain verifies; no storage paths in audit; AI refusal contract | pass |
| 07 rollback preserves School core | identical School-core and Organisation hashes before and after rollback and re-apply; RLS and policies unchanged | pass |

Full run on the local disposable `_preview` database: **58 pass, 0 fail, 0 skipped** (`npm run test:school-video` with the database URLs and the superuser URL for suite 07).

Regression on the same database with 0036 applied:
- School core (`tests/school-pg`): **53 pass, 0 fail**.
- Organisation (`tests/org-pg`): **213 pass, 0 fail, 5 skipped** (the skips are the superuser-only and database-only cases).

Note: one School-core test (`R4 expired invitation`) needs the superuser URL; without it, it fails on a hardcoded port. This is an environment requirement of the baseline, not a regression.

## 11. Commit and transfer

- Branch: `claude/q014b-school-video-rev2` (local). Not pushed.
- Commit SHA and bundle checksums: recorded in the handback message for this revision, after the commit is made.

## 12. Limits

- No frontend, no React components, no SC01–SC10 changes. The Gemini interface contracts are front-end only and are not implemented here.
- Completion is client-asserted at 90% of the reported duration.
- Stream tokens travel in the URL path (log redaction required; see the original handback).
- No transcoding, no malware scan, no sweeper for expired uploads, no rate limits (unchanged from the MVP).
- Students must be activated through the School-core invitation flow in production; the suites activate them with test-only SQL and say so.

## 13. Migration ledger snapshot (6 Nov, read-only)

Method: a disposable clone of HOWDI-SuperApp; every remote branch (86) scanned for `backend/migrations/NNNN_*.up.sql`.
- Baseline `86a17a7`: `0001`–`0033` only.
- `0034_org_web_studio_drafts` and `0035_org_web_theme_submissions`: on Codex Q-012-C branches (`codex/q012-c-*`, `codex/q012c-*`, `codex/q012c5-crm-live-capability-20261106`).
- `0072_admin_staff_audit_owner`: on `claude-main/staff-audit-owner`.
- No remote branch contains `0036`–`0040`. No number is used under two different names on any remote branch.
- Local, unpublished: this branch's `0036_school_video_mvp`.

`can_audit_school`: 0 occurrences in the baseline and on every remote branch. `video_progress`: 0 occurrences in the baseline.
