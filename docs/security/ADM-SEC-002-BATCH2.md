# ADM-SEC-002 Batch 2 — Admin authorisation foundation + PROPOSED role-permission matrix (for founder approval)

Module `backend/admin-authz.cjs` (catalogue, templates, `can()`, maker/checker), routes in `backend/admin-staff.cjs`. **Default deny:** authority exists only as explicit rows in `howdi_staff_grants` (action + scope), read on every request (no cache). A role label is not a permission. Templates below are **provisional** and are applied once, at invitation, limited to what the inviter themself holds.

**Scope:** NULL organisation = explicit global grant (only founder / super_admin templates). Org-scoped roles (operations, support, finance, reviewer) are bound to one organisation at invite; a grant for org X never satisfies org Y. Organisation ids are opaque tenant ids from the Organisation OS (not existence-checked: that database is separate and default-off).

**Money:** actions marked 💰 are in the catalogue but denied (MONEY_DISABLED), not grantable, and not issued by any template until `HOWDI_ADMIN_MONEY_ENABLED=1` (nothing sets it). `HOWDI_ADMIN_REQUIRE_STAFF` is not changed.

| Action | Risk | founder | super_admin | operations | support | finance | reviewer |
|---|---|---|---|---|---|---|---|
| `staff.read` | standard | global | global | — | — | — | org |
| `staff.invite` | sensitive | global | global | — | — | — | — |
| `staff.invite.founder` (global only) | sensitive | global | — | — | — | — | — |
| `staff.suspend` | sensitive | global | global | — | — | — | — |
| `staff.reactivate` | sensitive | global | global | — | — | — | — |
| `staff.revoke` | sensitive | global | global | — | — | — | — |
| `staff.manage.founder` (global only) | sensitive | global | — | — | — | — | — |
| `staff.grant` | sensitive | global | global | — | — | — | — |
| `staff.grant.global` (global only) | sensitive | global | — | — | — | — | — |
| `audit.read` | standard | global | global | — | — | — | org |
| `users.read.masked` | standard | global | global | — | org | — | org |
| `users.read.pii` | sensitive | global | — | — | — | — | — |
| `support.case.read` | standard | global | global | org | org | — | org |
| `support.case.update` | standard | global | global | — | org | — | — |
| `orders.read` | standard | global | global | org | org | org | org |
| `shop.moderate` | standard | global | global | org | — | — | — |
| `content.moderate` | standard | global | global | org | — | — | — |
| `learn.teacher.review` | standard | global | global | org | — | — | — |
| `learn.teacher.kyc` | sensitive | global | — | — | — | — | — |
| `ops.config.change.initiate` (maker→ops.config.change.approve) | sensitive | global | global | org | — | — | — |
| `ops.config.change.approve` | sensitive | global | — | — | — | — | — |
| `finance.read` | sensitive | global | — | — | — | org | org |
| `finance.refund.initiate` 💰 (maker→finance.refund.approve) | money | reserved | — | — | — | reserved | — |
| `finance.refund.approve` 💰 | money | reserved | — | — | — | reserved | — |
| `finance.payout.initiate` 💰 (maker→finance.payout.approve) | money | reserved | — | — | — | reserved | — |
| `finance.payout.approve` 💰 | money | reserved | — | — | — | reserved | — |
| `hpay.manage` 💰 | money | reserved | — | — | — | — | — |
| `settlement.run` 💰 | money | reserved | — | — | — | — | — |

Scope per role: founder=global, super_admin=global, operations=one organisation, support=one organisation, finance=one organisation, reviewer=one organisation.

## Rules enforced (tested in `backend/tests/adm-authz-pg`, 78 checks)
No grants ⇒ every action denied; unknown actions denied; shared session holds only the transitional bootstrap trio (`staff.read`, `staff.invite`, `staff.invite.founder`) and none once `HOWDI_ADMIN_REQUIRE_STAFF=1`. Cross-organisation and platform-level access rejected for org-scoped holders. Inviters cannot confer what they lack (a super_admin's finance invite gets no finance powers); only a holder of `staff.invite.founder` can invite a founder and only `staff.manage.founder` can suspend/revoke one; global grants need `staff.grant.global` and are refused for org-scoped roles; nobody can change their own permissions or access; client-supplied role/grant fields are ignored. Suspension, revocation and grant changes take effect on the next request (revocation also revokes the person's grants). Maker/checker: proposal needs `<action>.initiate`, decision `<action>.approve` in the proposal's organisation; same staff id (any session), shared sessions, other-organisation checkers, altered payloads, expired, already-decided requests all refused; a DB CHECK also forbids checker = maker. Decisions execute nothing in this batch.

## Protected routes (Batch 2)
`GET/POST /api/admin/staff`, `POST /api/admin/staff/:id/{suspend,reactivate,revoke}`, `GET/POST /api/admin/staff/:id/grants`, `POST /api/admin/staff/:id/grants/:gid/revoke`, `GET /api/admin/authz/whoami`, `POST /api/admin/authz/check`, `GET/POST /api/admin/authz/approvals`, `POST /api/admin/authz/approvals/:id/{approve,reject,cancel}`.
## Still uncovered (unchanged: any valid admin session)
All other ~260 `/api/admin/*` routes incl. the 33 money-affecting ones, the six Vibe admin routes (ADM-S0 session check only), and admin-like routes outside `/api/admin`. Broad enforcement is paused pending matrix approval.
## Open decisions for the founder
Approve/adjust the matrix above; whether finance may hold both initiate and approve (separation is by identity, but two finance people are then needed); whether `reviewer` should have a global audit.read; approval TTL (24 h); organisation-existence validation once the Organisation OS database is on; MFA recovery/reset policy; moving enforcement to `HOWDI_ADMIN_REQUIRE_STAFF=1`.
