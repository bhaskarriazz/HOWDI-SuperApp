# VIBE-SEC-01 delivery contract

## Browser integration for Antigravity

### Authorize the download

Use the existing Customer Bearer with `fetch` and attach it only after validating the destination. Accept a root-relative local media reference or an absolute reference whose origin exactly matches the **configured HOWDI API origin**, including scheme and port. Use HTTPS except for approved loopback verification. Reject protocol-relative references, embedded URL credentials, backslashes, and traversal or percent escapes in the raw path. Require exactly `/media/vibes/<folder>/<file>`, with a 1–60 character folder matching `[A-Za-z0-9_-]+` and a 1–150 character file matching `[A-Za-z0-9._-]+`, excluding `.` and `..`. Strip query and fragment and build the request URL from the validated path and configured origin. The UI must never attach a Customer credential to an arbitrary media URL.

Request a full `GET` with the active session's `Authorization: Bearer …`, `redirect: "error"`, `credentials: "omit"`, `cache: "no-store"`, and an `AbortSignal` for this load. Cross-origin fetch requires the exact application origin in `HOWDI_ALLOWED_ORIGINS`. Native HTTP video sources cannot set the Bearer header. Each network request, including an explicit `HEAD` or `Range` request used for verification, repeats backend authorization.

### Play and seek

1. Start on deliberate play or selection of one active Vibe. Present loading and disable seeking until the player reports media metadata and a seekable range. The upload cap is 35 MiB (36,700,160 bytes). Keep at most one full protected playback asset in memory and avoid preloading the feed.
2. Require a full `200` response with a MIME type appropriate for the intended element. The local video types are `video/mp4`, `video/webm`, and `video/quicktime`, subject to browser decoder support. Local image previews use JPEG, PNG, or WebP. Validate a positive `Content-Length` no greater than the cap, then count bytes as they are read. Abort if the stream exceeds that cap or the declared size. Reject an empty, incomplete, or unexpected partial response. Release temporary chunks after creating the Blob.
3. Once the complete body and current session are confirmed, create a Blob using the validated MIME type, then attach its object URL to the active player. Native seeking runs within the completed local Blob and does not require another authenticated network request. Enable seek only when the browser reports a seekable range, and keep the requested time within it. Full buffering delays playback on slow connections. A `canPlayType` result is a hint, and decoder or media-element failure is a distinct unavailable state. Both full playback and actual forward/backward seeking require browser evidence.
4. On transport failure or an HTTP `503`, offer retry only while the media selection and session remain current. A retry starts a fresh authorized request. On `404 MEDIA_NOT_FOUND`, show the same unavailable state for missing media, access denial, or a rejected token. Keep session handling in the existing Customer auth flow. A browser can hide a rejected CORS preflight behind a generic fetch error. Never retry protected playback as a guest, with a direct HTTP media source, or through an unapproved origin.

### Isolate the active session

Key the load and player state by the existing account boundary, session epoch and selected media. A new session epoch includes reauthentication as the same account. On every asynchronous completion and immediately before attaching an object URL, confirm the key remains active. A stale completion must discard its chunks or revoke any URL it created before it can change playback or error state. Render the source only while its recorded key equals the active key, so the old source disappears synchronously on a switch.

On logout, observed session revocation or access change, account switch, media replacement, route change or unmount, first invalidate the old load, then abort the request, pause and detach the player source, call `load()` to clear buffered playback, and revoke the detached object URL. Drop pending state, chunks and references. Revalidation after an account or authorization change uses a fresh request with the current session. Backend authorization changes apply to subsequent byte requests. Already delivered bytes cannot be recalled, and a local seek does not contact the server. Browser acceptance must distinguish the app clearing a source after an observed change from the server rejecting later requests after revocation.

Apply the same boundary and disposal rules to protected thumbnails, covers and draft previews. Before an upload is bound to a persisted draft, preview the locally selected File under the same account boundary. A copied protected HTTP URL carries no credential. Keep media bytes and object URLs out of persistent caches, service-worker storage, links, and telemetry.

| Request | Outcome |
| --- | --- |
| Authorized GET or HEAD | 200 with Content-Length and media MIME. HEAD has no body. |
| Authorized single satisfiable range | 206 with Content-Range and exact byte length. |
| Authorized invalid or unsatisfiable range | 416 with `Content-Range: bytes */<length>`. |
| Absent or inaccessible object, including rejected presented session | 404 MEDIA_NOT_FOUND. |
| Session or authorization lookup unavailable | 503 MEDIA_AUTHORIZATION_UNAVAILABLE. |
| Approved OPTIONS | 204 for GET/HEAD and only Authorization/Range request headers. |
| Rejected origin or preflight headers/method | 403 ORIGIN_NOT_ALLOWED or PREFLIGHT_NOT_ALLOWED. |
| Unsupported request method | 405 METHOD_NOT_ALLOWED. |

