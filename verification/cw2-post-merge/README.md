# CW2 focused post-merge acceptance — STAGED, NOT EXECUTED

This isolated runner targets only the newly consolidated/unverified gates from the Founder standby directive. It does not invoke historical suites, create accounts/databases, run migration scripts, build/deploy, or modify the candidate checkout. PR80 and PR81 branches, server.js, admin-route-policy.cjs, ZenHost and Product Studio remain frozen. Correction work is permitted only after Main identifies a specific conflict/defect.

Pinned intake packages: Spark a3fc56037ec337966383ae1eb88eca169993e418; Move 14cdc55e37fe7636428235285520a43796a51a63; Shop/Learn 81d40f027fab5f9d77c0488212b22bb216c4642e; Education 3fa120aee30aa36c9cbeeb76b5c885620e816f4c. These are not a claim that a consolidated/deployed SHA exists. Main must publish the final exact SHA.

## Safe staging and harness validation

From the verification branch:

```
node --test verification/cw2-post-merge/runner.test.mjs
node verification/cw2-post-merge/run.mjs --plan
```

Default/--plan: fifteen NOT RUN gates; no credentials, network, SQL, browser, migrations or closed suites. Only the new runner's own safety tests are executed during preparation. JSX is syntax-transformed only, not mounted against an old candidate.

## Execution handoff — exact inputs Main supplies when ready

