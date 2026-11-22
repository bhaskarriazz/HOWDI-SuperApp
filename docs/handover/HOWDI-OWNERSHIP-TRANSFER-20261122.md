# HOWDI — Permanent implementation ownership correction

**Effective:** 22 November 2026  
**Authority:** Founder  
**Branch:** `cw2/ownership-transfer-20261122` (based on current integration SHA `7092244db65554c2170fe118aef13f9da3810a6c`)

This correction is the current ownership source of truth. Older task bodies and receipts remain as historical evidence; they do not create new work for Claude Main and do not change past commit authorship.

## Current responsibility split

| Owner | Current responsibility |
|---|---|
| Codex Workspace 2 (CW2) | All unfinished former Claude Main frontend, architecture, session-boundary, accessibility, approved visual, integration-support and domain implementation work. |
| Gemini Antigravity | Overall integration, publishing, hosting, release assembly and deployed-browser verification. |
| Codex Main | Backend, database, migrations, security acceptance and protected service contracts. |

No new Claude Main assignment is authorized. The transfer does not bypass existing security, API, file-custody, feature-flag, visual-proof or launch gates. `MONEY_DISABLED=true` remains in force. Contact submission/storage and real school dispatch/tracking remain unavailable until their approved backend contracts exist.

## Inventory transfer

`docs/inventory/HOWDI-INVENTORY.csv` had **588 current screen/domain owner entries** whose owner was exactly `Claude Main`. Each current owner field now names `Codex Workspace 2 (CW2)`, and each row records the transfer in its notes. The transferred rows retain their existing implementation states:

| Existing state | Rows |
|---|---:|
| NOT BUILT | 192 |
| IMPLEMENTED-UNVERIFIED | 161 |
| SCREEN-SPECIFIC TEST REFERENCE PRESENT | 133 |
| PREVIEW-ONLY | 55 |
| PARTIAL | 47 |
| **Total transferred** | **588** |

These are assignments, not completion claims. Existing screen IDs, blockers, proofs, source references and historical author attribution are preserved. Codex Main remains responsible for backend/database/security work even where a screen row is transferred.

## Existing queue items requiring CW2 follow-through

| Record | Transferred responsibility | Current caveat |
|---|---|---|
| GitHub #15 — approved Zen V2 live-screen delta | CW2 owns the approved-screen gap matrix, responsive/accessibility corrections and frontend deltas formerly assigned to Claude Main. | Use approved visual proofs; protected shared-shell edits still require a source/region review. |
| GitHub #63 — Q-001/Q-002/Q-007 recovery and integration inventory | CW2 owns the frontend/integration-support portion and the missing-evidence reconciliation. | The Q-002 Connect For You repro is still not recovered. Q-007 final integration remains Gemini-led; Codex Main owns backend/security acceptance. |
| GitHub #47 — Connect frontend batch | CW2 was already the implementation owner. The obsolete handoff target of Claude Main is superseded; send integration artifacts to Gemini. | Preserve already completed Connect work; implement only confirmed missing approved screens. |
| GitHub #68 — Q-011-B customer membership/Connect UI | CW2 takes the former Claude Main frontend portion. | Keep all transaction/payment activation disabled; do not relax `MONEY_DISABLED=true` or Codex Main’s security gates. |
| GitHub #69 / #71 — Q-012-B customer frontend | CW2 takes the unfinished former Claude Main customer frontend lane. | Preserve existing source and ownership of Codex/Gemini/Claude Code items; inspect before modifying or duplicating. |
| GitHub #78 — private beta coordination | Current owner correction is Gemini for integration, publishing and hosting; Codex Main for backend/database/security; CW2 for transferred frontend implementation. | This supersedes conflicting earlier owner text in the historical issue. No deployment is authorized by this record. |
| Drive Agent Control rows 24/27 — Work R4 | CW2 owns recovery/review follow-through for the former Claude Main implementation. | Original `b595bd5` object was not found in the checked remotes; preserve its reported author/tree/parent, do not reconstruct it, and keep it blocked until the original artifact is available. |
| Drive Agent Control rows 9/10 — Auth V2 / Q-012-B protected source | CW2 owns the frontend/session-security follow-through. | Existing exact-file source/custody evidence remains unresolved; do not overwrite protected edits or claim the old scratch patch is integrated. |

The issue bodies, tracker rows and old receipts retain their original authorship and historical assignment text. This table and the appended ownership corrections supersede those owner lines only for present and future execution.

GitHub issue bodies #15, #47, #63, #68, #69 and #78 received append-only ownership corrections. Their historical titles and instructions remain intact. The selected issues currently have no GitHub assignees, and CW2 has no mapped GitHub login in this repository, so no account was invented or substituted; the new owner is recorded in each issue body and both active trackers. PR #71 remains unchanged because its source is attributed to Claude Code, not Claude Main, and it is already existing draft work to preserve.


The current Drive `AI Task Tracker` gained the ownership correction at row **477**, and Spark `00 ACTION BOARD` at row **64**. Current Gemini/Codex/CW2 execution rows **470–472** and **57–59** also received append-only remote-state corrections for the integration/release split and latest PR heads. Older dated AI Task Tracker entries remain historical execution receipts; row 477 is the present ownership correction and prevents old owner text from being read as new assignments. No archived task was deleted or rewritten.

