# HOWDI approved visual index (24 Oct 2026)

Source of truth: `docs/consolidation/04-visual-acceptance-ledger.csv` (519 rows). Founder decision 2: the 180 pending proposals stay unapproved until each is individually verified. "Approved by global authorisation" in the register is NOT visual approval.

| Ledger status | Rows | Meaning |
|---|---:|---|
| Approved frame; functional, not re-reviewed | 83 | approved frame, real data |
| Approved frame; partial function | 62 | approved frame, some parts unavailable |
| PENDING founder visual acceptance | 180 | proposal, not approved |
| Preview only (no backend) | 74 | not a functional claim |
| Not applicable (unavailable state) | 120 | honest not-available state |

## Pending proposals (180)
Full list with module, title, file and status: `HOWDI-PENDING-PROPOSALS-180.csv` (all files exist in the tree).
Modules: Sports 18, Org-Admin 17, School 15, Org-Sales 15, Org-Hospitality 15, Org-POS 12, Org-HR 11, Org-Employee 10, Org-Store 10, Org-Grocery 10, Learn 8, Org-Website 7, Events 6, Spark 5, Account 4, Studio 3, Agriculture 3, Community 3, Org-Pharmacy 3, Connect 2, Shop 1, Move 1, Work 1.

Note: the ledger's own text lists non-Atlas IDs composed in this programme (for example STRPO1, GRORET1, HOTHK1, CNXKNOW1, LNX01, TCHWK1, SUPACC1, BOOKHOS1, ADR1, RW01, TA01, CAHUB). These are proposals, labelled as such.

## Known conflicts
- Move (RID008) shows a "Preview" pill but calls real `/api/v8/rides` routes; ledger classes it as PROPOSAL-LIVE.
- ID collisions resolved by spread order in `home/extra/index.js`: ORGSETUP overrides org.jsx for ORG001/006/007/009/010/014/015, OAD003, OAD008. X01–X04 are deprecated aliases of XA01–XA04.
- Runtime check of the Zen shell (desktop 1440): cream palette applies only to `<html>`; body and app root render blue-white. Signed-in Zen screens not yet measured.

## Decision index
Per-screen decisions for the 180 proposals are recorded in `HOWDI-VISUAL-DECISION-INDEX-180.csv`. Every row is UNDECIDED. None of the 180 has a capture in the gallery manifest; each needs one before a decision.

## Not approved by this document
Nothing in this index approves a visual. Approval requires the founder's individual decision per screen.
