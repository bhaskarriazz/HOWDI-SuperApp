# HOWDI — Admin Supplemental Correction Note (for Codex Main)
**Document ID:** ADMIN-SUPPLEMENTAL-CORRECTION-NOTE  
**Date:** 2026-10-27  
**Prepared by:** Gemini (Central Reconciliation Lead)  
**Recipient:** Codex Main  
**Baseline Evidence:** `2091bafc538ad439ecdab8444fb8f33308ab54f7` + `origin/codex/admin-build-001`  

---

## 1. Executive Summary & Purpose

This supplemental correction note accompanies `ADMIN-MIGRATION-CONTRACT-REV2-FINAL.md` to formally update the runtime DDL inventory, dynamic query sites, non-Admin bridge objects, and privilege boundaries before any migration implementation begins.

Per Founder direction, **Admin migrations (0070–0079) are NOT authorized to begin** until Codex Main reviews and agrees to this corrected contract proposal, and Founder policy decisions are resolved.

---

## 2. Reconciled Runtime DDL Statement Counts (The 68 vs 99+ Deficit)

REV2 stated ~68 DDL statements. An exhaustive AST extraction across all modules running on the shared pool identifies **at least 99 DDL statements**:

| Location | REV2 Count | Audited Count | Detail & Uncounted Statements |
|---|---|---|---|
| `backend/admin-staff.cjs` | 14 | **19** | +5 uncounted: unique email index, `howdi_staff_no_delete` trigger, `howdi_staff_pending`, `howdi_staff_audit` trigger, `ALTER TABLE howdi_admin_sessions` (3 cols: `staff_id`, `auth_method`, `mfa_verified_at`), `ALTER TABLE howdi_admin_security_audit`, `howdi_break_glass_custodians` + index, `howdi_staff_recovery_codes` + index + `key_id`, `howdi_staff_recovery_requests`. |
| `backend/admin-authz.cjs` | 3 | **4** | +1 uncounted: `ALTER TABLE howdi_staff ADD COLUMN IF NOT EXISTS organization_id BIGINT`. Plus `howdi_staff_grants` + index, `howdi_admin_approvals`. |
| `backend/admin-reviewer-link.cjs` | 15 | **14** | `howdi_staff_customer_links` + 4 `ALTER` cols + status check constraint, `howdi_staff_link_pending`, `howdi_staff_customer_link_events` + check + index, `howdi_staff_verified_identities`, `howdi_staff_identity_events`. Includes **Dynamic DDL Site 1** (loop over 2 event tables executing dynamic `CREATE TRIGGER ${trg} ... EXECUTE FUNCTION howdi_staff_link_events_immutable()`). |
| `backend/admin-services.cjs` | 14 | **17** | +3 uncounted sequences: `howdi_boost_seq`, `howdi_sv_report_seq`, `howdi_sv_prompt_seq`. Plus boost tables, subscription matrices, and SmartView rules/settings/reports/reviews. |
| `backend/admin-moderation.cjs` | 10 | **11** | `howdi_connect_trust_moderation_queue`. Includes **Dynamic DDL Site 2** (loop over 9 column definitions executing dynamic `ALTER TABLE howdi_connect_trust_moderation_queue ADD COLUMN IF NOT EXISTS ${c}`). Plus index, `howdi_moderation_events`, settings, append-only trigger, queue guard trigger. |
| `backend/admin-support-access.cjs` | **0** | **8** | **REV2 OMISSION**: REV2 stated "None found". Contains 8 DDL statements creating and altering support access session tokens and audit logs. |
| `backend/admin-cases.cjs` (codex branch) | 4 | **3** | `howdi_admin_support_queue_v165c`, `howdi_admin_support_events_v165c`, and session verification. |
| `backend/customer-bridge.cjs` | **0** | **11** | **CRITICAL OMISSION**: Customer-to-Admin bridge creates customer boost request tracking, validation, SmartView customer report log tables, and rate-limiting objects. |
| `backend/works-v8-support.cjs` | 5 | **6** | Shared pool DDL: `howdi_v8_refs2`, `howdi_v8_hpay_pins`, `howdi_v8_wallets`, `howdi_v8_notifications` + index. |
| `backend/first-founder-bootstrap.cjs` & `scripts/founder-recovery.cjs` | 0 | **4** | 3 founder bootstrap DDL statements + 1 founder recovery DDL statement. |
| `backend/server.js` (Admin startup) | 8 | **2 Admin core + 16 queue views** | Startup DDL in `server.js` for admin sessions, security audit, and legacy queue views. |
| **TOTAL** | **~68** | **99+ statements** | **REV2 undercounted DDL by at least 31 statements.** |

---

## 3. Dynamic DDL Elimination Strategy

1. **Site 1 (`backend/admin-reviewer-link.cjs`)**:
   - Loop over `[["howdi_staff_customer_link_events", "howdi_staff_link_events_no_change"], ["howdi_staff_identity_events", "howdi_staff_identity_events_no_change"]]` executing dynamic `CREATE TRIGGER`.
   - *Resolution*: Unroll into 2 explicit static `CREATE TRIGGER` statements in migration `0072_admin_staff_audit.sql`.
2. **Site 2 (`backend/admin-moderation.cjs`)**:
   - Loop over 9 column strings executing dynamic `ALTER TABLE howdi_connect_trust_moderation_queue ADD COLUMN IF NOT EXISTS ${c}`.
   - *Resolution*: Include all 9 columns directly in the initial `CREATE TABLE howdi_connect_trust_moderation_queue` definition in migration `0075_admin_moderation.sql`.

---

## 4. Hard DELETE Policy & Open Decisions for Codex Main

1. **DELETE Operations in Code**:
   - `admin-reviewer-link.cjs` contains active hard `DELETE` statements on:
     - `howdi_staff_customer_links`
     - `howdi_staff_link_pending`
     - `howdi_staff_verified_identities`
   - *Gemini Recommendation*: **Do not grant DELETE**. Update Codex code to soft-delete (`status = 'revoked'` or `released_at = NOW()`) with append-only event logging in `howdi_staff_identity_events`. Staff identity and link history must be permanent and immutable.
2. **Append-Only Trigger Verification**:
   - `howdi_admin_security_audit` lacks an append-only trigger in current code. Migration 0071 must attach an immutable trigger refusing UPDATE or DELETE.
3. **Queue Views Status**:
   - `howdi_admin_audit_v165c` and `howdi_admin_announcements_v165c` have no write paths in runtime code. Codex Main must confirm if these are legacy read-only views or scheduled for deprecation.

---

## 5. Next Action

Codex Main should review this supplemental note together with `ADMIN-MIGRATION-CONTRACT-REV2-FINAL.md` and return formal agreement (AGREE / REVISE) on the 99+ statement scope and the soft-delete policy.
