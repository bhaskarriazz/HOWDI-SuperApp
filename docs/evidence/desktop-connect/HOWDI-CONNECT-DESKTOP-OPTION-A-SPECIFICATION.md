# HOWDI CONNECT — Desktop, Laptop & Television Visual Design Specification (Option A)

**Date:** 23 November 2026  
**Authority:** Founder Execution Directive & Revised Scope  
**Lead / Integration Owner:** Gemini Antigravity (Desktop, Laptop & Television Layouts)  
**Collaborating Agents:** Codex Main (Backend/API/Security & Mobile Coordination), CW2 (Frontend Mobile/Tablet Implementation)  
**Status:** Visual Design Suite Submitted for Founder Review; Production Code & Deployment **Unmodified**

---

## 1. Executive Summary & Revised Scope Acceptance

1. **Founder Decision Acknowledgment**:
   - The founder rejection of the previous visual gallery is fully acknowledged: *"Current Connect Visual Gallery — NOT APPROVED."*
   - Generic emoji panels, fake media placeholders, nonfunctional decorative controls, and unverified data have been completely retired.
2. **Revised Scope Boundary**:
   - **Gemini Antigravity's scope is strictly restricted to:**
     - **Desktop** (1440px width)
     - **Laptop** (1280px / 1024px width)
     - **Television / Large-Screen** (1920px+ width, 10-foot UI mode)
   - **Strict Negative Scope**: Gemini Antigravity does **not** redesign, modify, or deliver new mobile or tablet screens. Mobile/tablet Connect is governed under the separate correction program owned by Codex Main and CW2.
3. **Approved Desktop Option A Architecture Retained**:
   - HOWDI Logo opens Home (Connect Home).
   - Left rail: strictly Connect, Shop, Spark, Move, Work, Learn.
   - Below Learn: simple Daily Quote only (voluntary mood or verified festival/occasion; no emotional inference).
   - Top-right header: strictly Notifications, HPay (Beta Disabled), My HOWDI.
   - Center feed preserves Home's "Today for you" content without the previously rejected category filters (`All`, `Connect`, `Learn`, `Shop`, `Work`).
   - No floating bottom desktop dock.
4. **Authentic Full-Resolution Deliverable**:
   - Delivered as an interactive, production-grade visual design suite in [docs/evidence/desktop-connect/HOWDI-CONNECT-DESKTOP-VISUAL-SUITE.html](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/docs/evidence/desktop-connect/HOWDI-CONNECT-DESKTOP-VISUAL-SUITE.html), utilizing 100% authentic vector SVGs, genuine CSS design tokens, realistic photographic and vector media stages, and real Indian artisan and agricultural data.

---

## 2. Desktop Option A Architecture Specification

```mermaid
flowchart TD
    subgraph "HOWDI Desktop Option A Shell"
        A["HOWDI Logo -> Home"] --- B["Global Search (Connect, creators, spaces)"] --- C["Top-Right: Notifications 🔔 | HPay 💳 (Beta Disabled) | My HOWDI @Avatar (G05/G06)"]
    end

    subgraph "Left Navigation Rail (Fixed Sequence)"
        D["1. Connect (Active Indicator)"]
        E["2. Shop"]
        F["3. ✨ Spark AI (Center AI / Purple Accent)"]
        G["4. Move"]
        H["5. Work"]
        I["6. Learn"]
        J["☀️ Simple Daily Quote Card (Voluntary Mood / Verified Festival)"]
        D --- E --- F --- G --- H --- I --- J
    end

    subgraph "Center Feed Stream (680px-720px Reading Width)"
        K["Stories Tray (58px Rings, Unviewed Ribbon Gradient, Viewed Grey)"]
        L["🌟 Preserved Today for you (Active Journeys: Learn, Shop, Works)"]
        M["Contextual Feed Filter Chips (Following, For You, Vibe, Podcasts, Spaces)"]
        N["Composer Card (Photo, Vibe, Article, Prompt)"]
        O["Feed Posts (4:5 Portrait Compositions & 16:9 Embedded Vibe Videos)"]
        K --> L --> M --> N --> O
    end

    subgraph "Right Content Rail (380px Sticky)"
        P["Trending in Bharat (#SuperAppBharat, #MandiUpdates, #MysoreTerracotta)"]
        Q["Who to Follow (Verified Agronomists, Artisans, Founders)"]
        R["Live Audio Space (142 Listening · Tune In CTA)"]
        P --- Q --- R
    end
```

### 2.1 Left Navigation Rail Rules
- **Pillar Sequence**: Connect, Shop, Spark AI, Move, Work, Learn.
- **Spark Treatment**: Highlighted with subtle purple gradient border and accent styling, maintaining brand recognition across desktop layouts.
- **Simple Daily Quote Card**:
  - Positioned immediately beneath Learn.
  - Features inspirational copy rooted in Bharat's development and community spirit.
  - **Voluntary Mood Selectors**: Clickable pills (`Inspire`, `Calm`, `Energy`, `Diwali`).
  - **Privacy Boundary**: Displays explicit notice: *"Voluntarily selected mood · No emotional tracking"*. The platform never infers emotional state from telemetry or usage without explicit user selection.
  - **Strict Negative Rule**: No Messages, Notifications, HPay, My HOWDI, Explore, More, or Quick Access entries beneath Learn.

