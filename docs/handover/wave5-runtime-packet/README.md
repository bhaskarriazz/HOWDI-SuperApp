# Wave 5 disposable runtime packet

Review packet only. Publication does **not** authorize execution. Canonical application source is `d7062b2ac2f7e954dfea5b9845cf86241ffdd23d`. No application source is changed by this packet. No database creation, restoration, HBA write/load, referral patch application, fixture execution, service restart or deployment was performed during preparation.

`manifest.json` pins every published file. Its `packetSha256` is SHA-256 of the UTF-8 compact JSON serialization of its ordered `files` array. It excludes itself. Packet-local `.gitattributes` preserves exact bytes through checkout. Independently compare the published Git commit and manifest before running any operator script. Checksums detect drift; they are not a replacement for Founder authorization or Windows operator identity.

## Exact boundaries

Existing recovered PG16 cluster: `7707858779484052080`, IPv4 loopback `127.0.0.1:55433`, data directory `C:/Users/Temp/AppData/Local/HOWDI/Q004-Logical-Recovery-20261114/data`. Neither the damaged original cluster nor PG16/PG17 service configuration is involved.

| New disposable database | NOLOGIN schema/database owner | Restricted LOGIN runtime |
| --- | --- | --- |
| `cw2_q004_wave5_20261115_preview` | `howdi_b0_dba` | `howdi_b0_runtime` |
| `cw2_q004_wave5_org_20261115_preview` | `howdi_org_owner` | `howdi_app` |

Administration uses existing Credential Manager target `HOWDI-Q004-Recovery-Owner-DATABASE_URL` and the independently verified `howdi_q004_restore_operator`. It is an existing privileged recovery operator; the packet neither creates nor elevates any role. Read-only preflight proves both `SET LOCAL ROLE` paths and rolls back. Runtime credentials come from the two exact recovery-runtime targets in `config.json`; passwords, TLS settings and Credential Manager values are never modified.

Do not run the old general-purpose fixture runner, full ACL helper, migration runner or a backend process from this packet. Existing persistent preview databases and their data/grants are not fixture targets. Test Article persistence and tenant security remain **NOT EXECUTED**.

## Restoration inventory

Local archives remain outside Git. Checksum pins are in `config.json` and `proposal.json`:

| Archive | SHA-256 | Allowed data |
| --- | --- | --- |
| `customer-schema-only.cdump` | `f88f8d8cd4a0f13ac61dc9712c6535786b9c6a5067786b71dcb608f838599fa5` | Metadata only; no TABLE DATA or SEQUENCE SET |
| `organisation-schema-only.cdump` | `507410e4598201988ef55d9e745f7fdf3f13d4adc59868f3f68aa863dcfb86c6` | Metadata only; no TABLE DATA or SEQUENCE SET |
| `organisation-reference-catalogues.cdump` | `095c9ab42dac2d0d01281807543b22bcacc516cd358f7e903cf4d7ebb1375e40` | Only the four allowlisted static capability/kind/bundle catalogues and their role-bundle sequence value |

No customer, staff, tenant, membership, session, recovery or personal data is copied. Catalogue seeds do not grant any account membership or capability. No numbered migration, including 0036, is executed. Existing schema objects are reproduced from the pinned snapshot; this is not authority to invent or reconcile new schema contracts.

Both targets must be absent before creation. `CREATE DATABASE ... TEMPLATE template0` creates empty databases; their default PUBLIC CONNECT/TEMPORARY is revoked and CONNECT is granted only to the named runtime role. Database name, owner, cluster, run marker and recorded OID are checked before every subsequent operation. Schema restores use `pg_restore --single-transaction --exit-on-error` against the exact disposable target, retaining the pinned archive's object owners and ACLs. The approved administration actor runs restoration because the customer archive includes `pgcrypto` extension-function ACLs owned by that actor; forcing the NOLOGIN application owner would not preserve that ownership boundary. No source database ACL changes occur.

Each archive restore is atomic. Organisation metadata and its catalogue seeds are separate atomic restores: a seed failure leaves an isolated, unaccepted database for review, **not** an application-ready environment. No automatic retry over partially restored objects. Cleanup requires separate approval.

