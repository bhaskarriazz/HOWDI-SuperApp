# Q-009 / Q-010: Identity and security completion

**Claude Code · morning deliverable · 02 November 2026**

**Status:**
- Q-010-R2 corrections are complete, committed and pushed on the isolated branch.
- Nothing is merged or deployed.
- Q-010 stays **open** pending independent security acceptance.
- Q-009 implementation stays on **HOLD**.

## 1. Branch, commits and push evidence

| | Value |
|---|---|
| Repository | HOWDI-SuperApp (GitHub reports it was renamed to `bhaskarriazz/HOWDI-SuperApp`; pushes still land) |
| Branch | `claude/q010-r2-security-correction` (remote head verified) |
| Head | `ca8e976e57bfca26aa135bddb085bb95ae3ac27c` |
| Base | `integration/batch-c-candidate-20261021` @ `86a17a74602c4031899db81f5e75bdcca18f5ff4`, unchanged on remote |
| `main` | `5f3af8c764a8d54773f0a7d9cc3c9a9bdd4710c6`, unchanged |

**Commits:**

| Commit | Finding | Change |
|---|---|---|
| `9aa99e5f7a706feb0cacbe283605827fc69d8302` | N1 | The legacy Security Center ends the real sign-in session; the legacy end route answers 410 instead of a false success |
| `d161679800369b81e35b416f6c6f9cce720c15e0` | N2 | Works V8 KYC files never touch the public media folder; owner-only; atomic write |
| `562ea41bcb430428fae34ef67d32862b7b9db2c7` | N3 | Departing account's IndexedDB and story drafts are released at every session boundary; Zen R01 uses the owner-checked key |
| `ca8e976e57bfca26aa135bddb085bb95ae3ac27c` | N2 completion | Legacy worker and vendor KYC (the production paths) are owner-only, and existing files are tightened at start; audit assertion added |

**Diff against base:** 16 files, +609 / −51. No schema change, migration or new dependency.

**Source files changed:**
- `apps/customer/src/App.jsx`
- `apps/customer/src/howdiAccountCache.js`
- `apps/customer/src/v8/zen/home/extra/{accountClose,changePassword,states}.jsx`
- `backend/server.js`
- `backend/works-v8-support.cjs`

**Tests added:**
- `backend/tests/stage2b-pg/09-q010r2-session-revocation.cjs`
- `backend/tests/stage2b-pg/10-q010r2-kyc-private-storage.cjs`
- `backend/tests/works-v8-private-storage.test.cjs`
- `backend/tests/kyc-private-permissions.test.cjs`
- `apps/customer/tests/q010r2-legacy-security-sessions.test.mjs`
- `apps/customer/tests/q010r2-account-idb-release.test.mjs`

**Test fixtures corrected:** `apps/customer/tests/{zen-states,zen-spark-sp02,zen-learn-l03}.browser.mjs` seeded `draft:asha`, a key the composer never writes. They now seed the composer's real `draft:v2:7` record.

## 2. Original vs fixed

Each new test was run on the original code (source changes stashed, tests kept) and on the fix.

| Test | Original code | Fixed code |
|---|---|---|
| stage2b-pg/09 session revocation | **13 pass / 4 fail**: legacy route answered `200 "Device session ended"` with the internal row id while the "ended" token kept authenticating | **17/17** |
| stage2b-pg/10 KYC storage (18-case version) | **17 pass / 1 fail**: ID photo stored `644` | **18/18**, later extended with audit checks to **21/21** |
| works-v8-private-storage (unit) | **fail**: `touched the public media folder: write …/v8/<file>.png` | **6/6** |
| kyc-private-permissions (unit) | **fail**: owner-only helper absent; files written with default mode | **4/4** |
| q010r2-legacy-security-sessions | **0/3** | **3/3** |
| q010r2-account-idb-release | **fail** (release API absent) | **10/10** |
| Real-Chromium IndexedDB check (scratch script) | n/a | PASS: no database created; A's sign-out removes only A's keys; switch removes only B's |

