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

The active `2026-11-10 Agent Control` owner/next-action cells were corrected for rows **2, 9, 10, 20, 24 and 27**: Q-012-B customer, Auth V2/session follow-through, Organisation home-extra, and Work R4. Each row now names CW2 for the transferred current work; Gemini integration and Codex backend responsibilities remain explicit. Dated transfer notes preserve the earlier instructions and source-author receipts. The protected Auth V2 source-custody gate remains closed. Work R4 remains blocked until the exact original object is available; CW2 is not to reconstruct it.

## R4.7 / R4.8 source reconciliation

### Current integration branch

- `integration/r4-7-final-consolidation` and `release/beta-integration-rev3` both point to **`7092244db65554c2170fe118aef13f9da3810a6c`**.
- The supplied R4.7 receipt SHA **`96b95e32ff864e84b102ad31cc99b6b9c82d0823`** is an ancestor of the current integration branch, eight commits behind it.
- Current integration is not the obsolete pre-consolidation baseline. New work must compare against `7092244`.

### CW2 PR #108 comparison

- PR #108 is **closed and merged** at `e786072a4a231503156b80f7ad2dcf01ee5ccabd`, with recorded head **`a5e28b32b4f5e64716b5b08297579924cf42a56a`**.
- The earlier receipt SHA `a9d4b80ca1b25e51cbb549f47845f795cc2a7c0e` is an ancestor of `a5e28b3` and is also in current integration history.
- `a9d4b80..a5e28b3` changes six paths (46 insertions, 13 deletions): the SchoolMore transport preview plus its focused test and tracker/handoff updates. Merge `e786072` contains `a5e28b3` as a parent, so the newer PR #108 content is already included. **Do not cherry-pick or integrate it again.**

### Codex Main PR #110 discrepancy

- GitHub currently reports PR #110 **open/draft**, head `80aa7c8a0987d2aa562ad81aac45d1f3bc9abbf7`.
- Current integration contains the earlier `c813b1c` slice associated with PR #110, but the latest PR head is not an ancestor of current integration.
- Three later commits are absent from integration: `1d038ba` (school certificate contract/migration), `db9d02b` (Admin runtime incidents) and `80aa7c8` (HPay aggregate export). They touch backend, database, Admin/security and remain with Codex Main. Do not import them from CW2.

### CW2 follow-up PR #111

- PR #111 is **open/draft**, base `7092244`, head `bd421a6e994716131109953c2176919c5129016d`.
- It carries the tenant-scoped configuration-draft reset and local responsive screenshots added after PR #108. It is not in the current integration branch; Gemini owns review/integration.
- GitHub reports no status checks and no workflow runs for the inspected integration/PR commits.

## Runtime and test evidence limits

- The founder-supplied receipt reports 308 automated tests, PostgreSQL preview recovery and local backend health. I found no matching test log or receipt file in this checkout/Drive search, and GitHub returned no checks/workflow runs for `96b95e3` or `7092244`; these numbers are therefore **reported, not independently verified here**.
- This checkout’s top-level `npm test` is a placeholder that exits with “no test specified”; it cannot reproduce the reported 308 count. An unrelated CW2 log in the workspace reports 125 tests and is not used as evidence for the R4.7 count.
- The managed Cloud environment is running/connected but has no app portals; no local backend or PostgreSQL process is running in this task environment.
- Read-only requests to `https://beta.howdi.in/` and `/api/health` both returned HTTP 302. The browser bridge failed initialization. This proves only that the requests are redirected; it does not confirm frontend, backend or PostgreSQL health.
- The supplied report of prior PostgreSQL recovery is preserved as historical evidence. A new authorized preview database/runtime is not available for a current retest.

## Next execution order

1. Reconcile the exact live GitHub/Drive owner register with this transfer record; never replace historical authored-by fields.
2. Continue CW2 work from integration SHA `7092244`, using the transferred inventory to select the highest-priority **approved, unblocked** frontend gap. Preserve functionality already present in current integration and CW2 branches.
3. Keep Q-007 and release gates closed until Gemini integration, Codex Main security/contract evidence and hosted browser verification are available.
4. Gemini integrates and hosts only after required gates pass; the team verifies the deployed SHA and browser flow afterward.
