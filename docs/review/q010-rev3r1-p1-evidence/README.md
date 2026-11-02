# Q-010-REV3-R1 P1 correction: preserved evidence (documentation only)

This package changes no application code, tests, schemas, migrations or configuration.

**Status:**
- It preserves the author's test evidence for the P1 correction candidate.
- That candidate is **pending independent REV4 acceptance (Codex Main). It is not an accepted fix.**
- This package does not resolve the F-P1 payout-route finding and does not close Q-010.

| Item | Value |
|---|---|
| P1 correction branch | `claude/q010-rev3-p1-payout-shared-allowlist` |
| P1 correction commit | `98385328791b62003b1ab191d68af48ecfc2d33b` (this branch's base; unchanged) |
| Parent (C) | `5b3a89c3631191d7031c74042c9bd378016a145f` |
| Earlier evidence package | `claude/q010-rev3-evidence-preservation` @ `cf388893eb87f7bfb104904b85ee134f3c9d7537` (unchanged) |

## What the logs show (author evidence)

| Evidence | Code under test | Result |
|---|---|---|
| `rev3-before.log` | `5b3a89c` (P1 test added, code unchanged) | 69 pass / 87 fail. Shared and `learn.manage` sessions set teacher `payout_status` READY/HOLD through mixed-case paths (HTTP 200). The shared session reached users, catalogue writes, vendors, works, vibes, staff and audit routes. |
| `rev3-after.log` | `98385328` | 156 / 156 |
| `rev3reg/`, `rev3reg2/`, `rev3-admin-*.log` | `98385328` | Regression suites on the fix |
| `rev3base-reg/`, `rev3base-reg2/`, `rev3base-admin-*.log` | `5b3a89c`, untouched | The same suites on the baseline, to separate pre-existing failures |

## How to read the regression logs

- **`rev3reg/summary.log` and `rev3reg2/summary.log`** record the first run on the fix, before the test alignment.
  - In that run, these suites failed only on assertions that expected the old shared-session behaviour: `adm-routes`, `adm-authz`, `adm-services`, `adm-support-access`, `admin-moderation`, `sr02`, `approval-admin-e2e` and `customer-bridge`.
  - `connect-k3` also failed then, because it extracts source by an exact function signature.
- **Per-suite logs:**
  - For those aligned suites, the per-suite logs in `rev3reg/` and `rev3reg2/` are the final runs after the alignment in `98385328`. These are `adm-routes`, `adm-authz`, `adm-services`, `adm-support-access`, `admin-moderation`, `sr02`, `approval`, `customer-bridge` and `connect-k3`.
  - The intermediate failing per-suite logs were overwritten by those reruns and are not preserved. The summary lines are the record of the first run.
- **MFA suites:** `rev3reg/admin-mfa-*.log` and `rev3reg/admin-override-and-restart.log` (and the baseline equivalents) were run without their database URL. They report "PG_URL is required" on both sides. The valid runs are `rev3-admin-*.log` and `rev3base-admin-*.log` (15, 3 and 2 checks, all passing on both).
- **Pre-existing failures, identical on the baseline:**
  - `adm-s0`
  - `sr01-closeout`
  - `works-booking-auth`
  - `shop-s2-pg` (crash)
  - `connect-k3` (3 admin-home checks)
- **Not runnable here:**
  - `admin-ui-pg` and `customer-ui-pg` (need a built dist plus Playwright)
  - `org-pg` and `school-pg` (not run)

## Files

- `evidence/`: 84 sanitized logs.
- `EVIDENCE-MANIFEST.md`: per-file purpose, redaction count, and SHA-256 before and after sanitization.
- `SHA256SUMS.txt`: sanitized copies. Verify with `cd evidence && sha256sum -c ../SHA256SUMS.txt`.
- `ORIGINAL-SHA256SUMS.txt`: the unmodified originals, kept in the author workspace and not committed.
