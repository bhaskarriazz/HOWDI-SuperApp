# Persona / passwordless architecture — verification evidence

Scope: local-only, disposable PostgreSQL (127.0.0.1:54330, db b1_legacy1), synthetic data, no push, no merge, no deploy.
Security gates: all 13 remain OPEN. Founder approval is NOT marked complete. Role selection feature is NOT closed.

## 1. Schema changes (applied by `ensureSchema` in backend/onboarding-personas.cjs)

| Object | Change | Evidence file |
|---|---|---|
| users.password_hash | DROP NOT NULL | schema-after-migration.txt |
| users.password_enabled | ADD BOOLEAN NOT NULL DEFAULT TRUE | schema-after-migration.txt |
| users_passwordless_consistent | CHECK (password_hash IS NOT NULL OR password_enabled = FALSE) | schema-after-migration.txt |
| user_onboarding | NEW (user_id PK, primary_persona, state, updated_at) | schema-after-migration.txt |
| user_personas | NEW (id PK, user_id FK cascade, persona CHECK, status CHECK, UNIQUE(user_id, persona)) | schema-after-migration.txt |
| kisan_profiles | NEW (user_id PK FK cascade, language_code, location_text) | schema-after-migration.txt |

Migration is additive and idempotent. No existing row was deleted or rewritten.

Live counts at capture time (disposable DB, synthetic): 60 users, 7 passwordless (password_hash NULL), 7 with password_enabled = false. See passwordless-counts.txt.

## 2. API contract

Dispatched from backend/server.js before the CUSTOMER REGISTER block. All routes require the session (`requireSelf`); unauthenticated calls return 401.

**GET /api/onboarding/state**
Response: `{ primary_persona, onboarding_state, personas: [{persona, status}], capabilities: [role codes] }`

**PUT /api/onboarding/persona**
Body accepts only `{ persona, primary }`. Any other field (role, capability, status, user_id) is ignored.
- 400 `UNKNOWN_PERSONA` for unknown or privileged names.
- Upserts user_personas and user_onboarding in one transaction.
- Grants a role only where RULES says so (see section 3). Grants are INSERT … SELECT FROM roles ON CONFLICT DO NOTHING.

Auth/signup changes:
- POST signup complete accepts `passwordless: true`; password optional only in that mode; stores NULL hash and password_enabled = false.
- Password login (security-sr02 verifyUserPassword) returns false for password_enabled = false or NULL hash, after a dummy verify to keep timing even.
- /api/auth/otp/verify reauth branch: passwordless accounts get 429 `OTP_RETRY_LATER`, Retry-After 900, message "Too many attempts. Try again later." Password accounts keep `OTP_PASSWORD_REQUIRED`.

## 3. Persona / role state-transition table

| Persona | Status on selection | Grants (capabilities) | Notes |
|---|---|---|---|
| PERSONAL | ACTIVE | CUSTOMER | Signup already grants CUSTOMER; this is the base capability, not a persona grant |
| STUDENT | ACTIVE | LEARNER | Verification-free |
| WORKER | PENDING_VERIFICATION | none | WORKER only after verification (not built) |
| SELLER | PENDING_VERIFICATION | none | VENDOR only after verification (not built) |
| TEACHER | PENDING_VERIFICATION | none | TEACHER only per approved policy (not built) |
| KISAN | PROFILE_CREATED | none (CUSTOMER from signup) | Creates kisan_profiles row; no global KISAN role |
| ORGANISATION | DRAFT | none | No membership; organisation tenant model not built |

Decision: KISAN is not added to the global roles seed. No existing authorisation rule was found that requires a KISAN role. Identity stays CUSTOMER with a Kisan profile.

## 4. Test results

| Suite | Result | Output |
|---|---|---|
| Backend persona suite (live :5000, PostgreSQL 54330) | 21 pass, 0 fail, exit 0 | backend-persona-test-output.txt |
| Role behaviour (Playwright, 14 checks) | 14 pass, 0 fail | run 2026-10-24 |
| Signup journey (browser) | 18 pass, 0 fail, pageErrors 0 | earlier run, see tasks output |

Backend coverage by test:
- T1 passwordless signup creates an account with a session.
- T2 no hidden password credential: password_hash IS NULL and password_enabled = false.
- T3 password login rejected for a passwordless account (401).
- T4 phone OTP login still works for the passwordless account (200).
- T5 signup grants only CUSTOMER.
- T6 persona write without session refused (401).
- T7 WORKER / SELLER / TEACHER selection saves pending and grants no protected capability.
- T8 injected role, capability and status fields ignored.
- T9 unknown or privileged persona rejected (400).
- T10 Student grants LEARNER only.
- T11 Kisan persona creates a Kisan profile and grants no global role (see caveat).
- T12 Organisation persona is draft only.
- T13 cross-device: signup session and OTP-login session see the same persona state.
- T14 logout-all-devices revokes the old session.
- T15 logout/login restores persona state.
- T16–T18 password signup, password login and password_enabled = true still work for password accounts.
- T19 change-password on a passwordless account refused (no hidden credential).

## 5. Required evidence checklist (founder directive)

| Item | Status |
|---|---|
| Schema changes | Done (section 1) |
| Migration evidence | Done (schema-after-migration.txt, passwordless-counts.txt) |
| API contract | Done (section 2) |
| Role/persona state-transition table | Done (section 3) |
| Privilege-escalation tests | Done (T7, T8, T9, T12) |
| Cross-device persistence test | Done (T13) |
| Logout/login restoration test | Done (T14, T15) |
| OTP-only Kisan account test | Partly. T4 covers OTP login for a passwordless account. A full Kisan journey (mobile → OTP → name → language → location → Kisan Home) is NOT built or tested yet. |
| No hidden password credential test | Done (T2, T3, T19) |
| Worker / vendor / teacher selection does not grant | Done (T7) |
| Accessibility results for role selection | Partly. Role behaviour checks cover radiogroup, aria-checked, disabled states, secondary choice and reload restore (roletest). Full keyboard pass and screen-reader verification NOT yet recorded. |
| Light/dark responsive captures | Exist for unselected, Personal and Worker (docs/handover/review/role-selection). Must be re-captured after persona wiring. |

## 6. Open items and caveats

1. T11 caveat: the capability list for the Kisan persona test shows CUSTOMER and LEARNER. LEARNER is most likely carried over from the Student selection (T10) on the same test account. A dedicated Kisan-only account check is needed to prove the Kisan persona alone grants nothing extra.
2. Kisan and Organisation cards are still disabled in the UI (roletest asserts this). They must be enabled only after their journeys are built and tested.
3. OTP reauth branch for passwordless accounts (OTP_RETRY_LATER) has no test. Triggering it requires repeated wrong codes under SR-04 escalation.
4. Account → Security explicit password add for passwordless accounts is not built. Change-password currently refuses passwordless accounts.
5. Worker, Seller and Teacher verification flows are not built; they remain pending by design.
6. Organisation tenant, OrganisationMembership and organisation-scoped roles are not built.
7. Dark-mode and responsive re-capture after the persona wiring is outstanding.

No OTP values appear in this document, in the test outputs, or in the captures.
