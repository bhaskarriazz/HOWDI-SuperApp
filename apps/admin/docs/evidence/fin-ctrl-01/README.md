# FIN-CTRL-01 Admin Finance & Commercial Control Center

## Source and review boundary

- Isolated branch: `cw2/fin-ctrl-01-admin-20261128`
- Base: C28 Admin foundation `8cdd3461c481deaeb99004783c608bfb4f094b77`
- Codex preview reference: `84553fb7a0ba68b47fdc08c54a3986c7f4ba151c`
- Scope: F01–F06 Admin frontend only. No backend, database, schema, payment, shared Customer shell, or hosting changes.
- All monetary values shown in the simulator/dashboard come from Codex source-test fixtures. They are labeled synthetic and do not represent approved rates, live revenue, quotes, taxes, settlement, or actual user data.

## Pages

- **F01 Finance Dashboard:** shows revenue aggregates as unavailable and illustrates commission, partner net, and margin using one visibly synthetic RIDE fixture.
- **F02 Commission & Rate Card Manager:** local business filters and search across Shop, Business OS, Work, Learn, Move, Organisation, Creator/Boost and HOWDI-owned plans. Configured rates remain unavailable.
- **F03 Learn & Move Pricing:** separates Learn course/subscription/teacher/class/batch models from Move ride/delivery/freight/rental, including group-class versus per-seat semantics and separate rental deposit/mileage treatment.
- **F04 Dynamic Pricing Controls:** local-only domain, fixture scope, effective-date, peak and weather preview controls. Unsafe conditions produce a suspension state. There is no stored draft or activated rate.
- **F05 Finance Simulator:** selects the committed Codex source-test DTO examples and renders breakdown, parties, policy context, unavailable tax and `finalTotalPaise: null` states.
- **F06 Approvals & Audit:** shows the intended maker/checker and version comparison surface with explicit API-unavailable states. It does not fabricate reviewers or approval history.

## Evidence

`screenshots/` contains full-page mounted React captures for every page, viewport and theme:

- Viewports: 390, 768, 1280, 1440 pixels.
- Themes: Light and Dark.
- 48 PNG captures: `{f01..f06}-{width}-{light|dark}.png`.
- Targeted domain-expansion captures: `f02-390-light-domain-expansion.png` and `f02-1440-dark-domain-expansion.png`.
- Targeted provider-cost correction captures: `f05-390-light-unconfigured.png` and `f05-1440-dark-unconfigured.png`.
- `verification.json`: layout and interaction receipt.
- `accessibility.json`: keyboard activation, form accessible-name and sampled text-contrast checks.
- `targeted-visual-check.json`: confirms unconfigured gateway cost and HOWDI margin render as “Unavailable” in the latest Codex DTO scenario.

Browser checks used a **synthetic staff session** and intercepted `/api/admin/staff/me` and `/api/admin/authz/whoami` responses. This is visual/client behavior evidence only, not authenticated Finance API acceptance.

## Results

- Focused source tests: 6 passed, 0 failed.
- Mounted browser checks: 48 screenshots; no horizontal overflow; 9 interactions passed, including local search/filter, local scope/date controls, rental-deposit semantics, and no-grant denial.
- Accessibility sampling: 48 screen/theme/viewport combinations plus keyboard nav; all form controls named; sampled text contrast minimum 4.8:1; no failures.
- Production Admin build: passed with Vite 8.2.2.

## API and governance gaps

The delivered Codex branch supplies the preview calculation/DTO contract and source-test examples, but this UI does not have an approved Admin API contract for live aggregates, rate-card reads, persisted draft/version reads, draft writes, publication, maker/checker review, approval audit history, or effective-rule activation. Therefore all finance mutation buttons remain disabled, and no page calls a finance endpoint. Finance read authorization is checked by the existing Admin route gate (`finance.pricing.read`); local draft controls are enabled only when the session grant includes `finance.pricing.draft`.

`MONEY_DISABLED=true` is shown on the page. No merge, deployment, migration, charge, refund, settlement, or payment operation was performed.
