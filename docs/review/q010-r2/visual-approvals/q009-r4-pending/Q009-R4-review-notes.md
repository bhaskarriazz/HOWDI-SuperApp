# Q-009-R4 — Identity Studio V1 visual review package

**Status:** FOUNDER VISUAL APPROVAL PENDING · Q-009 implementation HOLD · Q-010 security implementation HOLD · Q-007 integration HOLD

**Official tagline:** One identity. Many opportunities.

**Design baseline:** HOWDI-SuperApp `integration/batch-c-candidate-20261021` @ `86a17a74602c4031899db81f5e75bdcca18f5ff4`. This is the unmerged design reference, not a production-accepted build. Frames use the approved Zen V2 kit (`apps/customer/src/v8/zen/zen-kit.css` from that commit). They are mockups only, not application code.

## 1. What this package contains

- **Set A — 42 frames delivered in R3, unchanged.** IS-00 to IS-07, IS-09, IS-11 to IS-13 at 390 px light and dark; IS-01 to IS-03 also at 768, 1280 and 1440 px.
- **Set B — 70 supplementary frames (new in R4).**
  - IS-08 and IS-10 (missing from R3) at all four widths, light and dark.
  - Every other screen at the widths Set A did not cover.
- **Total:** 112 frames, giving full coverage of 14 screens × 4 widths × 2 modes.
- **Labelling:** every frame carries a red "FOUNDER VISUAL APPROVAL PENDING" banner. Themes needing new artwork show a hatched "Artwork pending review" placeholder.
- **Files:**
  - `frame-index.csv`: file, set, screen, viewport, mode, state, theme shown, approval and artwork status for every frame.
  - `themes.csv`: the 25 themes.
  - `tokens.csv`: token and contrast evidence.

## 2. Checklist reconciliation (IS-00 to IS-13)

| ID | Screen | R3 (Set A) | R4 (Set B) | Note |
|---|---|---|---|---|
| IS-00 | Verify code, 4-digit (AUTH-P0 step 07 reference) | 390 L/D | 768/1280/1440 L/D | Reference frame only; standard theme |
| IS-01 | G12 Appearance · Your look | 390/768/1280/1440 L/D | — | Complete in R3 |
| IS-02 | Theme gallery | 390/768/1280/1440 L/D | — | Complete in R3 |
| IS-03 | Theme preview | 390/768/1280/1440 L/D | — | Complete in R3 |
| IS-04 | HOWDI+ locked state | 390 L/D | 768/1280/1440 L/D | |
| IS-05 | Apply confirmation | 390 L/D | 768/1280/1440 L/D | |
| IS-06 | Reset to Standard | 390 L/D | 768/1280/1440 L/D | |
| IS-07 | G07 roles · suggested looks | 390 L/D | 768/1280/1440 L/D | |
| **IS-08** | Onboarding 9b · optional look hint | **missing** | 390/768/1280/1440 L/D | Omitted in R3 because 9b is an approved founder screen and the change is one optional hint. R4 shows 9b as a labelled reference with only the hint proposed. |
| IS-09 | Signed out · standard theme | 390 L/D | 768/1280/1440 L/D | |
| **IS-10** | Account switch · previous look removed | **missing** | 390/768/1280/1440 L/D | Omitted in R3 as a near-duplicate of IS-09. R4 adds it because the cache contract (section 5) needs its own visible state. |
| IS-11 | Age-appropriate gallery | 390 L/D | 768/1280/1440 L/D | |
| IS-12 | High-contrast override | 390 L/D (HC) | 768/1280/1440 L/D (HC) | |
| IS-13 | Theme unavailable · fallback | 390 L/D | 768/1280/1440 L/D | |

**Reduced viewport coverage in R3:** only the three core screens (IS-01 to IS-03) were produced at tablet and desktop widths. The other screens are sheets, toasts and single-column states whose layout doesn't change by width. R4 closes the gap anyway, so all 14 screens now exist at all four widths.

## 3. 25-theme inventory (corrected)

| Artwork | Count | Themes |
|---|---|---|
| Existing approved artwork | 2 | G1 HOWDI Standard; G5 Ribbon Flow (`assets/howdi-ribbon.png`) |
| New artwork needed — **pending review** | 12 | G4, K1, K2, K5, B1, B3, B5, C1, C3, C4, S2, S4 |
| No artwork (token colours only) | 11 | G2, G3, K3, K4, B2, B4, C2, C5, S1, S3, S5 |
| **Total** | **25** | 5 families × 5. Only G1 is free; the other 24 are HOWDI+. S4 and S5 are 13+. |

Doctor / Medical: family ID `medical` is reserved in the structure, with no themes in V1 (founder decision 4).

## 4. Token and contrast evidence (WCAG 2.2 AA; full table in `tokens.csv`)

