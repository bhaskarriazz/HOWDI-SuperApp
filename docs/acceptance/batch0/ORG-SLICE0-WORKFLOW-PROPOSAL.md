# Organisation OS slice 0: CI workflow proposal (not active)

Status: PROPOSAL ONLY. Nothing is activated. No file was created under `.github/workflows/`. No commit, push, merge or other git state change was made.
Draft workflow: `docs/acceptance/batch0/org-slice0.proposed.yml` (outside `.github/workflows/` on purpose).
Branch: `integration/batch-c-candidate-20261021` (local only). Date: 2026-10-23.

Paths below are relative to the repository root. Line numbers refer to the files as they are in this worktree.

---

## 1. Verdict

- The five skips are G1, G2, G4, G5 and G6, all in `backend/tests/org-pg/07-regression.test.cjs`. The local baseline was reproduced on a scratch database: 157 tests, 152 pass, 0 fail, 5 skipped.
- Adopting the draft changes only G4, G5 and G6. G1 and G2 stay skipped inside `07-regression.test.cjs` by design (`NOT_AUTHORISED` is a constant string, so they skip unconditionally, lines 13, 15 and 16). Their real checks run in a separate `g1g2-verdict` job.
- With the draft placed as a workflow, unchanged, the suite gives 157 tests, 153 pass, 2 fail (G4, G5), 2 skipped (G1, G2). Verified in a scratch copy.
- The draft cannot go green yet. The blockers are in section 9: no `backend/package-lock.json`, unresolved action SHA pins, no `.github/workflows/b1-runtime-gate.yml`, an actual-server gate that calls a route the backend does not have, and missing inputs for the B1 and k5 driver.

---

## 2. What each skipped check requires

| Check | Where | What it requires | Fails when |
|---|---|---|---|
| G1 | 07:15 (skip); real check `regression/g1g2.test.cjs` 40-42 | Two summaries from `regression/legacy-regression.cjs`, passed as `ORG_REGRESSION_BASE` and `ORG_REGRESSION_HEAD` (g1g2.test.cjs 22-28 throws if either is unset). Optional `ORG_REGRESSION_BASE_SHA` and `ORG_REGRESSION_HEAD_SHA` (35-36). Summaries must be schema 2 with 40-hex SHAs (30-34). | A step fails at head that passes at base, a check turns into a skip, or a summary is missing (missing summaries fail, never skip; g1g2.test.cjs 14). |
| G2 | 07:16 (skip); real check g1g2.test.cjs 43-45, 66-68 | The same summaries. The k5a, k5b and k5e runners run from the driver (legacy-regression.cjs 143-161). | A suite that passes at base fails or is skipped at head. |
| G4 | 07:28-45 | Reads `.github/workflows/org-slice0.yml` (07:29). At least 3 `uses:` lines (07:30-31), each `owner/repo@<40 hex>` (07:32). The text `npm ci --prefix backend` (07:33). Any line containing `npm install --prefix backend` must be the if/else fallback form (07:36). `backend/package-lock.json` must exist (07:37), its root dependencies must equal `backend/package.json` (07:39), and every entry must resolve from registry.npmjs.org with a sha512 integrity (07:40-44). | Any unpinned `uses:`, a missing lockfile (ENOENT at 07:37), or a lockfile mismatch. |
| G5 | 07:47-69 | Reads the workflow (07:48). Job `org-actual-server`: `ORG_SERVER_REQUIRED: '1'` (07:51), the path `backend/tests/org-pg/server/actual-server.test.cjs` (07:52), the literal `tests !== 9 \|\| skipped !== 0 \|\| failed !== 0` (07:53), `_disposable_preview` (07:54), no `continue-on-error` (07:55). Job `legacy-regression`: `ref: [base, head]` (07:57), `legacy-regression.cjs --repo target` (07:58), `CREATEDB NOCREATEROLE NOREPLICATION` (07:59), and no `SUPERUSER PASSWORD` or `LOGIN SUPERUSER` (07:60). Job `g1g2-verdict`: `needs: legacy-regression` (07:62), `if: always()` (07:63), `regression/g1g2.test.cjs` (07:64). No `continue-on-error` anywhere (07:65). Any step with `\| tee` needs `pipefail` (07:66). `b1-runtime-gate.yml` and `deno.yml` must both exist (07:67-68). | Any literal above is missing, or `b1-runtime-gate.yml` is absent. In this repository it is absent, so G5 fails. |
| G6 | 07:71-112; skip gate 07:75 | Finds the step whose trimmed name is exactly `- name: Prove the test roles are restricted` (07:79). The next line must be `run: \|` (07:80), so the step cannot have `env:` or `shell:` keys in between. The body is every following line indented 10 or more spaces (07:82). It must contain `psql "$ORG_TEST_APP_URL"` and `psql "$ORG_TEST_MIGRATOR_URL"` (07:84). It runs under `bash -e` with those two variables overridden (07:86-87). It needs `ORG_TEST_SUPERUSER_URL` (07:77, 07:92) to create five temporary roles and drop them (07:96-100, 07:108, 07:110). | The restricted roles fail the script (07:88-89). A privileged role does not produce `howdi_app must be NOSUPERUSER` (07:104) or `howdi_migrator must be NOSUPERUSER` (07:107). Temporary roles are left behind (07:110). |

