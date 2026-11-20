# CW2 Final Execution Receipt — School and Learn Consumer Delta

**Status date:** 20 November 2026 (IST)  
**Owner:** CW2  
**Scope:** HOWDI One Final Execution Handoff §4, incremental consumer work  
**Source base:** `8ee731fc4dccae1ef8ad4d3318435c78742d0df9`, with CW2 helper source from PR #104 (`01385bb2c8296754761a193a3bfef4e63b89e786`) retained in ancestry  
**Working branch:** `cw2/school-learn-consumers-20261120`  
**PR #104:** https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/104 (helper source only; separate integration receipt below)

## Delivered in this delta

- `apps/customer/src/v8/zen/learn/LearnScreens.jsx`
  - Learn home course search now sends `q` and selected `category` to the existing public course catalogue endpoint.
  - Non-free course detail calls out preview-only status and server-confirmed entitlement; it does not imply payment or activate access. `MONEY_DISABLED=true` remains unchanged.
- `apps/customer/src/v8/zen/learn/SchoolMore.jsx`
  - SchoolMore entries that already have authoritative consumers now link to Admissions (`CA05`), guardian-scoped sharing consent (`CA07`), student roster/invitations (`SC01`), academic structure (`CA09`), and attendance (`SC02`).
  - Copy distinguishes those delivered record workflows from unavailable sibling matching, hybrid delivery metadata, public applications, and new-admission consent.
  - Other unsupported entries keep explicit unavailable messages and create no records.
- Existing skill-passport, lesson continuation/completion, Learn course certificate, school report card, admissions, guardian, attendance, timetable, assessment, and notice consumers were preserved. School report cards and Learn certificates remain separate data types. No school certificate issue/revoke API was found in the consumer contract.

## Routes and API dependencies

| Consumer | Route / request | Authoritative dependency |
|---|---|---|
| Learn course discovery | `L01`; `GET /api/v8/learn/courses?q={title}&category={category}` | Existing published Learn catalogue; no new server contract |
| Learn continuation, completion, passport | `L01`, `L03`, `L04`, `L06`, `L08`; `/api/v8/learn/me`, course/lesson reads, lesson completion, certificates | Existing Learn entitlement, progress, and course-certificate records |
| Admissions / school enrollment | `CA05`; `/api/v8/school/admissions` and decisions | Existing school-scoped admission records and server role checks |
| Guardian permissions | `CA07`; `/api/v8/school/me/children` and `/guardian-links/{code}/consent` | Existing guardian-owned consent records |
| Student invitation / roster | `SC01`; `/api/v8/school/students` and student invitation/guardian routes | Existing school-scoped student and one-time invite records |
| Academic setup / batch | `CA09` | Existing school class, section, year, subject operations |
| Attendance | `SC02` | Existing school attendance read/write with server permission checks |

## Scope not delivered / contract blockers

- HOTS durable media workflow: current source and inspected Codex branch `origin/codex/final-handoff-backend-20261120` expose no durable HOTS create/upload/job/status/caption/review/approval/class-assignment/playback contract. No generation or completion UI was fabricated. Codex owns the backend contract; Copilot owns the shared Studio upload/editor consumer. CW2 can consume those exact DTOs once published.
- The SchoolMore placeholders for school-issued certificates, transfer/exit, scholarships, document collection, transport, cancellation/refund, and doubt-resolution remain unavailable where no authorized matching operation exists. School-issued certificates must not reuse Learn certificates or report cards.
- Broader §4 Shop/Grocery/seller/catalogue/cart/order and W01/W02/W04/W06/W08/W09 work remains open according to `docs/handover/cw2-domain-completion-20261120/README.md`; this receipt does not claim those owner scopes complete.
- Gemini release comparison head: `bc1877a6a2f6404f37128605e28aae65b4a990fb`. Gemini must mount PR #104's Home course/shop destination helpers. This branch does not edit shared Home, `App.jsx`, backend/Admin, Copilot-owned Studio, hosting, or the protected release branch.

## Verification and release state

- `git diff --check`: pass.
- Customer production build: `npm run build` in `apps/customer` — pass (409 modules; existing advisory for >500 kB chunks).
- Test suite/browser campaign: not run; no new broad campaign was requested.
- Database migrations: none; migration 0036 remains HOLD; no schema or runtime changes.
- Integration/hosting/founder acceptance: **not done**. This is CW2 source only. Gemini owns integration and hosting; founder/team acceptance remains pending.