| Token | Light accent (label white) | Dark text/icon | Dark button (label `#0B1430`) | HC light | HC dark |
|---|---|---|---|---|---|
| HOWDI Blue | `#1F5AF6` 5.45 | `#8FB0FF` 7.74 (existing approved) | 8.49 | `#1948C5` 7.59 | `#87A6FA` 7.01 |
| Indigo | `#4F46E5` 6.29 | `#837DED` 4.80 | 5.27 | `#453DC9` 7.59 | `#A5A0F2` 7.01 |
| Teal | `#0F766E` 5.47 | `#489791` 4.80 | 5.27 | `#0C5E58` 7.59 | `#7AB3AF` 7.00 |
| Emerald | `#047857` 5.48 | `#419980` 4.80 | 5.26 | `#036046` 7.58 | `#75B5A3` 7.00 |
| Saffron | `#B45309` 5.02 | `#C4783E` 4.80 | 5.27 | `#893F07` 7.58 | `#D49D73` 7.01 |
| Rose | `#BE185D` 6.04 | `#D46593` 4.80 | 5.27 | `#A31550` 7.59 | `#E091B2` 7.00 |
| Slate | `#334155` 10.35 | `#838B97` 4.81 | 5.28 | `#334155` 10.35 | `#A3A9B2` 7.02 |

- Dark-mode values are measured against the darker of the two Zen surfaces: page `#0B1430` and card `#121D3D`.
- Six colours are **candidate tokens** (founder decision 3), final only after visual review.
- Fixes found during visual QA and applied in the frames:
  - primary button label: white at 5.45:1;
  - "Free" pill: 5.79:1 (light) and 8.59:1 (dark);
  - approval banner: white on `#C62828` at 5.62:1.

## 5. Proposed account-isolated theme cache contract (for Q-010 review)

**Problem today:** appearance preferences use one key for the whole device, `howdi.v8.prefs` (`apps/customer/src/v8/V8System.jsx`). That's the same flaw the Shop bag had until commit `404b5b9` made it per account (`howdi.zen.shop.bag.v2:<owner>`).

**Proposal (Q-009 owns the theme layer; Q-010 owns sessions):**

1. **Key:** `howdi.look.v1:<owner>`. The owner is the signed-in @handle, or a non-reversible account tag for accounts without a handle. It is never a phone number, internal user ID, UUID or email.
2. **Value:** `{ code: "t17", v: 3, at: <timestamp> }`. The theme code is **opaque**: no family, role or profession name is stored. The server maps codes to themes, so a code can be retired.
3. **Before sign-in:** the cache is never read; the screen always shows HOWDI Standard (IS-00, IS-09, IS-10).
4. **Rebinding:** the theme layer checks the current session owner on every render and write. A cached theme is applied only when its key matches the active owner. Separation therefore doesn't depend on clearing alone.
5. **Clearing:** on every Q-010 sign-out path, the theme key is removed and HOWDI Standard is applied **before** the sign-in screen appears. The paths are: this device; all devices (on next check); password change; account deactivation or deletion; session expiry; session revoked elsewhere; account switch.
6. **Offline:** with a stored session that the app treats as signed in, the cached theme for **that** owner may be used. With no session or an expired one, HOWDI Standard.
   - **Limitation:** an offline device can't learn about a remote revocation until it reconnects. Until then it may show the previous owner's theme. It only ever shows that owner's own theme, and the cache holds nothing sensitive.
7. **App Lock (Q-010, if built):** recommended that no cached theme is shown behind the lock; the lock screen uses HOWDI Standard.
8. **Server sync (later, needs backend approval):** account-level preference saved through an authenticated endpoint. The device cache is only a copy.
9. **Not stored:** roles, verification status, HOWDI+ entitlement or any personal data.

**Interface needed from Q-010:** a single "session ended" event (or callback) fired on every path in item 5, with the reason. Q-009 subscribes; it never decides session state.

## 6. Proposed shared-screen ownership boundary (Q-009 / Q-010)

| Owner | Scope |
|---|---|
| **Q-010 (Claude Main) — identity security** | Sign-in, create account, verify code, set password (`HowdiAuthV2.jsx`, auth steps of `HowdiOnboardingV2.jsx`); G20 Security & recovery and G21 Audiences & data (`zen/home/extra/account.jsx`); G13 Privacy; G16 Recovery; sessions and devices; passkeys, MFA, App Lock and Chat Lock; recovery; account lifecycle (`account-lifecycle.cjs`, `password-reset.cjs`, `password-add.cjs`, `security-sr04/05.cjs`, `otp-delivery.cjs`, `identity-core.cjs`) |
| **Q-009 (Claude Code) — Identity Studio visuals** | G12 "Your look" section, theme gallery, preview, apply/reset; G06 look card; suggestion links in G07/G08; the theme portion of `V8System.jsx`; theme tokens |
| **Shared — change only by agreement** | `ZenKit.jsx`, `zen-kit.css`, `homeShared.jsx`, `HomeSettings.jsx` (holds G12 and G13/G16) |
| **Reference only in Q-009 frames** | IS-00 (verify code), IS-09 (signed out), IS-10 (account switch). Q-009 shows them in the standard theme; it doesn't design or change their security behaviour. |

## 7. 4-digit code: visual decision vs backend acceptance

- **Visual:** the founder decision is a 4-digit code. IS-00 shows four boxes and "Enter the 4-digit code".
- **Backend state:**
  - SuperApp `main` @ `5f3af8c` still issues 6-digit codes (`backend/server.js:33486`).
  - The 4-digit implementation exists only as an unmerged local security candidate (`71ba884c5a31ad684da989631f662c526b74904f`, OTP-4) on the integration branch.
- **This package does not accept, merge or test that candidate.** Backend security acceptance stays with Q-010.

## 8. Restrictions observed

No application code, authentication, role, payment, database, merge, deployment or hosting change. Nothing marked approved.
