# Spark Aurora v2.1 — CW2 implementation

Visual approval: Founder handoff and [Issue #36 comment 6806748345](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/36#issuecomment-6806748345). Authority is the [v2.1 HTML](https://drive.google.com/file/d/1QXaw2gdt_Oj7HcoApRM3JHcBa36Z737Z/view), SHA-256 `c2450d6fe9007a73a7ea142fa0071d98bc6842b51bea539ac9f470e362c6eed8`, and its light-mode screenshot pack. Preview toolbar, mock phone frame, fake sample route/location and simulated success JavaScript were not imported.

Branch: `cw2/spark-aurora-v21-20261112`. Base: `5cef1de7850dbf5830c778b41a868c2d38b318c1`, direct child of `ca8c002fe12be25596109fb662e6ab5b71041a0a`. This preserves the newer Move correction and current Spark chat/history/streaming implementation. Historical draft PR #38 (`d4a38b8`) remains untouched; restoring its older Spark files would remove newer functionality. This child continues Issue #36 with a draft against the canonical branch; no integration or deployment is performed.

## Implemented

- SP01 now renders the approved Aurora concierge, floating decorative orb, composer, four actions and tablet workflow, with the v2.1 dark/light styles scoped entirely to Spark. Responsive breakpoints adapt the reference compositions at 390/768/1280/1440px. Animations respect reduced motion.
- Native action-preview modal becomes a bottom drawer on mobile. Initial focus, explicit Tab/Shift+Tab wrapping, Escape, background inertness, cancel, opener restoration, busy and error states are implemented locally. Continuing never reports a booking/order/payment success.
- Ask HOWDI opens existing SP02 after review. Shop opens existing SH02 with the typed query, reusing its catalogue API and empty/error states. Work opens canonical W01; Learn opens L01. No guessed query contract is sent to Work or Learn. Ride/Send items open the existing Move preview only; no Ride files changed.
- Voice opens existing SP03; Snap, sample plan, privacy and teacher-help entries remain available. SP02–SP06 bodies, chat transport, streaming, cancellation, history and privacy controls are unchanged.
- Prepared drafts contain only the user's current request in component memory. They reset with the host boundary/epoch. A stale origin is rejected before delegated navigation; hydrating/untrusted contexts are never treated as guest. Confirmed guests can browse. No credentials are copied, persistent memory enabled or provider activated.
- The existing shared HOWDI header, logo/Home action and six-pillar dock remain unchanged. Spark stays at its existing highlighted position. Vertical content scrolls within the existing ZPage frame with dock clearance at the end; horizontal overflow is checked.

## Working versus preview

Working frontend: prompt entry, preview/review/cancel, local drafts, context validation, existing screen routing and Shop query handoff. Existing backend-supported chat/catalogue behavior is reused. Browser evidence uses synthetic API responses and does not prove a live authenticated backend journey.

Preview/held: live paid AI, voice recognition/audio answers, photo understanding, life-moment execution, memory learning/sharing, live rides, orders and payments. Existing screens retain their honest test/preview labels. No backend contract, endpoint, credentials or paid service was invented.

## Focused verification

From `apps/customer`:

```sh
npm run build
node --test tests/spark-screens-lifecycle.test.mjs
SPARK_EVIDENCE_DIR=/tmp/howdi-spark-evidence node tests/spark-aurora-browser.mjs
```

The browser runner needs Playwright and a Chromium executable in the verification environment, not the production bundle. Set `PLAYWRIGHT_MODULE` to its installed module path and `CHROMIUM_PATH` when needed. For this run, temporary tooling under `/workspace/work/q005-tools/node_modules` supplied Playwright and Vite; the application dependency manifests and lockfiles were not changed. The optional `SPARK_CHECKS` environment variable selects exact named checks separated by `|` for a bounded retry.

The browser programme mounts the real Customer app through the existing **Dock → Ask HOWDI navigation handshake**, captures both themes at the four required widths, checks no horizontal overflow, all four cards, the six existing dock labels, reduced motion, dialog layout/focus/Tab/Escape/restoration and actual Shop navigation. A separate actual ZenHost/ZenSpark fixture checks Work/Learn routes, confirmed guest versus hydrating, A→B cleanup, pre-render revocation, navigation failure/retry, and retained SP02–SP06 entries. API requests are intercepted with synthetic responses; forbidden writes are counted. See committed results and screenshots for actual outcomes.

## Shared integration dependency — patch supplied, not applied

The debug `#zenmod=` host at **App.jsx:21725** omits auth readiness/boundary/epoch and revocation props. Its ctx consequently has undefined authentication readiness; Aurora correctly refuses to treat it as guest. Normal dock entry receives the full `zenHostProps` contract and works.

`OPTIONAL-debug-host-auth.patch` proposes reusing that existing authoritative props factory while omitting its `name` property so the hash still selects the correct module. It touches the helper area near **App.jsx:10352** and the debug host call at **21725**. `git apply --check` passes against the exact base. **Not applied:** protected App.jsx ownership/release is required from the current integration owner before using this patch. It is not needed for normal dock entry or the Spark implementation build.

## Release boundary

SOURCE IMPLEMENTED: Spark frontend. TESTED: author focused build/component/browser evidence. INDEPENDENTLY VERIFIED: no separate reviewer is claimed for this implementation. INTEGRATION ACCEPTED: NO. DEPLOYED: NO.

Preserve `MONEY_DISABLED=true`, migration `0036` HOLD, founder-only Access, synthetic-only preview and all existing release/security holds. No backend, Admin, Cloudflare, DNS, PostgreSQL, shared App/ZenHost/ZenKit/dock or Q-004 Ride file is modified. Next integration owner can review the isolated Spark diff and optional protected-host patch separately.

## Delivered evidence

Frontend source commit: `130e6355834b1d89fdf64e84e2d13710e699a94d`.

- Full Customer build PASS; existing large-chunk warning remains.
- Existing Spark lifecycle tests: **2/2 PASS**.
- Browser coverage: **15 unique scenarios PASS**, comprising the original full run **14/15** and the isolated mobile dark-mode retry **1/1**. One accessible Close-button locator timeout after screenshot was retried with network-idle app readiness; both original and retry results are committed. Do not describe this as a single clean 15/15 run.
- Zero browser page errors and zero mutation requests in both final runs. Tests use synthetic API fixtures, not a live provider or authenticated backend acceptance.
- [All 16 screenshots](SCREENSHOTS.md), [final observations](browser-results-final.json), [manifest](manifest.json) and [checksums](SHA256SUMS) are committed.
- During development the account-switch test exposed a passive-effect UI reset delay. The production session-keyed wrapper fixes it; same-boundary refresh continuity is also tested. The final run passes both cases.

No new protected source release is needed for normal dock entry. The optional debug-host patch remains unapplied and requires App.jsx owner release if selected for integration.
