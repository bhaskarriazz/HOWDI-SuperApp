# Q-012-E Help, Trust and Company screens

CW2-owned, additive public screens for feature IDs **EXT-0115–EXT-0121**. Import `HELP_COMPANY_SCREENS` at the integration gate and mount its keys only when the shared routing owner approves the routes. Suggested public routes are `/help`, `/faq`, `/help/chat`, `/privacy`, `/about`, `/careers` and `/contact`; this package does not register them in the app shell.

## State and content boundaries

- The FAQ corpus is deterministic and versioned in `helpContent.mjs`. Each answer carries a source note. Search and the guided assistant perform local matching only; no model, network request, browser storage or conversation history is used.
- FAQ helpfulness votes are temporary component state. They are not sent or saved.
- Contact Us validates its fields and honeypot locally. Its only valid result is an explicit “not sent or stored” state because no authorised contact backend or verified public channel is available.
- Careers shows no verified openings and collects no CV or interest form.
- Privacy is visibly a draft. It lists unresolved decisions instead of making legal claims. The repository retention framework remains unapproved and final deletion/anonymisation jobs are absent.
- About uses only the approved tagline and six product pillar names. It makes no claims about company registration, offices, funding, team, launch, users or active vendors.
- This new layout is a proposal until visual founder review. Privacy requires separate legal/founder approval.

## Integration handoff

Exports: `EXT0115`, `EXT0116`, `EXT0117`, `EXT0118`, `EXT0119`, `EXT0120`, `EXT0121`; temporary keys: `CW2-HELP`, `CW2-FAQ`, `CW2-CHAT`, `CW2-PRIV`, `CW2-ABOUT`, `CW2-CAREERS`, `CW2-CONTACT`. All links stay inside those temporary keys. Gemini/Customer shell ownership retains the final mount and public footer links.

## Contract needed to enable actual contact

Codex Main should supply an authenticated or explicitly public, abuse-limited inquiry endpoint with a documented request schema, server validation, consent handling, acknowledgement/reference response, rate limiting, and defined privacy/retention behavior. The UI must display success only when that endpoint acknowledges receipt. No API call is attempted by the current package.

Sources: GitHub issue [#72 / Q-012-E](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/72), reviewed 2026-11-22; `docs/handover/review/account-lifecycle/RETENTION-POLICY-FRAMEWORK.md`.
