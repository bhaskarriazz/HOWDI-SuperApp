# Global Documents R6 invoice and print acceptance

## Preconditions

- Use authenticated acceptance on the approved disposable environment. The running backend is the verified `3515d0a0c6917824226dfedfa68ade2d51ccf7c3` baseline. Obtain an approved local runtime of R5 commit `8f810857bd9e2954cc9f484d07dd73ffc5f5d993` before testing the legacy list. Keep the verified baseline backend intact and retain `MONEY_DISABLED=true` and `HOWDI_SESSION_TOKEN_MODE=hash_only`.
- The [reviewed R3 proposal](global-documents-r3-synthetic-invoice.md) is unchanged. Verify SHA-256 `8145e0d909be52ae79be6256e5ec864db88fa0221762785332447f5b28534fb2` on the UTF-8/LF SQL file. The database owner approves both actions, the time window, `run_id=documents-20261126-8bbdd651`, Customer OID `24582`, and cluster `7712403410607178248` at `127.0.0.1:55662`.
- Match the `howdi_documents_disposable_preview` database, owner `howdi_doc_accept_owner`, run marker, data directory, and PostgreSQL 16 identity before entering the write transaction. The operator connects as `howdi_doc_cluster_admin` and the mutation runs under `SET LOCAL ROLE howdi_doc_accept_owner`. Check the exact synthetic A order, user, invoice number, seller/tax snapshots and placeholder document hash. Each approved action must match exactly one row.
- `TESTGSTIN000001` is a format-only fixture value. The document is marked **NOT FOR TAX**, and its placeholder hash is fixture data. This procedure tests authorization and rendering. It does not establish tax validity, issuance compliance or cryptographic integrity.

## Evidence before and after the approved apply

Use the existing local synthetic Account A/B credential handoff. Capture sanitized status, document number, availability flags and response headers. For PDF evidence, also record the PDF magic bytes, byte count and disposition.

| Check | Before apply and after rollback | While A's fixture is applied |
|---|---|---|
| A GET `/api/orders/00000000-0000-4000-8000-000000009101/tax-documents` | 200, `DOC-TEST-INV-A` listed, print/PDF disabled, `SELLER_TAX_DETAILS_INCOMPLETE` | 200, same invoice with print/PDF enabled and `Cache-Control: private, no-store` |
| A GET `/api/global-documents/shop/tax-documents/DOC-TEST-INV-A.pdf` and the owned Shop `/api/orders/00000000-0000-4000-8000-000000009101/tax-documents/DOC-TEST-INV-A/pdf` | 409 `SELLER_TAX_DETAILS_INCOMPLETE` on both | 200, private PDF on both |
| A GET owned Shop `/api/orders/00000000-0000-4000-8000-000000009101/tax-documents/DOC-TEST-INV-A/print` | 409 `SELLER_TAX_DETAILS_INCOMPLETE` | 200 with the expected reference, seller test label and print-ready projection |
| B own invoice list, PDF and direct print | List 200 with print/PDF disabled for `DOC-TEST-INV-B`. Both PDF routes and direct print return 409 `SELLER_TAX_DETAILS_INCOMPLETE`. | Same results throughout |
| B attempts A's list, PDF or direct print | 404; signed-out requests receive 401 | Same responses throughout |

Use A's real session and open the existing legacy view with `?legacy=1` on the approved local frontend. Go to **My HOWDI → Shopping → My Orders**, then open `DOC-ORDER-A-0001`. Before opening My Orders, confirm that the disposable Customer fixture contains no expired unpaid online orders. The existing order-list endpoint runs a best-effort expiration sweep before returning results.

Expand **Receipt & invoices**, select **View** on `DOC-TEST-INV-A`, and confirm the preview reference and **NOT FOR TAX** seller. Click the mounted **Print / Save PDF** button and use the local browser print dialog with **Save as PDF**. Record successful PDF output and verify it contains the synthetic invoice reference and seller label. The print dialog exercises the mounted Shop workflow. The separate direct print HTTP probe exercises the backend projection.

After the browser check, close the preview and revoke the test session. Execute the approved `action=rollback` with the same target bindings and SQL hash. Capture the transaction result, then use fresh sessions to verify A returns to the pre-apply flags and 409 responses and B stays ineligible. A failed guard, changed snapshot or unexpected row count calls for owner review. All live R6 and restoration evidence is pending authorization.
