# Q-012A — P1 regression evidence, Studio adapter, capability reader

For: Claude Main (independent review), Codex Main (capability contract), founder.
Branch: `claude/q012a-site-studio`. Mock-backed evidence only: not authenticated HTTP, PostgreSQL, RLS or financial acceptance.
No merge, deployment, DNS or hosting. Q-007 remains HOLD.

## 1. P1-01 and P1-02: where the fix is

The corrections are in commit `69f567c` (previous round). This round adds the durable reproduction tests that Claude Main asked for.
It changes no production code for P1.

Every asynchronous state update in the POS bill screens (`orgStore.jsx`) is guarded:

| Screen | Async update | Guard before the update |
|---|---|---|
| New sale | bill response (new, line, remove, discount, hold) | screen still mounted (`alive`) **and** latest request (`seq`). The pointer is written only for this screen's own scope. |
| New sale | batch list after "choose a batch" | `alive` and latest request |
| New sale | error message | `alive` and latest request |
| New sale | Continue (open a draft) | `alive`; the pointer is set only for a draft; the display changes only for the latest request |
| Item search | lookup result and message | `alive` and latest request |
| Item search | add to bill | refuses before sending if the screen is gone; the bill number comes from `billFor(ctx, space)` at the click |
| Payment | finalise | `alive`; the pointer is cleared only if it is still that bill; the display changes only for the latest request |
| Held bills | resume and cancel | `alive` before the message, the pointer change and the reload |
| All organisation screens | `useGet` rows | stored with key `account|organisation|path`; a different key renders `loading` synchronously; the `live` flag drops late responses |

Two further layers:
- Every Store/POS screen is remounted when the account or organisation changes (`scoped` key), so no bill, message, selection or form text survives the change.
- Sign-out and a sign-in as a different account clear the pointer through `onAccountBoundary`, without waiting for a POS render.

## 2. Reproduction tests: fail on the defective code, pass on the fix

Runner: `apps/customer/tests/browser/business-os-q012a/run-scope.mjs`.
Command: `PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs node apps/customer/tests/browser/business-os-q012a/run-scope.mjs`

How the tests avoid false passes:
- Every late response is followed by a forced re-render of the same screen and organisation. At `ce8de95` the leaked pointer showed only on the next render, which an earlier version of this test missed.
- Every switch window is sampled on each animation frame. The sampler records the account, the selected organisation chip, the screen text and the probe text.
- A render probe records what `useGet` hands each render, so a stale render is caught even when React replaces it before the browser paints.
- Each block records an exception as a named failure, so later blocks still report.

| Run | Result |
|---|---|
| Fixed source (`69f567c`) | **45/45 pass** |
| Defective source (`ce8de95`: `orgStore.jsx`, `org.jsx`, `orgWork.jsx`, `howdiAccountCache.js` checked out, then restored) | **26/42 pass, 16 fail** |

Failures on the defective source (all measured, none hard-coded):
- A→B: **177 sampled frames on account B showed account A's `B101`**; Continue shown after re-render; B could add to A's bill; a bill-line request was sent.
- A→B→A: the returning account got a top-level Continue for the late bill.
- X→Y: frames with organisation Y selected showed X's bills (`B102`, `B101`, `B103`); Y could add to X's bill.
- Continue X→Y: frames in Y showed X's bill.
- X→Y→X: frames in Y showed X's bill numbers.
- **P1-02: one sampled frame showed organisation A's stock rows with organisation B's chip selected**, which matches Claude Main's frame-level reproduction. The render probe for A→B→A→B found **3 renders handed the other organisation's rows**.
- The sign-out block could not complete on the old code (exception recorded).
- STR-001 (old code): seller and missing-field cases showed branch controls.

On the fixed source the same checks report `leaked=` empty over 177 and 166 frames, `stale=0` over 6 renders, and `stale=0` over 114 sampled probe frames.

## 3. Regression on the final tree

| Suite | Result |
|---|---|
| `run-scope.mjs` | 45/45 |
| `run.mjs` (CRM) | 52/52 |
| `run-store-pos.mjs` | 41/41 (twice, under parallel load) |
| `run-pos-bills.mjs` | 43/43 |
| `run-store-mutations.mjs` | 19/19 |
| `run-crm2.mjs` | 20/20 |
| `site-studio-q012a2/run.mjs` | 47/47 |
| Node unit (`studio-model`, `siteStudioApi`, `siteStudioView`, `extModel`, `studioAdapter`, `orgCapability`) | 53/53 |
| `howdi-account-cache.test.mjs`, `org-screen-registry.test.mjs` | exit 0 |
| Customer `vite build` | passes (existing chunk-size warning) |

