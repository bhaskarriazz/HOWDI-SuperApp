# Batch 0 regression: Rounds 3 and 4 (for founder review)

Status: **Batch 0 remains OPEN.** Batch 1 has not started.
HEAD for both rounds: `4ad51d0` (branch `integration/batch-c-candidate-20261021`). Tree clean before and after each round.
Frozen runner `run-all.frozen.sh`, SHA-256 `d5d7a93ca86c1091b00db2ba50c37f2027283b628fedabf393bccae0525ba7f8`, unchanged. Every database suite used a freshly created isolated database on the local disposable PostgreSQL 16 (127.0.0.1:54330).

## Timing
- Round 3: 12:42Z to 14:21Z.
- Round 4: 14:21Z to 16:01Z.

## Results (Round 3 and Round 4 identical in outcome)
| Stage | Round 3 | Round 4 |
|---|---|---|
| Backend unit (`node --test`) | 411 pass, 0 fail, 7 skipped | 411 pass, 0 fail, 7 skipped |
| Frontend unit | 155 pass, 0 fail | 155 pass, 0 fail |
| notify-gate | 12 pass, 0 fail | 12 pass, 0 fail |
| Database suites (52 steps) | all exit 0 | all exit 0 |
| Browser suites (14 steps) | 643 of 745 assertions pass | 643 of 745 assertions pass |

The 7 backend unit skips are real-PostgreSQL suites that need a connection-string environment variable (K5E, HPay, K5A, Learn & Earn, Stage 2B, Worker Portal, Zen activity). Each of them ran in the database phase with exit 0 in both rounds.

Seven browser suites exit non-zero. Each failure is a recorded product defect, not a harness crash:
- Learn V8: 24/36
- My HOWDI: 26/56
- Notifications: 57/69
- Shop V8: 26/36
- Shell
- Stories/Vibe
- Story music: 150/188

Organisation skipped checks (5): G1, G2, G4, G5, G6. The CI workflow is a proposal only (`docs/acceptance/batch0/ORG-SLICE0-WORKFLOW-PROPOSAL.md`) and is not active. Blockers are listed in its section 9.

## Open product defects (not marked passing)
- Shell: SHELL-01
- Stories/Vibe: STORIES-01 to 09, 11 to 16, 17 (creator display name, founder decision pending)
- Story music: STORYMUSIC-01, 02, 03, 05, 06
- Learn V8: LEARN-V8-01 to 03
- My HOWDI: MYHOWDI-01 to 07
- Notifications: NOTIF-01 to 03
- Shop V8: SHOP-V8-01 to 04

Decided by the founder and applied: STORIES-10 (approved dark C05 surface), STORYMUSIC-04 (approved per-track Play control; no live playback claimed).

## Evidence
- Round logs: `scratchpad/b0/round3/`, `scratchpad/b0/round4/`
- Evidence tarball (rounds 3 and 4): `scratchpad/b0/HOWDI-BATCH0-ROUNDS3-4-EVIDENCE.tar.gz`, SHA-256 `6022f5bfa366c1d27e26c8fc1077457e254798922fafb884573bd121a7d70f7e`
- Tracker: superseding record in row 223 of the AI Task Tracker; row 216 is kept unchanged.

## Not done
- Batch 0 is not declared complete while product defects and skipped checks remain.
- No push, merge, deployment, production migration or provider activation.
- All 13 security gates remain OPEN.
