# CODEX MAIN INTEGRATION NOTE — SMARTVIEW IN-APP BROWSER & WEB SEARCH (SV01–SV12)

**Date:** 12 November 2026  
**Module:** HOWDI SmartView & Spark Web Grounding (`SV01`–`SV12`)  
**Assigned Owner:** Gemini Antigravity  
**Authority:** HOWDI Founder Directive  
**Base Commit:** `5c713d524af3e5d3be66c466467192c8a426352d`  
**Target Branch:** `gemini/smartview-p0-completion`  

---

## 1. Executive Summary & Boundaries

This integration note details the delivery of the complete **HOWDI SmartView In-App Browser & Web Search** subsystem (`SV01`–`SV12`), implementing:
1. URL navigation, tab management, history, collections, themes, and safe external link handling.
2. Embedded web preview (`iframe` with sandbox `allow-scripts allow-same-origin allow-forms allow-popups`) with clean fallback for frame-restricted sites (`X-Frame-Options` / CSP `frame-ancestors`).
3. Attributed web search and Spark grounding interface (`smartviewApi.js`).
4. Reader view, Source Lens domain trust & TLS evaluation, multi-language read-aloud TTS (`SV05`), and cross-pillar sharing (`SV12`).
5. Multi-layer SSRF, scheme, credential, and lookalike domain protections.
6. Per-account session isolation (`howdi.zen.smartview:${viewerKey}`) and private tab purging.

### Strict Non-Collision Boundary Compliance
- **Zero edits to `backend/server.js`:** The backend proxy endpoints are encapsulated in an isolated module: `backend/smartview/smartview-routes.cjs`.
- **Zero edits to `backend/admin-route-policy.cjs`** or PostgreSQL migrations (Migration `0036` remains on strict HOLD).
- **Zero edits to CW2 Spark PR #80 files (`a3fc5603`):** Spark grounding is exposed via clean hooks and route parameters in `apps/customer/src/v8/zen/spark/smartview/smartviewApi.js` (`groundSparkWithWeb`) and route handler `routeSpark` in `apps/customer/src/v8/zen/zenRoutes.js`.
- **Preserved Existing Baseline:** Existing Move P0 restore (`14cdc55e`) and Education P0 build (`3fa120ae`) remain fully intact in git history.

---

## 2. Backend Mounting Instructions (For Codex Main)

When Codex Main reconciles this branch into `main` or the staging release branch, mount the SmartView proxy in `backend/server.js` with this single hook:

```javascript
// In backend/server.js (under API route registrations):
const { registerSmartViewRoutes } = require("./smartview/smartview-routes.cjs");
registerSmartViewRoutes(app);
```

### Endpoints Implemented in `backend/smartview/smartview-routes.cjs`
1. `GET /api/v8/smartview/search?q=<query>&count=<number>`
   - Authenticated or session-guarded web search proxy.
   - Forwards to Brave Search API (`https://api.search.brave.com/res/v1/web/search`).
   - Requires `BRAVE_SEARCH_API_KEY` in environment.
   - **Fail-Honest Behavior:** When `BRAVE_SEARCH_API_KEY` is not present, responds with HTTP 503:
     ```json
     {
       "ok": false,
       "error": "Brave Search API is not configured on this host. Set BRAVE_SEARCH_API_KEY in server environment.",
       "unconfigured": true,
       "query": "<query>"
     }
     ```
   - **Never fabricates synthetic search results.**
2. `GET /api/v8/smartview/reader?url=<encoded_url>`
   - Fetches and extracts readable text and metadata for the Reader view (`SV03`).
   - Validates destination against SSRF filter (`isPrivateHost`), blocking private IPs, cloud metadata (`169.254.169.254`), loopbacks, and non-HTTP protocols before making outbound requests.
   - Enforces 15-second abort timeout and 1MB response size limit.
   - Sanitizes extracted HTML before returning title, byline, text content, and word count.

---

## 3. Environment Variable Contract

| Variable Name | Required | Default | Purpose |
|---|---|---|---|
| `BRAVE_SEARCH_API_KEY` | Optional | `undefined` | Authorizes outbound web search queries against Brave Search REST API. If omitted, search returns safe 503 unconfigured message with guidance. |

---

## 4. Frontend Architecture & File Inventory

