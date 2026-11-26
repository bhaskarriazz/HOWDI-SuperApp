# HOWDI — FOUNDER-FROZEN PILLAR OWNERSHIP
**Decision ID:** HOWDI-ARCH-20261126-CONNECT-SPARK-LEARN-01  
**Date:** 26 November 2026  
**Authority:** Founder — explicitly approved ("yes freez")  
**Status:** FROZEN ARCHITECTURE DECISION; documentation only, no implementation or release authorization

## Immutable global navigation
Connect · Shop · Spark · Move · Work · Learn. Spark remains centered. Home opens through HOWDI logo/name, not a seventh dock item. Existing global dock component, ordering, icons, spacing, dimensions, selected states, interaction semantics, and responsive styling are FROZEN. Do not reinterpret or redesign the dock.

## Primary product ownership
- **Connect — Watch · Listen · Read · Share · Interact:** social posts, stories, communities, creator experiences, music catalogue/playlists/player, video discovery and watching, trending videos, news browsing, headlines and topical content feed. Where source articles originate from Connect's visibility-filtered content, preserve those permissions and safe handling.
- **Spark — Ask · Understand · Create · AI-assisted Learn · Act:** HOWDI conversational AI and voice, multimodal assistance, search and source-grounded explanations, questions about news or videos, study help, translation, planning, recommendations, AI media-control commands, safe link/reader routing, and navigation to the responsible pillar. Spark can display *contextual answers/results* from media sources but is not the primary full music, video or news browsing home.
- **Learn — Study · Practice · Certify · Build Skills:** structured educational content, classes, courses, assessments, teacher/student flows, credentials and skill passport. Spark is the AI tutor alongside Learn, not a replacement for Learn.
- **Shop — commerce**; **Move — mobility**; **Work — jobs, worker/service marketplace and economic opportunities**. Spark can search, guide or route to these services without taking ownership of their domain screens.

## Routing examples
- "Hey HOWDI, play my songs" → Spark interprets and dispatches to Connect Music player, with playback control subject to user rights.
- "What's trending in Telangana?" → Connect presents news feed; Spark may explain, compare sources, or open safe original source via existing SmartView.
- "Show trending videos" → Connect video experience; Spark can find and summarize using authorized content.
- "Teach Class 10 physics" → Spark tutoring and optional navigation to relevant Learn course.
- "Find an electrician" → Spark routes to Work.

## Current branch disposition (NO CODE MOVE AUTHORIZED BY THIS FREEZE)
1. **CW2 Spark News:** Preserve `cw2/spark-global-intelligence-20261126` @ `11ec3e1c9db63d5556934d718f530103d5ca4c21`. News currently lives in Spark SP07; **architecture placement rejected**. Reuse the visibility-filtered Connect feed, SmartView search and safe-open flows in the future Connect News surface. The reported synthetic 4/4 logic, 13/13 browser and build proofs are *not* authenticated backend acceptance.
2. **CW2 Music:** Preserve its separate branch/checkpoint reported `9e6dca5be2896f905d3a83db48cc8ecc260cd627`. Existing music visuals are not Founder approved; relocate primary player/discovery/library ownership to Connect in a scoped implementation after design approval.
3. **Trending Videos:** Primary browsing in Connect. Official/provider-compliant embeds only; do not invent API availability or authorization.
4. **Spark internal navigation:** Retain assistant-oriented functions, AI contextual views and cross-pillar actions. Remove/re-route full media-browser destinations only through an isolated reviewed implementation, keeping backward compatibility for deep links/bookmarks when feasible.
5. **Antigravity:** HOLD integration/merges of media-in-Spark branches pending an evidence-backed routing/ownership plan and Founder visual approval. Do not discard existing code or reimplement shared Connect/SmartView services.
6. **All agents:** Preserve role/session isolation, privacy, account switching, attribution, rights-cleared music, content permissions, light/dark and responsive UI; no backend or deployment implications are silently authorized.

## Required follow-on implementation handoff (separately reviewed)
- CW2: concise source-path inventory of affected Spark media components and intended Connect routes, minimum-diff reuse plan, screenshots of actual proposed Connect Music/News/Video screens showing the **unchanged global dock**, plus navigation/deep-link tests.
- Antigravity: ensure integration candidates follow the ownership map and await Founder visual review; do not merge or deploy.
- Codex/payment teams: unchanged; HPay Gate 1 is separate and Gate 2/3 remain HOLD.

**Freeze is binding on architecture and UX ownership.** This commit must not be construed as source implementation, integration acceptance, protected merge, deployment or provider enablement.
