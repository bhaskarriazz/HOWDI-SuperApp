# F1 result (founder D3) and the separate Admin least-privilege finding

## F1: implemented on an isolated branch

| | |
|---|---|
| Branch | `claude/q010-f1-teacher-portal-contract` |
| Commit | `5763e85ef77133ce85bb20d0e4633a6ca7212cf6` |
| Base | integration `86a17a74602c4031899db81f5e75bdcca18f5ff4`. Independent of the unaccepted Q-010-R2 commits, so it can be reviewed and accepted on its own. |
| Diff | `backend/server.js` (+28 / −13) plus `backend/tests/stage2b-pg/11-f1-teacher-portal-contract.cjs` (new). 2 files, +114 / −13. No schema change. |
| Status | Not merged. Independent acceptance pending. |

**Consumers.**
- None. No reference to `/api/teacher/portal`, `/api/teacher/profile*` or `/api/teacher/onboarding/*` responses in `apps/*` or the root `App.jsx` on any branch of HOWDI-SuperApp or HOWDISHOP (checked 02 Nov).
- The allow-list therefore keeps every teacher-facing field a portal needs (display/profile fields, status fields, the review outcome `rejection_reason`, timestamps, `has_demo_video`) and drops only internal and sensitive data.

**Ownership and teacher-role authorization.**
- Every query in these routes is keyed by the session user (`getSessionUserFromRequest`); there are no id parameters.
- The test proves another account gets its own empty portal even when it passes A's id in the query.
- `teacher-gate.cjs` deliberately leaves `/api/teacher/portal`, `profile` and `onboarding` open to applicants (founder round 4), so no approved-teacher requirement was added.
- Teaching routes keep their gate (`teacher-access` 5/5, `teacher-runtime-http` 94/94).

**Removed from customer responses:**
- **Identifiers:** `id`, `user_id`, `howdi_id`, `master_id`, `email`, `phone` (the user block is now `{ full_name, account_status }`).
- **Staff and approval data:** `admin_note`, `approved_by`.
- **KYC and payout:** `kyc_reference`, `kyc_submitted_at`, `payout_method`, `payout_reference`, `payout_submitted_at`, and the echoed KYC/HPay `reference` (it embeds the internal profile UUID prefix).
- **Files and courses:** `demo_video_url`, a private file reference whose name contains the numeric user id; course `id`.

**Additional defect fixed (inside the same API).**
- **The primitive:** `PUT /api/teacher/profile` wrote `demo_video_url` from the request body, and a demo upload deleted the file named by the previous reference. So teacher A could delete teacher B's demo video.
- **Reproduced:** on the original code by the test.
- **Fix:** the demo reference is now server-owned (only the upload route sets it), and an upload deletes only the caller's own previous file, including for rows written before the fix.

**Tests:**
- **Original code:** 10 pass / 16 fail.
- **Fixed code:** 26/26.
- **Regression on the branch:**
  - Stage 2B 01–08 + 11: all PASS;
  - `approval-admin-e2e`: 6/6;
  - `teacher-runtime-http`: 94/94;
  - `teacher-access`: 5/5;
  - `teacher-bridge`: 2/2.

**Commands:**

```bash
git checkout 5763e85ef77133ce85bb20d0e4633a6ca7212cf6 && (cd backend && npm install --no-save --ignore-scripts)
psql -h 127.0.0.1 -p 54330 -U postgres -c 'CREATE DATABASE f1_review'
cd backend && STAGE2B_PG_URL=postgresql://postgres@127.0.0.1:54330/f1_review node tests/stage2b-pg/run.cjs       # 01–08 + 11
ADM_APPROVAL_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node --test tests/approval-admin-e2e.test.cjs
TR_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node tests/teacher-runtime-http/run.cjs
# original-vs-fixed: git checkout 86a17a7 -- backend/server.js; STAGE2B_ONLY=11 …; git checkout 5763e85 -- backend/server.js
```

## Admin staff route: least-privilege finding (NOT changed, per D3)

`GET /api/admin/learn-earn/teachers`. Line numbers refer to base `86a17a7`; they shift by +9 at `ca8e976`.

| Fact | Evidence |
|---|---|
| Policy | Read requires `learn.read` (`admin-route-policy.cjs:43`). The teacher KYC routes require `learn.teacher.kyc` (`:41`, marked "sensitive" in `admin-authz.cjs:24`). Payout routes are classed as money (`:18`). |
| Who holds `learn.read` | Includes the read-only `reviewer` role (`admin-authz.cjs:54`), which is otherwise limited to **masked** user data (`users.read.masked`) |
| What the list returns | `tp.*` plus `howdi_id`, `master_id`, `identity_uuid`, `full_name`, **unmasked `email` and `phone`**. Through `tp.*` it also returns `kyc_reference`, `payout_method`, `payout_reference` and `admin_note` for **every** teacher. |
| Error path | 500 answers include `detail: error.message` |

**Finding.** A `learn.read` holder, such as `reviewer`, receives KYC and payout references and unmasked contact data that the same policy otherwise reserves for `learn.teacher.kyc`, money or unmasked user permissions.

**Proposed (needs approval; not the customer allow-list):**
- an operational list contract for `learn.read`: display, status and counts, with masked contact;
- KYC references only with `learn.teacher.kyc`;
- payout references only with the money permission;
- no `identity_uuid` or `master_id` unless a staff screen needs them;
- no `detail` in 500 responses.

**Decision D3b:** approve the role-scoped admin list contract.
