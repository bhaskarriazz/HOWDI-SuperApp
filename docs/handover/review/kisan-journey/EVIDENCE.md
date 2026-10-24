# Kisan OTP-only journey — evidence package (Phases 2–8)

Scope: local only. Disposable PostgreSQL (127.0.0.1:54330, b1_legacy1), synthetic phones, backend :5000, Vite :5173.
Not pushed, merged or deployed. No backfill executed. The 13 security gates remain open.

## Status (kept separate)

| Stage | Status |
|---|---|
| Implementation complete | Backend and UI steps written. One open gap: the UI has no OTP-only entry point (see Open decision 1). |
| Runtime verified | Yes for backend (19/19 security, 21/21 persona, 16/16 isolated grant) and for the post-signup Kisan UI journey (11/11, on a password account). |
| Security verified | Partly. Items 1–16 covered (see table). Not covered: passwordless UI entry; add-password flow (not built). |
| Accessibility verified | Programmatic checks only (17/17). A screen-reader session was NOT run. |
| Visual verified | No. Captures exist for the role step only. The language and location screens were not captured. Founder visual approval is pending. |
| Founder approved | No. |

## Open decisions for the founder

1. **OTP-only entry point.** The UI signup always requires a password (HowdiAuthV2 posts `password` to `/api/auth/signup/complete`). The Kisan choice is made after the account exists, so a Kisan user cannot reach the OTP-only path through the app yet. Options: (a) a "Kisan — phone only, no password" option on the sign-up screen that sends `passwordless: true`; (b) make the password step optional for everyone with a "Skip for now" option; (c) a separate Kisan entry screen. Decision needed before the OTP-only journey can be demonstrated end to end.
2. **Kisan Home content.** K01 shows sample figures with Preview labels. Only the Preview shell is approved; mandi prices, booking and voice lessons are not connected. Confirm whether the Preview shell is acceptable for review.
3. **Language and location screen visuals.** Built from the existing Zen V2 patterns (radio list; the existing location step). Visual approval pending.
4. **Language list.** Uses the ten codes already in the app (howdiNewPrefs.js). Confirm this is the approved Kisan list.

## Schema diff (this batch)

- `kisan_profiles.onboarding_step VARCHAR(20) NOT NULL DEFAULT 'LANGUAGE'` with CHECK in (LANGUAGE, LOCATION, DONE).
- No change to `users`, `user_roles`, `user_personas`, `roles` or any password column.
- Earlier batches: `user_persona_grants` (see ../kisan-grant/EVIDENCE.md).

## API contract

**GET /api/kisan/profile** (session required)
- 200 `{ status, profile: { language_code, location_text, onboarding_step } }` — own row only.
- 403 `NOT_KISAN_PERSONA` if the session has no KISAN persona. 401 without a session.
- Any `user_id` in the query string is ignored.

**PUT /api/kisan/profile** (session required, KISAN persona required)
- Body read: `language_code` (must be one of en, hi, bn, ta, te, mr, gu, kn, ml, pa; else 400 `UNKNOWN_LANGUAGE`); `location_text` (string or null; control characters stripped; max 120 characters).
- Everything else is ignored: user_id, role, roles, capabilities, status, account_status, is_active, phone, password fields, latitude, longitude.
- Step moves forward only: language sets LOCATION (from LANGUAGE); location sets DONE. A later language change keeps the step.
- No coordinates are accepted or stored.

## Kisan onboarding state machine

```
(signup complete, CUSTOMER)  --select KISAN (primary)-->  persona KISAN, status PROFILE_CREATED, onboarding_step LANGUAGE
LANGUAGE --PUT language_code-->  LOCATION
LOCATION --PUT location_text--> DONE  -> Kisan Home (Zen roles K01)
DONE --PUT language_code-->     DONE (language change keeps the step; identity and roles unchanged)
```

## Passwordless authentication state machine

```
password_hash NULL, password_enabled FALSE  (DB CHECK users_passwordless_consistent)
  phone OTP request -> OTP verify -> session         (allowed)
  password login                                     -> 401, no token (safe)
  change-password                                    -> refused (no hidden credential)
  add password later (Account -> Security)           -> NOT BUILT (must use a recent-auth flow; pending)
  suspended (account_status SUSPENDED)               -> OTP verify 403; existing sessions 401
```

## Persona / authorisation transition table

Unchanged from ../kisan-grant/EVIDENCE.md. Kisan adds no global role and grants nothing. Verified again this batch:
- Fresh account → KISAN: CUSTOMER only (S9, B1–B6).
- STUDENT → KISAN: LEARNER removed, CUSTOMER kept (S15).
- KISAN → WORKER / SELLER / TEACHER: CUSTOMER only (S16).

## Security test results — kisan-security.cjs: 19 pass, 0 fail

Full output: kisan-security-test-output.txt

