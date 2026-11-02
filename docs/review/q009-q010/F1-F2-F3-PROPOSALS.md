# F1 / F2 / F3: exact implementation proposals (PLANNING ONLY, not implemented)

**Status:** proposals only. Nothing here is implemented, and nothing is authorized until the matching founder decision is approved.

**Shared assumptions:**
- Line numbers refer to HOWDI-SuperApp `ca8e976e57bfca26aa135bddb085bb95ae3ac27c`.
- Each proposal is one isolated branch from `ca8e976` (or the base chosen by D2), one commit, and a regression test that fails first.
- No merge or deploy.
- Q-009 storage, Q-007, KYC migration and financial activation stay on HOLD.

---

## F1: `/api/teacher/portal` customer response contract

### Facts (re-verified 02 Nov)

- **Route:** `backend/server.js:36456–36467`. It needs only a customer session (`getSessionUserFromRequest`), with no teacher gate.
- **`user` object returns** `id`, `howdi_id`, `master_id`, `email`, `phone` and `account_status` (`:36465`).
- **`teacher` returns `tp.*`** joined with `howdi_id`, `master_id`, `full_name`, `email`, `phone` (`:36459`). That is the whole `learning_teacher_profiles` row, including:
  - internal keys: `id` (UUID), `user_id`;
  - staff-internal fields: `admin_note`, `approved_by`;
  - KYC and financial references: `kyc_reference`, `payout_method`, `payout_reference`.
- **`courses` returns** `c.id`, the internal course UUID (`:36461`).
- **Consumers:** none. No reference in `apps/*` or the root `App.jsx` on integration `86a17a7` or `main` `5f3af8c`. The route is present on `main` too.

**Severity:** Medium. This revises the earlier record: beyond identifiers, the response exposes staff notes, the approving staff identity and KYC/payout references to the account holder.

### Proposed public contract (allow-list; same status codes, same top-level keys)

```text
200 { status:"success",
      user:    { full_name, public_username|null, account_status },
      teacher: null | { teacher_code, display_name, headline, bio, languages, skills, specializations,
                        experience_years, city, state, teaching_modes, profile_photo_url,
                        application_status, verification_status, kyc_status, payout_status,
                        rejection_reason, submitted_at, approved_at, has_demo_video },
      modes:   [ { code, name, description, requires_teacher, sort_order } ],      // unchanged
      courses: [ { title, level, language, publish_status, assignment_role, status } ], // c.id removed
      nav, release }                                                               // unchanged
```

**Removed:** `id`, `user_id`, `howdi_id`, `master_id`, `identity_uuid`, `email`, `phone` (already known to the client from sign-in), `admin_note`, `approved_by`, `kyc_reference`, `kyc_submitted_at`, `payout_method`, `payout_reference`, `payout_submitted_at`, `demo_video_url` (replaced by `has_demo_video`), and course `id`.

If a future teacher UI needs to open a course, add the existing public course key (the `CRS-…` reference used by Learn V8), never the UUID.

**Change size:** one handler, about 15 lines. Replace `tp.*` with an explicit column list and build `user`/`teacher` objects from it. No schema change.

**Test (Stage 2B suite 11):**
- **(a) no internal keys:** the response for a signed-in approved teacher contains no `id`, `*_id`, `*_uuid`, `howdi_id`, `master_id`, `admin_note`, `approved_by`, `kyc_reference`, `payout_*` keys at any depth;
- **(b) same caller still served:** 200 with `teacher.teacher_code`;
- **(c) no teacher profile:** a non-teacher gets `teacher:null` and `courses:[]`;
- **(d) signed out:** 401 unchanged.

Fails first on `ca8e976`.

**Staff route, recorded separately (needs its own decision D3b):**
- `GET /api/admin/learn-earn/teachers` (`server.js:36310`, query `:36313`) returns `howdi_id`, `master_id` and `identity_uuid` to admins.
- Its 500 handler returns `detail: error.message` (`:36321`).
- It is behind the admin guard. Proposal, if approved: drop `identity_uuid` and `master_id` unless a staff screen uses them, and remove `detail` from the 500 response.
- Not part of F1.

