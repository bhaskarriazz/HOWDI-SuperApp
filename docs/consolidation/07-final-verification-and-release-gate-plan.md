# 7. Final verification and release-gate plan (Wave E — runs only when the founder authorises)

## 7.1 Test evidence on HEAD `11b1f46` (22 Oct 2026)
Source: `recon/tests.md` (raw logs in `recon/logs/`).

| Group | Result |
|---|---|
| Real-PostgreSQL suites (34 runners) | ALL PASS — org-pg 01–25, school-pg run + 01–09, works-worker-me 19, works-booking-auth 24, works-privacy 91, works-reschedule 70, worker-pg 192, rides-driver 50, spark-gateway 72, hpay-pg 76, k5a 131, k5b 205, k5e 490 (+328-route leak crawl, no leaks), stage2b 56, v8-customer-pg 762, zen-activity 142, active-days 31, today-prefs 88, verified-skills 42, customer-safety 40, customer-bridge 95, connect-messaging 73, creator-insights 14, adm-actor 25, adm-authz 78, adm-recovery 55, adm-routes 48, adm-services 112, adm-staff 62, adm-support-access 42, admin-moderation 55, adm-s0 68, integration-prep 25+32, s3-closure-gate 6 stages, shop-s3-closure 14, learn-e2e 74+31 (API parts) |
| Expected failures | shop-s2-pg 148/179 (pre-closure baseline per S3-CLOSURE-POLICY.md); org-pg/server/actual-server 0/9 (stale fixture) |
| Hermetic suites failing for harness staleness (not server regressions) | connect-k3 100/109, security-batch1 11/12, connect-k5e-audit 12/14, k5a-home 11/12, shop-s1-catalogue 45/47, shop-s2-product-actions 25/26, works-worker-hardening 0/1 |
| Customer unit suites | 160 pass, 0 fail, 3 skipped (esbuild) |
| Skipped (need DIST + Playwright) | 10 backend browser suites, 12 customer `.browser.mjs`, learn-e2e/02, school-pg/e2e |
| Build | customer `vite build` passes (Batch 26) |

## 7.2 Release gates (all must be green; order matters)

| # | Gate | What runs | Pass criterion | Blocked by today |
|---|---|---|---|---|
| G1 | Clean checkout + migrations | fresh DB, `bootstrap` + 0001–00NN up, then down, then up | no errors; RLS policies present on every `howdi_org.*` table (org-pg 01 pattern) | — |
| G2 | Full automated regression | every suite in `recon/tests.md` A1–A3 + customer units | 0 unexpected failures; stale harnesses repaired or retired first (DEP-074) | DEP-074, DEP-052 |
| G3 | Browser end-to-end | build DIST; run the 22 Playwright suites + school/learn e2e | all pass | DIST + Playwright environment |
| G4 | Tenant and role isolation | org-pg 02/03 + k5e leak crawl + a new cross-tenant fuzz over all MODS prefixes with two tenants and every capability bundle | zero cross-tenant rows, zero 200s for unauthorised capability | — |
| G5 | Authentication / security review | account_status enforcement (DEP-010), session revocation, admin shared-token cut-over (DEP-033), negative guest-GET audit (DEP-013), secret scan of tree + history (DEP-004), dependency audit | all DEP-01x closed; no secrets | DEP-010/011/012/013/014/004 |
| G6 | Money-off proof | single test that every provider-shaped route (Razorpay, payment adapter, hpay webhooks, wallet credit, payouts) answers 4xx/503 with provider env unset AND set to dummy values | all refuse | DEP-011, DEP-012, DEP-072 (single switch) |
| G7 | Accessibility | axe run over each LIVE/PROPOSAL-LIVE screen via SSR + browser | no critical violations | DIST |
| G8 | Responsive visual comparison | screenshot matrix (phone/tablet/desktop, light/dark) for the 519 screens; founder acceptance recorded in ledger 04 | founder sign-off per screen | founder time |
| G9 | Performance / load | k6 or autocannon on top 20 routes with realistic tenants | p95 within founder-set budgets | budgets undefined |
| G10 | Provider sandbox tests | only adapters the founder authorised; sandbox credentials from a secret store | adapter conformance green, live mode still refused | Wave C/D approvals |
| G11 | Release readiness review | evidence package: SHA, gates G1–G10 outputs, open register items with owners | founder decision | — |

## 7.3 What this plan deliberately does not do
- It does not authorise any push, merge, deployment or provider activation; G10 runs only against sandboxes the founder has approved.
- It does not treat a functional screen as visually approved; G8 is the acceptance step for the 180 PROPOSAL-LIVE screens.
- It does not claim "all features complete": the register (02) lists 55 open dependencies, 9 of them approval-blocked.