### Files Added / Modified
1. `apps/customer/src/v8/zen/spark/smartview/svLogic.mjs`
   - Comprehensive SSRF validation: IPv4 (standard, octal, hex, dword), IPv6 (`::1`, `fe80::/10`, `fc00::/7`, IPv4-mapped), link-local/cloud metadata (`169.254.0.0/16`), RFC1918 private subnets, loopbacks (`127.0.0.0/8`), CGNAT (`100.64.0.0/10`), multicast (`224.0.0.0/4`).
   - Scheme checks: strictly `http:` and `https:`. Blocks `javascript:`, `data:`, `file:`, `blob:`.
   - Credentials detection: rejects `user:pass@domain` format.
   - Per-account storage key isolation: `getSvKey(viewerKey)`.
   - Private tab lifecycle: `purgePrivateTabs(state)` cleans tabs and history when private mode is exited.
   - Reader utilities: `estimateReadTime`, `formatCitation`, `classifyDomainType`.
2. `apps/customer/src/v8/zen/spark/smartview/smartviewApi.js` (NEW)
   - Client API connector for `/api/v8/smartview/search` and `/api/v8/smartview/reader`.
   - `groundSparkWithWeb(query, searchResult)` produces structured grounding contexts for Spark workflows without modifying CW2 PR #80 files.
   - `openOut(url)` for safe window opening (`noopener,noreferrer`).
   - `copyLink(text, say)` clipboard helper.
3. `apps/customer/src/v8/zen/spark/smartview/SmartView.jsx`
   - Complete `SV01`–`SV12` UI implementation:
     - `SV01`: Search, URL input, tabs/collections counts, recent items, direct search execution.
     - `SV02`: Embedded iframe viewer (`sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`), reload, frame fallback notice, page tools.
     - `SV03`: Distraction-free reader view with font scaling, Light/Sepia/Dark themes, Spark bullet summary, source citations.
     - `SV04`: Source Lens domain trust inspector, TLS check, network policy verification.
     - `SV05`: Read It Your Way: 7 Indian language translations + English, read-aloud TTS (`window.speechSynthesis`).
     - `SV06`: Mini-dock mode guidance.
     - `SV07`: Visual tab manager with private tab markers, close tabs, new tab.
     - `SV08`: Collections manager (Create, View, Add item, Clear).
     - `SV09`: Threat & SSRF warning banner with granular reason codes.
     - `SV10`: Executable download protection (.apk, .exe, .dmg, .zip) with safe external opening.
     - `SV11`: Grouped history (Today / Earlier) with Save History toggle and Clear History.
     - `SV12`: Cross-pillar sharing into Shop, Learn, Connect, Work, and Move.
4. `apps/customer/src/v8/zen/spark/spark.css`
   - Polished styling for iframe viewer, reader view, source lens card, search cards, and citations.
5. `apps/customer/src/v8/zen/zenRoutes.js`
   - Route resolver updated with `routeSpark` to route `smartview`, `browser`, and `sv01`–`sv12` tokens.
6. `backend/smartview/smartview-routes.cjs` (NEW)
   - Isolated proxy route implementation.
7. `apps/customer/tests/smartview-p0-completion.test.mjs` (NEW)
   - Comprehensive automated unit and integration regression test suite.

---

## 5. Security & Isolation Matrix

| Threat Vector | Mitigation | Verification Status |
|---|---|---|
| SSRF to Cloud Metadata (`169.254.169.254`) | `isPrivateHost` checks link-local / metadata IPs in both frontend and backend proxy. | Verified in unit tests |
| SSRF to Loopback (`127.0.0.1`, `::1`, `0.0.0.0`, localhost) | Subnet and hostname blocklists. Hex/octal/dword IP bypasses normalized and blocked. | Verified in unit tests |
| Scheme Injection (`javascript:`, `data:`, `file:`) | Whitelist check allows only `http:` and `https:`. | Verified in unit tests |
| Embedded Credential Phishing (`admin:pass@host`) | URL username/password component presence triggers hard block. | Verified in unit tests |
| Clickjacking / Frame Ancestors Violation | Iframe sandboxed with `allow-scripts allow-same-origin allow-forms allow-popups`. No header stripping attempted; clean external fallback provided. | Verified in component logic |
| Cross-Account History/Tab Leakage | Storage keys keyed by `howdi.zen.smartview:${viewerKey}`. Private tabs purged on switch/exit. | Verified in unit tests |
| Provider Fabrication | Unconfigured API returns HTTP 503; mock/synthetic results never substituted. | Verified in backend logic |

---

## 6. Handoff Checklist for Codex Main

- [x] Branch `gemini/smartview-p0-completion` pushed to `origin`.
- [x] Zero collisions with CW2 Spark PR #80 (`a3fc5603`).
- [x] Zero edits to `backend/server.js`, `backend/admin-route-policy.cjs`, or migrations.
- [x] Customer production build (`npm run build`) passing clean with zero errors.
- [x] Automated test suite passing 100%.
- [x] Tarball and SHA256 checksum generated in `release-artifacts/`.