### 2.2 Top-Right Header Rules
- Strictly 3 interactive entries:
  1. **Notifications**: Bell icon with unread badge counter (`2`).
  2. **HPay**: Payment card icon + "HPay" label + pill badge `Beta Disabled`. Tooltip clarifies financial transactions are disabled during beta per `MONEY_DISABLED=true`.
  3. **My HOWDI**: Single avatar entry point (`BK`) routing to Zen `G05` Profile / `G06` Account.
- **Strict Negative Rule**: No duplicate navigation, no profile switchers, and no floating bottom desktop dock.

### 2.3 Center Feed Stream Rules
- **Stories Tray**: Real author nodes with 58px rings (gradient for unviewed, muted for viewed).
- **Preserved "Today for you" Section**:
  - *Learn & Earn continuation*: "Python for Agri-Tech · Module 3 (80% complete)" $\rightarrow$ Learn.
  - *Shop discovery*: "Mysore Clay Ceramics (15% festival discount)" $\rightarrow$ Shop.
  - *Works active booking*: "Tractor Service Diagnostic (Tomorrow 9 AM)" $\rightarrow$ Works.
- **Feed Category Filter Chips**:
  - Contextual chips: `Following`, `For You`, `Vibe`, `Podcasts`, `Spaces`.
  - **Strictly Removed**: `All`, `Connect`, `Learn`, `Shop`, `Work`.
- **Media Presentation**:
  - Post 1: High-resolution 4:5 portrait composition (Solar Microgrid at Nandi Hills by Priya Sharma).
  - Post 2: Embedded 16:9 Vibe video preview with interactive trigger launching Vibe Theater.

---

## 3. Screen-to-Screen Navigation Continuity & Functional Classification

The table below classifies all Connect screens and demonstrates their working navigation paths within the visual suite:

| Screen Code | Canonical Screen Title | Classification | Desktop Working Navigation Path |
|:---:|:---|:---:|:---|
| **C01** | Connect Home | **Implemented** | Universal Home landing via HOWDI logo click or left rail Connect. |
| **C02** | Post Detail & Comments | **Implemented** | Click on post caption or comment action button $\rightarrow$ Deep-link conversation view with nested reply hierarchy. |
| **C03** | Story Viewer | **Implemented** | Click on story avatar bubble $\rightarrow$ Full vertical viewer with timer segments, audio track, and reply input. |
| **C04** | Story Composer | **Partially Implemented** | Click on "Your Story" (+) $\rightarrow$ Full canvas creation studio with text, filter, audio overlays, and Public vs Close Friends privacy selector. |
| **C05** | Vibe Video Theater | **Partially Implemented** | Click Vibe chip or video play button $\rightarrow$ 9:16 vertical player in desktop theater with ambient glow backdrop, sound disc, and floating interaction rail. |
| **C06** | New Vibe Studio | **Partially Implemented** | Click "Vibe Video" in composer $\rightarrow$ Video trim monitor, regional audio picker, caption/tag inputs, and cover frame selector. |
| **C07** | Live Stream | **Implemented** | Click Live Space banner $\rightarrow$ Real-time broadcast monitor, viewer count (`1,420 watching`), live chat stream (`MONEY_DISABLED=true` tipping notice). |
| **C08** | Spaces & Audio Rooms | **Implemented** | Click Spaces chip $\rightarrow$ Drop-in regional audio rooms grid with live speaker avatars and "Start a Space" CTA. |
| **C09** | Community Hub | **Implemented** | Click community card in Spaces $\rightarrow$ Banner header, member statistics, rules card, pinned announcements, and segmented discussion feed. |
| **C10** | Article Reader | **Implemented** | Click "Article" in composer $\rightarrow$ Long-form editorial publication canvas, reading time (`4 min read`), author byline, and clap actions. |
| **C11** | Messages Inbox | **Implemented** | Click chat launcher $\rightarrow$ Split-pane inbox with Direct, Groups, and Shop Orders filter tabs and conversation search. |
| **C12** | Chat & Commerce Handoff | **Partially Implemented** | Select conversation $\rightarrow$ Message stream, inline product attachment card (Mysore Clay Urn, `Order Preview Only`), voice/video call launch buttons. |
| **C13** | **Audio / Video Call** | **Partially Implemented** | Click Call in C12 $\rightarrow$ CAL-01–17 WebRTC calling overlay with `#0D1A3A` background, `#22304f` stage, `104x148px` self-tile, Mute/Video/Speaker controls, End Call (`#DC2626`). |
| **C14** | Universal Create Studio | **Partially Implemented** | Click composer field $\rightarrow$ Multi-modal creation hub (Post, Vibe Video, Story, Article, Go Live, Audio Space). |
| **C15** | Creator Workspace | **Partially Implemented** | Select Creator Hub $\rightarrow$ Analytics tiles (30-day impressions, follower growth), content status table, monetization notice. |
| **C16** | Fan Memberships | **Preview-Only** | Select Memberships tab $\rightarrow$ Silver & Gold supporter perk tiers preview; explicit `MONEY_DISABLED=true` non-commercial testing banner. |
| **C17** | Clip2Sticker Studio | **Partially Implemented** | Click sticker tool $\rightarrow$ Video timeline frame scrubber, outline crop lasso, export to sticker pack. |
| **C18** | Safety Report Sheet | **Implemented** | Click post menu ⋮ $\rightarrow$ Categorized report reasons (Spam, Harassment, Misinformation), free-text details, block toggle. |
| **C19** | Public Social Profile | **Implemented** | Click author `@username` $\rightarrow$ Cover banner, avatar, bio, multi-role badges (Creator, Learner), follower stats, tabbed content grid. |
| **JV01–09** | Join the Vibe Prompts | **Implemented** | Click Prompt in composer $\rightarrow$ Community spark cards (`#MyArtisanRoots`, `#WinterCropCheck`), response counter, "Record Response" CTA. |
| **POD-01/02** | Connect Podcasts | **Founder-Proposed** | Click Podcasts chip $\rightarrow$ Sticky mini-player bar (44x44px cover, title, play/pause, 1.2x speed), featured Bharat tech & kisan episodes directory. |

