# CW2 customer completion — source handoff

Parent: PR84 `4c051292ebdd30296a8c33e664e4c0c9f568e6d4`, canonical base `aa2d5cbe3859aa23202138f4983971a8739e3ada`.
PR83 and PR84 branches, commits and evidence remain unchanged. Main alone integrates/hosts.

Implemented in CW2-owned source:
- C04 Story: native image editor9:16, original/cancel preservation; scoped existing Story/prompt APIs and draft persistence; duplicate-submit lock. Existing video path preserved. Reviewed PR83 songs now provide real native previews, licensed picker, attribution and canonical clip reference in the existing music_track field. Legacy draft labels stay labels, never gain invented rights/audio.
- C14 Article: image editor16:9 and consistent output MIME/name; existing session-owned article drafts GET, save/readback, owner-checked PUT and publish, remove-cover semantics, loading/error/retry. No userId sent. Earlier source comments said drafts were unavailable; canonical K5 guard in server.js9631–9643 now makes /articles/mine session-owned (handler51523). No backend change needed.
- Vendor Store: image editor1:1; existing POST /api/vendor/product-media; gallery preservation on edit, removal, guarded product save/readback; upload error/retry and cancellation without a late gallery commit. Earlier contract handoff missed this existing uploader; canonical server.js30867 and CW2 ZenBizA already implement it. No invented uploader or private KYC reuse.
- C15 Creator: preserve published insights and refresh correction; content503 is an error with retry rather than a false empty account. Private content/profile/insights requests use the captured-origin transport.

Required Main integration (UNAPPLIED owner patches):
1. Integrate PR84 engine, then this stacked source delta. No engine files changed here.
2. Apply/reconcile main-host-scope.patch in App.jsx atomically with this source: supplies immutable phase/boundary/public handle plus the EXISTING synchronous authFenceRef guard to ConnectHome/Create/Creator/Vendor and Profile mount points. Missing authority fails closed; no local credential or identity fallback. Patch preimage is canonical aa2d5cb. These screens must not be deployed without this host wiring.
3. profile-story-music.patch changes only ProfileV2 props/Journey music slot and playback timer pause; it is not applied to the protected working file. Its actual patched component is exercised in temporary browser copies. Reader opens an existing Zen sheet and reuses the reviewed player; closing stops audio. Main reconciles/applies this exact protected region under its integration ownership, without overwriting identity code.
4. PR83's existing backend/Spark/legacy-Story owner patches remain a separate intake. Do not stack obsolete standalone Music patches. The reused-pr83-files.txt entries are byte-identical to a745bf4, not a new provider catalogue or additional licensing claim. Git reuses original asset blobs. Only new C04 consumer/reader integration is tested here; old Music suites are not repeated.

Security contract: the host guard must reject an OLD origin before live headers are read, including B login before rerender and pending logout. Requests and editor completion check before dispatch and after await; unmount/caller cancellation aborts. Scope contains only phase, opaque boundary, public @handle and a live predicate. No bearer copy/storage, IDs as branding or automatic guest claims. Token refresh with the same boundary remains valid. Unknown/hydrating scopes never mount private forms. Plain watermark uses the authenticated host handle; isVerified remains ignored and badges omitted.

Focused reproduction: npm ci --ignore-scripts; node --test apps/customer/tests/customer-completion.test.mjs; PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CW2_EVIDENCE=/absolute/folder node apps/customer/tests/customer-completion/browser.mjs; npm run build --workspace apps/customer. Browser fixtures mount real React StrictMode/components/native media and execute the exact owner-patch factory. HTTP/auth responses are SYNTHETIC, not authenticated backend/PG or hosted acceptance. No SQL/runtime start performed. Existing engine, MSG, Q005, Shop/Learn and historical Music suites not rerun.

Reconciliation (Master Tracker read-only: Agent Control + Beta Feature Inventory rows72/73/79/83, compared against Git history):
| Feature | Source disposition | Remaining genuine dependency |
|---|---|---|
| Connect C04 / C14 / C15 | New owned implementation above; historical Creator585ee47 and Connect completion retained | Main host wiring, authenticated runtime/readback |
| C03 Story music reader | Exact functional owner patch and mounted proof supplied | Main ProfileV2 release/application; no protected edit performed |
| Messaging MSG A batches / existing calls and feed | Existing published source preserved; no rebuild or new transport invented | Main runtime/source acceptance; call transport/provider where unavailable |
| Article audience/disclosures; Creator held-comment queue | Existing truthful unavailable states preserved; no unsupported fields invented | Matching persistence/moderation contracts and approved UI scope |
| Creator memberships, earnings, Boost | HOLD; no premium entitlement/payment activation | Separate financial/security authorization |
| Mandi K02 / News | PR83 source preserved; no confirmed new owned-source gap | Main registration; dated/limited Mandi coverage; last live News upstream502, current availability unverified |
| Free Music discovery/player / Spark commands | PR83 implementation preserved; exact reviewed playback reused for Story | Main Spark transcript/registry wiring and hosted acceptance |
| Music private playlists/favourites | Existing PR83 client/API remain honest when unavailable | Main canonical library schema/grants; new migration NOT authorized |
| Worker portfolio | BLOCKED: no legitimate portfolio-media contract located in specified Worker component | Main/Work owner supplies public portfolio route/storage/readback contract. Existing /application/document is PRIVATE ID/selfie only and is NOT used |
| Handset image performance/memory | UNVERIFIED; PR84 desktop/fixture evidence retained | Physical handset CPU/native peak-memory acceptance, not inferred from bounded buffers |

No protected App.jsx, ProfileV2.jsx, ZenHost, backend, Q006 Studio, migrations or navigation source edited. MONEY_DISABLED=true;0036 HOLD. SOURCE IMPLEMENTED / FOCUSED AUTHOR TESTED; canonical integration, independent acceptance and hosting remain pending Main.

Final focused author result:10/10 Node,23/23 mounted checks PASS,0 uncaught page errors. Synthetic API identity/persistence is explicitly separate from real native licensed audio. Corrected modal layering and parent-dialog focus interception found during implementation; original failure log retained externally. See focused-results.json.
