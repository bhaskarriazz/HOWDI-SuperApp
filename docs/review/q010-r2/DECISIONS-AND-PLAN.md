# Remaining security decisions and the smallest safe implementation plan

Nothing below duplicates the completed Q-010-R2 fixes (N1, N2, N2 completion, N3 at `ca8e976`).

## Exact remaining decisions

| # | Decision | Decided by | Blocks |
|---|---|---|---|
| D1 | Independent security acceptance of `9aa99e5`, `d161679`, `562ea41`, `ca8e976` | Independent reviewer | Closing Q-010-R2; any merge |
| D2 | Merge path for `integration/batch-c-candidate-20261021` (it carries R2, G12, the account-cache layer, DEP-010 and OTP-4) | Founder (Q-007) | Everything reaching `main` |
| D3 | Authorize correcting **F1** (`/api/teacher/portal` internal IDs). Also: do staff payloads (`/api/admin/learn-earn/teachers`) follow the same no-internal-ID rule? | Founder / Q-010 | S2 |
| D4 | **F2 draft owner contract**: Option A (normalised `@public_username`) or Option B (server-issued opaque owner ref on login, OTP and profile) | Q-010 + founder | S3 |
| D5 | **F3 preference scoping**: which fields are account-scoped (recommended: `theme`) vs device-level (recommended: accessibility fields); where `language` belongs | Founder (decision 6) + Q-009 | S5, together with Q-009 activation (HOLD) |
| D6 | **Q-009-A storage contract**: local storage, 15 MB limit, metadata stripping, deletion; whether files are deleted at sign-out | Q-010 | Personal backgrounds (HOLD) |
| D7 | KYC **encryption at rest** and key management (for example AWS KMS) | Founder + Q-010 | S6 |
| D8 | KYC **metadata (EXIF/GPS) policy**: strip at upload or keep as evidence | Q-010 + legal | S6 |
| D9 | **Retention periods** per record class | Founder + legal | Final account deletion; KYC purge |
| D10 | Retire the legacy `user_device_sessions` register and its GET/POST routes | Q-010 | S4 |
| D11 | **Worker verification revocation** path (none exists after approval) | Founder + Works | Separate task |
| D12 | App Lock, Chat Lock, customer passkeys (fixed HTTPS relying-party domain), biometrics (native app), customer 2FA, new-device alerts: each a separate approval. **None activated.** | Founder + Q-010 | Separate tasks |
| D13 | Accessibility pass on security flows (screen reader, real device) | Q-010 | Q-010 closure evidence |

## Smallest safe implementation plan (each step waits for its decision)

General rules:
- Every step is a **new isolated branch from `ca8e976`** (or from whatever base D2 decides).
- One finding per commit.
- A failing-first regression test for each change.
- No merge, no deploy, and no activation of HOLD features.

| Step | Gate | Change (minimal) | Files | Proof |
|---|---|---|---|---|
| **S1** | none | Independent review of R2 using `REVIEW-HANDOFF.md` | none | Reviewer sign-off |
| **S2** | D3 | **F1:** allow-list response for `/api/teacher/portal`: drop `id`, `howdi_id`, `master_id`; replace `tp.*` with display fields | `backend/server.js` (one handler, ~10 lines) | New Stage 2B check: no internal-ID keys at any depth; approved teacher still gets 200 |
| **S3** | D4 | **F2 (Option A):** `draftOwnerOf` uses the normalised handle; keys move to `draft:v3:` / `howdiStoryDraft:v3:`; add `v3` to the N3 release lists (keep `v2` for cleanup); fix fixtures | `v8/connect/prompts.js`, `howdiAccountCache.js`, three browser fixtures | idb-release cases for `v3`; no handle → no draft; browser 3/3 suites |
| **S4** | D10 | Retire the legacy register: make `GET` and `POST /api/security/sessions` answer 410 like the end route, after authentication; no table drop | `backend/server.js` (2 handlers) | Extend Stage 2B 09 |
| **S5** | D5 + Q-009 activation | **F3:** account-scoped fields go to `howdi.look.v1:<owner>` (read only when signed in); add `howdi.look.` to `RELEASE_ONLY_PREFIXES`; accessibility stays device-level; signed-out uses Standard | `V8System.jsx`, `howdiAccountCache.js`, G12, More, Quick | Switch A→B test; signed-out default test; account-cache unit |
| **S6** | D7, D8 | KYC at-rest encryption: envelope encryption in `savePrivate`, `readPrivate`, `savePrivateDataFile`, `saveVendorKycFile`, with a one-off migration of existing files; EXIF handling per D8 | `works-v8-support.cjs`, `server.js` | Extend Stage 2B 10 (files on disk are unreadable without the key; admin read still works) |
| **S7** | D9 | Retention purge for KYC and final deletion | `account-lifecycle.cjs` | Lifecycle Stage 2B suite |

**Not planned, needing separate approval:** App Lock, Chat Lock, passkeys, biometrics, customer 2FA, new-device alerts, Q-009 personal-background storage, Q-007 integration.