`run-store-pos.mjs` change: its route allow-list check now counts calls made after its first store screen mounts. The harness opens on CRM001, whose own CRM reads could land in the log under load (seen once in a parallel run). The check still covers every request the store and POS screens make.

## 4. Studio adapter (Priority 2)

Files (Q-012A-owned, new): `apps/customer/src/v8/zen/site-studio/studioAdapter.mjs`, `studioAdapter.test.mjs`.

- `validateDraft(draft)`, `adaptDraft(draft)`; errors are `StudioAdapterError` with a code. It fails closed.
- Canonical IDs only: `ST-FREE-001..015` from `FREE_TEMPLATE_CATALOG`. `tmpl-*`, `ST-FREE-016`, lower case and padded IDs are refused.
- Schema v1 exactly: draft keys and section keys must match, with no missing or extra keys (symbol keys and an own `__proto__` key are refused). Section ids, uniqueness, the 7 types, boolean visibility, 1–24 sections and the counter range are checked.
- Text is 1–80 characters with no reserved characters. Over 80 is refused, never shortened.
- Order, headings and visibility are kept; `visibleSectionIds` lists the shown sections in order.
- Looks: only `zen-blue-light` and `zen-blue-dark`, mapped to existing Zen tokens by name (`--z-page`, `--z-card`, `--z-cobalt`, `--z-ink`, `--z-muted`, `--z-soft`, `--z-line`). No colour values.
- Every sample block has `demonstration: true` and the label "Demonstration content. Replace it before publishing." It holds no prices, links, handles, addresses or dates. The contact action is disabled with the reason "Not available yet. Nothing is sent from this preview." `actions` is empty.
- Output is deeply frozen; input is not changed.
- Not registered: a test scans `apps/customer/src` and finds no importer. Its only import is `./studio-model.mjs`. It does not bind or import the legacy storefront renderer or the Gemini mapping.

Tests: 13/13. Mutation check: disabling the field check, or shortening text instead of refusing, each makes one test fail.

Not done: no renderer or screen uses the adapter. Gemini's questions G1–G6 in `Q012A-STUDIO-RENDERER-ADAPTER-CONTRACT.md` are still open. ST-FREE-003 → `tmpl-pottery` stays conditional.

## 5. Capability reader (Priority 3)

Files (Q-012A-owned, new): `apps/customer/src/v8/zen/home/extra/orgCapability.mjs`, `orgCapability.test.mjs`.

- `capabilityFor(space, code)` is true only for an explicit server `true` in the space's `capabilities` map.
- `canManageBranches(response)` is true only for `can_manage: true`.
- Missing fields, strings, numbers, arrays, inherited properties and role names are all false. The source does not mention roles (a test checks this).
- Not wired into any form yet. Without the server contract, using it would hide every action, so the existing behaviour (the server refuses, the refusal is shown in words) stays until Codex delivers. STR-001 already hides branch controls unless `can_manage === true`.

Tests: 5/5. The contract requested from Codex Main is in `Q012A-CAPABILITY-CONTRACT-REQUEST.md`.

## 6. Shared-file diff for Claude Main

Exact diff, `ce8de95..69f567c`, of the three shared files: `docs/handoffs/Q012A-P1-shared-files.diff` (103 lines).
- `org.jsx`: `useGet` only (key, keyed state, synchronous `loading` for a different key) and the removal of the now-unused `useRef` import. Nothing else in the file changed.
- `orgWork.jsx`: `Branches` body only (fail-closed on `can_manage`).
- `howdiAccountCache.js`: additive `onAccountBoundary` listener, called after the existing clear on owner change and at the start of release. The existing clearing logic is unchanged.

R1 check: `ZenKit.jsx`, `home/extra/account.jsx`, `shop/ShopOrders.jsx` and `App.jsx` have no changes since `ce8de95`. Shell, dock, CW2, Gemini files: none changed.

## 7. Unresolved backend dependencies

1. **Caller capabilities** for each space (Codex Main). Until delivered, Q-012A write forms stay visible and are refused by the server.
2. **`can_manage` on `GET /api/v8/org/branches`** (Codex Main). Until delivered, branch management is hidden for everyone.
3. **Real logout path**: sign-out was exercised through the harness's `releaseAccountCaches()` call, not the real `App.jsx` logout (which also reloads the page).
4. **Real backend acceptance** (authenticated HTTP, PostgreSQL, RLS) for every flow above: not done.
