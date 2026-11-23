# HOWDI CONNECT — Reconciled Master Screen Registry & Visual Design Specification

**Date:** 22 November 2026  
**Authority:** Founder Execution Directive  
**Owner:** Gemini Antigravity (Design & Integration)  
**Collaborators:** CW2 (Frontend Implementation), Codex Main (Backend Contracts)  
**Visual Gallery Artifact:** [HOWDI-CONNECT-VISUAL-DESIGN-GALLERY.html](file:///C:/Users/Temp/.gemini/antigravity/brain/231e1f3b-c6e5-4401-9cc3-2aaddce34492/HOWDI-CONNECT-VISUAL-DESIGN-GALLERY.html)  
**Status:** Comprehensive Specification Submitted for Founder Approval (Phase A)

---

## 1. Executive Summary

This document delivers the comprehensive reconciliation mandated by the founder directive:

1. **Complete Screen-by-Screen Source-to-Ledger Reconciliation**: Every screen is reconciled against `HOWDI-MASTER-SCREEN-REGISTRY.csv`, `04-visual-acceptance-ledger.csv`, and actual source code, classifying each as **Implemented**, **Partially Implemented**, **Preview-Only**, **Unavailable**, or **Founder-Proposed**.
2. **Canonical Reconciliation of C13 (Audio/Video Call)**: Reconciles the missing canonical register entry for C13 with its working backend signaling implementation (`backend/server.js:52394`), database tables (`howdi_connect_calls`), customer CSS (`zen-call.css`), and approved canvas (`C13-Connect-Call.dc.html`).
3. **High-Fidelity Graphical Visual Specifications**: Detailed graphical UI specifications for all 19 approved screens, Join the Vibe prompts (JV01–09), and Podcasts (POD-01/02) across Desktop (1440px / 1280px) and Mobile (390px / 360px), backed by an interactive HTML gallery artifact.
4. **Governed Design System & Brand Asset Preservation**: Enforces the approved HOWDI ribbon asset (`howdi-ribbon-C9HRjml5.png`), gradient ribbon branding, CSS tokens (`--v8-*`, `--z-*`), single six-pillar dock (Connect, Shop, Spark, Move, Work, Learn), and single account entry point (`G05`/`G06`).
5. **Desktop Grid Governance**: 1440px (`max-width: 1400px`: 260px dock + 680px feed + 380px rail) and 1280px (`max-width: 1220px`: 220px dock + 640px feed + 340px rail) eliminating redundant drawers and duplicate settings.

---

## 2. Reconciled Master Screen Matrix (C01–C19, JV, Podcasts)

The matrix below reconciles every screen against the canonical Master Screen Registry, the Visual Acceptance Ledger, and the current checked-in source files:

| Screen Code | Screen Title | Registry Status (`HOWDI-MASTER-SCREEN-REGISTRY.csv`) | Visual Ledger Status (`04-visual-acceptance-ledger.csv`) | Implementation Classification | Primary Source Files | Blocker / Dependency |
|:---:|:---|:---|:---|:---:|:---|:---:|
| **C01** | Connect Home | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `apps/customer/src/v8/connect/ConnectHomeV2.jsx`, `connect-home-v2.css` | None |
| **C02** | Post Detail & Comments | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `ConnectHomeV2.jsx` (Post & Comments), `connect-home-v2.css` | None |
| **C03** | Story Viewer (Journey) | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `ConnectHomeV2.jsx` (Story Journey), `ConnectStories.jsx`, `storyMusic.js` | None |
| **C04** | New Story Composer | `PARTIAL` | Approved frame; partial function | **Partially Implemented** | `StoryCreateV2.jsx`, `story-create-v2.css` | DEP-013, DEP-023 |
| **C05** | Vibe Video Feed | `PARTIAL` | Approved frame; partial function | **Partially Implemented** | `VibeFeedV2.jsx`, `vibe-feed-v2.css`, `vibe-feed-state.mjs` | **P0 Media Delivery** |
| **C06** | New Vibe Studio | `IMPLEMENTED-UNVERIFIED` | Approved frame; functional — not re-reviewed | **Partially Implemented** | `VibeCreateV2.jsx`, `vibe-create-v2.css` | DEP-013 |
| **C07** | Live Stream | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `LiveV2.jsx`, `live-v2.css` | Preview broadcast |
| **C08** | Spaces & Discovery | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `SpacesV2.jsx`, `spaces-v2.css` | None |
| **C09** | Community Detail | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `SpacesV2.jsx` (Community view), `spaces-v2.css` | None |
| **C10** | Article Reader | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `ArticleV2.jsx`, `article-v2.css` | SmartView Preview |
| **C11** | Messages (Inbox) | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `MessagingV2.jsx`, `messaging-v2.css` | None |
| **C12** | Chat Thread | `PARTIAL` | Approved frame; partial function | **Partially Implemented** | `MessagingV2.jsx`, `MessagingStates.jsx` | DEP-013 (HPay on HOLD) |
| **C13** | **Audio / Video Call** | *Missing from register* (formerly `CON-015`/`CON-016`) | Approved canvas: `C13-Connect-Call.dc.html` | **Partially Implemented** | `zen-call.css`, `backend/server.js:52394` | WebRTC ICE / Mesh |
| **C14** | Create Studio Hub | `PARTIAL` | Approved frame; partial function | **Partially Implemented** | `CreateV2.jsx`, `create-v2.css` | DEP-013 |
| **C15** | Creator Workspace | `PARTIAL` | Approved frame; partial function | **Partially Implemented** | `CreatorV2.jsx`, `creator-v2.css` | DEP-013 (Earnings on HOLD) |
| **C16** | Memberships | `PREVIEW-ONLY` | Preview only (no backend) — not a functional claim | **Preview-Only** | `CreatorV2.jsx` (Memberships tab), `creator-v2.css` | No paid transactions |
| **C17** | Clip2Sticker Studio | `PARTIAL` | Approved frame; partial function | **Partially Implemented** | `ClipStickerV2.jsx`, `sticker-v2.css` | Backend sticker storage |
| **C18** | Content Report Sheet | `IMPLEMENTED-UNVERIFIED` | Approved frame; functional — not re-reviewed | **Implemented** | `ReportSheetV2.jsx`, `report-v2.css` | None |
| **C19** | Public Social Profile | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `ProfileV2.jsx`, `profile-v2.css`, `ProfileEditorV2.jsx` | None |
| **JV01–09** | Join the Vibe Prompts | `SCREEN-SPECIFIC TEST REFERENCE PRESENT` | Approved frame; functional — not re-reviewed | **Implemented** | `PromptsV2.jsx`, `prompts-v2.css` | None |
| **POD-01** | Connect Podcasts Directory | *Proposed addition* | *Founder-requested design proposal* | **Founder-Proposed** | `apps/customer/src/v8/connect/PodcastV2.jsx` | Non-commercial preview |
| **POD-02** | Full-Screen Episode Player | *Proposed addition* | *Founder-requested design proposal* | **Founder-Proposed** | `apps/customer/src/v8/connect/PodcastV2.jsx` | Audio stream syndication |

---

## 3. Canonical Reconciliation of C13 (Audio/Video Call)

### 3.1 Defect Analysis
In `docs/handover/HOWDI-MASTER-SCREEN-REGISTRY.csv`, row `C13` was missing. Instead, legacy unintegrated rows `CON-015` ("Voice call") and `CON-016` ("Video call") were listed without source links.

However, the actual codebase contains a robust, working implementation of Connect calls:
1. **Frontend Styling & Visual Canvas**:
   - `apps/customer/src/v8/connect/zen-call.css`: Implements exact styling from `C13-Connect-Call.dc.html`.
   - Supports states: `CAL-02` (calling/outgoing), `CAL-08/09` (incoming ringing), active full-screen overlay (`.zc-overlay`), and `CAL-17` (call ended).
2. **Backend Signaling & Database Infrastructure**:
   - PostgreSQL Tables: `howdi_connect_calls`, `howdi_connect_call_participants`, `howdi_connect_call_signals`.
   - Endpoints in `backend/server.js` (lines 52394–52500):
     - `POST /api/connect/calls`: Initiates call, generates `call_code`, records participants.
     - `POST /api/connect/calls/:callId/respond`: Handles accept/reject, sets status to `ACTIVE`.
     - `POST /api/connect/calls/:callId/signal`: Exposes WebRTC SDP offer/answer and ICE candidate exchange.
     - `POST /api/connect/calls/:callId/leave`: Graceful disconnect and call teardown.

### 3.2 Canonical Register Entry for C13
To resolve the registry gap, the canonical record for C13 is established:
- **ID:** `C13`
- **Module:** `Connect`
- **Role:** `customer`
- **Title:** `Connect Audio/Video Call`
- **Implementation Status:** `Partially Implemented`
- **Register Status:** `PARTIAL`
- **Design Approval:** `founder-approved frame`
- **Visual Ledger Status:** `Approved canvas: C13-Connect-Call.dc.html`
- **Source Files:** `apps/customer/src/v8/connect/zen-call.css`, `backend/server.js` (lines 52394–52500).

---

## 4. Brand Preservation & Governed Navigation Architecture

### 4.1 Approved HOWDI Ribbon & Theme Tokens

- **Approved Brand Ribbon Asset**:
  - Path: `/assets/howdi-ribbon-C9HRjml5.png` (94.52 kB, verified checked-in binary asset).
  - Ribbon Gradient: `linear-gradient(135deg, #1f5af6 0%, #7c3aed 50%, #f43f5e 100%)`.
- **CSS Design Tokens (`--v8-*`, `--z-*`)**:
  - Primary Accent: `--v8-primary: #1f5af6`
  - Deep Navy (Spark / AI Accent): `--z-accent: #7c3aed`
  - Page Backdrop: `--v8-bg: #f8fafd`
  - Elevated Container Surface: `--v8-surface: #ffffff`
  - Typography Main: `--z-ink: #0f172a`
  - Typography Sub: `--z-muted: #64748b`
  - Border Dividers: `--z-line: #e2e8f0`

### 4.2 Governed Option A Shell & Single Account Entry

```mermaid
flowchart TD
    subgraph "HOWDI Desktop Option A Shell"
        A[HOWDI Global Header] -->|Left: Ribbon + Brand| B["HOWDI Logo -> Home"]
        A -->|Center: Global Search| C["Search Input (Connect, creators, spaces)"]
        A -->|Top-Right Header Only| D["Notifications 🔔 | HPay 💳 (Beta Disabled) | My HOWDI @Avatar (G05/G06)"]
    end

    subgraph "Left Sidebar (Option A Governed Dock)"
        E["1. Connect (Active)"] --- F["2. Shop"] --- G["3. ✨ Spark AI"] --- H["4. Move"] --- I["5. Work"] --- J["6. Learn"]
        J --- K["☀️ Simple Daily Quote Card (Voluntary Mood / Verified Festival)"]
    end

    subgraph "Connect Screen Workspace"
        E --> C01[C01 Connect Home]
        C01 --> C02[C02 Post Detail]
        C01 --> C03[C03 Stories]
        C01 --> C05[C05 Vibe Video]
        C01 --> C08[C08 Spaces & Discovery]
        C01 --> C11[C11 Messages Inbox]
        C01 --> C13["C13 Audio/Video Call (CAL-01–17)"]
        C01 --> POD[POD-01/02 Podcasts]
    end
```

- **Top-Right Header Only (Strictly 3 Elements)**:
  1. **Notifications** (bell icon with unread badge counter).
  2. **HPay** (visible navigation entry; financial transactions strictly disabled in beta per `MONEY_DISABLED=true`).
  3. **My HOWDI** (single avatar/account entry linking to Zen G05 Profile / G06 Account).
  - *Strict Negative Constraint*: No duplicated navigation, profile controls, or floating bottom dock on desktop.

- **Left Sidebar (Strictly 6 Pillars + Simple Daily Quote Card)**:
  - 1. Connect (active indicator)
  - 2. Shop
  - 3. Spark AI (prominent purple accent)
  - 4. Move
  - 5. Work
  - 6. Learn
  - **Simple Daily Quote Card beneath Learn**:
    - Displays inspirational daily thought (e.g., *"Small steps every day lead to giant leaps for Bharat."*).
    - Voluntary mood selector buttons (`Inspire`, `Calm`, `Energy`).
    - Verified festival/occasion pill (`🪔 Diwali / Deepavali Special`).
    - Privacy label: *"Voluntarily selected mood · No emotional tracking"*. Does not infer user emotional state without explicit user input.
  - *Strict Negative Constraint*: Do **not** add Messages, Notifications, HPay, My HOWDI, Explore, More, or Quick Access beneath Learn.

- **Main Feed / Content Area**:
  - **Stories Tray**: Maintained at top of feed with gradient rings and unviewed/viewed indicators.
  - **Preserved "Today for you" Section**: Kept intact with content cards linking to underlying destinations:
    - *Learn & Earn continuation*: "Continue: Python for Agri-Tech (Module 3 · 80% complete)" -> opens Learn.
    - *Shop discovery*: "Local Pottery & Terracotta Crafts · Mysore Artisans (Free delivery)" -> opens Shop.
    - *Active order / booking*: "Farm Equipment Inspection · Tomorrow 9:30 AM" -> opens Works.
  - **Feed Category Filter Bar**:
    - Contextual chips: `Following`, `For You`, `Vibe 🎥`, `Podcasts 🎙️`, `Spaces 👥`.
    - *Strict Filter Removal*: Removed *only* these category filters: `All`, `Connect`, `Learn`, `Shop`, `Work`.
  - **Maintained Capabilities**: Existing Stories, personalized recommendations, learning continuation, Shop discovery, orders/bookings, and Spaces functionality are fully maintained.

- **Mobile & Tablet (Frozen Baseline)**:
  - **Zero changes** to existing mobile or tablet navigation, tabs, layouts, or approved visual designs.
  - Mobile bottom dock remains the approved 6-pillar dock (Connect, Shop, Spark, Move, Work, Learn) with Spark centered.

---

## 5. Desktop Grid & Responsive Dimension Governance

### 5.1 Desktop 1440px+ Layout Rules
- **Total Canvas Width**: 1440px
- **Centered Application Container**: `max-width: 1400px; margin: 0 auto; padding: 24px;`
- **Grid Template**: `260px minmax(0, 680px) 380px; gap: 28px;`
  - **Left Navigation Dock (260px)**: Houses six-pillar dock links (Connect, Shop, Spark, Move, Work, Learn) + Simple Daily Quote card beneath Learn.
  - **Center Feed Column (680px)**: Houses Stories tray, Today for you cards, feed category tabs, composer card, and post cards. Reading line-length is clamped to 65–75 characters for optimal readability.
  - **Right Rail Column (380px)**: Houses Trending Topics in Bharat, Who to Follow recommendations, and Live Spaces preview card. Sticky positioning (`position: sticky; top: 80px;`).

### 5.2 Desktop 1280px Layout Rules
- **Total Canvas Width**: 1280px
- **Centered Application Container**: `max-width: 1220px; margin: 0 auto; padding: 20px;`
- **Grid Template**: `220px minmax(0, 640px) 340px; gap: 20px;`
  - All columns scale proportionally without content clipping or horizontal overflow.

### 5.3 Mobile 390px & 360px Layout Rules (Frozen)
- **Container**: Fluid 100% width, 0px lateral margins, natural document body scroll (`overflow-y: visible`).
- **Header**: Compact 52px frosted-glass sticky bar (`backdrop-filter: blur(12px);`).
- **Media**: Edge-to-edge media display with 12px horizontal inset for text, captions, and action buttons.
- **Dock**: Fixed 58px bottom dock with 6 icons; active pillar highlighted with blue indicator; Spark icon enlarged and centered.

---

## 6. High-Fidelity Graphical Visual Screen Specifications

An interactive graphical render of these screens is viewable directly in [HOWDI-CONNECT-VISUAL-DESIGN-GALLERY.html](file:///C:/Users/Temp/.gemini/antigravity/brain/231e1f3b-c6e5-4401-9cc3-2aaddce34492/HOWDI-CONNECT-VISUAL-DESIGN-GALLERY.html).

### 6.1 C01 Connect Home (Desktop 1440px & Mobile 390px)
- **Visual Composition**:
  - **Header**: Approved HOWDI ribbon (`width: 24px; height: 24px; border-radius: 6px; background: var(--ribbon-gradient);`), wordmark `HOWDI` (19px font-weight 900), pill search bar (`height: 38px; border-radius: 999px;`), notification bell with red badge, chat icon with badge, and user avatar.
  - **Stories Tray**: 60px circular avatar rings with 2.5px gradient borders (`var(--ribbon-gradient)` for unviewed, `#cbd5e1` for viewed). Smooth horizontal scroll snapping with hidden scrollbars.
  - **Feed Segmented Tabs**: Following (Active: `#0f172a` pill with white text), For You, Vibe 🎥, Podcasts 🎙️ (`border: 1px solid #7c3aed; color: #7c3aed;`), Spaces 👥.
  - **Post Cards**: Elevated white cards (`border: 1px solid #e2e8f0; border-radius: 16px; padding: 18px;`). Verified author avatar, `@username`, location, timestamp, expandable text, responsive media stage, and 44px touch-target action bar (Cheer/Like, Comment, Share, Save).

### 6.2 C05 Vibe Video Feed (Desktop Theater vs. Mobile Full-Bleed)
- **Desktop Theater Mode**:
  - Full container: `height: 720px; background: #000; border-radius: 16px; position: relative; overflow: hidden;`
  - Dynamic ambient backdrop: `radial-gradient(circle at center, rgba(124, 58, 237, 0.35) 0%, rgba(15, 23, 42, 0.95) 75%); filter: blur(40px);`
  - 9:16 Center Stage: `height: 94%; aspect-ratio: 9 / 16; border-radius: 12px; box-shadow: 0 20px 40px rgba(0,0,0,0.8);`
  - Floating Interaction Rail: Right side outside video frame with 44px circular frosted glass action buttons (Like with count, Comment with count, Share, Bookmark, Sound disc).
- **Mobile Full-Bleed**:
  - 100vh vertical immersion; bottom gradient overlay for creator handle, caption, and rotating sound disc; right-hand vertical thumb controls.

### 6.3 POD-01 & POD-02 Connect Podcasts (Founder-Requested Feature)
- **Visual Distinction**: Prominent purple badge `[FOUNDER-REQUESTED FEATURE · PREVIEW]` with explanatory note: *"Audio shows are presented as design proposals with curated preview tracks. Full creator audio publishing connects in a future milestone."*
- **Mini-Player Bar**: Sticky above the global dock:
  - 44 x 44px cover artwork with rounded corners.
  - Episode title (13.5px bold) and podcast name (12px muted).
  - Play/Pause circular button (`background: var(--v8-primary)`), 1.2x speed badge, close button.
  - 2px interactive scrub progress bar across the bottom edge.
- **Show Directory**: Featured hero card with cover art (120x120px), show description, host `@handle`, and subscribe CTA; category filter pills; chronological episode list with durations and play buttons.

### 6.4 JV01–JV09 Join the Vibe Prompts
- **Visual Composition**:
  - Prompt Discovery Tray (`JV02`): Horizontal stack of prompt cards (`border: 1.5px solid var(--v8-primary); background: #f0f7ff;`) featuring the topic title, participant avatars stack, and **"Join the Vibe"** CTA button.
  - Prompt Detail (`JV03`): Full header with prompt author, rules, total video responses count, and 2-column video grid of submissions.
  - Start a Prompt (`JV05`): Modal composer allowing creators to set prompt topic, description, and cover frame.

### 6.5 C10 Article Reader & Index
- **Visual Composition**:
  - Index view: List of published articles with 120x80px cover thumbnails, title, reading time, author, and date.
  - Reader view: Clean editorial canvas (`max-width: 720px; margin: 0 auto;`). Hero cover image, 24px bold title, author byline with avatar, formatted typography (`line-height: 1.7; font-size: 16px;`), and SmartView Preview badge.

### 6.6 C11 & C12 Messaging & Chat Thread
- **Desktop 2-Pane**:
  - Left Inbox Pane (360px): Search bar, active conversations list, online presence dots, unread badges.
  - Right Chat Thread Pane: Header with contact avatar, name, and audio/video call launcher (`C13`); message bubble stream with timestamps; attachment bar (Photo, Voice note, Sticker); message input.
- **Mobile Dedicated Views**: Single-column conversation list transitions smoothly to full-screen thread with back arrow.

### 6.7 C13 Audio / Video Call Overlay
- **Visual Composition**:
  - Full-screen dark navy stage (`background: #0d1a3a;`).
  - Active video feed or large pulsing avatar for voice calls.
  - Floating bottom control pill: Microphone mute, Camera toggle, Speaker switch, End Call button (`background: #ef4444;`).
  - Minimized PIP mode: 120x160px floating draggable preview window when navigating outside call screen.

### 6.8 C15 & C16 Creator Workspace & Fan Memberships
- **Visual Composition**:
  - C15 Workspace: Metric tiles (Weekly Views, New Followers, Members), Content management table with status tags (Published, In Review, Draft), Insights graph.
  - C16 Fan Memberships: Non-commercial preview banner; tier builder rows (Supporter, Inner Circle); perk checklist; informational pricing badge (`MONEY_DISABLED=true`).

### 6.9 C17 Clip2Sticker Studio
- **Visual Composition**:
  - Canvas stage with image upload, lasso crop outline, background removal toggle (honest unavailable notice), sticker text tool, and "Save to Sticker Pack" button.

### 6.10 C18 Safety Report Sheet
- **Visual Composition**:
  - Centered modal / bottom sheet: Reason selection list (Spam, Harassment, Misinformation, Violence), free-text details field, blocking toggle, and submission confirmation screen.

### 6.11 C19 Public Social Profile
- **Visual Composition**:
  - Cover banner (16:9), large 90px circular avatar with white border, display name, `@username` badge, location, short bio, follower/following/post stats row.
  - Segmented tab bar: Posts, Vibe clips, Tagged photos.
  - Grid view of user content with hover view counts.

---

## 7. Screen-to-Screen Navigation Continuity Graph

```mermaid
flowchart TD
    C01[C01 Connect Home] -->|Click Post Card| C02[C02 Post Detail]
    C01 -->|Click Story Bubble| C03[C03 Story Viewer]
    C01 -->|Click '+' Story| C04[C04 Story Composer]
    C01 -->|Tab: Vibe| C05[C05 Vibe Video Feed]
    C05 -->|Click Camera| C06[C06 Vibe Studio]
    C01 -->|Click Live Banner| C07[C07 Live Stream]
    C01 -->|Left Dock: Spaces| C08[C08 Spaces & Discovery]
    C08 -->|Select Community| C09[C09 Community Detail]
    C01 -->|Left Dock: Articles| C10[C10 Article Reader]
    C01 -->|Header Chat Icon| C11[C11 Messages Inbox]
    C11 -->|Select Conversation| C12[C12 Chat Thread]
    C12 -->|Click Call Icon| C13[C13 Audio/Video Call]
    C01 -->|Composer (+) Hub| C14[C14 Create Studio Hub]
    C14 -->|Creator Switch| C15[C15 Creator Workspace]
    C15 -->|Tab: Memberships| C16[C16 Fan Memberships]
    C14 -->|Sticker Tool| C17[C17 Clip2Sticker]
    C01 & C02 -->|Post Menu ⋮| C18[C18 Report Sheet]
    C01 & C02 -->|Click @username| C19[C19 Public Profile]
    C01 -->|Prompt Banner| JV02[JV02 Join the Vibe]
    JV02 -->|View Topic| JV03[JV03 Prompt Detail]
    C01 -->|Tab: Podcasts| POD01[POD-01 Podcast Directory]
    POD01 -->|Play Episode| POD02[POD-02 Episode Player]

    %% Strict Boundaries to Zen Home
    C01 & C19 -->|Click Header User Avatar| G05[Zen G05 Profile]
    G05 -->|Account Settings| G06[Zen G06 My HOWDI]
```

---

## 8. Honest Unavailable States & Guardrails

To prevent misleading users and adhere to platform security policies:

1. **HPay Creator Tipping (`C14-TP1`)**: Button is rendered disabled with explicit label: *"Tipping paused during beta testing"* (`MONEY_DISABLED=true`).
2. **Commercial Post Promotion (`C06-BOOST`)**: Displayed with tooltip: *"Commercial boost is unavailable in current release"*.
3. **SmartView Article Reader (`C10-SV1`)**: Badge displays *"Preview Mode — Offline smart formatting in development"*.
4. **People Tagging (`C06-T1`)**: Disabled with explanation: *"Mutual follow tagging in development"*.
5. **Fan Subscriptions (`C16`)**: Tier creation is accessible in informational preview only; no payment processing or live charging occurs.
6. **Podcast Publishing (`POD-01`)**: Displays curated Bharat tech & agriculture episodes with banner: *"Podcast creation will connect in a future milestone"*.

---

## 9. Conclusion & Request for Visual Approval

This revised specification provides:
- Exact source-to-ledger reconciliation across all Connect screens.
- Canonical reconciliation of C13 Audio/Video Call.
- True high-fidelity graphical designs (accessible in [HOWDI-CONNECT-VISUAL-DESIGN-GALLERY.html](file:///C:/Users/Temp/.gemini/antigravity/brain/231e1f3b-c6e5-4401-9cc3-2aaddce34492/HOWDI-CONNECT-VISUAL-DESIGN-GALLERY.html)).
- Preservation of approved ribbon branding, theme tokens, single six-dock, and single account entry point.
- Precise desktop dimensions (1400px / 1220px) and elimination of duplicate panels.

Submitted for founder visual review and approval.
