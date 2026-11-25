# CW2 → Gemini Antigravity integration handoff

## Review source

- Branch: `cw2/global-myhowdi-completion-20261126`
- Base: CW2 10X reviewed HEAD `b14ff1eb2825c52f7f32966c0e2825b7d00b06b1` (descends from Gemini integration `e578440254cffb0eb03c04d752b1d3310957f179`).
- Current HEAD: see the accompanying branch receipt and `source-manifest.json`; verify with `git rev-parse HEAD`.
- Backend reference `91a04c6f92fca07f39628238e2bc63abed918f15` was inspected read-only; no backend files changed.
- School PR #137 remains untouched.

## Component and routing expectations

- Keep CW2 ownership of `HomeAccount.jsx`, `HomeSettings.jsx`, `extra/account.jsx`, `extra/activity.jsx`, and `zenRoutes.js`; reconcile only these scoped diffs.
- `G06` calls existing `useMyRoles(ctx)` and reads `GET /api/my-howdi/roles` plus `GET /api/v8/rides`. It renders ACTIVE and PENDING in different sections. Never modify Codex role authorization or role destination logic.
- `G14`/`G20`/`G21`/`G15` use the existing `sessionRequests` session-boundary helpers. Preserve the opaque scope and real `ctx` session identity. Do not replace the host adapter or synthesize a backend.
- `G15` uses existing support API contracts and only reports request success when a real response contains a `ticket_code` or `ticket_number`. Confirm API routes are enabled on the selected disposable runtime before acceptance.
- Support uses `/api/support/categories`, `/api/support/tickets/me`, `POST /api/support/tickets` with `{category_id, subject, message, priority:'NORMAL'}`, `/api/support/tickets/:id/detail`, and `/messages`. A possibly committed POST triggers a history recheck, not blind resubmission.
- Route `support`/`help` targets `home:G15`; `G23` directs support actions to G15. Legacy `connect`, `communities`, `requests`, `classic`, and unknown aliases remain explicit G28 bridge/unavailable states.
- No shared shell, App.jsx, backend, onboarding, role module, visual token, or financial operation changes are included.

## Verification boundary

The Chromium package exercises mounted React components with synthetic API responses and includes full-page screenshots. It is component-level evidence only. Antigravity must perform actual integrated app screenshots, authentication/session-switch testing, endpoint diagnosis and a real disposable-backend support/role run before claiming acceptance.

## Restrictions preserved

No merge, deployment, database migration, production write, hosting change, payment activation, or role authorization change was performed. `MONEY_DISABLED=true` is unchanged.
