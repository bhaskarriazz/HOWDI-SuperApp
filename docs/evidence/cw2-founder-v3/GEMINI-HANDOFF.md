# CW2 → Codex / Gemini Antigravity handoff

**Workstream:** HOWDI Issue #136 — CW2 desktop/laptop/TV Auth/Home, Vibe comments and Story creation UI
**Branch:** `cw2/founder-auth-v3-desktop-20261124`
**Prior CW2 HEAD:** `d858e08c92d6672af7401f27a0fcd7b48e0f70d7`
**Base:** `6ad5a7cf8598c9da6602a4473eecb9888df4ee0d`
**Prior UI commit:** [`7650db3f41507436fb30bc48fa3128231ca4be7b`](https://github.com/bhaskarriazz/HOWDI-SuperApp/commit/7650db3f41507436fb30bc48fa3128231ca4be7b)
**Evidence package:** `docs/evidence/cw2-founder-v3/`

## Current CW2 work

CW2 continued in the existing React components; it did not rebuild completed Auth/Home screens.

- `FounderStoryWorkflow.jsx` now supports Everyone, Friends, Close friends, Only me, and a named-list selection through the host-provided Codex manager slot. It validates the audience DTO (`aud_…` code, nonempty name, version, 1–200 included members), reports the selected list's name/emoji/count, keeps an invalid or removed private list fail-closed, passes list code/version and a cryptographic UUID request key to the authenticated callback, and retains that key on failure for safe retry. A Story is only marked shared when the controller returns a Story record with an ID; named-list completion also needs a server audience summary.
- The Story manager itself remains Codex-owned. The CW2 fixture only provides a synthetic renderer to test the slot and callback contract. Codex should mount its `StoryAudienceManager` implementation and account-scoped `api`/`sessionScope`; CW2 did not copy or create another backend/manager.
- `FounderVibeCommentsLayout.jsx` now displays translated text only when the supplied translation controller returns explicit translated text; it can toggle back to the original. Existing `likeComment`, `loadReplies`, report/block/edit/delete methods remain conditional on real controller capabilities. The video stays mounted while comments are open. Top/Newest controls map to the supplied loader sort; TV directional focus and Escape/Backspace behavior are retained.
- Story audience styles and Vibe translation attribution received light/dark presentation updates.

## Verification

- Browser review: **PASS**, 62 screenshots, 0 console errors, through `apps/customer/tests/browser/founder-flow-review.mjs`.
- Browser checks include audience loading failure/retry, named-list code/version/count/emoji, private no-fallback gating, stable request key across a failed retry, translation display/original toggle, conditional report/block callbacks, Vibe playback retention, comments/replies/composer, TV focus/back, stable-ID recipient confirmation, and Story editing tool gates.
- CW2-owned Home, Vibe, and Story layouts were checked at 1024, 1280, 1440, and 1920px in both themes; Home regression widths 390/768/820px were checked. Home retains six pillars and HPay disabled.
- Standalone fixture build: **PASS**, 21 modules transformed.
- Customer application build: **PASS**, 415 modules transformed, with the existing large-chunk warning. These CW2 components are not imported in the shared application entry point.
- Feed and Messages are Codex-host-owned and were not mounted into this CW2 fixture. Their requested 1024/1280/1440/1920 theme verification must be completed after Codex publishes the integrated React build.
- No authenticated session, real audience list, real translation/moderation/reaction API, media upload, or Story publish was used. The recording and payloads are synthetic fixture evidence, not authenticated acceptance.

## Exact Codex host contract

`FounderStoryWorkflow` props for named audience selection:

- `sessionReady`, `sessionScope`
- `storyAudience`, `storyAudienceList`
- `audienceManagerState` (`idle`, `loading`, `error`, `unavailable`), `audienceManagerMessage`, `onRetryAudienceManager`
- `renderAudienceManager(managerProps)` — render Codex's `StoryAudienceManager` with its `api` and `sessionScope`; `managerProps` contains `selectedCode`, `sessionScope`, `onSelect`, `onArchive`, `onClose`
- `onStoryAudienceChange(audience, audienceList)` — preserves the legacy audience string as the first argument; the optional second argument is the saved-list DTO.
- `onQuickSend({ media, destination, recipient, audience, audience_list_code?, audience_list_version?, client_request_key? })`

Codex's manager returns selected DTO `{ code, name, emoji, version, memberCount }`. For a Story, the authenticated host callback may return the server shape `{ status:"success", story, audience_summary }` or normalized `{ ok:true, story, audience_summary }`. CW2 requires `story.id`; named-list completion also requires an audience name plus positive `member_count`/`memberCount`. On a failed publish the same `client_request_key` is reused. If the list/version is absent or stale, the host/server must fail closed; no public fallback is allowed.

`FounderVibeCommentsLayout` receives the existing player element, Vibe identity, and a memoized authenticated controller. Supported methods and input shapes are documented in the component. Missing methods remain unavailable; supplied methods must be scoped to the current account and Vibe. Translation results must include an explicit string `translation`, `translated_text`, `translatedText`, or `translation.text`.

Codex owns `App.jsx`/`main.jsx`, the host router, shared session services, and backend/API wiring. Gemini owns final source reconciliation and hosting preparation after review approval. CW2 will inspect and correct the actual integrated screens after Codex publishes the build.

## Explicit blockers and controls

- Connect Feed and Messages screenshot/responsive review is blocked on the actual Codex-integrated React build; no proxy prototype was made.
- Named audience CRUD and publication are not authenticated until Codex mounts the original `StoryAudienceManager` and connected service. The V6/V5 review screenshots do not represent backend acceptance.
- Founder visual approval and hosted verification remain outstanding.
- No merge, deployment, routing change, migration, or payment operation was performed. Keep `MONEY_DISABLED=true`; migration `0036` stays HOLD and `0045` unapplied.

See [README.md](README.md) for screenshots, recording, and repro commands. The updated isolated commit SHA and file list are reported in the Issue #136 handoff comment after push.
