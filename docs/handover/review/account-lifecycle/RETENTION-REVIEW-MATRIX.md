# Retention review matrix (for compliance and legal review)

Founder direction (24 Oct 2026, reaffirmed after review): keep all ten record classes **TO DECIDE** until compliance/legal review.
Do not invent a legal basis, retention duration, legal-hold rule, deletion/anonymisation action or approving authority. Do not run
deletion or migration based on provisional values.

**Status: all ten classes are `unapproved` in `retention_policies`. Every decision cell is "TO DECIDE". Nothing here is a legal opinion,
a proposal or a default.** Final account deletion stays blocked while any class is unapproved. The only filled column is
*Implementation status*, which states facts about the current code.

## Column meanings
| Column | What the reviewers supply |
|---|---|
| Record class | Fixed key used in the database (`retention_policies.record_class`). |
| Purpose | Why HOWDI keeps this record. |
| Data owner | The accountable business owner of the data. |
| Legal/business basis | Statute, regulation, contract or regulator instruction (cited), or a documented business basis. |
| Retention trigger | The event that starts the clock (e.g. account deletion, transaction date, case closure). |
| Retention period | Duration counted from the trigger. |
| Legal hold rule | What suspends the end action, and who may place and lift a hold. |
| End action | What happens when the period ends (for example erase, anonymise or keep), with the reason. |
| Approval owner | Who signs off this row. |
| Implementation status | Current code facts (filled in below; not a decision). |

## Matrix

| # | Record class | What the system holds today (description only) | Purpose | Data owner | Legal/business basis | Retention trigger | Retention period | Legal hold rule | End action | Approval owner | Implementation status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `account_profile` | Name, phone, email, handle and profile details | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; no period; no deletion or anonymisation job |
| 2 | `security_logs` | Sign-in, session and security events | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; no period; no deletion or anonymisation job |
| 3 | `financial_ledger` | HPay wallet, ledger, payouts and refunds | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; an HPay balance already blocks final deletion and is never forfeited |
| 4 | `tax_invoices` | Invoices and tax records for orders and payments | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; no period; no deletion or anonymisation job |
| 5 | `orders` | Shop and Work orders, bookings and their history | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; open orders already block final deletion |
| 6 | `disputes` | Disputes, chargebacks and their evidence | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; no period; no deletion or anonymisation job |
| 7 | `messages` | Messages and shared media | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; no period; no deletion or anonymisation job |
| 8 | `kyc_documents` | Identity and verification documents | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; no period; no deletion or anonymisation job |
| 9 | `organisation_records` | Organisation applications, evidence of authority, representative declarations, review decisions, memberships | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; evidence files kept on disk with SHA-256; no deletion job |
| 10 | `audit_trails` | Tamper-evident audit records (account lifecycle, admin security, Organisation hash-chained audit, reviewer-link history) | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | TO DECIDE | Seeded unapproved; reviewer-link history is append-only by database trigger; Organisation audit is hash-chained |

## Questions for the reviewers (no answers assumed)
1. Is this the right class list? Should any class be split (for example Organisation evidence files vs. review decisions) or merged?
2. Where one record serves two parties (a seller's invoice is also a buyer's record), is a per-role rule needed?
3. Can a hash-chained audit trail be anonymised rather than erased, so the chain still verifies? (Deleting rows breaks the Organisation chain.)
4. Which holds apply across classes, and who may place and lift them?
5. How is approval recorded: a reviewed migration, or a future admin screen with its own audit?

## What stays unchanged until sign-off
- The database refuses to approve a class without a legal basis, a period, an approver and an approval time.
- No erasure or anonymisation job exists; none will be added before approval. No deletion or migration runs on provisional values.
- The legacy table `howdi_v8_account_deletions` is not removed. The code that creates it is unchanged; any retirement or migration of
  that table needs a separate reviewed migration plan. (It is absent from the disposable test database only because the module that
  creates it is switched off there.)
- Final deletion remains blocked; deletion requests keep their 30-day cancellation window and every record stays in place.