## HBA proposal and proof limits

Only these two rules are proposed immediately before the existing IPv4 reject-all rule:

```text
host cw2_q004_wave5_20261115_preview howdi_b0_runtime 127.0.0.1/32 scram-sha-256
host cw2_q004_wave5_org_20261115_preview howdi_app 127.0.0.1/32 scram-sha-256
```

Before file SHA-256: `366b25f6b0db5253144c5aa06c98ce3bce594d193a0cdd253426d9c7173bda4a`.
Proposed after file SHA-256: `028a5c3e00dbfd592810d258403b7fdcdbc463fc5d3455e7c6341e2bd03e35bb`.

These rules deliberately change exactly two database/role pairs from rejection to password-authenticated access on IPv4 loopback. A literal assertion of no access expansion would be false. The policy tests prove that all other modeled database/role/address/replication decisions are unchanged: no wildcard database/user, trust, IPv6 allowance or non-loopback address. Existing administrative and persistent-preview rules remain byte-for-byte intact. Port/listen guards separately require only `127.0.0.1:55433`.

On-disk rules and `pg_hba_file_rules` show configuration/parsing, not proof of the currently loaded HBA. A separately approved HBA operation would save a byte-exact backup and PREPARED rollback journal **before** writing, preserve the original file's permissions by updating its existing inode, request configuration load with `pg_reload_conf()` (no service restart), and require fresh connections for both restricted runtimes. It must not be run during this review. The operator must hold exclusive configuration ownership; the database advisory lock coordinates packet operators, not unrelated OS editors. Any file/hash drift stops execution.

## Referral proposal

Protected target: `backend/preview-referrals.cjs`, base Git blob `5e7625f74237bcd72385a5410804cfc3e2649ab7`, proposed blob `71846565511aa7065ebf8a675e3fb1c7702cd03b`.

Exact unapplied patch SHA-256: `610ddd2c0f1868e43d16c4d6309846778591cf3d753722e858709fd57f6d8ae8`.

Only the exact disposable customer database is added to the existing referral-disabled preview target allowlist, behind `HOWDI_Q004_DISPOSABLE_ACCEPTANCE=cw2_q004_wave5_20261115_preview`, `HOWDI_PREVIEW_SANDBOX=1`, `HOWDI_PREVIEW_SCHEMA_READY=1`, restricted runtime identity, existing `HOWDI_PREVIEW_REFERRALS_DISABLED=1`, loopback/port and MONEY_DISABLED checks. Default and persistent-preview behavior stay unchanged. No authentication, session, App, ZenHost, tenant or account-boundary implementation changes. The gate is a configuration boundary, **not** an authorization grant. Runtime account/tenant tests are still required. It must remain unapplied until individual protected-source approval; executor refuses canonical and requires an isolated `codex/wave5-*` branch. Reversal pins the exact proposed blob and patch.

## Safe commands now

Run from this isolated packet checkout in the authorized Windows account. No execution-policy flags or elevation workaround:

```powershell
$packet = 'C:\Users\Temp\Documents\Codex\2026-11-11\howdi-q-004-p0-founder-confirmed\work\howdi-source\work\q004-wave5-packet\docs\handover\wave5-runtime-packet'
powershell.exe -NoProfile -File "$packet\Invoke-Wave5.ps1" -Operation preflight
powershell.exe -NoProfile -File "$packet\Invoke-Wave5.ps1" -Operation create-databases
```

The first command uses protected owner credentials in memory, queries only catalogues/counts inside READ ONLY transactions and always ROLLBACKs. It inspects archives with `pg_restore --list`, not restore. The second is PLAN_ONLY: no credentials are read, no database connection or file mutation occurs. Every mutation operation without `-Execute` behaves the same way. An execution-policy rejection is a blocker for the authorized Windows operator; never bypass it.

`DependencyDirectory` defaults to the existing backend directory containing its locked `pg` dependency. No package installation is performed. ArchiveDirectory defaults to the private Wave 5 evidence directory. Paths may be supplied explicitly but credential source/endpoint and target names cannot be overridden. Reports and journal/approval files must remain outside Git in an operator-protected directory. On Windows, Node's mode 0600 does not establish NTFS access controls: before any future execution the operator must verify directory ACLs restrict modification/read access to the authorized operator, SYSTEM and local Administrators. No secrets are stored in these journal files, but their integrity protects cleanup boundaries.

