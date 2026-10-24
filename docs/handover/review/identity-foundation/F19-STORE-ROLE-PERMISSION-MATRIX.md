# F19 — Store organisation role and permission matrix (for founder approval; NOT implemented)

Source: the Store bundles and capability catalogue as they exist in the preview database after migration 0033 (`howdi_org.howdi_org_role_bundles`, `howdi_org.howdi_org_bundle_capabilities`, `howdi_org.howdi_org_capabilities`). Nothing here changes code or data.

## A. Organisation membership roles (inside one Store)
Legend: ● has the capability · — does not. Capabilities as named in the catalogue.

| Capability | Owner | Manager | Catalog | Pick/Packing | Delivery | Sales | Front desk* | Auditor | Reviewer | Finance | Support | Employee |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| members.manage (invite, change role, suspend, end) | ● | — | — | — | — | — | — | — | — | — | — | — |
| members.view | ● | ● | — | — | — | — | — | ● | ● | ● | ● | — |
| structure.manage / view | ● / ● | — / ● | — | — | — | — | — | — | — | — | — | — |
| stock.manage / view | ● / ● | ● / ● | — / ● | — / ● | — | — | — | — | — | — | — | — |
| gro.manage (grocery settings, categories, slots) | ● | ● | ● | — | — | — | — | — | — | — | — | — |
| gro.order / gro.pick / gro.deliver / gro.view | ● all | ● all | — / — / — / ● | — / ● / — / ● | — / — / ● / ● | — | — | — | — | — | — | — |
| pos.sell / pos.approve / pos.manage / pos.view | ● all | ● all | — | — | — | — | — | — | — | — | — | — |
| pharm.manage / pharm.view | ● | ● | ● / ● | — / ● | — | — | — | — | — | — | — | — |
| crm.sell / crm.manage / crm.view | ● all | ● all | — | — | — | ● / — / — | — | — | — | — | — | — |
| web.edit / web.view | ● | ● | ● | — | — | — | — | — | — | — | — | — |
| audit.view | ● | — | — | — | — | — | — | ● | ● | — | — | — |
| hot.* (front, kitchen, housekeep, manage, view) | ● all | ● all | — | — | — | — | front/housekeep/kitchen per role | — | — | — | — | — |
| hr.* (view, roster, recruit, review, manage, docs) | ● all | ● hr.view/roster/recruit/review | — | — | — | — | — | — | — | — | — | — |
| community.post / moderate / manage | ● all | ● all | ● post | ● post | ● post | ● post | ● post | — | — | — | — | — |
| events.view / events.manage | ● all | ● all | ● view | ● view | ● view | ● view | ● view | — | — | — | — | — |
| self.work (own attendance, own leave) | ● | ● | ● | ● | ● | ● | ● | — | — | — | — | ● |

*Front desk, housekeeper and kitchen are hospitality roles. Auditor and Reviewer hold only audit.view / members.view. Finance holds only members.view. Support holds only members.view. Employee holds only self.work.

## B. Gaps the founder must decide (do not assume)
1. **Finance and payouts:** there is no finance or payout capability in the Store catalogue at all. The Finance bundle therefore can see members only. Payout access must be designed (capability name, sensitive class, approval) — not granted implicitly.
2. **Orders:** there is no general "orders" capability; order handling is split into grocery (`gro.order/pick/deliver`), POS (`pos.sell`) and hospitality (`hot.front`). A cross-channel order view for Support is not defined.
3. **Customer support:** the Support bundle has members.view only; there is no customer-support capability (message, refund request, order lookup). Defining one is a decision.
4. **Owner-only vs manager:** Manager holds `members.view` but not `members.manage`, and `crm.manage` and `pos.approve` overlap with Owner. The founder should confirm each.

## C. Sensitive actions requiring extra verification or approval (proposed)
| Action | Who may request | Proposed control |
|---|---|---|
| members.manage: grant a role, suspend, end | Owner | Two-person approval for granting a role that includes money, audit or members.manage; audit event (existing) |
| Lifting a suspension (setMembershipStatus → active) | Owner or Manager with members.manage | Recorded reason; no self-lift; notice to the person |
| pos.approve (discounts, voids, returns) | Manager / Owner | Threshold-based second approver (proposal) |
| stock.manage (inward, adjustments) | Manager | Adjustment reason required; reviewer separate from the person adjusting |
| audit.view | Owner / Auditor | Read-only; access itself is logged |
| Any payout or refund (not yet a capability) | — | Blocked until designed; preview-only commerce gate stays in force |

## D. Separation: organisation membership vs platform admin
- **Organisation membership** (this matrix): a person's capabilities inside one Store, held through `howdi_org_memberships` and bundles. Tenant-scoped; enforced by FORCE RLS and the org kernel.
- **Platform admin** (`admin-staff.cjs` ROLES: founder, super_admin, operations, support, finance, reviewer): staff roles across the platform, held through `howdi_staff` / `howdi_staff_grants` / `howdi_admin_sessions`. They do not grant Store capabilities, and Store membership does not grant platform admin.
- Shared admin login (`ADMIN_USERNAME`) is a platform credential, not a Store role; see the MFA review.

## E. Decision requested
Approve, amend or reject: (1) the capability assignments in section A as they stand; (2) the gaps in section B; (3) the controls in section C. Nothing is implemented until approved.
