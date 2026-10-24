# Retention policy framework (configurable; NO final deletion implemented)

Founder direction (24 Oct 2026): prepare a configurable retention framework; do not implement irreversible final deletion until
legal retention requirements are approved; never invent fixed retention periods.

## What exists
- Table `retention_policies` (legacy database, created at server start): one row per record class with description, legal basis,
  retention period (days), status (`unapproved` / `approved`), approved by, approved at.
- A database rule: a class can be `approved` only with a legal basis, a period, an approver and an approval time.
- Seeded classes (all `unapproved`, no period, no legal basis): account_profile, security_logs, financial_ledger, tax_invoices,
  orders, disputes, messages, kyc_documents, organisation_records, audit_trails.
- `GET /api/account/lifecycle` and the deletion request report `retention: { classes, approved, unapproved[] }`, and
  `final_deletion_blocked` is true while any class is unapproved (in addition to open obligations such as an HPay balance).
- The Delete account sheet tells the person that final deletion waits for approved record-keeping rules and that they can cancel.

## What does not exist (by decision)
- No final deletion or erasure job. No anonymisation job. No automatic period is applied to any record.
- No admin screen to approve classes. Values are to be set through a reviewed change after legal approval.

## Founder / legal decisions needed
1. Legal basis and retention period for each class (or a different class list).
2. Who may approve the policy and how approval is recorded (admin role and screen, or reviewed migration).
3. The final-deletion behaviour per class after the period (erase, anonymise, or keep).

Test: `backend/tests/onboarding-persona-pg/account-lifecycle.cjs` X1b (classes present, all unapproved, final deletion blocked): 24/24 overall.
