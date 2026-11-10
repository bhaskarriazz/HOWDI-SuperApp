# HOWDI Private Beta — Canonical Integration Manifest (03-CLAUDE-INTEGRATION)

**Owner:** Claude Main (integration only). **Deploy owner:** Codex Main. **Verifier:** CW2.
**Date:** 2026-11-10. **Governance:** Issue #78, reconciliation comment 6771761215.
**Status:** canonical release candidate assembled, built and author-tested.
**Integration accepted: NO. Deployed: NO.** Payments stay off (section 7).

This file supersedes both earlier Claude Main manifests (candidate A
`8a3627a`, candidate B `c9128ff` / Drive-root `HOWDI-BETA-INTEGRATION-MANIFEST-20261110.md`).

## 1. Identity

The canonical candidate is **the commit that contains this file**, on branch
`claude-main/q78-canonical-rc-20261110`. Its exact SHA cannot be written inside
itself; it is recorded in `RELEASE-RECEIPT.md` and `SHA256SUMS.txt` in Drive
`03-CLAUDE-INTEGRATION`, in every artifact file name, and on Issue #78.

It is a merge commit with two parents:

| Parent | Ref | What it contributes |
|---|---|---|
| Candidate B | `integration/q78-beta-assembly-20261110` = `c9128ff85d41527cb542a4b9f7d09ba4f322bea9` | **All code.** Frozen beta `72bda7f` + Gemini Auth V2 host `0017de0e` + Work R4 adapter (`7412bd4`, 4 Work-owned files) |
| Candidate A | `claude/integration-beta-20261110` = `8a3627a86d9b96cf56f16616c4a52ea4729d75e6` | Release-doc lineage only (A's code is an ancestor state of B: frozen beta + `0017de0e`) |

The code tree of the canonical commit is **byte-identical to `c9128ff`** outside
`docs/handover/release-20261110/`. Nothing from the frozen beta, Customer,
Admin, backend or the six pillars was dropped or edited in the reconciliation.

## 2. Gemini authentication correction — NOT available, NOT integrated

At assembly time `gemini/auth-v2-boundary-20261110` was still `0017de0e` and no
later commit touching `App.jsx`, `ZenHost.jsx` or `connect-auth-lifecycle.mjs`
existed on any remote branch. `0017de0e` is the same commit CW2 found defective
for H3/H4 in the mounted reproduction. Therefore:

- The canonical candidate carries the **existing** Gemini host `0017de0e`.
- **H3 and H4 host defects remain open** in this candidate. Its unit suite
  passing (6/6) is a modelled contract, not CW2's mounted result.
- The host does not implement `isLiveGuest()`. The Work adapter requires
  `isConfirmedGuest()` **and** `isLiveGuest()` for a guest write, so **guest
  drafting of Work requests is intentionally fail-closed** in this candidate.
  Signed-in drafting is unaffected.
- When Gemini publishes a new host SHA, re-assembly is: merge that SHA into this
  branch (host files only), rerun section 4, rebuild, re-issue artifacts under
  a new SHA. No Work-file change is expected if Gemini ships `isLiveGuest()`.

## 3. Reproducible install and build (verified on this tree)

```bash
git fetch <remote> claude-main/q78-canonical-rc-20261110
git checkout <canonical SHA>
npm ci                                   # root; lockfile = package-lock.json; 54 packages, exit 0

# Customer: the API origin is compiled in at build time
cd apps/customer
VITE_API_BASE_URL=https://beta.howdi.in npm run build      # -> apps/customer/dist
# Admin: no build-time configuration
cd ../admin && npm run build                               # -> apps/admin/dist
```

Node 22.23.4, npm 10.9.9, Vite 8.2.2. Customer: 337 modules. Admin: 31 modules.

- **Customer API origin.** Every API base in the Customer source is
  `import.meta.env.VITE_API_BASE_URL || "http://localhost:5000"`. A build made
  without the variable calls `http://localhost:5000` from the visitor's browser
  and cannot work when hosted. The published Customer archive is built with
  `VITE_API_BASE_URL=https://beta.howdi.in` (same-origin). If Codex Main chooses
  a dedicated API host, rebuild with that origin; nothing else changes.
- **Admin API origin.** `apps/admin/src/live.js` calls relative `/api/...`
  with header `x-howdi-admin-token`. The Admin host must route `/api/*` to the
  backend on the same origin. There is no build-time alternative.
- **Paths the frontends request:** `/api/*` (all modules; Work uses
  `/api/v8/works`), and backend-served media such as `/media/*`.
- Leave `VITE_HOWDI_CHECKOUT_OPEN`, `VITE_WORK_MOCK_LOCATION`, `VITE_ZEN_PROBE`
  unset. Checkout stays closed unless `VITE_HOWDI_CHECKOUT_OPEN=1`.

**Backend** (`backend/`, Node CommonJS, entry `server.js`, deps `pg`, `dotenv`)
is not an npm workspace and **has no lockfile**; its two dependencies are
caret ranges. `node --check backend/server.js` passes. Versions present in the
integration environment were `pg 8.23.1`, `dotenv 17.4.2`. Pinning the backend
is Codex Main's call (backend owner); it is not changed here.

## 4. Verification run on this tree (author-run, node unit level)

| Check | Result |
|---|---|
| `zen-work-draft.test.mjs` (Work adapter: H1, H2, H4 field reconciliation, stale-safe fence, fenceless guest fail-closed, W1) | 21/21 pass |
| `zen-host-auth-ctx.test.mjs` (Gemini host contract) | 6/6 pass |
| `connect-auth-lifecycle.test.mjs` | 21/21 pass |
| `work-request-session-boundary`, `connect-session-boundary-host`, `move-session-boundary` | 2/2, 3/3, 1/1 pass |
| `howdi-nav-freeze`, `howdi-dock-spark-label`, `howdi-account-cache` | pass |
| Whole Customer unit suite `apps/customer/tests/*.test.mjs` | 428 tests: 424 pass, 3 skipped, **1 fail** |
| `node --check backend/server.js` | pass |
| Customer build, Admin build | exit 0, exit 0 |

**Recorded failure, not waived:** `howdi-search-contract.test.mjs`. The test
requires the header search to send `types=`; `apps/customer/src/globalSearchK5B.js`
sends `type=` and its own header comment names that as the current backend
contract. Test and source are byte-identical to the frozen beta `72bda7f`
(source last changed 2026-10-25), so the failure is inherited, not introduced
here. Owner: Spark/search (Codex lane). The test was not edited.

**Not run by Claude Main:** mounted/browser H1–H4 and W1, guest-to-login claim
in a real browser, any authenticated runtime flow, backend start-up against
PostgreSQL, Admin against a backend, any deployed-host check. Those are CW2's
and Codex Main's gates.

## 5. Runtime facts in the backend that decide what the beta can do

These are read from the code in this candidate and were misstated or missing
in the earlier manifests.

1. **Move, Work, Learn, Roles and My HOWDI profile APIs are preview-gated.**
   `/api/v8/rides*`, `/api/v8/works*`, `/api/v8/learn/*`, `/api/v8/roles/*`,
   `/api/v8/me/profile|family|size` are served only when **all** hold: the
   module flag is `1` (`HOWDI_RIDES_PREVIEW`, `HOWDI_WORKS_PREVIEW`,
   `HOWDI_V8_CUSTOMER_PREVIEW`), `HOWDI_PREVIEW_SANDBOX=1`, `NODE_ENV` is not
   `production`, and the database name ends in `_preview`. Otherwise they answer
   404 (`PREVIEW_DISABLED`, `WORKS_PREVIEW_DISABLED`,
   `V8_CUSTOMER_PREVIEW_DISABLED`). With `NODE_ENV=production` those three
   pillars have no server side.
2. **Shop is catalogue-only.** `/api/v8/shop` and `/api/v8/vendor` always answer
   404 `SHOP_FEATURE_DISABLED`. The catalogue is served by the legacy Shop API;
   checkout, cart/wishlist/address writes, orders, payments, returns, refunds
   and vendor activation are closed by policy (`backend/v8-customer-gate.cjs`).
3. **HPay** `/api/v8/hpay/*` always answers 503 `HPAY_UNAVAILABLE`.
4. **Spark** is a mock provider only (`SPARK_PROVIDER` defaults to `mock`; real
   providers are not implemented).
5. **OTP cannot be delivered.** No SMS or WhatsApp provider is connected
   (`backend/otp-delivery.cjs`). Mode `none` is the default and the only mode
   allowed under `NODE_ENV=production`: a code is issued and written nowhere.
   Mode `test-file` exists only for `NODE_ENV=test|development`. As built, a
   person cannot complete an OTP sign-in on a hosted backend.
6. **First-Founder bootstrap** (`backend/first-founder-bootstrap.cjs`) refuses
   to run under `NODE_ENV=production` or against a non-loopback database.
7. **CORS** allow-list comes from `HOWDI_ALLOWED_ORIGINS`; unset, it defaults to
   `http://localhost:5173,http://localhost:5174`.

Consequence for Codex Main: items 1, 5 and 6 pull in opposite directions on
`NODE_ENV`. How the founder signs in, and whether the beta backend runs in
preview-sandbox mode on a synthetic `*_preview` database, are backend/hosting
decisions that this manifest does not make.

## 6. Migrations — none run

Ledger in this tree: `0001`–`0033`, then `0036_referral_schema_bootstrap`.
`0034`/`0035` are absent here (IDs occupied on the Codex lane); `0036` is the
disputed migration. Claude Main executed no SQL and no DDL.

## 7. Money

There is no `MONEY_DISABLED` environment variable in the code. The posture
"MONEY_DISABLED=true" is the combination of: `HOWDI_ADMIN_MONEY_ENABLED` unset
(money-flagged Admin actions are denied with reason `MONEY_DISABLED`),
`HOWDI_PAYMENT_PROVIDER` and `HOWDI_PAYMENT_ADAPTER_SECRET` unset (payment
adapter off), `HOWDI_DEV_PAYMENT_SIMULATION` unset, `RAZORPAY_*` unset, and the
Customer build made without `VITE_HOWDI_CHECKOUT_OPEN`. See `env.example`.

## 8. Corrections to earlier Claude Main documents

- Candidate A's `customer-dist-a41a9db.tar.gz` was built without
  `VITE_API_BASE_URL` and is bound to `http://localhost:5000`. It is not
  deployable. It also predates the Work R4 adapter. Superseded.
- Candidate A's `env.example` set `NODE_ENV=production` together with the
  preview flags (which production disables) and `HOWDI_PAYMENT_PROVIDER=disabled`
  (any non-empty value names a provider). Both were wrong. Superseded.
- Candidate A's runbook said a root `npm ci` fails because `apps/worker` and
  `apps/vendor` are listed as workspaces but absent. It does not fail; root
  `npm ci` installs cleanly.
- Candidate B's manifest listed configuration keys that do not exist in the
  code (`VITE_API_BASE`, `VITE_MONEY_DISABLED`, `MONEY_DISABLED`,
  `CORS_ALLOWED_ORIGINS`, `SESSION_COOKIE_DOMAIN`, `OTP_PROVIDER_*`,
  `PGSSLMODE`). Use `env.example` in this folder instead.

## 9. Hand-off

- **CW2:** verify the canonical SHA only. H1/H2/H3/H4/W1 mounted, guest-to-login,
  A→B, logout/unmount, narrow Customer/Admin/API smoke. Expect H3/H4 host
  findings to persist until Gemini ships a new host SHA.
- **Codex Main:** fetch the canonical SHA, check `SHA256SUMS.txt`, read section 5
  before choosing the backend mode, follow `DEPLOYMENT-RUNBOOK.md`.
- **Gemini:** new host SHA after `0017de0e` with H3 fence, H4 provenance and
  `isLiveGuest()`; Claude Main then re-assembles.
