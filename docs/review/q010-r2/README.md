# Q-010-R2 security review package

This folder holds the evidence for the Q-010-R2 security review. It is documentation only and changes no code.

| | |
|---|---|
| Code under review | HOWDI-SuperApp `claude/q010-r2-security-correction` @ `ca8e976e57bfca26aa135bddb085bb95ae3ac27c` |
| Status | Security review pending. Not merged or deployed. Q-010 open. Q-009 storage activation and Q-007 integration on HOLD. |

## Start here

| File | Purpose |
|---|---|
| `REVIEW-HANDOFF.md` | The four commits, what to scrutinise, exact regression and original-vs-fixed commands, recorded results |
| `patches/0001…0004-*.patch` | Exact diffs (`git format-patch 86a17a7..ca8e976`) |
| `SECURITY-FINDINGS.md` | F1 `/api/teacher/portal` internal IDs · F2 real-account draft-key defect (missing `user.id` contract) · F3 shared-device theme preferences. Recorded, not corrected. |
| `TEST-FAILURE-CLASSIFICATION.md` | New security tests (all pass) vs the 3 pre-existing customer failures and other known items |
| `DECISIONS-AND-PLAN.md` | Exact remaining decisions D1–D13 and the smallest safe plan S1–S7 |
| `VISUAL-APPROVAL-STATUS.md` | Q-009-A approved (frozen) and Q-009-R4 pending, with checksums |

## Evidence

- **`evidence/`** holds:
  - the 8-page morning report (PDF and MD);
  - the 100-point matrix (CSV);
  - the approval register and approval record;
  - Stage 2B, customer unit and browser logs;
  - the 12-file package `Q009-Q010-MORNING-PACKAGE.zip` (`e8e27c1a2aa1e8dded6ad7e61cd63e4126b6fb7b951f5a0c1a0cd8c223a2ac5c`) and its `SHA256SUMS.txt`;
  - the 01 Nov handoff and the readiness matrix.
- **`visual-approvals/`** holds the frozen Q-009-A baseline and the pending Q-009-R4 package, stored unchanged.
- **`MANIFEST.sha256`** lists checksums for every file in this folder. Verify with `sha256sum -c MANIFEST.sha256`.
