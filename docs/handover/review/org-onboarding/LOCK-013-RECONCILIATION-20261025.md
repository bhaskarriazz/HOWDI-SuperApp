# Organisation onboarding reconciliation — 25 October 2026

## Authority and record handling

LOCK-013 (2026-10-22), as clarified by the Founder on 25 October, authorises the required Organisation screens consistent with approved architecture and Zen V2/Atlas. Missing screen-specific visual proof is tracked as a visual verification gap; it is not a new approval gate. ORG-002 through ORG-005 remain `AUTHORISED`.

The historical Atlas and Master Screen Registry rows are preserved unchanged. Current implementation and verification state is additive in [`LOCK-013-RECONCILIATION-20261025.csv`](LOCK-013-RECONCILIATION-20261025.csv). `BUILT` and `VERIFIED` are separate fields; no screen is marked verified by source inspection alone.

## ORG001 collision

`ORG001` identifies Organisation discovery in the active registry. `orgBatch16.jsx` defines the discovery screen and `orgSetup.jsx` applies `BATCH16_WORK` after the older `org.jsx` screen registry. The older `org.jsx` still exports a second `ORG001` definition, so current spread order masks the duplicate.

The registration component is embedded in the discovery page (`RegisterOrganisation` in `orgRegister.jsx`) and its file comment historically calls it an “ORG001 section”. The new tracker uses `ORG-REG-001` solely as a non-colliding feature tracking key and preserves `ORG001` as its historical inline alias. No historical row or runtime screen ID was rewritten.

## Implementation state

- ORG-002 Create organisation, ORG-003 Organisation type, and ORG-004 Business identity verification have customer source and existing backend contracts. Their implementation is recorded `BUILT`; PostgreSQL acceptance and visual verification remain open.
- ORG-005 Organisation profile has API support at `GET/POST /api/v8/org/domains/profile` in `org-domains.cjs` and `org-routes-v8.cjs` but no customer Zen V2 profile editor was found. This is the concrete remaining Batch C screen gap. Use the existing contract and permissions; do not add a parallel API. (Correction to the route path recorded in the first draft of this tracker.)
- The Organisation profile API remains governed by the server's `structure.view` and `structure.manage` capabilities. Tenant resolution and audit behavior remain server-side.

## Coordination and verification

No active Claude Main coding task, matching worktree, or shared branch was available in the current Codex task context when this reconciliation was prepared. To avoid duplicating the required Zen V2 work, the profile editor has not been implemented here. Claude Main should own the Zen V2 screen after the two task contexts are coordinated. This is a coordination gap, not an approval blocker.

Focused non-PostgreSQL regression results are recorded in the turn report. PostgreSQL suites `org-pg/19-membership`, `26-registration`, `27-verification`, `28-reviewer-independence`, and `30-domain-foundations` remain pending until an isolated database is available. The existing S1/S2 acceptance gates, Kisan HOLD, F19/F22 HOLD, and deployment restrictions are unchanged.
