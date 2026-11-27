# C28-02 and C28-14 | Admin approval integrity | 28 November 2026

Source base `f30b81a3527710acd1ffe87b1c9a9850345ad1cd` on `release/candidate-20261127`. This patch is separate from the earlier platform-route scope patch `b79b908f26132964f04fb73f8abd2e0cb7ce5a50`. Apply both on the integration candidate. This patch requires no schema changes.

## Working baseline and corrected behavior

- Existing `/api/admin/authz/whoami` reports held action/scope grants. Existing staff sessions use named staff and MFA. Route checks resolve active staff, matching organisation or platform grant and revocation on the server. Staff grant/revoke writes include an audit insert inside their transaction.
- Existing approval routes `POST /api/admin/authz/approvals` and `POST /api/admin/authz/approvals/:id/approve|reject` use different maker/checker permissions in the proposal's scope. They record decisions. Downstream execution is a separate workflow.
- The former hash applied the top-level property list recursively, so it could omit nested content. The new domain-separated digest binds complete JSON, including every nested key and the order of array entries. Reordered object keys do not invalidate an approval.
- The decision write now locks the exact version authorized and verified by the checker. PostgreSQL checks the expiry after acquiring the lock. A concurrent state, payload, action, scope or maker change cannot be overwritten using the older read. An expired row becomes `expired` without recording a checker decision.
- The response contract is unchanged. A successful decision returns `200` with `status: "success"` and the existing `approval` envelope. A version conflict returns `409 ALREADY_DECIDED`, an expired proposal returns `409 EXPIRED`, and altered or unverifiable payload returns `409 PAYLOAD_ALTERED`. Different-tenant or revoked grants deny with `403`. The UI should refresh on a conflict and let the maker submit a new proposal if the previous payload cannot be verified. It should avoid retrying the same decision automatically.
- Pending legacy approvals with a flat primitive payload remain verifiable. Older nested approvals require a fresh proposal because the earlier digest could omit fields. No automatic rewrite, approval, or permission change is part of this patch.

Example for CW2 after a decision window expires:

```json
{"status":"error","code":"EXPIRED","message":"Not allowed."}
```

## Manager and Operations proposal

- Keep the existing `operations` role key for approved accounts and make “Manager” a display label only if the Founder approves the mapping. An account with that label and no grants has no elevated permissions.
- Assign only individually approved actions in the verified tenant scope. For example, a tenant workflow maker may receive `ops.config.change.initiate` for that tenant. A different named staff account would separately receive `ops.config.change.approve` for the same tenant. Menu visibility comes from server grants and still needs route-specific denial handling.
- Keep global catalogue and queues that lack a tenant predicate restricted to explicit platform grants. Do not confer platform grants, staff grant delegation, account recovery, MFA administration, audit exports, payment actions or other sensitive permissions through a template. Tenant queue support requires native Tenant A/B testing with the intended restricted Organisation role.
- The Worker application queue and detail/documents at `GET /api/admin/v8/works/applications` and its subpaths require the explicit platform `works.read` grant on a named staff account. Decisions at `POST /api/admin/v8/works/applications/:ref/decide` require platform `works.manage` and recent MFA. The successful response and public `WAP` application locator are the existing contract. The change keeps the existing Works preview gate and returns `403 FORBIDDEN` for a valid staff session with only tenant scope.
- Existing `revoked_at` enforcement and session/approval expiry remain separate controls. Staff grant TTL is not represented by the current grant table. Any future grant-expiry proposal needs a reviewed schema and full coverage of grant checks, lists and delegation. Do not use the proposed UI label as authorization for that change.

## Verification boundary

15 hermetic source and mocked tests passed across `admin-approval-integrity`, `admin-staff-roles-ui` and `admin-audit-read-projection`. Node syntax passed. The fixtures verify policy outcomes and SQL shape. Native PostgreSQL concurrency, negative grant, audit durability, named staff/MFA and restricted runtime acceptance require the approved disposable environment. Issue #140 remains a separate runtime dependency. `MONEY_DISABLED=true` and migrations 0036/0045 remain held.
