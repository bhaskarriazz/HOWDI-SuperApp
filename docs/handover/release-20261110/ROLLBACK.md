# HOWDI Private Beta — Rollback (for Codex Main)

## Frontend (beta.howdi.in / admin.howdi.in)
- This release is **additive and isolated**: integration branch
  `claude/integration-beta-20261110` @ `a41a9db`; nothing on `main`,
  `howdi.in` landing, or existing Cloudflare config is modified by Claude Main.
- To roll back a deployed beta: repoint the Cloudflare Pages project / route
  for `beta.howdi.in` and `admin.howdi.in` to the **previous deployment**
  (Cloudflare keeps prior deployments) — no Git revert needed.
- The public `howdi.in` static landing and `support@howdi.in` mail are
  untouched; nothing to roll back there. Do not alter their DNS.

## Source
- To discard the integration candidate entirely, stop deploying `a41a9db`; the
  frozen beta `72bda7f` and Gemini delta `0017de0` remain intact and
  independently checkoutable. No history on protected branches was rewritten.

## Database
- Claude Main ran **no** migrations and no DDL. If Codex Main applied migrations
  up to `0033`, roll back with the paired `*.down.sql` in `backend/migrations`
  in reverse order. **`0036` was never applied** (disputed) — nothing to undo.

## Money
- `MONEY_DISABLED` stays enforced regardless of rollback; no payment state to reverse.

## Verify after rollback
- `beta.howdi.in` / `admin.howdi.in` serve the prior deployment or return the
  Access gate; `howdi.in` landing + mail still resolve; no money path enabled.
