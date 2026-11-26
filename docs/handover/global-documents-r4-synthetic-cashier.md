# Global Documents R4 synthetic Cashier fixture

**Review only. Separate database-owner approval is required for the exact apply and restoration SQL.** Use the existing Organisation disposable database, owner approval reference `HOWDI-DB-OWNER-20261126-01`, and run `documents-20261126-8bbdd651`. Obtain approval for a dedicated window before any fixture write. The sealed packet stays intact.

Reuse synthetic Account A (910001) in Beta (`ORG-DOCB22`), where it currently has no membership. Add only one uniquely named synthetic role bundle, its single `pos.sell` mapping, one active A/Beta membership, one closed shift, one finalised bill (`B-R4-20261126`), and one bill line. The insert uses Beta's already seeded branch, counter and item. Fixed positive internal IDs identify all six fixture rows and avoid advancing the existing sequences. Existing I/O and capability claims use the normal application routes. Alpha Owner A, Alpha Catalogue B and Beta Owner B stay unchanged. Use only read endpoints while the fixture is installed. This fixture opens no shift, changes no stock and collects no payment.

The normal `howdi_app` role stays restricted and resolves the selected Space and membership from the native authenticated session. Apply uses `SET LOCAL ROLE howdi_org_owner` under the existing Beta RLS policies. The sealed policies permit inserting those rows, but have no DELETE policy for membership, POS bill or shift. Explicitly approve the existing cluster administrator to remove only the six guarded fixture rows in the restoration transaction. This requires no changes to RLS, grants, credentials or database resources.

## Exact psql proposal

Review the block as one file and run it only as `howdi_doc_cluster_admin` using the existing protected operator login. From the approved host, use `psql -X -h 127.0.0.1 -p 55662 -U howdi_doc_cluster_admin -d howdi_documents_org_disposable_preview -v action=preflight -f <approved-file>`. The `preflight` action only checks the SQL guards and baseline. With the signed approval and a successful preflight, use the same file and command with `action=apply`, then `action=rollback` in the approved restoration window. No connection strings or passwords belong in the command.

