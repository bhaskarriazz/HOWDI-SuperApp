# Atlas → implementation reconciliation (refreshed 21 Oct 2026 on candidate 851eb35)

Basis: the read-only audit of 21 Oct 04:40 (`LEDGER-A` approved proofs/registered screens; `LEDGER-B` Atlas), refreshed against today's candidate. Per-screen file: `docs/atlas/ATLAS-586-STATUS.csv`. Workstream grouping is my mapping of Atlas module codes and is a proposal.

## Verified totals
* **586 unique Atlas screen IDs** (586 rows, 586 distinct IDs, no duplicates). The "~600" is not confirmed: 586 + ~16 PRJ screens would be 602, but no source lists those 16.
* **Approved and implemented: 101** (all "implementation present, visual comparison pending" — **0 are pixel-verified**).
* **Approved but not implemented: 1** (ARV-011 / AJ04, Admin). The other six the 04:40 audit listed (Language, Accessibility, Logout/sessions, SmartView URL/browser/reader) now exist on the candidate (Q02, G20, SV01–SV03).
* **Not buildable yet:** 292 proposals awaiting founder approval; 130 "adopt closest approved proof or treat as new" decisions; 62 blocked by missing source lists or ID collisions (Admin visual PDF 44, finance/security lists, MSG/CAL/CF lists, X02/X03 collisions).
* Approved proofs outside Atlas (Ledger A, 230 rows): 170 implemented earlier; the 32 "approved not implemented" are now: G20, G21, Q01–Q04, SM01, SV01–SV12 **built on the candidate**; AD01–AD06 and AJ01–AJ07 (13 Admin) **still missing**.

| Workstream | Total | Implemented (comparison pending) | Approved, missing | Founder decision | Proposal (unapproved) | Blocked (source missing/collision) |
|---|---|---|---|---|---|---|
| Shared onboarding / account / system | 69 | 19 | 0 | 14 | 26 | 10 |
| Connect | 96 | 12 | 0 | 11 | 71 | 2 |
| Spark | 18 | 8 | 0 | 5 | 5 | 0 |
| Shop (incl. vendors, makers, farmers, artists) | 64 | 18 | 0 | 34 | 12 | 0 |
| HPay / money (blocked) | 10 | 7 | 0 | 3 | 0 | 0 |
| Work | 16 | 9 | 0 | 7 | 0 | 0 |
| Move | 22 | 10 | 0 | 11 | 1 | 0 |
| Learn | 14 | 4 | 0 | 5 | 5 | 0 |
| School | 54 | 12 | 0 | 17 | 25 | 0 |
| Organisation OS | 165 | 2 | 0 | 13 | 144 | 6 |
| Admin | 58 | 0 | 1 | 10 | 3 | 44 |
| **All** | **586** | **101** | **1** | **130** | **292** | **62** |

## Missing approved screens by module
* Admin: AD01–AD06, AJ01–AJ07 (13 approved proofs; AJ04 = ARV-011). Nothing else approved is missing in any module.

## Why there is no approved non-Admin batch left to build
Every approved Zen V2 / amendment screen outside Admin is already registered and rendering. The remaining ~485 Atlas screens are unapproved proposals, adopt-or-new decisions or source-blocked, and the rule is not to build proposals as final screens. Building Admin now would put 13 screens over a backend with a single shared admin identity, no roles/permissions, a spoofable audit actor and 33 money-affecting routes (see ADMIN-INTEGRATION-READINESS-REVIEW) — so it needs your go-ahead on authorization first.

## Proposed batches (for your order)
1. **Verification batch (no new UI):** pixel-compare the 101 implemented screens against their proofs at 390/768/1280/1440, starting with Home, Shop, Move, Work, Learn. Converts "pending" to verified/mismatch.
2. **Works guest-booking journey fix** (defect below) — Work.
3. **Decisions needed from you:** the 130 adopt-or-new items (largest: Shop 34, Shared 14, Move 11, Connect 11, Admin 10, School 17); approve or reject proposal groups (Organisation OS 144, Connect 71, School 25).
4. **Admin Batch D:** server-derived actor + RBAC + money-route gating first, then AD01–AD06/AJ01–AJ07.
5. **Source supply** to unblock 62 rows.

## Works guest-booking draft check (static review, not browser-run)
* Zen Work (current path): a guest tapping "Book" is sent straight to sign-in (`ZenWorkBook.jsx` ~L106 `ctx.user ? setSheet(true) : ctx.requireLogin()`), so the booking sheet never opens for guests and **no draft can be prepared before sign-in**. This contradicts the founder rule "preserve guest browsing and draft preparation".
* Legacy modal (only when Zen is off): the form keeps state; after commit 851eb35 a guest submit shows "Please sign in…". Whether the form survives the login overlay was not verified.
* **Defect WRK-DRAFT-001 (open, for the Works batch):** let guests open the booking sheet, keep the draft in session storage, require sign-in only at confirm, then restore the draft and resume at the same worker/screen after sign-in.

## Sources
`scratchpad/AUDIT/` (LEDGER-A/B, RECONCILIATION-67, FOUNDER-SUMMARY, render-390/768/1280/1440 JSON, build-ledger.cjs); `howdi-review-package/ADMIN-INTEGRATION-READINESS-REVIEW.md`; Atlas sources are not in Git (scratchpad only). Not rerun: render audit, test suites.
