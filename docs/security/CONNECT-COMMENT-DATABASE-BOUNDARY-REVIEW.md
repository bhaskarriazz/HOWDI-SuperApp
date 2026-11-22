# Connect comment database boundary review

**Status:** Source review only; no database connection, DDL or ACL change was performed.  
**Reviewed source:** `backend/migrations/0043_connect_comment_lifecycle.up.sql` and the comment routes in `backend/server.js`.

## Confirmed source facts

Migration 0043 defines these actual reaction objects:

- `public.howdi_connect_comment_likes`
- `public.howdi_connect_comment_mentions`

It grants `SELECT, INSERT, DELETE` on each to `howdi_b0_runtime`. It grants the runtime role `INSERT(post_id,user_id,content,parent_comment_id)` and `UPDATE(content,edited_at,deleted_at)` on `howdi_community_comments`, plus `USAGE, SELECT` on the comment ID sequence. Migration 0043 does not enable or force RLS and does not create policies for these objects. The parent-comment trigger validates parent/post structure; it is not an account authorization policy.

The current application routes derive comment actor identity from the authenticated HOWDI session and use that identity in comment, reaction and mention SQL parameters. The K5E route tests exercise the guard and ensure the customer API does not accept a caller-selected actor ID. These are application authorization checks, not database RLS. No claim is made here that direct SQL under the shared runtime role is account-scoped.

## Safe remediation direction for owner review

Do not add a policy based only on `current_setting('app.user_id')`: a shared PostgreSQL login can set a custom setting itself, so that value is not an independently authenticated account identity.

Before an RLS/ACL migration is proposed for execution, the DB and application owners must choose and validate a trusted per-request database identity-context contract. Acceptable designs must prevent the shared `howdi_b0_runtime` role from asserting another account, keep context verification secrets unavailable to the runtime SQL role, use fixed `search_path` and owner-controlled functions where applicable, and preserve the existing authenticated-session checks. If that context cannot be established, keep the current routes as application-authorized and do not claim database-level isolation.

The smallest executable review test on a separately authorized disposable database should verify:

1. The actual Node pool login and effective role attributes/memberships; neither the runtime nor any inherited role may be owner, superuser, `BYPASSRLS`, `CREATEDB` or `CREATEROLE`.
2. Before-state owners, direct/inherited table and column ACLs, sequence ACLs, and RLS flags for comments, likes and mentions.
3. Account A can create/edit/delete only its own comment; Account B cannot change it. A's like/unlike and mention replacement cannot be attributed to B.
4. Account B cannot enumerate A's private/comment-restricted records; public DTOs contain public handles and opaque references only.
5. Duplicate request keys, concurrent like writes and rollback behavior are deterministic and do not duplicate state or audit.
6. After any separately reviewed hardening, repeat the same tests with the restricted application login and prove direct cross-account SQL is denied. A test passing only through HTTP must not be labeled RLS acceptance.

## Current decision

**Database remediation: NO-GO pending trusted identity-context design and disposable PostgreSQL evidence.** No serving database privileges, RLS settings, migrations, or table data were changed. Migration `0036` remains HOLD and `MONEY_DISABLED=true` remains in force.
