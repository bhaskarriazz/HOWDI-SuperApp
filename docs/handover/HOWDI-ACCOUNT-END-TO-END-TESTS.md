# HOWDI — Account end-to-end test matrix (24 Oct 2026)

Status: planning matrix. Only rows marked Tested have actual runtime evidence. Synthetic accounts and disposable PostgreSQL (port 54330) only.

| # | Journey (directive M) | Evidence | Status |
|---|---|---|---|
| 1 | Fresh install → splash → onboarding → signup → Home | B1 journey steps 1–6 (splash line 1a; launch splash differs from board, see reconciliation) | Tested (with visual deltas) |
| 2 | Google signup → profile → Home | Google not connected | Not Built |
| 3 | Email signup → verification → Home | No email verification | Not Built |
| 4 | Phone signup → OTP → Home | B1 journey steps 2–6 | Tested (test delivery) |
| 5 | Returning login → Home | B1 journey step 8 | Tested |
| 6 | Username/password login | Login by username not verified | Unverified |
| 7 | Passkey registration → logout → passkey login | Not Built | Not Built |
| 8 | Face/fingerprint unlock and fallback | Not Built | Not Built |
| 9 | App Lock after backgrounding | Not Built | Not Built |
| 10 | Chat Lock and privacy-preserving notifications | Not Built | Not Built |
| 11 | Add another account → switch | Not Built | Not Built |
| 12 | Add role → switch workspace | Not Built | Not Built |
| 13 | Organisation representative registration → workspace | Not Built | Not Built |
| 14 | School/institute representative → staff invitation | Not Built | Not Built |
| 15 | Teacher/student/guardian invitation | Not Built | Not Built |
| 16 | Permission allow → deny → revoke → retry | Not Built (no permission layer) | Not Built |
| 17 | Notification preference changes | Not Built | Not Built |
| 18 | Privacy setting changes and enforcement | Not Built | Not Built |
| 19 | Language and appearance changes | Not verified | Unverified |
| 20 | Chat, storage and data settings | Not Built | Not Built |
| 21 | Linked-device creation and revocation | Revocation partial (sessions); linking Not Built | Partial |
| 22 | Sign out current device → return → login | B1 journey steps 6d, 8 | Tested |
| 23 | Sign out all devices → session rejection | B1 journey steps 6c, 7 | Tested |
| 24 | Forgot password → recovery → login | Not Built | Not Built |
| 25 | Lost-device or unavailable-passkey recovery | Not Built | Not Built |
| 26 | Deactivation → permitted reactivation | Not Built | Not Built |
| 27 | Deletion → revocation and retention | Not Built | Not Built |
| 28 | Unauthorised role and tenant access rejection | Partial (server role-policy routes exist) | Unverified |
| 29 | Accessibility, responsive, light/dark | Partial | Partial |
| 30 | Interrupted flows, offline, error recovery | OTP errors tested; interrupted signup not | Partial |
| + | Kisan simplified path (founder clarification) | UI preview only; no backend | Not Built |

Summary: 5 journeys Tested (1, 4, 5, 22, 23), 1 Partial (21), 1 Partial (29), 1 Partial (30). Most journeys are Not Built.
