# Q-010-R2: independent security review handoff

**Status:**
- SECURITY REVIEW PENDING.
- Not merged and not deployed.
- Q-010 is **not** closed.
- Q-009 personalization storage activation and Q-007 integration are on **HOLD**.

**Prepared by:** Claude Code, 02 Nov 2026.

## 1. What to review

| Item | Value |
|---|---|
| Repository | HOWDI-SuperApp (GitHub redirects `howdi-superapp` to `HOWDI-SuperApp`) |
| Code under review | branch `claude/q010-r2-security-correction` @ **`ca8e976e57bfca26aa135bddb085bb95ae3ac27c`** |
| Base | `integration/batch-c-candidate-20261021` @ `86a17a74602c4031899db81f5e75bdcca18f5ff4` (unmerged integration line) |
| `main` | `5f3af8c764a8d54773f0a7d9cc3c9a9bdd4710c6` (not touched) |
| This evidence | branch `claude/q010-r2-review-evidence` (= `ca8e976` + `docs/review/q010-r2/` only; no code) |
| Exact diffs | `patches/0001…0004-*.patch` (`git format-patch 86a17a7..ca8e976`) |

Whole-range diff: `git diff 86a17a7 ca8e976`. That's 16 files, +609 / −51, with no schema change, migration or dependency change.

## 2. The four commits

### 2.1 `9aa99e5f7a706feb0cacbe283605827fc69d8302`: N1, legacy session end (4 files, +99 / −26)

**Defect.** The legacy Security Center is reachable by any signed-in user via `?legacy=1` (`App.jsx:10212`; documented in `docs/handover/HOWDI-ARCHITECTURE.md:49`). Its "End session" button posted `POST /api/security/sessions/:id/end`. That route flagged a row in `user_device_sessions` and answered `200 "Device session ended"`, with the internal row id. Meanwhile the device's token in `user_sessions` stayed valid; `user_sessions` is the only table `getSessionUserFromRequest` (`server.js:9404`) authenticates against.

**Change.**
- **Client:** the legacy screen now reads `GET /api/auth/sessions/me` and ends sessions with `POST /api/auth/sessions/revoke { ref }`, the canonical contract G20 already uses. Same layout.
- **Server:** the legacy end route now authenticates the caller, then answers `410 USE_AUTH_SESSIONS_REVOKE`.

**Review focus:**
- 410 is returned only after authentication, so anonymous callers still get 401.
- There is no remaining client caller of the legacy end route.
- The canonical revoke refuses the current device (409) and other accounts (404).
- The opaque ref leaks no row id.

**Files:** `apps/customer/src/App.jsx` (`loadSecurityCenter`, `endDeviceSession`), `backend/server.js` (legacy end route), plus two new tests.

### 2.2 `d161679800369b81e35b416f6c6f9cce720c15e0`: N2, Works V8 KYC storage (3 files, +195 / −5)

**Defect.** `savePrivate` (`works-v8-support.cjs`) wrote worker ID photos and selfies into `data/v8`, the folder the Connect lineage serves at `/api/v8/media/*`, then renamed them into `data/v8-private`. Files were mode 0644, and a failed rename left the document in the public folder.

**Change.** Validate first, then write only inside `v8-private`:
- an exclusive temp file (`wx`, 0600; folder 0700);
- an atomic rename in the same folder;
- cleanup on failure, returning `MEDIA_SAVE_FAILED`.

`saveMedia` (public media) is unchanged.

**Review focus:**
- No path under `MEDIA_DIR` is touched for private files.
- A temp-name collision is impossible: random 32-hex name plus pid, with `wx`.
- The caller (`works-v8-onboarding.cjs:131`) maps the new error code to 400.

### 2.3 `562ea41bcb430428fae34ef67d32862b7b9db2c7`: N3, departing-account local data (9 files, +255 / −16)

**Defect.**
- `releaseAccountCaches` cleared only localStorage lists.
- Vibe drafts (IndexedDB `howdi-vibe-drafts/drafts`, key `draft:v2:<id>`, media included) and story drafts (`howdiStoryDraft:v2:<id>`) survived sign-out.
- Zen R01 read `draft:<handle|id|"me">`, a key shared device-wide and never written by the composer.

**Change.**
- **Release scope:** on release (logout, expiry, missing token, password change, account close) and on an account switch in `claimAccountCaches`, only the **departing** account's keys are deleted. The account is identified from its stored profile, and a mismatched profile is not trusted for id-keyed deletion.
- **Never create the database:** the upgrade is aborted when the database doesn't exist.
- **Interrupted releases:** a pending marker is completed at the next app start or sign-in.
- **App.jsx:** three paths now release *before* removing `howdiUser`.
- **Reloading screens:** password change and account close wait at most 1.5 s before reloading.
- **Zen R01:** reads the composer's owner-checked key.
- **Fixtures:** three browser tests now seed the composer's real key.

**Review focus:**
- **No cross-account deletion:** keys are derived only from the departing owner, and `draft:me` is unattributable legacy data.
- **No database creation side effect.**
- **Release ordering:** release runs before the profile is removed on every boundary.
- **Known limitation:** see finding F2. In production `user.id` is absent, so id-keyed drafts never exist.

### 2.4 `ca8e976e57bfca26aa135bddb085bb95ae3ac27c`: N2 completion, production KYC stores (3 files, +60 / −4)