## R4.7 / R4.8 source reconciliation

### Current integration branch

- `integration/r4-7-final-consolidation` points to **`7092244db65554c2170fe118aef13f9da3810a6c`**.
- The separate `release/beta-integration-rev3` branch has advanced to **`07dab56ab0f8e4b2f881564f5c7fd8f16bd68971`**. It is four commits ahead of the integration branch and includes PR #111's merge `ac700aec3330ee2274ca1eb6d04e69c11836917a`, followed by a build-version marker for `R4.8-ac700ae`. This release-branch advancement is source evidence only; beta deployment and runtime acceptance remain unverified.
- The supplied R4.7 receipt SHA **`96b95e32ff864e84b102ad31cc99b6b9c82d0823`** is an ancestor of the current integration branch, eight commits behind it.
- Current integration is not the obsolete pre-consolidation baseline. New work must compare against `7092244` and explicitly account for the newer release branch.

### CW2 PR #108 comparison

- PR #108 is **closed and merged** at `e786072a4a231503156b80f7ad2dcf01ee5ccabd`, with recorded head **`a5e28b32b4f5e64716b5b08297579924cf42a56a`**.
- The earlier receipt SHA `a9d4b80ca1b25e51cbb549f47845f795cc2a7c0e` is an ancestor of `a5e28b3` and is also in current integration history.
- `a9d4b80..a5e28b3` changes six paths (46 insertions, 13 deletions): the SchoolMore transport preview plus its focused test and tracker/handoff updates. Merge `e786072` contains `a5e28b3` as a parent, so the newer PR #108 content is already included. **Do not cherry-pick or integrate it again.**

### Codex Main PR #110 discrepancy

- GitHub currently reports PR #110 **open/draft** at head `14c7b700dc4666c0287abca1ec33b9c0c0904211`, targeting the older release base `dc36f7d885674bd2484e49372ddf7d1baf0d890b`. GitHub reports 104 files in the full PR diff.
- Its branch is not an ancestor of either current integration or the newer release branch. Relative to current integration, 17 commits are not present on PR #110 and six PR #110 commits are not present on integration; its current merge-base delta touches 22 paths. The head-only commits are `1d038ba` (school certificate contract/migration), `db9d02b` (Admin runtime incidents), `80aa7c8` (HPay aggregate export), `22d3f7b` (notification activity summary), `52d1498` (read-only reconciliation exceptions), and `14c7b70` (safe flag rollout controls).
- These changes remain with Codex Main. Gemini must reconcile the current PR against the actual integration/release branches. PR #109 remains open/draft at `30c6164390549e962aefeeb38567d0db72f3e12d`; its current branch overlaps PR #110 on eight paths. Do not import these backend, database, Admin or security changes from CW2.

### CW2 follow-up PR #111

- PR #111 is **closed/merged** into `release/beta-integration-rev3` at `ac700aec3330ee2274ca1eb6d04e69c11836917a`, with head `bd421a6e994716131109953c2176919c5129016d` and base `7092244`.
- It carries the tenant-scoped configuration-draft reset and responsive screenshots. The merge is in the current release branch but **not** in `integration/r4-7-final-consolidation`; Gemini owns reconciliation between those branches.
- GitHub reports no status checks and no workflow runs for the inspected integration/PR commits.

### CW2 ownership-transfer PR #112

- PR #112 remains **open/draft** on branch `cw2/ownership-transfer-20261122`, based on the current integration branch at `7092244`. Its live head SHA is recorded in the PR and current Drive trackers.
- It changes only the owner inventory and handoff documents. Gemini should review it against the release branch as well, since PR #111 updated the same inventory file on the release lineage.

## Runtime and test evidence limits

- The founder-supplied receipt reports 308 automated tests, PostgreSQL preview recovery and local backend health. I found no matching test log or receipt file in this checkout/Drive search, and GitHub returned no status checks for `96b95e3`, `7092244` or PR #112 head `644383b`; these numbers are therefore **reported, not independently verified here**.
- This checkout’s top-level `npm test` is a placeholder that exits with “no test specified”; it cannot reproduce the reported 308 count. An unrelated CW2 log in the workspace reports 125 tests and is not used as evidence for the R4.7 count.
- The managed Cloud environment is running/connected but has no app portals; no local backend or PostgreSQL process is running in this task environment.
- Read-only requests to `https://beta.howdi.in/` and `/api/health` both returned HTTP 302. The browser bridge failed initialization. This proves only that the requests are redirected; it does not confirm frontend, backend or PostgreSQL health.
- The supplied report of prior PostgreSQL recovery is preserved as historical evidence. A new authorized preview database/runtime is not available for a current retest.

## Next execution order

1. Reconcile the exact live GitHub/Drive owner register with this transfer record; never replace historical authored-by fields.
2. Gemini reconciles the current integration branch (`7092244`) with the newer release branch (`07dab56`) and gives CW2 the selected canonical implementation base. Then CW2 uses the transferred inventory to select the highest-priority **approved, unblocked** frontend gap, preserving PR #111 functionality and avoiding duplicates.
3. Keep Q-007 and release gates closed until Gemini integration, Codex Main security/contract evidence and hosted browser verification are available.
4. Gemini integrates and hosts only after required gates pass; the team verifies the deployed SHA and browser flow afterward.
