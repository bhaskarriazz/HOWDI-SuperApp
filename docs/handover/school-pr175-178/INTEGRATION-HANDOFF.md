# School PRs #175–#178 integration handoff

**Prepared:** 1 December 2026
**Status:** source-level integration notes only; no branch was merged or changed.
**Shared base:** C29 candidate `codex/c29-selective-integration-20261130` at `5300cf75a7a7633fc4606bdbc1039577d7806668`.

All four pull requests were checked as open drafts and based on that same C29 commit. Their accepted tests are synthetic/source-level evidence. Authenticated School/PostgreSQL and hosted acceptance remain open.

## PR snapshot

| PR | Head branch and SHA | Scope | Changed files | Accepted source-level evidence |
|---|---|---|---|---|
| [#175](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/175) | `cw2/ca04-teaching-tools-entry-20261201` · `fd3aa5939dfb2cb64cc45e7fbb42abd276dd9cb2` | Guardian consent changes are accepted only after validating the server receipt against link, scope, requested boolean and canonical timestamp. | `apps/customer/src/v8/zen/learn/SchoolScreens.jsx`; `apps/customer/src/v8/zen/learn/schoolConsent.mjs`; `apps/customer/tests/school-consent.test.mjs` | 15/15 focused Node tests; Customer build passed (474 modules); `git diff --check` passed. Synthetic only. |
| [#176](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/176) | `cw2/ca03-teacher-home-20261201` · `ce8b6552b5227de5906691c5d7f58c90404f0276` | CA03 displays the signed-in teacher’s assigned class/year rows and aggregate counts from `GET /api/v8/school/me/classes`. Subject assignments remain separate because their DTO has no academic year. | `apps/customer/src/v8/zen/learn/SchoolScreens.jsx`; `apps/customer/src/v8/zen/learn/schoolTeacher.mjs`; `apps/customer/tests/howdi-school-teacher-home.browser.mjs`; `apps/customer/tests/school-teacher.test.mjs` | 2/2 parser tests; synthetic browser coverage for School scope, year separation, same-school account switching, responsive widths, zero writes/errors; Customer build passed (474 modules). |
| [#177](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/177) | `cw2/school-audit-entry-20261201` · source `2427d7f193f74a71b138fbe181086399a99024b8`, current head `e54749d9e5306476ce508385c2c045abbda63311` | EDU001 links to existing ORG017 and passes the selected School space. The second commit only updates the readiness row. | `apps/customer/src/v8/zen/learn/SchoolMore.jsx`; `apps/customer/tests/howdi-school-audit-entry.browser.mjs`; `docs/school/LAUNCH-READINESS.md` | Synthetic principal chain/event and same-school HOD 403 checks, selected-space header, no rows on denial, no writes, 390/768/1280/1440px landing check, zero browser errors. The browser evidence is from the source commit; the final documentation-only commit was not retested. |
| [#178](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/178) | `cw2/school-ins008-reports-20261201` · `6ff630b945cf877aa2e767a01ec40193c5d2fc1b` | EDU001 links to existing INS008, which reads the current attendance, marks and fees report APIs. | `apps/customer/src/v8/zen/learn/SchoolMore.jsx`; `apps/customer/tests/howdi-school-reports-entry.browser.mjs` | Synthetic attendance/marks/fees report display and selected-space checks; same-school principal→HOD fees 403 with no principal totals carried over; no writes/errors; 390/768/1280/1440px checks; Customer build passed (473 modules). |

The accepted browser fixtures are synthetic, not authenticated application sessions. No backend, PostgreSQL, migration, payment, merge or deployment work is included in these PRs.

## Required EDU001 composition when integrating #177 and #178

Keep both entries in `SchoolMore.jsx`’s `InstituteHome`:

1. **School reports → INS008:** retain the `INS008` row in the existing School navigation list and route it through the existing `go("INS008")` callback. Do not add a new reports endpoint or grant a capability in the UI.
2. **Audit activity → ORG017:** retain the separate row with `ctx.openZen?.("home", "ORG017", { space })`. `space` is the selected School code returned by `SchoolGate`; the Home ORG017 screen receives it as `params.space`.

The combined `InstituteHome` must therefore accept `{ api, go, ctx, space }`, preserve the existing Institute rows, include the INS008 row, and render the Audit Activity row. `EDU001` must pass the existing `p.ctx` and selected `space` to it. Do not replace one entry with the other, route both through the School `go` callback, or remove either entry while reconciling the list.

**Permission and session boundaries:** INS008 remains mounted through the existing School route and `SchoolGate`; the current School client scopes calls with `X-HOWDI-Space` and the server rechecks membership and capability. Attendance, marks and fees reports continue to be authorized by the backend; the browser must not infer access from role labels. Fee reports remain records-only. ORG017 remains the existing Home screen: the supplied space is revalidated against the account’s organisation list and `/api/v8/org/audit` still requires server-side `audit.view`. Preserve `ctx.sessionBoundary`, the selected-space lookup and all existing School/Org session fences.

## File overlaps and integration dependencies

| Overlap | What each PR changes | Reconciliation instruction |
|---|---|---|
| `apps/customer/src/v8/zen/learn/SchoolScreens.jsx` — #175 and #176 | #175 adds consent receipt parsing/import and changes only the consent-sheet success path. #176 adds teaching-assignment parsing/import and the CA03 assignment section. | Preserve both imports, both new modules, the consent receipt validation, and the CA03 assigned-class section. The feature functions are separate; the header import additions may need to be combined manually. |
| `apps/customer/src/v8/zen/learn/SchoolMore.jsx` — #177 and #178 | #177 passes `ctx`/`space` into `InstituteHome` and adds the ORG017 row. #178 adds the INS008 entry to the Institute navigation list. | Compose the two required links as specified above and retain the `EDU001` props from #177. Do not choose one PR’s `InstituteHome` hunk wholesale. |
| `docs/school/LAUNCH-READINESS.md` — #177 and this handoff branch | #177 updates the audit row. This handoff branch updates the audit row to the accepted wording and adds the INS008 row. | Preserve both status rows when documenting the combined candidate. The row entries describe source/synthetic status only; they do not close PostgreSQL or hosted gates. |

All other changed paths are distinct. The approved Unified Studio baseline `2c762288e69a5c562cc65edbd83403ae17252240` has no School source paths in its C29 diff; keep that branch and visual baseline unchanged. None of these School PRs modifies backend files or the protected shared shell.

## Suggested review sequence (no integration performed)

When integration is separately authorized, use a disposable worktree based on the recorded C29 SHA and reconcile the file overlaps there. Keep the four review branches and their accepted commits intact. Review the combined `SchoolScreens.jsx` and `SchoolMore.jsx` contents against this handoff before deciding whether one minimal combined regression is needed; do not rerun the accepted per-PR suites merely because they are being reviewed together.

Authenticated School/PostgreSQL acceptance, real role sessions, tenant isolation against the live service, and hosted acceptance remain pending with Codex Main. The source receipts above do not replace those gates. C29 remains RELEASE NO-GO and `MONEY_DISABLED=true`.

## Next School register candidate — approval and contract checks first

**INS003 — Timetable builder** is the next screen-specific verification candidate listed in the inventory as `IMPLEMENTED-UNVERIFIED`; it points to `/api/v8/school/timetable` and calls for a screen-specific test and visual comparison. The existing `SchoolMore.jsx` editor and CA03 link are already present, so a follow-up must verify rather than rebuild them.

Its approval status is inconsistent across the registers: `docs/inventory/HOWDI-INVENTORY.csv` says `approved by global authorisation`, while `docs/consolidation/04-visual-acceptance-ledger.csv` says `PENDING founder visual acceptance` and `docs/atlas/ATLAS-586-STATUS.csv` says `PROPOSAL AWAITING FOUNDER APPROVAL`. Treat it as a candidate only until the owner reconciles those records; do not make a visual change on the assumption that its design is approved.

There is also a contract-documentation discrepancy: the inventory and backend source/tests contain GET/POST timetable routes, while `docs/school/API-CONTRACT.md` and the older launch-readiness matrix still say periods and times are not available. Codex Main should confirm the authoritative source contract. After both checks are resolved, CW2 can verify the existing editor and server-denied read-only states without inventing DTO fields or changing backend behavior.