Two details that matter for the draft:

- G6_SKIP (07:75) is false when `CI` is set, so in CI a missing `ORG_TEST_SUPERUSER_URL` fails G6 instead of skipping it.
- G5 checks structure only. It does not run the jobs. The structural checks at 51-66 all pass against the draft (verified). Only the `b1-runtime-gate.yml` check at 67-68 fails.

---

## 3. Triggers

```yaml
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened]
  push:
    branches: [main]
```

Why the filters are explicit:

- `main` is the only base branch that has CI today (`deno.yml` and `k5b-ui-validation.yml` are both explicit). Without a filter, every branch push and every PR would start the Postgres-backed jobs, including local integration branches such as `integration/batch-c-candidate-20261021`.
- G1 and G2 compare a PR base with its head. Their jobs are gated with `if: github.event_name == 'pull_request'` (and the verdict uses `always() && github.event_name == 'pull_request'`), because a push has no base SHA.
- `pull_request_target` is not used. It runs with a write-capable token and secrets on untrusted fork code. The draft uses no secrets, but the trigger choice should still be reviewed.

---

## 4. Permissions

Top-level `permissions: contents: read`. No job asks for more, for these reasons:

- No job writes to the repository, creates releases, comments on PRs, or reads secrets.
- Artifact upload and download (`legacy-regression` to `g1g2-verdict`) use the job's runtime token. I could not verify whether `actions/download-artifact` needs `actions: read` in the verdict job. If it does, add `actions: read` to that job only, and nowhere else.
- `pull-requests`, `id-token` and `actions: write` are not needed.

---

## 5. Services and environment

### 5.1 Postgres service

Each job runs `postgres:16` as a service container on the runner, with `POSTGRES_USER: postgres` and a synthetic `POSTGRES_PASSWORD`, port 5432 published, and `pg_isready` health checks. This matches `k5b-ui-validation.yml` lines 10-23.

### 5.2 Variables, exactly as the suites consume them

