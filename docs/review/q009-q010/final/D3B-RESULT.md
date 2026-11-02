# D3b: Admin teacher-list least privilege (result)

| | |
|---|---|
| Branch / commit | `claude/q010-d3b-admin-teacher-list` @ `21cc2b5252d380e08b3e4826f32b9ef109289eda` |
| Base | integration `86a17a7` (separate from F1 `5763e85` and Q-010-R2 `ca8e976`) |
| Diff | `backend/server.js` (+28/−2) and `backend/tests/d3b-admin-teacher-list-pg/run.cjs` (new): 2 files, +138/−2. No schema change. |
| Status | Not merged. **Independent acceptance pending.** |

## Consumers and permission scope

**Consumers.** No app on any branch of HOWDI-SuperApp or HOWDISHOP reads `GET /api/admin/learn-earn/teachers`. Existing tests use only the per-teacher action routes (review, KYC, suspend, reject, payout), and all of those still pass.

**Permission scope:**
- The route policy (`admin-route-policy.cjs:43`) requires `learn.read`.
- Authority comes from explicit `howdi_staff_grants` rows (`admin-authz.cjs`). The read-only `reviewer` template includes `learn.read` but only `users.read.masked`.
- `routeGate` authorises against any organisation named in the query unless a rule is `platformOnly`. So an organisation-scoped `learn.read` grant passed by naming its own organisation, and the handler then returned all teachers.

## Contract after the fix

| Caller holds (platform grant) | Receives |
|---|---|
| `learn.read` | Operational view: `id` (for the per-teacher actions), name and profile fields, statuses, `rejection_reason`, timestamps, `assigned_courses`, `has_demo_video`, `full_name`, `account_status`, **masked** `email` and `phone`, plus `summary` |
| + `users.read.pii` | Unmasked `email`, `phone`, plus `howdi_id`, `master_id`, `identity_uuid` |
| + `learn.teacher.kyc` | `kyc_reference`, `kyc_submitted_at` |
| + `finance.read` | `payout_method`, `payout_reference`, `payout_submitted_at` |
| + `learn.teacher.review` | `admin_note`, `approved_by`, `demo_video_url` |

**Refused (403 `FORBIDDEN`, audited `ROUTE_POLICY_DENIED`):**
- an organisation-scoped `learn.read` grant (with or without naming its organisation);
- staff without `learn.read`.

**Legacy shared session:** allowed, as before, but holds no grants, so it gets the masked operational view only.

**500 responses:** no internal error detail (the error is logged server-side).

## Tests

`backend/tests/d3b-admin-teacher-list-pg/run.cjs`. It runs the real `server.js` against a fresh `*_preview` database **plus** a real Organisation OS tenant table, so organisation grants are validated. Staff, teachers and secrets are synthetic. 22 checks.

| Code | Result |
|---|---|
| Original `86a17a7` | **11 passed / 11 failed**: reviewer saw KYC/payout references, notes, approver, identifiers and raw contact; each grant over-disclosed; organisation-scoped grant read the platform list (200); shared session saw everything; 500 leaked `relation … does not exist` |
| Fixed `21cc2b5` | **22/22** |

**Regression on the branch:**

| Suite | Result |
|---|---|
| `adm-staff-pg` | 70/70 |
| `adm-routes-pg` | 74/74 |
| `adm-actor-pg` | 25/25 |
| `adm-authz-pg` | 77/77 |
| `teacher-runtime-http` | 94/94 |
| `approval-admin-e2e` | 6/6 |
| Stage 2B 01–08 | all PASS |

## Limits

- Only this list route was reviewed.
- The organisation-query authorisation behaviour of `routeGate` for other non-`platformOnly` families was **not** changed. It may deserve a separate review: its header says data routes need platform scope.
