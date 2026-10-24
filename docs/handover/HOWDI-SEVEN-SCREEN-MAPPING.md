# Seven-screen mapping and GID-001 investigation (24 Oct 2026)

Scope: review evidence only. Commit 824764f, worktree read-only. No screen is founder-approved by this document. The 56 gallery captures in `review/shots/` stay frozen.

Status: VERIFIED (runtime) — FOUNDER ACCEPTANCE PENDING, for every row. The approved Zen V2 reference is textual only: the founder-board artwork for these steps is not in the repo (AUTH rows: "Art cropped from founder board — original artwork needed"). Visual comparison against approved art is therefore NOT performed for any row.

## 1. GID-001 "Welcome" investigation

Findings:
1. Atlas (`docs/atlas/ATLAS-586-STATUS.csv` line 38): "BLOCKED BY MISSING SOURCE EVIDENCE (ledger-only approved set; per-screen list missing)". Approved proof: FOUNDER-LOGIN-20261009, which has no per-screen list.
2. Inventory (`docs/inventory/HOWDI-INVENTORY.csv` line 536): approved_proof "no source"; next_action "Founder to supply proof (do not invent)".
3. The only link to an approved board step is AUTH-05 "Sign in / welcome back" (founder board 23 Oct step 05; related Atlas INT-005, GID-001, GID-002).
4. Source contains four "Welcome" surfaces:
   - `HowdiLaunchIntro.jsx:132` "One identity. Many opportunities." with Sound/Skip (launch logo animation; AUTH-01 / INT-001).
   - `HowdiOnboardingV2.jsx:48` dialog aria "Welcome to HOWDI", slides 02–04 (`SLIDES`, lines 31–35).
   - `HowdiAuthV2.jsx:206` h1 "Welcome back" on the sign-in form (AUTH-05; the same screen as GID-002 Login).
   - `HowdiHome.jsx:156–163` "Welcome to HOWDI" hero for a signed-out visitor (Home, G01).

Conclusion: GID-001 is not a distinct, identifiable screen in the repo.
- Most probable: an alias of the sign-in "Welcome back" state (AUTH-05), which renders as the same screen as GID-002. Confidence MEDIUM. The Atlas link supports it; the approved proof does not.
- Alternative: the launch intro (AUTH-01). Confidence LOW.
- It is not an implementation gap for the sign-in heading: the heading exists at `HowdiAuthV2.jsx:206`.
- Recovery label: existing state under another ID (probable alias), pending founder confirmation.

Correction to earlier records: GID-001, GID-002 and GID-003 are shown as Completed in the registry. That label means runtime-verified. Their approved proof is "no source" in the inventory. The status reconciliation document should say so.

## 2. Seven-screen mapping table

Route column: the app has no URL route for these states. Each is an in-app state. Trigger is the condition that shows it.

| # | Capture (390 light) | Screen ID (corrected) | Actual route / component | Approved Zen V2 reference | Visual differences (observed; not compared to approved art) | Runtime evidence |
|---|---|---|---|---|---|---|
| 1 | `intro-1-one-identity` | AUTH-01 / INT-001 "Logo reveal" (NOT INT002) | `HowdiLaunchIntro.jsx`; first open, `showWelcome` flag; dark navy launch with logo animation and "Sound on / Skip" | Founder board step 01 "Logo animation" (text only) | Dark navy full-bleed launch with a glow, not the blue-white identity. Sub-line reads "Many opportunities" where the slides read "Many possibilities". | Signup journey step 1a "intro screen renders" (pass, 824764f). Capture at 824764f. |
| 2 | `intro-2` | AUTH-03 / INT-003 "Discover" | `HowdiOnboardingV2.jsx` WelcomeIntro, slide index 1 (`data-slide` 3) | Founder board step 03 "Onboarding 2" (text only; art cropped, original needed) | Blue-white card with illustration, primary "Continue", top-right "Skip" and page dots. | Capture script step (clicks Continue). No journey assertion for this slide. |
| 3 | `intro-3` | AUTH-04 / INT-004 "Create, Earn, Learn, Grow" | `HowdiOnboardingV2.jsx` WelcomeIntro, slide index 2 (`data-slide` 4) | Founder board step 04 "Onboarding 3" (text only; art cropped, original needed) | As slide 2. Title is "Create. Earn. Learn. Grow." (register: "Create, Earn, Learn, Grow"). | Capture script step only. |
| 4 | `login` | GID-002 "Login" (also the probable alias for GID-001) | `HowdiAuthV2.jsx` sign-in; `#hv2-id`; h1 "Welcome back" at line 206 | Founder board step 05 "Sign in / welcome back" (text only) | Blue-white. Phone/email/@username field, password, "Log in", "Get a one-time code instead". Copy reads "Welcome back". | Journey step 8a "login form visible" (pass); step 6d "signed out: login form shown" (pass). |
| 5 | `phone-otp-code` | GID-003 "Phone OTP" | `HowdiAuthV2.jsx` code step; four `Digit N` inputs; "Enter the code" | Founder board step 06 "Create account / Google / OTP" (text only) | Blue-white. Shows a phone glyph and the masked phone in the sub-line. Resend timer shown. | Journey steps 2 (code screen, four boxes, pass) and 3b/3c (wrong code rejected, correct code advances, pass). |
| 6 | `username-handle` | GID009 "Username selection" | `HowdiOnboardingV2.jsx` handle step; `#onb-h`; "Choose your handle" | No board step. Ledger proof is "approved by global authorisation" (not a visual approval) | Blue-white. "@" prefix field and an optional bio field. "Continue" is a full-width primary button. | Journey step 4a "handle step shown" and 4b "@username saved" (pass). |
| 7 | `home-greeting` | G01 "Home" | Zen home area, screen G01 (`v8/zen/home/HomeMain.jsx`); in-app, not deep-linkable on cold load | Ledger G01: founder-approved frame (atlas INT-008, HOM-001); frame image not in repo | Blue-white. Header with logo, search, notifications and My HOWDI; "Good morning, <name>"; daily-quote card in navy; six-pillar dock with Spark centred (matches FOUNDER-NAV-FREEZE-001). | Journey step 6a "Home reached (greeting shown)" and 8c "returning user lands on Home" (pass). |

Not captured:
- **INT002 "One identity"** (AUTH-02). This is slide 02 of WelcomeIntro, titled "One identity. Many possibilities." It was never captured. The capture script clicked past it. Needs a re-capture.
- **GID-001 "Welcome"**. See section 1.

## 3. Corrections to the frozen gallery (captures unchanged)

- `intro-1-one-identity` is labelled INT002 in `HOWDI-FOUNDER-REVIEW-GALLERY.html`. It is AUTH-01 / INT-001 (launch logo animation).
- `intro-2` and `intro-3` are labelled INT003 and INT004 in the gallery. That is correct.
- The gallery's "eight verified" set lists INT002 and GID-001. Neither has a capture. The launch intro (AUTH-01) has a capture but is not in the eight.

## 4. Preservation

- Blue-white Zen V2 identity: unchanged. The dark launch intro is the existing launch animation, not a redesign.
- Logo animation: unchanged; no code changed.
- Navigation freeze (FOUNDER-NAV-FREEZE-001): six pillars present on Home; no sidebar.
- No cream/green change.