```sql
\set ON_ERROR_STOP on
SET statement_timeout = '10s';
SET lock_timeout = '3s';
SELECT COALESCE(
  inet_server_addr() = inet '127.0.0.1'
  AND inet_server_port() = 55662
  AND current_setting('server_version_num')::int BETWEEN 160000 AND 169999
  AND (pg_control_system()).system_identifier::text = '7712403410607178248'
  AND lower(rtrim(replace(current_setting('data_directory'), chr(92), '/'), '/'))
      = 'c:/howdi/postgres-documents-acceptance'
  AND session_user = 'howdi_doc_cluster_admin' AND current_user = session_user
  AND (SELECT rolsuper FROM pg_roles WHERE rolname = session_user)
  AND current_database() = 'howdi_documents_org_disposable_preview'
  AND EXISTS (SELECT 1 FROM pg_database
    WHERE datname = current_database() AND oid = 24583
      AND pg_get_userbyid(datdba) = 'howdi_org_owner'
      AND shobj_description(oid, 'pg_database') =
        'howdi-documents-acceptance:documents-20261126-8bbdd651:d5b2c6cc9679c0cf6d733fec1117d42178f84d7f')
  AND :'action' IN ('preflight', 'apply', 'rollback'),
  false
) AS target_ok, :'action' = 'preflight' AS preflight_only,
   :'action' = 'apply' AS apply_fixture, :'action' = 'rollback' AS restore_fixture
\gset
\if :target_ok
\else
  \warn Refusing R4: endpoint, cluster, operator, database, run marker, OID or action did not match.
  SELECT 1/0;
\endif

BEGIN;
\if :preflight_only
SET TRANSACTION READ ONLY;
\endif
SET LOCAL search_path = pg_catalog;
SET LOCAL row_security = on;
SELECT set_config('howdi_docs.r4_action', :'action', true);

DO $guard$
BEGIN
  IF NOT pg_try_advisory_xact_lock(55662, 260904)
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'howdi_app'
       AND rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
       AND NOT pg_has_role(oid, 'howdi_org_owner', 'MEMBER')
       AND NOT pg_has_role(oid, 'howdi_migrator', 'MEMBER'))
     OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'howdi_org' AND c.relname IN ('howdi_org_tenants', 'howdi_org_memberships',
           'howdi_org_pos_shifts', 'howdi_org_pos_bills', 'howdi_org_pos_bill_lines')
           AND c.relrowsecurity AND c.relforcerowsecurity AND pg_get_userbyid(c.relowner) = 'howdi_org_owner') <> 5
  THEN RAISE EXCEPTION 'R4 restricted runtime, FORCE RLS or exclusive fixture operation check failed'; END IF;

  IF (SELECT count(*) FROM howdi_org.howdi_org_tenants
      WHERE kind = 'store' AND status = 'active' AND
        (public_code, display_name, created_by_user_id) IN
        (('ORG-DOCA22', 'Synthetic Documents Space Alpha', 910001),
         ('ORG-DOCB22', 'Synthetic Documents Space Beta', 910002))) <> 2
     OR (SELECT count(*) FROM howdi_org.howdi_org_memberships m
         JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
         JOIN howdi_org.howdi_org_role_bundles rb ON rb.id = m.bundle_id
         WHERE m.status = 'active' AND rb.tenant_kind = 'store'
           AND (t.public_code, m.user_id, rb.code) IN
             (('ORG-DOCA22', 910001, 'owner'), ('ORG-DOCA22', 910002, 'catalog'), ('ORG-DOCB22', 910002, 'owner'))) <> 3
     OR (SELECT count(*) FROM howdi_org.howdi_org_pos_bills b
         JOIN howdi_org.howdi_org_pos_shifts s ON s.id = b.shift_id AND s.tenant_id = b.tenant_id
         JOIN howdi_org.howdi_org_tenants t ON t.id = b.tenant_id
         WHERE b.status = 'finalised' AND s.status = 'closed' AND
           (t.public_code, b.number, b.receipt_no, s.user_id) IN
             (('ORG-DOCA22', 'B101', 'TEST-R101', 910001), ('ORG-DOCB22', 'B202', 'TEST-R202', 910002))) <> 2
     OR NOT EXISTS (SELECT 1 FROM howdi_org.howdi_org_capabilities WHERE code = 'pos.sell')
  THEN RAISE EXCEPTION 'R4 sealed Alpha/Beta synthetic baseline did not match'; END IF;

  IF EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_bills WHERE number = 'B-R4-ABSENT')
  THEN RAISE EXCEPTION 'R4 expected absent reference is already present'; END IF;

  IF current_setting('howdi_docs.r4_action') <> 'rollback' AND (
       EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
               WHERE (t.public_code = 'ORG-DOCB22' AND m.user_id = 910001) OR m.id = 9261126002)
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_role_bundles WHERE id = 9261126001 OR code = 'r_four_synthetic_cashier')
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_shifts WHERE id = 9261126003 OR count_note = 'SYNTHETIC R4 20261126')
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_bills
               WHERE id = 9261126004 OR number = 'B-R4-20261126' OR receipt_no = 'TEST-R4-20261126')
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_bill_lines WHERE id = 9261126005))
  THEN RAISE EXCEPTION 'R4 fixture or reserved identity already exists'; END IF;
END
$guard$;

\if :apply_fixture
SET LOCAL ROLE howdi_org_owner;
DO $apply$
DECLARE
  beta_id bigint;
  branch_id bigint;
  counter_id bigint;
  item_id bigint;
  stamp constant timestamptz := timestamptz '2026-11-26 00:00:00+00';
BEGIN
  IF current_user <> 'howdi_org_owner' THEN RAISE EXCEPTION 'R4 wrong apply role'; END IF;
  PERFORM set_config('howdi_org.scope', 'admin', true), set_config('howdi_org.admin', 'disposable-r4-fixture', true);
  SELECT id INTO STRICT beta_id FROM howdi_org.howdi_org_tenants WHERE public_code = 'ORG-DOCB22';
  PERFORM set_config('howdi_org.admin', '', true), set_config('howdi_org.scope', 'tenant', true),
          set_config('howdi_org.tenant_id', beta_id::text, true), set_config('howdi_org.user_id', '910001', true);
  IF NOT row_security_active('howdi_org.howdi_org_memberships'::regclass)
     OR NOT row_security_active('howdi_org.howdi_org_pos_shifts'::regclass)
     OR NOT row_security_active('howdi_org.howdi_org_pos_bills'::regclass)
     OR NOT row_security_active('howdi_org.howdi_org_pos_bill_lines'::regclass)
  THEN RAISE EXCEPTION 'R4 FORCE RLS is not active for the fixture actor'; END IF;
  SELECT b.id, c.id INTO STRICT branch_id, counter_id
    FROM howdi_org.howdi_org_branches b JOIN howdi_org.howdi_org_pos_counters c
      ON c.tenant_id = b.tenant_id AND c.branch_id = b.id
    WHERE b.tenant_id = beta_id AND b.code = 'MAIN' AND b.name = 'Synthetic main branch'
      AND c.code = 'MAIN' AND c.name = 'Synthetic test counter' AND c.status = 'active';
  SELECT i.id INTO STRICT item_id FROM howdi_org.howdi_org_items i
    WHERE i.tenant_id = beta_id AND i.sku = 'DOC-TEST' AND i.name = 'Synthetic document item'
      AND i.price_paise = 1999 AND i.status = 'active' AND NOT i.tracks_batches;

  INSERT INTO howdi_org.howdi_org_role_bundles(id, tenant_kind, code, label)
    VALUES (9261126001, 'store', 'r_four_synthetic_cashier', 'Synthetic R4 Cashier');
  INSERT INTO howdi_org.howdi_org_bundle_capabilities(bundle_id, capability) VALUES (9261126001, 'pos.sell');
  INSERT INTO howdi_org.howdi_org_memberships(id, tenant_id, user_id, bundle_id, status, created_at)
    VALUES (9261126002, beta_id, 910001, 9261126001, 'active', stamp);
  INSERT INTO howdi_org.howdi_org_pos_shifts(id, tenant_id, counter_id, user_id, opening_float_paise,
      opened_at, closed_at, status, counted_cash_paise, expected_cash_paise, count_note)
    VALUES (9261126003, beta_id, counter_id, 910001, 0, stamp, stamp, 'closed', 1999, 1999, 'SYNTHETIC R4 20261126');
  INSERT INTO howdi_org.howdi_org_pos_bills(id, tenant_id, shift_id, branch_id, number, status, total_paise,
      tender, receipt_no, created_at, finalised_at)
    VALUES (9261126004, beta_id, 9261126003, branch_id, 'B-R4-20261126', 'finalised', 1999,
      'cash', 'TEST-R4-20261126', stamp, stamp);
  INSERT INTO howdi_org.howdi_org_pos_bill_lines(id, tenant_id, bill_id, item_id, qty, price_paise, batch_code, expiry_on)
    VALUES (9261126005, beta_id, 9261126004, item_id, 1, 1999, NULL, NULL);
END
$apply$;
\endif

\if :restore_fixture
DO $restore$
DECLARE stamp constant timestamptz := timestamptz '2026-11-26 00:00:00+00';
BEGIN
  IF current_user <> 'howdi_doc_cluster_admin' OR session_user <> current_user
  THEN RAISE EXCEPTION 'R4 wrong restoration operator'; END IF;

  PERFORM 1 FROM howdi_org.howdi_org_role_bundles rb
  JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id = rb.id
  JOIN howdi_org.howdi_org_memberships m ON m.bundle_id = rb.id
  JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id AND t.public_code = 'ORG-DOCB22'
  JOIN howdi_org.howdi_org_pos_shifts s ON s.tenant_id = t.id AND s.user_id = m.user_id
  JOIN howdi_org.howdi_org_pos_counters c ON c.id = s.counter_id AND c.tenant_id = t.id
  JOIN howdi_org.howdi_org_branches br ON br.id = c.branch_id AND br.tenant_id = t.id
  JOIN howdi_org.howdi_org_pos_bills b ON b.shift_id = s.id AND b.tenant_id = t.id AND b.branch_id = br.id
  JOIN howdi_org.howdi_org_pos_bill_lines l ON l.bill_id = b.id AND l.tenant_id = t.id
  JOIN howdi_org.howdi_org_items i ON i.id = l.item_id AND i.tenant_id = t.id
  WHERE rb.id = 9261126001 AND rb.code = 'r_four_synthetic_cashier' AND rb.tenant_kind = 'store'
    AND rb.label = 'Synthetic R4 Cashier' AND bc.capability = 'pos.sell'
    AND m.id = 9261126002 AND m.user_id = 910001 AND m.status = 'active' AND m.created_at = stamp
    AND m.invited_by_user_id IS NULL AND m.ended_at IS NULL
    AND s.id = 9261126003 AND s.count_note = 'SYNTHETIC R4 20261126' AND s.status = 'closed'
    AND s.opening_float_paise = 0 AND s.counted_cash_paise = 1999 AND s.expected_cash_paise = 1999
    AND s.opened_at = stamp AND s.closed_at = stamp AND c.code = 'MAIN' AND br.code = 'MAIN'
    AND b.id = 9261126004 AND b.number = 'B-R4-20261126' AND b.receipt_no = 'TEST-R4-20261126'
    AND b.status = 'finalised' AND b.total_paise = 1999 AND b.tender = 'cash'
    AND b.discount_paise = 0 AND b.discount_status = 'none' AND b.discount_reason IS NULL
    AND b.discount_decided_by IS NULL AND b.voided_by IS NULL AND b.void_reason IS NULL
    AND b.created_at = stamp AND b.finalised_at = stamp
    AND l.id = 9261126005 AND l.qty = 1 AND l.price_paise = 1999 AND i.sku = 'DOC-TEST'
    AND l.batch_code IS NULL AND l.expiry_on IS NULL
  FOR UPDATE OF rb, bc, m, s, b, l;
  IF NOT FOUND
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships WHERE bundle_id = 9261126001 AND id <> 9261126002)
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_bundle_capabilities WHERE bundle_id = 9261126001 AND capability <> 'pos.sell')
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_bills WHERE shift_id = 9261126003 AND id <> 9261126004)
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_bill_lines WHERE bill_id = 9261126004 AND id <> 9261126005)
    OR EXISTS (SELECT 1 FROM howdi_org.howdi_org_pos_returns WHERE bill_id = 9261126004)
  THEN RAISE EXCEPTION 'R4 fixture changed or gained dependencies; manual owner review required'; END IF;

  DELETE FROM howdi_org.howdi_org_pos_bill_lines WHERE id = 9261126005 AND bill_id = 9261126004;
  IF NOT FOUND THEN RAISE EXCEPTION 'R4 bill line was not restored'; END IF;
  DELETE FROM howdi_org.howdi_org_pos_bills WHERE id = 9261126004 AND shift_id = 9261126003;
  IF NOT FOUND THEN RAISE EXCEPTION 'R4 bill was not restored'; END IF;
  DELETE FROM howdi_org.howdi_org_pos_shifts WHERE id = 9261126003 AND user_id = 910001;
  IF NOT FOUND THEN RAISE EXCEPTION 'R4 shift was not restored'; END IF;
  DELETE FROM howdi_org.howdi_org_memberships WHERE id = 9261126002 AND user_id = 910001 AND bundle_id = 9261126001;
  IF NOT FOUND THEN RAISE EXCEPTION 'R4 membership was not restored'; END IF;
  DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE bundle_id = 9261126001 AND capability = 'pos.sell';
  IF NOT FOUND THEN RAISE EXCEPTION 'R4 capability mapping was not restored'; END IF;
  DELETE FROM howdi_org.howdi_org_role_bundles WHERE id = 9261126001 AND code = 'r_four_synthetic_cashier';
  IF NOT FOUND THEN RAISE EXCEPTION 'R4 role bundle was not restored'; END IF;
END
$restore$;
\endif

COMMIT;
```

