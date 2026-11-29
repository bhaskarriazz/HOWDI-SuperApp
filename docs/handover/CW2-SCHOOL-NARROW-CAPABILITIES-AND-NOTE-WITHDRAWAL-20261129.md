# CW2 School narrow-permission frontend contract

**Status:** Frontend consumes the additive response fields below. Backend contract is not present in the inspected source and requires Codex Main implementation/review. No new route, capability, role, schema or permission grant is introduced by this change.

## Current source behavior

- `GET /api/v8/org/roles` returns the role catalogue and the current viewer's active role codes, but the route requires `members.view`.
- `GET /api/v8/org/spaces` returns the current account's spaces without a self-only capability list.
- `GET /api/v8/school/me/classes` is self-scoped. `classes[]` includes year, but `subjects[]` currently omits year and is limited to assigned subjects.
- `GET /api/v8/school/subjects?year=...` currently requires `members.view`.
- `GET /api/v8/school/notes?...` requires `homework.view` and omits author/action eligibility.
- `POST /api/v8/school/notes/:code/withdraw` already requires `homework.manage`, checks that `created_by_user_id` is the current user, and only withdraws a currently published note.

## Additive contract request to Codex Main

Keep all current routes and authorization checks. Extend only their response DTOs:

1. `GET /api/v8/org/spaces`: add `self_capabilities: string[]` to each space the signed-in user actively belongs to. Compute from that viewer's active grants in that exact tenant. Do not return a role catalogue, another member's grants, internal IDs or stale grants. Existing clients may ignore this field.
2. `GET /api/v8/school/me/classes`: include `year` in each `subjects[]` row, and return only subjects the current viewer may use in their server-authorized sections. Suggested existing fields remain `class`, `section`, `subject`; `year` is required to avoid cross-year ambiguity. Do not widen to the school's full catalogue for a narrow teacher.
3. `GET /api/v8/school/notes`: add `can_withdraw: boolean` per published note. `true` only when this current viewer is the author and currently satisfies the same server-side permission/section checks as the existing withdrawal route. Return `false` for every other note. Do not expose author IDs or a new author identity field.
4. Preserve `POST /api/v8/school/notes/:code/withdraw` as the authority. It must continue to enforce tenant, current session, current permission, author ownership and published status on every request. The client requires the existing confirmed response shape `{ code, status: "withdrawn" }` before removing the row or showing success.

## Frontend behavior in this branch

- Permission discovery first consumes the existing `/api/v8/org/roles` DTO, deriving only capabilities for codes in `you`; the catalogue-wide `capabilities` array is never treated as a grant.
- Only a 403 from the role-directory request triggers a read of the existing `/api/v8/org/spaces` route. The client matches the exact selected school and consumes only its `self_capabilities`. Missing, malformed or cross-space data remains blocked. There is no browser-side capability default or persistent cache.
- When `/school/subjects` is denied, Teacher tools may use only the exact selected year/class/section rows returned in the existing self-scoped `/school/me/classes` DTO. Yearless rows are rejected.
- The Withdraw button is rendered only when that note's server response has `can_withdraw === true`; it is independent of the role-directory display permission. A successful mutation must return the expected note code and `status: "withdrawn"`. Missing flags, false flags, malformed success responses and API errors do not produce a success claim.
- All fixtures added in this branch are synthetic. No authenticated PostgreSQL acceptance is claimed.

## Required backend acceptance

Codex Main should add focused tests for narrow teacher grants without `members.view`, cross-school/other-account exclusion, inactive/revoked grants, year-scoped subjects, note author versus non-author, permission revocation between list and withdraw, withdrawn/already-withdrawn notes, and unauthorized tenant selection. Then CW2 can run the same client journeys against an approved disposable school tenant.
