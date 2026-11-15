# Focused packet review

Reviewed scope: the new packet executor and pure planners only. No canonical backend edit or database mutation. An independent review identified five defects before publication; the revised code resolves all five:

1. Referral reversal now writes the returned `.after` Buffer, preserving the exact approved source bytes.
2. pg_restore drops inherited libpq routing/options and unrelated database environment values; explicit validated SSL settings are preserved.
3. HBA backup path and before/after hashes are journaled as PREPARED before any future live-file write.
4. The source guard rejects untracked application/backend files as well as tracked drift.
5. Cleanup verifies the actual live baseline HBA hash, all target owners, markers, recorded OIDs and absence of connections before any drop. It does not trust only a journal flag.

Additional guards bind individual approvals to operation, packet/source hashes, cluster, both target databases, a reserved run ID and expiration. Approval/state paths require protected Windows ACLs in the operator wrapper. These files attest an externally verified Founder decision; they are not a cryptographic substitute for independent identity/authorization verification. Trust in the authorized Windows operator and local administrators remains explicit.

Pure HBA tests cover 144 representative first-match policy partitions. The proposed change permits exactly two new disposable DB/runtime pairs on IPv4 loopback, with SCRAM; it is not a claim of no new authentication paths. Other policy decisions are unchanged. HBA parsing/on-disk inspection is distinguished from loaded-policy evidence, which would require separately approved load and fresh connections.

The referral extension is configuration isolation rather than user authorization. Its exact single-file patch preserves existing account/session implementations, disables referral actions and optional attribution, and requires new-target opt-in flags. Real authenticated account/tenant acceptance is pending; pure source tests do not establish it.

Restoration is a privileged future operation. Pinned metadata preserves original object-owner and ACL commands, including pgcrypto function ACLs owned by the approved recovery operator. Neither runtime role gains administration privileges. There is no archive data for historical customers, sessions, staff, tenants or recovery requests; only four static organisation reference catalogues are proposed for seed restoration.

Known operational limits are documented in README: exclusive OS configuration ownership, managed-memory secrecy limits, per-archive transaction boundaries, retained failed targets for review, no automatic repair of unmarked databases or partial HBA writes, and separately authorized cleanup. The packet does not include backend startup, fixture execution, MFA key material or delivery/activation operations.

Final independent review recommendation: **GO for isolated evidence-branch publication; NO-GO for any mutation until individual Founder approval and fresh preconditions pass.** No additional blocking source finding was identified in the reviewed deltas. This is not a live PostgreSQL Article, Account A/B, tenant or hosted acceptance result.