| Variable | Consumed by | Value in draft (org-slice0-pg) |
|---|---|---|
| `ORG_TEST_APP_URL` | `org-pg/lib.cjs` 22-27 (throws unless the path ends in `_preview`); `school-pg/lib.cjs` 26-30 (`SCHOOL_TEST_APP_URL` or this); `07` G6 at 84 | `postgresql://howdi_app:<synthetic>@127.0.0.1:5432/org_slice0_ci_disposable_preview` |
| `ORG_TEST_MIGRATOR_URL` | `org-pg/lib.cjs` 23-27, 58-63; `school-pg/lib.cjs` 27; `07` G6 at 84 | `postgresql://howdi_migrator:<synthetic>@127.0.0.1:5432/org_slice0_ci_disposable_preview` |
| `ORG_TEST_SUPERUSER_URL` | `org-pg/lib.cjs` 24. Enables P7, P9 (01 lines 142, 183), R3 (05 line 61), RR1-RR5 (09 line 131 `SKIP_SU`), and G6 (07 line 77, 92) | `postgresql://postgres:<synthetic>@127.0.0.1:5432/org_slice0_ci_disposable_preview` |
| `MIGRATION_DATABASE_URL` | `backend/scripts/migrate.cjs` 50 (required) | the migrator URL (actual-server job only) |
| `ORG_SERVER_REQUIRED` | `org-pg/server/actual-server.test.cjs` 28: throws when configuration is missing | `'1'` |
| `ORG_SERVER_LEGACY_DB_URL` | `actual-server.test.cjs` 22, 30-31 | owner `howdi_main` on the same database |
| `ORG_SERVER_ORG_DB_URL` | `actual-server.test.cjs` 23, 30-31 | `howdi_app` on the same database |
| `REGRESSION_PG_URL` | `regression/legacy-regression.cjs` 29-30 (exit 2 if unset). Role needs CREATEDB | `regress_ci` on the `postgres` database |
| `REGRESSION_NODE_PATH` | `legacy-regression.cjs` 15, 83 | `driver/backend/node_modules` |
| `ORG_REGRESSION_BASE`, `ORG_REGRESSION_HEAD` | `regression/g1g2.test.cjs` 22-28 | the two uploaded summaries |
| `ORG_REGRESSION_BASE_SHA`, `ORG_REGRESSION_HEAD_SHA` | `g1g2.test.cjs` 35-36 | `github.event.pull_request.base.sha` and `.head.sha` |

Database naming: `org_slice0_ci_disposable_preview` ends in `_preview` (lib.cjs 27, school lib.cjs 30, migrate.cjs 53) and in `_disposable_preview` (actual-server.test.cjs 30). One name satisfies all three rules. The legacy regression driver creates its own scratch databases on its throwaway server and has no `_preview` rule; that is a deviation to accept or reject.

### 5.3 Roles and bootstrap

- `howdi_org_owner`: NOLOGIN. Owns schema `howdi_org`.
- `howdi_migrator`: LOGIN, `IN ROLE howdi_org_owner`. Runs migrations by `SET ROLE`.
- `howdi_app`: LOGIN. Runs the server. USAGE only on `howdi_org`.
- `howdi_main` (actual-server job only): LOGIN CREATEDB. Owns the legacy tables. Mirrors `school-pg/harness/pg-up.sh` line 27.

The roles must exist before the bootstrap. The bootstrap verifies them and refuses to continue if any is SUPERUSER or BYPASSRLS (`backend/migrations/bootstrap/org-roles-and-schema.sql` 13-14, 19-34). The draft therefore creates roles first, then the database, then runs the bootstrap as the postgres superuser with `-v app_role=howdi_app` (bootstrap 3-4; `pg-up.sh` 31). The bootstrap file is run unchanged.

### 5.4 Synthetic passwords (explicit)

The passwords are literal synthetic values in the workflow file: `ci-synthetic-superuser-1`, `ci-synthetic-migrator-1`, `ci-synthetic-app-1`, `ci-synthetic-main-1` and `ci-synthetic-regress-1`. They are not GitHub secrets and not repository secrets. They exist only inside the throwaway `postgres:16` containers that a single job creates and discards. They are never valid for any real database, because the `_preview` name rule and the bootstrap refusal are enforced in code. The precedent is `k5b-ui-validation.yml` lines 14-15 and 43, which already use literal passwords in a Postgres service.

