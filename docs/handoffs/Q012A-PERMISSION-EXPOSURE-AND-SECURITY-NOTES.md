# Q-012A — Permission exposure audit and security coordination (for Claude Main)

Status: findings and proposals. No shared R1 security file was changed. One stale comment in a Q-012A-owned file was
corrected (see section 4). Backend source read from `origin/claude/q012a-site-studio` (`backend/org/*.cjs`), not run.

## 1. Backend guards for the Q-012A write actions

| Screen | Action | Backend guard (file:route) | Note |
|---|---|---|---|
| CRM013 | Add territory, add seller, route lead, close territory | `org-crm2.cjs` `need(ctx,'crm.manage')` | — |
| CRM014 | Set target, cancel target | `org-crm2.cjs` `need(ctx,'crm.manage')` | — |
| CRM (sales) | Add lead/follow-up/quote/order actions | `org-crm.cjs` `crm.sell` or `crm.manage` | — |
| POS | Open shift, counters, assignments | `org-pos.cjs` `pos.manage` | — |
| POS | New bill, lines, hold, finalise, abandon, return request | `org-pos.cjs` `pos.sell` (cashier: own bills only) | — |
| POS | Discount decide, void/return approve | `org-pos.cjs` `pos.approve` (not own bill) | — |
| STR (stock) | Adjust, damage, transfer, inward, supplier, reorder | `org-store.cjs` `stock.manage` | — |
| STR-001 | Add branch | `org-hr.cjs` `structure.manage` | — |
| ORG010 | Change role | `org-membership` route, guard not re-read (UI copy says only an owner may change the owner role) | not re-read |

## 2. Exposure: write controls shown to every role

The Q-012A screens (`orgBatch16.jsx`, `orgStore.jsx`, `orgSales.jsx`, `orgWork.jsx`) show write forms to every signed-in
member. There is **no client-side gate** on any of them. A member who lacks the capability sees the form, submits,
and the server refuses with 403. The refusal is shown in words ("Your role cannot do this." through `say(er)`), and the
harness tests this for CRM013 and CRM014 with a seller (404). Result: an action the caller cannot perform is **visible**
and refused on submit. The server is the only enforcement point. This is consistent with the rule "the server decides
who may do what", but it is not "visibly unavailable".

## 3. Why the UI cannot gate it today (no client-readable capability source)

- `GET /api/v8/org/spaces` returns each space's `role` and `role_label`. It does not return capabilities.
- `GET /api/v8/org/roles` returns the role matrix and the caller's bundles (`you`), but `listRoles` requires `members.view`
  (`org-tenants.cjs`). The seeded roles give `members.view` to owner and manager only (`0003_org_seed.up.sql`). A seller
  cannot read it, so the seller cannot compute their own capabilities from it.
- Hard-coding role-to-capability maps in the frontend would duplicate the backend matrix and drift from it. This was
  **rejected**.

**Proposal (needs backend authorisation, not made here):** add a read-only `capabilities` array for the caller to
`/api/v8/org/spaces` (or a `GET /api/v8/org/me/capabilities` route). The frontend would then hide or disable write
forms the caller cannot use, keep the server refusal as the authority, and show "Your role here doesn't include X."
Until that exists, forms stay visible and are refused in words. This is a known gap, not a verified control.

## 4. Changes made in this round

- `apps/customer/src/v8/zen/home/extra/orgSales.jsx` header comment: removed CRM013 and CRM014 from the "not available"
  list. They are implemented in `orgBatch16.jsx` and tested. This was a stale availability label and is a comment-only change.

## 5. Priority 4 security points — status for Claude Main

| Point | Status | Evidence | Shared file touched? |
|---|---|---|---|
| Account-switch safety (organisation list and code) | Fixed in `4c30036`: `useSpace` ties list and code to `userKey`, resets on account switch, and returns only account-matched state. | CRM check: account 303 previously received S-B's code; the check failed before and passes after. | `org.jsx` (submitted for review) |
| Account-switch safety (POS bill pointer) | Fixed in `7cb5ba0`: `bindBill` resets the open bill pointer on account or organisation change. A cashier's own draft list is reachable after a switch. | `run-pos-bills` cross-account case: zero requests to the other account's bill. | `orgStore.jsx` (Q-012A-owned) |
| Account-switch safety (Studio drafts) | Scoped by `studioScopeKey` in `siteStudioApi.mjs`/`studioDraftHook.jsx`. | Site-studio runners. | none |
| Organisation-switch stale rows | **Open gap.** `useGet` (`org.jsx` ~line 31) keeps the previous `st` for one render when `space` or `path` changes, before its effect sets `loading`. A child rendered with the new `space` can show the old organisation's rows for that render. Late responses are already ignored by the `live` flag. | Not tested: the double gives each account one organisation, so an organisation switch cannot be produced. | `org.jsx` (shared) |
| STR-001 role-sensitive controls | **Same exposure as section 2.** `Branches` shows "Add a branch" to every member; POST is `structure.manage`. Refused in words, not hidden. | Not separately tested (the double has no branch POST). | — |
| Cross-account POS bill pointer protection | Covered as above. Backend `org-pos.cjs` line ~152: a non-`pos.view` caller may read only bills they own. | `run-pos-bills`. | none |

Proposed fix for the open organisation-switch gap (not applied; shared file): store the request key with the state and
treat a mismatch as loading, for example `const [st, setSt] = useState({ key: null, status: 'idle' })` and render
`status: 'loading'` whenever `st.key !== path + '|' + space`. Claude Main to authorise, and a test should record the DOM
of the list during an organisation switch with a `MutationObserver` to show no old rows appear.

## 6. Shared-file changes in this branch (for review)

- `4c30036` `apps/customer/src/v8/zen/home/extra/org.jsx` (submitted earlier, not changed here).
- `e5d7f62` `apps/customer/src/v8/zen/home/extra/orgWork.jsx` (submitted earlier, not changed here).
- No new shared-file changes in this round.

## 7. Evidence boundaries

- Contract-double evidence only: the Business OS harness (`apps/customer/tests/browser/business-os-q012a/`).
- Not evidence of: authenticated HTTP, PostgreSQL, tenant RLS, or financial acceptance. The backend files above were
  read, not executed in this round.
- Q-007 remains HOLD. No merge, deployment, DNS, hosting or financial activation.
