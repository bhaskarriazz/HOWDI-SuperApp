# Retention review matrix (for founder and legal review)

Founder direction (24 Oct 2026): keep all ten record classes unapproved; prepare a review matrix covering legal basis,
retention period, policy owner, end-of-retention action and legal holds; do not invent legal periods or enable irreversible deletion.

**Status: all ten classes are `unapproved` in `retention_policies`. Every decision cell below is intentionally blank ("To decide").
Nothing in this document is a legal opinion or a proposed period.** Final account deletion stays blocked while any class is unapproved.

## How to fill this in
- **Legal basis**: the statute, regulation, contract or regulator instruction that requires or permits keeping the record (cite it).
- **Retention period**: a number of days counted from a stated trigger (for example account deletion, transaction date, case closure).
- **Policy owner**: the named role accountable for this class (approves changes, answers audits).
- **End-of-retention action**: one of *erase*, *anonymise*, or *keep* (with the reason), per class.
- **Legal holds**: the conditions that suspend the end action (open dispute, investigation, regulator or court request, open HPay balance, …)
  and who may place and lift a hold.
- Approval is recorded in the database (`legal_basis`, `retention_period_days`, `approved_by`, `approved_at`); the database refuses an
  approval with any of these missing. Values are applied through a reviewed change after sign-off, not from the app.

## Matrix

| # | Record class | What it holds (in the system today) | Legal basis | Retention period and trigger | Policy owner | End-of-retention action | Legal holds | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | `account_profile` | Name, phone, email, handle and profile details | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 2 | `security_logs` | Sign-in, session and security events | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 3 | `financial_ledger` | HPay wallet, ledger, payouts and refunds | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 4 | `tax_invoices` | Invoices and tax records for orders and payments | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 5 | `orders` | Shop and Work orders, bookings and their history | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 6 | `disputes` | Disputes, chargebacks and their evidence | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 7 | `messages` | Messages and shared media | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 8 | `kyc_documents` | Identity and verification documents | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 9 | `organisation_records` | Organisation applications, evidence of authority, representative declarations, review decisions and memberships | To decide | To decide | To decide | To decide | To decide | Unapproved |
| 10 | `audit_trails` | Tamper-evident audit records (account lifecycle, admin security, Organisation hash-chained audit, reviewer-link events) | To decide | To decide | To decide | To decide | To decide | Unapproved |

## Questions for the reviewers (no answers assumed)
1. Is this the right class list? Should any class be split (for example Organisation evidence files vs. review decisions) or merged?
2. For each class, what is the trigger that starts the clock?
3. Where a period applies to one party only (for example a seller's invoices vs. a buyer's), does the class need a per-role rule?
4. Can a hash-chained audit trail be anonymised rather than erased, so the chain still verifies? (The Organisation audit chain breaks if rows are deleted.)
5. Which holds apply across classes (an open HPay balance already blocks final deletion and is never forfeited)?
6. Who approves the policy, and is approval done through a reviewed migration or a future admin screen with its own audit?

## What stays unchanged until sign-off
- No erasure or anonymisation job exists; none will be added before approval.
- The legacy table `howdi_v8_account_deletions` is preserved (not dropped) until a separate schema-cleanup approval.
- Final deletion remains blocked; deletion requests keep their 30-day cancellation window and every record stays in place.