**Defect.** The production KYC writers were still creating files at 0644:
- legacy worker application uploads in `private_uploads/worker_applications` (`savePrivateDataFile`);
- vendor KYC documents in `data/vendor_kyc_private` (`saveVendorKycFile`).

Neither folder is served by any route.

**Change.**
- Files are written 0600 and folders created 0700.
- Already-stored files and folders are tightened once at start (`tightenPrivateUploadDir`).
- The KYC suite now asserts that admin document reads are audited, with no file name or bytes in the audit entry.

**Review focus:** the start-up chmod is best-effort and never throws. Validation and names are unchanged.

## 3. Regression commands (exact)

**Prerequisites:**
- Node 22.
- PostgreSQL 16 server binaries.
- Chromium plus Playwright for the browser tests.
- Run from a checkout of `ca8e976`.

```bash
git fetch origin claude/q010-r2-security-correction && git checkout ca8e976e57bfca26aa135bddb085bb95ae3ac27c
npm ci --ignore-scripts                      # workspace deps (root lockfile)
(cd backend && npm install --no-save --ignore-scripts)   # pg, dotenv

# Disposable PostgreSQL on 54330 (run initdb/pg_ctl as an unprivileged user)
initdb -D /tmp/q010-pg -A trust -U postgres && pg_ctl -D /tmp/q010-pg -o '-p 54330 -k /tmp' -l /tmp/q010-pg.log start
psql -h 127.0.0.1 -p 54330 -U postgres -c 'CREATE DATABASE q010_review_preview'   # name must end in _preview for Part B

# 1) Real-PostgreSQL regression: Stage 2B suites 01-10 (server booted by the runner)
cd backend
export ADMIN_USERNAME=q010-admin ADMIN_PASSWORD="Review!$(openssl rand -hex 8)" HOWDI_ADMIN_SHARED_ALLOWED=1 \
       HOWDI_WORKS_PREVIEW=1 HOWDI_PREVIEW_SANDBOX=1
STAGE2B_PG_URL=postgresql://postgres@127.0.0.1:54330/q010_review_preview node tests/stage2b-pg/run.cjs
#   expected: PASS 01..10; 09 = 17 passed; 10 = 21 passed (Part B + admin positive control run because of the env above)

# 2) Backend unit tests (no database)
node tests/works-v8-private-storage.test.cjs      # 6 passed
node tests/kyc-private-permissions.test.cjs       # 4 passed
node tests/works-v8-policy.test.cjs && node tests/works-worker-hardening.test.cjs
node --check server.js && node --check works-v8-support.cjs
cd ..

# 3) Customer unit tests (58 files)
cd apps/customer
node --test tests/*.test.mjs src/*.test.mjs src/components/*.test.mjs
#   expected: 370 tests, 364 pass, 3 fail (pre-existing, see TEST-FAILURE-CLASSIFICATION.md), 3 skipped (esbuild)
node --test tests/q010r2-account-idb-release.test.mjs tests/q010r2-legacy-security-sessions.test.mjs   # 10 + 3 pass

# 4) Production build + browser tests against the build
npm run build
PLAYWRIGHT=/path/to/playwright/index.mjs node tests/zen-states.browser.mjs       # 88/88
PLAYWRIGHT=/path/to/playwright/index.mjs node tests/zen-spark-sp02.browser.mjs   # 36/36
PLAYWRIGHT=/path/to/playwright/index.mjs node tests/zen-learn-l03.browser.mjs    # 44/44
```

**Original-vs-fixed reproduction.** Keep the new tests and put the original sources back:

```bash
git checkout 86a17a74602c4031899db81f5e75bdcca18f5ff4 -- apps/customer/src backend/server.js backend/works-v8-support.cjs
# rerun 1) with STAGE2B_ONLY=09 / =10, 2) and 3) above → the new tests fail (09: 4 fail; 10: mode 644;
#   private-storage: "touched the public media folder"; permissions: helper absent; idb-release/legacy-sessions: fail)
git checkout ca8e976e57bfca26aa135bddb085bb95ae3ac27c -- apps/customer/src backend/server.js backend/works-v8-support.cjs
```

## 4. Recorded results at `ca8e976` (logs in `evidence/`)

| Suite | Result | Log |
|---|---|---|
| Stage 2B 01–10 (PostgreSQL 16.15) | all PASS (8/12/24/12/45/123/21/20/17/21 checks) | `evidence/logs-stage2b-pg.txt` |
| Customer unit, 58 files | 364 pass / 3 fail (pre-existing) / 3 skipped | `evidence/logs-customer-unit.txt`, `logs-customer-summary.txt` |
| Build | PASS | `logs-customer-summary.txt` |
| Browser | 88/88, 36/36, 44/44 | `evidence/final-zen-*.log` |

`logs-stage2b-pg.txt` shows the first suite-10 run at 20/1. The failing check expected the plain admin username, but audit entries record `admin:<user>#<session tag>`. The assertion was corrected to match the real format, and the re-run passed 21/21 (last line of the log).

## 5. Out of scope for this review (recorded separately)

These are **not** part of the four commits: see `SECURITY-FINDINGS.md` and `DECISIONS-AND-PLAN.md`.
- `/api/teacher/portal` internal-ID exposure (F1).
- The real-account draft-key defect (F2).
- The shared-device theme-preference defect (F3).