## 3. Regression results at `ca8e976`

| Suite | Result |
|---|---|
| Stage 2B real-PostgreSQL 01–10 (PostgreSQL 16.15, disposable database, Works preview sandbox, shared-admin control) | **All 10 PASS**: 8, 12, 24, 12, 45, 123, 21, 20, 17 and 21 checks |
| Customer unit tests (58 files) | 370 tests: **364 pass, 3 fail (pre-existing), 3 skipped (esbuild)** |
| Customer production build (`vite build`) | **PASS** (pre-existing >500 kB chunk warning) |
| Browser: zen-states / zen-spark-sp02 / zen-learn-l03 (built app, Chromium) | **88/88, 36/36, 44/44 PASS**: R01 shows the kept draft at 390 and 1280 |
| Backend unit: works-v8-policy, works-worker-hardening (16), security-sr01, sr04, batch1, batch2 | **PASS** |
| Backend unit: account-status | 5 pass, **2 fail (pre-existing)** |
| Syntax: `node --check` server.js, works-v8-support.cjs | **PASS** |

**Pre-existing failures.** All of these behave identically on the untouched base `86a17a7`, and none relate to Q-009 or Q-010.
- **Global search K5B (3):**
  - `globalSearchK5BRoutes`: "direct-load parser recognises every K5B result route", "every result navigation path goes through safeGlobalSearchRoute()".
  - `howdi-search-contract`.
  - Cause: the route parser now also accepts `/learn/courses/CRS-…`, while the test, unchanged since the 16 Oct baseline import `5f3af8c`, still expects it rejected. This is test drift owned by the search/Learn workstream.
- **account-status V6/V7 (2):** database-backed cases that need their own database URL. They fail the same way without one.
- **Skipped (3):** G20/G21 render, Q01–SM01 render, SV01–SV12 render. They need esbuild (`ZEN_TEST_NODE_MODULES`), which isn't installed.

## 4. 100-point matrix (summary; full table in `Q009-Q010-100-point-matrix.csv`)

**Fixed in Q-010-R2:** 10 items: 53, 60, 63, 64, 71, 75, 76, 77, 78, 79.

**Verified by test:** 6 items: 54, 62, 65, 66, 67, 80.

**Delivery items done:** 91–100.

| Area | State |
|---|---|
| **A. Identity core** | Mostly existing. Signup (DEP-010), the 4-digit OTP and OTP limits live only on the unmerged integration line. **Item 3 finding:** `GET /api/teacher/portal` returns `id`, `howdi_id`, `master_id` and the full teacher row to the signed-in caller (also on `main`; not called by the customer app). Reported, not fixed: outside R2 scope. |
| **B. My HOWDI** | G05/G06 existing. G12 partial (integration only). G13 and G16 preview-only. G20 blocked-approval. Notification preferences synced. Final account deletion blocked by retention. |
| **C. Identity Studio** | The R4 package is delivered and its 112 frames remain **visual approval pending**. All 25 templates, recommendations, preview and selection are proposals with no code (HOLD). The approval register separates APPROVED (120 Q-009-A frames) from PENDING (112 R4 frames). |
| **D. Personalization** | Light, dark, system, text size and contrast exist, but are device-wide, not per account (**gap vs founder decision 6**). Accents are proposals only. Personalized dock is preview-only. Dock icon styles and custom app icons are missing and need approval. **PWA manifest, icons and shortcuts exist only on HOWDISHOP** `claude/howdi-v8-build-continue-4wzfd5` (`dc5ee87`, `cb853df`). Their description says "Many possibilities", which conflicts with the founder tagline "Many opportunities". |
| **E. Personal backgrounds** | Q-009-A visual approved and frozen. Items 42–49 are approved visuals with **no code** (HOLD): they need Q-010 storage approval and implementation authorization. The chat/group wallpaper exclusion holds because no such code exists. |
| **F. Session security** | Canonical list, revoke and revoked-token rejection verified. Legacy compatibility fixed. Session-boundary cleanup covers logout, expiry, missing token, password change, account close, account switch and interrupted cleanup. |
| **G. KYC and privacy** | All three stores traced, private, owner-only, never public. Admin-only reads are audited. **Metadata stripping missing** (EXIF and GPS kept; needs a decision). **Retention blocked.** Cross-tenant isolation partial (no tenant split for staff). |
| **H. Drafts** | Ownership and cleanup fixed. **Finding (item 73):** the Vibe and story draft owner is the client `user.id`, which login and profile never return (Stage 2B). So **drafts are never kept for real accounts**: they fail closed and honestly say "not kept". Browser tests pass only because their fixture user has `id: 7`. Changing the owner key needs a decision. |
| **I. Protections** | App Lock and Chat Lock missing, not activated. Passkeys blocked (relying-party domain). Biometrics blocked (no native app). Customer 2FA missing (staff TOTP exists). Recovery abuse controls exist. No customer new-device alert. Offline revocation learned on reconnect. Accessibility of security flows **not verified**. |