---

## F2: durable opaque account-scoped draft owner

### Facts

- Drafts are keyed by `draftOwnerOf(user)` = `user.id` (`apps/customer/src/v8/connect/prompts.js:62`).
- **Vibe:** `VibeCreateV2.jsx:62`, key `draft:v2:<owner>` (`:39`).
- **Story:** `ConnectHomeV2.jsx:381` passes `owner` to `StoryCreateV2.jsx`, key `howdiStoryDraft:v2:<owner>` (`prompts.js:63`).
- **Every customer user payload omits `id` by design:**

| Path | Payload | Has `id`? |
|---|---|---|
| Password login | `server.js:34448` | no |
| OTP sign-in / verify | `server.js:34614` | no |
| Signup complete, password **and** passwordless | `backend/signup-flow.cjs:173` | no (and `public_username: null`) |
| Session hydration | `GET /api/profile/me`, `server.js:34689`; merged into `currentUser` at `App.jsx:9544` | no |
| Account switch | sign-out (release) then any of the above | no |

- **Result:** no draft key exists for real accounts. They fail closed, and nothing leaks.

### Proposed contract: `local_owner_ref`

- **What it is:** one server-derived reference per account. It is purpose-bound, non-reversible and stable across handle changes.
- **Derivation:** `base64url(HMAC-SHA256(Kd, "howdi-local-owner:v1|" + user.id)).slice(0, 22)`, where `Kd = SHA-256("howdi-local-owner-key-v1|" + HOWDI_CONNECT_REF_SECRET)`.
  - It reuses the existing production-required secret behind `k5eRefKey()` (`server.js:9464`) with a separate domain label.
  - The K5E references are reversible and shared with other members; this one is neither.
- **Exposure:** returned only to the account itself, as `user.local_owner_ref`, in the four payloads above (login, OTP verify, signup complete, profile GET). It is never written by the client, never accepted as input, and never shown in UI.
- **Why not the handle:** handles change and may be null after signup.
- **Why not `user.id`:** it is an internal ID, forbidden by AGENTS.md.
- **Lifetime:**
  - Stable for the account's life.
  - Rotating the secret orphans local drafts; N3 release removes them.
  - Account deletion makes the reference meaningless; the next release removes local data.

### Client changes

1. `draftOwnerOf(user)` returns `user.local_owner_ref` when it matches `^[A-Za-z0-9_-]{22}$`, else `null` (still fail closed).
2. Keys move to v3: `draft:v3:<ref>` and `howdiStoryDraft:v3:<ref>`. v2 records are never read.
3. `howdiAccountCache.js`:
   - `departingOwner` reads `u.local_owner_ref` instead of `u.id`;
   - `ACCOUNT_IDB_STORES` and `ACCOUNT_OWNER_STORAGE_KEYS` add the v3 keys and keep v2 and legacy keys for cleanup.
4. Fixtures: the browser tests seed `local_owner_ref` instead of `id: 7`.

**Change size:**
- server: one helper plus four payload fields;
- client: about 10 lines;
- no schema change.

**Tests:**
- **(a)** Stage 2B: each of the four paths returns a 22-character `local_owner_ref`. It is identical across password login, OTP login and profile for the same account, different between accounts, and contains no `id`.
- **(b)** The handle can change while the reference stays the same.
- **(c)** Customer unit: v3 keys are released for the departing account only (extend `q010r2-account-idb-release`); a user without a reference gets no draft.
- **(d)** Browser: R01 shows the kept draft.
- **(e)** A real-account flow: sign up passwordless → draft kept → sign out → draft removed.

**Decision needed (D4):** approve `local_owner_ref` as a new customer payload field. It's an identity-contract change owned by Q-010.

---

## F3: account-scoped personal customization, device-level accessibility

### Facts