1. Clean checkout at the full consolidated SHA, with dependencies already installed from the candidate's lockfiles. The runner never fetches/merges/pulls or installs dependencies. Package ancestry is recorded; cherry-pick provenance needs Main's reconciliation receipt, never assumed from ancestry alone.
2. Local and hosted copies of candidate.example.json. Local apiOrigin is an explicit loopback address/port; hosted is exactly https://beta.howdi.in. No public howdi.in or direct Admin deployment.
3. Private fixture file OUTSIDE all source checkouts, mode 0600, pointed to by CW2_POST_MERGE_PRIVATE. Use existing Main-provisioned synthetic accounts A/B, distinct publicUsername and bearer, synthetic:true. Never put credentials in commits, issues, logs or chat. Each environment needs its own fixtures/receipt; do not mix local/hosted accounts or databases.
4. shop: synthetic public query/productId and a FRESH deliveredItemA not already reviewed. Individual staff fixtures global/org/noMfa each require synthetic:true and staffToken; Main must attest actual grant/MFA states, not supply random invalid tokens as a proxy for MFA testing.
5. education: schoolA (A member/teacher; B non-member) and institutionB (B member). A is an approved Learn teacher. These selectors are not authority; real routes must enforce membership.
6. releaseReceipt: candidateSha, approvedBy:"Codex Main", apiOrigin, databaseName, syntheticOnly:true, moneyDisabled:true, migration0036Executed:false, runId, startedAt and finishedAt. This attests only the bounded consolidation/deployment run, not all historical attempts. For hosted identity: hostedAsset {path:"/assets/<actual entry bundle>",sha256:"<actual matching artifact digest>"}. The browser independently reads/hashes that protected asset before hosted UI checks; a login/Access page cannot satisfy it.
7. database: runtimeUrl (identified restricted role), ledgerReaderUrl (authorised read-only canonical ledger visibility), reviewMigrationVersion (Main's actual allocated/applied version, never 0036), reviewMigrationSource (the exact committed relative .up.sql path, with its .down.sql pair). The ledger checksum must match the candidate source using the canonical runner's up + NUL + down hash; an unrelated occupied migration cannot satisfy the review gate. db.ledger reads the existing howdi_org.howdi_org_schema_migrations contract from backend/scripts/migrate.cjs; if Main changes the canonical ledger contract, supply that exact source handoff before using this probe. No migration runner is imported/executed. Ledger absence does NOT prove an attempted migration never ran; execution receipt and applied-history checks are distinct gates.
8. Local rollback only: allowLocalFaultInjection:true, allowSyntheticApiWrites:true; receipt.disposableDatabase:true and faultInjectionAuthorized:true; identified loopback *_preview ownerUrl; learn.practice {ref:"WRK-<12 uppercase hex>",internalId:<private fixture mapping>}. This adds a temporary uniquely named trigger scoped to that ONE synthetic practice audit, calls the actual API, verifies submission+Passport unchanged, and removes the trigger/function in finally. It NEVER operates on hosted/non-loopback databases. Main supplies the fixture/lease; runner does not bootstrap/provision it.
9. Hosted: an existing authorised Access storageState file at hostedAccessState; actual UI selector plans (below); authSource and the actual integrated offlineEngineSource path. Access is never bypassed. No hardcoded service tokens. Only configured exact-origin accessHeadersByOrigin may be sent by direct API probes; redirects are never followed with credentials.

Enable synthetic non-financial writes only in the authorised execution config, after Main's exact candidate/fixture handoff. These are runtime prerequisites, not another general Founder approval request.

```
CW2_POST_MERGE_PRIVATE=/private/main-local-fixtures.json \
CW2_PLAYWRIGHT_MODULE=/path/to/existing/playwright/index.mjs \
node verification/cw2-post-merge/run.mjs /private/local-candidate.json --execute --out /tmp/cw2-local-UNIQUE.json

CW2_POST_MERGE_PRIVATE=/private/main-hosted-fixtures.json \
CW2_PLAYWRIGHT_MODULE=/path/to/existing/playwright/index.mjs \
node verification/cw2-post-merge/run.mjs /private/hosted-candidate.json --execute --out /tmp/cw2-hosted-UNIQUE.json

node verification/cw2-post-merge/run.mjs --combine /tmp/cw2-local-UNIQUE.json /tmp/cw2-hosted-UNIQUE.json --out /tmp/cw2-combined-UNIQUE.json
```

Outputs must be NEW absolute .json paths outside source checkouts. No existing file is overwritten. Exit 0 = all required gates PASS, 1 = FAIL, 2 = incomplete/NOT RUN. The combiner accepts only matching-SHA execution reports from this protocol: local source/component/rollback results cannot replace hosted API, database or browser evidence. Its PASS is focused technical acceptance only, never deployment authority or automatic release-gate clearance.

## Fifteen newly integrated/unverified gates

- candidate.identity: clean exact source and package ancestry evidence (not blanket integration acceptance).
- shop.search: actual legacy public GET /api/shop/products?q=... is 2xx with products and the known synthetic item, not 500/health/HTML/unrelated data. Customer responses are scanned for internal identity keys/UUIDs.
- shop.rbac.persistence: real request-local review create/replay/readback, changed-payload 409, B cannot review/read A's item; actual individual global shop.moderate queue/decision, database readback of exactly one review and two customer/staff audit events, org denial, MFA denial and customer denial. Real non-financial API writes, no in-memory registration patch in this runner.
- db.runtime: identified restricted runtime role and actual review table.
- db.ledger + db.no0036.execution: actual canonical applied history plus separate Main bounded-run receipt. No migration allocation or execution by CW2.
- learn.education.api: actual Teacher Workspace payload plus /api/v8/school/overview and /api/v8/institution/overview, cross-space denial and public identity checks.
- learn.rollback: ONE actual approval/audit outage on the disposable local fixture, never hosted, and atomic rollback of status/Passport. This is a new integration gate, not rerunning the closed 13-case suite.
- component.route.coexistence: actual candidate ZenHost/ZenLearn mounts LNT01/COL01/CAHUB together. Empty response fixtures test registration/runtime composition only, not authenticated API acceptance.
- component.request.snapshot: actual retained mounted ctx after B credentials go live before rerender, pending logout, unmount: zero writes; current B positive control: one. No handwritten host or session model substitutes for imported components.
- component.settlement: candidate settleIfCurrent drops delayed success AND failure while allowing current settlement.
- component.timer.teardown: actual ConnectHome/Messages polling cleanup on account switch and unmount; already-retained old timer callbacks must dispatch no requests. Synthetic transport only. Does not claim all 281 historical call sites are audited.
- hosted.release.identity: live protected artifact checksum against Main's exact source receipt.
- hosted.auth.boundaries: REAL UI login A/switch B/retained actions/current B/logout, measured network writes. No route mocks or storage-only identity simulation.
- hosted.offline.replay: REAL native app queue while offline, sign-out, reconnect/login B (zero A replay), B queue unchanged, restore A (one replay). The runner owns network/offline observation; no synthetic SyncEngine/queue is supplied.

## Native hosted UI plans (no invented engine API)

hostedUiPlans contains arrays named loginA, prepareAAction, switchToB, currentBAction, prepareBAction, beginLogout, queueAOffline, signOutOffline, loginB, verifyBQueueUnchanged, signOutB, restoreA. Each step is {action:"click"|"fill"|"visible"|"check",target:{role,name}|{css},valueFrom:"accounts.A.password"}. Values are resolved from the private fixture only. retainedAction is a locator {role,name}|{css}; it captures the actual mounted React onClick, not a newly fabricated action. No arbitrary JS, direct auth-state mutation, HTTP mocks or fake queue operations are supported. Provide actual per-candidate selectors from Main's working application. Source auth currently uses #hv2-id and #hv2-pw; do not infer the remaining navigation selectors or invent missing onboarding fields.

Offline queue timing must be observed over Main's actual configured retry window (replayObservationMs), not assumed from a fixed 1.5-second default; private fixture plans must visibly establish the real queued action and restored identity. These are only cross-account replay probes, not full DAG/TTL/10-minute offline-spec acceptance.

## Current honest blockers / evidence boundaries

No final Main consolidated/deployed SHA was supplied in this standby handoff. No runtime/provisioned fixture or Access state has been requested from the Founder in chat.

Read-only recovery found connect-request-gate.mjs/settleIfCurrent and Connect/Messages timers. The offline branch has backend ActionRegistry/CanonicalHasher/TransactionRunner; no client SyncEngine was found in the current PR81 checkout. Drive's HOWDI_GEMINI_MASTER_HANDOFF_2026-11-12.md (file 1S3Pb0jphNXnJWFzxOfskSypPVTGatiI4) summarises HOWDI-OFFLINE-IDEMPOTENCY-SPEC-01, but exact-name/spec filename searches did not return the full spec or native engine contract. A summary is not implementation evidence. Main/coordinator must identify the actual integrated engine source and approved UI/fixture contract; until then offline replay remains NOT RUN, never a model-based PASS.

No acceptance, merge, hosting, Source correction, schema/migration, paid OTP/payment or emergency dispatch has occurred. MONEY_DISABLED=true, migration0036 HOLD, public @handles and tel:108/no-simulated-dispatch remain invariant. No modifications to frozen PR80/81 or protected files.
