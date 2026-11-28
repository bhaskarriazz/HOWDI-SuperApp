# HOWDI FIN-CTRL-02 isolated integration receipt

## Source lineage

- Integration branch: `integration/fin-ctrl-02-20261128`
- Pinned FIN-CTRL-01 base: `1201a620c1e5976a6600147e3bb458a70ea73806`
- Codex backend parent: `b0d028f211b635233edbf3245037413c09a44337`
- CW2 F07/F08 source: `44d26222c0c86703a0b6a5e18065b7fcf0b5cf3b`
- Clean two-parent integration merge: `15edb9c7c518fabcd9d5b93e41161bab9862be6f`

The merge preserves the original Codex and CW2 commits. It had no textual conflicts. The CW2 handoff `docs/handover/FIN-CTRL-02-CW2-IMPLEMENTATION-HANDOFF-20261128.md` is retained as authored; this receipt records the integration follow-up.

## Integrated changes

CW2 F07/F08 UI, local workbench logic, styles and tests are integrated with Codex's explicit Finance action catalog and charge/coupon domain validators. F01–F06 source remains unchanged.

The one API taxonomy gap was F07's domain-to-transaction-vertical mapping. The UI mapping is now made canonical in `backend/finance-charge-coupon-domain.cjs`: `SHOP`, `WORK`, `MOVE`, `LEARN`, `ORGANISATION`, `CONNECT`, `SPARK`, `STUDIO`, `BOOST`. Coupon drafts with unknown verticals are rejected as `INVALID_VERTICAL`; server evaluation rejects unsupported transaction verticals as `VERTICAL_INELIGIBLE`. Product, service, category and partner references remain separate narrowing criteria. The UI help text and logic comment now match this contract.

`apps/admin/tests/finance-management-backend-contract.test.mjs` feeds the actual CW2 coupon and charge serializers into the Codex validators and checks that drafts remain inactive/nonpayable. The UI continues to keep proposals only in mounted React state and makes no Finance API calls.

## Verification

- Combined Node Finance/RBAC run: **122 passed, 0 failed, 0 skipped** across F01–F06, F07/F08, the cross-layer DTO test, the charge/coupon domain, preview services/calculators and Admin platform-scope regressions.
- Admin production build: **PASS**, Vite 8.2.2 / React 19.2.8 / `@vitejs/plugin-react` 6.1.0.
- CW2 mounted React/Chrome harness: **21 checks passed**, 18 screenshots, 0 page errors. Its 32 API requests were intercepted synthetic `/api/admin/staff/me` and `/api/admin/authz/whoami` responses only; the harness asserts there are no Finance API requests. This is UI/component evidence, not authenticated Finance backend acceptance.
- The sanitized browser receipt and all 18 screenshots are preserved under `apps/admin/docs/evidence/fin-ctrl-02-integration/`; `SHA256SUMS.txt` records their hashes.
- `git diff --check`: PASS.

## Permission, data and release boundary

Finance actions remain explicit, sensitive and global-only; catalog entries do not create grants. Charge/coupon drafts, previews and maker/reviewer/approver transitions are source-only/in-memory. No Finance CRUD routes, durable audit, atomic redemption/budget reservation, database persistence, RLS/grants, publication, or real authenticated Finance session is integrated.

`MONEY_DISABLED=true`; migrations 0036/0045 remain HOLD. Admin MFA/security #140, database-owner #142, and the legal/tax/provider authority gates remain open. Do not treat this source candidate as financial activation or production acceptance.
