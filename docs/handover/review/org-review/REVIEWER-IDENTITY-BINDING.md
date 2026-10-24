# Reviewer identity binding and conflict-of-interest model

Founder reviews, 24 Oct 2026 (second review at 22:25): implement manager-verified binding, independent link approval, a declaration
before each approval, a 7-day relink cooling period, permanent historical checks, and fail closed. Final acceptance is on HOLD.

## 1. Steps before a reviewer can decide
1. **Manager-verified identity.** A different staff member holding `staff.grant` records the person's legal name and the phone number
   they checked outside HOWDI (method: in person, identity document, or HR record). Nobody verifies themselves.
2. **Account proof.** The reviewer requests a code; it goes only to the HOWDI customer account whose phone equals the verified phone
   (any other number is refused). Entering the code records the link as *pending approval*.
3. **Independent approval.** Another `staff.grant` holder approves (or rejects with a reason). The approver must be neither the reviewer
   nor the manager who verified their identity.
4. **Cooling on relink.** A first link is effective at approval. A relink after a release is effective 7 days after approval
   (default; `HOWDI_REVIEWER_RELINK_COOLING_HOURS` overrides).
5. **Declaration on every approval.** The reviewer confirms the versioned conflict-of-interest declaration (`coi-2026-10`). It is
   recorded in the Organisation audit trail in the same transaction as the decision; a refused or replayed request records nothing.

## 2. One staff member ↔ one canonical HOWDI identity
- One current link per staff member; one staff member per customer account.
- An account ever requested or linked by a different staff member can never be linked again.
- No self-unlink, no overwrite. Release only by another `staff.grant` holder with a recorded reason.
- Changing a verified phone makes the current link stop counting (`identity_mismatch`) until it matches again.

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

## 6. Decisions still open
- Should the link approver also hold Organisation supervisor capability (`verification.review` + `org.admin`), not only `staff.grant`?
- Should a declaration also be required for rejections and correction requests (today: approvals only, as directed)?
- Is 7 days the final cooling period?
