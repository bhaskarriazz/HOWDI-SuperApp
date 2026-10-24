# Reviewer identity binding and conflict-of-interest model (investigation and current implementation)

Founder review, 24 Oct 2026: linking is mandatory for decisions; the conflict-of-interest (COI) model stays **OPEN**. This note
records what is built, what it proves, and what it cannot prove.

## 1. How a link is established
- A staff member (own staff account: password + mandatory TOTP) enters the phone number of the HOWDI customer account they use.
- A code (purpose `staff_link`, never a login code) is sent to that account's phone; entering it proves control of that account.
- Self-service only when the staff member has **no current link**. The reply is identical for every number (no account discovery).

## 2. One staff member ↔ one canonical HOWDI identity
- One current link per staff member; one staff member per customer account (database unique keys).
- A customer account that was **ever** linked to a different staff member can never be linked again (no hand-over of identities).
- No silent overwrite: a linked staff member cannot start a new link (409) and cannot unlink themself (409).

## 3. Who can change a link
- Only a **different** staff member holding `staff.grant` can release a link, with a recorded reason
  (`account_lost`, `account_closed`, `linked_in_error`, `staff_offboarding`, `security_concern`). Self-release is refused even with the grant.
- After release the person may link again. An optional cooling period applies to that relink
  (`HOWDI_REVIEWER_RELINK_COOLING_HOURS`, default **0 — founder decision pending**). During it the reviewer is treated as not independent.
- A separate supervisor approval step for the relink itself is not built (decision below).

## 4. History
- `howdi_staff_customer_link_events` records every `linked` and `released` event (who, when, why). A database trigger refuses UPDATE and
  DELETE (append-only). Each link action is also written to the admin security audit.

## 5. What the server checks on every decision (and on document access)
Inside the decision's locked transaction, independence is evaluated from known relationships:
| Relationship | Source |
|---|---|
| Current linked HOWDI user id | link table |
| **Every previously linked** HOWDI user id (never forgotten after release) | link history |
| HOWDI account holding the staff e-mail (customer e-mails are unique) | users |
| Applicant user id | organisation record |
| Representative user id | representative declaration |
| Organisation membership, **including ended memberships** | memberships |
| Staff identity active (suspended/revoked staff have no identity) | staff table |

Outcomes (each refusal is written to the Organisation audit trail with its code):
`REVIEWER_NOT_LINKED`, `REVIEWER_IDENTITY_UNAVAILABLE` (any error: fail closed), `REVIEWER_LINK_COOLING`, `REVIEWER_IS_APPLICANT`,
`REVIEWER_IS_REPRESENTATIVE`, `REVIEWER_IS_MEMBER`. The tenant record offers **no actions** unless the caller is independent and
holds the role; without a verified link the application's personal data and documents are withheld and document opening is refused.

## 6. What this cannot prove (why COI stays OPEN)
- A staff member can still control a second HOWDI customer account with a different phone and e-mail and link that one first. The
  system cannot tell that both accounts belong to one person. Staff records hold no phone number, and no identity document is
  bound to staff accounts, so there is no authoritative cross-check today.
- No biometric, device or fingerprint matching is attempted (per direction).

## 7. Stronger binding options for decision (not built)
1. Bind staff to a verified identity at onboarding (HR-verified legal name + phone recorded on the staff record by a manager) and
   require the linked customer account's verified phone to equal it.
2. Require supervisor approval (maker/checker) for the first link and every relink, not only for release.
3. Require a declared-relationships attestation per decision (reviewer confirms no relationship), recorded in the review.
4. Set a non-zero cooling period for relinks.
