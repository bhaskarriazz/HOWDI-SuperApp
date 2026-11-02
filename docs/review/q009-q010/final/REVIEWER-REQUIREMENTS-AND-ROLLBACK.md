# Security reviewer requirements, migration and rollback plan

The reviewer must be **non-author**, with executable access to Node 22 and PostgreSQL 16, superuser on a loopback dev server. All three code changes are on isolated branches, are independent of each other, and are **not merged**.

| Change | Branch @ commit | Base | Diff |
|---|---|---|---|
| Q-010-R2 (N1, N2, N3, N2 completion) | `claude/q010-r2-security-correction` @ `ca8e976` | `86a17a7` | 16 files, +609/−51 |
| F1 teacher portal | `claude/q010-f1-teacher-portal-contract` @ `5763e85` | `86a17a7` | 2 files, +114/−13 |
| D3b admin teacher list | `claude/q010-d3b-admin-teacher-list` @ `21cc2b5` | `86a17a7` | 2 files, +138/−2 |

## 1. What the reviewer must verify (per change)

**Q-010-R2:**
- Follow `docs/review/Q010-R2-REVIEWER-ENTRY.md` (`7c749c5`) and `docs/review/q009-q010/REVIEWER-ADDENDUM.md` (`635d0b1`).

**F1:**
- No internal id, staff note, approval metadata, KYC or payout reference, or private file reference in any customer teacher-portal response (portal, profile save, demo upload, submit, KYC, payout).
- Ownership is session-derived.
- Applicant access is preserved.
- The demo reference is server-owned; cross-teacher deletion is impossible, including for legacy rows.

**D3b:**
- `learn.read` alone yields only the operational masked view.
- Each sensitive class needs its own platform grant.
- An organisation-scoped grant can't read the platform list, even when it names its own organisation.
- Legacy shared sessions get the masked view.
- 500 has no detail.
- The review workflow still works.

**All three:**
- Re-run the original-vs-fixed reproduction.
- Re-run the hygiene scan on evidence.
- Confirm there is no schema change.

## 2. Commands

```bash
# common: disposable PostgreSQL 16 on :54330 (initdb/pg_ctl as an unprivileged OS user); per checkout: npm ci --ignore-scripts; (cd backend && npm install --no-save --ignore-scripts)
U=postgresql://postgres@127.0.0.1:54330/postgres

# F1 @ 5763e85
psql "$U" -c 'CREATE DATABASE f1_review'
(cd backend && STAGE2B_PG_URL=postgresql://postgres@127.0.0.1:54330/f1_review node tests/stage2b-pg/run.cjs)     # 01–08 + 11 (11: 26/26)
(cd backend && ADM_APPROVAL_PG_URL=$U node --test tests/approval-admin-e2e.test.cjs && TR_PG_URL=$U node tests/teacher-runtime-http/run.cjs)
#   original: git checkout 86a17a7 -- backend/server.js → suite 11 = 10 pass / 16 fail; restore with git checkout 5763e85 -- backend/server.js

# D3b @ 21cc2b5
(cd backend && D3B_PG_URL=$U node tests/d3b-admin-teacher-list-pg/run.cjs)                                       # 22/22
(cd backend && for s in STAFF:adm-staff-pg ROUTES:adm-routes-pg ACTOR:adm-actor-pg AUTHZ:adm-authz-pg; do env ${s%%:*}_PG_URL=$U node tests/${s##*:}/run.cjs; done)
#   original: git checkout 86a17a7 -- backend/server.js → 11 pass / 11 fail; restore with git checkout 21cc2b5 -- backend/server.js

# Q-010-R2 @ ca8e976: see REVIEW-HANDOFF.md §3 on 727638d
```

Recorded author results are in `F1-RESULT-AND-ADMIN-LEAST-PRIVILEGE.md` (`420b7f5`), the D3b commit message, and `REVIEW-HANDOFF.md`. They are **author evidence, not acceptance**.

## 3. Migration and rollback

| Change | Migration | Rollback | Residue |
|---|---|---|---|
| Q-010-R2 | none (database); file permissions tightened at start | `git revert ca8e976 562ea41 d161679 9aa99e5` (do not revert `9aa99e5` alone; it reopens the false sign-out) | tightened file modes stay 0600 (harmless); inert localStorage marker |
| F1 | none | `git revert 5763e85` | none. Responses widen again and the cross-teacher demo deletion returns, so **don't roll back without a replacement** |
| D3b | none | `git revert 21cc2b5` | none. Reopens the disclosure and the tenant leak |
| F2 (future) | none server-side (computed ref); client keys start empty at v3 | remove the field; client returns to "no draft" | v3 local drafts become unreadable, then cleaned at release |
| F3 (future) | new table `user_appearance_preferences` (up/down SQL in F3 §2); one-time client migration (F3 §6) | revert client first, then server; drop the table only after the client rollback (keep for one release) | migrated legacy device keys are already deleted |

**Merge order** (after independent acceptance, founder decision; not authorized now):
1. Q-010-R2, F1 and D3b are **logically independent**, each built on `86a17a7`. Trial merges (local only, 02 Nov) gave these results:
   - **R2 + F1:** merges cleanly.
   - **F1 + D3b:** textual conflict in `backend/server.js`. Both insert a helper block directly after `vendorKycPayload`.
   - **R2 + D3b:** textual conflict in the same region. R2 changed the adjacent vendor-KYC helper.
   - **Resolution:** keep both helper blocks with correct braces. A naive "take both sides" breaks the closing brace, so it must be a manual merge.
   - **After combining:** re-run Stage 2B 01–11, `d3b-admin-teacher-list-pg`, the R2 suites and the admin suites.
2. F2 before F3's optional offline cache.
3. F3 only after Q-009 storage HOLD lifts.
