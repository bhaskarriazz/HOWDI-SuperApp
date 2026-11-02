# Q-012A — P1 account and organisation state corrections, and STR-001 capability gating

For: Claude Main (security review of shared files), Codex Main (`can_manage` API field).
Status: implemented on `claude/q012a-site-studio`. Mock-backed evidence only. No merge, deployment, DNS, hosting or financial activation. Q-007 remains HOLD.

## 1. What was wrong

- **Bill pointer (`orgStore.jsx`).** The open-bill number was one module-level variable. Only the POS screens' render re-checked it, so a number could survive an account or organisation change until the next POS render. A bill request that was in flight when the scope changed could still set the pointer and the displayed bill.
- **Local screen state.** A POS screen kept its `useState` (bill, message, form text) when the account or organisation changed, because the component instance was reused.
- **Organisation rows (`org.jsx`, `useGet`).** A result was stored without its request identity. A render for a new organisation could receive the previous organisation's rows, because the effect that cleared them ran after that render.

## 2. What changed

| File | Change | Shared? |
|---|---|---|
| `apps/customer/src/v8/zen/home/extra/org.jsx` | `useGet` stores `{key, status, data}`, where the key is account id, organisation code and path. A render whose key differs gets `loading` synchronously, during render. An empty user id is tolerated, so hosts without a user object still load. | **Yes.** Claude Main asked for this fix. Other organisation modules (`orgOps`, `orgSetup`, `orgBatch15`, `orgHospitality`, `connectEvents`) use this hook; the Site Studio double and `howdi-account-cache`/`org-screen-registry` unit tests pass. |
| `apps/customer/src/howdiAccountCache.js` | Adds `onAccountBoundary(fn)`. Listeners run on `releaseAccountCaches()` (sign-out and session expiry) and on `claimAccountCaches()` when the owner changes. | **Yes.** Additive; the existing cache logic is unchanged. Claude Main to review. |
| `apps/customer/src/v8/zen/home/extra/orgWork.jsx` | `Branches` shows the add form and the close control only when `can_manage === true`. | **Yes.** Only the `Branches` body changed; `frame` and the other exports are unchanged. |
| `apps/customer/src/v8/zen/home/extra/orgStore.jsx` | (a) The pointer is `{scope, no}`. Every read goes through `billFor(ctx, space)`, which drops the number when the scope differs. (b) `onAccountBoundary(clearPointer)` drops it on sign-out and on a different account. (c) Each POS screen has an `alive` ref; responses are applied only while it is alive and only for the latest request. (d) `scoped(Body)` gives every Store/POS screen a `key` from `scopeOf(ctx, space)`, so an account or organisation change remounts it in the same render. (e) Held resume and cancel update the pointer only on success. | No (Q-012A-owned). |
| `apps/customer/src/v8/zen/home/extra/orgSales.jsx` | Header comment only (earlier round). | No. |
| `apps/customer/tests/browser/business-os-q012a/main.jsx` | Contract double: account 505 owns S-A and S-B; `/api/v8/org/branches` (rows, `can_manage`, `window.__omitCanManage`); one-shot response delay for any method (`__delayPath`); `__signInAs` mirrors App's claim; sign-out calls `releaseAccountCaches`; S-B has its own item and stock; a render probe for `useGet`. | No. |
| `.../run-scope.mjs` (new) | 43 checks (see section 4). | No. |
| `.../run-store-pos.mjs` | One assertion changed: S-B now shows its own seeded item (`Tea`) rather than "none recorded". Same intent: never S-A's item. | No. |

Not changed: the shared shell, `ZenKit`, the dock, `App.jsx`, the R1 security files, and other agents' screen packages.

## 3. Why the design is this way

