# F19 — explicit capability definitions: Finance, payouts, order operations, customer support
Status: PROPOSAL. Not implemented. Each capability needs founder approval before any code, migration or bundle change. Approved in principle this round: the separation of organisation roles and platform-admin permissions.

## Principles (apply to all four)
- Least privilege: a bundle gets only the capabilities named below; nothing is inherited from Owner by default.
- Tenant isolation: every capability is scoped to one organisation (`howdi_org` FORCE RLS). A capability in Store A never grants anything in Store B.
- Separation of duties: the person who records a financial event cannot approve its payout; the person who requests a refund cannot approve it.
- Audit: every grant, use of a sensitive capability and denial is written to the hash-chained org audit (`appendAudit`), with actor, tenant, object and reason.
- No money moves in this product stage: the commerce gate stays preview-only. Payout and refund capabilities here define permissions only; they do not activate payment.

## 1. Finance (read and record, no payout)
| Capability (proposed code) | Meaning | Sensitivity | Proposed holders | Controls |
|---|---|---|---|---|
| `finance.view` | See sales totals, receivables, ledger summaries for this organisation | Medium | Owner, Finance | Read-only; access logged |
| `finance.record` | Record an offline payment or expense as a ledger entry (no money movement) | High | Finance only (not Owner by default) | Reason required; second approver above a threshold (founder sets it) |
| `finance.close_period` | Close a month's ledger | High | Owner | Two-person: a different person than the recorder |

## 2. Payouts (money leaving the organisation or to a vendor/seller)
| Capability | Meaning | Sensitivity | Proposed holders | Controls |
|---|---|---|---|---|
| `payouts.view` | See payout requests and status for this tenant | High | Owner, Finance | Read-only; logged |
| `payouts.request` | Raise a payout request | High | Finance | Cannot approve own request |
| `payouts.approve` | Approve a payout request | Very high | Owner (second approver) | Separate person from requester; step-up MFA on approval; amount threshold; verified bank/beneficiary (not changed in the same session) |
| `payouts.destination.manage` | Add or change a bank or payout destination | Very high | Owner | Destination change held for 24 hours and notified to other owners; cannot be the same session that approves a payout |
Note: no `payouts.*` capability exists in the catalogue today. Payout execution is out of scope and blocked by the preview gate.

## 3. Order operations (fulfilment; not money)
| Capability | Meaning | Sensitivity | Proposed holders | Controls |
|---|---|---|---|---|
| `orders.view` | See orders across channels for this organisation (grocery, POS, hospitality) | Medium | Manager, Support (read), Sales (own) | Customer contact shown only with `customer.contact` |
| `orders.operate` | Move orders through pick, pack, dispatch, hand-over (generalises gro.pick/gro.deliver) | Medium | Manager, Packing, Delivery | Logged status change |
| `orders.cancel` | Cancel an order | High | Manager | Reason required; refund request raised separately, never auto-refunded |
| `orders.refund.request` | Ask for a refund | Medium | Support, Manager | Creates a request only |
| `orders.refund.approve` | Approve a refund request | High | Manager (not the requester) | Separation of duties; threshold |

## 4. Customer support
| Capability | Meaning | Sensitivity | Proposed holders | Controls |
|---|---|---|---|---|
| `customer.view` | See a customer's record for this organisation | Medium | Support, Manager | Minimum fields; no other organisation's data (RLS) |
| `customer.contact` | See a customer's phone or e-mail | High | Support | Shown masked by default; reveal logged with reason |
| `customer.message` | Reply to a customer on an order or ticket | Medium | Support | Templates; logged |
| `customer.identity.change` | Change a customer's contact or identity link | Very high | none by default (platform admin via verified process) | Not an organisation capability at all; see §6 |

## 5. Mapping to today's bundles (for the founder's decision)
- Finance bundle today: `members.view` only → would gain `finance.view` (and `payouts.view` if approved).
- Support bundle today: `members.view` only → would gain `orders.view`, `customer.view`, `customer.message`; `customer.contact` only if approved.
- Manager gains `orders.cancel`, `orders.refund.approve` only if approved; Owner gains `payouts.approve` and `payouts.destination.manage` only if approved.

## 6. Organisation roles vs platform admin (kept separate; approved in principle)
- Platform admin (`admin-staff.cjs`: founder, super_admin, operations, support, finance, reviewer) sees the platform, not an organisation's private ledger. Store membership grants no platform-admin right, and platform-admin status grants no Store capability.
- `customer.identity.change` and any cross-organisation view belong to platform admin under a verified, audited process, never to an organisation role.

## 7. Founder decisions needed
1. Approve or amend each capability name and holder list (§1–4).
2. Set the thresholds for `finance.record`, `payouts.approve` and `orders.refund.approve`.
3. Confirm the separation-of-duties rules (§principles).
4. Confirm that `customer.contact` is masked by default.
5. Confirm the destination-change hold period (24 hours proposed).
