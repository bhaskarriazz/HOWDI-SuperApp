# HOWDI Universal Comments and Story Interaction Receipt

**Branch:** `cw2/universal-comments-20261127`  
**Base:** `e578440254cffb0eb03c04d752b1d3310957f179`  
**Scope:** Customer frontend only; no backend files or APIs were changed.

## What is implemented

| Surface | Existing behavior wired into the UI | Contract / limitation |
|---|---|---|
| Connect post comments | Load top-level comments and cursor pages; expand one-level replies; create comments/replies; like/unlike; edit own comments; soft-delete own comments; block an author; retry visible errors. | Uses `GET/POST /api/connect/posts/:postId/comments`, `POST /api/connect/comments/:commentId/like`, `PATCH/DELETE /api/connect/comments/:commentId`, and `POST /api/connect/profile/username/:handle/block`. Read visibility and block filtering, session-derived identity, and author ownership are enforced by the existing routes. Text limit is 1,000 characters. There is no sort contract, so Connect does not display Top/Newest. The generic trust-moderation route does not resolve the comment/report target into a safe moderation snapshot, so Report is not shown. |
| Vibe comments | Top/Newest, one-level replies, create, like/unlike, and authorized delete. Comments-off, loading, retry, guest, and error states remain explicit. Existing video stays mounted during discussion use. | Uses the current `/api/v1/vibes/:id/comments` read/create route, `/comments/:commentId/like` POST/DELETE, and `/comments/:commentId` DELETE. Vibe comment edit and comment-report routes are absent, so those actions are omitted. |
| Story reactions | Existing Connect Story heart, clap, fire, and sparkle reactions keep server-returned viewer state/counts; accessible selected state is exposed. Duplicate in-flight reaction requests are suppressed and stale account-boundary responses are discarded. | Uses authenticated `POST /api/connect/stories/:storyId/react`; backend accepts exactly `❤️`, `👏`, `🔥`, `✨`. Missing metric values no longer render as invented zero counts. |
| Story replies | Existing Story reply controls keep calling the current reply route; responses are discarded after a session switch, and failed callbacks retain the typed reply. | Uses `POST /api/connect/stories/:storyId/reply`. The backend stores a Story reply record in `howdi_connect_story_replies` and notifies the owner; it does not create a HOWDI Messages conversation. |

## Not implemented because the accepted contract is missing

- Public Story comments and threaded Story comment/reply APIs.
- A public Story reaction-activity stream suitable for a floating activity layer.
- A supported Story-to-DM conversation/deep-link contract.
- Comment-report APIs that validate the comment and preserve a moderation snapshot. The generic trust-moderation route accepts entity identifiers without resolving the reported comment, so it is not used for comment reporting.
- Vibe comment edit and comment-specific report APIs. The separate creator-block route is not exposed from Vibe comments because the comments read path does not apply that block as a comment-level moderation result.
- Authenticated PostgreSQL/browser acceptance. The session and server enforcement were checked against source only; no live account or disposable backend was used.

Profile Journey has an existing Story report control using the generic trust-moderation route. The current route binds the reporter to the authenticated session but does not resolve the supplied Story identifier before queueing it. This change does not duplicate it or treat it as a comment-report contract.

## Evidence

All captures and the continuous walkthrough are from the local React component fixture. The fixture labels its content synthetic and calls callbacks locally; it makes no live API requests and does not prove authenticated server acceptance.

- `screenshots/connect-comments-390-light.png`
- `screenshots/connect-comments-390-light-interactions.png`
- `screenshots/connect-comments-390-account-b-light.png`
- `screenshots/connect-comments-1440-dark.png`
- `screenshots/connect-story-1024-light.png`
- `connect-comments-walkthrough.webm` — mobile comments, replies, reactions, edit/delete, account-scope draft isolation, keyboard focus loop, Story callbacks, and desktop dark layout.

## Verification

- Focused Node tests: **10 passed, 0 failed** (`founder-vibe-comments-source`, `connect-inline-comments-resilience`, `universal-comments-contract`).
- Playwright Chromium fixture: **32 checkpoints passed**, zero browser console/page errors. This is synthetic component evidence, not backend acceptance.
- Customer production build: **passed**, 447 modules transformed. Vite emitted its existing warning for bundles over 500 kB.
- `git diff --check`: clean at handoff.

## Integration note

The shared `FounderVibeCommentsPanel` is now mounted in the legacy Connect discussion dialog using the same authenticated host callbacks already used by Connect. The Connect review adapter omits unsupported sort/report methods. The Story controls remain in their existing viewer. Antigravity can integrate this branch after source review; do not treat local fixture evidence as release or authenticated acceptance.
