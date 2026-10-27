# Frontend/backend contract mismatches and exact endpoint requirements

Verified against code on 27 Oct 2026. Nothing here was implemented or mocked as a successful operation. Section B is a **PROPOSED** requirement list for founder approval, not an existing or approved API.

## A. Genuine mismatches in approved screens (existing code)

| # | Where | Frontend | Backend | Requirement / who decides |
|---|---|---|---|---|
| A1 | Move M09 driver join | `PartnerScreens.jsx` DOCS offers 4 uploads: licence, registration, insurance, identity (photo), + "Bank for payouts" (unavailable) | `backend/rides-v8.cjs`: `POST /api/v8/rides/applications/{code}/document` accepts kinds `identity, licence, registration, permit, insurance, safety`; `POST …/submit` requires `docs.length === 6` plus age and declaration (`EVIDENCE_REQUIRED`) | New applicants cannot submit from the UI (tested as GAP in PR #50). Either an approved visual adds permit + safety uploads, or the backend contract changes (Codex Main). **Founder decision FD-X1 — open** |
| A2 | Move driver desk | No UI for `POST …/{HR}/late` or `…/no-show` | Both exist | No approved visual → not built. Founder decision |
| A3 | Move M02 payment chip | "HPay Test" chip labelled Preview | `POST …/{HR}/pay` exists | Must stay Preview; HPay is off |
| A4 | Move M07 Send items | Preview; "Book" makes no call | No `/api/v8/deliveries*` | Contract is proposed in `MOVE-SEND-ITEMS-CONTRACT.md` only. Backend + partner licence needed |
| A5 | Move eligibility | Suspended driver's token | accept returns 401 (not 403) | Refused either way; note for Codex if a distinct "suspended" message is wanted |
| A6 | Work W09/W10 | — | `server.js` legacy worker routes leak private data; chat does not filter phone numbers; no approved view for a disputed booking | Documented in PR #42 `docs/work/integration/`; owners Claude Main / Codex Main; disputed state needs founder visual |
| A7 | Shared UI kit (not Move/Work) | `ZMap` puts `role="img"` on a container that can hold controls; `ZProgress` cannot take an accessible name; `.zk-teal` text 4.34:1 | — | Fix belongs to Claude Main (`ZenKit.jsx`, `zen-kit.css`); Civic uses the same pattern. Move-owned fixes are in the a11y PR |

## B. PROPOSED requirements for agricultural field services (none exist; needs founder approval)

The draft the proposal screens collect (and validate) is: `service, village, acres, crop, basis (hour|day|season|work), qty, start, seasonEnd`. A backend would need, at minimum:

| Resource | Method / path (proposed) | Must support |
|---|---|---|
| Catalogue | `GET /api/v8/works/field/catalogue` | services (FD-A1 ownership), allowed bases per service, units; no rates until owners are verified |
| Request | `POST /api/v8/works/field/requests` | the fields above, idempotency key, server-side validation identical to `fieldModel.validate`; returns 409/422 with plain messages; **no price** until an owner quotes |
| Request state | `GET /api/v8/works/field/requests/{code}` | states `open, no_owner, declined, expired, accepted, closed` (AG05); consent-gated contact release |
| Owner machines | `PUT /api/v8/works/field/machines/{code}`, `…/document`, `…/submit` | registration, implements, radius, documents (RC, insurance, fitness, ID), staff review state |
| Offers | `POST …/{code}/accept|decline` for owners | one-at-a-time or multi-offer policy (founder decision), expiry |
| Workers/teams | team entity, attendance per day | AG07; wage dispute case kind |
| Transport (Move) | `/api/v8/deliveries*` + goods vehicle classes + proof of delivery | AG08/AG09; today rides accept only Auto/Cab |
| Payments | — | none until HPay/payouts are approved |
| Notifications | events for the new job types | owned by Claude Main/Codex |

Not proposed here: any ambulance endpoint (blocked scope).

## C. Verification note
A1 was read from `rides-v8.cjs` (document kinds and the six-document requirement) and `PartnerScreens.jsx`; PR #50 contains a live test that reproduces it. A2–A5 are from PR #39/#41/#50 evidence; A6 from the PR #42 handoffs; A7 from axe-core scans (see `docs/move/MOVE-A11Y-FIXES.md`).
