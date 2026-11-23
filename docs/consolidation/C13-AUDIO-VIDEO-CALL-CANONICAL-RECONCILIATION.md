# HOWDI CONNECT — C13 Audio/Video Call Canonical Reconciliation

**Date:** 22 November 2026  
**Authority:** Founder Execution Directive  
**Owner:** Gemini Antigravity (Design & Integration)  
**Collaborators:** CW2 (Frontend Implementation), Codex Main (Backend Signaling)  
**Classification:** Canonical Screen Register Reconciliation Evidence

---

## 1. Defect Identification

In `docs/handover/HOWDI-MASTER-SCREEN-REGISTRY.csv`, row **`C13`** was entirely absent. Instead, two unlinked legacy entries were present:
- Line 546: `CON-015,CON,customer,Voice call,Partially Implemented,IMPLEMENTED-UNVERIFIED,... no-source-file-listed ... NOT REVIEWED`
- Line 547: `CON-016,CON,customer,Video call,Not Started,NOT BUILT,... no-source-file-listed ... NOT REVIEWED`

Because these rows lacked mapped source files and visual ledger anchors, the calling subsystem was misclassified as unbuilt or detached from the Connect master flow.

---

## 2. Source Code & Backend Implementation Evidence

An exhaustive inspection of the checked-in codebase reveals an existing, production-grade calling implementation:

### 2.1 CSS & Design Canvas Alignment (`apps/customer/src/v8/connect/zen-call.css`)
Lines 1–47 of `zen-call.css` prove direct alignment with the approved visual design canvas:
- **Header Comment**:
  ```css
  /* HOWDI calls — Zen v2 C13 (active call) + Calls V2 Pass 1 states (CAL-02 calling, CAL-08/09 incoming, CAL-17 ended).
     Ink #0D1A3A call surface, cobalt self tile, red #DC2626 only for End/Decline. */
  ```
- **Visual Canvas Citation (Line 34)**:
  ```css
  /* exact C13 values (Design canvas C13-Connect-Call.dc.html) */
  .zc-call { padding: 12px 12px calc(28px + env(safe-area-inset-bottom)); gap: 0; }
  .zc-stage { border-radius: 28px; background: #22304f; }
  .zc-self { width: 104px; height: 148px; border-radius: 18px; border: 2px solid #0d1a3a; background: #dbe6ff; }
  .zc-ctl i { width: 56px; height: 56px; background: #22304f; }
  .zc-ctl button.end i { background: #dc2626; }
  ```

### 2.2 Backend WebRTC Signaling Endpoints (`backend/server.js:52394–52500`)
The backend provides fully wired signaling routes:
1. `POST /api/connect/calls`: Initiates a call session, generates a unique `call_code`, and registers caller and recipient.
2. `POST /api/connect/calls/:callId/respond`: Handles call acceptance or rejection; transitions call status from `RINGING` to `ACTIVE`.
3. `POST /api/connect/calls/:callId/signal`: Exchanges WebRTC Session Description Protocol (SDP) offers, answers, and ICE candidates between peers.
4. `POST /api/connect/calls/:callId/leave`: Handles participant disconnect, computes call duration, and terminates signaling state.

### 2.3 PostgreSQL Schema Alignment
The calling subsystem operates against established PostgreSQL tables:
- `howdi_connect_calls` (`id`, `caller_user_id`, `call_type`, `status`, `started_at`, `ended_at`, `created_at`)
- `howdi_connect_call_participants` (`call_id`, `user_id`, `joined_at`, `left_at`)
- `howdi_connect_call_signals` (`call_id`, `from_user_id`, `to_user_id`, `signal_type`, `payload_json`, `created_at`)

---

## 3. Canonical Registry Resolution

To resolve the discrepancy between the legacy spreadsheet and the actual working codebase, the following canonical reconciliation is enacted:

| Field | Reconciled Value |
|---|---|
| **Canonical Screen Code** | **`C13`** |
| **Legacy Row Mapping** | Unifies `CON-015` (Voice call) and `CON-016` (Video call) |
| **Canonical Screen Title** | **Connect Audio / Video Call (CAL-01–17)** |
| **Module / Pillar** | Connect (`CON`) |
| **Customer Role** | `customer` |
| **Implementation Classification** | **Partially Implemented** (Signaling + UI complete; STUN/TURN media relay pending production rollout) |
| **Visual Ledger Anchor** | `C13-Connect-Call.dc.html` |
| **Primary Frontend Source** | `apps/customer/src/v8/connect/zen-call.css` |
| **Primary Backend Source** | `backend/server.js` (lines 52394–52500) |
| **Database Dependencies** | `howdi_connect_calls`, `howdi_connect_call_participants`, `howdi_connect_call_signals` |

---

## 4. UI / UX Behavior in Option A Desktop & Mobile

- **Launch Triggers**:
  - `C11 Messages Inbox` / `C12 Chat Thread`: Call buttons in thread header launch C13 overlay directly.
  - `G05 Social Profile`: Contact action bar contains direct call trigger for mutual connections.
- **States Covered**:
  - `CAL-02`: Outgoing call state with ringing pulse and recipient avatar.
  - `CAL-08/09`: Incoming call notification banner (`.zc-incoming`) floating at top of screen without obscuring navigation.
  - `C13 Active Call`: Full-screen `#0d1a3a` stage with remote video/audio avatar, 104x148px self-tile (`.zc-self`), duration counter, and mute/video/speaker controls.
  - `CAL-17`: Ended call summary card showing duration and return to conversation.
