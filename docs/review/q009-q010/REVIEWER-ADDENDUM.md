# Q-010-R2 reviewer addendum (for issue #67)

**Read first:** `docs/review/Q010-R2-REVIEWER-ENTRY.md` (branch `claude/q010-r2-review-entry` @ `7c749c5`).

**Independent verdict: PENDING.**
- No non-author reviewer has run the review yet.
- The author (Claude Code) does **not** self-approve.
- Every result below is author evidence, not acceptance.

## 1. Checklist mapped to issue #67

| Reviewer must verify | Where | How |
|---|---|---|
| Legacy logout and session invalidation | `9aa99e5`; `stage2b-pg/09` | Run suite 09. Also confirm a `SESSION_REVOKED` row: `SELECT event_type FROM user_security_events WHERE event_type='SESSION_REVOKED'` (written by `logSecurityEvent`, `server.js:9270`, from the revoke route). Suite 09 does **not** assert this row; check it manually. |
| KYC private-write paths and permissions | `d161679`, `ca8e976`; `works-v8-private-storage`, `kyc-private-permissions`, suite 10 | Also `ls -l backend/data/v8-private backend/data/vendor_kyc_private backend/private_uploads/worker_applications` after a run: files 0600, folders 0700, owned by the server user |
| Authorization for document reads | suite 10 Part B | anonymous, customer, applicant and forged admin token refused; admin allowed |
| Audit logging | suite 10 | `SELECT username, action, metadata FROM howdi_admin_security_audit WHERE action='V8_WORKER_APP_DOCUMENT_VIEW'`: one row per admin read, none for refused reads, no file name or bytes |
| Rollback | §2 below | `git revert` dry run on a scratch branch |
| Draft cleanup | `562ea41`; `q010r2-account-idb-release` | plus the real-browser reproduction script in the entry document §5 |
| Cross-account and negative access | suites 09/10, idb-release | entry document §4 |
| Evidence integrity | `docs/review/q010-r2/MANIFEST.sha256` | `sha256sum -c` (34 files); patches reproduce tree `5e9a0566` |
| Sensitive-file hygiene | §3 below | re-run the scan yourself |
| Original vs fixed | entry document §5 | `git checkout 86a17a7 -- apps/customer/src backend/server.js backend/works-v8-support.cjs` |

## 2. Rollback guidance (no database migration, so no database rollback)

Revert in reverse order on a scratch branch: `git revert ca8e976 562ea41 d161679 9aa99e5`.

| Revert | Effect | Residue |
|---|---|---|
| `ca8e976` | New legacy-worker and vendor KYC files are created 0644 again | Files already tightened stay 0600 (harmless: the server reads them as owner) |
| `562ea41` | Departing-account drafts no longer released; R01 returns to the old shared key; release ordering reverts | A `howdiCachePendingRelease` localStorage key may remain on devices (inert after revert) |
| `d161679` | KYC files again transit the public media folder, at 0644 | none |
| `9aa99e5` | **Reintroduces the false "Device session ended" success and leaks the row id** | Do not revert alone; it restores the N1 vulnerability |

Audit rows already written stay in place; they are append-only history.

## 3. Evidence hygiene pre-scan (author-run, 02 Nov; reviewer to repeat)

**Scope:**
- all 34 files under `docs/review/q010-r2/` on `727638d`;
- the contents of its three ZIPs, 266 entries: 232 PNG, 10 CSV, 6 TXT, 5 HTML, 4 MD, 3 PDF, 3 LOG, 2 CSS, 1 CJS.

| Check | Result |
|---|---|
| Secret patterns: cloud keys, private keys, GitHub/Slack/API tokens, DSNs with passwords, `*_SECRET=`, `ADMIN_PASSWORD=` | One hit: the documented reviewer command `ADMIN_PASSWORD="Review!$(openssl rand -hex 8)"` in `REVIEW-HANDOFF.md:114`, which generates a throwaway value at run time. No stored secret. |
| Bearer and session tokens | none |
| Email addresses | only `noreply@anthropic.com` (commit attribution) |
| Indian mobile-number pattern | none |
| Images | all 232 PNGs are named mockup frames (IS-00…IS-13, Q009-A01…A14) rendered from synthetic HTML; no photographs, ID documents or KYC files |
| Logs | synthetic test output and source excerpts printed by failing assertions; no real accounts |

**Command used:**

```bash
grep -r -l -I -E 'AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{30,}|github_pat_|xox[bp]-|sk-[A-Za-z0-9]{20,}|postgres(ql)?://[^@ ]+:[^@ ]+@|DATABASE_URL=|HOWDI_[A-Z_]*SECRET=|ADMIN_PASSWORD='
```

Run it over the folder and over every unzipped package.

## 4. Pre-existing environment requirements a reviewer will hit (not introduced by R2)

- **Database role.** Server boot runs `CREATE EXTENSION IF NOT EXISTS pgcrypto` (`server.js:1657`) inside the block that creates `users`. Use a superuser, or the database owner on PostgreSQL 13+.
- **Folder ownership.** The start-up permission tightening only works if the server user owns `backend/data/` and `backend/private_uploads/`.
