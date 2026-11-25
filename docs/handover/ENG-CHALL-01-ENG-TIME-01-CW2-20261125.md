# CW2 Monday Feature Handoff — 25 Nov 2026

## Source

- Branch: `cw2/eng-chall-01-20261125`
- Base: `aa30ca8f6ea513106825df169d493ed529eec572`
- Scope: isolated React child components and tests only
- No route, shell, onboarding, shared CSS, backend, or PR #137 files changed.
- PR #137 remains draft and unmerged at `1928e25b7122743e7d755014d190652527f078c5`.

## Feature status

### ENG-CHALL-01 — Daily Challenges

**Status: BLOCKED on an authenticated personal-goals backend contract.** The Move and Learn child panels are ready to render a truthful unavailable state and controlled loading, offline, error/retry, forbidden, signed-out, and empty states. They do not create goals, record progress, or show badges locally.

Source review found:

- `/api/v8/me/active-day` and `/api/v8/me/active-week` describe HOWDI visit activity, not goal progress.
- Existing creator-challenge and learning-circle/community challenge services have different ownership and authorization scopes.
- No verified account-scoped personal challenge API or persistence schema was found. No API request is made by these components.

The verified service contract must support account-authorized daily/weekly goal creation and edits, manually submitted progress, rest-day/streak rules, weekly results, and noncash badges; derive the owner from the authenticated session, enforce account isolation, and define the applicable calendar/timezone rules. Do not wire client-supplied owner IDs or substitute visit counts, creator challenges, or community challenges.

### ENG-TIME-01 — My Time

**Status: component behavior locally verified; device-only, not server-backed.** The panel requires an opaque, stable per-account `accountKey`, an auth `sessionEpoch`, and `isCurrentSession()` from the host. It starts disabled and only records while the HOWDI tab is visible and has recent interaction. It pauses after 60 seconds idle, on tab background, or when another tab holds the Web Lock. Browsers without Web Locks leave tracking paused. Values stay in browser local storage for the current account and are removed outside the rolling seven-day local-calendar window. The user can set a local daily goal, turn tracking off, retry a storage failure, and confirm local deletion. Offline state is explicit. There is no backend call, external-app/device tracking, notification, or cross-device sync.

Host integration must invalidate `sessionEpoch` and make `isCurrentSession()` false on logout or account switch. Pass an opaque identifier rather than email, handle, or other display PII. Mount in the My HOWDI account area when a canonical host route is available.

## Component contracts

```jsx
<MyTimePanel
  accountKey={opaqueStableAccountScope}
  sessionEpoch={authSessionEpoch}
  isCurrentSession={sessionFence}
/>
```

`Move/ChallengesPanel.jsx` and `Learn/ChallengesPanel.jsx` are adapters over `challenges/DailyChallengesPanel.jsx`. The challenge panel accepts `status` (`loading`, `offline`, `error`, `forbidden`, `signedOut`, `empty`, `unavailable`) and an optional `onRetry`; the host may pass `onRetry` only when it starts a real service request.

## Verification

- Unit: 7 passed, 0 failed (`apps/customer/tests/my-time-state.test.mjs`).
- Browser component harness: passed opt-in, persistence, two-account isolation, storage failure/manual retry, offline, deletion, signed-out, challenge states/retry, and dark mode; 0 API requests; 0 browser page errors; no horizontal overflow at 390×844 and 820×1180.
- Production customer build: passed; Vite reported its existing large-chunk advisory.
- Evidence: `/workspace/shared/howdi-monday-r48-evidence-20261125/` contains `verification.json` and Light/Dark 390px/820px screenshots. These are component-harness captures, not mounted-app or authenticated-backend acceptance.

## Integration dependency

Antigravity owns route integration. The reported candidate base `53524b868e3492a25c68bfad7dbe065436a922d8` was not available in this checkout when implementation began. This branch therefore uses the independently verified `aa30ca8…` baseline and adds only new files. Reconcile these additions against Antigravity's eventual canonical bundle before mounting; do not merge or deploy from this branch.
