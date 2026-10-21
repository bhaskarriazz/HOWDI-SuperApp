# Batch 2 — X01–X04 code ID collision (recorded BEFORE implementation)
Founder 21 Oct: "Resolve X01–X04 code ID collisions without changing Gallery identities."
Approved proof IDs (unchanged): Gallery X01 Home Desktop, X02 Connect Desktop, X03 SmartView Desktop, X04 Home Tablet.
Affected screens: code Notifications, Data & storage, Auto-download, Change number → **XA01–XA04** (proposal b0/COLLISION-RESOLUTION-PROPOSAL.md; XA verified unused).
Code scope: HomeMore.jsx (exports, Page ids, header comment, internal go()), HomeAccount.jsx (3 go() calls), ZenHome.jsx (registry + transitional legacy aliases X01–X04 → XA01–XA04 so existing deep links/bookmarks keep opening the same screen; flagged deprecated). main.jsx dev-host comment. Not touched: production route format `#zenmod=<area>&zen=<ID>`, zenRoutes.js, any other screen, backend.
Verification: build passes; unit test asserts registry has XA01–XA04, no export named X01–X04 maps to anything but the XA component, Gallery IDs not claimed by code screens; harness renders XA01–XA04 and legacy aliases identically; zen-routes test unchanged (pre-existing G20/G21 failure remains).
