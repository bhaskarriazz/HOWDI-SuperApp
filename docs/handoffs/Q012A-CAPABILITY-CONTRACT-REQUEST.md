# Q-012A — Caller-capability contract request (for Codex Main)

Status: REQUEST. No backend change was made by Claude Code. The frontend reader is ready
(`apps/customer/src/v8/zen/home/extra/orgCapability.mjs`, tests 5/5) and grants nothing until the server states it.

## Why

The organisation screens cannot tell what the caller may do. `GET /api/v8/org/spaces` returns only `role` and `role_label`.
`GET /api/v8/org/roles` needs `members.view`, which only owner and manager hold. The frontend must not map roles to
capabilities, because that would duplicate the backend matrix and drift from it.

## Requested fields

### 1. `GET /api/v8/org/spaces`

Add to each space object:

```
capabilities: { "<capability code>": true | false, ... }
```

- Computed by the server for the signed-in caller in that space, using the same `ctx.can()` that guards the routes.
- Keys are the existing capability codes (for example `crm.view`, `crm.sell`, `crm.manage`, `pos.view`, `pos.sell`, `pos.manage`,
  `pos.approve`, `stock.view`, `stock.manage`, `structure.view`, `structure.manage`, `members.view`, `members.manage`).
- Values are booleans only. A code may be omitted; the frontend reads an omitted code as false.
- No other caller data (no ids). Public identity stays `@public_username` per AGENTS.md.

### 2. `GET /api/v8/org/branches`

Add `can_manage: boolean`, true only when the caller holds `structure.manage` in that space. The read guard
(`structure.view`) and the create and close guards (`structure.manage`) stay as they are.

## Frontend rules (already implemented)

- Only an explicit `true` grants. A missing field, `false`, a string, a number, an array or an inherited property is false.
- A role or role label is never read for permissions.
- Showing a control is presentation only. Every action is still checked by the server, and its refusal is shown in words.

## After delivery

1. Claude Code wires `capabilityFor(space, code)` into the Q-012A write forms (CRM, POS, store), with browser tests for an owner,
   a seller, and a response without the field.
2. STR-001 already reads `can_manage`; its browser tests run against the contract double today.

## Questions

1. Is `structure.manage` the capability that guards `createBranch` and branch close in `org-hr.cjs`?
2. Should `capabilities` list every known code (explicit false), or only granted codes? The frontend works with either.
