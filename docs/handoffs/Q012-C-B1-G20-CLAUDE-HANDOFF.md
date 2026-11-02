# Q-012-C B1 / G20 API handoff for Claude Main

Verified against backend source on the Q-012-C-B1 implementation branch. This is a source contract, not PostgreSQL/HTTP acceptance evidence. Customer identity is always the bearer session; do not send a user ID as an actor selector.

## B1 — signup, OTP, login and onboarding

### Phone signup

All requests are JSON. `POST /api/auth/signup/start` takes `{phone}`; accepted forms normalize to a 10-digit national number. It returns HTTP 200 with `{status:"success",signup_token,code_length:4,masked_phone,resend_after_seconds}`. The OTP is delivered through the configured adapter and is never in the response.

- `POST /api/auth/signup/verify` takes `{signup_token,code}`. Success is HTTP 200 `{status:"success",stage:"verified"}`. Invalid/cooldown attempts are HTTP 400; expired/unknown attempts are HTTP 410.
- `GET /api/auth/signup/status` takes the token in `X-Signup-Token`; success is HTTP 200 `{status:"success",stage,masked_phone}`. Unknown/expired is HTTP 410.
- `POST /api/auth/signup/resend` takes `{signup_token}`; accepted response is HTTP 200 `{status:"success",resend_after_seconds}`. It does not reveal whether delivery occurred.
- `POST /api/auth/signup/complete` takes `{signup_token,name,password}` or explicit `{signup_token,name,passwordless:true}`. It requires prior phone verification and returns HTTP 201 `{status:"success",message,token,user}`. The token is a real bearer session. Re-completion is 409; unverified is 403; expired is 410. Do not complete by client-created user ID.

Source: `backend/signup-flow.cjs`; dispatch at `backend/server.js` signup-flow wiring.

### Password login and onboarding destination

`POST /api/auth/login` accepts `{email|phone|username,password}` and responds HTTP 200 `{status:"success",token,user:{...public profile...}}`. Invalid credentials use HTTP 401 with a generic message; an account that cannot sign in returns HTTP 403 after credential verification. The response contains no internal numeric user ID. Send the returned token as `Authorization: Bearer <token>` for subsequent calls. Existing signup/session state determines onboarding; do not route based on a client-supplied role or user ID. `GET /api/onboarding/state` is authenticated and returns the server's persona/onboarding state and capabilities.

### Account separation and roles

The authenticated session is the actor for profile, persona, role and tenant operations. A selected persona is not itself a privilege grant. Role activation continues through the existing application/verification/approval flow; customer clients must not self-assign internal staff, vendor, teacher or organisation permissions. For organisation APIs, send the organisation selector header only where documented; the server separately checks active membership and module capability. Never use a tenant selector as authorization.

## G20 — security and recovery

- `GET /api/auth/sessions/me` with bearer token returns HTTP 200 `{status:"success",sessions:[{ref,device_name,browser_name,created_at,last_seen_at,current}]}`. `ref` is opaque; no session row ID, bearer, hash or IP is returned. No token returns 401.
- `POST /api/auth/sessions/revoke` with `{ref}` revokes one other active device owned by this bearer session. Success 200; malformed ref 400; current device 409 `CURRENT_DEVICE`; foreign, unknown or already-revoked ref 404. G20 must use the server-provided `ref`, never an ID from local storage.
- `POST /api/auth/logout` with the current bearer token ends that session; success is idempotent HTTP 200. Missing token is 401. The client must clear local authenticated state and return to login after success.
- G20 “Sign out of all devices” calls `POST /api/auth/logout-all-devices` with `{}` and the current bearer token. It revokes all active sessions for the authenticated account, including the current device; success 200 includes `revoked_sessions`. The UI should clear local auth and return to login on success.
- Password state: `GET /api/auth/password/status`; add/reset flows are under `/api/auth/password/*`; current-password update is `POST /api/auth/change-password`. Follow each sheet's existing request/error contract. A password change revokes existing sessions, so treat the response as requiring re-login.
- Passkeys, recovery contacts and HPay PIN are not available. Keep them visibly disabled; do not stub successful writes.

Frontend references: `apps/customer/src/v8/zen/home/extra/account.jsx`, `addPassword.jsx`, `changePassword.jsx`. PostgreSQL runtime evidence runner for session listing/revocation/logout: `backend/tests/onboarding-persona-pg/sessions.cjs`; it was syntax-checked but not executed in this environment because authorized disposable PG16 is unavailable.

## Acceptance notes

Use only synthetic accounts. Negative coverage must include anonymous calls, account A attempting to revoke B's session, malformed/expired/revoked references, stale bearer rejection after revoke/logout, forged actor IDs, and role/tenant cross-boundary attempts. The source and test contract do not substitute for the pending PostgreSQL-backed authenticated HTTP acceptance.