Caveat: the values are visible to anyone who can read the repository, and they stay in git history. Do not reuse them anywhere else.

---

## 6. Ordered commands and expected output

### 6.1 Job `org-slice0-pg`

1. Check out the PR head (`persist-credentials: false`).
2. Set up Node 22.
3. `npm ci --prefix backend`. Requires `backend/package-lock.json`, which does not exist yet (blocker B1).
4. Create roles `howdi_org_owner` (NOLOGIN), `howdi_migrator` and `howdi_app`, the database `org_slice0_ci_disposable_preview`, and `pgcrypto`, all as the postgres superuser.
5. Run `backend/migrations/bootstrap/org-roles-and-schema.sql` as the superuser with `-v app_role=howdi_app`.
6. Step "Prove the test roles are restricted" (G6 script). Expected output: `restricted roles proven: howdi_app and howdi_migrator`.
7. `node backend/tests/org-pg/run.cjs`.

Expected output from step 7, with checks named as the suite prints them:

| Scenario | Tests | Pass | Fail | Skipped |
|---|---|---|---|---|
| Repository as it stands (no workflow file) | 157 | 152 | 0 | 5 (G1, G2, G4, G5, G6) |
| Draft present, unchanged (verified) | 157 | 153 | 2 (G4, G5) | 2 (G1, G2) |
| After blockers B1, B2, B3 are resolved (projected, not verified) | 157 | 155 | 0 | 2 (G1, G2) |

The projected row assumes G4 passes once the lockfile and SHA pins exist, and G5 passes once `b1-runtime-gate.yml` exists. G4's lockfile content checks (07:40-44) have not been exercised.

The School suite (47 pass) is not part of this draft and was not re-run here.

### 6.2 Job `org-actual-server`

1. Check out, set up Node 22, `npm ci --prefix backend`.
2. Create roles and the database (`howdi_main` as owner, CREATEDB).
3. Bootstrap as the superuser (same file).
4. `node backend/scripts/migrate.cjs up` with `MIGRATION_DATABASE_URL` set to the migrator.
5. `node --test --test-reporter=tap backend/tests/org-pg/server/actual-server.test.cjs`, output written to a file, then the count rule: exactly 9 tests, 0 skipped, 0 failed.

Expected: 9 pass (S1 to S9).
Actual, on a scratch database: 9 fail. The `before` hook posts to `/api/v8/onboarding/profile` and gets `404 API endpoint not found` (actual-server.test.cjs 109). That route does not exist in the backend. Its only reference is that test file. The count rule failed closed as designed (`tests=9 skipped=0 failed=9`, exit 1). See blocker B4.

### 6.3 Job `legacy-regression` (matrix `ref: [base, head]`)

1. Check out the driver from the PR head into `driver/`, and the commit under test (base SHA or head SHA) into `target/`.
2. Set up Node 22. `npm ci --prefix driver/backend` (head lockfile). `npm ci --prefix target` (root).
3. Create role `regress_ci` (CREATEDB NOCREATEROLE NOREPLICATION).
4. Install Playwright Chromium in `target/`.
5. `node driver/backend/tests/org-pg/regression/legacy-regression.cjs --repo target --label <base|head> --out summary-<ref>.json --logs logs-<ref>`.
6. Upload the summary and logs as `regression-<ref>`.

Expected: one summary per ref, which the verdict compares. Not verified. The driver needs 10 inputs that are missing from this checkout (section 9, B5), so both refs will probably record failures. Those failures would be reported as pre-existing `todo` items if they fail the same way at both refs.

### 6.4 Job `g1g2-verdict`

1. Check out the head (driver).
2. Download `regression-base` and `regression-head`.
3. `node --test backend/tests/org-pg/regression/g1g2.test.cjs` with the four environment variables above.

Expected: G0, G1 and G2, plus `todo` entries for pre-existing failures and `skip` entries for runner skips. Not verified.

