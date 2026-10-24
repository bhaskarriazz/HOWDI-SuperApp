# Registry status reconciliation (24 Oct 2026)

The registry carries two independent status axes. They are not the same measure and must not be summed together.
- register_status: the status recorded in the source register (HOWDI-INVENTORY.csv) or 'not in register' for unregistered code.
- implementation_status: the recovery classification derived from runtime evidence, register notes and blockers (Completed requires runtime evidence).

Earlier summary figures (219 / 63) came from a document generated before commit d490e7d and are superseded.

## Cross-tab (rows)

| register_status | Completed | Partially Implemented | Pending | Blocked | On Hold | Not Started | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| BLOCKED-APPROVAL | 0 | 0 | 0 | 60 | 0 | 0 | 60 |
| BLOCKED-PROVIDER | 0 | 0 | 0 | 8 | 0 | 0 | 8 |
| HELD | 0 | 0 | 0 | 0 | 13 | 0 | 13 |
| IMPLEMENTED-UNVERIFIED | 0 | 149 | 0 | 0 | 0 | 0 | 149 |
| NOT BUILT | 4 | 0 | 44 | 0 | 0 | 156 | 204 |
| PARTIAL | 0 | 47 | 0 | 0 | 0 | 0 | 47 |
| PREVIEW-ONLY | 3 | 52 | 0 | 0 | 0 | 0 | 55 |
| SCREEN-SPECIFIC TEST REFERENCE PRESENT | 1 | 132 | 0 | 0 | 0 | 0 | 133 |
| not in register | 0 | 0 | 89 | 0 | 0 | 0 | 89 |
| **Total** | **8** | **380** | **133** | **68** | **13** | **156** | **758** |

## Integrity checks
- Rows: 758 (669 register + 89 unregistered).
- Unique IDs after fix: 758 of 758. Unregistered rows were duplicated under one blank ID and are now UNR-001 to UNR-089; original value kept in original_id.
- Ledger rows with a visual_ledger_status: 519 of 519 (all ledger rows matched).
- Register rows whose source_evidence is not 'source-files-found': 137. These are counted as no-source and cannot be Completed.
- design_approval 'approved by global authorisation' (406 rows) is not visual approval.

## Completed rows (8) and their evidence
- G01, GID009, INT002, INT003, INT004, GID-001, GID-002, GID-003 are Completed on synthetic-data browser runs (18/18 signup journey x3 fresh databases; 8/8 OTP re-login x3) at 824764f.
- Their register status is stale (NOT BUILT, PREVIEW-ONLY, SCREEN-SPECIFIC TEST REFERENCE PRESENT). The register is preserved unchanged; the recovery classification is in implementation_status.
- These are not founder acceptance. Founder review of the B1-01 record is still required.
- 4 of the 8 are NOT BUILT in the register; the crosstab above shows them.

## Correction (24 Oct 2026): GID-001, GID-002, GID-003 approved proof
- Inventory approved_proof for GID-001, GID-002 and GID-003 is "no source" (Founder to supply proof). Atlas status is BLOCKED BY MISSING SOURCE EVIDENCE.
- "Completed" in this registry means runtime-verified only. It does not mean approved proof exists or that founder acceptance is given.
- GID-001 is probably an alias of the sign-in "Welcome back" state (AUTH-05), which renders as the same screen as GID-002. See HOWDI-SEVEN-SCREEN-MAPPING.md.
