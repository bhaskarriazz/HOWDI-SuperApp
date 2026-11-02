# Privacy and account-lifecycle evidence (author evidence; independent acceptance pending)

All references are to HOWDI-SuperApp `ca8e976` unless marked. "Test" names the test that proves the row.

**Scope note:** the account-cache and lifecycle layer exists only on the unmerged integration line.

| Stage | Server behaviour | Device behaviour | Test |
|---|---|---|---|
| Sign-up (password or passwordless, OTP-first) | `backend/signup-flow.cjs` (DEP-010, integration only); no `id` in the response (`:173`) | `claimAccountCaches(handle)` (`App.jsx:9833`) | Stage 2B 01 (OTP enumeration/concurrency) |
| Sign-in (password, OTP) | session row in `user_sessions`; `LOGIN_SUCCESS` security event (`server.js:34430`, `:34606`); no `id` in the response (`:34445`) | claim; a different previous owner triggers the account-switch release | Stage 2B 07; `q010r2-account-idb-release` (switch) |
| Session restore | `GET /api/profile/me` revalidates; 401/403 → expiry path | `App.jsx:93` (boot claim), `:9531` | `connect-auth-lifecycle` 21/21 |
| Sign out (this device) | `/api/auth/logout` revokes the token | release **before** clearing the profile (`App.jsx:11296`) | `q010r2-account-idb-release`; persona `sessions.cjs` |
| Sign out another device | `/api/auth/sessions/revoke {ref}` → that token gets 401; `SESSION_REVOKED` event | legacy screen now uses this (N1) | Stage 2B 09 (17/17) |
| Session expiry / missing token | 401 on the next request | release, then clear (`App.jsx:9522`, `:9555`) | `q010r2-account-idb-release` (ordering) |
| Password change | every session revoked | release, wait ≤1.5 s, reload (`changePassword.jsx:27`) | persona `sessions.cjs` C4; idb-release |
| Password reset (forgot) | no account-existence oracle; cooldown and re-auth limits; all sessions revoked (`password-reset.cjs:5`, `:58–59`) | — | persona `password-reset.cjs` |
| Deactivate / delete | 30-day cancellation window; sessions revoked (`account-lifecycle.cjs`) | release, wait, reload (`accountClose.jsx:61`) | persona `account-lifecycle.cjs` |
| Final deletion | **BLOCKED**: `retention_policies` has no periods | — | — |
| KYC documents | private stores only, 0600/0700; admin-only reads, audited | — | Stage 2B 10 (21/21), unit tests |
| KYC retention / encryption / EXIF | **not implemented**: decisions D7–D9 | — | — |

**Shared-device privacy coverage:**
- **Released for the departing account:**
  - localStorage account keys and prefixes;
  - the Shop bag;
  - IndexedDB Vibe drafts;
  - story drafts.
- **Not released** (F3, recorded): `howdi.v8.prefs` theme, `howdi:dock:v2`, `howdi.zen.homeLayout`.
- **Drafts:** do not exist for real accounts until F2 is decided.