---

## 7. Fail-closed behaviour

| Condition | Result | Where enforced |
|---|---|---|
| Any Organisation suite test fails | Job fails | `run.cjs` exit status |
| actual-server: tests not 9, any skip, any failure | Job fails | count rule in the draft (exit 1, verified) |
| actual-server: `ORG_SERVER_REQUIRED=1` and URLs missing | Throws at load, the job fails and does not skip | `actual-server.test.cjs` 28 |
| Restricted-role script finds a privileged attribute | Exit 1 with the required message | the draft's G6 step (verified) |
| `ORG_TEST_SUPERUSER_URL` missing in CI | G6 fails, does not skip | `07` 75-77 |
| Workflow file absent when running locally | G4, G5, G6 skip, with the message "not adopted". This is not a failure | `07` 12. Changing this needs an edit to `07`, which is out of scope here (B6). In CI the workflow exists by definition, so the case cannot arise there |
| `REGRESSION_PG_URL` missing | Driver exits 2, the job fails | `legacy-regression.cjs` 30 |
| A summary is missing or the download fails | Verdict fails | `g1g2.test.cjs` 22-24 throws; `always()` runs the verdict so the failure is visible |
| Driver produces no summary file | Upload with `if-no-files-found: error` fails | draft |
| Driver records a failing step | Driver exits 0 (it records, it does not judge); the verdict decides | `legacy-regression.cjs` 171 |

---

## 8. Verification performed

All runs used the disposable PostgreSQL 16 on 127.0.0.1:54330 (trust authentication). Two scratch databases were created and left in place for the owner to drop: `org_slice0_wf_proposal_preview` and `org_slice0_wf_proposal_disposable_preview`. The existing roles `howdi_app`, `howdi_migrator` and `howdi_org_owner` were used, with their existing attributes checked (`howdi_app` and `howdi_migrator` NOSUPERUSER NOBYPASSRLS, `howdi_org_owner` NOLOGIN). No persistent roles were created. The G6 run created five temporary `org_g6_*` roles and dropped them (count 0 afterwards).

- YAML parse: PyYAML 6.0.3 `safe_load` succeeds. Jobs, steps and needs match the design. One quirk: PyYAML reads the unquoted `on:` key as the boolean `True`. GitHub parses YAML 1.2, where it is the string `on`. `js-yaml` is not in `backend/node_modules`, so no second parser was used.
- Organisation suite, repository as it stands: 157 tests, 152 pass, 0 fail, 5 skipped. The five skips are G1, G2, G4, G5, G6 (lines 54-59 of the log). This matches the batch report.
- Organisation suite, draft placed as a workflow in a scratch copy: 157 tests, 153 pass, 2 fail (G4, G5), 2 skipped (G1, G2). G6 passes, and the temporary `org_g6_*` roles were removed (count 0).
- G4 with well-formed fake pins (scratch copy only): fails with ENOENT on `backend/package-lock.json`.
- G5 structural assertions 51-66 pass against the draft. Only 68 fails, because `b1-runtime-gate.yml` is absent.
- actual-server gate: failed at the onboarding route as described in 6.2. The count rule correctly rejected the run.
- Logs: `scratchpad/org-slice0-check/` contains `org-pg-baseline.txt`, `full-with-workflow.txt`, `harness-g456.txt` and `actual-server.tap`.

Not run: the School suite, the legacy regression driver (B1 inputs are missing), the verdict job, any GitHub-hosted runner, and the SHA resolution. GitHub API access was not enabled for this session (HTTP 403), so the action commit SHAs could not be resolved.

---

## 9. Blockers and decisions needed

