# HOWDI security gates (status, 24 Oct 2026)

Status: ALL 13 SECURITY GATES REMAIN OPEN — DEFINITIONS MISSING. None were closed in this recovery. Closing a gate needs independent acceptance.

## Evidence gap
The 13 gates are not enumerated by name in any repository document reviewed (`docs/acceptance/batch0/BATCH0-REPORT.md` and `BATCH0-ROUNDS-3-4.md` refer to "13 security gates" without listing them). The IDs SEC-001 to SEC-012 in the register are screen IDs, not gates. The gate list must come from the founder.

## Recovery result (24 Oct 2026)
- 0 of 13 gate names or IDs recovered (HOWDI-SECURITY-GATE-INVENTORY.csv, 13 NOT RECOVERED rows plus related rows).
- No closure criteria exist in any source searched. None have been invented.
- Related candidates (SR-01..SR-05, ADM-SEC-002, G5) are unverified as members of the 13.
- 18 incremental bundles were not scanned (missing prerequisites).

## Standing constraints (from the founder)
- Do not bypass verification, claim provider delivery, or weaken existing authentication controls.
- Never include OTP values in logs, screenshots, tracker records, API responses or reports.
- Synthetic data and disposable PostgreSQL only (port 54330).
- Do not activate unverified external OTP providers.
- No push or merge, production deployment or preview hosting, DNS or hosting changes, production database migrations, paid provider activation, financial/HPay activation, Phase C, shared-admin retirement, or closing any gate without independent acceptance.

## Relevant recorded items
- ADM-SEC-002 role matrix: approval pending (decision 6).
- security-batch2, otp4-unit, security-sr01 and zen-activity suites pass on the B1-01 candidate (11/11, 7/7, 4/4, 11/11).
