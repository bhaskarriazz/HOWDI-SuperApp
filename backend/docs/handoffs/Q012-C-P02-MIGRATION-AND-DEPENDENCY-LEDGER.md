# Q-012-C P-02 — UI preferences migration proposal and ledger

Status: source proposal only. No migration number reserved, SQL executed, or shared database touched.

## P-02 storage proposal

Target the existing `public.user_preferences` row keyed by `user_id`; do not create a second preferences store. Its current legacy definition is in `backend/server.js` near the `HOWDI CUSTOMER PREFERENCES CENTER` startup DDL. The proposed forward-only migration adds:

```sql
ALTER TABLE public.user_preferences
  ADD COLUMN ui_preferences jsonb,
  ADD COLUMN ui_preferences_version integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT user_preferences_ui_version_ck
    CHECK (ui_preferences_version >= 0),
  ADD CONSTRAINT user_preferences_ui_document_ck
    CHECK ((ui_preferences IS NULL AND ui_preferences_version = 0) OR
      (ui_preferences IS NOT NULL AND ui_preferences_version > 0
       AND jsonb_typeof(ui_preferences) = 'object'
       AND ui_preferences->>'schema' = '1'));
```

The version `0` / SQL `NULL` state is the untouched legacy state and is exposed as `{}` / `0`. A successful first write stores the validated document and advances the version to `1`. Existing rows and legacy preference fields remain untouched. In this checkout no versioned migration creates `public.user_preferences`; the only table definition is runtime `CREATE TABLE IF NOT EXISTS` in `backend/server.js`. That DDL is not a safe substitute for the migration prerequisite. Before PostgreSQL integration, the schema owner must establish a versioned owner/migrator bootstrap for the existing table (or otherwise prove the table's canonical managed creation path), then apply the additive P-02 migration. The migration must assert the expected table and unique `user_id` constraint and fail without changing anything if absent or incompatible. No restricted application server startup should be needed to grant schema ownership or create the table.

Rollback is intentionally forward-only for populated state: after any non-NULL `ui_preferences` exists, rollback must refuse to drop either column. If no documents have ever been written, a reviewed down migration may remove the constraints and columns after an explicit precondition check. No number is proposed until the full shared migration ledger and School Video dependencies are reconciled.

The compare-and-swap is one `INSERT ... ON CONFLICT ... WHERE stored_version = expected_version` statement. First-save races both attempt expected version `0`; only one can win. A stale writer receives the current document/version for HTTP `409 UI_PREFERENCES_CONFLICT`. Identity comes only from `k5eRequireSelf(req,res)` and is not accepted from the request body. Existing legacy PUT requests without `ui_preferences` continue through the old update path; that SQL does not write either new column.

## Migration inventory as present in this checkout

| Version | Source migration | Domain | Down file | Dependency / rollback note |
|---|---|---|---|---|
| 0001 | `0001_org_core` | Organisation tenants and core | Yes | Base for Organisation-owned objects. |
| 0002 | `0002_org_rls` | Organisation RLS foundation | Yes | Requires core tenant context and policies. |
| 0003 | `0003_org_seed` | Organisation seed/configuration | Yes | Seed rollback must preserve any referenced user-created records. |
| 0004 | `0004_school_core` | School core, guardian links, consents | Yes | **Already occupied.** School Video's reported `0004` is a collision and must not be applied/renumbered without its owner reconciliation. |
| 0005 | `0005_school_rls` | School RLS | Yes | Depends on 0004 tables and tenant context. |
| 0006 | `0006_school_admissions` | Admissions | Yes | Depends on school core/RLS. |
| 0007 | `0007_org_structure_hr` | Structure and HR | Yes | Organisation core/RLS prerequisite. |
| 0008 | `0008_org_store_ops` | Store operations | Yes | Organisation core/RLS prerequisite. |
| 0009 | `0009_org_pos` | POS | Yes | Store/tenant foundation. |
| 0010 | `0010_org_crm` | CRM | Yes | Tenant/RLS foundation. |
| 0011 | `0011_org_grocery` | Grocery | Yes | Store and tenant foundation. |
| 0012 | `0012_org_hospitality` | Hospitality | Yes | Store and tenant foundation. |
| 0013 | `0013_org_pharmacy` | Pharmacy | Yes | Organisation/store foundation; domain gates still apply. |
| 0014 | `0014_org_website` | Organisation website | Yes | Website ownership tables. |
| 0015 | `0015_org_hr_workflows` | HR workflows | Yes | Structure/HR base. |
| 0016 | `0016_org_membership_flows` | Membership flows | Yes | Tenant/member base; preserve membership history. |
| 0017 | `0017_org_crm_territory_targets` | CRM territories/targets | Yes | CRM base. |
| 0018 | `0018_org_shop_customers` | Shop customers | Yes | Store/shop base. |
| 0019 | `0019_school_homework_reports` | School homework/reports | Yes | School core/RLS. |
| 0020 | `0020_org_events_community` | Events/community | Yes | Tenant and membership base. |
| 0021 | `0021_org_grocery_delivery_address` | Grocery delivery address | Yes | Grocery base. |
| 0022 | `0022_org_hospitality_online_bookings` | Online bookings | Yes | Hospitality base. |
| 0023 | `0023_org_hospitality_hours` | Hospitality hours | Yes | Hospitality base. |
| 0024 | `0024_school_timetable_notes` | School timetable/notes | Yes | School core/RLS. |
| 0025 | `0025_org_event_sessions_comments` | Event sessions/comments | Yes | Events base. |
| 0026 | `0026_org_operations` | Organisation operations | Yes | Tenant/RLS base. |
| 0027 | `0027_org_housekeeper_roomcharge` | Housekeeping/room charges | Yes | Hospitality base; no settlement implied. |
| 0028 | `0028_org_representatives` | Representatives | Yes | Tenant/member base. |
| 0029 | `0029_org_verification` | Verification | Yes | Preserve verification records. |
| 0030 | `0030_org_kinds_catalogue` | Organisation kinds/catalogue | Yes | Additive catalogue dependency. |
| 0031 | `0031_org_contexts_invitations` | Contexts/invitations | Yes | Preserve outstanding invitation compatibility. |
| 0032 | `0032_org_relationships_verification` | Relationships/verification | Yes | Depends on tenant/verification objects. |
| 0033 | `0033_org_invitee_tenant_policy_fix` | Tenant policy correction | Yes | Security fix; rollback requires policy review, not blind reversal. |
| 0034 | `0034_org_web_studio_drafts` | Website Studio drafts/templates | Yes, guarded | Down refuses when `draft_document IS NOT NULL`, then drops draft columns/index/template catalog. It also drops the seeded template catalog, so rollback needs an explicit catalog recovery/reseed proof. Never force past its data guard. |
| 0035 | `0035_org_web_theme_submissions` | Tenant-scoped immutable theme submissions/withdrawals | **No down file in this checkout** | Append-only rows and RLS/grants. No rollback may drop the tables or history. The migration owner must supply a forward-compatible recovery plan; no synthetic down migration is authorized. |

This is an inventory of files in the present branch only; it is not proof of the applied state on any database, nor confirmation that a later remote migration does not exist.

## School Video and consent ordering

1. Reconcile Claude Code Rev 2 (`4c19d4e`) against Issue #75 and the integration baseline first. Its original reported migration `0004` collides with `0004_school_core`; the revision must not execute or silently reuse it. Issue #75 reports `0036` as provisional, not reserved. `0034` and `0035` are occupied in this checkout. Do not allocate `0036` to P-02 or claim it available until the complete canonical line and local branches are reconciled.
2. Preserve existing `howdi_school_consents` semantics/history. Its current `scope` check (in `0004_school_core.up.sql`) allows attendance, homework, marks, fees, and messaging only.
3. Before any `video_progress` read/write, an additive consent-scope migration must extend the allowlist and the consent API/UI contract must provide an explicit guardian decision. Existing consents must not imply video consent. Untouched guardians receive no access; unknown, missing, stale, or withdrawn consent fails closed. A video schema may be prepared earlier only if its API remains unavailable until this consent gate is installed and verified.
4. The proposed homework-video join table is a separate additive migration depending on the canonical homework table and owner decision. It must reference existing homework identifiers, preserve the homework payload and history, and require `homework.manage`; do not include it in the School Video base migration merely to simplify numbering. No separate video progress may be read or written until the video consent migration is in effect.
5. P-02 has no schema dependency on School Video. It does depend on the canonical owner-managed `user_preferences` table/bootstrap, then adds only its own two columns. Reserve its number only after the global migration owner assigns a linear order; do not presume it belongs before or after the School migrations by feature chronology.
6. Choose all migration versions only after Claude Main/Claude Code reconcile the canonical integration ledger and all owner branches. The local sequence ends at 0035; `0036` is provisional for School Video, and no new number is assigned by this proposal.

## Runtime and acceptance gates

No migration or database test was run for this source change. Before runtime acceptance, an authorized disposable PostgreSQL environment must apply the reviewed migration as the owner/migrator, then run restricted-role and authenticated HTTP checks for first-save concurrency, stale-version 409, account A/B isolation, invalid/oversized JSON rejection, legacy updates preserving the UI document, migration fingerprint, and rollback refusal with populated data. Contact submission remains disabled under Issue #73 pending operational owner/destination, privacy notice, retention/deletion, categories and Origin/CSRF decisions.
