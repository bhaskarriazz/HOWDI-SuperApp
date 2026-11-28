# School-owned domain: current state vs proposal

## Current implementation

- A school is an organisation tenant/space selected by its opaque space code in `X-HOWDI-Space` after membership resolution.
- Organisation tenant/membership APIs exist. School APIs authenticate the current account and recheck tenant membership, role and permission on each request.
- No Customer screen or backend route was found for domain request, ownership challenge, DNS verification, TLS issuance/renewal, host-to-tenant routing, domain expiry or removal.
- The current HOWDI-hosted app entry is not proof of an institution-owned domain.

**Verdict: custom domains are not implemented. No school-owned-domain flow can be demonstrated today.**

## Proposed journey (requires separate approval)

1. Authorized school owner requests a hostname and confirms ownership requirements.
2. Platform issues a private, expiring challenge.
3. School adds a specified DNS TXT record; the platform verifies ownership read-only.
4. Platform provisions TLS and binds the verified hostname to exactly one tenant.
5. Host routing checks normalized `Host`, verified binding and active tenant before opening a branded school entry.
6. Authentication remains the user's HOWDI identity; server-side school membership remains the authorization boundary.
7. Define renewal, expiry, domain removal and rollback. Remove host routing before deletion or reassignment.

## Required review before implementation

- Reject unverified domains, collisions, host-header impersonation and cross-tenant routing.
- Test account switching, School A/B isolation, cookies, redirects and direct routes.
- Define canonical HOWDI identity, privacy/SEO behavior, abuse handling, renewal policy, hosting responsibility and costs.
- No DNS/TLS mutations are authorized here. No real hostname or domain service should be configured as part of this task.

This is a proposal only. The screenshot gallery does not emulate DNS or claim verification.
