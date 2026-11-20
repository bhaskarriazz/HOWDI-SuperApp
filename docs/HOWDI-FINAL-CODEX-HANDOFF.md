# Codex Main handoff for Gemini Antigravity

Source base `bd38da4557842349314f056aa0f7f44d08984680`. Apply this branch alongside the previously delivered Admin work `a6342a58ef4214eb7c8830a1001b50333950e629` and CW2 PR #100 `864ed580d57aa0b9bb7810f57ae726391a768788`. Each delivery should enter the final tree once. Gemini owns final integration and hosting. Team acceptance follows hosting.

## Customer authentication

- `GET /api/auth/phone-otp/capabilities` reports the configured Customer phone channel, four-digit code length, 180-second expiry and 60-second resend interval. The existing store enforces three attempts, one live code, and purpose binding. The Customer requests covered are login, signup, password reset and addition, account restoration and account closure.
- For reviewed integration of the SMS gateway use `HOWDI_OTP_DELIVERY=customer-https`, an approved HTTPS POST endpoint in `HOWDI_PHONE_OTP_GATEWAY_URL`, and a protected token in `HOWDI_PHONE_OTP_GATEWAY_TOKEN`. The endpoint must accept bearer authentication and JSON fields `to` in Indian E.164 format, `code`, `purpose`, and `expires_in` in seconds. HTTP 202 acknowledges acceptance. The adapter verifies TLS, sends no automatic retries and treats ambiguous outcomes as unconfirmed. The actual gateway, credential and SMS sender/template approval are still required. Google, SMTP, and staff OTP retain their existing paths.
- `GET /api/auth/passkeys/capabilities` exposes availability. `POST /api/auth/passkeys/register/options` and `/register/verify` add a credential from a recent, active Customer session with a public handle. The options response provides `options` plus `ceremony`. Verification accepts `ceremony`, the standard WebAuthn JSON `credential`, and optional `name`. `GET /api/auth/passkeys` lists own credentials. `PATCH /api/auth/passkeys/:key` accepts `name` and `DELETE` on that path revokes the credential. The returned `key` is an opaque management reference.
- Passkey management requires a recent active session. The list response now includes a `recovery` summary (`passkey_count`, configured password/phone-OTP alternatives and last-key revoke eligibility). Revoking the last key returns `409 LAST_SIGN_IN_METHOD` unless an existing password or configured SMS OTP path remains. Deletions serialize per account so concurrent requests cannot remove all keys. A lost key does not create an account or session; the user must sign in through an existing password/OTP method or complete that recovery first.
- `POST /api/auth/passkeys/authenticate/options` and `/authenticate/verify` use the same options and verification envelope. Verified discoverable credentials return the existing Customer bearer session and identity, using user verification enforced by the authenticator. Failed or missing passkeys fall back to an existing verified sign-in method through the normal login UI.
- Passkeys require independent owner review of `backend/sql/customer-passkeys.sql` and the role/database guards before provisioning. They also require `HOWDI_CUSTOMER_PASSKEYS=1`, `HOWDI_WEBAUTHN_RP_ID=beta.howdi.in`, `HOWDI_WEBAUTHN_ORIGIN=https://beta.howdi.in`, and Gemini's native browser ceremony against the same origin. HTTPS is the approved hosted origin. Local development supports explicit localhost configuration. The SQL adds three tables and scoped CRUD on those tables. Disabling the flag removes the API capability while preserving credentials for a later reviewed recovery or rollback.

## Move

- `GET /api/v8/rides/active` lists account-scoped ride resumptions. `GET /api/v8/move/requests/active` lists distinct synthetic request resumptions. Use `kind`, `count`, `truncated` and `detail_path` without combining demo and ride state. Ride destination disclosure uses the existing consent rule.
- The preview quote endpoint accepts `pickup_approach` and, when applicable, `meeting_point`. `GET /api/v8/rides/config` reports configured classes and the tariff version. `HOWDI_RIDES_PICKUP_TARIFF` expects JSON containing `version` and `classes` keyed by approved vehicle class. Each class defines integer-paise `base`, `service` and an `approach` map for `captain_to_customer`, `customer_to_captain`, and `agreed_meeting_point`. Use only approved tariff values. The server persists the expiring quote snapshot and rejects provisional or stale booking quotes. Customer-to-captain and agreed meeting points remain provisional pending trusted confirmation.
- The retained-driver replacement and finishing-trip reservation still need authoritative eligibility, timing and acceptance inputs. Women Special remains gated without fallback. The emergency action remains `tel:108`.

## Sandbox checkout and Boost

- On the existing disposable-only sandbox route, `payment_methods.cod_test.enabled` advertises COD only with the reviewed schema constraint and `HOWDI_SANDBOX_COD=1`. Owner preparation is in `backend/sql/phase3-sandbox-checkout-cod.sql`. The client submits `payment_method: "cod_test"` and its existing idempotency key. Handle `cod_pending` and `unpaid` in checkout and history before enabling it. COD records a durable synthetic order with zero debit, real money or dispatch.
- Razorpay Test and Cashfree Sandbox remain disabled until provider account setup, signed reconciliation, and the client flow are implemented and verified. Sandbox wallet behavior is retained.
- Boost creative resubmission revalidates the original account-owned target, accepts updated review preferences, and records the state transition and audit event in one statement. Paid promotion remains unavailable.

## Admin

- Connect Safety uses the existing report queue, evidence, filtered view and staff actions with the established grants and MFA step-up. The list is bounded to 50 because the server cursor does not match its priority sort. Exact report-code lookup remains available.
- Audit & Security uses the existing scoped audit and session reads. Header search works on these two destinations. A global permitted search and the remaining Admin operating destinations still require implementation. The approved shared shell and layouts are preserved.

## Verification and release

- Customer and Admin production builds and backend JavaScript syntax checks cover these source changes. Runtime PostgreSQL, SMS, browser passkey and hosted Admin acceptance are pending.
- Keep `MONEY_DISABLED=true`, the four-digit OTP, and migration `0036` on HOLD. No change here authorizes database provisioning, Admin activation or deployment.

## 20 November backend continuation

- Customer phone OTP responses and the HTTPS gateway use `expires_in` in seconds, sourced from `OTP.TTL_SECONDS` (180). The stored OTP lifetime remains three minutes and the public four-digit contract is unchanged.
- The passkey revocation guard and response contract above were added on `codex/final-handoff-backend-20261120`. Backend JavaScript syntax checks passed for the changed files. This is source-level validation only; no database provisioning, SMS delivery, passkey browser ceremony, combined integration, or hosting was performed.
