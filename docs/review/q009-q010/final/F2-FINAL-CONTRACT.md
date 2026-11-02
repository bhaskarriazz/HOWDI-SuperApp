# F2: `local_owner_ref`, final implementation-ready contract

**Status:**
- **Contract final for review. NOT IMPLEMENTED.** Implementation waits for D4c (provisioning) and D4b-final (rotation acceptance).
- This supersedes `F2-LOCAL-OWNER-REF-CONTRACT.md` (`420b7f5`) wherever they differ.

**Founder directions applied:**
- **D4 design:** a dedicated, opaque, non-reversible, account-scoped reference.
- **D4a:** missing key → fail closed.
- **D4b:** a 30-day previous-key transition, proposed for review.

Line references are to `ca8e976` (verified), where integration `86a17a7` is 9 lines lower in this region.

## 1. Secret: `HOWDI_LOCAL_OWNER_KEYS`

| Item | Contract |
|---|---|
| Format | `"<kid>:<base64url ≥32 random bytes>[,<kid>:<…>]"`. The first entry is **current**; any others are **previous**. `kid` is a positive integer, unique, never reused. |
| Generation | `openssl rand -base64 32` (or a KMS-generated data key), per environment. Development, staging and production keys are always different. |
| Storage | Environment or secret manager only (for example AWS Secrets Manager or SSM SecureString). **Never** committed, never in `.env` files in git, never sent to the browser, never logged. Parse errors log the reason only (`LOCAL_OWNER_KEYS_INVALID`), never the value. |
| Separation | Distinct from `HOWDI_CONNECT_REF_SECRET`, `HOWDI_OTP_SECRET`, session secrets and database credentials. Reusing any of them is a validation error. |
| Owner | **D4c (pending):** who provisions and rotates per environment, and the procedure. |

## 2. Derivation (server only)

```text
K[kid] = HKDF-SHA256(ikm = secret[kid], salt = "howdi", info = "howdi/local-owner-ref/" + kid, length = 32)   // cached per process
tag    = HMAC-SHA256(K[kid], "local-owner|v1|" + users.id)                                                // users.id: immutable BIGSERIAL
ref    = "lo" + kid + "." + base64url(tag[0..16])                                                         // 128-bit tag; e.g. lo1.3qv…(22 chars)
```

- **Not reversible.** It uses only an HMAC tag.
- **No linkage between accounts.** The input is the account's own id.
- **No old-to-new linkage visible to other accounts.** Previous refs are only ever returned to the same signed-in account (§5).
- **Domain separation.** It uses its own secret and its own HKDF `info`, distinct from the Connect K5E references (`server.js:9464`), which are reversible and shared.

## 3. Fail-closed behaviour (D4a)