- **B1. `backend/package-lock.json` does not exist.** G4 reads it (07:37), and every `npm ci` in the draft needs it. Owner: commit a lockfile generated from `backend/package.json`. Not done here, because it would be a new file outside the two permitted paths.
- **B2. Action pins are placeholders.** Every `uses:` line has `PIN-SHA-REQUIRED-...`, so G4 fails closed (verified). Owner: resolve full 40-hex commit SHAs for `actions/checkout`, `actions/setup-node`, `actions/upload-artifact` and `actions/download-artifact` (v4). `deno.yml` and `k5b-ui-validation.yml` use unpinned tags, so this is a convention change for the new file only.
- **B3. `.github/workflows/b1-runtime-gate.yml` does not exist.** G5 requires it (07:67). Owner: either add a B1 gate workflow, or change 07:67 with a reviewed edit. Choosing between them is a decision.
- **B4. The actual-server gate calls a route that does not exist.** `POST /api/v8/onboarding/profile` (actual-server.test.cjs 109) returns 404. No backend module defines it. Owner: implement the route, or change the test. Either way, the nine-test gate cannot pass today.
- **B5. Inputs for the B1 and k5 driver are missing from this checkout.** Ten items: `scripts/ci/playwright.config.cjs`, `scripts/ci/b1-postgres-proof.cjs`, `scripts/ci/b1-postgres-restart-proof.cjs`, `scripts/ci/b1-postgres-browser-prep.cjs`, `backend/tests/k5b-pg/run.cjs`, `backend/tests/home-preferences-routes.test.cjs`, `apps/customer/tests/c1-v8-preference.test.mjs`, `apps/customer/tests/c1-dock-negative.test.mjs`, `apps/customer/tests/spark-actions.test.mjs`, `apps/customer/tests/dock-identity.test.mjs`. G1 and G2 cannot go green until these exist.
- **B6. Absence of the workflow skips G4 to G6 locally.** Making this fail needs a reviewed edit at 07:12 of `07-regression.test.cjs`, for example failing when `CI` is set. That change is outside this task.

---

## 10. Risks and what is not covered

- Synthetic passwords are committed to git history and readable by anyone with repository access (section 5.4).
- The draft publishes port 5432 with the standard service `ports:` syntax. I did not verify whether that syntax can bind to 127.0.0.1 only, so the port may be reachable on the runner's network interface. The runner is ephemeral and the password is synthetic, but the owner should confirm the binding on a real run.
- `postgres:16` is a floating tag. G4 does not pin service images. Pinning by digest is an option.
- The verdict job depends on the matrix finishing. If the base checkout fails to install dependencies, the whole legacy job fails and the verdict fails closed. That is the intended behaviour, but it hides the base result.
- G1 and G2 depend on a Playwright Chromium install and on ports 5000 and 5173 being free. Neither has been exercised.
- The `g1g2-verdict` pass count depends on which failures already exist at base. It cannot be projected from the repository as it stands.
- Not covered: School OS suite (47), shop, learn, admin and other suites; the B1 runtime gates; browser tests; deployment, hosting and DNS (none were touched).
- Existing workflows are not SHA-pinned. `k5b-ui-validation.yml` triggers only on `codex/k5b-global-search`. Neither is changed.

---

## 11. Worktree state

While this work was in progress, the branch and worktree changed in ways this task did not make:

- Two commits landed on `integration/batch-c-candidate-20261021`: `c9f3610` (11:54:43 UTC) and `f016fca` (11:59:52 UTC), both "Batch 0 correction" commits. The tip was `ae3d3bc` when this task started. The checks in section 8 were run against `f016fca` or earlier, and the baseline was taken from the scratch copy at that time.
- Seven `apps/customer/tests/howdi-*.browser.mjs` files are modified (mtimes 11:53-11:59 UTC), and `apps/customer/node_modules` appeared at 12:00 UTC.

None of the commands run here touch `apps/customer` or the commits. Nothing was reset, reverted or committed by this task, because that would change git state. Another writer is active on this branch, so check the tip and the working tree before any commit from this worktree. The only new files from this task are the two documents.
