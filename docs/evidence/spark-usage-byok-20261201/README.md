# Spark Usage + Connected AI Evidence

**Evidence label:** SYNTHETIC FIXTURE EVIDENCE — NOT AUTHENTICATED ACCEPTANCE

**Frontend base:** `2c762288e69a5c562cc65edbd83403ae17252240`
**Fixture account labels and bearer values:** synthetic A/B only. No user credentials, provider keys, tokens or real usage were used.

The Customer Zen screens were rendered in Chromium at 390, 768, 1280 and 1440 pixels in light and dark themes. The fixture intercepted `GET /api/v8/spark/status` with explicitly labeled responses. The current mock response used a configurable 30-message daily quota. The BYOK view stayed disabled because the current backend has no verified capability or routes. Missing token usage is shown as unavailable.

## Responsive screenshots

| Viewport | Theme | Usage panel | Connected AI drawer | Token meter + threshold |
|---:|---|---|---|---|
| 390 | Light | [PNG](spark-usage-390-light.png) | [PNG](spark-connected-ai-390-light.png) | [PNG](spark-connected-ai-meter-390-light.png) |
| 390 | Dark | [PNG](spark-usage-390-dark.png) | [PNG](spark-connected-ai-390-dark.png) | [PNG](spark-connected-ai-meter-390-dark.png) |
| 768 | Light | [PNG](spark-usage-768-light.png) | [PNG](spark-connected-ai-768-light.png) | [PNG](spark-connected-ai-meter-768-light.png) |
| 768 | Dark | [PNG](spark-usage-768-dark.png) | [PNG](spark-connected-ai-768-dark.png) | [PNG](spark-connected-ai-meter-768-dark.png) |
| 1280 | Light | [PNG](spark-usage-1280-light.png) | [PNG](spark-connected-ai-1280-light.png) | [PNG](spark-connected-ai-meter-1280-light.png) |
| 1280 | Dark | [PNG](spark-usage-1280-dark.png) | [PNG](spark-connected-ai-1280-dark.png) | [PNG](spark-connected-ai-meter-1280-dark.png) |
| 1440 | Light | [PNG](spark-usage-1440-light.png) | [PNG](spark-connected-ai-1440-light.png) | [PNG](spark-connected-ai-meter-1440-light.png) |
| 1440 | Dark | [PNG](spark-usage-1440-dark.png) | [PNG](spark-connected-ai-1440-dark.png) | [PNG](spark-connected-ai-meter-1440-dark.png) |

## Focused browser results

- 12/12 checks passed, including all responsive screenshot cases.
- Account A→B and logout cleared account-scoped usage. A delayed A response did not replace B's result; requests used the captured synthetic A and B authorization headers.
- A 503 synthetic status failure made one request and recovered only after a manual retry; no automatic repeat occurred.
- Provider unavailable was distinct from a status-fetch error; no fallback provider request occurred.
- After a synthetic `QUOTA_EXHAUSTED` response, the composer blocked another quota-consuming message POST.
- The BYOK drawer made no connection, provider, usage or key request. No API-key input appeared.
- Keyboard focus stayed inside the drawer, Escape closed it and restored focus. Reduced-motion transition was disabled. Quota progress exposed accessible values.
- Browser page errors: 0. Application console errors: 0. Expected synthetic HTTP console notices: one fixture 503 and one fixture 429.
- Writes during the quota-exhaustion test: one synthetic conversation creation and exactly one synthetic message POST; the panel, account, provider, and retry scenarios used status GET only.

The fully structured browser receipt is [browser-results.json](browser-results.json). It records synthetic response modes and request paths. The Node contract test is `apps/customer/tests/spark-usage-byok.test.mjs`; the browser fixture/runner are `apps/customer/tests/fixtures/spark-usage.html`, `apps/customer/tests/fixtures/spark-usage.jsx` and `apps/customer/tests/spark-usage-byok.browser.mjs`.

## Acceptance boundary

These screenshots prove the fixture-rendered frontend states only. Authenticated account eligibility, PostgreSQL token records, real provider connection/usage, secure key-vault behavior, School role policy, invoice controls and hosted acceptance remain open backend/security gates. No provider key was requested or sent; no backend, database, money, payment or release setting was changed.
