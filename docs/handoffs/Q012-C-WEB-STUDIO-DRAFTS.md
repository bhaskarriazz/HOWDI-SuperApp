# Q-012-C — Website Studio draft API

This isolated backend increment extends the existing Organisation Website module and migration 0014 records. It does not create a second website subsystem.

## Scope in this commit

- Persisted read-only catalog for the 15 free `ST-FREE-001..015` draft starters.
- Tenant-scoped draft create, list, read, save, version list, checkpoint and restore operations under `/api/v8/org/web/studio/*`.
- Schema-versioned structured draft JSON, bounded plain-text fields, allowlisted section types and Zen V2 theme tokens.
- A 64 KiB bounded HTTP parser envelope accommodates JSON escaping; the persisted canonical draft document is capped at 24 KiB.
- Session-derived creator and tenant context; existing `web.view` / `web.edit` grants and Organisation RLS remain in force.
- Tenant-scoped idempotency key for creation and optimistic revision checks for saves/restores.
- Append-only version snapshots and audit events, all inside the existing Organisation transaction.
- All site creation routes share a transaction advisory lock for the existing five-site limit.
- Legacy Website mutation/restore endpoints refuse Studio-managed drafts with `409 STUDIO_EDITOR_REQUIRED`, preventing the old template/theme/page editor from bypassing the structured save contract.
- Status remains `draft`; there is no publish, public hosting, domain, DNS, payment, checkout or provider behavior.

## API

- `GET /api/v8/org/web/studio/catalogue`
- `GET /api/v8/org/web/studio/drafts`
- `GET /api/v8/org/web/studio/draft?code=S…`
- `GET /api/v8/org/web/studio/versions?code=S…`
- `POST /api/v8/org/web/studio/drafts` with `{templateId,title?,requestKey}`
- `POST /api/v8/org/web/studio/drafts/save` with `{code,expectedRevision,draft}`
- `POST /api/v8/org/web/studio/versions` with `{code,note?}`
- `POST /api/v8/org/web/studio/versions/restore` with `{code,number,expectedRevision}`

A successful write uses the existing Organisation response envelope and HTTP 201. Retries with the same key and same template/title return the existing draft; key reuse with a different create payload returns 409. Draft updates require the current revision. Errors follow existing `OrgError` response handling.

## Migration and rollback

Migration `0034_org_web_studio_drafts` adds a static catalog and nullable draft metadata to `howdi_org_web_sites`; existing rows are retained. The down migration refuses to remove columns while any persisted Studio draft exists. Migration execution is not included in this source change and must occur only through the approved migration workflow against an authorized disposable or approved target.

## Verification

Executed locally:

```powershell
node --check backend/org/org-website.cjs
node --check backend/org/org-routes-v8.cjs
node --check backend/tests/org-studio-draft-validation.test.cjs
node --check backend/tests/org-pg/18-web-studio-drafts.test.cjs
node --test backend/tests/org-studio-draft-validation.test.cjs
```

The pure contract suite passes 6/6. PostgreSQL/HTTP suite `backend/tests/org-pg/18-web-studio-drafts.test.cjs` has not been executed: no authorized PG16 endpoint is available to this workspace. Do not substitute the unrelated local PostgreSQL 17 service. Production build/browser verification is not applicable to this backend-only increment; the Product Studio screens remain frontend-dependent.
