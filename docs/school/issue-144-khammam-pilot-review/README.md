# Issue #144 — Khammam School/Learn pilot review

**Overall verdict: BLOCKED for pilot demonstration with real school roles.** The current integration has mounted School/Learn routes and source-backed APIs, but the candidate's disposable customer schema is held. No current-candidate authenticated school journeys were run. Do not schedule a partner demonstration or describe this as hosted acceptance.

## Source and scope

- Isolated branch: `cw2/khammam-school-144-20261128`
- Starting integration checkpoint: `8cdd3461c481deaeb99004783c608bfb4f094b77`
- Implementation commit: `192e87dc7edc7713b1ea339e44c5b8cbfcb390f8`
- School PR #137 source retained as draft/unmerged at `1928e25b7122743e7d755014d190652527f078c5`; focused EDU004/005/006, INS003, STU007 and INS008 changes are forward-ported in this branch.
- This branch also fixes a reproduced Guardian-route crash: `SchoolScreens.jsx` now imports `useEffect`, already used by that module.
- No backend, SQL, schema, migration, shared shell, navigation, payment, DNS, hosting or production files were changed. `MONEY_DISABLED=true` remains in force.

## Current desktop visual correction

- Isolated branch: `cw2/khammam-school-desktop-144-20261128`
- Exact base: `888ced333162521bd53c9bc1dc577824dd81ccff`
- The branch adds School-local desktop wrappers/styles and the paired responsive browser gallery linked below. The original School candidate and PR #137 are untouched.
- The implementation is not yet integrated, merged, deployed or Founder-approved.

## Verification

- Focused School/Learn source suite: **25 passed, 0 failed**.
- Customer production build: **passed**, 463 modules; the existing large-chunk advisory remains.
- Mounted browser: 11 route screenshots were captured by `capture.mjs` with **0 React page errors** (see `screenshots-manifest.json`). Responses are synthetic, empty/read-only fixtures; this is not authenticated acceptance.
- The isolated disposable HTTP/PostgreSQL browser harness `apps/customer/tests/r48-school-workflows.browser.mjs` is included for later rerun. Its strict loopback/database-name/`MONEY_DISABLED=true` preconditions were not met on this candidate, so it was **not executed** here.
- A separate mounted smoke reproduced the Guardian crash before the import fix. After the fix, the Guardian page rendered its no-linked-child state and emitted no page error.
- `git diff --check`: passed.
- No candidate PostgreSQL or authenticated staff/guardian/student browser journey was executed. The schema readiness gate is held; no hold flag or migration was bypassed.

## Visual authority

The approval ledger is `docs/consolidation/04-visual-acceptance-ledger.csv`. “Approved frame” means the screen frame only; it is not current functional acceptance. CAHUB and the new operations screens remain pending visual approval. SC04 notice-composer styling is specifically not approved (PR #88); only its CA04 entry point has approval. EDU020 school certificates are unavailable. Learn L08 course certificates are a separate, partial feature.

## Khammam pilot verdicts

- **Source/build readiness:** PASS for this isolated local review commit.
- **Visual review:** PARTIAL; approved CA/Learn frames are reference-only and not re-reviewed. Proposal-only screens need Founder visual approval.
- **Authenticated school roles and operations:** BLOCKED on current candidate because the approved disposable schema gate is held.
- **Student/guardian privacy:** Source contracts and focused privacy checks PASS; current role-separated PostgreSQL/browser acceptance is BLOCKED.
- **School-issued certificate:** NOT IMPLEMENTED.
- **School-owned custom domain:** NOT IMPLEMENTED; only a proposal is documented.
- **Khammam partner demonstration / pilot readiness:** NO-GO until the role journeys run on an approved disposable environment and Founder reviews the proposed screens.

## Review package

- [Founder desktop correction — before/after gallery, responsive measurements and test report](responsive-review/index.html)
- [Desktop correction implementation and acceptance limits](responsive-review/desktop-correction.md)
- [Screen-by-screen status matrix](screen-matrix.md)
- [Functional PASS/FAIL/BLOCKED matrix](functional-matrix.md)
- [Role journeys and pilot demonstration script](journey-guide.md)
- [School-owned domain: current state and proposal](custom-domain.md)
- [Codex backend/security blockers](backend-blockers.md)
- [Screenshot gallery](gallery.html)
- [Screenshot provenance manifest](screenshots-manifest.json)
- [All screenshot files](screenshots/)

## Required next gates

1. Codex Main resolves the candidate's approved disposable schema readiness and confirms the current School API/session test environment.
2. Run role-separated disposable tests for administrator/principal, teacher, guardian and student, plus Account A/B and School A/B denial checks.
3. Obtain visual approval for proposal-only screens before treating them as pilot UI.
4. Implement and approve a school certificate service before any school-issued certificate demonstration.
5. Founder separately decides school-domain product, ownership, DNS and hosting policy. Antigravity retains hosting ownership; no DNS changes are authorized by Issue #144.
