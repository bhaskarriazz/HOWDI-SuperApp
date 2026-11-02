# Q-009 / Q-010: findings recorded, not corrected (correction needs authorization)

All line numbers refer to HOWDI-SuperApp `ca8e976e57bfca26aa135bddb085bb95ae3ac27c` unless marked.

**None of these is fixed by the Q-010-R2 commits, and none is in their scope.** The correction scope has not been expanded.

---

## F1 · SECURITY: `/api/teacher/portal` returns internal identifiers to the customer

| | |
|---|---|
| ID | SEC-Q010-F1 |
| Severity | Medium: identifier disclosure; policy violation (AGENTS.md "Identity") |
| Status | **OPEN, recorded only** |
| Present on | `ca8e976`, integration `86a17a7`, **and `main` `5f3af8c`** (same code) |

**Evidence.**
- `backend/server.js:36456`: `GET /api/teacher/portal` (and the trailing-slash variant). It needs only a customer session (`getSessionUserFromRequest`), with no teacher gate in front of it.
- `backend/server.js:36465`: the response contains `user:{ id: user.id, …, howdi_id: user.howdi_id, master_id: user.master_id, … }`.
- The same response returns `teacher` from `SELECT tp.*, u.howdi_id, u.master_id, …`. That is the full `learning_teacher_profiles` row, including its internal keys, plus the account's HOWDI and master IDs.
- The customer app does not call this route (no reference in `apps/customer/src`). It is reachable by any signed-in account calling the API directly. It returns **the caller's own** identifiers, not another account's.

**Why it matters.** AGENTS.md says to never expose the internal HOWDI ID, database user ID, UUID, master ID or numeric user IDs in customer-facing API payloads. Stage 2B already removed these from login and profile (`server.js:34445`); this route was missed.

**Related observation (staff-facing, lower priority).** `GET /api/admin/learn-earn/teachers` (`server.js:36310`, query at `:36313`) selects `howdi_id`, `master_id` and `identity_uuid` for admins, and its 500 handler returns `detail: error.message`. It is behind the admin guard. Decide whether staff payloads follow the same rule.

**Smallest safe correction (awaiting authorization).** Use an explicit allow-list response for `/api/teacher/portal`:
- drop `id`, `howdi_id` and `master_id` from `user`;
- replace `tp.*` with the display fields the portal needs, or pass the row through the existing internal-key stripper;
- keep the status code and the rest of the shape.

Test: one Stage 2B check that the response contains no `id`, `*_id`, `howdi_id`, `master_id` or `identity_uuid` keys at any depth, and that the portal still answers 200 for an approved teacher. Estimate: one commit, about 10 source lines plus the test.

---

## F2 · DEFECT: Story and Vibe drafts are never kept for real accounts (missing `user.id` contract)

| | |
|---|---|
| ID | DEF-Q010-F2 |
| Severity | Functional defect with privacy design impact (fails closed; nothing leaks) |
| Status | **OPEN, recorded only.** Needs an identity-contract decision. |

**The contract mismatch.**
- **Draft ownership expects a client `user.id`.** `apps/customer/src/v8/connect/prompts.js:62` (`draftOwnerOf(user)`) returns `user.id` (string or number), else `null`. It is used by:
  - Vibe: `apps/customer/src/v8/connect/VibeCreateV2.jsx:62` (key `draft:v2:<owner>`, line 39);
  - Story: `apps/customer/src/v8/connect/ConnectHomeV2.jsx:381` passes `owner={draftOwnerOf(user)}` into `StoryCreateV2.jsx` (key `howdiStoryDraft:v2:<owner>`, `prompts.js:63`).
- **The identity layer deliberately never supplies `user.id`:**
  - password login: `backend/server.js:34445` ("no raw internal numeric user id in the response");
  - OTP signup: `backend/signup-flow.cjs:174` (no `id`);
  - profile hydration: `apps/customer/src/App.jsx:9542` ("Do not overwrite currentUser.id… never carried a raw id either").

**Effect.**
- For every real account, `draftOwnerOf(user)` is `null`, so no draft key exists and every read, write and delete is skipped.
- A failed Vibe upload shows "not kept" (`VibeCreateV2.jsx:131`, `setKept(key ? … : false)`), and story drafts are never saved.
- Zen R01 (after N3) shows the honest empty state.
- Nothing leaks: this fails **closed**.
- The browser tests pass only because their synthetic user has `id: 7` (`tests/zen-states.browser.mjs:19` and the two sibling files).

