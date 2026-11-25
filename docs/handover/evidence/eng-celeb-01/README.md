# Celebrate Today — preserved verification

Exact source: 09db537c364ca65b62838db9de293b2f53df8990 on cw2/eng-celeb-01-20261125. Its four changed files remain at that commit. See [component props and readiness gates](../../ENG-CELEB-01-CW2-20261125.md).

- Focused command: `node --test apps/customer/tests/celebrate-today.test.mjs` — 4 passed, 0 failed. Covered birthday month/day only, opt-out defaults, calendar/zone/recurrence and consent validation, stable save retries, per-item edit preconditions, response confirmation, and denied owner reads.
- [Sanitized Chromium fixture receipt](celebrate-today-browser.txt). The fixture used synthetic responses and checked consent by pointer and keyboard. No authenticated runtime test was performed.
- Customer build command: `npm run build --workspace howdi-customer` — passed in 2.27s. Vite reported the existing minified bundle size advisory. The isolated editor was exercised separately in Chromium because the production shell does not mount it.

These receipts record previously completed checks. No new test or build run was needed for publication.
