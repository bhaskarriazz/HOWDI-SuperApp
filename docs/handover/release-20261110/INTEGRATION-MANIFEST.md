# HOWDI Private Beta — Claude Main Integration Manifest (03-CLAUDE-INTEGRATION)

**Owner:** Claude Main · **Date:** 2026-11-10 · **Master issue:** #78
**Role:** Integration + deployable artifact + manifest → hand off to Codex Main.
**NOT in this lane:** hosting, DNS, Cloudflare, deployment (Codex Main owns these).
**Payments:** `MONEY_DISABLED=true` preserved (enforced server-side, see §6).

## 1. Exact SHA matrix

| Item | Ref | SHA |
|---|---|---|
| Frozen beta base | `superapp/beta/unified-beta-candidate-20261109` | `72bda7f486e7f8fe530ceebd27765c19037de4eb` |
| Gemini Auth V2 delta (accepted input) | `gemini/auth-v2-boundary-20261110` | `0017de0e9b14a68bfdbaa1fb68a1757ae1014323` |
| **Integration candidate (this work)** | `claude/integration-beta-20261110` | `a41a9db` (push pending) |
| Q007 assembly (baseline only — NOT used as base) | `integration/q007-beta-assembly-20261109` | `5f3af8c` |

Integration was assembled **onto the frozen beta candidate `72bda7f`**, per #78
("not onto baseline-only Q-007 branch by assumption").

## 2. What is integrated in `a41a9db`

Merge of the **accepted Gemini-owned Auth V2 delta** onto the frozen beta.
Clean automatic merge, no conflicts. Gemini-owned files were accepted as
delivered (coordinate-not-overwrite):

| File | Change | Owner |
|---|---|---|
| `apps/customer/src/App.jsx` | +4 lines (auth wiring) | Gemini |
| `apps/customer/src/v8/zen/ZenHost.jsx` | auth-context fencing (~64 lines) | Gemini |
| `apps/customer/tests/zen-host-auth-ctx.test.mjs` | new H1–H4 contract suite | Gemini |

The frozen beta already carries `apps/customer` + `apps/admin`, the Work module
(`apps/customer/src/v8/works`, `.../zen/work`), the guest/claim draft logic
(`.../zen/work/bookDraft.mjs`, WRK-DRAFT-001), and the full backend.

## 3. Verified test evidence (integration candidate `a41a9db`)

Run with `apps/customer/node_modules` resolved to the installed dependency set.

| Suite | Command | Result |
|---|---|---|
| Gemini auth-context contract | `node --test apps/customer/tests/zen-host-auth-ctx.test.mjs` | **6/6 pass** (H1, H2, H3 fence, H4 fail-closed, mounted React 19 isolation, source-integrity) |
| Connect auth lifecycle | `node --test apps/customer/tests/connect-auth-lifecycle.test.mjs` | **21/21 pass** |
| Full Customer unit suite | `node --test apps/customer/tests/*.test.mjs` | **421/425 pass, 3 skipped, 1 fail** |

**The 1 failure — `howdi-search-contract.test.mjs`** — is a Spark/search
contract mismatch (`type` vs expected `types`). It is **pre-existing on the
frozen base `72bda7f`** (my merge touched only the 3 files in §2, none of them
search), reproduces identically on the base, and is **out of the Claude Main
integration lane** (Spark/search owner). Per HOWDI rules the test is not
loosened. Recorded in RELEASE-INVENTORY as a known pre-existing failure.

> Scope note: these are node unit/`renderToString` contracts. The **full
> mounted H3/H4 runtime acceptance is CW2's independent gate** (§ #78), not
> claimed here. Beta stays synthetic-data-only until CW2 passes H3/H4.

## 4. Build — reproducible deployable artifacts

Both apps build standalone from the candidate; dependencies resolve from the
workspace install (`npm ci` per app reproduces them — see §5).

| App | Dir | Command | Result | Output size |
|---|---|---|---|---|
| Customer | `apps/customer` | `vite build` (vite 8.2.2) | exit 0, built 1.80s | `dist/` 6.4 MB, per-pillar code-split chunks (ZenHome, ZenShop, ZenMove, ZenWork, ZenLearn, ZenSpark, ZenRoles) |
| Admin | `apps/admin` | `vite build` (vite 8.2.2) | exit 0, built 0.17s, 31 modules | `dist/` 320 KB |

`base: "./"` on both. SHA256SUMS of the built `index.html` + entry assets are
in `SHA256SUMS.txt` beside this manifest.

## 5. Reproducible build recipe (for Codex Main)

```bash
git fetch <remote> claude/integration-beta-20261110
git checkout a41a9db            # exact integration candidate

# Customer
cd apps/customer && npm ci && npm run build   # -> apps/customer/dist
# Admin
cd ../admin    && npm ci && npm run build      # -> apps/admin/dist
```

Node 22.x, npm workspaces. **Packaging note (carried from the admin build-
readiness receipt):** root `package.json` `workspaces` lists
`apps/worker`/`apps/vendor` that do not exist on this tree; build each app
directly (as above), not via a root `npm ci`, or trim the root workspace list.
Customer `VITE_API_BASE_URL` defaults to `http://localhost:5000`; Admin
`live.js` calls **relative** `/api/...` with header `x-howdi-admin-token` and
has no in-bundle proxy — the admin host must reverse-proxy `/api/*`
(Codex Main hosting decision).

## 6. Migration plan (DO NOT run disputed SQL)

Frozen-beta migration ledger: sequential through `0033_*`. **`0034`/`0035` are
absent here (occupied on the Codex lane); `0036_referral_schema_bootstrap`
exists but is the disputed/collision migration.** Per #78 Claude Main does
**not** execute `0036` or any DB DDL — DB migration ownership is Codex Main.
`MONEY_DISABLED` is enforced server-side: `backend/admin-authz.cjs` denies
money-flagged actions with reason `MONEY_DISABLED` unless
`HOWDI_ADMIN_MONEY_ENABLED=1`, "which nothing sets." Keep it unset.

## 7. Handoff to Codex Main

- Source of truth: GitHub `claude/integration-beta-20261110` @ `a41a9db`.
- Drive: `HOWDI-PRIVATE-BETA-RELEASE-20261110 / 03-CLAUDE-INTEGRATION`.
- Codex Main: fetch, verify SHA + SHA256SUMS, configure Cloudflare Access on
  `beta.howdi.in` (Customer) and `admin.howdi.in` (Admin), decide + document the
  API endpoint and `/api/*` routing, preserve the `howdi.in` landing and mail
  DNS, keep `MONEY_DISABLED=true`. Do not expose founder/customer data until
  CW2 passes H3/H4; synthetic data first.
- Rollback: see `ROLLBACK.md`.
