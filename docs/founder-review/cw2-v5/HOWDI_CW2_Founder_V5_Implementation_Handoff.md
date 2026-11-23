# HOWDI — CW2 IMPLEMENTATION HANDOFF (Founder V5)
Date: 23 November 2026 (IST)
Status: Founder authorizes CW2 to RESUME implementation. V4 interaction patterns are accepted as the implementation direction; V5 addresses the two outstanding founder-requested refinements (light theme, Messages utilities). V5 is a LOCAL design prototype, NOT React integration or backend acceptance.

## 1. Exact visual source
- `HOWDI_Founder_CW2_Messages_V5.html`: the current self-contained offline HTML for implementation review.
- Parent `HOWDI_Founder_Connect_Inline_V4.html`: approved inline-interaction baseline.
- Older source `index.html` (HOWDI Desktop Live Portals | Founder Design Review): the founder's original Home/Connect concept.
- The V5 HTML includes the original Home/Connect and all six pillars; the original welcome, three induction screens, role-interest choice and signup/login UX are preserved. The V4 and V5 welcome/signup rendered byte-identically under the same viewport/browser context.
- Use the HTML as a visual/behavioral specification; DO NOT ship the offline demo as the React app or claim its local fixture interactions are live.

## 2. Founder UX decisions (do not redesign)
1. Six canonical areas only: Connect · Shop · Spark · Move · Work · Learn; Spark is third. Logo opens HOWDI Global Home. Avoid duplicate left menus and repeated Connect headings.
2. Desktop six-pillar dock on the left; mobile/tablet navigation stays responsive and must not be overwritten.
3. Connect tabs: Feed, Vibe, Stories, Explore, Communities, Messages, Live, Creator, Podcasts (proposal where backend unavailable). Feed supports For you/Following/Nearby/Broadcast (proposed), posts and scroll-memory. Preserve actual verified source behavior and do not fake data.
4. Creation, comment/reply, like, save/collection, share, Story interactions, post action menu and profile/follow/unfollow happen inline or in a small anchored menu. Founder rejected large generic blocking pop-ups.
5. Vibe media frames must FIT the actual 9:16, 4:5, 1:1 and 16:9 source without unrequested cropping. Preserve reduced-motion/save-data/background/manual playback rules from Codex's isolated candidate.
6. Light theme: refined crisp blue-white/cobalt with white accessible cards, ink labels, modest borders, not flat tinted blue/white haze; dark original navy option preserved. Theme changes are scoped to entered workspace; onboarding/signup unchanged.

## 3. Messages requirements (CW2 implementation)
A. Header: stable name + public @handle, avatar, presence only when authorized, accessible **Voice call**, **Video call**, small anchored conversation-menu controls. Wire to existing `MessagesV2.jsx` `onCall` with existing session and call policies; no fake call established/connected status.
B. Inline composer: text, + Tools tray, sending/error/retry, reply/edit/delete/reactions only where existing signed-in contracts permit. Profiles are accessible from header/avatars. Preserve no-blocking-popup approach.
C. Attachments: Photos, Camera, Video, Document/File, Location with privacy/permission and recipient-scoped reads/writes. Reuse `MessagesV2.jsx`, existing attachment validation, file-size/type server truth; test phone/tablet picker denial.
D. Share HOWDI records: Shop Product Card and Order Reference with server-derived data/ownership; booking/service records only when corresponding contract is available. Reuse `CommerceCardPicker.jsx`, `commerceCards.mjs`; never trust prices or internal IDs embedded in messages.
E. HPay/future utilities should be VISIBLY discoverable with honest states: Request Money (record only where contract permits), Send Money (disabled), Recharge, Bills, Tickets, Gift Card, QR Pay (all finance-gated). Never activate payment provider/settlement/wallet/real charges. Reuse `HPayUtilities.jsx` only within reviewed beta flags. No PIN collection in standalone preview. Keep `MONEY_DISABLED = true`.
F. Planned-only shortcuts: Voice note, Contact, Poll and any message-request changes, appropriately labeled unavailable/contract-required until security and API authorizations. No decorative working toggles.
G. Error/empty/offline/retry/session-change/account A→B/blocked/private guest and minor scenarios must be tested against backend once available. Don't promote synthetic checks to live acceptance.

