# Claude Code final handoff, 01 November 2026

**Scope:** existing approved work only (Q-009-A-R1, Q-009-R4, Q-010). Nothing new was started.

**Restrictions observed:**
- No code, database, auth, payment, session or hosting change.
- No merge, deploy or publish.
- No work assigned to other agents; queue ownership unchanged.
- Nothing unverified is marked complete.

## 1. Status by assignment

| Assignment | Status | What was done today | Open |
|---|---|---|---|
| **Q-009-A-R1** Personal background | **FOUNDER VISUAL APPROVED (2026-11-01), baseline preserved** | All 132 per-file checksums re-verified OK. Fingerprints unchanged. Files remain read-only. | Q-010 security review, accessibility F1, commercial decisions, chat/channel/group wallpaper, Q-007, implementation |
| **Q-009-R4** Identity Studio | **Deliverables complete. FOUNDER VISUAL APPROVAL PENDING** | Built a combined approval register (232 frames) that separates approved from unapproved frames, frame by frame. R4 package re-verified unchanged. | Founder visual decision on the 112 R4 frames |
| **Q-010** Identity security evidence | **Evidence complete for the items I owned. Implementation HOLD** | Closed both open questions from Q-010-A using source. Recorded 3 new findings. Ran 9 existing test files. | Founder decisions listed in Q-010-A §F and in §4.3 below |

## 2. Q-009-A-R1: frozen baseline (verified today)

| Item | SHA-256 | Check today |
|---|---|---|
| Package ZIP (134 entries) | `720c4ab864381237905d7a6d13597b2b7b310d004ef042dcd408691bec37eb82` | matches |
| Review PDF (18 pages) | `258dc1c0b9701c9604c3a75f0f9936ae265ccd6f0a59882c9b975956eff67c47` | matches |
| `SHA256SUMS.txt` | `2addb383ff4095f41a931ef1a20370c6fee601a0622f53da5bfd0ce2389029ff` | `sha256sum -c`: all 132 OK |
| 120 frames (combined) | `41e4c9a85d35cc1226146b62ad822dbb882b6b4087ae81c648e9e890ec844b1b` | matches |
| Approval record | `5c8afff133f00f6cda23af34415be41712541caeed719512a1a28052469d4317` | read-only |

## 3. Q-009-R4: approved vs unapproved (`Q009-approval-register.csv`)

| Package | Frames | Founder visual status | Evidence |
|---|---|---|---|
| Q-009-A-R1 (A01–A14, with A09 as A09a and A09b) | 120 | **APPROVED** 2026-11-01 | Approval record above |
| Q-009-R4 Set A (IS-00 to IS-07, IS-09, IS-11 to IS-13) | 42 | **PENDING, not approved** | R4 PDF `9ec74769…2fe0`, ZIP `28b518df…080e` |
| Q-009-R4 Set B (IS-08, IS-10, and the remaining widths) | 70 | **PENDING, not approved** | Set A+B fingerprint `469d586f…f270` (unchanged) |

**Founder-approved bases that R4 builds on.** These were not re-reviewed or relabelled:
- the original G12 Appearance frame (registry row G12: "founder-approved frame");
- onboarding 9b (IS-08 proposes only an optional hint);
- G1 and G5 splash artwork;
- the Zen V2 kit;
- founder decisions 1–8, including the 4-digit code.

**Reference-only frames** (Q-010 owns their behaviour): IS-00, IS-09, IS-10, A11.

**R4 outstanding work:** nothing remains for me. The only open item is the founder's visual decision.

## 4. Q-010: source-backed evidence

**References:**
- HOWDI-SuperApp `origin/main` `5f3af8c764a8d54773f0a7d9cc3c9a9bdd4710c6`.
- `origin/integration/batch-c-candidate-20261021` `86a17a74602c4031899db81f5e75bdcca18f5ff4` (unmerged). Re-fetched today; both refs are unchanged since Q-010-A.
- Line numbers refer to integration unless marked.

### 4.1 Open questions from Q-010-A, now resolved

