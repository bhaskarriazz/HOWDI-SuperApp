# HOWDI CONNECT — Unified Founder Reference V6: Desktop, Laptop & Television Specification (Option A)

**Date:** 23 November 2026  
**Authority:** Consolidated Founder Directives & Final Review Corrections (23 November 2026)  
**Official Ownership Record:** [GitHub Issue #122](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/122)  
**Design Owner (Desktop, Laptop & TV):** Gemini Antigravity  
**Collaborating Agents:** Codex Main (Mobile/Tablet Connect, Backend, Security, Media & Coordination; CW2 on HOLD due to usage limits)  
**Status:** Visual Proposals & Comprehensive Technical Reconciliation; **Implementation, Merge & Deployment NOT AUTHORIZED**

---

## 1. Executive Summary & Agent Ownership Transition (GitHub Issue #122)

1. **Updated Ownership Allocation**:
   - **CW2 Status**: **On HOLD due to usage limits**.
   - **Codex Main Ownership**: Now owns **all outstanding Connect mobile/tablet work** in addition to backend, PostgreSQL, security, authenticated media streaming, and PR reconciliation (#109, #110, candidate #121). Tracked in official GitHub Issue [#122](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/122).
   - **Gemini Antigravity Ownership**: Exclusively **Desktop (1440px)**, **Laptop (1280px / 1024px)**, and **Television (1920px+ 10-foot mode)** visual compositions and interaction architectures.
   - **Negative Scope Boundary**: Gemini Antigravity does **not** redesign, modify, or implement mobile or tablet screens.
2. **Desktop Option A Navigation Shell**:
   - **HOWDI Brand Wordmark / Logo**: Top-left entry point linking strictly to **Global Home** (`home` / Zen Home `HomeMain.jsx`), **NOT Connect Home**.
   - **Left Navigation Rail**: Strictly six pillars in fixed canonical sequence: **Connect · Shop · Spark AI · Move · Work · Learn**. Spark is visually accented.
   - **Below Learn**: **Strictly ONE simple Daily Quote card** (reflecting voluntary mood or verified festival/occasion e.g. Kisan Winter Season 23 Nov 2026; zero emotional inference). Zero Explore, More, Quick Access, Messages, Notifications, HPay, or My HOWDI entries in the sidebar.
   - **Top-Right Header**: Strictly three items: **Notifications** (with unread badge), **HPay** (`Beta Disabled` badge per `MONEY_DISABLED=true`), and **My HOWDI** (single avatar entry to Zen G05 Profile / G06 Account). Messages is removed from top-right (lives inside Connect).
   - **No Bottom Desktop Dock**: Zero floating bottom dock on desktop or laptop viewports.
   - **Home Center Feed**: Preserves the approved **Today for you** module (Learn & Earn continuation, Shop discovery, Works service orders, Community recommendations). **Removes ONLY the rejected category filters** (`All`, `Connect`, `Learn`, `Shop`, `Work`).
3. **Founder Visual Rejection Corrections Applied**:
   - Complete elimination of generic paper cards, fake media previews, emoji UI placeholders, and unsupported claims.
   - Rendered using 100% authentic vector SVGs, realistic typography, genuine Indian artisan and agricultural contexts (Mysore Terracotta, Nandi Hills Microgrid, Mandya Agro-telemetry), and real interactive screen transitions.
   - **Data Classification**: Operational features reflect checked-in source contracts; user names, quotes, and metrics are illustrative sample content.
   - **Blank-Video Recovery**: Explicitly labeled as a **proposed architectural design**, not a production fix.
4. **Governance Invariants**:
   - `MONEY_DISABLED=true` permanently active.
   - Database Migration `0036` on **HOLD**; Migration `0045` **unapplied**.
   - PR #109, #110, and candidate #121 remain open draft PRs.
   - **Zero production merges, Cloudflare routing changes, or live deployments have been executed.**

---

## 2. Desktop Option A Architecture & Global Home vs Connect Separation

### 2.1 The Architectural Distinction: Global Home vs Connect Feed
Per the founder's explicit directive (*"HOWDI logo opens global Home, not Connect Home"*), the navigation hierarchy separates the unified platform dashboard from the social pillar:

```mermaid
flowchart TD
    subgraph "Navigation Shell (Option A)"
        Logo["HOWDI Brand Logo (Top-Left)"] -->|Clicks Logo| GlobalHome["Global Home (Screen 'home')"]
        RailConnect["Left Rail: 1. Connect"] -->|Clicks Connect| ConnectFeed["Connect Feed & Quick Creation"]
        RailShop["Left Rail: 2. Shop"] --> ShopPillar["Shop Pillar"]
        RailSpark["Left Rail: 3. Spark AI"] --> SparkPillar["Spark AI Pillar"]
        RailMove["Left Rail: 4. Move"] --> MovePillar["Move Pillar"]
        RailWork["Left Rail: 5. Work"] --> WorkPillar["Work Pillar"]
        RailLearn["Left Rail: 6. Learn"] --> LearnPillar["Learn Pillar"]
        Quote["Left Rail: Below Learn"] --> DailyQuote["☀️ Simple Daily Quote Card Only"]
    end

    subgraph "Global Home Surface (Screen 'home')"
        GlobalHome --- H_Today["Today for you (Learn, Shop, Works Journeys)"]
        GlobalHome --- H_Cards["Cross-Pillar Cards (Celebrate Today, Challenges, My Time)"]
        GlobalHome --- H_Filters["Category Filter Chips: ALL / CONNECT / LEARN / SHOP / WORK REMOVED"]
    end

    subgraph "Connect Pillar Surface (Screen 'feed')"
        ConnectFeed --- C_Stories["Stories Tray (58px Rings, 24-Hr Expiry)"]
        ConnectFeed --- C_Filters["Contextual Filters: Following, For You, Vibe, Podcasts, Spaces"]
        ConnectFeed --- C_Composer["Composer Card (Photo, Vibe, Article, Prompt)"]
        ConnectFeed --- C_Stream["Feed Stream (4:5 Photos, 16:9 Embedded Vibe)"]
        ConnectFeed --- C_Right["Right Rail (Trending in Bharat, Who to Follow, Live Spaces)"]
        ConnectFeed --- C_Msg["Messages (Lives inside Connect)"]
    end
```

---

## 3. Screen-by-Screen Before vs After Visual Comparison Matrix (Beta Defects Resolution)

The table below provides direct comparative evidence showing how each of the eight founder beta defect captures (`SS01`–`SS08` from `evidence/HOWDI_BETA_DEFECTS_8_SCREENSHOTS.png`) is resolved by the Desktop Option A and Television 10-foot visual specifications:

| Beta Defect ID | Original Beta Defect Description | Root Defect Classification | Desktop Option A & Television Resolution | Visual Proof Reference |
|:---|:---|:---|:---|:---|
| **SS01** | Mobile header consumed 140px+ viewport height; washed contrast; faint icon outlines; navigation overflow. | P0 UI / Spacing | Compact **68px sticky header**; high-contrast `#0D1A3A` text; HOWDI logo links to **Global Home**; top-right contains only Notifications, HPay (Beta Disabled), My HOWDI. | `desktop_home.png` / [Visual Suite: HOME](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/docs/evidence/desktop-connect/HOWDI-CONNECT-DESKTOP-VISUAL-SUITE.html) |
| **SS02** | Faint sub-navigation tabs; horizontal scroll clipping; ambiguous destination on brand click. | P0 UI / Contrast | Left navigation rail with **6 fixed pillars**; active indicator styling; single Daily Quote card below Learn; voluntary mood pills with zero emotional inference. | `desktop_home.png` / [Visual Suite: HOME](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/docs/evidence/desktop-connect/HOWDI-CONNECT-DESKTOP-VISUAL-SUITE.html) |
| **SS03** | Excessive whitespace across main content; disconnected single column floating without structure. | P1 Layout / Hierarchy | Balanced **3-column desktop grid** (260px left rail, 720px center feed, 380px sticky right rail) with 32px gutters; zero awkward empty voids. | `desktop_feed.png` / [Visual Suite: CONNECT](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/docs/evidence/desktop-connect/HOWDI-CONNECT-DESKTOP-VISUAL-SUITE.html) |
| **SS04** | Cramped post cards; lack of supporting contextual discovery; weak Explore category chips. | P1 UX / Discovery | Sticky right rail featuring **Trending in Bharat**, **Who to Follow**, and **Live Audio Spaces** (142 listening); contextual chips: Following, For You, Vibe, Podcasts, Spaces. | `desktop_feed.png` / `desktop_date-search.png` |
| **SS05** | Awkward Stories composer; clipped stickers; duplicated "Create group" action entries. | P1 Media / Navigation | Unified **Universal Create Studio**; single unambiguous group creation in Community Hub; 24-hr Stories with segmented progress and licensed music. | `desktop_story-editor.png` / `desktop_feed.png` |
| **SS06** | Truncated action icons; floating bottom dock colliding with form inputs and video controls. | P0 Collision | **Complete elimination of floating bottom desktop dock**; all navigation resides in the left rail and top header without overlapping content. | `desktop_feed.png` / `desktop_vibe.png` |
| **SS07** | Cramped chat thread list; lack of conversation filtering; missing commerce context. | P1 Messaging | Split-pane **Messages Inbox** with Direct, Groups, and Shop Orders tabs; inline product cards with handoff to HOWDI Shop; `MONEY_DISABLED=true`. | `desktop_inbox.png` / `desktop_chat-commerce.png` |
| **SS08** | Intermittent network error; feed stuck on "Loading your community..."; player blank dark surface. | P0 Media / State | **MAC Protocol & Same-Origin Reverse Proxy (Proposed Design)**; loading/offline/retry state recovery; 4 aspect ratios (9:16, 4:5, 1:1, 16:9); HTTP 206 byte-range seeking. | `desktop_vibe.png` / `tv_vibe.png` |

---

## 4. Exact 52-Screen Source-to-Feature Reconciliation (FLOW_REGISTRY.csv)

The 52 screens specified in the canonical `FLOW_REGISTRY.csv` are classified below with their source file mappings, functional status, priority, and next design views:

| # | Screen Key | Canonical Screen Name | Feature Group | Existing Source or Proposed | Priority | Source / Contract Mapping | Next Connected Views | Status & Acceptance Caution |
|:---:|:---|:---|:---|:---:|:---:|:---|:---|:---|
| 1 | `home` | **Home · Today for you** | HOME & TIME | `existing source` | P0 | `apps/customer/src/v8/zen/home/HomeMain.jsx` | `my-time > celebrate > challenges > date-search` | Founder-approved content persists, new designs proposed; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 2 | `notifications` | **Notifications & reminders** | HOME & TIME | `partial` | P1 | `apps/customer/src/components/howdiNotifications.js` | `celebrate > inbox > comments` | Existing notification centre; celebration types require new opt-in contracts; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 3 | `my-time` | **My Time Today** | HOME & TIME | `proposed` | P2 | `new HOWDI foreground timer; no other-app usage access` | `time-pledge > home` | HOWDI foreground usage only; no unsupported OS-wide claims; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 4 | `time-pledge` | **Personal screen-time pledge** | HOME & TIME | `proposed` | P2 | `new optional digital wellbeing preferences` | `my-time` | Opt-in reminders and pause; never shame the user; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 5 | `celebrate` | **Celebrate Today** | HOME & TIME | `proposed` | P2 | `new privacy-first social event model` | `celebrate-manage > wishes > home` | Birthdays, anniversaries, achievements with opt-in visibility; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 6 | `celebrate-manage` | **My important dates & privacy** | HOME & TIME | `needs contract` | P2 | `new privacy-first DOB/anniversary/milestone controls` | `celebrate > wishes` | Birth year hidden; only share opted-in events with permitted people; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 7 | `wishes` | **Send a greeting** | HOME & TIME | `proposed` | P2 | `new notification/greeting service contract` | `inbox > celebrate` | Text, emoji, optional rich greeting; never bypass message requests; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 8 | `challenges` | **Daily Challenges & Streaks** | HOME & TIME | `proposed` | P2 | `apps/customer/src/v8/zen/home/HomeGrow.jsx (X26 active-days differs); new challenges contract` | `challenge-detail > walking > health-permissions` | Walking, Learn and wellness; non-commercial, rest days respected; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 9 | `challenge-detail` | **Challenge details & streaks** | HOME & TIME | `proposed` | P2 | `new challenges contract; X26 is not streak-based` | `walking > challenges` | User-chosen targets, private by default, no financial reward; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 10 | `walking` | **Walking & activity goals** | HOME & TIME | `proposed` | P2 | `new walking activity model, manual-first` | `health-permissions > challenges` | Manual goal first; imported steps only with consent; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 11 | `health-permissions` | **Health Connect / HealthKit** | HOME & TIME | `native dependency` | P3 | `native HealthKit/Health Connect permissions, not browser API` | `walking` | Requires approved native bridge/permissions; web cannot read all device health data; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 12 | `feed` | **Connect feed & quick creation** | CONNECT · POSTS | `existing source` | P0 | `apps/customer/src/v8/connect/ConnectHomeV2.jsx` | `create-post > post-detail > stories > vibe` | Readable content; header, tabs and dock must not overlap scrolling; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 13 | `post-detail` | **Post detail** | CONNECT · POSTS | `existing source` | P1 | `apps/customer/src/v8/connect/ConnectHomeV2.jsx / PostActions.jsx` | `comments > repost > quote` | Post context, permissions, nested comments, reposts and source attribution; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 14 | `comments` | **Comments & replies** | CONNECT · POSTS | `existing source` | P1 | `apps/customer/src/v8/connect/ConnectHomeV2.jsx / PostActions.jsx` | `post-detail > repost` | Likes, edit/delete permission, nested replies, failure states; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 15 | `repost` | **Repost existing post** | CONNECT · POSTS | `existing source` | P1 | `apps/customer/src/v8/connect/PostActions.jsx` | `quote > post-detail` | Repost is distinct from quote; original attribution retained; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 16 | `quote` | **Quote post composer** | CONNECT · POSTS | `existing source` | P1 | `apps/customer/src/v8/connect/PostActions.jsx` | `post-detail > feed` | Add thoughts and keep source attribution; deleted original fallback; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 17 | `create-post` | **Create · Photo, video, text** | CONNECT · POSTS | `partial` | P1 | `apps/customer/src/v8/connect/CreateV2.jsx` | `schedule > vibe-create > story-editor` | Quick photo exists; video path to Vibe; no fake direct video-post promise; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 18 | `schedule` | **Schedule a future post** | CONNECT · POSTS | `needs contract` | P2 | `backend/connect-home-k5a.cjs (scheduled fields); publish worker unverified` | `create-post > date-search` | Existing scheduled_for schema foundations, not end-to-end proven; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 19 | `vibe` | **Vibe · playback & actions** | CONNECT · MEDIA | `partial` | P0 | `apps/customer/src/v8/connect/VibeFeedV2.jsx` | `vibe-sizes > vibe-recovery > vibe-create` | Real playback, controls, captions, creator actions and safe media URL; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 20 | `vibe-sizes` | **Video aspect ratios** | CONNECT · MEDIA | `proposed design` | P0 | `apps/customer/src/v8/connect/VibeFeedV2.jsx / media CSS` | `vibe` | 9:16, 4:5, 1:1, 16:9 without important content crop; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 21 | `vibe-recovery` | **Vibe error & retry** | CONNECT · MEDIA | `proposed design` | P0 | `apps/customer/src/v8/connect/VibeFeedV2.jsx; secure media contract unaccepted` | `vibe` | Blank player must resolve to loading/403/retry states; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 22 | `vibe-create` | **Vibe creation & publishing** | CONNECT · MEDIA | `partial` | P1 | `apps/customer/src/v8/connect/VibeCreateV2.jsx` | `vibe` | Media upload, rights, visibility, caption, preview and progress; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 23 | `stories` | **Stories overview** | CONNECT · MEDIA | `partial` | P1 | `apps/customer/src/v8/connect/ConnectHomeV2.jsx` | `story-editor > story-viewer > story-reactions` | 24-hour Stories; create, see stories, manage allowed highlights; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 24 | `story-editor` | **Story editor · full tools** | CONNECT · MEDIA | `partial` | P1 | `apps/customer/src/v8/connect/StoryCreateV2.jsx` | `story-viewer > stories` | Text, image, video, music, voice, emoji, links (contract pending), audience; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 25 | `story-viewer` | **Story viewer & replies** | CONNECT · MEDIA | `partial` | P1 | `apps/customer/src/v8/connect/ProfileV2.jsx` | `story-reactions > stories` | Progress, pause, reactions, reply, audience and expiry; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 26 | `join-vibe` | **Join the Vibe prompts** | CONNECT · MEDIA | `partial` | P1 | `apps/customer/src/v8/connect/PromptsV2.jsx` | `stories > story-editor > feed` | JV prompt discovery/participation, start, invitation, visibility and expiry; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 27 | `story-reactions` | **Story viewers & reactions** | CONNECT · MEDIA | `partial` | P1 | `apps/customer/src/v8/connect/ProfileV2.jsx` | `story-viewer` | Creator-only viewer breakdown if server supports it; no privacy leaks; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 28 | `explore` | **Explore people & content** | CONNECT · DISCOVERY | `partial` | P0 | `apps/customer/src/v8/connect/ExploreV2.jsx (verify exact path)` | `date-search > events > communities` | Compact category chips and readable follow/message cards; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 29 | `date-search` | **Search content by date** | CONNECT · DISCOVERY | `needs contract` | P2 | `backend/connect-home-k5a.cjs (no date-range API confirmed)` | `timeline-day > profile > explore` | 7d / 30d / custom; fresh audience checks; expired Stories excluded; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 30 | `timeline-day` | **Historical day results** | CONNECT · DISCOVERY | `needs contract` | P2 | `new audience-scoped search contract` | `date-search > post-detail` | Posts, Vibes, Articles; cursor paging, allowed accounts only; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 31 | `communities` | **Communities & Spaces** | CONNECT · DISCOVERY | `partial` | P1 | `apps/customer/src/v8/connect/SpacesV2.jsx` | `events > live > event-album` | One group-create action; channels, live, member roles and safe invites; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 32 | `live` | **Live & guest requests** | CONNECT · DISCOVERY | `partial` | P1 | `apps/customer/src/v8/connect/LiveV2.jsx` | `communities > story-viewer` | Live states, audience, moderation, guest join and real stream proof; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 33 | `audio-spaces` | **Audio Spaces** | CONNECT · DISCOVERY | `partial` | P1 | `connect live/space flows - verify implementation` | `communities > live` | Join/listen/speak request, host moderation and permission-aware audience; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 34 | `article-reader` | **Article reader & current affairs** | CONNECT · DISCOVERY | `partial` | P1 | `apps/customer/src/v8/connect/ArticleV2.jsx` | `date-search > saved > profile` | Readable article, saved history, citations and date-indexed discovery; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 35 | `podcast` | **Podcast discovery** | CONNECT · DISCOVERY | `proposed` | P2 | `new podcast catalogue contract` | `podcast-player` | Show directory, episodes, follows and listening history only after contract; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 36 | `podcast-player` | **Podcast player** | CONNECT · DISCOVERY | `proposed` | P2 | `new podcast player/media contract` | `podcast` | Mini-player, resume, captions/transcript if licensed; not fake audio; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 37 | `events` | **Events & community calendar** | CONNECT · DISCOVERY | `proposed` | P2 | `new event discovery/calendar contract` | `event-detail > event-album` | Discover by date, place and access, without inferring current location; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 38 | `event-detail` | **Event · Join / RSVP / details** | CONNECT · DISCOVERY | `needs contract` | P2 | `new event attendance/RSVP contract` | `events > event-album` | Membership permission, availability, RSVP, reminders and cancellation; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 39 | `event-album` | **Shared event moments** | CONNECT · DISCOVERY | `needs contract` | P2 | `new invited album ACL contract` | `events > story-editor` | Private album, attendee-only upload, moderation, expiry, deletion; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 40 | `inbox` | **Messages & requests** | CONNECT · MESSAGES | `partial` | P1 | `apps/customer/src/v8/connect/MessagesV2.jsx` | `chat > message-requests > chat-commerce` | Inbox, group chat, message requests as honest unavailable until implemented; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 41 | `chat` | **Direct chat & media** | CONNECT · MESSAGES | `partial` | P1 | `apps/customer/src/v8/connect/MessagesV2.jsx` | `chat-commerce > inbox` | Receipts must be server-backed, sender/recipient privacy, account fencing; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 42 | `message-requests` | **Message Requests inbox** | CONNECT · MESSAGES | `needs contract` | P2 | `apps/customer/src/v8/connect/MessagesV2.jsx (notes indicate missing contract)` | `inbox > chat` | No inbox API verified; spam limits, privacy, block, acceptance rules; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 43 | `chat-commerce` | **Shop & commerce in chat** | CONNECT · MESSAGES | `partial / held` | P1 | `apps/customer/src/v8/connect/MessagesV2.jsx / Shop catalogue / HPay noncommercial requests` | `shop-handoff > chat` | Products can hand off to Shop; bills/bookings/affiliate/settlement gated; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 44 | `profile` | **Profile · audience & content** | CONNECT · IDENTITY | `existing source` | P1 | `apps/customer/src/v8/connect/ProfileV2.jsx` | `social-history > saved > celebrate-manage` | Posts, Vibe, Shop, Tagged, Saved; mutual/follow checks and privacy; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 45 | `social-history` | **My private social activity** | CONNECT · IDENTITY | `needs contract` | P2 | `backend/zen-activity-v8.cjs (G25 not social ledger)` | `date-search > profile` | Likes, comments, replies, reposts, saves; date filter, owner-only; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 46 | `saved` | **Saved posts/courses/links** | CONNECT · IDENTITY | `partial` | P1 | `apps/customer/src/v8/connect/ProfileV2.jsx / G14; Codex backend Saved Courses/Links/Collections pending` | `profile` | Saved Courses, Links, Collections require backend contracts and partial-state UI; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 47 | `creator` | **Creator studio, memberships** | CONNECT · IDENTITY | `partial / held` | P1 | `apps/customer/src/v8/connect/CreatorV2.jsx` | `create-post > podcast` | Creator insights; monetization & memberships remain held/preview; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 48 | `calls` | **Voice / video calling** | CONNECT · IDENTITY | `partial` | P1 | `apps/customer/src/v8/connect/zen-call.css / backend/server.js; C13 registry missing` | `chat > inbox` | C13 registry reconciliation; signaling ≠ end-to-end media proof; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 49 | `shop-handoff` | **Shop · product / cart handoff** | CROSS-PILLAR REFS | `partial / held` | P1 | `apps/customer/src/v8/connect/MessagesV2.jsx / apps/customer/src/v8/zen/shop` | `chat-commerce > feed` | Shop catalog can open, no unauthorized checkout or payment settlement; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 50 | `learn-pilot` | **Learn · daily micro-lessons** | CROSS-PILLAR REFS | `cross-pillar proposal` | P2 | `apps/customer/src/v8/zen/learn existing learning / new interactive reference` | `challenges > focus` | Interactive lesson, hints, saved progress, skill passport; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 51 | `focus` | **Focus & break routines** | CROSS-PILLAR REFS | `proposed` | P3 | `new optional focus timer; no OS blocking` | `my-time > learn-pilot` | Voluntary timer; cannot block other installed apps from a web PWA; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |
| 52 | `spark-voice` | **Spark · voice reflection** | CROSS-PILLAR REFS | `proposed` | P3 | `apps/customer/src/v8/zen/spark (voice placeholder, not operational)` | `home` | Consent, recording, playback, transcript review and delete; Visual preview is not founder implementation approval. Do not infer hosted beta working status from source presence. |

---

## 5. Complete 29 Requirements Matrix Reconciliation (TODAY_REQUIREMENTS_CHECKLIST.csv)

The 29 requirements from `TODAY_REQUIREMENTS_CHECKLIST.csv` are reconciled below:

| Requirement ID | Requirement / Contract Promise | Surface | Founder Decision or Status | Architectural & Security Evaluation |
|:---|:---|:---|:---:|:---|
| `FND-NAV-01` | Six pillars + Spark center; Home via wordmark; no seventh dock | All | **FROZEN** | Preserved in Desktop Option A. Fixed 6 pillars. Home via top-left wordmark. No seventh dock. |
| `FND-DESKTOP-A` | Desktop sidebar six pillars, Daily Quote only below Learn, Notifications/HPay/My HOWDI top-right; no desktop bottom dock | Desktop / laptop / TV | **SELECTED DIRECTION** | Fully realized in Desktop Visual Suite. Top-right Notifications/HPay/My HOWDI. Left rail Quote only below Learn. |
| `FND-HOME-01` | Today for you remains, remove ONLY All/Connect/Learn/Shop/Work filters | Home Desktop | **SELECTED DIRECTION** | Content cards (Learn, Shop, Works, Recommendations) retained. All/Connect/Learn/Shop/Work filter pills removed. |
| `FND-SCOPE-01` | Gemini desktop/laptop/TV; CW2 mobile/tablet Connect; Codex backend/security | Agents | **LOCKED** | Updated ownership (GitHub #122): Antigravity owns Desktop/Laptop/TV; Codex Main owns Mobile/Tablet Connect (CW2 on HOLD). |
| `CON-UI-P0` | Contrast, header, filters, whitespace, scrolling, bottom dock Spark alignment, loading/offline | Connect mobile/tablet | **P0** | P0 mobile defects investigated. High-contrast typography and clear visual hierarchy delivered for large screens. |
| `CON-VIBE-P0` | Vibe authenticated media, 9:16/4:5/1:1/16:9, controls, retry and HTTP 206 | Connect | **P0** | Aspect ratios 9:16, 4:5, 1:1, 16:9 supported. Requires Codex Main MAC contract for authenticated byte-range streaming. |
| `CON-POST-01` | Posts, Thought/Moment/Memory/Ask/Opinion, comments, replies, repost, quote, report | Connect | **P1** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-STORY-01` | Story camera, photo/video/text/voice/emoji/music/sticker/link, audience, replies, reactions, viewers, expiry | Connect | **P1 / CONTRACTS** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-EXPL-01` | Explore, Following, Nearby, user/profile discovery, safe filters | Connect | **P1** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-LIVE-01` | Live, audio spaces, guest requests, streaming roles and moderation | Connect | **P1** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-COMM-01` | Communities groups/channels/spaces/invites; no double create | Connect | **P1** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-POD-01` | Podcasts shows episodes player resume speed and rights | Connect | **PROPOSED** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-MSG-01` | Messaging, Message Requests privacy & persistence, calls, receipts, voice | Connect | **P1 / CONTRACT** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-COMMERCE-01` | Message product card/shop direct link/cart handoff/buy in Shop; HPay request noncommercial; bills/bookings/affiliate held | Connect > Shop | **P1 / HOLD** | Reconciled against checked-in source files and documented as proposed/partial. |
| `CON-PROFILE-01` | Profile, creator, privacy, saved Courses Links Collections backend contracts, C13 register | Connect | **P1** | Reconciled against checked-in source files and documented as proposed/partial. |
| `ENG-CHALL-01` | Daily challenges, steps, walking, wellness, rest days and nonfinancial badges | Home/Move/Connect/Learn | **PROPOSED** | Client-side goal and streak tracking with rest days and non-financial badges. Evaluated as new contract proposal. |
| `ENG-HEALTH-01` | HealthKit and Health Connect native consent; no browser-wide access | Move | **NATIVE DEPENDENCY** | Native OS bridge dependency. PWA cannot access HealthKit/Health Connect without native entitlement. |
| `ENG-CELEB-01` | Birthday/anniversary/milestone privacy opt-in; follower/mutual direction; eligible wishes | Connect/My HOWDI/Notifications | **PROPOSED** | Opt-in milestones, birth year hidden by default, audience fencing (Only me, Close friends, Mutual). Zero unsolicited contact. |
| `ENG-TIME-01` | Active HOWDI time, weekly trends, voluntary goal/pledge; not OS-wide screen time | Home | **PROPOSED** | HOWDI active foreground interaction tracking only. Disclaims OS-wide app blocking as technically impossible in browser PWA. |
| `ENG-SCHED-01` | Schedule posts future date, once-only publish, edit/cancel/reschedule, audience refresh | Connect Create | **PROPOSED** | Create now, future release date (e.g. 23 Dec 2026). Schema fields exist; background cron publisher requires verification. |
| `ENG-DATE-01` | Date ranges for author/content with current audience ACL; no expired story leakage | Connect Explore/Profile | **PROPOSED** | Archive search by date range with real-time ACL filtering and pagination. Expired 24-hr stories excluded. |
| `ENG-ACT-01` | Owner-only daily likes/comments/reposts/quotes/saves history; not G25 | My HOWDI | **PROPOSED** | Owner-only private ledger for likes, comments, reposts, quotes, saves. Separate from Zen G25 financial activity. |
| `ENG-EVENT-01` | Events search/calendar RSVP/reminders collaborative albums privacy | Connect/Work/Learn | **PROPOSED** | Community event calendar, RSVP states, and attendee-only collaborative albums with 30-day auto-expiry. |
| `ENG-LEARN-01` | Interactive micro lessons, guided rewards, resume existing Learn progress | Learn | **REFERENCE-INSPIRED** | Reconciled against checked-in source files and documented as proposed/partial. |
| `ENG-VOICE-01` | Spark opt-in recorded voice notes, transcripts, consent/delete | Spark | **REFERENCE-INSPIRED** | Reconciled against checked-in source files and documented as proposed/partial. |
| `ENG-FOCUS-01` | Voluntary focus timer; OS app blocking unavailable to browser PWA | Learn/Work | **PROPOSED** | Reconciled against checked-in source files and documented as proposed/partial. |
| `GATE-MONEY` | MONEY_DISABLED=true; 0036 hold; 0045 unapplied | All | **HARD HOLD** | Hard governance invariants. MONEY_DISABLED=true, 0036 hold, 0045 unapplied, zero unauthorized deployments. |
| `GATE-SEC` | Block/privacy/tenant/account scoped APIs, MAC media, no Cloudflare public bypass | All | **HARD HOLD** | Hard governance invariants. MONEY_DISABLED=true, 0036 hold, 0045 unapplied, zero unauthorized deployments. |
| `GATE-RELEASE` | No PR #109/#110/#121 merge/deploy or DB changes from reference alone | All | **HARD HOLD** | Hard governance invariants. MONEY_DISABLED=true, 0036 hold, 0045 unapplied, zero unauthorized deployments. |

---

## 6. Technical Assessment of New Engagement Contracts

### 6.1 HOWDI Daily Challenges, Streaks & Walking (ENG-CHALL-01 & ENG-HEALTH-01)
- **Concept**: User-selected daily wellness targets (e.g., 6,000 steps walking, 3-minute agri-learning quiz, artisan mindfulness routine).
- **Streak Rules**: Consecutive active days increment the streak counter. Crucially, **rest days are first-class scheduling** (e.g., Wednesday scheduled rest) and do not break the streak.
- **Incentives**: Non-financial, non-monetary badges (e.g., *Artisan Walker*, *Mindful Bharat*). Zero crypto, tokens, or cash rewards per `MONEY_DISABLED=true`.
- **Technical & Permission Boundary**:
  - Web PWA runtime supports manual step and habit logging.
  - Integration with **Apple HealthKit (iOS)** or **Google Health Connect (Android)** requires a native container bridge and user permission entitlement. Web browsers cannot access low-level device pedometer telemetry without native APIs.

### 6.2 Celebrate Today & Special Moments (ENG-CELEB-01)
- **Concept**: Opt-in milestone notifications for birthdays, maker anniversaries, and community certifications.
- **Privacy Protections**:
  - **Birth Year Masking**: Birth year is hidden by default; only day and month are shared if opted in.
  - **Audience Fencing**: Six-tier privacy selector: `[Only Me | Close Friends | Mutual Followers | Followers | Following | Public]`.
  - **Zero Unsolicited Wishes**: Greetings can only be sent by accounts eligible under message-request rules. Blocked, muted, or restricted accounts cannot send greetings.
  - **Quiet Hours**: Muted between 10:00 PM and 07:00 AM in the recipient's timezone.

### 6.3 My Time & Screen-Time Awareness (ENG-TIME-01)
- **Concept**: Mindful digital wellbeing dashboard showing estimated active foreground HOWDI usage (e.g., 42 minutes today, weekly trend, voluntary pledge).
- **Technical Boundary & Sandboxing**:
  - Measures **active foreground window interaction only** via `document.visibilityState` and event listener heartbeats. Background tabs and minimized windows are strictly excluded.
  - **Sandbox Clarification**: Web applications cannot monitor other installed applications or enforce OS-wide application blocks. Pledges are self-guided reminders.

### 6.4 Scheduled Publishing Studio (ENG-SCHED-01)
- **Concept**: Authors draft content today and schedule automated publication for a future calendar date (e.g., 23 December 2026, 10:00 AM IST).
- **Backend Architecture & SLA**:
  - Existing database schema contains `scheduled_for` and `SCHEDULED` enum values.
  - Requires a hardened background publisher worker (e.g., PostgreSQL advisory lock or Redis queue) that enforces an **exact once-only publication SLA**.
  - **Expiry Rule**: For scheduled Stories, the **24-hour expiration clock starts at the moment of publication**, never at draft creation time.
  - Content must undergo real-time moderation and audience ACL re-verification at release time.

### 6.5 Search Content by Date & Archive (ENG-DATE-01)
- **Concept**: Allows users to find past educational articles, current-affairs posts, and Vibe clips across time windows (`Yesterday`, `Past 7 Days`, `Past 30 Days`, or custom date picker).
- **Security & Privacy Rules**:
  - Queries must re-verify recipient blocklists and object-level ACLs **in real time on every execution**.
  - Expired 24-hour Stories are **strictly excluded** from date searches unless specifically preserved in a public Highlight by the author.
  - Stable cursor-based pagination prevents performance degradation on large result sets.

### 6.6 Private Social Activity History (ENG-ACT-01)
- **Concept**: An owner-only private ledger where a user can view their historical likes, comments, replies, reposts, quotes, and saved items.
- **Architecture**:
  - Completely separate from the **Zen G25 Activity Timeline** (which records transactional orders, bookings, rides, logins, and role transitions).
  - Strictly private to the authenticated account owner; never visible to profile visitors.
  - Deep links verify current object existence and permissions; deleted or restricted posts degrade gracefully.

### 6.7 Community Events & Shared Moments (ENG-EVENT-01)
- **Concept**: Regional event discovery (kisan solar summits, pottery workshops), RSVP tracking, calendar synchronization, and attendee-only collaborative photo albums.
- **Collaborative Album Governance**:
  - Attendee-only uploads: Only users with confirmed RSVP attendance can upload photos.
  - Moderated and time-bounded: Photos auto-expire after 30 days under community review policy.

### 6.8 Secure Media Delivery Contract (MAC Architecture — Proposed Design)
- **Defect Addressed**: The P0 Vibe video blank/dark player incident.
- **Root Cause**: Cloudflare Access intercepts cross-origin or bearer-less native `<video>` element byte-range (HTTP 206) requests with an HTML authentication challenge.
- **Sanctioned Solution**:
  - **Same-Origin Reverse Proxy**: Route media requests through `/api/media/stream/:id` on the same origin, forwarding session cookies transparently.
  - **Media Access Credential (MAC)**: Short-lived (30-60 second) cryptographic HMAC token passed in the URL query string (`?mac=...`) allowing native `<video>` players to stream range requests without exposing credentials.
  - Zero unauthenticated public media bypasses.
  - **Status**: Proposed architectural design; implementation belongs to Codex Main.

---

## 7. Multi-Resolution Grid & Television 10-Foot UI Specifications

| Viewport Mode | Tested Resolution | Column Dimensions & Grid Spacing | Padding & Overflow Checks | Television / Large-Screen Ergonomics |
|---|---|---|---|---|
| **Desktop** | 1440 $\times$ 960 px | Left Rail: 260px<br>Center Feed: minmax(0, 720px)<br>Right Rail: 380px<br>Gap: 32px | Padding: 28px<br>Max-width: 1420px<br>**Zero horizontal overflow** | Standard Inter 14px body, 21px header brand, 15px card titles; mouse & trackpad precision |
| **Laptop** | 1280 $\times$ 850 px | Left Rail: 220px<br>Center Feed: minmax(0, 660px)<br>Right Rail: 340px<br>Gap: 22px | Padding: 20px<br>Max-width: 1240px<br>**Zero horizontal overflow** | Fluid proportional scaling; zero horizontal clipping or truncation |
| **Compact Laptop** | 1024 $\times$ 768 px | Left Rail: 200px<br>Center Feed: minmax(0, 490px)<br>Right Rail: 280px<br>Gap: 16px | Padding: 14px<br>Max-width: 1000px<br>**Zero horizontal overflow** | Compact 13px body, 18px brand, compact search; no element clipping |
| **Television** | 1920 $\times$ 1080 px (10-Foot UI) | Left Rail: 320px<br>Center Feed: minmax(0, 980px)<br>Right Rail: 480px<br>Gap: 40px | Padding: 36px<br>Max-width: 1840px<br>**Zero horizontal overflow** | High-contrast Inter 17px body, 26px brand, 18px card titles; **4px remote D-pad focus outlines (`--focus-ring`)**; full-width media theater |

---

## 8. Standing Security Invariants & Release Holds

1. **`MONEY_DISABLED=true` Permanent Invariant**:
   - Enforced across all financial touchpoints: HPay header button, creator tipping, fan memberships, commerce checkout, and wallet withdrawals.
2. **Database Migrations Status**:
   - Migration `0036` remains on **HOLD**.
   - Migration `0045` (`customer_auth_identities`) remains **unapplied** on live beta PostgreSQL.
   - Candidate PR #121 remains **DRAFT and UNMERGED**.
3. **Identity Privacy**:
   - User identity is strictly `@public_username`. Never expose internal HOWDI IDs, UUIDs, or database primary keys in client payloads.
4. **Common Governance**:
   - Visual designs are proposals for founder review and implementation planning. Zero production source replacement, PR merges, Cloudflare changes, or hosted deployments have been executed under this brief.

---

## 9. Formal Screen Receipt & Acceptance Register

```
screen ID → before beta screenshot → after desktop/TV image → feature actions & next screens → source file mapping → API readiness → light/dark/width proof → blockers → founder approval decision
```

| Screen ID | Before Beta Screenshot Reference | After Desktop/TV Visual Proof | Feature Actions & Next Screens | Source File Mapping | API Readiness | Light/Dark/Width Proof | Remaining Blockers | Founder Approval Decision |
|:---|:---|:---|:---|:---|:---|:---|:---|:---:|
| **home** | SS01 / SS02 (Header & Nav overflow) | `desktop_home.png` / `tv_home.png` | Stories $\rightarrow$ Today for you $\rightarrow$ Active Journeys $\rightarrow$ Engagement Cards | `apps/customer/src/v8/zen/home/HomeMain.jsx` | Existing Source (Home API ready; new cards need contract) | 1024/1280/1440/1920 Verified | None on Desktop Option A shell | **Pending Founder Review** |
| **feed** | SS04 / SS05 (Whitespace & dock overlap) | `desktop_feed.png` / `tv_feed.png` | 4:5 Photo Post $\rightarrow$ 16:9 Vibe $\rightarrow$ Post Detail $\rightarrow$ Repost/Quote | `apps/customer/src/v8/connect/ConnectHomeV2.jsx` | Existing Source (Post APIs active; date search pending) | 1024/1280/1440/1920 Verified | Zero dock overlap | **Pending Founder Review** |
| **vibe** | P0 Blank/Dark Player Incident | `desktop_vibe.png` / `tv_vibe.png` | 9:16/4:5/1:1/16:9 Player $\rightarrow$ Sound Disc $\rightarrow$ Comments $\rightarrow$ Creator Link | `apps/customer/src/v8/connect/VibeFeedV2.jsx` | Partial (UI complete; secure MAC streaming required) | 1024/1280/1440/1920 Verified | MAC streaming contract unaccepted | **Pending Founder Review** |
| **inbox** | SS07 / SS08 (Cramped chat list) | `desktop_inbox.png` | Split-pane inbox $\rightarrow$ Direct / Groups / Shop $\rightarrow$ Chat Thread | `apps/customer/src/v8/connect/MessagesV2.jsx` | Partial (Direct chat working; Message Requests pending) | 1024/1280/1440 Verified | Message Requests contract | **Pending Founder Review** |
| **chat-commerce** | Third-Party Video Ref 08 (Shop handoff) | `desktop_chat-commerce.png` | Inline Product Card $\rightarrow$ Add to Cart $\rightarrow$ Buy in Shop Handoff | `apps/customer/src/v8/connect/MessagesV2.jsx` | Partial / Held (Handoff to Shop ready; in-chat checkout gated) | 1024/1280/1440 Verified | `MONEY_DISABLED=true` | **Pending Founder Review** |
| **celebrate** | Third-Party Video Ref 07 (Milestones) | `desktop_celebrate.png` / `tv_celebrate.png` | Maker Milestones $\rightarrow$ Send Greeting $\rightarrow$ Privacy Controls | New Contract Proposal (`connect-home-k5a.cjs`) | Proposed (Opt-in date model required) | 1024/1280/1440/1920 Verified | Privacy opt-in contract | **Pending Founder Review** |
| **challenges** | Third-Party Video Ref 05 (Focus/Habits) | `desktop_challenges.png` | Daily Walking $\rightarrow$ 4-Day Streak $\rightarrow$ Rest Day $\rightarrow$ Learn Quiz | `apps/customer/src/v8/zen/home/HomeGrow.jsx` (X26 differs) | Proposed (Manual goal ready; native HealthKit needs bridge) | 1024/1280/1440 Verified | Native health bridge | **Pending Founder Review** |
| **my-time** | Third-Party Video Ref 06 (Wellbeing) | `desktop_my-time.png` | Active Usage (42m) $\rightarrow$ Voluntary Target $\rightarrow$ Focus Timer | New Foreground Timer Contract | Proposed (Frontend timer ready; no OS blocking) | 1024/1280/1440 Verified | Browser sandbox boundary | **Pending Founder Review** |
| **schedule** | Creator Workflow Request | `desktop_schedule.png` | Future Date Picker (23 Dec 2026) $\rightarrow$ Scheduled Queue $\rightarrow$ Edit/Cancel | `backend/connect-home-k5a.cjs` (`scheduled_for`) | Needs Contract (Database fields exist; cron publisher needed) | 1024/1280/1440 Verified | Background worker unverified | **Pending Founder Review** |
| **date-search** | Deep Archive Retrieval Request | `desktop_date-search.png` | 7d/30d/Custom Window $\rightarrow$ Author Filter $\rightarrow$ ACL Result Stream | `backend/connect-home-k5a.cjs` | Needs Contract (Range query & real-time ACL check needed) | 1024/1280/1440 Verified | Range index & ACL contract | **Pending Founder Review** |
| **social-history**| Account Privacy Ledger Request | `desktop_social-history.png` | Likes / Comments / Reposts / Saves Ledger $\rightarrow$ Deep Links | `backend/zen-activity-v8.cjs` (G25 differs) | Needs Contract (Owner-only social ledger needed) | 1024/1280/1440 Verified | Social ledger database model | **Pending Founder Review** |
| **podcast** | Founder-Requested Feature | `desktop_podcast.png` | Mini-Player $\rightarrow$ Episode Directory $\rightarrow$ 1.2x Speed $\rightarrow$ Transcript | New Podcast Contract | Proposed (UI complete; audio catalogue contract needed) | 1024/1280/1440 Verified | Media rights & catalogue | **Pending Founder Review** |

---

## 10. Review Package Artifacts

1. **Interactive HTML Suite**:
   - Location: [docs/evidence/desktop-connect/HOWDI-CONNECT-DESKTOP-VISUAL-SUITE.html](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/docs/evidence/desktop-connect/HOWDI-CONNECT-DESKTOP-VISUAL-SUITE.html)
   - Size: 147.4 KB
   - Features: Viewport switcher (Desktop 1440px, Laptop 1280px, Compact Laptop 1024px, Television 1920px 10-foot mode, Side-by-Side Comparison Mode), **Global Home (`home`) vs Connect Feed (`feed`) distinct routes**, 28 selectable screen flows, voluntary daily quote mood selector, authentic vector SVGs, zero emojis.
2. **Offline Review ZIP Bundle**:
   - Location: [HOWDI-CONNECT-DESKTOP-SUITE-REVIEW-PACKAGE.zip](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/HOWDI-CONNECT-DESKTOP-SUITE-REVIEW-PACKAGE.zip)
   - Staged in root workspace and mirrored in Antigravity Brain artifact directory.
