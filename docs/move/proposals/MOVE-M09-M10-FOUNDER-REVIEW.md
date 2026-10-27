# Move — M09 Option B (visual proposal) and M10 contrast alternatives

Draft, isolated, unmerged. Nothing here changes the approved app. Author-run evidence, not independently verified. Base: PR #56 branch (`105da83`).

---
## 1. M09 Option B — FOUNDER VISUAL APPROVAL PENDING

**What it is.** The approved M09 document list plus two rows — **Permit** and **Safety document** — so the screen shows the six document kinds the server already requires (identity, licence, registration, permit, insurance, safety). Same row style, same states (On file / In review), same buttons, same backend. Nothing else is changed. The counter reads "x of 6 done"; "Bank for payouts" stays "Not available yet" and is not counted.

**What is not decided.** The "Safety document" label is a placeholder. I asked Codex Main for its canonical meaning and validation (question posted on PR #53: https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/53#issuecomment-6431571070); I could not reach a Codex session directly and have not guessed. No description text is shown under the row for that reason.

**Boundaries kept.** Backend requirements untouched (six documents, expiry dates, age, declaration). The proposal is a static component (`src/v8/zen/move/proposals/M09OptionB.jsx`), **not registered** in `ZenMove.jsx`, makes no network call, and carries a visible FOUNDER VISUAL APPROVAL PENDING ribbon (test-enforced). The approved `PartnerScreens.jsx` M09 is untouched.

Mobile (approved vs proposal; new and submitted states):

![M09 mobile comparison](M09-optionB-comparison-mobile.png)

Desktop 1280 (approved submitted state vs proposal submitted state):

![M09 desktop comparison](M09-optionB-comparison-desktop.png)

All four states × four widths: `M09-optionB-{new,four,six,submitted}-{390,768,1280,1440}.png` (e.g. [four-of-six at 390](M09-optionB-four-390.png) shows exactly what today's UI can supply: 4 of 6, Permit and Safety still to add).

Tests: `tests/move-proposal-m09.browser.mjs` 36/36 (ribbon present, 7 rows, x-of-6 counter, no "Verified" claim, no network call, no overflow or page errors at 4 widths, not registered in ZenMove.jsx).

---
## 2. M10 "Earned today" contrast — **FIXED — INTEGRATION VERIFICATION PENDING (27 Oct): founder approved Option A only (FD-MOVE-M10-A11Y-001); applied at `21bd42c`.** Alternatives kept below for the record

**Problem (unchanged).** `#0E7C86` on `#E0F4F5`, 12px bold = **4.34:1**, needs 4.5:1. Two elements: "Earned today" and "Settlement status only". The big number "—" is large text and passes.

**Alternatives.** Each uses only existing tokens or typography. All were verified with axe-core color-contrast at 390 and 1280: 0 violations. **Only Option A is now applied (founder-approved); B, C and D are not implemented** — their screenshots inject CSS in a test page only. Script: `tests/move-m10-contrast-options.browser.mjs`.

| Option | Change (existing tokens only) | Contrast | Visual impact |
|---|---|---|---|
| **A** | Both small labels use `--z-muted` (#5A6784, the existing secondary-text token) instead of teal; the teal number and card stay | ≈ 5.0:1 on the soft teal | Smallest change; hierarchy preserved, labels become the same grey-blue as other secondary text |
| **B** | Both small labels use `--z-ink2` (#22304F) | 11.5:1 | Labels darker/stronger than other secondary text |
| **C** | Card surface `--z-card` (white) with a `--z-line` border; teal text unchanged | 4.95:1 (teal on white) | Changes the card's tinted surface — most visible change |
| **D** | Typography only: labels at 18.7px bold (WCAG "large text", 3:1 required) | 4.34 ≥ 3 | Large, heavy labels; wraps and changes the layout at 390 — **not recommended** |

**Decision:** Option A approved and implemented. B, C and D are not implemented. Before/after at four widths: `../evidence/m10/`.

Comparison sheets (current, A, B, C, D): mobile 390 and desktop 1280.

![M10 mobile](M10-contrast-options-390.png)

![M10 desktop](M10-contrast-options-1280.png)

Single captures: `M10-{0-current,A-muted-label,B-ink2-label,C-white-card,D-large-label-typography}-{390,1280}.png`.

---
## 3. Not done (by instruction)
No endpoint, validation or payment change; no deliveries/HPay/ambulance; AG01–AG09 remain NEW PROPOSAL and K03 booking disabled (PR #53); `ZenKit.jsx` untouched.
