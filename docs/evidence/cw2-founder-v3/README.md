# CW2 Founder Auth/Home V3 — local review evidence

This folder contains full-resolution screenshots and a browser recording of CW2's React presentation components. The clips, accounts, comments, audience list, translations, and callback responses in this harness are synthetic and in-memory. They are not HOWDI customer content and do not show an authenticated or hosted session.

## Review boundary

CW2's isolated components remain separate from the shared application entry point. `App.jsx`, `main.jsx`, shared auth/session state, host routing, API services, and Codex's Story audience manager/backend remain Codex-owned. The CW2 Story component now exposes a render slot and callback contract for Codex's `StoryAudienceManager`; this fixture uses a small synthetic adapter in that slot. The connected manager and service have not been mounted or authenticated here.

No screenshot or fixture result is founder visual approval, production acceptance, or authenticated end-to-end evidence. No live API calls, sign-ins, media uploads, database changes, payment actions, deployment, or merge were performed. `MONEY_DISABLED=true` remains in force; migration 0036 remains HOLD and migration 0045 remains unapplied.

## Screenshots

### Home and entry flow

![Home at 1440px, light theme](screenshots/home-1440-light.png)

![Home at 1440px, dark theme](screenshots/home-1440-dark.png)

### Vibe and comments

![Landscape Vibe with comments, 1440px light theme](screenshots/vibe-16-9-comments-1440.png)

![Portrait Vibe with comments, 1440px light theme](screenshots/vibe-9-16-comments-1440.png)

![TV comments panel at 1920px](screenshots/vibe-tv-comments-1920.png)

![390px comments sheet](screenshots/vibe-mobile-comments-resized-390.png)

Desktop landscape Vibe layouts were captured at 1024, 1280, 1440, and 1920px in both themes. The player remains mounted while comments are opened and used.

### Story workflow

![Named private audience summary, 1440px](screenshots/story-named-audience-selected-1440-light.png)

![Synthetic audience manager adapter, 1440px](screenshots/story-named-audience-picker-1440-light.png)

Story Quick Send and editor layouts were captured at 1024, 1280, 1440, and 1920px in light and dark themes. The synthetic named-list flow exercises fail-closed selection, loading failure/retry, code/version handoff, and idempotent retry. Its apparent published state is labelled by the recording as a fixture response and is not real publication.

## Verification results

- Browser review: **PASS**, 62 screenshots, 0 console errors. It covers entry/auth fail-closed states, six-pillar Home order, inert HPay, Vibe player retention, Top/Newest, controller-returned translation display, controller-gated report/block, reply/comment/create/edit/delete interactions, mobile comments-sheet resize/focus, TV keyboard focus/back, Story named audience selection/loading error/retry/summary and private publish payload, stable recipient-ID confirmation, unsupported Story editor tools, and desktop Story/Vibe widths/themes. All API-like responses are synthetic.
- Desktop responsive coverage for CW2-owned Home: 1024/1280/1440/1920/3840px, light and dark. Mobile/tablet Home regression widths: 390/768/820px.
- Desktop responsive coverage for CW2-owned Vibe and Story screens: 1024/1280/1440/1920px, light and dark. Vibe portrait/landscape, 1920px TV comments, and mobile sheet states are also captured.
- Connect Feed and Messages remain part of Codex's host app and were not mounted in this CW2 fixture. Their requested width/theme verification is outstanding until Codex publishes the integrated React build.
- Standalone fixture production build: **PASS**, 21 modules transformed. Run from `apps/customer` with `../../node_modules/.bin/vite build --config tests/browser/howdi-founder-flow/vite.review.config.mjs --configLoader native`.
- Customer application build: **PASS**, 415 modules transformed. It emitted the existing Vite chunk-size warning (main JS about 2.16 MB minified, main CSS about 1.49 MB). The shared entry does not import the CW2 modules, so this is not evidence that CW2 UI is mounted in HOWDI.
- Interaction recording: [`cw2-founder-v3-interaction-review.webm`](cw2-founder-v3-interaction-review.webm). It records only this local synthetic review.

## Codex integration contract

Mount the presentation component in the host router and supply the Codex-owned audience manager with the authenticated dependencies through the render slot:

```jsx
<FounderStoryWorkflow
  sessionReady={Boolean(currentSession)}
  sessionScope={sessionScope}
  storyAudience={selectedAudience}
  storyAudienceList={selectedSavedList}
  audienceManagerState={audienceLoadState}
  audienceManagerMessage={audienceLoadMessage}
  onRetryAudienceManager={reloadSavedAudiences}
  renderAudienceManager={(managerProps) => (
    <StoryAudienceManager api={customerApi} {...managerProps} />
  )}
  onStoryAudienceChange={(audience, audienceList) => {
    setSelectedAudience(audience);
    setSelectedSavedList(audienceList);
  }}
  onQuickSend={publishThroughExistingAuthenticatedStoryController}
/>
```

The manager receives `selectedCode`, `sessionScope`, `onSelect`, `onArchive`, and `onClose`. Its `onSelect` value is a saved list DTO with `code`, `name`, `emoji`, `version`, and `memberCount`. `onStoryAudienceChange` keeps the legacy first argument string and adds the selected DTO as the optional second argument. The Story callback receives `{ media, destination, recipient, audience, audience_list_code?, audience_list_version?, client_request_key? }`. For Story publication, return the server's Story record and `audience_summary` (or a host-normalized `{ ok:true, story, audience_summary }`) only after the authenticated API confirms success. CW2 requires a returned Story `id`; named-list success also requires a returned audience name and positive included-member count. Failed retries retain the request key. Invalid/missing named-list state never becomes public.

For Vibe, pass the existing player and memoized identity-scoped controller. The UI calls only supplied methods, including `loadComments({ vibe, sort, cursor })`, `loadReplies({ vibe, parentId, cursor })`, `createComment({ vibe, content, parentCommentId })`, `likeComment(row)`, `translateComment(id, language)`, and optional report/block/edit/delete methods. A translation appears only when the controller returns explicit translated text. The player remains mounted while the panel is used.

Codex owns host routing, authenticated controller/API wiring, backend contracts, media upload, and Story publication. The current synthetic run does not qualify as an authenticated acceptance.
