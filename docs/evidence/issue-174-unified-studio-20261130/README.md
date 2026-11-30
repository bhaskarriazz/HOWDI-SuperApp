# Issue 174 — Unified Studio visual evidence

These are actual Chromium screenshots of the integrated production React screens, rendered locally at **390px mobile** and **1280px desktop** in light and dark HOWDI root themes. The gallery confirms the 15-template catalogue; WEB-008 also has separate captures of its rendered storefront preview.

Every screenshot is overlaid with **“SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE.”** The fixture supplies synthetic vendor/account responses, disables the live API proxy, and makes no API writes. These captures do not represent authenticated Shop, PostgreSQL, publishing, domain, hosting, or checkout acceptance.

WEB-003 and WEB-008 show the draft boundaries in the UI: saved drafts remain on this device under the signed-in account; the editor says it does not publish, configure a domain, or enable checkout; the preview is labeled **“Preview · not published.”**

The additional `overwrite-warning-mobile-light.png` capture shows the explicit confirmation required before a new template replaces an existing account draft. `test-results.json` records the focused synthetic browser run: **19 passed, 0 failed**, including cancel/confirm replacement, the existing unsaved-change guard, and no API writes/browser errors.

## Screenshots

All screenshots are in `screenshots/`:

- `bz06-{mobile,desktop}-{light,dark}.png`
- `web003-{mobile,desktop}-{light,dark}.png`
- `web008-{mobile,desktop}-{light,dark}.png`
- `web008-preview-{mobile,desktop}-{light,dark}.png`
- `overwrite-warning-mobile-light.png`