Focused validation is recorded in `validation-receipt.json`: 36 checks passed. Reproduce the packet-only tests when a relevant packet change warrants it:

```powershell
node --test "$packet\guards.test.cjs" "$packet\hba.test.cjs" "$packet\referral.test.cjs" "$packet\wrapper.test.cjs"
```

The copied original `preview-referrals-wave5.proposed.test.cjs` and its 9/9 receipt are preserved evidence, outside that total. If separately rerun from this new location, set `WAVE5_SOURCE_REPO` to the exact isolated source checkout; its original relative-path default is for its original evidence location. Do not mistake either pure test package for authenticated database acceptance.

## Future execution: individual approval required

`approval.template.json` is intentionally **not an authorization**. For each operation, an authorized operator must independently verify a separately recorded Founder decision for this packet hash and exact operation, run ID, targets and cluster, then prepare a short-lived approval file outside Git. The approval file is an operator attestation of that external decision, not a signed identity credential. Never set it true from this review acknowledgment. Both wrapper and Node enforce the approval binding; direct Node execution does not bypass it.

Run ID must match `q004-wave5-20261115-` plus 12 hexadecimal characters, be newly reserved once, and remain the same throughout the run. Each operation needs its own approval file with a future expiration. Use a protected, unused state directory for that run. With individually authorized files, the exact common invocation is:

```powershell
# FUTURE ONLY: each action listed below requires its own explicit Founder approval.
powershell.exe -NoProfile -File "$packet\Invoke-Wave5.ps1" -Operation create-databases -Execute -RunId $approvedRunId -ApprovalFile $approvedDecisionFile -StateDirectory $protectedRunDirectory
```

Substitute only the approved `-Operation` in dependency order: `create-databases`, `restore-customer`, `restore-organisation`, `apply-hba`, and separately `apply-referral` in an isolated source worktree. No command starts a backend. All approved source/flags, staff-key handling, Account A/B native-login fixture implementation and loopback-only test-runtime startup must be validated in their own authorized acceptance phase. The acceptance matrix in `acceptance-plan.json` is a plan, not executed results.

The credential wrapper uses CredRead in-process and child-only environment variables, never arguments, files or stdout. It strips inherited PG, DATABASE_URL and NODE_OPTIONS settings. `pg_restore` strips inherited libpq overrides and uses only validated endpoint/password/TLS settings. Raw database errors, response bodies, DSNs and stack traces are not printed. Same-user/admin process-memory access remains part of the trusted Windows operator boundary; managed strings cannot be guaranteed zeroized. No historical credentials or sessions are reused for synthetic accounts.

## Rollback and cleanup, not executed

* Referral reversal: separately approve `rollback-referral`; exact patch and proposed source blob must match. No merge or deployment.
* HBA reversal: separately approve `rollback-hba`; saved backup, packet/run ID and exact proposed live hash must match. Restores original bytes and requests configuration load, no restart. Interrupted/partial writes stop for evidence review; no blind overwrite.
* Database cleanup: separately approve `cleanup-databases`, only after HBA reversal where applicable. Actual live HBA must equal the original baseline. Both target names, owners, marker and journal OIDs must match and both must have zero connections before any drop. No FORCE, session termination, fallback database or cascade. Cleanup never touches persistent source databases. A failure before a new database marker is installed intentionally requires manual owner review, not an automatic drop.
* State/backup evidence is retained for audit; the script does not recursively delete it or the private schema archives. No existing preview backup or original damaged data is removed.

## Holds and decision

MONEY_DISABLED=true; four-digit OTP; migration 0036 HOLD; Founder/Admin activation NO-GO; Workspace Launcher/Orientation/SC04 unmounted; no public or new private hosting, deployment, real dispatch, financial service or extra ACL application.

Technical review readiness and permission to execute are separate. Every proposed mutation remains NO-GO until its exact individual approval and fresh guards pass. Successful source tests, archive listing and read-only probes are not PostgreSQL Article persistence, two-account/tenant acceptance or release readiness.
