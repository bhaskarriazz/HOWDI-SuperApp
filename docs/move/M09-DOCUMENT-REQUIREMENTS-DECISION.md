# M09 driver-document requirements decision

**Status: pending founder decision.** The active M09 screen must not add or enable document fields until the missing document definitions and visual treatment are approved.

## Backend contract

`backend/rides-v8.cjs:162` accepts these `kind` values at `POST /api/v8/rides/applications/:code/document`:

| Backend document kind | Accepted |
|---|---:|
| `identity` | Yes |
| `licence` | Yes |
| `registration` | Yes |
| `permit` | Yes |
| `insurance` | Yes |
| `safety` | Yes |

Submission at `backend/rides-v8.cjs:166-169`, `POST /api/v8/rides/applications/:code/submit`, requires exactly six stored documents, plus age confirmation, declaration, a valid vehicle plate, and unexpired licence, permit, and insurance dates. The backend returns `EVIDENCE_REQUIRED` with “Provide all six documents, valid expiry dates, plate, age and declaration.” when the requirement is not met.

## Approved M09 screen

The active approved screen is `apps/customer/src/v8/zen/move/PartnerScreens.jsx:9,15-43` (`M09`, `DOCS` and its upload handler). Its uploadable rows map to:

| Approved label | Frontend kind | Backend kind |
|---|---|---|
| Photo | `identity` | `identity` |
| Driving licence | `licence` | `licence` |
| RC (registration) | `registration` | `registration` |
| Insurance | `insurance` | `insurance` |
| Bank for payouts | none | Not required by the six-document submit contract |

This approved screen exposes four upload kinds. Its “Bank for payouts” row is explicitly unavailable and is not one of the backend's six required kinds. Although the existing vehicle-details form collects `permit_until`, that is an expiry date, not an uploaded `permit` document.

`docs/move/MOVE-M1-M3-HANDOFF.md` records that M09 is an existing approved screen and that the mismatch blocks new-applicant submission. `docs/move/proposals/MOVE-M09-M10-FOUNDER-REVIEW.md` records the two additional row proposal as unapproved and says “Safety document” is only a placeholder pending a canonical definition.

## Decision required before M09 UI changes

Define the user-facing meaning, accepted evidence, and validation rules for the `permit` and `safety` kinds, then approve their M09 labels, guidance, and visual treatment. Until then, keep both upload types absent from the active screen; do not relabel the payout row, infer evidence requirements, or imply that an application can be submitted with only the four available uploads.
