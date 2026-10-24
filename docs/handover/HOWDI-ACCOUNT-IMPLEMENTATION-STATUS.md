# HOWDI — Account implementation status (24 Oct 2026)

Three separate axes, not merged (directive K):
- Implementation: Not Built / UI Only / Partial / Functional / Tested / Verified
- Visual: Approved / Mismatch / New Proposal / Reference Missing / Pending
- Release: Open / Blocked / On Hold / Ready for Review

Matrix: HOWDI-ACCOUNT-IMPLEMENTATION-MATRIX.csv. Visual rows: HOWDI-ACCOUNT-VISUAL-RECONCILIATION.csv.

## Headline

- Functional and tested: phone OTP signup (test delivery), password login, logout, logout-all-devices with token rejection, return-to-Home, OTP error handling. Evidence: B1 journey, 18/18 steps across 3 fresh databases; 8/8 OTP re-login.
- Partial: password change, session/device list, username at signup, Zen account UI, accessibility, appearance, legacy My HOWDI (referrals, memberships, messages, offers, gifts, feedback — migration requirements, not retired).
- UI only, no backend: Kisan role (preview data), passkey and biometric buttons (no handler).
- Blocked by provider decision: SMS/WhatsApp OTP delivery, WhatsApp login, Google sign-in.
- Not built: passkeys, biometrics, App Lock, Chat Lock, customer two-step verification, email signup/login, forgot password and recovery, deactivation, deletion, organisation registration and roles, parent/guardian, permission layer, notification preferences, privacy enforcement, Kisan registration.

## Visual

- Launch splash: MISMATCH (dark navy vs board blue).
- Onboarding 2–3: MISMATCH (background).
- Create Account: MISMATCH (password field).
- Pick Handle: MISMATCH (copy).
- Home: MISMATCH (content).
- Explore All: NO REFERENCE; founder decision.
- Location & Role, Interest Selection: NOT CAPTURED.
- Everything else: PENDING or REFERENCE MISSING.
- No row is founder-approved. Runtime tests do not equal visual approval.

## Release

- B1-01: locally fixed at 824764f; release closure OPEN pending founder review.
- Everything else: OPEN.
- Nothing is pushed, merged or deployed.