## 5. Pending visual decisions (founder)

1. **Q-009-R4 Identity Studio, 112 frames.** Visual approval pending: 25 templates, gallery, preview, HOWDI+ lock, apply/reset, role suggestions, onboarding hint, age-appropriate gallery, high contrast, fallback.
2. **Accessibility correction F1.** The high-contrast light accent `#1948C5` measures 6.99 against a 7:1 target on the page background. Either keep it on cards only or adopt `#1742B8` (7.74). Affects the R4 token table and Q-009-A.
3. **Commercial decisions.** Custom colours, multiple presets, extra effects, gradient and pattern backgrounds, and the proposed-free items (brightness/blur, accent suggestions, one saved style).
4. **Chats, channels, groups and shared-room wallpaper.** Separate review required.
5. **PWA manifest tagline and Atlas icon artwork,** when porting HOWDISHOP `dc5ee87`/`cb853df` to the SuperApp.
6. **12 template artworks** pending review: G4, K1, K2, K5, B1, B3, B5, C1, C3, C4, S2, S4.

## 6. Security blockers and decisions (Q-010 / founder)

1. **Independent security acceptance** of commits `9aa99e5`, `d161679`, `562ea41` and `ca8e976` before Q-010 can close.
2. **Integration merge decision (Q-007 HOLD).** R2, G12, the account-cache layer, DEP-010 and OTP-4 all sit on the unmerged line.
3. **Internal-ID exposure in `/api/teacher/portal`** (item 3). Fix needs authorization.
4. **KYC encryption at rest** and key management; **metadata stripping** policy; **retention periods** (they unblock final deletion and KYC purge).
5. **Draft owner key** (item 73): approve a non-internal owner, such as a handle-derived reference, so drafts work for real accounts.
6. **Per-account theme key** `howdi.look.v1:<owner>` (founder decision 6) and **Q-009-A storage contract approval.** Needed before items 40 and 42–49 can be built.
7. **App Lock, Chat Lock, passkeys (relying-party domain), biometrics (native app), customer 2FA, new-device alerts.** Each needs its own approval. **None were activated.**
8. **Legacy display table** `user_device_sessions` and its GET route remain. Decide on retirement.
9. **Accessibility pass** on security flows (screen reader, real device).

## 7. Restrictions observed

- No merge, deploy, hosting change or PR.
- No background upload, passkey, biometric, App Lock or new security contract activated.
- No new customization feature.
- Frozen baselines re-verified: Q-009-A 132/132 per-file checksums; R4 Set A+B fingerprint `469d586f…f270`.
- No trackers modified.
- Nothing unverified is marked complete.