| Data | Key | Scope today | Released at sign-out? | Evidence |
|---|---|---|---|---|
| Theme (light/dark/system) | `howdi.v8.prefs` → `theme` | device | no | `V8System.jsx:9–14`; read before sign-in `App.jsx:1837` |
| Text size, reduced motion, high contrast, captions | `howdi.v8.prefs` | device | no | same |
| Language | `howdi.v8.prefs` → `language` | device | no | same |
| Dock order (Spark fixed) | `howdi:dock:v2` | device | no | `components/howdiDockItems.js:1–44` (**new in this review**) |
| Home section layout (G10) | `howdi.zen.homeLayout` | device | no | `zen/home/HomeSettings.jsx:13`, `homeShared.jsx:35` (**new**) |
| Interests | `howdiInterestPref` | device, released | **yes** | `howdiAccountCache.js` |

**Effect:** account A's theme, dock order and home layout follow account B on the same device, and theme also shows on signed-out screens. No personal data is involved, but it contradicts the account-scoping direction.

### Proposal (direction from issue #67: theme per account; accessibility per device; preserve returning users' preferences; no cross-account leakage; language pending)

1. **Account look store:** `howdi.look.v1:<local_owner_ref>` holds `{ v:1, theme, dock, homeLayout, at }`.
   - It uses the same F2 reference, so **F3 depends on D4**.
   - Read and applied **only** while signed in, and only when the stored reference equals the active account's reference. That re-binding check runs on every read and write, as the Shop bag pattern already does.
2. **Device store:** `howdi.v8.prefs` keeps only `textScale`, `reducedMotion`, `highContrast`, `captions`, plus `language` until D5 decides. Accessibility applies before sign-in and is never paywalled.
3. **Signed out:** theme resolves to the OS preference (HOWDI Standard). The dock and home layout use defaults (Spark fixed at the centre). Accessibility applies.
4. **Preserve returning users' preferences without leakage:**
   - On sign-out the look record is **kept** on the device, keyed by an opaque reference and holding no personal data. It is not applied to anyone else.
   - It is deleted on account close, on an explicit "Remove my preferences from this device", and when its age passes N days (N to be decided).
   - **Conflict to resolve:** founder decision 6 (R2) said "account-scoped cache, cleared on sign-out". Issue #67 now says to preserve preferences on sign-out. **Decision D5 must pick one.** This proposal implements whichever is chosen with a single flag in the release list.
5. **One-time migration** (no leakage):
   - On the first sign-in after release, copy `theme`, dock and home layout from the device stores into the look store **only if** `howdiCacheOwner` equals the signing-in handle, meaning the same account used the device last. Otherwise start from defaults.
   - Then remove `theme` from `howdi.v8.prefs` and stop writing `howdi:dock:v2` and `howdi.zen.homeLayout`.
6. **Writers:** G12 (`HomeSettings.jsx:70`), More (`HomeMore.jsx:221`), Quick (`extra/quick.jsx:52`), the dock editor and G10 write theme, dock and layout through a new `lookStore` (`get/set` bound to the active reference), and accessibility through `saveV8Prefs`.

**Change size:** a `lookStore` of about 40 lines, five call sites, plus release-list wiring. No schema or backend change; server sync is a later, separate approval.

**Tests:**
- **(a)** A sets dark and a custom dock → sign out → B signs in: B sees system theme and the default dock, with Spark centred.
- **(b)** A signs back in: A's preferences return (if "preserve" is chosen) or are defaults (if "clear" is chosen).
- **(c)** The signed-out screen never shows A's theme.
- **(d)** Accessibility text size persists across sign-out and accounts.
- **(e)** Migration copies only for the same last account.
- **(f)** Dock validation (6 slots, Spark at index 2) still enforced.

**Decisions needed:**
- **D5:** scoping, the preserve-vs-clear conflict, retention N days, language placement.
- **D4:** prerequisite (owner reference).
- **Activation:** follows Q-009 storage HOLD release, because Identity Studio themes and backgrounds will use the same look store.