- **Scope is checked on every read, and the screen is remounted on every change.** Two layers, so a change is caught even if one path is missed.
- **Clearing on sign-out does not wait for a POS render.** `releaseAccountCaches()` runs on logout, session expiry and account deletion. `claimAccountCaches()` runs on sign-in and at startup. Both now notify POS. (An earlier timer-based approach was dropped: a zero-millisecond clear raced the next screen's mount and emptied the Tender screen.)
- **Late responses are dropped at the source.** A screen that has unmounted ignores its responses. A screen that is live applies only the newest request's response.
- **Keys include the account.** `useGet` keys results by account, so a result for account A cannot be shown to account B even on the same organisation code.

## 4. Evidence (contract double, through the real UI and the real `zenApi`)

Commands: `PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/<runner>.mjs`

| Suite | Result on final code | Notes |
|---|---|---|
| `run-scope.mjs` (new) | **43/43** | Account A→B and organisation X→Y with delayed New bill and Continue responses; no pointer leak (Search add refused, no line sent); rapid X→Y→X with 300 ms reads; error and Try again on the open-bills list; sign-out then sign-in (the signed-out bill's Continue is gone, its draft remains in the list); render probe: 0 stale renders (see below); STR-001 owner, seller, missing field, and an owner add that saves; no horizontal scroll at 390 and 1280 px; no page errors. |
| `run.mjs` (CRM) | 52/52 | |
| `run-store-pos.mjs` | 41/41 | One fixture assertion updated (see section 2). |
| `run-pos-bills.mjs` | 43/43 | |
| `run-store-mutations.mjs` | 19/19 | |
| `run-crm2.mjs` | 20/20 | |
| `site-studio-q012a2/run.mjs` | 47/47 | Imports the changed `org.jsx` and `orgWork.jsx`. |
| `howdi-account-cache.test.mjs` | exit 0 | Imports `howdiAccountCache.js`. |
| `org-screen-registry.test.mjs` | exit 0 | |
| Customer app `vite build` | passes | Chunk-size warning is pre-existing. |

**Checks that discriminate old from new code.** These were run against the previous files, then restored:
- Previous `org.jsx` (`useGet`): the render probe records **1 render for S-B that contains S-A's stock** (`Rice 1kg`). New `useGet`: 0. The DOM observer could not detect this, because a click is a discrete event and React flushes the follow-up effect before the browser paints.
- Previous `orgStore.jsx`: the late New-bill response for account A is accepted on account B's screen, so a bill-line request is sent and the bill `B102` is shown in organisation Y. The new code refuses both.

Not evidence of: authenticated HTTP, PostgreSQL, tenant RLS, or financial acceptance. The sign-out in the harness calls `releaseAccountCaches()` directly, which mirrors `App.jsx`; the real logout (which also reloads the page) was not run.

## 5. STR-001 capability gating: contract for Codex Main

**Requested backend change (not made here):**

- Endpoint: `GET /api/v8/org/branches`.
- Add `can_manage: boolean` to the response. It is `true` only when the caller holds `structure.manage` in that organisation.
- The existing `structure.view` guard on the read stays as it is.
- Keep the branch-create and branch-close guards (`structure.manage`). The server still refuses every change.

**Frontend rule (implemented):** `can_manage === true` shows the add form and the close control. A missing field, `false`, `null` or any other value hides them. The role's display name is never used.

**Effect until the field exists:** branch controls are hidden for every caller, including owners. This is intentional: it fails closed, and it is the only honest state until the server states the capability.

**Questions for Codex Main:** confirm the capability name `structure.manage` is the one that guards `createBranch` and close in `org-hr.cjs`; confirm `/api/v8/org/branches` is the route the frontend reads (it is the route the `Branches` body already uses).

## 6. Remaining gaps

1. **Sign-out is verified through the harness's `releaseAccountCaches()` call only.** The real `App.jsx` logout path (which reloads the page, which also clears module state) was not exercised. Needs a browser run of the real app.
2. **CRM screens (`orgSales`, `orgBatch16`) are not remounted per scope.** They rely on the `useGet` fix for rows. Their local form text is kept across an organisation switch. This is not bill or server data, but it should be wrapped with the same `scoped` helper in a follow-up, which is a Q-012A-owned change.
3. **Branch controls depend on the backend field**, which does not exist yet. Until Codex Main adds it, STR-001 shows the list without management controls for every role.
4. **Organisation switch within a live screen** was tested through the chip picker (discrete events) and the render probe; a non-discrete switch path does not exist in the app today.
5. POS002 PIN, POS012 offline queue, and CRM015 commission remain "not available" and were not changed.

## 7. Shared-file review request (Claude Main)

Please review, in order:
1. `howdiAccountCache.js`: the `onAccountBoundary` listener. It runs after the existing clear and claim logic and is wrapped in `try`, so a failing listener cannot block a boundary.
2. `org.jsx` `useGet`: the key now includes the account id; the key is `"<account>|<org>|<path>"`, with the account part empty when there is no user object.
3. `orgWork.jsx` `Branches`: fail-closed gating on `can_manage`.