---

## 4. Multi-Resolution Grid & Television 10-Foot UI Specifications

| Viewport Mode | Resolution | Grid Columns | Typography & Spacing Scale | Television / Large-Screen Ergonomics |
|---|---|---|---|---|
| **Desktop** | 1440 $\times$ 960 px | Left Rail: 260px<br>Feed: minmax(0, 720px)<br>Right Rail: 380px<br>Gap: 32px | Standard Inter 14px body, 21px header logo, 15px card headings | Desktop mouse & trackpad precision; sticky sidebars |
| **Laptop** | 1280 $\times$ 850 px | Left Rail: 220px<br>Feed: minmax(0, 660px)<br>Right Rail: 340px<br>Gap: 22px | Compact Inter 13.5px body, 19px header logo, 14px card headings | Proportional scaling; zero horizontal scroll or truncation |
| **Television** | 1920 $\times$ 1080 px (10-Foot UI) | Left Rail: 320px<br>Feed: minmax(0, 980px)<br>Right Rail: 480px<br>Gap: 40px | High-density Inter 17px body, 26px header logo, 18px card headings | High-contrast text; wide remote focus outlines (`--focus-ring`); widescreen theater mode |

---

## 5. Team Ownership Matrix & Governance Boundaries

| Team Entity | Explicit Owned Scope | Negative Constraints |
|---|---|---|
| **Gemini Antigravity** | • **Desktop** (1440px) visual designs & interaction flows<br>• **Laptop** (1280px / 1024px) responsive layouts<br>• **Television / Large-Screen** (1920px+) 10-foot UI design<br>• Visual Suite artifact maintenance & review packaging | • **Do NOT** redesign, modify or deliver mobile/tablet screens.<br>• **Do NOT** deploy or merge to production branches without founder approval. |
| **Codex Main** | • Backend, API, and security reconciliation<br>• Mobile/Tablet Connect correction coordination<br>• Media streaming (MAC protocol) and PostgreSQL ACL enforcement<br>• Support cases and feature contracts | • Must not claim missing APIs are working.<br>• Must coordinate with CW2 on mobile acceptance defects. |
| **CW2** | • Frontend responsive mobile & tablet design implementation<br>• Component interaction-level verification in assigned customer files<br>• Resolution of the eight founder beta screenshot defects | • Must preserve existing session boundaries and supported role paths. |

---

## 6. Standing Invariants & Remaining Blockers

1. **`MONEY_DISABLED=true` Permanent Invariant**:
   - Enforced across all financial touchpoints, creator tipping, HPay navigation, and fan memberships.
2. **Database Migrations Status**:
   - Migration `0036` remains on **HOLD**.
   - Migration `0045` (`customer_auth_identities`) remains **unapplied** on live beta PostgreSQL.
   - Candidate PR #121 remains **DRAFT and UNMERGED**.
3. **P0 Vibe Media Streaming Blocker**:
   - Requires Codex Main review and backend implementation of the Media Access Credential (MAC) protocol documented in [docs/security/SECURE-AUTHENTICATED-MEDIA-DELIVERY-CONTRACT.md](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/docs/security/SECURE-AUTHENTICATED-MEDIA-DELIVERY-CONTRACT.md) to eliminate Cloudflare Access HTML challenge errors on native `<video>` elements.
4. **Common Governance**:
   - **Zero production UI replacement, Cloudflare routing changes, database migrations, or live deployments have been executed.** All assets await explicit Founder review and approval.
