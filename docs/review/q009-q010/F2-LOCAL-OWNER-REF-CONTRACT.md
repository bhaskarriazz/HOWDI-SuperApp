# F2: `local_owner_ref` contract (derivation, rotation, migration)

**Founder D4:** approved design direction. **This document:** the precise contract required before any code. **Status:** not implemented, and implementation is not yet authorized.

Line references are to HOWDI-SuperApp `ca8e976` unless marked.

## 1. Purpose and non-goals

- **Purpose:** a durable, non-reversible, opaque, account-scoped identifier. The client uses it **only** to name its own local storage (drafts now; the F3 look store later).
- **It is not an authentication credential.** No server route accepts it as input, so it cannot be used to read or change anything server-side.
- **It replaces** the unusable `user.id` (`apps/customer/src/v8/connect/prompts.js:62`). It does not replace `@public_username` as the public identity.

## 2. Derivation

```text
input  : users.id                        (immutable BIGSERIAL primary key; never leaves the server)
secret : HOWDI_LOCAL_OWNER_KEYS          ("<v>:<base64 ≥32 bytes>[,<v>:<base64>…]", first entry = current)
key    : K_v = HKDF-SHA256(ikm = secret_v, salt = "howdi", info = "howdi/local-owner-ref/v" + v, L = 32)
value  : tag = HMAC-SHA256(K_v, "local-owner|" + users.id)
ref    : "lo" + v + "." + base64url(tag[0..16])      e.g. lo1.Q2xv…   (version prefix + 128-bit tag, 22 chars)
```

| Property | How it is met |
|---|---|
| Never exposes the numeric id | HMAC output only; the id is never in the string |
| Non-reversible | HMAC-SHA256 with a server secret; recovering the id needs the key |
| Domain-separated from Connect references | **Separate secret** (`HOWDI_LOCAL_OWNER_KEYS`, not `HOWDI_CONNECT_REF_SECRET`) **and** a separate HKDF `info` label. Connect's K5E references (`server.js:9464`) are reversible and shared with other members; this one is neither. |
| Not dependent on the public username | Input is `users.id`; handle changes don't affect it |
| Stable across sessions and devices | Deterministic for a given key version |
| Isolated between accounts | Distinct input, 128-bit tag (collision probability negligible) |
| No secret in the browser | Only the derived ref reaches the client; the secret and derived keys stay on the server |

**Boot rule (fail closed).** In production a missing or short (<32 bytes) `HOWDI_LOCAL_OWNER_KEYS`:
- **Option A (recommended):** omits the field. Drafts stay disabled, which is the current behaviour.
- **Option B:** blocks boot.

Development uses a fixed development-only key, matching the `k5eRefKey` convention. **Decision D4a:** choose A or B.

## 3. Where it is returned (only to the account itself)

Add `local_owner_ref` to the `user` object of:

| Path | Handler | Notes |
|---|---|---|
| Password sign-in `POST /api/auth/login` | `server.js:34448` | |
| OTP sign-in `POST /api/auth/otp/verify` | `server.js:34614` | |
| Signup complete `POST /api/auth/signup/complete` (password **and** passwordless) | `signup-flow.cjs:173` | Inject a `deps.localOwnerRef(id)` helper |
| Profile hydration `GET /api/profile/me` | `server.js:34689` | Merged into `currentUser` by `App.jsx:9544` |
| Legacy register `POST /api/auth/register` | `server.js:33578` | Only if still reachable; same field |

- **Never** in Connect, public profile, search, admin or staff payloads.
- **Never** logged.
- **Account switch:** each sign-in returns the incoming account's ref. The client replaces `howdiUser`, so the ref follows the active account.

## 4. Client contract

- `draftOwnerOf(user)` returns `user.local_owner_ref` only if it matches `^lo[0-9]+\.[A-Za-z0-9_-]{22}$`, else `null` (fail closed, as today).
- **Keys:** `draft:v3:<ref>` (IndexedDB `howdi-vibe-drafts/drafts`) and `howdiStoryDraft:v3:<ref>` (localStorage). Each record stores `owner: <ref>` and is returned only when `owner === <active ref>`.
- **Release (N3 mechanism, `howdiAccountCache.js`):**
  - `departingOwner` reads `u.local_owner_ref`;
  - the release lists add the v3 keys;
  - v2 (`draft:v2:<id>`) and legacy v1 (`draft:<handle>`, `draft:me`) keys stay in the list for cleanup only.

## 5. Rotation

1. **Add a key:** prepend `2:<new>` to `HOWDI_LOCAL_OWNER_KEYS` (now `2:…,1:…`). Responses carry `local_owner_ref` (v2) plus `local_owner_ref_previous: ["lo1.…"]` for the grace window.
2. **Client, on sign-in:** for each previous ref, move its own records (`draft:v3:<prev>` → `draft:v3:<current>`, story likewise, F3 look record likewise) only if `record.owner === prev`. Then delete the old keys. The move is idempotent.
3. **Retire:** after the grace window (proposed 30 days, **decision D4b**), remove `1:…` and stop sending `local_owner_ref_previous`. Anything not moved is orphaned; N3 release and the explicit clear-local-data option remove it.
4. **Compromise:** rotate immediately with a short or zero grace window. Impact of a leaked key is limited: an attacker who also knows internal user ids could compute refs, which only name local storage and grant nothing server-side.

## 6. Migration

- **Server:** no schema change. The ref is computed, not stored, so nothing to backfill or purge on deletion.
- **Client:**
  - v2 id-keyed drafts never existed for real accounts (no `id` in any payload), so there is nothing to migrate.
  - Legacy v1 (`draft:<handle>`, `draft:me`) is not migrated, only deleted at the next release (already in N3).
  - v3 starts empty.
- **Identity merges** (`identity-core.cjs` duplicate-person links): out of scope. A merged account keeps the surviving `users.id`'s ref.

## 7. Tests required before acceptance (realistic payloads only; no fixture `user.id`)

1. **Stage 2B, new suite:**
   - each of password login, OTP verify, passwordless signup, password signup and profile returns a matching `lo1.` ref;
   - the ref is identical across those paths and across two sessions or devices for the same account;
   - it differs between two accounts;
   - the response has no `id`;
   - the ref ≠ the account's Connect K5E reference;
   - the ref is unchanged after a handle change;
   - with a rotated keyring, `local_owner_ref_previous` contains the old ref.
2. **Customer unit:**
   - `draftOwnerOf` with captured real response objects;
   - v3 release for the departing account only (extending `q010r2-account-idb-release`);
   - previous-ref move happens only for owned records;
   - no ref → no draft.
3. **Browser:** fixtures use a `local_owner_ref` user **without `id`**; R01 shows the kept draft. Also a real signup → failed upload → draft kept → sign out → draft gone flow.

## 8. Decisions needed

| # | Decision |
|---|---|
| D4a | Missing key in production: omit the field (recommended) or block boot |
| D4b | Rotation grace window (proposed 30 days) |
| D4c | Provisioning `HOWDI_LOCAL_OWNER_KEYS` in each environment (operations; never committed) |
