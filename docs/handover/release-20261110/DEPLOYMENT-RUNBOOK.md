# HOWDI Private Beta — Deployment Runbook (for Codex Main)

Prepared by Gemini Antigravity (Canonical Integration Owner).
**Codex Main alone owns hosting, DNS, Cloudflare, environment and deployment.**
This runbook states what the candidate needs; it makes no infrastructure change and claims no deployment.

## 0. Preconditions (blocking)

1. CW2 has posted a result for the canonical SHA to `05-CW2-FOCUSED-VERIFICATION`.
2. Until CW2 passes H1–H4/W1 on the canonical SHA: synthetic data only, no
   real founder or customer credentials or data on a reachable host.
3. Admin privileged routes stay closed until Admin RBAC / restricted DB role
   evidence is in `04-CODEX-ADMIN-BACKEND`.
4. The two decisions in step 3 below are made and recorded.

## 1. Fetch and verify

```bash
git fetch origin claude-main/q78-canonical-final-20261111
git checkout <canonical SHA from RELEASE-RECEIPT.md>
sha256sum -c SHA256SUMS.txt        # in the folder holding the downloaded Drive files
```

Deploy only artifacts whose file name carries the canonical SHA. Archives named
`*-a41a9db*`, `*-4ac1b44*` or `*-e620a6b*` are superseded and must not be deployed.

## 2. Build (or use the published archives)

```bash
npm ci                                                     # repository root
cd apps/customer && VITE_API_BASE_URL=<API origin> npm run build   # -> dist
cd ../admin && npm run build                                # -> dist
```

The published Customer archive was built with
`VITE_API_BASE_URL=https://beta.howdi.in`. Use it only if `beta.howdi.in`
routes `/api/*` and `/media/*` to the backend. For any other API origin,
rebuild the Customer app with that origin.

## 3. Decisions Codex Main must make and record

**a. Backend mode.** With `NODE_ENV=production` the Move, Work, Learn, Roles and
My HOWDI profile APIs answer 404 and OTP codes are delivered nowhere. Those
module APIs are served only in preview-sandbox mode: `NODE_ENV` not
`production`, a database named `*_preview`, `HOWDI_PREVIEW_SANDBOX=1` and the
module flags set. Preview-sandbox mode is built for synthetic data.

**b. Founder sign-in & customer auth.** No SMS or WhatsApp provider is connected in private beta.
Customer signup in HowdiAuthV2 delegates directly to `/api/auth/register` with secure password protection
and immediate Onboarding handle reservation, without hitting the dead-end disconnected SMS OTP step.
Existing synthetic and seeded accounts log in with password via `/api/auth/login`.

**c. Move pillar accessibility.** Move is one of HOWDI's 6 permanent pillars (Connect · Shop · Spark · Move · Work · Learn).
ZenMove (M01-M12) is fully recovered with safe navigation across rider, goods-transport (M07), and driver desk (M10/M12).
If the backend rides pilot gate is closed (404 PREVIEW_DISABLED), ZenMove renders graceful fallback preview status
without hanging or throwing errors, keeping live matching, booking, payments, and GPS disabled.

**c. API origin and routing.** Customer and Admin both need `/api/*` reachable;
Admin needs it on its own origin. The existing Worker answers `/api/health`
with coming-soon HTML and is not the backend.

## 4. Hosting contract

| Host | Serves | Notes |
|---|---|---|
| `howdi.in` | existing static landing | Do not change. Keep MX/SPF/DKIM/DMARC and `support@howdi.in` |
| `beta.howdi.in` | `apps/customer/dist` | Access control on the custom hostname and on every Pages/preview alias. Serve at the host root (assets are referenced as `/assets/...`). The app uses history routes, so unknown paths fall back to `index.html`; `learn-earn.html` is a second entry page |
| `admin.howdi.in` | `apps/admin/dist` | Separate access control and server-side authorization. Route `/api/*` to the backend on this origin |
| API | `backend/server.js` | Node 22, PostgreSQL. Needs a reachable database to start listening. Guard independently of the frontends |

## 5. Backend

- Install: `cd backend && npm install` (no lockfile in the tree; pin versions).
- Configure from `env.example`. Set `HOWDI_ALLOWED_ORIGINS` explicitly.
- Runtime database role without DDL rights; migrations under a separate role.
- Migrations: `0001`–`0033` only. **Do not run `0036`.**
- Money: keep every key in `env.example` section 3 unset.

## 6. Smoke checks after deployment

1. `beta.howdi.in` without access credentials is refused; so is each alias.
2. With access: Customer shell loads; logo opens Home; dock shows
   Connect · Shop · Spark (center) · Move · Work · Learn; no console errors.
3. Browser network tab: API calls go to the intended origin, none to
   `localhost`.
4. A non-allow-listed origin is rejected by CORS.
5. `admin.howdi.in` loads; an unauthenticated Admin API call is refused; an
   under-privileged staff account is denied a privileged screen.
6. A money-flagged Admin action answers `MONEY_DISABLED`; `/api/v8/hpay/*`
   answers 503; checkout is not reachable in the Customer app.
7. Module APIs answer as expected for the chosen backend mode (served in
   preview-sandbox mode, 404 otherwise).

Do not report the beta as deployed until these have been observed on the real
hostnames.