| Question | Answer | Evidence |
|---|---|---|
| Can a worker's verification be revoked after approval? | **No route exists.** Admin decisions are accepted only while an application is `submitted`. Approval sets `kyc_status='verified'` and the role to `ACTIVE`, with no reverse path. The only fallback is account-level suspension. Organisation member verification does support `revoked`/`suspended`. | `backend/works-v8-onboarding.cjs:183`, `:191`, `:202`, `:213` (same blob `d453914` on main); `backend/account-status.cjs:31` (integration only); `backend/org/org-domains.cjs:218` (integration only) |
| Do the two session APIs share one source? | **No.** `/api/auth/sessions/*` reads `user_sessions`, the authoritative table for token validity; G20 uses it. `/api/security/sessions/*` reads a separate `user_device_sessions` table that holds client-registered rows. | `server.js:34108`, `:34128`, `:34181` vs `:52601`, `:52643`, `:52680`; `account.jsx:47`, `:61` vs `App.jsx:12131`, `:12152` |

### 4.2 New findings (not fixed; reported only)

**N1. The legacy Security Center "End session" button does not sign the device out.**
- It ends a `user_device_sessions` row only. The device's sign-in token in `user_sessions` stays valid.
- **Present on both main and integration:** `App.jsx:12148–12160`, button at `:16333`, route `server.js:52680`.
- Whether that legacy screen is still reachable from the Zen navigation was not verified.
- **Recommended action:** remove the button or route it to `/api/auth/sessions/revoke`. This is a Q-010 decision.

**N2. KYC files are stored unencrypted, and pass briefly through the served media folder.**
- `savePrivate` first writes the file into the served media directory, then renames it into `v8-private` (`works-v8-support.cjs:123–126`, integration blob `0214de7`).
- The window is short and the file names are 32 random hex characters, but encryption at rest is still missing.

**N3. Account-scoped browser data in IndexedDB is not released at sign-out.**
- `releaseAccountCaches` clears localStorage only (`howdiAccountCache.js:90–101`).
- Vibe drafts with media stay in IndexedDB keyed `draft:<handle>` (`VibeCreateV2.jsx:35–37`). They are readable only under the same handle, but they remain on a shared device.
- The same gap would apply to Q-009-A image storage (readiness row G5).

### 4.3 Decisions Q-010 still has to make

These are unchanged from Q-010-A §F, plus three from today:
- **N1:** what to do with the legacy "End session" button.
- **Worker verification revocation:** whether a reverse path is needed (§4.1).
- **IndexedDB at sign-out:** whether account-scoped IndexedDB data is deleted at sign-out (N3 and Q-009-A G5).

**Q-009-A security items awaiting Q-010:**
- storage location;
- the 15 MB limit;
- metadata stripping;
- deletion;
- offline fallback;
- the protected-surface list;
- App Lock.

## 5. Implementation readiness (`Q009-implementation-readiness.csv`)

Classified Existing / Partial / Missing as AGENTS.md requires. No customization feature is rebuilt.

**Existing, reuse as-is:**

| Code | Location | Use |
|---|---|---|
| Appearance prefs | `V8System.jsx:9–26`, on both refs | Theme, text size, high contrast, motion |
| Toast and announcer | `V8System.jsx` `V8UiProvider` | A09b Undo toast; A13 announcements |
| Zen V2 kit | `ZenKit.jsx`, `zen-kit.css` | All A-screens |

**Existing on integration only (needs merge):**

| Code | Location | Use |
|---|---|---|
| G12 Appearance screen with the same 7 candidate swatches | `HomeSettings.jsx:66–83` | A01 adds a Background section here |
| Account-cache claim and release, called on every sign-out path | `howdiAccountCache.js:90–101`; `App.jsx:93`, `9523`, `9557`, `11298`; `accountClose.jsx:60`; `changePassword.jsx:26` | **This is the existing "session ended" hook.** Q-009 needs no new auth logic: add the `howdi.look.` and `howdi.bg.` prefixes, by agreement because the file is shared. Remote revocation is learned at the next session check (`App.jsx:9545–9557`). |
| Per-owner key with re-binding and cross-tab listener | `bag.js:1–12`, `:70` (commit `404b5b9`) | Template for the theme and background keys |
| Per-handle IndexedDB store | `VibeCreateV2.jsx:35–37` | Template for the image blob |

**Partial:**
- Theme preference exists but is device-wide (`howdi.v8.prefs`). It is not yet account-scoped (founder decision 6).

**Missing (gaps):**