Any guard, uniqueness, ownership, RLS, row, or foreign-key error prevents the transaction from committing. After restoration, rerun `action=preflight` to show the six reserved rows are absent and the original fixtures still match. Record the approved file hash, action, exit status and sanitized output. No application privileges are changed.

## Live acceptance after approval

1. Through approved native synthetic sessions, confirm Account A in Beta has exactly `pos.sell` and that Account B in Beta retains `pos.view`. Account B in Alpha must still have neither POS capability. Select the Space by request header.
2. With A's native session in Beta, check `GET /api/v8/org/pos/bill?number=...` and `GET /api/v8/org/pos/bill-record.pdf?number=...`. Expect `200` for `B-R4-20261126`, including private PDF bytes on the PDF route. Expect the same `404 NOT_FOUND` body and matching document-related headers for `B202` (another cashier in Beta), `B101` (another Space), and `B-R4-ABSENT`. B in Beta reads `B202` and the added Beta bill as Owner. B in Alpha gets indistinguishable `403 NOT_ALLOWED` for `B101` and `B-R4-ABSENT`.
3. Restore through the approved operator action and verify that A again gets `403 NOT_A_MEMBER` for Beta on both endpoints. B as Beta Owner must get `404 NOT_FOUND` for the removed synthetic bill and `200` for the original `B202`. Preserve redacted evidence and revoke the temporary test sessions through normal logout.
