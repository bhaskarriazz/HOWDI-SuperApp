# Q-004 migration-ledger reconciliation (read-only)

No migration was created, renumbered or executed in this batch.

| Identifier | Current repository identity | Disposition |
|---|---|---|
| 0034 | `0034_org_web_studio_drafts` | Occupied; preserve identity and ancestry. |
| 0035 | `0035_org_web_theme_submissions` | Occupied; preserve identity and forward-only history. |
| 0036 | `0036_referral_schema_bootstrap` | Present in this checkout but still disputed/provisional against School Video; do not reuse or assign to W10. |
| W10 status ordering | No migration file/number | Requires a new ledger decision after the 0036 conflict is resolved. |
| `video_progress` consent | No migration file/number | Separate guardian-consent dependency; must precede any progress API exposure. |

The W10 implementation therefore remains schema-gated: `status_version` and `howdi_v8_works_status_idempotency` are proposed in the unnumbered W10 migration artifact only. The route fails closed with 503 when those objects are absent or incompatible. No PostgreSQL startup, migration execution or production mutation occurred.