| Gap | What is missing |
|---|---|
| G1 | Background slot on Home, own Profile and the 4 approved Connect surfaces |
| G2 | On-device image processing. No image library is installed. **HEIC cannot be decoded in most non-Safari browsers**, so HEIC needs a decoder or must fall back to the approved A13 "unsupported type" state. |
| G3 | Per-account theme key |
| G4 | Background preference and surface allow-list |
| G5 | IndexedDB release at sign-out |
| G6 | Contrast fix F1 |
| G7 | HOWDI+ entitlement |

**Do not reuse:** the creator and storefront `cover_url` (`App.jsx:529`, `1599`, `1779`). It is public content, so reusing it would make a personal background visible to other accounts.

**Security dependencies:**

| ID | Dependency |
|---|---|
| S1 | Q-010 approval of the Q-009-A storage contract |
| S2 | Merge decision on the integration branch (Q-007 HOLD) |
| S3 | App Lock does not exist on any branch |

**Tracker mapping:** the repository trackers do not carry Q-numbers. Matching rows:
- `docs/handover/HOWDI-MASTER-SCREEN-REGISTRY.csv`:
  - G12: Partially Implemented / IMPLEMENTED-UNVERIFIED.
  - G13 and G16: preview only.
  - G20: Blocked.
  - G21: Partial.
- `docs/atlas/ATLAS-586-STATUS.csv`:
  - HOM-011: "IMPLEMENTED — VISUAL COMPARISON PENDING".
  - SEC-001 to SEC-012: blocked.
- No tracker row exists yet for personal backgrounds. I did not add one, because trackers are not mine to modify.

## 6. Tests and checks run today

| Check | Result |
|---|---|
| Q-009-A per-file checksums (`sha256sum -c`) | 132/132 OK |
| Q-009-A ZIP, PDF, frames and approval record fingerprints | Match the approval record |
| Q-009-R4 Set A+B fingerprint, PDF, ZIP | Match R4 |
| Approval register: every listed frame exists | 232/232 present |
| `howdi-account-cache.test.mjs` | 1/1 pass |
| `zen-shop-bag-isolation.test.mjs` | 1/1 pass |
| `connect-auth-lifecycle.test.mjs` | 21/21 pass |
| `connect-session-boundary-host.test.mjs` | 3/3 pass |
| `connect-scoped-state.test.mjs` | 7/7 pass |
| `move-session-boundary.test.mjs` | 1/1 pass |
| `zen-account-g20-g21.test.mjs` | 2 pass, 1 skipped (browser render needs esbuild, which is not installed) |
| `zen-routes.test.mjs` (G12 registry test) | 1/1 pass |

**How the tests were run:** against a `git archive` export of integration `86a17a7`, with Node v22.23.4. `react`/`react-dom` were installed only into the throwaway export so two tests could import. Nothing was written to either repository.

**Not run:** full backend Postgres suites, browser end-to-end tests, and a real-device screen-reader pass.

## 7. Remaining blockers

1. **Founder visual decision** on the Q-009-R4 frames (112).
2. **Q-010 security approval** of the Q-009-A contract, plus findings N1–N3.
3. **Accessibility F1:** a token decision, then re-verification.
4. **Commercial decisions:** advanced colours, presets, effects, gradients and patterns, plus confirmation of the items proposed as free.
5. **Separate founder review** for chats, channels, groups and shared wallpaper.
6. **Integration merge decision / Q-007** (G12 and the account-cache base live only on integration).
7. **HEIC support decision** (readiness G2).

## 8. Next authorized action

None that changes code. The next step that needs no new authorization is founder and Q-010 review of this handoff.

Once the founder authorizes Q-009 implementation and the integration branch merges, the first build slice is ready:
- account-scoped theme key (G3);
- the release-prefix addition;
- background preference plus allow-list (G4).

That slice reuses the cited code and needs no new tables, routes or authentication logic.

**Locations:**
- Package folder: `/tmp/claude-0/-home-user-HOWDISHOP/e06ecbbc-c786-597f-9e8b-64c28dcea0c1/scratchpad/handoff/`
- Q-009-A baseline: `/tmp/claude-0/-home-user-HOWDISHOP/e06ecbbc-c786-597f-9e8b-64c28dcea0c1/scratchpad/q009a/`
