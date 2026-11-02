# Q-012A | Claude Code | STORE/POS VERIFICATION

Scope: Store (STR) and POS foundation screens in `apps/customer/src/v8/zen/home/extra/orgStore.jsx`, plus the CRM, Studio and shared-org checks. Evidence below is **contract double** unless stated. No live backend or PostgreSQL run exists for any item here.

## Screens: result classes
| Screen | Class | Evidence |
|---|---|---|
| STR002, STR003 (receipt), STR004, STR007, STR008, STR010 | Verified against contract double | `business-os-q012a/run-store-pos.mjs` |
| STR005, STR006 | Mounted only (mutation not exercised) | Route + form presence |
| POS001, POS003, POS013, POS014 | Verified against contract double | same runner |
| POS004–POS011 (bill flows) | Mounted only; source present, **not verified** | Bill state machine not in the double |
| CRM001–CRM016 (CRM013/014 via org-crm2 reads) | Verified against contract double | `business-os-q012a/run.mjs` 52/52 |
| STR001 | Verified against contract double | Earlier A5 run |

## Results
- `run-store-pos.mjs`: **41/41** (contract double). Placeholder assertions replaced with measured ones.
- `run.mjs` (CRM): **52/52** (contract double).
- Studio runners: `run` 47/47, `run-a4` 24/24, `run-a5` 25/25; unit 35/35.
- Duplicate supplier: server returns 409 `ALREADY_EXISTS`; screen shows the server words; the double then holds exactly one `AGRO`.
- Seller refusal: `POST store/suppliers` by a seller returns 403 `NOT_ALLOWED`; shown as "Your role cannot do this."
- Real-backend evidence: **none**. Route and capability rules mirror `org-store.cjs` and `org-pos.cjs` on branch `codex/q012-c3-identity-20261103` (not integrated).

## Defects found and fixed in this batch
1. **Silent cut-off in Studio text fields.** `DraftText` used `maxLength=80`, which truncated typed text without a message. Now over-limit text is refused on commit with the message, and the typed text is kept. The count "N/80 characters" is shown.
2. Earlier (committed `4c30036`): organisation context carried across account switches in `useSpace` (`org.jsx`). Requires Claude Main review.

## Studio 80-character contract (exact fields)
Backend `org-website.cjs`:
- `studioText(value, field, max=80)`: applies to the draft **title** (`validateStudioDraft`), each section **heading**, and the create **title** (defaults to the template name, itself ≤80 by migration CHECK).
- Rule: trimmed, NFC-normalised, 1–80 characters, no control characters, no `<` or `>`. Refused with 400 `INVALID_DRAFT` (no truncation).
- Other limits, unchanged: sections 1–24; draft JSON ≤24 KiB (`DRAFT_TOO_LARGE`, 413); create `requestKey` `^[A-Za-z0-9._:-]{8,80}$`; checkpoint note 1–120 (`plain`).
- `STUDIO_EDITOR_REQUIRED` (409) is kept: legacy `/web/*` mutations refuse Studio drafts.

Frontend reconciliation (this branch):
- `studio-model.mjs` `clean` limit: 80 (was 100). Same character rule as backend.
- `siteStudioView.mjs` refusal wording: 1–80.
- `siteStudioApi.mjs`: `STUDIO_TEXT_MAX = 80`; `STUDIO_NOTE_MAX = 120` (not used by any screen).
- `SiteStudio.jsx` `DraftText`: no `maxLength`; refusal on commit; count shown.
- WEB-003 search box keeps `maxLength=60` (search input, not stored content).
- Not Studio, flagged for review: Spark EXT proposal inputs (`SparkExtensions.jsx`) keep `maxLength` on display name (60), project name (80) and description (500). They cut silently; the model already refuses. Change in a later EXT batch.

## Shared files (for Claude Main review, not changed independently)
- `apps/customer/src/v8/zen/home/extra/org.jsx` `useSpace`: account-switch fix (`4c30036`).
- `apps/customer/src/v8/zen/home/extra/orgWork.jsx`: `STR001` frame and LIVE entry (`e5d7f62`).
- Not changed in this batch: `App.jsx`, `ZenHost.jsx`, `ZenKit.jsx`, global routes.

## Remaining defects and dependencies
- Bill flows POS004–POS011: behaviour unverified; needs a bill state-machine double.
- STR005 and STR006 mutations not exercised.
- Real-backend acceptance: blocked on PG16 authorisation (Codex).
- POS PIN, offline queue, payroll, payslips, careers, commission, billing and closure: honest pending; no backend contract (see `Q-012A5` audit).

## Commit status
Scoped, ready for review: harness (`business-os-q012a/main.jsx`, `run-store-pos.mjs`), Studio `DraftText` change, and Studio runner assertion update. Not accepted for integration.
