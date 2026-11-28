# Finance Studio Pricing Administration — Authorization Contract Proposal

**Status:** Documentation proposal only; no catalog entries, grants, routes, database changes, or role assignments have been made.  
**Source base:** `1f82052cdeac13e4a36775d1066ca51a7b8d3762`  
**Design scope:** CW2 Finance Studio F01–F06; pricing-policy access only.

## Proposed action catalog

Every action below is an explicit permission, not a staff role or job-title mapping. All are platform-scoped (`global_only: true`), classified `sensitive`, and non-money (`money` omitted/false). The action does not authorize organisation-scoped pricing or tenant-owned gateway settings.

| Action | Stage | Permitted effect | Prohibited effect |
|---|---|---|---|
| `finance.pricing.read` | Proposed now | Read approved platform pricing-policy versions and their non-secret metadata. | Edit drafts, view secrets, publish rates, or authorize a transaction. |
| `finance.pricing.draft` | Proposed now | Create or edit an explicitly versioned proposed-rate draft; record rationale and actor. | Change the effective policy, publish, enable paid delivery, or initiate financial operations. |
| `finance.pricing.review` | Future | Record an independent review decision on an immutable draft version; return with a reason or mark reviewed. | Edit the reviewed payload, approve it, or publish it. |
| `finance.pricing.approve` | Future | Record independent approval of the exact reviewed version. Approval remains non-effective. | Publish/effect rates or initiate payments, refunds, payouts, or settlement. |

No existing staff role receives these permissions by implication. The Founder/authorized grant issuer must assign exact action grants to named staff after the gates below pass. Do not add them to `TEMPLATES` or infer a Manager/Finance role mapping from a label.

## Enforcement contract

- Fail closed. Until an action is explicitly added to the catalog and granted, access is denied. A valid pricing request must use a named active staff session; shared credentials, Customer sessions, role labels, client claims, and UI visibility are not authority.
- For every read or draft request, resolve the session server-side and call the existing authorization check with `organizationId: null`. Require both `allowed === true` and `reason === "GLOBAL_GRANT"`. `organization_id IS NULL` is the platform grant; tenant-scoped grants must not authorize this surface.
- Require a valid, unexpired, unrevoked staff session and verified MFA. For draft/review/approve, require the existing Admin step-up/fresh-MFA signal. `risk: "sensitive"` is classification metadata in `admin-authz.cjs`; it does not itself enforce MFA. If the current runtime cannot prove the required MFA state/freshness, deny until the approved middleware contract is available. Do not invent a freshness interval here.
- Read/draft access is separate from `finance.read`, `finance.refund.*`, `finance.payout.*`, `hpay.manage`, and `settlement.run`. The pricing actions must not set `money: true` or inherit a payment permission. `MONEY_DISABLED=true` remains in force.
- Drafts must be non-effective, immutable by version, and auditable with staff/session actor, action, version/hash, time, and rationale. Any update creates a new draft version; it cannot mutate an approved/effective version. Reads and writes must not expose provider credentials or internal account identifiers.
- Review and approval must bind to the same immutable version/hash. The original maker, reviewer, and approver must be distinct staff identities and sessions; revoked, expired, changed, or already-decided versions fail closed. Approval alone leaves the version non-effective. A separate publication action and release decision are not currently specified and require explicit authorization before any future implementation.

## Source insertion points for a later authorized implementation

1. [`backend/admin-authz.cjs`](../../backend/admin-authz.cjs): add the four action definitions beside `finance.read` and the existing `finance.refund.*` / `finance.payout.*` entries in `CATALOG`. Set `risk: "sensitive"` and `global_only: true`; do not set `money: true`. `NONMONEY`/`MONEY` are derived from the catalog. Do not change role templates or assign grants in this proposal.
2. The existing `can()` path is the policy boundary: unknown actions deny; non-staff sessions are rejected except the narrow `SHARED_BOOTSTRAP` allowlist; `global_only` rejects organisation scope; active grants are checked from `howdi_staff_grants` per call. Preserve these semantics and add focused negative tests if implementation is later authorized.
3. Future Finance Admin handlers must check the persistent staff session, MFA/step-up, and `can(session, action, { organizationId: null })` before loading or changing pricing data. Require an explicit global-grant result. Do not add a route as part of this contract.
4. Existing `propose()` / `decide()` provides one maker/checker pair per approval. It is not, by itself, proof of a three-person draft/review/approve chain. A later implementation must bind all three identities to one immutable pricing version and transactionally reject self-review, self-approval, reuse, expiry, revocation, and concurrent changes. Do not claim multi-party independence by chaining generic approval rows without preserving and validating the original maker.

## Acceptance criteria

1. No catalog entry/grant means deny; role/title alone means deny; Customer/shared session means deny.
2. A named active staff account with `finance.pricing.read` at global scope can read; a staff account with only tenant scope cannot. Missing, revoked, expired, malformed, or unavailable authorization state denies safely.
3. A staff account with `finance.pricing.draft` can create/edit a versioned proposal only. The active pricing version, publication state, entitlements, ad delivery, payments, ledger, and settlement records remain unchanged.
4. Missing or stale MFA/step-up state denies draft and future review/approve actions. A verified action is audited with staff and session provenance.
5. Future review/approve tests prove distinct maker, reviewer, approver, exact-version/hash binding, denial on alteration/replay/expiry/revocation, and safe concurrent-decision behavior.
6. Pricing permissions do not authorize refund, payout, settlement, or payment routes; payment guards still deny while `MONEY_DISABLED=true`.

## Unresolved blockers

- **Issue #140 — Admin MFA/security gate:** real named-staff Admin login, MFA/session verification, and the approved step-up/freshness contract remain unresolved. Do not use a shared login, reset Founder MFA, or treat source checks as runtime acceptance.
- **Issue #142 — database-owner gate:** before granting or persisting these actions, the database owner must verify the active grant schema accepts the proposed action/scope, runtime read/write permissions, audit/approval storage, and transaction/rollback behavior. No DDL or grant write is authorized here.
- Founder/authorized security owner must designate which already-existing staff accounts may receive each exact global grant. This proposal creates no role and grants nothing.
- No pricing API, draft persistence, publication workflow, or Finance Admin integration is included. A future publish/effective-rate authority and policy owner are separate decisions.

**Holds:** `MONEY_DISABLED=true`; migrations `0036` and `0045` remain HOLD. No routes, database writes, migrations, payment operations, merges, or deployment are authorized by this document.
