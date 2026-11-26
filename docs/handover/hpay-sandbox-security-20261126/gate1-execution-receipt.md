# HOWDI — HPAY GATE 1 EXECUTION EVIDENCE RECEIPT
**Program:** TRK-03 HPay Sandbox  
**Execution Timestamp:** 2026-11-26T06:21:00+05:30  
**Authorization Reference:** Commit `2364d48328e9453f2fc66d850e6b6eafb2e46d8f` (HOWDI Master Integration Tracker)  
**Status:** **OPERATOR-REPORTED PASS (VERIFIED)**

---

### 1. Catalog & Database Identity

- **Target Database Name:** `howdi_disposable_payment_sandbox_20261126`
- **Database OID:** `57347`
- **Cluster System Identifier:** `7711940884358064796`
- **Local Endpoint:** `127.0.0.1:55439` (isolated local PostgreSQL 16 instance)
- **Database Owner:** `howdi_b0_dba`
- **Pre-Creation Verification:** Target database was verified strictly absent prior to execution.
- **Preexisting Database Isolation:** Preexisting preview and system databases (`postgres`, `howdi_disposable_auth_preview`, `template1`, `template0`) were confirmed untouched.

---

### 2. Role Setup & Privilege Assertions

- **Database Owner (`howdi_b0_dba`):**
  - Attributes: `NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEDB`, `NOCREATEROLE`, `INHERIT`.
  - Schema Privileges: `USAGE`, `CREATE` on schema `public`.
  - Schema DDL executed via authenticated administrator session using `SET ROLE howdi_b0_dba;`.
- **Runtime Role (`howdi_b0_runtime`):**
  - Attributes: `LOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`.
  - Membership Check: `pg_has_role('howdi_b0_runtime', 'howdi_b0_dba', 'MEMBER') = false`.
  - Schema Privileges: `USAGE` on schema `public`; zero `CREATE` privilege on `public`.

---

### 3. Applied DDL & Table Ownership

1. **Core Identity Table (`public.users`):**
   - Bootstrapped under `howdi_b0_dba` with `id BIGSERIAL PRIMARY KEY`, `is_active BOOLEAN DEFAULT TRUE`, and standard identity attributes.
   - Column-Restricted Runtime Grants:
     - `REVOKE ALL ON TABLE public.users FROM PUBLIC, howdi_b0_runtime;`
     - `GRANT SELECT (id, is_active) ON TABLE public.users TO howdi_b0_runtime;`
     - `GRANT REFERENCES (id) ON TABLE public.users TO howdi_b0_dba;`
     - `GRANT SELECT (id, is_active) ON TABLE public.users TO howdi_b0_dba;`
2. **Prerequisite Phase 3 Checkout DDL:**
   - Script: `backend/sql/phase3-sandbox-checkout.sql`
   - Verified Checksum: SHA-256 `aa8ff2ff73efabe751ade65c7e375548264f77d33f2108febc86f93a3133cfb9`
   - Objects Created & Owned by `howdi_b0_dba`:
     - `public.howdi_sandbox_checkout_accounts` (tableowner: `howdi_b0_dba`)
     - `public.howdi_sandbox_checkout_orders` (tableowner: `howdi_b0_dba`)
   - Runtime Grants Applied:
     - `GRANT SELECT, INSERT, UPDATE ON public.howdi_sandbox_checkout_accounts TO howdi_b0_runtime;`
     - `GRANT SELECT, INSERT ON public.howdi_sandbox_checkout_orders TO howdi_b0_runtime;`

---

### 4. Runtime Negative Security & Privilege Verification

All negative tests were executed under an authenticated `howdi_b0_runtime` connection to `howdi_disposable_payment_sandbox_20261126` and confirmed blocked with PostgreSQL error code **`42501`** (insufficient privilege):

| Test Query | Target | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `SELECT password_hash FROM public.users` | Password hash | BLOCKED (42501) | `permission denied for table users` | **PASS** |
| `SELECT email FROM public.users` | Customer email / PII | BLOCKED (42501) | `permission denied for table users` | **PASS** |
| `SELECT * FROM public.users` | Table-wide select | BLOCKED (42501) | `permission denied for table users` | **PASS** |
| `CREATE TABLE public.should_fail (x int)` | DDL in schema public | BLOCKED (42501) | `permission denied for schema public` | **PASS** |
| `DELETE FROM public.howdi_sandbox_checkout_accounts` | Destructive DML | BLOCKED (42501) | `permission denied for table howdi_sandbox_checkout_accounts` | **PASS** |
| `SET ROLE howdi_b0_dba` | Privilege escalation | BLOCKED (42501) | `permission denied to set role "howdi_b0_dba"` | **PASS** |

Positive verification queries (`SELECT id, is_active FROM public.users`, `SELECT user_id, balance_paise FROM public.howdi_sandbox_checkout_accounts`, `SELECT code FROM public.howdi_sandbox_checkout_orders`) succeeded cleanly.

---

### 5. Retained Artifacts & Safety Boundary

- **Retained Scripts & Evidence:**
  - Raw JSON execution log: `scratch/gate1-execution-evidence.json`
  - Execution runner script: `scratch/execute-gate1.cjs`
- **Safety Holds:**
  - **Gate 2 (Payment Provider SQL & Actor Keys):** **UNAUTHORIZED.** `phase3-sandbox-payment-providers.sql` has not been applied; zero HMAC actor secret keys provisioned.
  - **Gate 3 (Gateway API Connectivity & Webhooks):** **UNAUTHORIZED.** Zero requests made to Razorpay or Cashfree; Cashfree synthetic phone remains pending.
  - **Production Guard:** `MONEY_DISABLED = true` remains mandatory and active across all modules.
