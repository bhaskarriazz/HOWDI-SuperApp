# HOWDI R4.8 — CW2 Visual & Domain Source Delivery

**Date:** 22 November 2026
**Branch:** `cw2/final-domain-completion-20261122`
**Latest implementation source:** `ab99ede84cbe4b795672334525c0737517f5216b`
**PR:** [#108 — draft, open, not merged](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/108)
**Base:** `dc36f7d885674bd2484e49372ddf7d1baf0d890b` (`release/beta-integration-rev3`)

## Current delivery

| Screen IDs | Source | Implemented experience | API / safety boundary | Tests | Gemini action |
|---|---|---|---|---|---|
| CA09 | `apps/customer/src/v8/zen/learn/SchoolScreens.jsx` | Class teacher and subject teacher assignment | Uses selected-school structure and active organisation members; server checks permissions | School suite | Existing school route; no duplicate screen |
| INS007 | `apps/customer/src/v8/zen/learn/SchoolMore.jsx` | Selected-school student detail | No guardian contacts or invitation codes | School suite | Existing `MORE` registry |
| EDU020 | `apps/customer/src/v8/zen/learn/SchoolMore.jsx` | Bonafide/study and transfer/leaving request preview; document, approver, issued-copy and history states | No certificate endpoint; submit/approve/download disabled; no request or student data is fabricated | School suite now includes source-boundary test | Existing `MORE` registry; no new shared-shell edit |
| INS006 | `apps/customer/src/v8/zen/learn/SchoolMore.jsx` | School-scoped transport request preview, roster/route empty state and safety/permission state | No transport endpoint; submit/dispatch/incident reporting disabled; no location or vehicle tracking | School suite includes source-boundary test | Existing `MORE` registry |
| CFG001–CFG010 | `apps/customer/src/v8/zen/home/extra/orgConfig.jsx` | Local template/module/custom-field/form/stage/automation planner, summary and plan-code reference | Draft travels in screen-navigation state only; no storage/API; publish disabled; no entitlement or price claim | `org-config-preview.test.mjs` and org registry test | Existing organisation extra registry; preserve `CFGScreen` entries in `SCREENS` |
| EXT-0115–EXT-0121 | `apps/customer/src/v8/zen/help-company/HelpCompany.jsx` | Help, FAQ, local deterministic assistant, Privacy draft, About, Careers, Contact | Contact does not claim delivery; no shared route mount | Prior Q-012-E tests | Gemini mounts public Help/Company routes and validates guest access |

Founder design authorization is recorded as **FOUNDER DESIGN AUTHORIZED / SOURCE BUILT**. It does not mean hosted, merged or visually accepted.

## Verification

- `node --test apps/customer/tests/howdi-school-education-complete.test.mjs apps/customer/tests/org-config-preview.test.mjs apps/customer/tests/org-screen-registry.test.mjs`: **15 passed, 0 failed**.
- `npm run build --workspace apps/customer`: **passed**, 414 modules. Existing advisory remains for bundles above 500 kB.
- `git diff --check`: passed.
- No responsive screenshots are attached. A prior browser bridge initialization failed and headless Chromium timed out. Screen capture at 390 / 768 / 1280 / 1440 remains pending hosted review.

## Remaining assignment and dependencies

This is a scoped source delivery, not completion of the entire R4.8 queue. School/college screens still need broader registration, calendar/PTM, scholarship, operational and certificate service support. EDU020 is a preview state model, not a functioning certificate service; INS006 is not connected to dispatch or transport records. HOTS needs Codex durable media/job/review/assignment DTOs and Copilot Studio integration; the request is tracked on issue #64. Learn discovery/teacher/college gaps and additional Shop/Grocery/Seller gaps need a screen-by-screen inventory pass; prior release work was not replayed. Organisation CRM/HR/POS/store/hospitality/website and family/account lifecycle gaps remain. Inventory and API ownership must be checked before implementing adjacent screens.

Missing service contracts that block writes include school certificate lifecycle, configuration save/publish and entitlement readback, Contact intake, and any new school-calendar/PTM/transport/scholarship workflows. Do not infer endpoint names from screen titles. Keep HOTS unready until the shared contracts arrive.

## Integration and release state

- **Source built:** yes, on the branch and PR #108.
- **Pushed:** yes, SHA above.
- **Merged:** no.
- **Hosted:** no; Gemini owns final integration and hosting.
- **Accepted:** no hosted or responsive visual acceptance claimed.
- No backend, migration, database, money, shared shell, Copilot editor, merge or deployment changes. `MONEY_DISABLED=true` remains in force.

## Gemini handoff

1. Integrate the current PR #108 head after source review; do not cherry-pick the earlier pre-rebase head.
2. Keep `CFG001–CFG010` from the organisation extra registry and `EDU020` / `INS006` from the Learn `MORE` registry.
3. Mount the additive `EXT-0115–EXT-0121` exports in the public route table with guest-friendly access; do not edit `App.jsx` or shared shell from this CW2 branch.
4. Capture the specified responsive widths, keyboard/focus states, light/dark appearance, and loading/error/empty/denied states during integration. Treat source-built preview states as unhosted until release evidence exists.
