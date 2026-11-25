# HOWDI 10X visual gap report — first batch

The published responsive archive and Founder Visual Freeze FV-09 govern the seven layouts. The gallery is evidence for the scoped children only. All matrices used 320, 360, 390, 430, 768, 1024, 1280 and 1440px, in Light and Dark. Before/after captures for Connect, Shop and Move were taken at 390, 768 and 1440px. Work baseline was captured at 390px; after captures include 390, 768 and 1440px. Portrait/desktop viewport height was 900px in the child fixture. Browser zoom, landscape and remaining surfaces are open.

- **Connect post management:** keyboard focus was behind the portal. It now enters the existing sheet, wraps and returns after Manage → Edit → Escape. The sheet styling is unchanged.
- **Shop product:** selecting the Red test variant originally showed a spurious size prompt, parent price ₹200, and disabled actions. The resolved variant shows its actual fixture price ₹180 and enables server stock validation. No layout changes were required.
- **Move:** Ride previously left focus on its shortcut. It now focuses the existing destination field and retains the native M02 path.
- **Work:** a missing worker deep link previously highlighted a different worker and offered Book immediately. The repaired view starts with no substitute selected.
- **Shared shell / Antigravity:** a fresh native Connect entry can display the legacy WelcomeIntro on top of the realm. At 390×844, the Shop dock control was x=80.66, y=771, width=55.67, height=58. Its centre hit the old welcome overlay's `.hv2-onb .cta` rather than the dock. The archive contains the screenshot and hit-test receipt. Reproduce with fresh storage, open `/?howdiTo=home`, tap Connect, then try Shop. The affected gate is App.jsx's legacy `showWelcome` initialization and render. Antigravity should inspect how the founder flow hands off the existing welcome state. Shared ownership applies here.

The screenshots are Chromium captures of the actual components with synthetic inputs and backend responses. Position and interaction observations do not establish native authenticated acceptance.
