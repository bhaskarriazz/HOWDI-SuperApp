# Q-012 frontend verification evidence (Claude Code, 7 Nov 2026)
Tree under test: `86a17a74602c4031899db81f5e75bdcca18f5ff4` (customer app). No product file changed on this branch; docs and evidence only.
Suites: existing repository suites, run unchanged, APIs mocked by the suites themselves. See `docs/handover/HOWDI-FRONTEND-COVERAGE-MATRIX-20261107.md` §10.
Files: `customer-build.log`, `customer-unit.log`, `zen-work.browser.log`, `howdi-learn-v8.browser.log`, `zen-states-390.log`, `zen-learn-l03-{390,768,1280,1440}.log`, `shots-work/`.

## Batch 2 (7 Nov 2026, test-only) — see `BATCH2-EVIDENCE.md`
New suites `apps/customer/tests/zen-{worker,move,school}-journey.browser.mjs` on the shared `zen-journey.harness.mjs`. Results at 390/768/1280/1440: worker 30/30 ×4, Move 36/36 ×4, School 74/74, 74/74, 78/78, 78/78 (CAD1 desktop only at ≥1280). Logs `evidence/b2/*.log`, screenshots `evidence/b2/shots-*/`. Organisation plan: `docs/handover/HOWDI-ORG-VERIFICATION-PLAN-20261107.md`.
