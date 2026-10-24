# HOWDI — Authentication methods and passkeys (24 Oct 2026)

Status: read-only audit. No code changed. Evidence from `apps/customer/src`, `backend/server.js`, `backend/otp-delivery.cjs`, commit 824764f.
Security gates: all 13 remain OPEN. Gate mapping is UNRESOLVED where evidence is missing (see section 5).

## 1. Login methods (directive D01)

| Method | Implemented | Evidence | Classification |
|---|---|---|---|
| Phone + password | Yes | /api/auth/login; HowdiAuthV2 #hv2-id/#hv2-pw; B1 journey step 8 | Functional (runtime-verified, synthetic data) |
| Phone + OTP (4-digit) | Yes, test delivery only | /api/auth/otp/request, /otp/verify; OTP-4 (3 min TTL, 3 attempts, 60 s cooldown); HOWDI_OTP_DELIVERY=test-file | Functional in test; SMS delivery NOT connected |
| Email + password | No | No email login route | Not Built |
| Public username + password | Partial | Username set in signup step (@username PATCH); login by username not verified | Partial |
| Google sign-in | No | HowdiAuthV2 header comment: "Google, WhatsApp and Passkey are NOT connected and say so" | Not Built (UI says not connected) |
| WhatsApp login / verification | No | backend/otp-delivery.cjs: "No SMS or WhatsApp provider is connected" | Blocked (provider not activated) |
| Passkey / WebAuthn | No | account.jsx "Passkey… not available yet"; HowdiAuthScreen shows Passkey/Face/Fingerprint buttons with no handler | Not Built. A visible button is not support (D02). |
| Device biometrics | No | HowdiAuthScreen lists Face ID / Fingerprint choices; no OS API call found | Not Built |
| Trusted existing session | Yes | Session token in localStorage; refresh path verified in B1 journey step 9 | Functional |
| Organisation member login | No | No organisation membership login route | Not Built |

## 2. Passkeys (directive D02)

Required behaviour: create, authenticate, manage, remove after reauthentication, recover when unavailable, cross-device, cancel/failure handling.

Actual: none of the eight behaviours is implemented. Button labels exist in two places and must not be counted as support.

Dependencies (platform, not paid provider):
- WebAuthn relying-party server: needs a backend challenge/verify store, a relying-party ID per domain, and credential table. None found in backend/server.js.
- Platform: browser/OS WebAuthn. Requires HTTPS or localhost for testing.
- No paid external provider is required for passkeys.

## 3. Biometrics and device lock (directive D03, D04)

- Face Unlock / fingerprint: must use OS authentication APIs (WebAuthn user verification or native biometric API). Not implemented.
- Device screen lock detection: not implemented. The phone screen lock must not be confused with HOWDI App Lock.
- No raw biometric templates may be stored. Compliance is by design, not by a test yet.

## 4. App Lock, Chat Lock, Two-step verification (D05–D07)

| Feature | Evidence | Classification |
|---|---|---|
| App Lock | No code found | Not Built |
| Chat Lock | No code found | Not Built |
| Two-step verification | Strings in HowdiAuthV2 and App.jsx; no enrolment/verify route. Admin-side TOTP/staff-key code exists under backend/admin-staff.cjs and is separate from customer 2FA | Not Built (customer). Admin staff 2FA is out of scope here and is gated by ADM-SEC-002, which stays pending. |

## 5. Security gate mapping

| Requirement | Gate mapping |
|---|---|
| Passkey / WebAuthn | SECURITY GATE MAPPING UNRESOLVED |
| Biometrics | SECURITY GATE MAPPING UNRESOLVED |
| App Lock / Chat Lock | SECURITY GATE MAPPING UNRESOLVED |
| Two-step verification (customer) | SECURITY GATE MAPPING UNRESOLVED |
| OTP delivery | SECURITY GATE MAPPING UNRESOLVED (gate definitions missing) |
| WhatsApp verification | SECURITY GATE MAPPING UNRESOLVED; delivery and identity login are different and neither is operational |

Definitions for all 13 gates are missing from the repo (HOWDI-SECURITY-GATES.md). No gate may be closed or mapped by inference.

## 6. Distinctions the directive requires

- Email ownership verification, phone ownership verification and identity-provider authentication are three separate things. Only phone OTP exists, and only in test mode.
- WhatsApp OTP delivery is not WhatsApp identity login. Neither is operational.
- Do not claim passkey support from a visible button.