Deliberately public, live, clear media remains guest-readable. Private media is owner-only. Followers media checks the current relationship and bilateral blocks on every request. For local assets with multiple Vibe bindings, all matching bindings must permit access. As age eligibility has no verified end-to-end contract here, age-restricted files are refused. The checked-in Vibe schema has a publication timestamp and deletion and moderation states. It does not define automatic timed expiry; the non-published `expired` status is refused. A future timed expiry policy needs an approved schema and lifecycle. External video, CDN and object-storage assets are outside the local byte handler and need separate origin/storage evidence before protected rollout. Check that proxies never map the storage directory directly or cache protected responses. Codec compatibility must be demonstrated with real encoded fixtures, including MP4/WebM as supported by the target browser.

## Disposable evidence for the operator

The existing protected owner connection resolves to persistent `howdi_b0_preview`. Supply a separately authorized disposable database, OID, and restricted connection. The runner requires:

- Explicit non-production `NODE_ENV`, `HOWDI_PREVIEW_SANDBOX=1`, `HOWDI_V8_CUSTOMER_PREVIEW=1` and an exact `HOWDI_PREVIEW_DB_ALLOWLIST` entry.
- `HOWDI_VIBE_ACCEPTANCE_DB`, `HOWDI_VIBE_ACCEPTANCE_DB_OID`, and protected `HOWDI_VIBE_ACCEPTANCE_DATABASE_URL` for `howdi_b0_runtime` on `127.0.0.1:55433`. Database owner is `howdi_b0_dba`. The catalog probe needs permission to read cluster identity and check the listed table privileges. A denied or unavailable check stops the run. Keep secrets in the approved protected mechanism.
- `HOWDI_VIBE_ACCEPTANCE_ORIGIN` for a separately mounted loopback backend, tied by an operator receipt to that same database, the reviewed commit and a synthetic media directory. Existing 5050 and 5051 services are excluded. Confirm that its boot mode cannot initialize schemas and use `HOWDI_SESSION_TOKEN_MODE=hash_only`.
- `HOWDI_VIBE_ACCEPTANCE_FIXTURES`, a JSON object whose keys are `private`, `followers`, `blocked`, `deleted`, `draft`. Values are distinct local media paths without query strings. The eligible follower follows the creator of the second item; the third item belongs to a different creator with a block in effect. Provide a valid encoded fixture with at least two bytes for each eligible play.
- Protected `HOWDI_VIBE_ACCEPTANCE_SESSIONS` with keys `owner`, `follower`, `stranger`, `revoked`. Use native synthetic login sessions with three distinct active account identities. Revoke a second session of the owner through the normal supported session path before running. The proof expects one persisted Vibe per file, a deleted row (soft deletion) and a persisted draft. Do not print the input.

From the repository root, run `node backend/tests/vibe-media-disposable-acceptance.cjs`. This runner verifies database identity and the supplied synthetic session, audience and object states in a read-only transaction, rolls it back, then probes HTTP. Only token hashes are passed to the database query. The operator receipt attests that the separately started backend uses the same database. It reports case names and status only. Operator-approved fixture setup and cleanup are separate. The operator should verify that the negative fixtures still have bytes in the isolated media directory.

Record these results separately in the real browser:

| Scenario | Required result |
| --- | --- |
| Native owner and eligible follower sessions | A supported encoded clip plays end to end and seeks forward and backward after one bounded full fetch. Local seeks make no HTTP media requests. |
| Slow response and rapid clip changes | Loading is visible. Replacing the selection aborts the old download, clears the old source, and revokes its object URL. A delayed completion cannot attach. |
| Logout, Account A → B, or same-account reauthentication during loading or playback | The old source disappears immediately. No old audio, image, media bytes or loading state becomes visible in the new session. |
| Rejected token, unfollow, or block | A subsequent byte request is denied. Once the app observes the change, it clears the current source. A copied protected URL opened without authorization also receives no media bytes. |
| Wrong origin, redirect, invalid size, incompatible codec, and temporary failure | Unauthorized destinations receive no Bearer. Oversize, incomplete, or unsupported media never attaches. A transient failure has a safe retry using the current session only. |

No disposable test or browser acceptance was executed for this change.

## Preview coordination

The general preview gate requires exact DB allowlisting and explicit non-production mode. Works, Customer/Learn and Rides have dedicated feature switches. Active Days and Today Preferences also require their own opt-ins. Signed-out account routes retain their session response. Protected persistent and preserved Wave 5 test databases stay excluded. For any integration, reconcile the isolated `backend/server.js` diff against the current serving source and the pre-existing local edits before testing the combined tree.
