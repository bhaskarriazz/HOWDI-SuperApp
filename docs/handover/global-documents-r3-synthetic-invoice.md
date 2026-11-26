# Global Documents R3 synthetic invoice fixture proposal

**Review only.** The database owner must separately approve this exact SQL, the original run ID and Customer database OID, and the apply and rollback window. The sealed provisioning packet at `89beae654644ed5f8d4cd29eb3b5dc08aac5b933` stays intact. This proposal has not run.

## Why the fixture is blocked

`taxDocumentDownloadBlockReason` in `backend/commerce-document-policy.cjs` requires a document number and non-void status, zero order coupon discount and shipping charge, and a seller snapshot with nonblank `business_name`, `address`, `state`, and a `gstin` matching 15 alphanumeric characters after trimming. A credit note also needs a source invoice number. The issued synthetic tax invoices already satisfy the other checks. Their seller snapshots omit `gstin`, yielding `409 SELLER_TAX_DETAILS_INCOMPLETE` on the owner download and print endpoints.

The minimum fixture change adds one key to `DOC-TEST-INV-A` and leaves B's invoice as the negative control. `TESTGSTIN000001` is a format-only test sentinel, not a tax registration number. A's existing **NOT FOR TAX** seller label remains visible. Keep the resulting PDF in the isolated acceptance environment.

```diff
  public.commerce_tax_documents.seller_snapshot for DOC-TEST-INV-A only
  {
    "business_name": "SYNTHETIC TEST SELLER A - NOT FOR TAX",
    "address": "1 Synthetic Lane",
    "state": "Telangana",
-   "synthetic_acceptance": true
+   "synthetic_acceptance": true,
+   "gstin": "TESTGSTIN000001"
  }
```

There are no new rows, DDL, grants, order changes, or payment requests in this proposal. The sentinel satisfies the application's existing format check. It does not establish legal/tax eligibility or change invoice validation.

## Exact apply and rollback SQL

After approval, the operator saves this block as a separate `r3-synthetic-invoice.psql` outside the sealed packet. Use `psql -X -h 127.0.0.1 -p 55662 -U howdi_doc_cluster_admin -d howdi_documents_disposable_preview` with `-v run_id=<signed-original-run-id> -v customer_oid=<signed-customer-oid> -v action=apply -f <path-to-reviewed-file>`. Use the existing protected authentication handoff. Execute from a separate operator session, never through the application role. Retain `MONEY_DISABLED=true` for the acceptance backend.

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
  AND current_user = session_user
  AND session_user = 'howdi_doc_cluster_admin'
  AND (SELECT rolsuper FROM pg_roles WHERE rolname = session_user)
  AND current_database() = 'howdi_documents_disposable_preview'
  AND :'run_id' ~ '^documents-[a-z0-9][a-z0-9-]{7,45}$'
  AND :'customer_oid' ~ '^[0-9]+$'
  AND :'action' IN ('apply', 'rollback')
  AND EXISTS (
    SELECT 1
    FROM pg_database
    WHERE datname = current_database()
      AND oid::text = :'customer_oid'
      AND pg_get_userbyid(datdba) = 'howdi_doc_accept_owner'
      AND shobj_description(oid, 'pg_database') =
          'howdi-documents-acceptance:' || :'run_id' ||
          ':d5b2c6cc9679c0cf6d733fec1117d42178f84d7f'
  ),
  false
) AS target_ok \gset
\if :target_ok
\else
  \warn Refusing R3: endpoint, cluster, role, database, approval-run marker, OID, or action did not match.
  SELECT 1/0;
\endif

BEGIN;
SET LOCAL ROLE howdi_doc_accept_owner;
SELECT set_config('howdi_docs.r3_fixture_action', :'action', true);

DO $r3$
DECLARE
  baseline_seller constant jsonb := '{
    "business_name":"SYNTHETIC TEST SELLER A - NOT FOR TAX",
    "address":"1 Synthetic Lane",
    "state":"Telangana",
    "synthetic_acceptance":true
  }';
  eligible_seller constant jsonb := baseline_seller || '{"gstin":"TESTGSTIN000001"}'::jsonb;
  fixture_action constant text := current_setting('howdi_docs.r3_fixture_action');
  affected integer;
BEGIN
  IF current_database() <> 'howdi_documents_disposable_preview'
     OR current_user <> 'howdi_doc_accept_owner'
     OR fixture_action NOT IN ('apply', 'rollback') THEN
    RAISE EXCEPTION 'R3 transaction target or action is invalid';
  END IF;

  UPDATE public.commerce_tax_documents AS d
  SET seller_snapshot = CASE WHEN fixture_action = 'apply'
    THEN eligible_seller ELSE baseline_seller END
  FROM public.orders AS o
  JOIN public.users AS u ON u.id = o.user_id
  WHERE d.order_id = o.id
    AND o.id = '00000000-0000-4000-8000-000000009101'::uuid
    AND o.order_number = 'DOC-ORDER-A-0001'
    AND o.payment_method = 'SYNTHETIC_TEST'
    AND o.payment_status = 'PAID'
    AND o.confirmation_state = 'CONFIRMED_PAID'
    AND o.coupon_discount_total = 0
    AND o.shipping_total = 0
    AND u.id = 910001
    AND u.email = 'documents-a@example.test'
    AND d.document_number = 'DOC-TEST-INV-A'
    AND d.document_type = 'TAX_INVOICE'
    AND d.status = 'ISSUED'
    AND d.seller_key = 'SYNTHETIC-A'
    AND d.tax_snapshot = '{"synthetic_acceptance":true,"tax_amount":0}'::jsonb
    AND d.document_hash = repeat('a', 64)
    AND d.seller_snapshot = CASE WHEN fixture_action = 'apply'
      THEN baseline_seller ELSE eligible_seller END;

  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN
    RAISE EXCEPTION 'R3 expected exactly one matching synthetic invoice; found %', affected;
  END IF;
END
$r3$;

COMMIT;
```

If the guard or row match fails, exit and review the discrepancy. The transaction aborts without committing changes. After evidence capture, run the same script with the same signed values and `-v action=rollback`, if that rollback was approved. This restores the exact original seller snapshot only if it still equals the approved test snapshot. A repeated apply, a repeated rollback, or an intervening edit fails the exact-match check. Database cleanup is a separate operation.

## Expected verification after approval

- A's document list reports the same five owned references, including an eligible `DOC-TEST-INV-A`. The Global Documents PDF and legacy owned PDF return HTTP 200, PDF bytes, and private response headers. The owned print endpoint returns HTTP 200 with the guarded print projection.
- B's access to A's invoice still returns HTTP 404, and B's own ineligible invoice still returns HTTP 409. Logged-out requests still fail. After rollback, A's invoice again returns HTTP 409.
- In a real A browser session, download the Global Documents invoice, then use the Shop order's **Receipt & invoices** → **View** → **Print / Save PDF**. Record the actual preview and browser print invocation. Physical printing is outside this test.
- The Shop browser path has a separately verified dependency. On 26 November, an authenticated GET for A's legacy Shop invoice list returned HTTP 500 and the disposable PostgreSQL log reported `relation "vendor_profiles" does not exist`. A's direct print request returned `409 SELLER_TAX_DETAILS_INCOMPLETE`. The sealed Customer schema omits `vendor_profiles`, while the Shop list handler unconditionally calls `customerTaxInvoiceIssuanceStatusV153Q`, which joins that table. The proposed seller snapshot change should unblock the Global Documents PDF and direct print endpoint. The mounted Shop print entry still needs a separately reviewed resolution for the list dependency. This proposal does not add the missing table or skip issuance checks.
