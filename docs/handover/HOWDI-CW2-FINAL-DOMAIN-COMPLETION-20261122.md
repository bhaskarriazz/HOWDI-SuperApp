# HOWDI CW2 Final Domain Completion — 2026-11-22

**Owner:** Codex Workspace 2 (CW2)  
**Source branch:** `cw2/final-domain-completion-20261122`  
**Base:** `origin/release/beta-integration-rev3` at `dabdff6014d30a2a5fa4722e601903df2cfaa52e` (confirmed against the remote before edits)  
**Final integration and hosting:** Gemini Antigravity

This is an isolated source delivery. It is not merged into the release and is not hosted. Gemini owns integration/mounting; the team’s hosted acceptance test remains pending.

## Source changes delivered on this branch

| Feature | Implementation | Verification |
|---|---|---|
| School setup / teacher assignment | `CA09` now offers selected-school class-teacher and subject-teacher assignment via existing scoped endpoints. UI checks the selected school's `school.structure` capability and active member handles before offering writes. | `tests/howdi-school-education-complete.test.mjs`: 10/10 pass; Customer production build pass. |
| `INS007` student records | Roster entries open their selected school record using the server-scoped student API. Detail shows guardian name, relation and link status without contact details or invite codes. | Same school test: selected-space request header, route contract and privacy assertions pass; Customer production build pass. |
| `EXT-0115` / `CW2-HELP` | Public Help hub, local search entry, topic cards and featured answers. | `tests/q012-e-help-company.test.mjs`: 4/4 pass; Customer production build pass. |
| `EXT-0116` / `CW2-FAQ` | Versioned searchable/category-filtered FAQ, source notes, detail state, empty result, temporary helpful feedback. | Same Q-012-E tests pass. |
| `EXT-0117` / `CW2-CHAT` | Deterministic FAQ retrieval with topic prompts, sources, no-match fallback and contact escalation. Question and feedback remain in component memory only; no provider/network/storage call. | Same Q-012-E tests pass; static check confirms no provider, API, localStorage or sessionStorage integration. |
| `EXT-0118` / `CW2-PRIV` | Clearly labelled draft with anchor navigation and explicit unresolved legal/product decisions. | Same Q-012-E tests pass; references approved retention framework. |
| `EXT-0119` / `CW2-ABOUT` | Approved tagline and six pillars only; no unverified company claims. | Same Q-012-E tests pass. |
| `EXT-0120` / `CW2-CAREERS` | Honest no-verified-openings state; no CV or interest collection. | Same Q-012-E tests pass. |
| `EXT-0121` / `CW2-CONTACT` | Local length/topic/honeypot validation and explicit **not sent or stored** outcome. No contact endpoint is called. | Same Q-012-E tests pass; static no-network/no-storage assertion. |

Q-012-E exports and proposed public paths are documented in [help-company/README.md](../../apps/customer/src/v8/zen/help-company/README.md). No shared shell, route registry or `App.jsx` change was made; these pages remain unmounted pending Gemini’s integration gate. The new layout is a visual proposal; Privacy requires separate legal/founder approval.

## Existing release source reconciled

The current release contains the earlier CW2 domain deliveries through its Revision 3 integration (including shop/cart, Learn, customer Grocery, grocery staff operations, Seller, and related Workflows). CW2 reviewed the existing PR summaries rather than replaying those deltas. The release also contains the functional School admissions, bulk roster, guardian consent, attendance, homework, timetable, notes, controlled assessment review, results/report cards, College aliases, and Learn course/passport paths. Existing SchoolMore disclosures were carried forward on this branch in commit `22f8552`.

## Blocked transitions and missing contracts

- **HOTS:** source has no HOTS education consumer, durable generation-job API, approved media asset processing/review/assignment contract, or Copilot-owned media Studio integration. Generation, upload, approval, assignment and learner playback remain unavailable. No fake jobs or media are created. A precise contract request was added to Codex Main issue [#64](https://github.com/bhaskarriazz/HOWDI-SuperApp/issues/64).
- **School-issued documents and exits:** school certificate issuance/verification/revocation/reissue, hall tickets, transfer/leaving/exit, scholarship decisions, document submission, school cancellation/refund, transport and admission-number correction have no matching approved school API in the inspected contract. Learn course certificates remain distinct and server-issued.
- **Learn paid entitlement:** paid enrollment remains off while `MONEY_DISABLED=true`; no purchase or payout was enabled.
- **Contact service:** EXT-0121 needs a documented inquiry endpoint with server validation, abuse controls, consent/retention rules and an acknowledgement/reference response. Until then it is validation-only and never claims delivery.
- **Company/legal content:** verified entity/contact details and final Privacy/Terms/Cookie policy require founder/legal decisions. The repository retention framework says periods are unapproved and no final deletion/anonymisation job exists.
- **Visual acceptance:** CSS has responsive rules, keyboard focus styling and dark/high-contrast treatments, but source builds do not prove rendered behavior. I attempted a temporary local preview; the desktop browser bridge failed to initialize and headless Chromium timed out before producing a screenshot. No screenshots are attached. Gemini/team visual checks at 390/768/1280/1440px and hosted tests remain pending.

## Safety and scope

- `MONEY_DISABLED=true` remains unchanged. No provider purchase, wallet movement, payout, real contact submission, production migration, database change or deployment was performed.
- No shared `App.jsx`, Home, route, header, dock, backend/Admin, migration, or Copilot-owned media file was modified.
- No credentials, secrets or database dumps were added.
- Current branch HEAD and all commit SHAs are included in the CW2 source handoff pull request and its PR conversation. Gemini alone integrates and hosts.

## Commands and results

```text
cd apps/customer
node --test tests/howdi-school-education-complete.test.mjs
# pass: 10, fail: 0

node --test tests/q012-e-help-company.test.mjs
# pass: 4, fail: 0

npm run build
# pass: 413 modules transformed; existing >500 kB chunk advisory remains
```

`git diff --check` passed before each pushed source commit. No broad unchanged test suite or database suite was run.
