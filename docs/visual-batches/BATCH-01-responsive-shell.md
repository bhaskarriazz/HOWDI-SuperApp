> **SUPERSEDED in part by FOUNDER-NAV-FREEZE-001 (12:18 IST):** the sidebar rail, tablet header-search change and desktop Ask HOWDI chip described below were REVERTED. Only content-area adaptation (G01 2-column panels) remains.

# Batch 1 — Desktop/tablet responsive shell (recorded BEFORE implementation)
Founder authority: 21 Oct 2026 11:52 IST "Correct desktop/tablet responsiveness according to approved proofs while preserving approved mobile navigation." This resolves the 6 Oct "dock at every width" vs desktop-sidebar conflict in favour of the approved desktop proofs at desktop width; the mobile/tablet dock is unchanged.

## Approved proof IDs
Gallery X01 Home Desktop (1280×800), X02 Connect Desktop (1280×800), X04 Home Tablet (768×1024); CAD1 / BZD1 / BZD2 desktop frames (shell only). Sources: source-proofs/gallery/X01-Home-Desktop.png, X02-Connect-Desktop.png, X04-Home-Tablet.png (review package).

## Affected screens
Shell-level (every screen) at ≥1280: left sidebar + header; Home G01 (X01 body: 2-column), Connect home C01 (X02), tablet 768–1279 Home body grid (X04). Other screens only inherit the shell offset.

## Code scope (only these)
- NEW `components/HowdiSideRail.jsx` + `.css` (rail: HOWDI. wordmark, Home, Connect, Shop, Spark, Move, Work, Learn, bottom HPay + My HOWDI; uses the existing `howdi:navigate` bridge — no new navigation logic).
- `components/HowdiDockV2.jsx`: mount the rail; dock hidden ≥1280 only (unchanged below).
- `howdi-shell-v2.css`: ≥1280 header/content offset; X01 2-col Home body; ≥768 tablet grid for Home cards.
Not touched: backend, business logic, Zen registries, a1-owned G06, App.jsx composer hook, zenRoutes, Shop S3 gating, payments, mobile (≤1279 phone/tablet) dock.

## Assumption (flagged)
Sidebar breakpoint = 1280px (matches the existing top-bar breakpoint and the 1280 proof width). 1280–1439 and 1440+ share the layout; no approved 1440 frame exists.

## Verification criteria
1. 1280×800: side-by-side with X01/X02 shows sidebar items, header content, 2-col Home body; no dock; no horizontal overflow at 1280/1440.
2. 768×1024: dock + wide header + 2-col card grid as X04; 390: unchanged from before (pixel diff of mobile shots vs pre-change = none on shell).
3. Rail navigation reaches the same destinations as the dock (tests); active item correct.
4. Existing test suite for customer app unchanged/green; build passes.
5. Screens re-rendered with the harness; mismatches recorded, nothing marked founder-approved.
