# VIBE-SEC-01 delivery contract

## Browser integration for Antigravity

Use the existing Customer Bearer through an authenticated fetch. Resolve a local Vibe media path against the **configured HOWDI API origin** and require an exact origin and a valid `/media/vibes/<folder>/<file>` path before attaching the credential. Strip query and fragment from stored media references. Reject redirects and use `credentials: "omit"` and `cache: "no-store"`. Send the header only to the configured API, never to a URL supplied by a creator or third-party origin. Cross-origin access requires that the exact application origin be listed in `HOWDI_ALLOWED_ORIGINS`.

For the existing local upload cap of 35 MiB, fetch the full asset on demand and give the active player an in-memory object URL. A full response must be 200, have a supported video or image MIME type, and remain within the bound (check declared length, enforce it while reading the body). Do not load or retain the full feed at once. The browser can seek within the complete local Blob as supported by its codec. Each backend byte request, including HEAD and explicit Range requests from an authenticated client, repeats authorization. Native direct video source requests cannot set the existing Bearer header. This proposal does not introduce sessions in cookies, signed links or a change to CSRF policy.

Bind the fetch and object URL to the existing account and session epoch. On logout, revocation, account switch, route change or unmount, abort unsettled downloads, detach the source and revoke the object URL; discard any result tied to an earlier session. Keep the same behavior for private thumbnails, covers and draft previews. Use the locally selected File before the upload is bound to a persisted draft. The byte route refuses unbound uploads because the file alone cannot distinguish an upload in progress from a removed asset. Bytes already delivered to an authorized viewer cannot be recalled; backend checks apply to subsequent requests. A copied protected HTTP URL carries no credential. Keep neither media bytes nor object URLs in shared persistent caches or service-worker storage.

| Request | Outcome |
| --- | --- |
| Authorized GET or HEAD | 200 with Content-Length and media MIME. HEAD has no body. |
| Authorized single satisfiable range | 206 with Content-Range and exact byte length. |
| Authorized invalid or unsatisfiable range | 416 with `Content-Range: bytes */<length>`. |
| Absent or inaccessible object, including rejected presented session | 404 MEDIA_NOT_FOUND. |
| Session or authorization lookup unavailable | 503 MEDIA_AUTHORIZATION_UNAVAILABLE. |
| Approved OPTIONS | 204 for GET/HEAD and only Authorization/Range request headers. |

Deliberately public, live, clear media remains guest-readable. Private media is owner-only. Followers media checks the current relationship and bilateral blocks on every request. For local assets with multiple Vibe bindings, all matching bindings must permit access. As age eligibility has no verified end-to-end contract here, age-restricted files are refused. The checked-in Vibe schema has a publication timestamp and deletion and moderation states. It does not define automatic timed expiry; the non-published `expired` status is refused. A future timed expiry policy needs an approved schema and lifecycle. External video, CDN and object-storage assets are outside the local byte handler and need separate origin/storage evidence before protected rollout. Check that proxies never map the storage directory directly or cache protected responses. Codec compatibility must be demonstrated with real encoded fixtures, including MP4/WebM as supported by the target browser.

## Disposable evidence for the operator

The existing protected owner connection resolves to persistent `howdi_b0_preview`. Supply a separately authorized disposable database, OID, and restricted connection. The runner requires:

- Explicit non-production `NODE_ENV`, `HOWDI_PREVIEW_SANDBOX=1`, `HOWDI_V8_CUSTOMER_PREVIEW=1` and an exact `HOWDI_PREVIEW_DB_ALLOWLIST` entry.
- `HOWDI_VIBE_ACCEPTANCE_DB`, `HOWDI_VIBE_ACCEPTANCE_DB_OID`, and protected `HOWDI_VIBE_ACCEPTANCE_DATABASE_URL` for `howdi_b0_runtime` on `127.0.0.1:55433`. Database owner is `howdi_b0_dba`. The catalog probe needs permission to read cluster identity and check the listed table privileges. A denied or unavailable check stops the run. Keep secrets in the approved protected mechanism.
- `HOWDI_VIBE_ACCEPTANCE_ORIGIN` for a separately mounted loopback backend, tied by an operator receipt to that same database, the reviewed commit and a synthetic media directory. Existing 5050 and 5051 services are excluded. Confirm that its boot mode cannot initialize schemas and use `HOWDI_SESSION_TOKEN_MODE=hash_only`.
- `HOWDI_VIBE_ACCEPTANCE_FIXTURES`, a JSON object whose keys are `private`, `followers`, `blocked`, `deleted`, `draft`. Values are distinct local media paths without query strings. The eligible follower follows the creator of the second item; the third item belongs to a different creator with a block in effect. Provide a valid encoded fixture with at least two bytes for each eligible play.
- Protected `HOWDI_VIBE_ACCEPTANCE_SESSIONS` with keys `owner`, `follower`, `stranger`, `revoked`. Use native synthetic login sessions with three distinct active account identities. Revoke a second session of the owner through the normal supported session path before running. The proof expects one persisted Vibe per file, a deleted row (soft deletion) and a persisted draft. Do not print the input.

From the repository root, run `node backend/tests/vibe-media-disposable-acceptance.cjs`. This runner verifies database identity and the supplied synthetic session, audience and object states in a read-only transaction, rolls it back, then probes HTTP. Only token hashes are passed to the database query. The operator receipt attests that the separately started backend uses the same database. It reports case names and status only. Operator-approved fixture setup and cleanup are separate. Browser acceptance also needs native A/B switch, logout while loading, foreground seek, revoked session, unfollow and block transitions, and safe retry after a 503. The operator should verify that the negative fixtures still have bytes in the isolated media directory. A previous authorized download is not proof of current access. No disposable test or browser acceptance was executed for this change.

## Preview coordination

The general preview gate requires exact DB allowlisting and explicit non-production mode. Works, Customer/Learn and Rides have dedicated feature switches. Active Days and Today Preferences also require their own opt-ins. Signed-out account routes retain their session response. Protected persistent and preserved Wave 5 test databases stay excluded. For any integration, reconcile the isolated `backend/server.js` diff against the current serving source and the pre-existing local edits before testing the combined tree.