| Condition | Behaviour |
|---|---|
| Variable unset, empty, unparsable, key <32 bytes, duplicate kid, or equal to another HOWDI secret | **Server starts.** The local-owner feature is **disabled**: `local_owner_ref` is **omitted** from every response, and a one-line boot warning `LOCAL_OWNER_KEYS_INVALID` (reason only) is logged. No public health route reports it (`/api/health` is public). An admin-only diagnostics flag is optional, a later choice. |
| Client receives no `local_owner_ref` | `draftOwnerOf()` returns `null`, so **no draft is read, written or kept** (today's behaviour). No fallback to handle, numeric id, client-generated id, device value, default secret or predictable value. |
| Production with the feature disabled | Login, OTP, signup, profile and every other authentication path are **unaffected**. Only draft ownership (and later the F3 local cache, §F3) refuse. |

**Why feature-level, not boot-blocking.**
- **Dependencies:** only Story and Vibe drafts (and the optional F3 offline cache) depend on the ref.
- **Security impact:** failing closed already removes all risk, so blocking boot would take down authentication for no security gain, which the founder asked to avoid.
- **Variant:** deployments that want a hard stop can set `HOWDI_LOCAL_OWNER_REQUIRED=1`, which turns an invalid key into a boot error. Proposed for production once provisioning (D4c) is in place.

## 4. Response schema (only to the account itself)

Add one field to the `user` object of these responses:

| Route | Handler (`86a17a7`) | Notes |
|---|---|---|
| `POST /api/auth/login` (password) | `server.js:34445` (user payload) | |
| `POST /api/auth/otp/verify` | `server.js:34614` | |
| `POST /api/auth/signup/complete` (password **and** passwordless) | `backend/signup-flow.cjs:173` | inject `deps.localOwnerRef(id)` |
| `GET /api/profile/me` | `server.js:34689` | hydration, merged by `App.jsx:9544` |
| `POST /api/auth/register` (legacy) | route `/api/auth/register` | only while the route exists |

```json
"user": { "...existing fields...": "…", "local_owner_ref": "lo2.3qvX…", "local_owner_ref_previous": ["lo1.Yy…"] }
```

- `local_owner_ref_previous` is present only during a rotation window (§5).
- **Never** included in Connect, public, search, admin or staff payloads, logs, analytics or error messages.
- No route accepts either field as input.

## 5. Rotation (D4b, proposed; 30 days not yet production-approved)

1. **Start.** Operations prepends a new key: `2:<new>,1:<old>`. Responses now carry `local_owner_ref` = `lo2.…` and `local_owner_ref_previous` = refs for every previous kid still configured.
2. **Client move, on each sign-in or profile load.** For each previous ref `p`:
   - move `draft:v3:p` → `draft:v3:<current>` and `howdiStoryDraft:v3:p` → `howdiStoryDraft:v3:<current>` (and the F3 offline cache, if enabled);
   - only when the stored record's `owner === p` **and** `p` was delivered in this same authenticated response;
   - re-stamp `owner`, delete the old key;
   - this is idempotent; a record already at `current` wins.
3. **Grace end (proposed 30 days after the start).** Operations removes `1:<old>`. Previous refs stop being sent. Unmoved records under old refs are never read again. N3 release and the clear-local-data option delete them.
4. **Explicit behaviour after grace.** An old ref is meaningless: no server state, no lookup. The client can never adopt it, because adoption requires the server to deliver it in the same response.
5. **Compromise or revocation.** Rotate immediately with **zero grace**: no previous refs are sent, and all local drafts become unreadable and are cleaned at the next release.
   - **Impact of a leaked key:** someone who also knows internal user ids could compute refs. Refs only name local storage; they grant no server access and are not accepted as input.
   - **Audit:** record the rotation in the security audit log, with kid only.

## 6. Client storage and cleanup

- **Valid ref:** `draftOwnerOf(user)` accepts only `^lo[1-9][0-9]*\.[A-Za-z0-9_-]{22}$`.
- **Keys:** `draft:v3:<ref>` (IndexedDB `howdi-vibe-drafts/drafts`) and `howdiStoryDraft:v3:<ref>` (localStorage). Records carry `owner`; a read requires `owner === activeRef`.
- **N3 release lists** (`howdiAccountCache.js`) gain the v3 keys, derived from the departing profile's `local_owner_ref` and `local_owner_ref_previous`.
- **Old keys:** v2 (`draft:v2:*`) and v1 (`draft:<handle>`, `draft:me`) are cleanup-only.
- **Migration:** none. No real account ever had a v2 draft (no `user.id` in any payload).

## 7. Multi-device and account switching

- The same account on two devices gets the same ref (deterministic), so each device keeps its own local drafts under the same name. Drafts never sync; they're device-local by design.
- **Switching A→B:** release A (removes A's v3 keys plus previous refs), then claim B. B's ref differs, so A's drafts can never be read under B.
- **Replay:** pasting another account's ref into local storage gives nothing, because reads need the ref delivered by the server for the current session.

## 8. Tests (exact authentication contract; realistic payloads only)

| # | Test | Layer |
|---|---|---|
| T1 | Password login, OTP verify, password signup, passwordless signup and profile all return the same `lo<kid>.` ref for one account; with no `id`/`user_id` | Stage 2B |
| T2 | Two accounts get different refs; the ref ≠ the account's Connect reference | Stage 2B |
| T3 | Ref unchanged after a handle change and across two sessions | Stage 2B |
| T4 | Invalid or missing key (each §3 case) omits the field and logs no secret; login and OTP still work | Stage 2B (boot with bad env) |
| T5 | `HOWDI_LOCAL_OWNER_REQUIRED=1` with a bad key blocks boot | Stage 2B |
| T6 | Rotation: keyring `2:,1:` returns current plus previous; after removing `1:` previous disappears (expired transition) | Stage 2B |
| T7 | Wrong key (different secret) yields a different ref; the old local draft is not readable | Customer unit |
| T8 | Client moves only records whose `owner` equals a previous ref delivered in the same response; refuses a forged previous ref (replay) | Customer unit |
| T9 | Account switch A→B releases A's v3 and previous keys only; B's untouched | Customer unit (extends `q010r2-account-idb-release`) |
| T10 | Browser: signup → failed Vibe upload → draft kept (fixture user **without `id`**) → sign out → draft gone | Browser |

## 9. Unresolved choices

| # | Decision |
|---|---|
| D4c | Key provisioning owner and environment procedure |
| D4b-final | Security acceptance of the 30-day window (or another length) |
| D4e | Whether production sets `HOWDI_LOCAL_OWNER_REQUIRED=1` (hard stop) after provisioning |
