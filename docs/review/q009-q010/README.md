# Q-009 / Q-010 decisions package (issue #67), 02 Nov 2026

**Status:**
- Documentation only; no code change.
- Q-010-R2 independent review OPEN (the author does not self-approve).
- Q-009 storage, Q-007 integration, KYC migration, financial activation and deployment on **HOLD**.

**Preserved refs (unchanged):**

| Ref | Commit |
|---|---|
| Code `claude/q010-r2-security-correction` | `ca8e976` |
| Evidence `claude/q010-r2-review-evidence` | `727638d` (34 files, manifest verified) |
| Entry `claude/q010-r2-review-entry` | `7c749c5` |
| Integration | `86a17a7` |
| `main` | `5f3af8c` |

**Contents:**

| File | Deliverable |
|---|---|
| `REVIEWER-ADDENDUM.md` | Issue-#67 checklist mapping, rollback guidance, audit queries, evidence-hygiene pre-scan, verdict status (PENDING) |
| `F1-F2-F3-PROPOSALS.md` | Exact proposals: F1 teacher-portal allow-list contract (+ staff route separately); F2 `local_owner_ref` across login, OTP, signup (password and passwordless), profile and switch; F3 account look store with device-level accessibility |
| `MY-HOWDI-MATRIX.csv` | 27 rows, each implemented / partial / missing / held / broken, with evidence |
| `R4-VISUAL-DECISION-REGISTER.csv` | 46 rows: 14 screens (112 frames), 25 themes, 7 cross-cutting decisions. All PENDING, with a blank founder-decision column. |
| `PRIVACY-LIFECYCLE-EVIDENCE.md` | Sign-up → deletion evidence and test mapping |

## New since the 01 Nov handoff

1. **F1 is wider than first recorded.** `tp.*` also returns `admin_note`, `approved_by`, `kyc_reference`, `payout_method`, `payout_reference` and course UUIDs. There are no consumers in any app on `main` or integration, so a narrow contract is safe.
2. **F3 also covers dock order** (`howdi:dock:v2`) and the **home section layout** (`howdi.zen.homeLayout`): both are device-wide and not released.
3. **The F3 direction conflicts with founder decision 6.** Issue #67 says to preserve preferences on sign-out; decision 6 said to clear them on sign-out. Decision D5 must choose.
4. **CW2 Q-009 customization correction: not found** on the HOWDI-SuperApp or HOWDISHOP remotes (no `cw2/*` or Q-009 customization branch). Its preserved state can't be verified; branch and commit needed.

## Next recommended non-duplicative work

Each step is gated by its decision.

1. **Independent reviewer** runs the entry document and this addendum, and records the verdict on #67.
2. **F1** after D3: one-handler allow-list plus Stage 2B suite 11.
3. **F2** after D4: `local_owner_ref` plus v3 keys. This is a prerequisite for F3 and for Q-009 personal storage.
4. **F3** after D5 and the Q-009 storage HOLD release: the account look store.
5. Founder **R4 decisions** using the register; then contrast fix F1 (visual) and artwork review.
6. **Separate decisions, not started:**
   - KYC encryption, EXIF and retention (D7–D9);
   - legacy device-list retirement (D10);
   - worker verification revocation (D11);
   - App Lock, Chat Lock, passkeys, biometrics, customer 2FA and new-device alerts (D12);
   - security-screen accessibility (D13).
