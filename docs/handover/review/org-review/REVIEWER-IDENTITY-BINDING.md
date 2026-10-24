# Reviewer identity binding and conflict-of-interest model

Founder reviews, 24 Oct 2026 (22:25 and the 23:22 security direction): manager-verified binding; link approval by independently
authorised supervisors only; a declaration for every substantive decision; seven calendar days after a relink with fresh verification
and no bypass; permanent historical checks; fail closed. Independent COI security acceptance is on HOLD.

## 1. Steps before a reviewer can decide
1. **Manager-verified identity.** A different staff member holding `staff.grant` records the person's legal name and the phone number
   they checked outside HOWDI (method: in person, identity document, or HR record). Nobody verifies themselves.
2. **Account proof.** The reviewer requests a code; it goes only to the HOWDI customer account whose phone equals the verified phone
   (any other number is refused). Entering the code records the link as *pending approval*.
3. **Independent approval.** Only an independently authorised supervisor approves: the approver needs BOTH `staff.grant` and the
   dedicated `org.reviewer_identity.approve` permission, and must be neither the reviewer nor the manager who verified their identity.
   All three rules are enforced on the server. Rejecting a pending link needs `staff.grant` and a reason. Verifying an identity grants
   no approval or review-decision right (identity verification is kept separate from decision authorisation).
4. **Relink.** A release withdraws the current verified identity (its history stays). A relink therefore needs a fresh identity
   verification made after the release, a fresh independent approval, and counts only seven calendar days after that approval.
   The period is fixed in code: no environment override, no privileged bypass.
5. **Declaration on every substantive decision.** Approve, reject and request corrections each need the versioned conflict-of-interest
   declaration (`coi-2026-10`). It is written to the Organisation audit trail in the same transaction as the decision, only when the
   decision is applied: a refused, failed or replayed request records no declaration.

## 2. One staff member ↔ one canonical HOWDI identity
- One current link per staff member; one staff member per customer account.
- An account ever requested or linked by a different staff member can never be linked again.
- No self-unlink, no overwrite. Release only by another `staff.grant` holder with a recorded reason.
- Changing a verified phone makes the current link stop counting (`identity_mismatch`) until it matches again.
- Release: another `staff.grant` holder, with a reason; it also withdraws the verified identity.

## 3. History (append-only, database triggers refuse UPDATE and DELETE)
- `howdi_staff_customer_link_events`: requested, approved, rejected, released (who, when, why).
- `howdi_staff_identity_events`: every recorded verification (phone, legal name, method, verifier, time).
- Kept permanently, subject to the retention policy for `audit_trails` once legal review approves one.

## 4. What the server checks on every decision and document opening
Inside the decision's locked transaction:
| Relationship | Source |
|---|---|
| Current linked HOWDI user | link table |
| Every account ever requested or linked by this person | link history |
| Every account holding a phone ever verified for this person | identity history |
| Account holding the staff e-mail | users |
| Applicant, representative | organisation records |
| Membership, including ended memberships | memberships |
| Staff active; identity verified; link approved; past cooling; linked account still matches the verified phone | staff, identity, link |

Refusal codes (each audited): `REVIEWER_NOT_LINKED`, `REVIEWER_IDENTITY_UNAVAILABLE` (any error), `REVIEWER_IDENTITY_UNVERIFIED`,
`REVIEWER_LINK_PENDING`, `REVIEWER_LINK_COOLING`, `REVIEWER_IDENTITY_MISMATCH`, `REVIEWER_IS_APPLICANT`, `REVIEWER_IS_REPRESENTATIVE`,
`REVIEWER_IS_MEMBER`. Without an established identity the record is read-only with personal data and documents withheld; with a
conflict, no action is offered and an independent authorised reviewer must decide.

## 5. Residual risk (for the founder's judgement)
- The binding is only as strong as the manager's out-of-band check. A manager who verifies the wrong phone, or colludes, defeats it;
  the independent approver and the permanent history make that visible after the fact but cannot prevent it.
- No biometric, device or fingerprint matching (per direction).
- Customer e-mails are unique, so e-mail matching covers one account at most; it is one input among several.

## 6. Decisions taken (23:22)
- Link approval: `staff.grant` + `org.reviewer_identity.approve`; independent of the person and their verifier. Built.
- Declaration: approve, reject, request corrections; atomic; no duplicates. Built.
- Seven calendar days after release; fresh verification and approval; no bypass. Built.

## 7. Gate
Independent conflict-of-interest security acceptance remains on HOLD. Passing automated tests does not close it.
