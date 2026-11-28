# FIN-CTRL-01 — isolated Finance source integration and safety register (28 Nov 2026)

## This commit is implementation, not a live commercial launch

Branch: `integration/fin-ctrl-01-source-20261128` (child of C28 `8cdd3461c481deaeb99004783c608bfb4f094b77`).

Included verbatim by source Git blob: pricing engine and **all three** Node test suites from Codex `1f82052cdeac13e4a36775d1066ca51a7b8d3762`; Finance Admin F01–F06 (App mount, JSX, CSS, synthetic fixtures and one focused test file) from CW2 `7abdb9004cd1ff12079374882cbd80008f7cf38a`; proposed staff permission contract from Codex `84cab62cc0eb7b09de369f5d26bda8cc9a8da88f`.

Authoritative visual evidence is retained **at the CW2 commit**, not duplicated into this minimal staging branch:
- https://github.com/bhaskarriazz/HOWDI-SuperApp/tree/7abdb9004cd1ff12079374882cbd80008f7cf38a/apps/admin/docs/evidence/fin-ctrl-01

## New implemented adapter — no route or persistence

`backend/finance-admin-preview-service.cjs` introduces an **unmounted** staff-only Finance *preview* service:
- requires an injected authoritative `resolveStaffSession`; only named staff with a session MFA timestamp is accepted;
- requires `finance.pricing.read` with explicitly returned `GLOBAL_GRANT` (tenant-only grants are insufficient);
- accepts only strictly whitelisted simulation quantities/period/item references from callers; rejects client-supplied policy, price, parties, institution fee obligation, regulatory profile, signal attestation and gateway bearer;
- requires injected `loadPolicySnapshot` and `loadSimulationContext` returning source-marked server assertions. These assertions **do not independently prove DB provenance or legal authority**: integrating handlers must verify them from approved authoritative sources;
- calls the existing preview calculator; rejects any output that is payable, has a final total, pretends legal tax is approved, or indicates payment/settlement was executed;
- rechecks staff session identity, MFA timestamp and the global grant after awaited calls (logout/revocation/account-boundary fence).

`backend/tests/finance-admin-preview-service.test.cjs` covers 12 focused unit cases. **Locally executed under Node v22.16.0: 12/12 PASS; syntax check PASS**, with the exact Git blob hashes matched before committing. The committed calculator's existing 57 tests and Admin's nine focused tests were **previously agent-reported**, not rerun by this coordinator in an integrated repository environment.

## Next implementation lanes (NOT implied to be active)

1. **Admin identity / RBAC (#140):** Verify actual named staff login, MFA, step-up and session revocation in an authorized environment. Only then propose catalog entries `finance.pricing.read/draft/review/approve` with platform-only default-deny grants. C28 catalog still does not define them. Never bridge via `finance.read` or client role labels.
2. **DB owner (#142) + Finance storage design:** Establish exact database owner/schema/RLS before any DDL. Versioned immutable rate policies and effective dates, non-effective drafts, distinct maker-reviewer-approver audit, idempotency, rollback, policy scope (country/state/city, legal entity/merchant/partner/product), and server-authoritative quotes are future work.
3. **Finance API:** Only after RBAC and DB approval, bind the unmounted service to staff-verified source loaders and protected non-money read/simulate APIs; use server-derived party refs and issued institution obligations; never accept request-supplied policy/tax/gateway profiles.
4. **Commercial/legal profiles:** Legal/Finance owner to approve taxes, fee bearer, regulated transport rates, minor/guardian relationships, merchant-of-record and NG51/NG52 tenant-owned settlements. Default to unresolved/ unavailable, no fictitious totals.
5. **Money and ledger:** Preserve existing HPay payment and settlement subsystems; no duplicate ledger, gateway or provider adapter, no card hold or real refund/charge until separate integration, compliance, provider and Founder activation gates.

## Frozen controls

- `MONEY_DISABLED=true`; no finance payment route or Admin financial mutation.
- Migrations `0036` and `0045` HOLD; **no SQL executed**.
- Original C28 HEAD `8cdd3461c481deaeb99004783c608bfb4f094b77` and beta release remain untouched.
- Q-011 Customer monetization source staging remains **separate** at `5919017c358358fe5d5b4d75299c09b2b89c1d53`.
- F01–F06 visual baseline Founder approved at CW2 `1ca64d4e4905b72dd63f27350a352dcd7291effb`, later DTO alignment `7abdb900...` is source delivered.
- #140 Admin named-staff MFA NO-GO; #142 DB owner OPEN. Do not claim authenticated acceptance from synthetic browser fixtures.
