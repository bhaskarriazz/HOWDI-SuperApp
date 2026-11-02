# Q-010 REV3: review index and evidence preservation (Q-010-EVIDENCE-001)

This package is documentation only. It changes no application code, tests, schemas, migrations or configuration.

**What it does not do:**
- It does not resolve the F-P1 payout-route authorization bypass. F-P1 remains a priority correction candidate.
- It does not close Q-010.
- It does not merge anything.

**Branch base:** this branch starts at C (`5b3a89c`), the commit the source locations below refer to. Every cited line number is at `5b3a89c`, under `backend/`.

## 1. Frozen checkpoints (unchanged by this branch)

| Package | Branch | Commit | Parent |
|---|---|---|---|
| A: Windows private-storage fail-closed | `claude/q010-rev2-a-windows-fail-closed` | `7a7100c875b06b148e7296b8db796752a98919d6` | `1a22d250c2a344286921e89a66bfdba2b83a2429` |
| B: teacher portal (`approved_at` removed) | `claude/q010-rev1-b-f1-approved-at` | `fe8c19997e9a6aa8f44dc735c72d7d657b3ed25d` | `5763e85` |
| C: teacher KYC / review / list staff-only | `claude/q010-rev2-c-teacher-kyc-staff-only` | `5b3a89c3631191d7031c74042c9bd378016a145f` | `5fddc1b2542badb96386a3ac6f6a61ce55bfd369` |

## 2. Independent REV3 dispositions (Codex Main, as relayed in the founder directive Q-010-REV3-R1)

| Package | Disposition |
|---|---|
| A `7a7100c` | **PASS for the Windows correction.** Freeze unchanged. Linux and other runtime acceptance remains separate. |
| B `fe8c199` | **SOURCE REVIEW PASS.** Freeze unchanged. Database and runtime acceptance pending. |
| C `5b3a89c` | **CORRECTION REQUIRED.** |

**Recorded in the founder directive:**
- The independent findings are accepted for correction planning.
- The A and C commits were independently confirmed on GitHub.

**Not accepted:**
- An author correction candidate for REV3-R1 exists on `claude/q010-rev3-p1-payout-shared-allowlist` @ `98385328791b62003b1ab191d68af48ecfc2d33b`.
- It is **pending independent review and is not an accepted fix.** Its evidence lives in that commit's message and test, not in this package.

## 3. Findings

**Provenance legend:**
- **IC (independently confirmed):** stated by the independent reviewer in a disposition relayed by the founder.
- **AA (author analysis):** Claude Code's reading of the source and its own test runs. It is author evidence, not acceptance.

### F-P1: case-variant teacher payout-route authorization bypass (priority; open)

**Provenance:**
- IC: flagged for priority independent investigation, and accepted for correction planning in REV3, which asked for independent reproduction of the classifier mismatch.
- AA: the source reasoning and probe below.

**Source locations:**
- `admin-route-policy.cjs:18`: the payout money rule, matched case-sensitively.
- `admin-route-policy.cjs:25`: the generic money-verb rule, also case-sensitive.
- `server.js:36458`: the compliance handler regex, case-insensitive (`/i`).
- `server.js:36479–36483`: the `payout_status` READY/HOLD update and the PAYOUT_* event.
- `admin-staff.cjs:642`: shared sessions pass on non-staffOnly, non-platformOnly action rules.

**Mechanism (AA):**
1. `POST …/teachers/:id/PAYOUT/ready` misses the money rules.
2. It matches the generic learn-earn rule (`learn.manage`), which shared sessions can reach.
3. The handler lowercases the path segment and updates `payout_status`.

**Author evidence:**
- **At freeze:** a classifier-only probe (`classify` returned `action learn.manage`).
- **Later, under REV3-R1, on `98385328`:** an HTTP reproduction in which shared and `learn.manage` sessions got 200 on mixed-case payout READY/HOLD. That run's logs are not part of this package.

### F-2: compliance handler 500 discloses error detail (open)

- **Provenance:** AA, preserved as a separate finding by founder direction.
- **Location:** `server.js:36484` returns `detail: error.message`.

### F-3: excessive KYC / payout response fields (open)

- **Provenance:** AA, preserved as a separate finding.
- **Location:** `server.js:36477` (KYC) and `server.js:36483` (payout) return `teacher: row` from `UPDATE … RETURNING *`.

### F-4: audit actor attribution fallback (open; no impersonation found)

- **Provenance:** AA, preserved as a separate finding.
- **Locations:**
  - `server.js:36464`: `actor = clean(body.actor) || 'HOWDI Admin'`
  - `server.js:9550–9551`: `admNormaliseBody` leaves a non-object body unchanged
- **Effect:** a non-object JSON body records the generic label. A spoofed object `actor` is replaced by the session actor (ADM-ACTOR-001), as C's tests assert.

### F-5: shared-session Admin allowlist gap (open on C)

**Provenance:**
- IC: the reviewer confirmed that candidate C does not contain the previously approved central exact Q-004 allowlist.
- AA: the location below.

**Location:** `admin-staff.cjs:642`. On C, a shared session passes every classified action route that is not marked staffOnly or platformOnly.

## 4. Evidence in this package

**Contents:**
- `FINDINGS-PRESERVED.md`: the complete, unmodified author record written at the REV3 freeze.
- `evidence/`: 30 sanitized logs. They are the A and C failing-before / passing-after runs and the regression runs.
  - `rev2a-*` is A: the Windows branch before and after, non-root runs, and regressions.
  - `rev2c-*` is C: before and after, `adm-actor` before and after, and regressions.
- `EVIDENCE-MANIFEST.md`: one row per file with its purpose and its SHA-256 before and after sanitization.
- `SHA256SUMS.txt` (sanitized copies) and `ORIGINAL-SHA256SUMS.txt` (originals, which stay unmodified in the workspace).

**Sanitization:**
- The logs were scanned for credentials, access tokens, cookies, database URLs and passwords, private keys, emails, phone numbers and long hex secrets. None were found.
- Synthetic database identifiers (a teacher UUID and `"user_id":"1"`) in `rev2c-before.log` and `rev2c-actor-before.log` were replaced with `<uuid-redacted>` / `<id-redacted>`.
- All records are synthetic test fixtures. There are no database dumps and no production data.
