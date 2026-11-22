# HOWDI R4.8 — CW2 Visual & Domain Source Delivery

**Date:** 22 November 2026
**Branch:** `cw2/final-domain-completion-20261122`
**Latest implementation source:** `193110459eeb7418d633c268e54475dcf87df69f` on `cw2/final-domain-completion-20261122`
**PR:** [#111 — draft, open, not merged](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/111); previous delivery [#108 merged](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/108) at `e786072` with head `a5e28b3`
**Base for follow-up PR #111:** `7092244db65554c2170fe118aef13f9da3810a6c` (`release/beta-integration-rev3`)

## Current delivery

| Screen IDs | Source | Implemented experience | API / safety boundary | Tests | Gemini action |
|---|---|---|---|---|---|
| CA09 | `apps/customer/src/v8/zen/learn/SchoolScreens.jsx` | Class teacher and subject teacher assignment | Uses selected-school structure and active organisation members; server checks permissions | School suite | Existing school route; no duplicate screen |
| INS007 | `apps/customer/src/v8/zen/learn/SchoolMore.jsx` | Selected-school student detail | No guardian contacts or invitation codes | School suite | Existing `MORE` registry |
| EDU020 | `apps/customer/src/v8/zen/learn/SchoolMore.jsx` | Bonafide/study and transfer/leaving request preview; document, approver, issued-copy and history states | No certificate endpoint; submit/approve/download disabled; no request or student data is fabricated | School suite now includes source-boundary test | Existing `MORE` registry; no new shared-shell edit |
| INS006 | `apps/customer/src/v8/zen/learn/SchoolMore.jsx` | School-scoped transport request preview, roster/route empty state and safety/permission state | No transport endpoint; submit/dispatch/incident reporting disabled; no location or vehicle tracking | School suite includes source-boundary test | Existing `MORE` registry |
| CFG001–CFG010 | `apps/customer/src/v8/zen/home/extra/orgConfig.jsx` + `orgConfigState.mjs` | Item-by-item details below | Draft is navigation-only and tenant-bound; no local/session storage or save API | `org-config-preview.test.mjs` and org registry test | Existing organisation extra registry; preserve `CFGScreen` entries in `SCREENS` |
| EXT-0115–EXT-0121 | `apps/customer/src/v8/zen/help-company/HelpCompany.jsx` | Help, FAQ, local deterministic assistant, Privacy draft, About, Careers, Contact | Contact does not claim delivery; no shared route mount | Prior Q-012-E tests | Gemini mounts public Help/Company routes and validates guest access |

Founder design authorization is recorded as **FOUNDER DESIGN AUTHORIZED / SOURCE BUILT**. It does not mean hosted, merged or visually accepted.

### CFG item audit

| ID | Behavior and route | Persistence and permissions | Source status and evidence | Blocker |
|---|---|---|---|---|
| CFG001 | Setup Studio hub | Requires signed-in organisation membership through existing `/api/v8/org/spaces`; no config write | Source-built hub and route entry | No configuration service |
| CFG002 | Blank or guided template preview | Template choice is navigation draft only | Source-built; pure state transitions tested | No template catalog/save contract |
| CFG003 | Ten-module preview catalogue | Selection is tenant-bound navigation draft; does not enable modules | Source-built; module list and transition tested | No module entitlement/provision API |
| CFG004 | Custom-field preview | Labels stay in navigation draft only | Source-built; trimmed/duplicate/bounds logic tested | No field persistence contract |
| CFG005 | Sample form-field picker | Form field selections stay in navigation draft only | Source-built; toggles tested | No form save/publish contract |
| CFG006 | Pipeline-stage labels | Local preview only; minimum one stage enforced | Source-built; bounded removal tested | No workflow schema or record migration contract |
| CFG007 | Reminder idea preview | Toggle is inert; no jobs, messages or reminders execute | Source-built; state transition tested | No automation execution contract |
| CFG008 | Draft summary and preview | Reads only navigation draft; no backend write | Source-built; summary is visibly marked unsaved | No validation/simulation API |
| CFG009 | Publish configuration | Publish control disabled; membership frame only; no write permission claimed | Source-built disabled state; no published success shown | No save/publish API or capability contract |
| CFG010 | Canonical plan-code reference | Does not read or change tenant plan; displays no price/entitlement | Source-built read-only reference state | No organisation plan/entitlement readback |

All ten routes currently register in the existing organisation extra-screen registry. No item is operationally persisted, published or entitlement-backed. A tenant-switch defect found during review was corrected: a draft resets when the selected organisation changes, and matching-tenant drafts are restored only for navigation carrying the same tenant code.

## Verification

- `node --test apps/customer/tests/howdi-school-education-complete.test.mjs apps/customer/tests/org-config-preview.test.mjs apps/customer/tests/org-screen-registry.test.mjs`: **16 passed, 0 failed** after the tenant-boundary correction.
- `npm run build --workspace apps/customer`: **passed**, 415 modules. Existing advisory remains for bundles above 500 kB.
- `git diff --check`: passed.
- Local Playwright/Chromium captured all CFG001–CFG010 screens in light mode at 390, 768, 1280 and 1440 px, plus CFG003 and CFG009 in dark mode at 390 and 1280 px. All 45 recorded checks passed: no horizontal overflow, no browser page errors, and the synthetic organisation-switch case cleared the previous tenant draft. Screenshots and `visual-results.jsonl` are in `docs/handover/HOWDI-R48-CW2-VISUAL-DOMAIN-COMPLETION-20261122/screenshots/`. This is source-build evidence with synthetic organisation data; it is not hosted, live API or user-acceptance evidence.

## Remaining assignment and dependencies

This is a scoped source delivery, not completion of the entire R4.8 queue. School/college screens still need broader registration, calendar/PTM, scholarship, operational and certificate service support. EDU020 is a preview state model, not a functioning certificate service; INS006 is not connected to dispatch or transport records. HOTS needs Codex durable media/job/review/assignment DTOs and Copilot Studio integration; the request is tracked on issue #64. Learn discovery/teacher/college gaps and additional Shop/Grocery/Seller gaps need a screen-by-screen inventory pass; prior release work was not replayed. Organisation CRM/HR/POS/store/hospitality/website and family/account lifecycle gaps remain. Inventory and API ownership must be checked before implementing adjacent screens.

Missing service contracts that block writes include school certificate lifecycle, configuration save/publish and entitlement readback, Contact intake, and any new school-calendar/PTM/transport/scholarship workflows. Do not infer endpoint names from screen titles. Keep HOTS unready until the shared contracts arrive.

## Integration and release state

- **Source built:** yes, on the branch and PR #108.
- **Pushed:** yes, CW2 branch head `193110459eeb7418d633c268e54475dcf87df69f`.
- **Merged:** the earlier PR #108 batch merged at `e786072` with head `a5e28b3`; follow-up PR #111 with the tenant-boundary correction and visual evidence is open as a draft and is not merged.
- **Hosted:** no; Gemini owns final integration and hosting.
- **Accepted:** source-built responsive visual evidence is recorded for CFG001–CFG010; hosted visual acceptance has not occurred. The static app fixture cannot establish Learn’s live session boundary, so EDU020 and INS006 received focused source tests but no browser screenshots in this run.
- No backend, migration, database, money, shared shell, Copilot editor, merge or deployment changes. `MONEY_DISABLED=true` remains in force.

## Gemini handoff

1. Review and integrate follow-up PR #111 after source review. PR #108 is already merged at `e786072`; its merge did not include the later tenant-boundary correction in `1931104`.
2. Keep `CFG001–CFG010` from the organisation extra registry and `EDU020` / `INS006` from the Learn `MORE` registry.
3. Mount the additive `EXT-0115–EXT-0121` exports in the public route table with guest-friendly access; do not edit `App.jsx` or shared shell from this CW2 branch.
4. Capture the specified responsive widths, keyboard/focus states, light/dark appearance, and loading/error/empty/denied states during integration. Treat source-built preview states as unhosted until release evidence exists.
