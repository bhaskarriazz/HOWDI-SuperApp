# HOWDI School desktop visual correction — Issue #144

**Status:** Implemented locally; founder visual acceptance pending.\
**Branch:** `cw2/khammam-school-desktop-144-20261128`\
**Base:** `888ced333162521bd53c9bc1dc577824dd81ccff`
**Final commit:** this report is included in the isolated branch HEAD listed in the handoff.

## What changed

The inherited Zen content cap kept most School routes at 760px, even when the shell left substantially more room to the right of the approved six-pillar rail. The mounted Admin dashboard used only 728px of the 1058px workspace at 1280px. This made its metrics/actions feel detached from the School setup card and left roughly 298px unused.

The correction adds a School-local workspace class in `SchoolGate` and applies a responsive 1480px content cap only to School/Teacher screens at widths of 1024px and above. Admin/Principal, Admissions, Guardian, Student, setup, timetable and reports use task-based two-column layouts on desktop. Existing form actions, routes, API calls, state labels and shared shell remain intact. The 390px and 768px layouts do not receive these desktop rules.

## Changed files

- `apps/customer/src/v8/zen/learn/SchoolShared.jsx`
- `apps/customer/src/v8/zen/learn/SchoolScreens.jsx`
- `apps/customer/src/v8/zen/learn/SchoolMore.jsx`
- `apps/customer/src/v8/zen/learn/TeacherHub.jsx`
- `apps/customer/src/v8/zen/learn/zen-learn.css`
- `docs/school/issue-144-khammam-pilot-review/README.md`
- `docs/school/issue-144-khammam-pilot-review/responsive-capture.mjs`
- `docs/school/issue-144-khammam-pilot-review/responsive-review/` (88 full-viewport images, four JSON manifests, and this report/gallery)

## Responsive measurements

“Workspace” is the available width inside the existing shell after the left navigation. “Content used” is the `.zk-in` width after its horizontal padding. Admin dashboard columns are also measured where present.

| Viewport | Before available | Before used | After available | After used | After use of workspace |
|---|---:|---:|---:|---:|---:|
| 1024×768 | — | — | 802px | 754px | 94.0% |
| 1280×900 | 1058px | 728px | 1058px | 1004px | 94.9% |
| 1366×900 | — | — | 1144px | 1087px | 95.0% |
| 1440×900 | 1218px | 728px | 1218px | 1158px | 95.1% |
| 1920×1080 | — | — | 1698px | 1400px | 82.4% (1480px content cap) |

At 1280px, the School dashboard uses 276px more inner width than the baseline. At 1440px it uses 430px more. At 1920px, the 1480px cap keeps long task panels from stretching across the entire monitor.

The shared shell measures identically before and after: desktop header 68px high and left dock 228px wide at 1280/1440; at mobile, the existing 60px header and six-item bottom dock remain in place (390px: 370×65; 768px: 440×65). No navigation colors, icons, order or active-state styles changed.

## Mounted React evidence

Open [the screenshot gallery](./index.html). It contains paired before/after Admin and Admissions screenshots at 1280px and 1440px in Light and Dark; all 16 representative School/Teacher/Learn screens at 1440px in both themes; responsive Admin, Admissions, Student and Timetable screenshots at 1024, 1280, 1366 and 1920px in both themes; and 390px/768px mobile-tablet regression captures in both themes.

The 88 screenshots are full viewport images from the mounted Customer React application. The isolated capture runner uses synthetic, read-only fixtures with an explicitly synthetic school. It did not create or modify records. The browser reports **0 uncaught page errors** and **0 horizontal-overflow cases** across the captured sets. These results establish visual and routing behavior only; they do not establish authenticated role access, backend writes or hosted acceptance.

## Verification

- Focused School/Learn tests: **25 passed, 0 failed**.
- Customer production build: **passed**, 463 modules transformed. Existing large-chunk warning remains (main JS ~2.40MB uncompressed); no build failure.
- `git diff --check`: **passed**.
- Capture harness syntax: **passed** (`node --check`).
- Mounted browser screenshots: **88**, all requested evidence runs reported zero uncaught page errors and zero horizontal overflow.
- `MONEY_DISABLED=true` preserved. No database, backend, payment, DNS, production-data, shared-shell, global navigation or migration changes.

The local Customer shell also attempts unrelated Account Settings and legacy Learn requests not included in this School screenshot fixture (`/api/profile/me/settings`, `/api/learning/me/courses`, `/api/learning/me/home`, `/api/learning/catalog`). Those fixture fallbacks return 404 and the shell logs background load errors. The captured School routes themselves rendered without uncaught page errors; this does not establish those shell services as working or authenticated.

## Unresolved acceptance boundaries

- The School routes were rendered with synthetic read-only API fixtures, not authorized PostgreSQL test accounts. Admin, Principal, Teacher, Parent and Student permission journeys remain separate authenticated acceptance gates.
- The synthetic admin has no student membership or guardian link; Student and Parent views therefore show their truthful unavailable/empty state. No student, family, staff or application data was invented.
- Admissions, results, certificate issuance, EDU020 and custom-domain ownership/TLS/tenant-routing are not proven by this visual change. Their current source/backend status remains as documented in the Issue #144 pilot matrix; this branch does not claim enrollment-to-certificate or custom-domain readiness.
- **Founder desktop visual acceptance remains pending.** No merge, deployment, DNS change or production-data action was performed.
