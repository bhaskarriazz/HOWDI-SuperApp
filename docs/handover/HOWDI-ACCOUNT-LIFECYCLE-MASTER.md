# HOWDI — Account lifecycle master (24 Oct 2026)

Governing requirements: Master Identity, Onboarding, My HOWDI & Account Lifecycle Contract. Authorised for Stage 1 and 2 (read-only). Recovery hold remains for code.

Companion documents (cross-reference, no competing sources of truth):
- HOWDI-AUTH-METHODS-AND-PASSKEYS.md
- HOWDI-ROLES-AND-ORGANISATIONS-FLOW.md
- HOWDI-ACCOUNT-RECOVERY-AND-DELETION.md
- HOWDI-ACCOUNT-END-TO-END-TESTS.md
- HOWDI-ACCOUNT-IMPLEMENTATION-STATUS.md
- HOWDI-MY-HOWDI-SETTINGS-REGISTER.csv
- HOWDI-DEVICE-PERMISSIONS-MATRIX.csv
- HOWDI-PRIVACY-AND-NOTIFICATIONS-MATRIX.csv
- HOWDI-ACCOUNT-VISUAL-RECONCILIATION.csv
- HOWDI-ACCOUNT-IMPLEMENTATION-MATRIX.csv
- Existing: HOWDI-MASTER-SCREEN-REGISTRY.csv (758 rows), HOWDI-VISUAL-DECISION-INDEX-180.csv, HOWDI-VISUAL-RECONCILIATION-01-12.md/.csv, HOWDI-SECURITY-GATES.md

## 1. Journey map

App/Website open → Splash (AUTH-01) → Intro 1–3 (INT002–004; or Skip) → Role/experience choice (where applicable) → Sign In (GID-002, alias GID-001) or Create Account (06) → Verification (07 Enter Code) → Password (08) → Handle (09) → Optional Location & Role (10), Interests (11) → Home (12 / G01) → My HOWDI → Settings & Security → Account switching → Logout / Recovery / Deletion.

Branches:
- Phone OTP: 06 → 07 → 08 → 09 → optional steps → Home. (Runtime-verified in test.)
- Password login: Sign In → Home. (Verified.)
- Passkey, biometric, Google, WhatsApp, email: not built; no branch exists yet.
- Organisation representative: Create/Join → verify → approve → workspace. Not built.
- Kisan: Select Kisan → Mobile → 4-digit OTP → Name → Language → optional Location → Kisan Home. Not built.

Do not force identical screens for every role. Voice assistance optional; touch controls always available.

## 2. Screen IDs and visual references

Board 01–12 per HOWDI-VISUAL-RECONCILIATION-01-12.md. Account surfaces per HOWDI-ACCOUNT-VISUAL-RECONCILIATION.csv. Visual authority is the founder board and approved Zen V2 frames only.

## 3. Missing screens, routes, APIs and tests

- Missing screens: passkey, biometric prompts, App Lock, Chat Lock, two-step verification, email signup, forgot password, deactivation, deletion, organisation create/join, permissions page, notification and privacy settings, Kisan registration, guardian linking.
- Missing routes: email login; passkey register/authenticate; two-step; deactivate; delete; organisation; permissions; notification preferences; privacy settings.
- Missing tests: all rows marked NOT BUILT in the end-to-end matrix.

## 4. Prioritised implementation batches (proposal, not started)

Each batch needs founder approval before Stage 3.
1. Batch A — Screen-level reconciliation fixes for the board mismatches (copy, background, password field). Small, visual, within approved patterns. Needs founder approval per visual decision.
2. Batch B — Forgot password and account-recovery basics (OTP-based). Touches auth and security gates.
3. Batch C — Deactivation and deletion (after retention decisions).
4. Batch D — Permissions layer and notification preferences.
5. Batch E — Privacy settings with enforcement tests.
6. Batch F — Organisation registration and roles (after verification model decision).
7. Batch G — Passkeys and biometrics (WebAuthn relying party; platform dependencies only).
8. Batch H — App Lock, Chat Lock, customer two-step verification.
9. Batch I — Kisan registration (after amendment is supplied).

## 5. Founder decisions still required

1. Explore All screen: does it belong to the sequence, and where?
2. Location & Role and Interests: resolved in e93fcbd (both reachable; the earlier "skipped" finding was a capture-script gap).
3. Create Account password field: keep board's password on create, or move to 08 as runtime does?
4. Pick Handle copy: adopt board wording "Pick your handle" and "Step 1 of 2"?
5. Launch splash colour: restore board blue, or keep dark navy as approved?
6. Organisation verification model.
7. Kisan Accessible Onboarding Amendment: the text was referenced but not supplied. Please provide it.
8. Retention policy and financial obligations for deletion.
9. Deactivation reactivation rules.
10. Whether guardian access to a child's messages is ever permitted.
11. Passkey relying-party domain policy and whether passkeys replace or supplement passwords.
12. WhatsApp: delivery provider and whether identity login is in scope.

## 6. Recommended first batch

Batch A only (visual and copy corrections on the board mismatches), after decisions 1–5. Scope: AUTH-01 colour, INT003/004 background, Create Account password placement, Pick Handle copy, Home decision. Acceptance: side-by-side against board crops, runtime test rerun, founder visual approval per screen. No security gates touched. No new features.

## 7. Security

All 13 gates remain OPEN. Gate mapping is UNRESOLVED for passkeys, biometrics, App Lock, Chat Lock, customer 2FA, OTP delivery, and WhatsApp. No gate is closed by this document. ADM-SEC-002 pending.

No code changed, no commits, pushes, merges, deployments, DNS changes or production activation.
