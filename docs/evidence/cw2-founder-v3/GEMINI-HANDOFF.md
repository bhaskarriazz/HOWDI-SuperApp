# CW2 → Gemini Antigravity handoff

**Workstream:** HOWDI Issue #136 — desktop/laptop/TV Auth/Home, Vibe comments and Story creation UI
**Branch:** `cw2/founder-auth-v3-desktop-20261124`
**Baseline:** `6ad5a7cf8598c9da6602a4473eecb9888df4ee0d`
**CW2 implementation commit:** [`7650db3f41507436fb30bc48fa3128231ca4be7b`](https://github.com/bhaskarriazz/HOWDI-SuperApp/commit/7650db3f41507436fb30bc48fa3128231ca4be7b)
**Evidence package:** `docs/evidence/cw2-founder-v3/`

## What CW2 delivered

Three isolated React component areas and their scoped styles were added under `apps/customer/src/v8/founder-flow/`:

- `FounderOnboardingHome.jsx` — Splash, Welcome, Signup, Login/OTP, Pillars, Companion, Pass and Home UI. It consumes host auth/session/preferences/navigation callbacks, preserves the six-item dock order with Spark third, has no desktop left rail, and leaves HPay inert.
- `FounderVibeCommentsLayout.jsx` — ratio-aware landscape/portrait player layout with contextual desktop panel, mobile/tablet bottom sheet, and readable TV panel. It keeps the supplied player mounted while comments open, supports controller-provided Top/Newest, reply threads, exact counts, create/edit/delete/like/report/block methods when supplied, retry states and translation only when the host declares a translation service. TV arrows move focus geometrically; Escape/Backspace closes and restores focus.
- `FounderStoryWorkflow.jsx` — desktop media canvas, camera/gallery preview, Quick Send destinations (Story/Post/person/group), Story audience, recipient confirmation, draft/send callback gates, and an optional editor slot for the existing `StoryCreateV2`. Unsupported tools stay disabled. It does not upload or publish on its own.

The harness and evidence are in `apps/customer/tests/browser/` and `docs/evidence/cw2-founder-v3/`. Full changed-file list is the source commit diff; 52 files were added, including 36 screenshots, two synthetic fixture clips and one 11 MB WebM recording. No application-owned `App.jsx`, `main.jsx`, mobile/tablet, backend, database or deployment files were edited.

## Local verification

- **Playwright browser review:** PASS; 36 screenshots across 390/768/820/1024/1280/1440/1920/3840px, 25 logged interaction checks, zero console errors. The review uses synthetic local data and in-memory callback behavior only.
- **Standalone fixture Vite production build:** PASS; 21 modules transformed. This compiles the three CW2 components.
- **Customer application Vite build:** PASS; 415 modules transformed. The CW2 components are not imported by this branch's shared app entry point, so this build is not proof that they are mounted in HOWDI. Existing large-chunk warnings remain.
- **Real browser/auth/API/backend verification:** NOT RUN. No authenticated session, real Vibe comments, camera permission, media upload, Story publish, private audience or hosted runtime was exercised.
- **Founder visual approval:** NOT RECORDED. Screenshots are review evidence, not approval.

Evidence links after push:

- [Evidence index and test detail](README.md)
- [Welcome, 1440px light](screenshots/welcome-1440-light.png)
- [Home, 1440px light](screenshots/home-1440-light.png)
- [Home, 1440px dark](screenshots/home-1440-dark.png)
- [Vibe 16:9 comments, light](screenshots/vibe-16-9-comments-1440.png)
- [Vibe 9:16 comments, light](screenshots/vibe-9-16-comments-1440.png)
- [Vibe comments, dark](screenshots/vibe-16-9-comments-1440-dark.png)
- [Story Quick Send, light](screenshots/story-quick-send-close-friends-1440.png)
- [Story Quick Send, dark](screenshots/story-quick-send-1440-dark.png)
- [TV comments panel, 1920px](screenshots/vibe-tv-comments-1920.png)
- [390px comments sheet](screenshots/vibe-mobile-comments-resized-390.png)
- [Interaction recording](cw2-founder-v3-interaction-review.webm)

## Feature status and contracts

| Area | CW2 UI source | Existing source contract | Runtime/acceptance status |
|---|---|---|---|
| Eight-screen entry/auth/Home visuals | Implemented in isolated CW2 components | Codex auth facade/session behavior is host-owned; no duplicate session store in CW2 | Host mount and authenticated E2E pending |
| Six-pillar desktop shell | Implemented; Spark is third, no permanent rail, Home is logo target | Native route targets must be passed through `onOpenNative` | Fixture callback only; native route handoff pending |
| Vibe layout and playback retention | Implemented; browser fixture confirms the player element/time remains while panel opens | Existing Vibe source has top/latest, comment create/reply/like/delete paths; pagination cursor, per-comment edit/moderation and translation availability must be confirmed by Codex | No authenticated controller was connected or tested |
| Comment reactions and safety | UI renders only controller methods actually provided | Like/report/block/edit methods need account-scoped server authorization; dislike aggregate remains omitted; creator appreciation lacks an accepted contract | Backend/API verification pending |
| Story Quick Send | UI/media preview, destination/audience controls, recipient confirmation, retry and callback gates implemented | Existing `StoryCreateV2` contains camera/gallery, drafts, audience, text/sticker and licensed music; CW2 provides an `editor` slot for the host to mount it | Host editor, authenticated share, recipient ACL, upload and publish pending |
| Named Close Friends lists | Not implemented by this component | Requires approved list/name/emoji/member-selection and audience-ACL contract; no contacts are fabricated | Contract and privacy review pending |
| TV panel | Readable 1920px panel and browser arrow/Back focus behavior implemented | Physical remote and platform media capabilities remain host/platform-specific | Chromium keyboard simulation only; TV hardware pending |
| Money/HPay | Inert; no financial action added | `MONEY_DISABLED=true`; migrations 0036 remain HOLD and 0045 unapplied | No financial functions invoked |

`SOURCE_EXISTS`, `IMPLEMENTED`, `BACKEND_BLOCKED` and `AUTH_E2E_ACCEPTED` are separate states. Nothing in the synthetic review is marked `AUTH_E2E_ACCEPTED`; the 29 CAN rows and 97 source observations remain open for their authoritative review.

## Codex host handshake required before integration

CW2 deliberately did not edit the Codex-owned `App.jsx` or `main.jsx`. Before mounting these components, Codex should confirm the proposed integration contract on [Issue #136](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/136):

1. `FounderOnboardingHome` receives sanitized `session`, `authClient`, `preferences`, and host callbacks `onSessionChange(result, reason)`, `onRequestSignOut`, `onOpenNative`, `onGuestExplore` and `onSavePreferences`. Only the host establishes/clears the shared session. The auth facade wraps token-scoped methods such as username assignment and logout.
2. `FounderVibeCommentsLayout` receives the existing player element and identity plus a memoized authenticated controller. Its supported method shapes are visible in the component and documented above; absent methods remain unavailable. The controller must verify exact counts, cursor pagination, own-comment ACL and moderation behavior before exposing those actions.
3. `FounderStoryWorkflow` receives `sessionReady` from the shared session plus media picker/camera permission callbacks, authoritative recipients/groups, audience state, and authenticated Quick Send/draft callbacks that return `{ok:true}` only after server acknowledgement. To enable the optional editor, the host supplies the existing `StoryCreateV2` element in `editor` with its real `sessionScope`, API, owner and share callbacks.

After Codex confirms the host contract, Gemini can reconcile and coordinate the single-writer mount, run the integrated application and browser checks, and prepare hosting review. The source should not be called release-ready until that integration and authenticated verification pass.

## Protected boundaries

This is an isolated CW2 branch for review/integration. Gemini owns downstream reconciliation/hosting preparation; CW2 did not merge, deploy, change routing, run migrations or enable money. Keep `MONEY_DISABLED=true`, migration `0036` on HOLD, and migration `0045` unapplied. Tips, payouts, disbursements and all other financial actions remain disabled.