| # | Requirement | Result | Evidence |
|---|---|---|---|
| 1 | Kisan user cannot read another user's Kisan profile | PASS | S1: `?user_id=` returns own row (ta/Warangal) |
| 2 | Kisan user cannot update another user's profile | PASS | S2: DB — other row unchanged (hi/Pune), own row updated |
| 3 | OTP replay rejected | PASS | S3: first 200, replay 401, code consumed in DB |
| 4 | Expired OTP rejected | PASS | S4: expiry set in DB; verify 401, no session |
| 5 | Wrong attempts trigger brute-force/rate protection | PASS | S5: statuses 401, 401, 429; correct code then refused (429) |
| 6 | OTP-only account never redirected to password path | PASS | S6: no OTP_PASSWORD_REQUIRED in any response |
| 7 | Suspended user cannot authenticate via OTP | PASS | S7: 403; DB status SUSPENDED |
| 8 | Existing session invalidated on suspension | PASS | S8: 401 on the previous token |
| 9 | Persona request cannot inject role/capability/approval/verification | PASS | S9: DB CUSTOMER only |
| 10 | Kisan profile cannot modify protected account/auth fields; no coordinates | PASS | S10: users row unchanged (status, is_active, password fields, phone); no lat/lng columns |
| 11 | Logout → OTP login restores Kisan state | PASS | S11: old session 401; relogin restores state and profile |
| 12 | Second device/session restores same state | PASS | S12: same state and profile |
| 13 | Password login fails safely when password_enabled = false | PASS | S13: 401 / 400, no token, no 500 |
| 14 | Adding a password later requires the approved flow | PARTIAL | S14: change-password refused, DB still no password. The add-password flow itself is NOT built. |
| 15 | Student → Kisan leaves CUSTOMER only | PASS | S15 (DB) |
| 16 | Kisan → Worker/Seller/Teacher grants nothing before approval | PASS | S16 ×3 |

Earlier suites re-run after the changes: persona 21/21 (persona-run rerun2), isolated grant 16/16 (kisan-grant-rerun-output.txt).

Test fixes made during the run (recorded for honesty): the first run failed at signup because a helper produced a 9-digit phone number; the OTP wrong-guess helper produced 6-digit codes where the system issues 4-digit codes. Both were test-harness errors, corrected, and the suite re-run from scratch.

## Journey test (UI) — kisan-journey.browser.cjs: 11 pass, 0 fail

Flow: intro → signup → 4-digit code → password → @handle → role **Kisan / Farmer** (enabled) → language (Tamil) → location (Warangal) → Kisan Home ("Namaskaram") → backend profile = ta / Warangal / DONE.

**Caveat:** this run uses a password-created account because of Open decision 1. It proves the Kisan steps after an account exists, not the OTP-only entry.

## Role-selection accessibility — role-access-capture.browser.cjs: 17 pass, 0 fail

Results: role-access-results.json (under role-captures/, plus the copy in this folder).

| Check | Result |
|---|---|
| A1 radiogroup has an accessible name | PASS |
| A2 six options expose role=radio with names | PASS |
| A3 nothing selected at start | PASS |
| A4 keyboard: Tab reaches an option | PASS |
| A5 keyboard: Enter selects the focused option; exactly one checked | PASS |
| A6 visible keyboard focus (2px dashed outline, :focus-visible) | PASS |
| A7 Organisation exposed as disabled | PASS |
| A8 selected option has a visible tick (not colour alone) | PASS |
| A9 failed save announced as role=alert; selection kept | PASS |
| C 390 / 768 / 1280 / 1440 × light and dark captured; no horizontal overflow | PASS (8 contexts) |

Not run: a real screen-reader session (VoiceOver/TalkBack/NVDA), automated axe audit, and reduced-motion check. These remain required gates.
Role behaviour test (roletest) with Kisan enabled: 14/14 (roletest-output-kisan-enabled.txt).

## Responsive light/dark captures

Folder: role-captures/ — 32 PNGs: `role-{390,768,1280,1440}-{light,dark}-{none,personal,kisan,organisation-disabled}.png`.
Checked visually: role-390-light-kisan.png shows the selected Kisan card (cobalt border, tint, tick) and Organisation disabled.
Not captured: language step, location step, Kisan Home (K01) at widths and schemes. Required before visual sign-off.

## Pending founder visual decisions

- Language step layout and labels.
- Location step (reused) on the Kisan path, including the copy "Where are you?".
- Kisan Home K01 sample-data presentation (Preview labels).
- Organisation card still reads "Temporarily unavailable" (correct: not built).

## Backfill / reconciliation plan for historical persona grants (NOT executed)

Goal: remove stale persona-derived roles without deleting base or administrative grants.

1. Inventory: list every `user_roles` row whose role is LEARNER, TEACHER, WORKER, VENDOR (and any other protected code), with the user's `user_personas` history and `user_onboarding.primary_persona`.
2. Classify each row:
   - BASE CUSTOMER from signup — keep (never revoke).
   - ADMIN / SYSTEM grants (granted by staff or migration) — keep; report.
   - VERIFIED vendor / worker / teacher grants (backed by an approval record) — keep; report.
   - PERSONA-DERIVED (LEARNER from STUDENT; other persona rules) where the current primary persona no longer matches — candidate for revocation after review.
   - ORGANISATION-SCOPED permissions — out of scope here; keep.
   - UNKNOWN provenance — report only. Do not revoke automatically.
3. Dry run in a copy of the database; produce a CSV of proposed changes for review.
4. Founder approval of the CSV. Only then apply, in a transaction, with the revoked rows written to an audit table.
5. Backfill `user_persona_grants` only for rows whose provenance is established, so future transitions track them.
6. Verify with the isolated grant and security suites on the copy.

No step has been executed against any real environment in this batch.

## Commit and clean-tree status

Recorded in the final handoff message with the exact SHA. Only this batch's files are staged; unrelated uncommitted handover documents remain untouched.
