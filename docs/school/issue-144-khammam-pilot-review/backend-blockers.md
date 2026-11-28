# Issue #144 — Codex Main backend/security blockers

1. **Candidate disposable schema gate:** The current candidate requires sanctioned schema readiness; it is held. Provide an approved disposable environment with schema/tenant databases, `HOWDI_ORG_ACTIVE_KINDS=school`, `MONEY_DISABLED=true`, loopback app/API URLs and disposable accounts. The test harness must not set the readiness flag or run held migrations. Do not use production or alter migration holds 0036/0045.
2. **Real role journeys:** Once approved, test administrator/principal, teacher, guardian and student independently. Include Account A→logout→B, School A→School B, denied direct reads/writes, invite expiry/reuse, guardian consent withdrawal, student guardian-required activation and deep-link access.
3. **Institution application:** Confirm organization application/legal evidence/contact-verification statuses and the exact role-grant/provisioning transition for school tenants. API contracts exist; current candidate Customer/Admin handoff is not authenticated end-to-end here.
4. **Admissions public entry:** CA05 records office-entered applications and server-authorized decisions, but public discovery/application is absent. Confirm whether office-only intake is acceptable for Khammam or a separate public flow is authorized.
5. **Minor documents and consent:** Student roster/invite and guardian link controls exist. School admission document collection, new-admission consent and applicant document storage are not implemented in this UI. Confirm policy before routes or real minor data.
6. **School certificate:** EDU020 has no request, approver queue, durable issue/revoke/reissue, public verification code or secure PDF endpoint. Learn L08 is a separate product. Codex must propose audited tenant-scoped contracts and permissions; Founder must approve issuer policy.
7. **Custom domain:** No request, challenge, DNS/TLS, tenant-host resolver, renewal or removal contract. Requires separate architecture/security/hosting/policy review. No DNS work authorized.
8. **Visual approval:** CAHUB and operations screens remain proposals; SC04 composer styling is explicitly not approved. Get Founder approval before using these screens in a partner pilot.
9. **Fees:** School fees are record-only/manual status. No online payment, settlement or refund. Keep `MONEY_DISABLED=true`.

## Existing security assertions to re-test

- `X-HOWDI-Space` selects a requested context; it is never authorization. Backend resolves the current session and checks membership, role and capability for every request.
- Tenant isolation/RLS remains backend-owned. Never infer tenant access from client state or screenshots.
- Student roster omits guardian contact data. One-time codes are not passwords and are shown once.
- Guardian visibility is limited to linked-child consent. Withdrawal must affect the next request.
- Student activation requires the enforced guardian-confirmation step.
- Fee screens display records only; no financial operation is enabled.
