# HOWDI — Roles, organisations and entry paths (24 Oct 2026)

Status: read-only design and mapping. No code changed.

## 1. Roles (directive C01)

| Role | Entry | Current implementation |
|---|---|---|
| Personal user | Signup → onboarding → Home | Functional (test journey, synthetic) |
| Creator | Role selection after profile | Partial: roles UI in roles/ZenRoles.jsx; no creator backend verified |
| Worker | Role selection / Work pillar | Partial; not runtime-verified |
| Vendor / seller | Shop seller flows | Partial; Shop restrictions apply |
| Rider | Move pillar | Partial; not runtime-verified |
| Kisan / farmer | Kisan role (ZenKisan.jsx) | UI only. Sample data, labelled Preview. "Kisan tools aren't connected yet." No backend. |
| Teacher / student / guardian | Learn / invitations | Not Built (invitations and guardian links) |
| School / institute / business / organisation | Create or join organisation | Not Built |
| Organisation staff / representative | Invitation / approval | Not Built |
| Support & finance staff, platform admin | Admin app (separate) | Admin app exists; ordinary signup must never create admin (C04) |

## 2. Organisation registration (C02) — state

Steps 1–12 in the directive: none of the organisation create/join/verify/approve steps is implemented in the customer app. No organisation tables were confirmed in this pass. Requires founder decision on verification model (section 5).

Rule to preserve: a verified email domain alone must never grant organisation-admin rights.

## 3. Entry paths

- Personal signup: splash → intro → Sign In / Create Account → phone OTP → password → @username → optional location/role/interests → Home.
- Returning user: splash skipped (first-launch persistence) → Sign In → Home.
- Website: entry page and session detection are not verified in this pass (A02 open).
- Deep links to protected pages with return-after-login: not verified.

## 4. Kisan simplified path (required by founder clarification)

Required: Select Kisan → Mobile Number → Four-Digit OTP → Name → Language → Optional Location → Kisan Home. Voice optional; touch controls always available.

Actual: Kisan role screen exists as UI with sample figures. The registration path does not exist. The Kisan Accessible Onboarding Amendment is referenced by the founder but was NOT in the attachments provided; this gap is listed in section 5.

## 5. Founder decisions required (roles)

1. Organisation verification model: what counts as proof of authority beyond email (documents, domain check, manual review)?
2. Kisan path: confirm the amendment text (not supplied) and whether Kisan users need a separate role at signup or a choice after Home.
3. Whether guardian access to a child's messages is ever permitted (directive F09 says no without a separate lawful design).
