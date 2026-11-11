# HOWDI Private Beta — Rollback (for Codex Main)

## What this release changed

Nothing outside the branch `claude-main/q78-canonical-final-20261111`. Claude
Main changed no DNS, Cloudflare, hosting, database or protected branch. The
public `howdi.in` landing and `support@howdi.in` mail are untouched, so there
is nothing of theirs to roll back.

## Frontends (`beta.howdi.in`, `admin.howdi.in`)

Both are static bundles. To roll back, point each hostname at the previous
deployment kept by the hosting platform, or remove the route so the access
gate / previous page is served. Keep the archive of the last accepted build
beside the new one so the previous artifact can be redeployed by file.

## Source

Stop deploying the canonical SHA. Its parents remain intact and independently
checkoutable: `e620a6b` (docs/config base with the Work adapter) and `eb4db8c`
(Gemini Auth correction); below them `c9128ff`, `8a3627a`, Gemini host
`0017de0e` and the frozen beta `72bda7f`. None of those is a deployable
release. No history was rewritten.

## Backend and database

Claude Main ran no migration and no DDL. If migrations up to `0033` are
applied for the beta, each has a paired `*.down.sql` in `backend/migrations`;
apply them in reverse order under the migration role. `0036` must not have
been applied; if it was, stop and resolve with the migration owner before any
down-step. A synthetic `*_preview` database can simply be dropped.

## Money

No payment path is enabled by this release, so there is no payment state to
reverse. Confirm after rollback that the keys in `env.example` section 3 are
still unset.

## Verify after rollback

`howdi.in` landing and mail resolve as before; `beta.howdi.in` and
`admin.howdi.in` serve the previous deployment or the access gate; the API
answers as it did before the release.
