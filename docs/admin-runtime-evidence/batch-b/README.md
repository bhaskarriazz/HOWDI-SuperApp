# Admin Batch B runtime validation

Source candidate: `codex/admin-console-batch-b`, baseline `78b33be109ade260849284fc17b39f929ee9a5bf` (PR #43). Evidence generated 2026-10-26 against a disposable local PostgreSQL 17.11 cluster and synthetic-only preview records. No production systems or data were used. The temporary test-role credential and staff session tokens are omitted.

## Corrections in this continuation

- Teacher role-review attribution now comes from the authenticated Admin session. Request `body.actor` is ignored so a caller cannot claim to be another reviewer. This keeps profile decision attribution and transactional history tied to the actual operator.
- The root lockfile now resolves Admin's Vite to 8.3.5 and `source-map-js` to 1.2.2, closing the two reported high-severity advisories. No package manifest changed.

The pre-fix PostgreSQL regression submitted `actor: "EVIL"` and recorded that caller value. The corrected `adm-staff-pg` suite now passes its authenticated-actor assertion. The Shop integration suite also verifies that mandatory audit failure rolls back the protected moderation write.

## Verification results

| Check | Result |
|---|---:|
| `adm-authz-pg` | PASS — 78/78 |
| `adm-staff-pg` | PASS — 62/62 |
| `adm-routes-pg` | PASS — 48/48 |
| `adm-recovery-pg` | PASS — 55/55 |
| PostgreSQL total | **243/243** |
| Focused Admin unit/regression tests | PASS — 12/12 |
| Backend syntax (`node --check backend/server.js`) | PASS |
| Admin Vite production build | PASS |
| `npm audit` | PASS — 0 vulnerabilities reported |
| Authenticated route/viewport captures | PASS — 20/20, zero horizontal overflow |
| Authenticated subroute captures | PASS — 6/6 |
| Limited-permission staff check | PASS — Work read allowed; write denied 403 and persisted status unchanged |

PostgreSQL 17.11 ran on `127.0.0.1:55439`, data directory `local-pg-admin-batch-b/data`, using disposable role `howdi_test_admin`; each runner created isolated scratch databases. Port 5432 was not contacted. Reproduce, from repository root:

```powershell
$u = 'postgresql://howdi_test_admin@127.0.0.1:55439/postgres'
$env:AUTHZ_PG_URL = $u; node backend/tests/adm-authz-pg/run.cjs
$env:STAFF_PG_URL = $u; node backend/tests/adm-staff-pg/run.cjs
$env:ROUTES_PG_URL = $u; node backend/tests/adm-routes-pg/run.cjs
$env:RECOV_PG_URL = $u; node backend/tests/adm-recovery-pg/run.cjs
```

The HTTP smoke evidence (`http-probes.json`) records 200 for Work applications/jobs, Shop products, Learn role queue and Move oversight; the limited reviewer lacked `works.manage`, received 403 for a write, and the application stayed `new` (`http-write-denial.json`). Move oversight is read-only and returns a privacy-limited response. The current screen variants are recorded in `screenshots/subroutes.json`.

The live Users HTTP probe (`users-pii-probe.json`) confirms masked email/phone, omits `user_id` and identity/link fields, and returns 403 to a staff account without `users.read.masked`. The separate `users.read.pii` grant path remains covered by the focused regression test.

## Responsive evidence

The authenticated staff account was loaded separately for each route and viewport. Captures include Connect, Work, Shop, Learn and Move at 390×844, 768×900, 1280×900 and 1440×900, plus Work jobs, Shop Products/Orders/Support, Learn Teachers/Institutes & Schools, and a limited-account Work view at 390×844. `screenshots/manifest.json` contains each viewport and `scrollWidth` check. No session token is stored in the package.

## Verified blocker and restrictions

- **Connect moderation: BLOCKED.** The authenticated Connect request returns HTTP 500 because `howdi_v8_review_reports` is absent from this disposable database. The source query expects that relation and `howdi_v8_product_reviews`; no approved Connect schema/API contract was found here. The UI screenshot shows the error state. This was not replaced with a guessed schema or a permissive fallback.
- **Organisation decisions remain gated.** Existing regression coverage confirms fail-closed behavior without independent reviewer identity.
- **Move writes remain disabled/read-only.** The page displays driver/request oversight only; a separately linked staff identity safeguard is still required for decisions.
- **HPay, refunds, payouts, payment writes and lending remain disabled.**
- Existing S1/S2 acceptance and dependency/CI gates are not reclassified by these Admin checks.

No merge, deployment, production access or financial operation was performed.
