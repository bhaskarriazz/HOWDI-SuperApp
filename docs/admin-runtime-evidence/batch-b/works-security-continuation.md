# Works backend privacy continuation

Candidate based on Admin Batch B HEAD `4544411b292bae72503961a66e4dd067e2ff7a51`. Commit `107e41eda6a86283033df28c394241ecc4837ae8` was pushed to draft PR #43 after confirming the remote had no unexpected commits. The subsequent legacy-family RBAC correction is recorded in the current branch HEAD. No merge or deployment is requested.

## Implemented

- Legacy Admin Works routes now require a distinct staff session and the existing `works.manage` grant. Legacy shared Admin sessions and staff holding only `works.read` (including support/reviewer templates) receive 403 before the data query. This covers the older `/api/admin/works/*` family; the current privacy-limited `/api/admin/batch-b/work/*` reads retain `works.read`.
- Legacy booking list/detail responses are allowlisted. They omit customer and worker internal IDs, customer name/phone/email, precise pincode/location, private notes, review text, and payment amounts. Detail queries request only safe columns and return summary counts rather than payment, review, completion-note, or case rows.
- Works V8 chat rejects new messages containing common phone-number patterns, email addresses, or external URLs with `400 CONTACT_DETAILS_NOT_ALLOWED`, before insert or notification. Historical contact-bearing message bodies are replaced with `[Contact details hidden by HOWDI]` at read time.
- No migration or new table is needed. Existing booking consent remains the source of truth for customer private-field release; the message guard does not change booking consent or HPay semantics.

## Existing dependencies / open contracts

- Works earnings use the existing `howdi_v8_ledger`; financial Admin routes remain classified as money routes and writes stay disabled. The Batch B Works jobs feed remains a status-only oversight endpoint.
- Works support data currently spans legacy `works_cases` and V8 `howdi_v8_works_issues`. No unified Admin Works support API contract was found, so this change adds no support route or schema.
- Admin Connect moderation still references `howdi_v8_review_reports` and `howdi_v8_product_reviews`; the disposable database does not have the required schema and no approved Connect moderation schema contract was found. This remains BLOCKED; no guessed migration was added.
- Move staff decisions remain unavailable until individually linked reviewer identity is satisfied. Organisation decisions remain behind independent reviewer identity. HPay and all financial writes remain disabled.

## Verification

- Focused tests: `node --test backend/tests/admin-works-privacy.test.cjs backend/tests/admin-console-policy.test.cjs backend/tests/admin-batch-b.test.cjs backend/tests/works-chat-privacy.test.cjs` — 19/19 before the PostgreSQL test was added.
- PostgreSQL focused run: `$env:WORKS_PG_URL='postgresql://howdi_test_admin@127.0.0.1:55439/postgres'; node --test backend/tests/admin-works-privacy-pg.test.cjs backend/tests/admin-works-privacy.test.cjs backend/tests/admin-console-policy.test.cjs backend/tests/admin-batch-b.test.cjs backend/tests/works-chat-privacy.test.cjs` — 20/20, including a disposable per-test database at port 55439, created and dropped by the test.
- Existing Works PostgreSQL suites: 192/192 across worker payload privacy, fresh database routes, and progressive onboarding. Port 5432 was not used.
- Syntax and patch checks: `node --check backend/server.js`, `node --check backend/works-v8.cjs`, and `git diff --check` passed.

## Claude Main handoff

Integrate from the exact resulting candidate commit reported in the implementation checkpoint. Review the narrow `backend/server.js` hunk with the accompanying `backend/admin-works-privacy.cjs` SQL builders/serializers as one change. Preserve the legacy `/api/admin/works/*` `works.manage` + `auth_method === 'staff'` requirement, and keep Batch B read access separate. Do not add a Works support schema or Connect moderation schema without an approved contract. Contact matching is best-effort pattern detection; encoded or obfuscated contact details are not classified by this guard.
