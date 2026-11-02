# Q-009 / Q-010 founder decision register (as of 02 Nov 2026)

**Legend:**
- **APPROVED (direction):** founder direction is given; production configuration may still be pending.
- **APPROVED (isolated correction):** code is authorized on an isolated branch only.
- **PENDING:** no decision yet.

**Mandatory for every row:** independent acceptance before any merge. Nothing here authorizes merge, deployment, KYC migration, payment activation or Q-009 storage activation.

| ID | Topic | Status | Evidence / artefact | What remains before production |
|---|---|---|---|---|
| Q-010-R2 | N1 legacy session end, N2 KYC private storage, N3 draft cleanup | Implemented on an isolated branch | `ca8e976` (code), `727638d` (evidence), `7c749c5` (entry) | **Independent security acceptance** |
| D3 / F1 | Teacher portal allow-list | **APPROVED (isolated correction)**, done | `5763e85`; tests 10/16 → 26/26 | **Independent acceptance** |
| D3b | Admin teacher list least privilege | **APPROVED (isolated correction)**, done | `claude/q010-d3b-admin-teacher-list` @ `21cc2b5`; tests 11/11 → 22/22 | **Independent acceptance** |
| D4 | F2 `local_owner_ref` architecture | **APPROVED (direction)** | `F2-FINAL-CONTRACT.md` | D4b-final, D4c, D4e; then implementation authorization |
| D4a | Missing F2 secret | **APPROVED: fail closed.** Contract: the feature is disabled (field omitted, drafts refused); authentication unaffected; optional `HOWDI_LOCAL_OWNER_REQUIRED=1` hard stop | F2 §3 | D4e (whether production uses the hard stop) |
| D4b | 30-day previous-key transition | **APPROVED for design review** (not a production configuration) | F2 §5 | **D4b-final:** security acceptance of the window |
| D4c | Key provisioning owner and environment procedure | **PENDING** | F2 §1 | Owner, secret manager, per-environment procedure |
| D4e | Production hard stop (`HOWDI_LOCAL_OWNER_REQUIRED=1`) | **PENDING** | F2 §3 | Decide after D4c |
| D5 | F3 account vs device scoping, fixed Spark, sign-out clearing | **APPROVED (direction)** | `F3-FINAL-ARCHITECTURE.md` | D5a-impl, D5b, D5c, D5e |
| D5a | Server-side persistence | **APPROVED (direction)** | F3 §2–§3 | **D5a-impl:** table vs extension, rate limit, offline cache on or off |
| D5b | Visual approval: clear-local-data and reset-appearance controls | **PENDING (visual)** | F3 §9 | Founder visual approval (separate from R4) |
| D5c | Preference retention and deletion (deactivated accounts) | **PENDING** | F3 §4, §9 | Retention rule |
| D5d | Language is account-scoped | **APPROVED**: device-locale suggestion; saved account value wins; explicit change; no inheritance; never inferred from identity attributes | F3 §1, §4 | D5e |
| D5e | Supported UI-language list and fallback | **PENDING** | F3 §9 | Language list (proposed fallback `en`) |
| D6 | Q-009-A storage and photo-deletion contract | **PENDING** | Q-009-A notes §5 | Q-010 review; Q-009 storage HOLD |
| D7 | KYC encryption at rest and key management | **PENDING** | | Decision; KYC migration HOLD |
| D8 | EXIF/GPS stripping policy | **PENDING** | | Decision |
| D9 | Identity-document retention and deletion | **PENDING** | `account-lifecycle.cjs` (`retention_policies` without periods) | Retention periods |
| D10 | Legacy device-list retirement (`user_device_sessions`, GET/POST `/api/security/sessions`) | **PENDING** | N1 retired only the end route | Decision |
| D11 | Worker verification revocation | **PENDING** | `works-v8-onboarding.cjs:183` | Policy |
| D12 | App Lock, Chat Lock, passkeys, biometrics, customer 2FA, device alerts | **PENDING** (none activated) | Q-010-A | Separate approvals |
| D13 | Security-screen accessibility acceptance | **PENDING** | | Screen-reader and device pass |
| R4 | 112 Identity Studio frames | **PENDING (visual)** | `R4-VISUAL-DECISION-REGISTER.csv` (46 rows) on `635d0b1` | Founder visual decisions |

## Observations recorded (not authorized for change)

- `GET /api/preferences/me` returns the `user_preferences` row's internal `id` (only `user_id` is stripped; `server.js:9787`). This is a minor internal-identifier exposure, and the reason F3 uses a dedicated table with an allow-list.
- Admin staff routes other than the teacher list were not reviewed in D3b.
