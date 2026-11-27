# C28-04 and C28-05 Vendor applicant reference increment

The four Vendor submission routes share the same application-code authority and applicant acknowledgement. The older routes preserve their existing authentication and validation semantics. Use the signed-in Stage 3 flow for draft/resume and final submission.

| Request | Permission and outcome |
| --- | --- |
| `POST /api/onboarding/vendor/submit` | Active Customer session and valid application with explicit consent. A successful transaction stores the application and pending role and clears the caller's draft. |
| `POST /api/vendors/applications`, `/api/vendor/applications`, `/api/vendors/apply` | Compatibility aliases retain existing behavior, including unlinked submissions. A linked applicant is resolved only from the active session. |

Accepted applications return HTTP `201`. The reference preserves the existing `HOWDI-VA-` prefix and adds a 24-character uppercase hexadecimal random suffix. The existing database uniqueness constraint rejects collisions atomically. Only that conflict is retried, at most three total attempts. Existing references continue to work. Application references do not grant seller authority, identify the account or serve as an operational vendor ID.

```json
{
  "status": "success",
  "application": {
    "applicationCode": "HOWDI-VA-1234567890ABCDEF12345678",
    "status": "new",
    "submittedAt": "2026-11-28T00:00:00Z"
  }
}
```

The applicant receives no internal IDs, contact data, GST information or converted seller ID. Keep the reference for display and status unchanged. Existing `401` sign-in, `400` validation and consent failures remain. A reference collision that exhausts retries returns `503 APPLICATION_REFERENCE_UNAVAILABLE`, with the Stage 3 draft retained. A later user retry is separate from the server's collision retry, so this increment does not establish end-to-end submit idempotency.

Antigravity should integrate the Vendor submit hunk, focused regression and handoff. Verify the existing `howdi_vendor_applications.application_code` uniqueness constraint plus native draft and approval behavior on an approved disposable PostgreSQL target. The tests cover the actual route and DTO with fixture database results, including forced conflicts and rollback.

Legacy Admin Vendor application list/status routes still identify a row by internal numeric ID and return broader data. They require a coordinated Admin route and CW2 contract replacement with reviewed fields. The applicant-facing correction does not change that Admin interface. Approved seller access, correction history, storefront activation, other operational reference issuers and tenant-linked acceptance remain under their separate gates.
