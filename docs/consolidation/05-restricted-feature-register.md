# 5. Restricted-feature register

Features that must not be activated by Claude Main without the named approval. "Enforced by" says what stops it in code today; "gap" says where the code alone does not stop it.

| Feature | Blocker type | Enforced by (code) | Gap / note | Register |
|---|---|---|---|---|
| Push, merge, deploy, preview hosting, DNS, hosting purchase | Founder | process (local commits only) | — | — |
| Live payment capture, wallet transfers, refunds, payouts, payroll, settlement, tax | Founder + legal + provider | S3 closure gate (`/api/orders/**`, Vibes checkout), `MONEY_DISABLED` (admin writes), `PAYMENTS_OFF`, `/api/v8/hpay/**` 503, sandbox ledgers on `*_preview` DBs, `SERVER_PRICING_REQUIRED` 409 | **Legacy Learn Razorpay path is env-gated only** (DEP-011); `/api/wallet/credit` self-credit on internal ledger (DEP-012); five separate switches, no single kill-switch (DEP-072) | DEP-011, 012, 072 |
| Paid AI provider, voice, vision, web search, SmartView, Spark actions | Founder + provider + privacy | `SPARK_PROVIDER !== 'mock'` → 503; SP03/SP04 preview-only; API reports features false | — | DEP-066 |
| Account deletion execution, data export release | Founder + legal (retention policy) | `v8-customer-gate` `ME_FEATURE_DISABLED`; no executor exists | soft-delete ≠ erasure must stay explicit in UI copy | DEP-020 |
| Memorialisation, deceased reports, minors/guardian lifecycle, adulthood transitions | Founder + legal | no code paths (SCREEN ONLY) | — | DEP-071 |
| Sports under-18 participation | Founder + legal | adult confirmation required (`sports-v8.cjs`) | — | DEP-063 |
| Public website publishing, domains | Founder | drafts only (`org-website.cjs`); no publish route | — | DEP-069 |
| Public discovery (orgs, hospitality, events, sports admin) | Founder (directory/consent policy) | code-only lookup; opt-in flags | — | DEP-031 |
| Regulated pharmacy: prescriptions, dispensing, patient records | Legal + professional | MED004–010/012 UNAVAILABLE; no routes | — | DEP-070 |
| Move SOS, live location, calls, trip sharing, tips, payouts | Founder + contracts | not implemented; payout/tip writes to sandbox ledger only | — | DEP-067 |
| Works wages, payouts | Founder + financial | sandbox wallet (`*_preview`) | — | DEP-055 |
| Creator payouts, commissions, paid tickets, paid courses | Founder + accounting | payout *requests* are rows; Learn paid enrol 503; no ticketing | — | DEP-064, 073 |
| Public creator media / unverified rights | Founder publication policy | media private by default; rights `unknown` never shown as verified | — | DEP-064 |
| Agriculture scheme records as official guidance | Founder data owner | schemes table may stay empty; read-only | — | DEP-065 |
| Cashier PIN, POS offline queue | Contract pending | POS002/POS012 UNAVAILABLE | — | DEP-059 |
| Unrestricted staff impersonation / unapproved personal-data access | Founder + privacy | support access is consent-based, time-limited, audited; money admin writes refused | legacy shared admin token still accepted on legacy routes until `HOWDI_ADMIN_REQUIRE_STAFF` cut-over | DEP-033 |
| Git history rewrite (purging test uploads) | Founder (requires force-push) | — | files remain in history | DEP-004 |
| Adopting `codex/phase2` auth/identity branch | Founder decision | not merged | unrelated history; port, don't merge | DEP-001 |
| Codex/Cursor task assignment | Founder | process | — | — |