**Interaction with N3.**
- N3 cleanup is correct either way. It deletes id-keyed drafts when an id exists, and handle-keyed legacy drafts plus `draft:me` otherwise.
- Any new owner key must be added to `ACCOUNT_IDB_STORES` / `ACCOUNT_OWNER_STORAGE_KEYS` in `apps/customer/src/howdiAccountCache.js` in the same change.

**Decision needed (identity contract).** Which non-internal, account-stable owner may the client use?

| Option | Description | Trade-off |
|---|---|---|
| **A, recommended** | Lower-cased `@public_username`, already the cache owner (`howdiCacheOwner`) | Public identity, no new contract. Accounts without a handle (`signup-flow.cjs:174`, `public_username: null`) get no draft until they choose one; a handle change orphans the old draft, which N3 removes at the next release. |
| B | A server-issued opaque owner reference (an HMAC of the user id with a server secret) returned in login, OTP and profile | Stable across handle changes, but a new payload contract on three routes. Needs Q-010 approval. |

**Smallest safe correction for Option A (after decision).**
- `draftOwnerOf` returns the normalised handle.
- Key version bumped to `v3`: `draft:v3:<handle>`, `howdiStoryDraft:v3:<handle>`.
- The `v3` keys are added to the N3 release lists. `v2` keys stay in the release list so old data is removed.
- Fixtures updated to `public_username` ownership.

Tests: N3 idb-release cases for `v3`, the three browser tests, and one test that a user without a handle gets no draft. Estimate: one commit; about 6 source lines plus tests.

---

## F3 · DEFECT: appearance preferences are shared across accounts on a device

| | |
|---|---|
| ID | DEF-Q009-F3 |
| Severity | Low-sensitivity privacy and isolation defect; conflicts with founder decision 6 |
| Status | **OPEN, recorded only.** Owned by the Q-009 theme layer. Q-009 storage activation is **HOLD**. |

**Evidence.**
- `apps/customer/src/v8/V8System.jsx:9`: one device-wide key, `howdi.v8.prefs`, holding theme (light/dark/system), text size, reduced motion, high contrast, captions and language. It is written by `saveV8Prefs` (`:14`) from G12 (`zen/home/HomeSettings.jsx:70`), More (`zen/home/HomeMore.jsx:221`) and Quick settings (`zen/home/extra/quick.jsx:52`).
- It is read at boot, before sign-in, by `apps/customer/src/App.jsx:1837`.
- It is **not** in any `howdiAccountCache.js` list (0 references), so it is neither account-scoped nor released at sign-out, expiry, password change, account close or account switch.

**Effect.**
- Account A's appearance choices apply to Account B and to signed-out screens on the same device.
- No personal data is involved: the stored values are presentation settings only.
- This contradicts founder decision 6: an account-scoped look cache, cleared on sign-out, with HOWDI Standard when unauthenticated.

**Decision needed.** Which preferences are account-scoped and which stay device-level?

| Class | Fields | Rationale |
|---|---|---|
| Account-scoped (recommended) | `theme` (and, later, the Identity Studio look and personal background) | Founder decision 6 |
| Device-level (recommended) | `textScale`, `reducedMotion`, `highContrast`, `captions` | Accessibility needs of the person at the device, also before sign-in; never paywalled |
| Open | `language` | Account (follows the person) or device |

**Smallest safe correction (after decision; activation stays with Q-009 and is HOLD).**
- Move the account-scoped fields to `howdi.look.v1:<owner>`, with the handle as owner, matching F2 Option A.
- Read it only while signed in.
- Add the `howdi.look.` prefix to `RELEASE_ONLY_PREFIXES`.
- Accessibility fields stay in `howdi.v8.prefs`.
- Signed-out screens resolve the theme to Standard (OS light/dark) instead of the last account's choice.

Tests: an account-cache unit test for the prefix, an A→B switch test, and a signed-out-default test. Estimate: one commit; about 25 lines across `V8System.jsx`, `howdiAccountCache.js` and the three callers.

---

## Related open security items (from earlier audits, unchanged)

- KYC documents are not encrypted at rest. Image metadata (EXIF/GPS) is kept.
- Retention periods are absent, so final deletion and KYC purge are blocked.
- Worker verification has no revocation path (`works-v8-onboarding.cjs:183`).
- The legacy `user_device_sessions` register remains, together with `GET /api/security/sessions/me` and `POST /api/security/sessions` (register a row; no current client caller). Only the end route (`POST /api/security/sessions/:id/end`) answers 410 since N1.
- No customer new-device alert. App Lock, Chat Lock, customer passkeys and customer 2FA are not built. **None activated.**
