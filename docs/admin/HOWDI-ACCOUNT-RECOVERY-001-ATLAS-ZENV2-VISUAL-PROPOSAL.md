# HOWDI-ACCOUNT-RECOVERY-001-ATLAS-ZENV2-VISUAL-PROPOSAL (R3)
**Document Title:** HOWDI Admin Account Recovery — Atlas / Zen V2 Visual Design Specification (Revision 3)  
**Document ID:** `HOWDI-ACCOUNT-RECOVERY-001-ATLAS-ZENV2-VISUAL-PROPOSAL`  
**Revision:** R3 (Post-Founder Visual Correction R3)  
**Assigned To:** Gemini — Visual Design  
**Project:** HOWDI SuperApp — Admin Workspace  
**Status:** **FOUNDER VISUAL APPROVAL PENDING**  
**Date:** 28 October 2026 (IST)  
**Interactive Visual Gallery:** [`docs/admin/HOWDI-AR-VISUAL-GALLERY-R3.html`](file:///c:/Users/Temp/HOWDI-AI/HOWDI-SuperApp/docs/admin/HOWDI-AR-VISUAL-GALLERY-R3.html)  

---

## 1. Executive Summary & R3 Visual Policy Corrections

This Revision 3 specification incorporates all Founder Visual Correction R3 directives into the **Atlas / Zen V2** Admin Account Recovery suite (AR01–AR12):

1. **AR11 Simulation Honesty:** Removed any simulated messages claiming a real account update or financial hold. All interactive reviewer actions display: `"Visual simulation only — no account changes performed."`
2. **AR11 Unselected Initial Reviewer Decision:** Decision radio inputs (`Approve Recovery` / `Reject Case`) start unselected (`checked` removed). An explicit reviewer decision and legal declaration are strictly required before the action button is enabled.
3. **AR06 Accurate HOWDI-Side Invalidation:** Replaced misleading carrier destruction claims with accurate system behavior: *"Invalidates the verification challenge on HOWDI session authority. Any subsequent code submission will be rejected by the server."*
4. **AR03 Anti-Abuse Counter Integrity:** Removed any claim that invalidation resets attempt counters. Correctly specifies: *"Invalidation marks the active challenge expired on HOWDI servers. Anti-abuse and daily quota attempt counters remain intact."*
5. **AR09 Unchecked Declaration & Policy Subjectivity:** Removed prechecked declaration checkboxes. Explicitly states: *"Document submission requirements and acceptance criteria are subject to approved identity verification policy."*
6. **AR05 / AR08 Granular Delivery Distinctions:** Rigorously distinguishes `Request Accepted` (server queued), `Provider Accepted` (carrier gateway ACK), and `Delivered` (handset receipt confirmed). Never displays "Delivered" or success language without a confirmed delivery receipt; displays *"Awaiting carrier delivery receipt (SLA ~30s)"* when in provider-accepted state.
7. **Simulation Integrity:** All interactive triggers in the visual prototype represent local visual-state simulations or are clearly styled as disabled mockups. Under no circumstances does the interface imply live backend persistence.
8. **Multi-Viewport Compliance:** All 12 screens are verified across 1440px (Desktop), 768px (Tablet), and 390px (Mobile) in both Light and Dark themes, with 48px touch targets and responsive bottom sheets.

---

## 2. Design Tokens & Visual Hierarchy

The interface strictly preserves the authentic HOWDI Admin token system from `apps/admin/src/styles.css`:

| Token Category | Token Name | Light Theme Value | Dark Theme Value (`[data-theme="dark"]`) | Usage / Semantics |
| :--- | :--- | :--- | :--- | :--- |
| **Canvas** | `--bg` | `#F2F5FD` | `#0B1226` | Main background |
| **Panels** | `--panel` | `#FFFFFF` | `#121A33` | Primary cards, table bodies, modal surfaces |
| | `--panel-2` | `#F5F8FE` | `#0F1730` | Inset panels, table headers, form inputs |
| **Typography** | `--ink` | `#0D1A3A` | `#E8EDF9` | Primary headings, high-contrast text |
| | `--ink-2` | `#44506E` | `#AEB9D6` | Secondary body, metadata labels, hints |
| | `--ink-3` | `#7A86A3` | `#7584AB` | Disabled text, placeholder text, borders |
| **Borders** | `--line` | `#E1E7F4` | `#243153` | Subtle grid separators, card outlines |
| **Brand / Accent** | `--cobalt` | `#1E56F5` | `#4D7DFF` | Primary actions, focused inputs, active tabs |
| | `--cobalt-soft`| `#E7EEFF` | `#1A2750` | Active selection pills, tinted backgrounds |
| | `--cobalt-ink` | `#1442C4` | `#9DB8FF` | High-contrast links, accent text |
| **Status (Danger)**| `--danger` | `#D4262C` | `#EF7D7D` | Errors, reset warnings, critical alerts |
| | `--danger-soft`| `#FCEBEC` | `#3A1C1F` | Danger badge backgrounds, alert banners |
| **Status (Success)**| `--ok` | `#1B7F4D` | `#5ECB94` | Verified status, delivery confirmations |
| | `--ok-soft` | `#E5F5EC` | `#10301F` | Success chips, verified contact pills |
| **Status (Warning)**| `--warn-ink` | `#8A6512` | `#E7C068` | Cooldown timers, pending review tags |
| | `--warn-soft` | `#FBF3DD` | `#33260A` | Warning banners, rate limit notices |
| **Status (Neutral)**| `--hold-ink` | `#5A6478` | `#94A0BF` | Suspended badges, locked state text |
| | `--hold-soft` | `#EEF0F4` | `#1C2440` | Secondary tag backgrounds |
| **Radii** | `--r-card` | `20px` | `20px` | Outer card boundaries |
| | `--r-ctl` | `12px` | `12px` | Buttons, form inputs, dialog boxes |

---

## 3. Screen Specifications (AR01 – AR12)

### AR01 — Account Recovery Dashboard
- **Kicker:** `ACCOUNT RECOVERY / DASHBOARD`
- **Purpose:** Central operational overview for authorized support personnel.
- **Visual Composition (1440px Desktop):**
  - **Header:** Breadcrumbs (`Admin > Support > Account Recovery`), Search shortcut (`/`), Theme toggle, Staff identity (`Staff ID: #ST-8812`).
  - **KPI Metrics Strip (4 Cards):**
    1. *Active Quota:* `14 / 50` daily customer OTP issuances used *(UI counter informational; atomic server enforcement)*.
    2. *Pending Reviews:* `6 Cases` in dual-review queue (amber chip).
    3. *Active Security Holds:* `3 Accounts` *(Financial hold — architecture pending approval)*.
    4. *Security Escalations:* `1 Urgent Alert` (Rapid recovery retry anomaly).
  - **Main Area (65% / 35% Split):**
    - *Left (65%):* Customer Search Card (`AR02` inline trigger) + Recent Activity Table (showing masked contact destinations, operation type, delivery state, and audit ref).
    - *Right (35%):* Security & Compliance Panel (Staff session scope, zero secret policy notice, recent escalations).

### AR02 — Search and Account Identification
- **Kicker:** `ACCOUNT RECOVERY / IDENTIFICATION`
- **Purpose:** Securely locate customer identity records without exposing unmasked PII.
- **Key Visual Elements:**
  - Search input with auto-detection of mobile (+91), email, or `@username`.
  - Matched Profile Card: Full Name (synthetic: `Priya Nandakumar`), Public Ref (`HOWDI-PUB-88194`), Account Status (`[ACTIVE]`).
  - Masked Contacts Grid: Primary Mobile `+91 98••• ••814` (`[VERIFIED]` chip), Primary Email `pr•••••••••r@gmail.com` (`[VERIFIED]` chip).
  - Suspended State Behavior: If account is suspended, red alert card is rendered: *"ACCOUNT IS SUSPENDED: Recovery actions are locked until compliance review completes."* Action button is disabled.

### AR03 — Account Recovery Actions Hub
- **Kicker:** `ACCOUNT RECOVERY / ACTION SELECTOR`
- **Purpose:** Central action selector displaying available recovery pathways and constraints.
- **2x2 Action Tiles:**
  1. *Send Verification OTP (`AR04`):* Proposed 5m expiry *(arch. pending)*; quota counter (3/4 remaining, informational); cobalt action button.
  2. *Reset / Invalidate OTP (`AR06`):* Revokes pending code on HOWDI server; anti-abuse counters remain intact; 60s cooldown applies; danger outline button.
  3. *Password Recovery Link (`AR07`):* Dispatches single-use link directly to email; zero staff link access; proposed 15m expiry *(arch. pending)*.
  4. *Lost All Credentials (`AR09`):* Assisted intake requiring Gov ID + dual-reviewer approval; proposed 24h financial hold *(arch. pending)*.

### AR04 — Send Verification OTP Modal
- **Kicker:** `ACTION / SEND VERIFICATION OTP`
- **Visual Composition (Centered Modal, 580px):**
  - Security Notice: *"Administrators are never shown the generated OTP code. Dispatched directly through carrier gateways."*
  - Contact Selector: Verified Mobile `+91 98••• ••814` (SMS Direct / WhatsApp options).
  - Purpose Code: Required dropdown (e.g. *Customer locked out of device*).
  - Limits Notice: Proposed 5m validity *(arch. pending)*; atomic server quota check on submission.

### AR05 — OTP Sent Confirmation
- **Kicker:** `CONFIRMATION / OTP DISPATCHED`
- **Visual Composition (640px Card):**
  - Amber/Blue progress indicator with heading "Verification Code Dispatched".
  - Granular Lifecycle State: Displays `[ Provider Accepted ]` (SMS Gateway ACK 200).
  - Explicit Delivery Caveat: *"Awaiting carrier delivery receipt (SLA ~30s). Not marked delivered until handset confirmation is received."*
  - Metadata: Masked destination `+91 98••• ••814`, Timestamp, Expiry (in 4m 58s), Audit Ref `AUD-REC-20261028-9941X`.
  - Action to invalidate via `AR06` if customer reports non-receipt after SLA window.

### AR06 — Reset Active OTP
- **Kicker:** `ACTION / RESET & INVALIDATE OTP`
- **Visual Composition (Danger Modal):**
  - Header: Amber/Red warning icon with title "Invalidate Active OTP Challenge".
  - Accurate Invalidation Text: *"Invalidates the verification challenge on HOWDI session authority. Any subsequent code submission will be rejected by the server. Anti-abuse and daily quota attempt counters remain intact."*
  - Cooldown: 60-second carrier cooldown enforced before replacement dispatch.
  - Mandatory Justification: Required text input (min 10 characters).

### AR07 — Password Recovery
- **Kicker:** `ACTION / DISPATCH PASSWORD RECOVERY LINK`
- **Visual Composition:**
  - Verified Email Destination: `pr•••••••••r@gmail.com`.
  - Mechanism Explanation: Cryptographically signed single-use link delivered directly to customer. Zero link/token visibility to staff. Proposed 15-minute expiry *(arch. pending)*.
  - Mandatory Case Reference & Justification fields.

### AR08 — Password Recovery Confirmation
- **Kicker:** `CONFIRMATION / PASSWORD LINK DISPATCHED`
- **Visual Composition:**
  - Sealed envelope icon, masked recipient `pr•••••••••r@gmail.com`, proposed 15m expiry *(arch. pending)*.
  - Granular Delivery Notice: Dispatched to email relay provider; awaiting delivery receipt.
  - Security Notification Badge: Confirms automated SMS security advisory was also dispatched to customer's mobile.
  - Audit Reference Stamp: `AUD-PWD-20261028-1102K`.

### AR09 — Lost All Credentials Intake
- **Kicker:** `HIGH-ASSURANCE / LOST CREDENTIALS INTAKE`
- **Visual Composition:**
  - Amber High-Risk Banner: Discloses dual-review requirement and proposed 24-hour financial hold *(arch. pending)*.
  - Document Requirements Notice: *"Document submission requirements and acceptance criteria are subject to approved identity verification policy."*
  - Proposed Contact Field: New mobile `+91 97000 11223`.
  - Secure Document Upload: Watermarked attachment `masked_aadhaar_p_nandakumar.pdf` (Encrypted, *FOR HOWDI RECOVERY ONLY*).
  - Staff Legal Declaration: Checkbox begins **unchecked**; submission disabled until checked.

### AR10 — Recovery Approval Queue
- **Kicker:** `SECURITY GOVERNANCE / APPROVAL QUEUE`
- **Visual Composition:**
  - Multi-column table of pending assisted recovery cases.
  - Columns: Case ID, Target Account, Risk Level (High/Standard), Intake Officer, Age, Review Status, Action.
  - **Separation of Duties Enforced:** If current staff member is the intake officer, the action button is permanently disabled: `[ Self-Submitted — Cannot Review Own Case ]`.

### AR11 — Recovery Request Details (Reviewer Dossier)
- **Kicker:** `CASE REVIEW / CASE-REC-901`
- **Visual Composition (Three-Pane Dossier):**
  - Left Pane (30%): Subject profile, tenure, current vs requested contact details.
  - Center Pane (45%): Evidentiary viewer (masked Gov ID proof, recorded video KYC call token, risk assessment).
  - Right Pane (25%): Independent reviewer decision controls:
    - Radios for decision: `Approve Recovery` / `Reject Case` (both start **unselected**).
    - Proposed 24h financial hold checkbox *(arch. pending)*.
    - Checkbox: *"I have independently verified evidentiary authenticity under penalty of platform revocation."* (starts **unchecked**).
    - Hardware security key / WebAuthn authorization button *(arch. pending)*.
    - Action confirmation displays: `"Visual simulation only — no account changes performed."`

### AR12 — Recovery History and Audit Trail
- **Kicker:** `PLATFORM AUDIT / RECOVERY TRAIL`
- **Visual Composition:**
  - Full-width filterable audit table.
  - Columns: Timestamp, Audit Ref, Target Identity, Event Type, Staff Actor, Granular Delivery Status, Result.
  - Cryptographic append-only seal notice *(arch. pending approval)*.

---

## 4. UI States & Delivery Lifecycle Matrix

### Granular OTP Delivery Lifecycle States
In accordance with Correction 5 and R3 directives, OTP status progression is rendered across five distinct lifecycle states:
1. `Request Accepted`: Server validated permissions and queued dispatch.
2. `Provider Accepted`: Carrier gateway acknowledged receipt with transaction reference (`Awaiting carrier delivery receipt`).
3. `Delivered`: Carrier confirmed handset delivery receipt.
4. `Failed`: Carrier error / unreachable destination / invalid route.
5. `Unknown`: No delivery receipt received within SLA window (triggers reset eligibility).

### Mandatory Error & Guard States
- **Quota Exhausted:** Red/amber card: *"Daily limit reached (4 of 4 customer OTP issuances used in rolling 24 hours). Next reset in 14h 22m."* (Phrase "supervisor bypass required" removed).
- **Cooldown Active:** Countdown timer badge: *"Carrier cooldown active. Please wait 48s before requesting replacement OTP."*
- **Suspended Account:** Locked card: *"Account is SUSPENDED. Recovery tools are locked until compliance review completes."*
- **Permission Denied:** Red chip `[ Access Denied ]`: *"Requires `recovery.case.approve` platform capability. Attempt logged."*

---

## 5. Responsive Multi-Viewport & Theme Specifications

- **1440px Desktop:** Fixed 232px sidebar, 12-column grid, 65%/35% split panels, full data tables.
- **768px Tablet:** Sidebar collapses to drawer, 2x2 stats grid, split panels stack vertically, horizontal touch tables.
- **390px Mobile:** Header 56px, all buttons enforce `min-height: 48px`, modals convert to bottom-anchored sheets.
- **Light & Dark Themes:** Light canvas `#F2F5FD`, panel `#FFFFFF`, ink `#0D1A3A`. Dark canvas `#0B1226`, panel `#121A33`, ink `#E8EDF9`. Contrast $>7:1$ (AAA).

---

## 6. Implementation Guardrails for Claude Main

1. **Zero Secret Handling:** Ensure no endpoint ever returns `{ otp: "..." }` or raw reset token in JSON payloads.
2. **Client Quotas Informational:** UI counter is informational; backend must enforce atomic PostgreSQL transaction limits.
3. **Separation of Duties:** Backend must reject dual-review approvals where `intake_staff_id === reviewer_staff_id`.
4. **Anti-Abuse Invariance:** Reset/invalidation actions must not reset rate limit or daily quota counters.

---

## 7. Visual Approval Index & Deliverable Checksums

| Screen ID | Screen Title | Design System | Approval Status |
| :--- | :--- | :--- | :---: |
| **AR01** | Account Recovery Dashboard | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR02** | Search & Identification | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR03** | Account Recovery Actions | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR04** | Send Verification OTP | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR05** | OTP Sent Confirmation | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR06** | Reset Active OTP | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR07** | Password Recovery | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR08** | Password Recovery Confirm | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR09** | Lost All Credentials | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR10** | Recovery Approval Queue | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR11** | Recovery Request Details | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |
| **AR12** | Recovery History and Audit | Atlas / Zen V2 | **FOUNDER VISUAL APPROVAL PENDING** |

### Authoritative Deliverable Checksums
- `docs/admin/HOWDI-ACCOUNT-RECOVERY-001-ATLAS-ZENV2-VISUAL-PROPOSAL.md`  
  *(SHA-256 computed in `docs/admin/SHA256SUMS-VISUAL-R3`)*
- `docs/admin/HOWDI-AR-VISUAL-GALLERY-R3.html`  
  *(SHA-256 computed in `docs/admin/SHA256SUMS-VISUAL-R3`)*
