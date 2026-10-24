# HOWDI Bundle Reconciliation (read-only)

Integration reference: `integration/batch-c-candidate-20261021` = `824764f` (146 commits, root `5f3af8c`, history complete).
Worktree: `/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int`

## Four counts (distinct SHAs)

| Measure | Count |
|---|---|
| Total heads (distinct SHAs across all bundle heads) | **22** |
| Heads present as objects in the worktree repo | **7** |
| Heads that are ancestors of integration | **6** |
| Heads neither present nor ancestor | **15** |

Supporting figures: 25 distinct (ref, SHA) pairs; 122 bundle-path entries (116 unique paths) that reduce to 30 distinct bundle contents. The 7 present SHAs are the 6 ancestors plus `fc481ce` (`origin/codex/phase2-postgres-ci-verification`), which is present but not an ancestor of integration.

## Method

1. Input set: the 61 paths in `scratchpad/preserve/bundle-paths.txt` plus the 61 files in `scratchpad/preserve/bundles/`, deduplicated to 116 unique paths. Every path exists on disk.
2. `git bundle list-heads <bundle>` per path, excluding the `HEAD` symref.
3. Object presence: `git -C wt-int cat-file -e <sha>^{commit}`.
4. Ancestry: `git -C wt-int merge-base --is-ancestor <sha> integration/batch-c-candidate-20261021`. Only evaluated where the object is present.
5. Duplicate bundle copies were collapsed by md5 (30 distinct contents), so each head is counted once.
6. No fetch, branch, checkout or update-ref was run in the main worktree. A temp bare repo under `scratchpad/tmp-bundle-check` was used only to test bundle completeness. Raw data: `scratchpad/tmp-bundle-check/heads.tsv` and `heads-by-content.tsv`.

## Resolution of the contradiction

`BUNDLE-INVENTORY.csv` reports 65 rows, not heads. Its columns are per bundle-path row, and it lists 61 unique paths, so duplicate copies are counted repeatedly.

- 53 rows are `object-not-in-repo`. These cover **15** distinct SHAs.
- 11 rows are `object-in-repo / ancestor = yes`. These cover **6** distinct SHAs.
- 1 row is `object-in-repo / ancestor = no`. This is `fc481ce`, the seventh present SHA.

The two populations do not overlap: 0 SHAs appear in both the absent and present sets, and 15 + 7 = 22. So "53 not in repo" and "11 ancestors" are different row populations measured over duplicated bundle copies, not conflicting head counts. The true distinct figures are 15 absent and 6 ancestors. The inventory's 22 distinct SHAs match this recount.

## Repository shape caveat

The worktree repo is shallow with one boundary, `30a7733`, whose parent `8db857d` is missing from the repo and from every bundle. Integration itself is not affected: its history is complete back to the parentless root `5f3af8c`, and `30a7733` is not an ancestor of integration. So the ancestry results for integration are exact. The `8db857d` gap only prevents a parent-diff of `30a7733` (see `HOWDI-30A7733-REVIEW.md`).