## 4. Source evidence / areas to reuse
- `apps/customer/src/v8/connect/MessagesV2.jsx`: voice/video call buttons via `onCall`, document/image/video attachments, location, product link cards, HPay request cards/sheet. Its source also reports gaps for voice notes, contact sharing, polls and selected commerce paths.
- `apps/customer/src/v8/connect/HPayUtilities.jsx`: recharge/bills/tickets/gift-card/QR utility UI flows. Provider readiness and payment settlement NOT accepted.
- `apps/customer/src/v8/zen/shop/CommerceCardPicker.jsx`; `commerceCards.mjs`: recipient-safe Shop record selection.
- Codex isolated candidate `codex/connect-social-interactions-r49-20261123` @ `5d26a5c122dccd75289350b417b35a0bcd8b3a17` from release `6ad5a7cf8598c9da6602a4473eecb9888df4ee0d`; unpushed/local; do NOT overwrite Vibe safeguards in `App.jsx`.
- Gemini desktop branch `gemini/desktop-option-a-v6` and later correction SHA `f18a7eb` were local in prior reports; no independently shared patch. Antigravity owns final desktop integration and hosting after review gates, not CW2.
- Issues #122/#123/#124/#125: source-of-truth for ownership, mixed-media, Settings, and 97 observed reference behaviors; 167 live checks remain OPEN unless independently proved.

## 5. Ownership / sequencing — 23 November 2026 founder change
- CW2: RESUME, PRIMARY OWNER of React Connect mobile/tablet UX and portable Connect behavior; implement V5 Messages/Theme and remaining approved new interactions using existing backend contracts. Deliver isolated clean branch, commits, tests, screenshots and real React user journeys. Do not change unapproved backend auth/media/finance contracts.
- Codex Main: backend/API/security/media authorization and local R4.9 candidate preservation. Supply contract/test proof and isolate `App.jsx` overlap. Do not duplicate CW2 UI work.
- Gemini Antigravity: Desktop/Laptop/TV visual/React owner, BRANCH RECONCILIATION/FINAL INTEGRATION and HOSTING OWNER **after** founder sign-off on combined source and required auth/security tests. Do not overwrite CW2/Codex. Do not deploy without separate authorized release gate.
- CW2 must hand off directly to Antigravity with a source/behavior map, HEAD and full SHA, patch or accessible branch, canonical screenshots, test/proof transcript, unresolved API contracts and acceptance matrix.

## 6. Required CW2 acceptance package
1. Exact branch, base, full HEAD SHA, changed files, clean working tree, conflicts/ancestry relative to PR #121 and Codex.
2. Before/after screenshot pair for Messages and light/dark theme at 390, 768, 820, 1024, 1280, 1440, 1920; verify no horizontal overflow and no large generic modal.
3. React browser walkthrough: welcome/induction/signup unchanged; Connect→Feed→inline comments/replies→Stories→Vibe fit→Messages→voice/video header controls→attachments→Shop cards→HPay/request hold and future utility labels.
4. `npm --prefix apps/customer run build`, relevant unit and source-contract tests; document failures honestly.
5. Distinguish `VISUAL IMPLEMENTED`, `SOURCE TESTED`, `LIVE AUTHENTICATED`, `BACKEND CONTRACT BLOCKED`, and `FOUNDER VISUAL APPROVED`; no pretend 97/167 completion.
6. Verify onboarding/identity session fences; real calls, file messages, private media and payments only in authorized test runtime; private-media and migration gates remain in force.
7. Deliver complete CW2-to-Antigravity handoff. Antigravity integrates only after checking `App.jsx` Vibe safeguards and source ancestry with PR #121.

## 7. Frozen safety gates
No unauthorized Git merge, push to protected release, deployment, database migration, Cloudflare/DNS change, financial activation, real wallet movement or live billing. `MONEY_DISABLED=true`, migration 0036 HOLD, migration 0045 unapplied; PRs #109/#110/#121 remain draft/unmerged unless separately authorized. Maintain historical PRs #117–#120.

## 8. Prototype caveat
The offline V5 HTML demonstrates only local selection, not the authenticated service. A simulated HPay request (e.g. `₹450 · NOT SENT`) is deliberately NOT a payment or account record. Do not port this fake-data behavior into production. Users must see genuine API states.
