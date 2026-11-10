# HOWDI Private Beta — Deployment Runbook (for Codex Main)

Claude Main prepares; **Codex Main owns hosting/DNS/Cloudflare/deploy**. This
runbook describes the build + routing contract only; it issues no DNS/Cloudflare
changes and claims no deployment.

## Inputs
- Source: `claude/integration-beta-20261110` @ `a41a9db` (verify SHA256SUMS.txt).
- Base lineage: frozen beta `72bda7f` + Gemini auth `0017de0`.

## Build
```bash
git checkout a41a9db
cd apps/customer && npm ci && npm run build   # -> apps/customer/dist
cd ../admin    && npm ci && npm run build      # -> apps/admin/dist
```
Node 22.x. Build each app directly (root `npm ci` fails on absent
`apps/worker`/`apps/vendor` workspace entries — see INTEGRATION-MANIFEST §5).

## Hosting contract (Codex Main decides concrete infra)
- `https://howdi.in` — existing Cloudflare Pages static landing + `support@howdi.in` mail. **Preserve; do not flip nameservers; keep MX/SPF/DMARC/DKIM.**
- `https://beta.howdi.in` — serve `apps/customer/dist`. Put Cloudflare Access (or equivalent) on the custom hostname **and** any Pages/preview aliases.
- `https://admin.howdi.in` — serve `apps/admin/dist`, separately enforced authorization.
- API — Codex Main records the real endpoint after inspecting Worker/Pages topology. Admin `live.js` and Customer calls use `/api/...`; host must reverse-proxy `/api/*` to the backend with secure CORS/cookie/session scope. The current dark-heart Worker `/api/health` is coming-soon HTML, not a live API.

## Backend runtime
- Node CommonJS + PostgreSQL (`pg`); backend needs a reachable DB to open its port.
- Use a restricted runtime DB role (no privileged DDL at runtime).
- Migrations: apply through `0033` only. **Do NOT run `0036` (disputed collision); `0034`/`0035` are occupied on the Codex lane.** Migration ownership = Codex Main.

## Safety gates (blocking)
- Keep `MONEY_DISABLED` posture: leave `HOWDI_ADMIN_MONEY_ENABLED` unset.
- **No real founder/customer data until CW2 passes mounted H3/H4.** Synthetic seed data first.
- Keep privileged Admin routes closed until RBAC/authorization gates pass.
- Secrets only in the platform secret manager; never in Drive/Git.

## Smoke checks after deploy (Codex Main)
1. `https://beta.howdi.in` loads Customer shell; six pillars + Spark center + logo-Home present.
2. Access gate challenges unauthenticated visitors on hostname AND aliases.
3. `https://admin.howdi.in` loads; unauthenticated admin API calls are refused.
4. `/api/*` reaches the backend over HTTPS with correct CORS/cookies.
5. Money-flagged actions return `MONEY_DISABLED`.
