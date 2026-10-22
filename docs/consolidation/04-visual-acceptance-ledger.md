# 4. Visual acceptance ledger

Full ledger: `04-visual-acceptance-ledger.csv` (519 rows; fields: screen_id, module, title, proof_basis, acceptance_status, data_source, functional_interactions, unavailable_interactions, responsive_states, file). Derived from `recon/screens.csv` (status rules in `recon/screens.md`). Responsive states are **not reviewed** for any screen — deferred to Wave E gate G8. A functional screen is not a visually approved screen.

## Counts
| Status | Screens | Acceptance meaning |
|---|---:|---|
| LIVE (approved Zen V2/V8 frame, real data) | 83 | approved frame; not re-reviewed |
| PARTIAL (approved frame, part preview/unavailable) | 62 | approved frame; partial function |
| PROPOSAL-LIVE (composed from a title, real data) | 180 | **PENDING founder visual acceptance** |
| PREVIEW (labelled preview, no backend) | 74 | not a functional claim |
| UNAVAILABLE (honest not-available state) | 120 | n/a |

## PROPOSAL-LIVE screens awaiting acceptance (180)
Account (4): ADR1, G25, RW01, SUPACC1 · Connect (2): CNXKNOW1, CON011 · Shop (1): SHP013 · Spark (5): SPK010–SPK014 · Move (1): RID008 · Work (1): TA01 · Learn (8): CAHUB, LNX01, TCH004–TCH007, TCH012, TCHWK1 · School (15): EDU004/005/006/016/018, INS003/007/008, SC01–SC05, STU002, STU007 · Sports (18): SPD001–004, SPT001, SPT003–012, SPT014, SPT015, SPT018 · Studio (3): ART006, ART007, ART010 · Agriculture (3): AGR002, AGR003, AGR011 · Events (6): EVT001–003, EVT005–007 · Community (3): CIV006, CIV007, CIV010 · Org-Admin (17): OAD001/002/003/005/006/008, ORG001/006/007/008/009/010/011/013/014/015/017 · Org-Sales (15): CRM001–CRM014, CRM016 · Org-HR (11): HRM001/002/005/006/007/008/009/010/011/013/014 · Org-Employee (10): EMP001–EMP008, EMP011, EMP012 · Org-POS (12): POS001, POS003–POS011, POS013, POS014 · Org-Store (10): STR002–STR010, STRPO1 · Org-Grocery (10): GRO002–GRO010, GRORET1 · Org-Hospitality (15): BOOKHOS1, HOT002–007, HOT009–014, HOTHK1, HOTRS1 · Org-Pharmacy (3): MED002, MED003, MED011 · Org-Website (7): WEB002, WEB004, WEB009, WEB010, WEB015, WEB016, WEB017.

Non-Atlas IDs among them (composed in this programme): STRPO1, GRORET1, HOTHK1, HOTRS1, CNXKNOW1, LNX01, TCHWK1, SUPACC1, BOOKHOS1, ADR1, RW01, TA01, CAHUB. The SH12 return-request form is an extension inside an approved screen and carries its own proposal label.

## Notes
- RID008 shows a "Preview" pill but calls real `/api/v8/rides` routes and footers as a proposal; classify as PROPOSAL-LIVE.
- ID collisions are resolved by spread order in `home/extra/index.js` (ORGSETUP overrides org.jsx for ORG001/006/007/009/010/014/015, OAD003, OAD008); X01–X04 are deprecated aliases of XA01–XA04.
- All 29 IDs the handoff lists as unsupported render honest unavailable states (table in `recon/screens.md`).
