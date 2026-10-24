# One canonical invitation model and inbox — design (P1-7)

**Status: design for founder review. Nothing here migrates, converts or deletes data. The corrections already committed (shared join guard, recipient proof) are compatible with every step below.**

## Today (three mechanisms plus the shared table, all kept working)
| Mechanism | Table | Recipient binding after this batch | Inbox |
|---|---|---|---|
| Older membership invitation | `howdi_org_memberships.status='invited'` (0016) | by user id | `GET /api/v8/org/invites` (legacy list) |
| Shared invitation | `howdi_org_invitations` (0031) | by user id (handle-bound) or by contact hash + fresh code | `invitations` in the same inbox envelope |
| School invitation | `howdi_school_invites` | by contact hash + fresh code (no number → unclaimable) | claim by code |
| Direct add by authorised staff | `addMembershipDirect` | n/a (staff action) | none |

All four now turn an invitation into a membership through the single function `joinByInvitation` (suspended is never reactivated; ended may return; active unchanged; row-locked).

## Target canonical model
One record type **Invitation** = (tenant, intended capability/role bundle, recipient binding, issuer, expiry, status, audit). Recipient binding is exactly one of:
1. `user_id` (handle-bound; claimable in-session by that account only),
2. `contact_hash` (phone today; e-mail only once a verified e-mail channel exists), claimable by an account that proves the contact with a fresh code.
A bare code is never sufficient. Statuses: pending → accepted | declined | revoked | expired. Acceptance is always `joinByInvitation`.

Inbox: one list, `GET /api/v8/org/invites`, returning a union tagged with `source` (`membership`, `shared`, `school`) so the existing screens keep working; new screens read only the tagged union.

## Migration path (each step reversible, none runs without founder approval)
1. **Now (done):** compatibility proven by `31-invitations-coexist` (legacy and shared visible side by side, no cross-leak) and migration 0033.
2. **Dual-write (additive):** new School invitations also write a `howdi_org_invitations` row (`source='school'`, link id). Reads unchanged. Rollback = stop writing.
3. **Read from one table:** inbox reads shared table + a view over legacy `invited` rows. Rollback = switch the read back.
4. **Backfill (founder approval required, destructive-adjacent):** copy open legacy rows into the shared table. Not performed.
5. **Retire legacy writes:** only after 3 and 4 are verified in production for an agreed period. Legacy tables are never dropped by this plan.

## Open decisions
- F23: approve dual-write step 2 as the next change, or keep the three mechanisms until after the legacy-migration review.
- F24: e-mail ownership proof (verified e-mail channel) before e-mail-bound invitations become claimable; until then they fail closed.
- F25: whether open School invitations issued before this batch (no contact binding) are re-issued by schools or bulk-bound by the school with a number they confirm. Today they are unclaimable.
