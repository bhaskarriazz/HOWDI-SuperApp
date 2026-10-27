# Agricultural field services — implementation vs proposal matrix

Draft, isolated, unmerged. Based on PR #42's branch (`claude-temp/work-frontend-build`, `f4c5681`); no frozen PR changed. Author-run tests only; no independent verification. **No booking is active. No sample provider or price is presented as real. No backend contract is implemented. No ambulance content.**

Founder decisions applied (26 Oct): **FD-A1** field services and machinery hiring belong to **Work**, transport to **Move**, Kisan is the discovery entry. **FD-A2** K03 is the approved visual foundation for machinery hiring.

## Matrix

| ID | Screen | Class | Owner (FD-A1) | State |
|---|---|---|---|---|
| K03 | Book for the field (Tractor / Labour / Transport tabs) | **IMPLEMENTATION** of the approved foundation | Work (tractor, labour), Move (transport) | Same layout as `roles/ZenKisan.jsx` K03 (screenshot `K03-foundation-390.png`). Added honesty only: `SAMPLE` tag on each listing, "Sample estimate", past-time refusal, "Work/Move will handle this once it is connected", Book always answers "Booking isn't open yet — nothing was sent" and makes no request |
| AG00 | Proposal index | Review aid, not an app screen | — | NEW PROPOSAL |
| AG01 | What do you need? (service picker; links to Move transport) | NEW PROPOSAL | Work | Awaiting founder visual approval |
| AG02 | Your field (village, acres, crop) | NEW PROPOSAL | Work | " |
| AG03 | How do you want to book? (hour / day / season / per job, quantity, start) | NEW PROPOSAL | Work | " Season copy states it is no promise of supply |
| AG04 | Review your request (no price; Send disabled) | NEW PROPOSAL | Work | " |
| AG05 | Request status (no owner / declined / no reply / service not open) | NEW PROPOSAL | Work | " |
| AG06 | List your machine (owner join) | NEW PROPOSAL | Work | " Documents show "Not connected"; submit disabled |
| AG07 | Book workers (labour / operators, team, days, attendance preview) | NEW PROPOSAL | Work | " Submit disabled |
| AG08 | Send crops (crop transport) | NEW PROPOSAL | Move | " Cold chain shown unavailable; capacities labelled sample; submit disabled |
| AG09 | Move a machine (machine transport, distinct from hiring) | NEW PROPOSAL | Move | " Submit disabled |

Every proposal carries a visible **NEW PROPOSAL** ribbon (test-enforced, `data-proposal`). None is registered in the shell, in `zenRoutes.js` or in any dock/navigation; they are reachable only through the harness / `ZenField` module.

## What is NOT done (by design)
- No booking, request, listing, registration or payment endpoint exists; none was implemented. Every screen makes **zero network calls** (tested).
- No price is shown anywhere except the approved K03 *sample* estimate, which is arithmetic on the printed sample rate and labelled sample.
- Not built: harvester/drone/operator real catalogues, certification, weather checks, plot pooling, live location, ETA, ratings, proof of delivery, cold chain, ambulance (blocked scope).
- `roles/ZenKisan.jsx` (Zen V2 verbatim import), `ZenRoles.jsx`, `App.jsx`, `server.js`, routing, notifications, dock, Admin, Learn, Spark, Move PRs and Work PR #42 files are **untouched** (diff = new files only).

## Files (all new)
`apps/customer/src/v8/zen/work/field/{ZenField.jsx, fieldModel.mjs, zen-field.css}` · `apps/customer/tests/{field-model.test.mjs, field.browser.mjs, field-harness/*}` · `docs/work/agri/*`.

## Tests (author-run)
- `field-model.test.mjs` 10/10 (ownership per FD-A1, bases per service, validation, no price in summary, forbidden-claims contract).
- `field.browser.mjs` 108/108: K03 behaviour, all proposals carry ribbon, no false claims, no network, disabled submits, flow AG01→AG05 with plain validation messages, season rules, 4 widths (390/768/1280/1440) × 11 screens with no overflow/page errors. Screens: `evidence/`.
- Regression on the base branch: `zen-work-draft`, `zen-work.logic` pass; `zen-routes` has 1 failure that **already exists on the base** (home screens G20–G25, ADR1, RW01 not registered) and is unrelated. Vite build succeeds.

## Missing backend contracts (not implemented — need founder approval first)
Machine/implement registry and owner verification; field-service catalogue with units and rate cards; request/offer/accept lifecycle for non-ride jobs; multi-day booking with attendance and teams; seasonal reservation and cancellation policy; plot/weather/certification data; goods vehicle classes and `/api/v8/deliveries*` for crop and machine transport; payments for non-ride jobs (HPay off). See `HOWDI-MOVE-WORK-KISAN-SCOPE-SPEC.md` §6.

## Claude Main handoff (after 27 Oct 19:30 IST; nothing integrated)
1. To expose K03 booking later, K03 in `ZenKisan.jsx` would hand off to `ZenField`'s flow; that is a shared-file change owned by Claude Main and is **not** made here. Until then K03 in the shell is unchanged.
2. Register `ZenField` in the shell only after the founder approves AG01–AG09 visuals and backend contracts exist.
3. Move-owned proposals AG08/AG09 should be re-homed into the Move module when approved.
4. Founder decisions still open: FD-A3…A12, FD-B*, FD-X1 (see the scope spec).

## Update 27 Oct — accessibility, index, contracts
- Axe-core (WCAG 2 A/AA) scans: field screens K03 + AG00–AG09 at 390 and 1280: **0 violations** (`tests/field-a11y.browser.mjs`, 22 scans). Work customer screens W01–W04 (booking flow and four W04 states) at 390 and 1280: **0 violations** (`tests/work-a11y.browser.mjs`, 16 scans). Author-run.
- Screenshot index: `SCREENSHOT-INDEX.md`. Contract mismatches and proposed endpoint requirements: `CONTRACT-MISMATCHES-AND-REQUIREMENTS.md`.
- No product code changed in this update.
