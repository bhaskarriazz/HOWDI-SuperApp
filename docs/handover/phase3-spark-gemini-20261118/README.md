# Phase 3 — Spark Gemini text implementation

Task: HOWDI-PHASE-3-20261117. Owner: CW2. Date: 18 November 2026 (Asia/Kolkata).
Base: `64cad0bc52ed01650e5df7885b0c8a4d3b136035` on `q004/complete-move-integration`.
Delivery branch: `cw2/phase3-spark-gemini-20261118`.

The founder explicitly resumed implementation after the initial audit/tracker-only turn. This batch supplies executable code, not a proposal. It is an isolated integration candidate for the existing backend owner; it is not merged, deployed or activated.

## Implemented behavior

- Gemini official REST streaming adapter, wired into the existing authenticated Spark gateway and existing conversation/message/usage persistence. Default mock behavior is preserved.
- Explicit opt-in and server-only credential/model configuration. Unknown providers or incomplete configuration fail with 503 before quota reservation, message writes or network calls. No automatic retry or silent mock fallback after a real-provider error.
- Fixed Google host, API key in a request header (never URL), redirects rejected, bounded history/output/wire bytes, bounded token budget, 30-second default deadline, proper UTF-8/CRLF streaming parsing, cancellation and upstream abort, sanitized provider errors. Reasoning/thought parts are not displayed.
- Model calls contain role/text only, not bearer tokens, internal account identifiers or conversation database IDs. Existing authenticated ownership checks run before generation and history reads.
- Existing SP02 chat reports mock versus AI answers using backend metadata. Existing mock history retains its own test label after switching providers. Explicit cancelled events finish the pending bubble. A session-keyed chat clears messages, drafts and pending UI on account switch/logout.
- No changes to `backend/server.js`, shared shell, payment paths, schema, migrations or dependency manifests. No real money operation. No redesign or new visual composition: the existing banner/badge/quota wording reflects the selected provider. Current founder resume instruction authorizes this bounded behavior change.

## Configuration for an authorized operator

Configuration below describes activation after code review/integration and provider authorization. This task did not set any real credentials or enable a deployed service.

```text
SPARK_PROVIDER=gemini
SPARK_GEMINI_ENABLED=true
SPARK_GEMINI_MODEL=<verified available Gemini model ID>
GEMINI_API_KEY=<server-only secret from approved provider setup>
```

Model IDs must match `gemini-[a-z0-9.-]+`; do not put URLs or paths here. Restart after configuration changes. Optional `SPARK_GEMINI_TIMEOUT_MS` is 100–60000 (default 30000); `SPARK_GEMINI_MAX_OUTPUT_TOKENS` is 1–2048 (default 1024). Existing daily message quota and per-minute limits still apply. `available`/`real_ai` report configured adapter capability, not a successful live connectivity check. No startup request is made. Roll back activation with `SPARK_PROVIDER=mock` and restart; stored messages keep their individual mock/provider flags.

## Executed validation

- Provider/configuration/failure tests: **17/17 PASS**. Covers required gates, no request before opt-in, fixed host, no internal fields in payload, split UTF-8 and CRLF frames, history/token bounds, thought omission, malformed/truncated/blocked/tool/empty/oversized replies, network/HTTP errors, timeout, cancellation and reader cleanup.
- Existing Wave 1 contract regressions: **6/6 PASS**, including mock-only default and unknown-provider fail-closed behavior.
- HTTP + PostgreSQL: **8 subcases PASS** (9 Node test nodes including suite). Actual Node HTTP server and actual PostgreSQL 16 in a fresh disposable local Docker container. Covers unauthenticated/suspended rejection, status, create/send/persist, cross-account read/send/delete/cancel denial, SSE persistence, sanitized upstream failure, stalled upstream cancellation/partial readback, retry and quota accounting. The bearer resolver and Gemini transport are deliberately synthetic. This does not prove native HOWDI login or a real Google request.
- Existing customer chat/lifecycle tests: **12/12 PASS**.
- Actual ZenHost/SP02 Chromium browser fixture: **390 / 768 / 1280 / 1440 px PASS** for AI/mock labels, cancelled-event completion, populated-account switch/logout clearing, no page errors, and document/control horizontal fit. Eight PNGs and `browser-results.json` are included. Provider responses are intercepted fixtures, not live Gemini output.
- Customer production build: **PASS**, with existing large-chunk warning. Syntax checks for both backend modules and `git diff --check`: **PASS**.

Reproduce provider and regression tests:

```sh
node --test backend/tests/spark-gemini-provider.test.cjs backend/tests/wave1-contract-closure.test.cjs
node --test apps/customer/tests/spark-screens-lifecycle.test.mjs apps/customer/tests/zen-spark-chat.test.mjs
npm run build --prefix apps/customer --workspaces=false
```

For PostgreSQL integration, provide `PHASE3_PG_URL` for an explicitly disposable loopback PostgreSQL database whose name begins `howdi_cw2_`, then run `node --test backend/tests/spark-gemini-pg.test.cjs`. That test writes synthetic Spark rows into that dedicated database; never aim it at an existing preview/production database. Without the variable it is skipped, not passed. Use a fresh container/database for each run.

For browser checks, install the existing customer build dependencies plus Playwright in a test environment, set optional `PLAYWRIGHT_MODULE`/`CHROMIUM_PATH` and `SPARK_EVIDENCE_DIR`, and run `node apps/customer/tests/spark-gemini-chat.browser.mjs`.

## Remaining scope and acceptance limits

Gemini credentials/model availability, provider terms/cost approval and an actual provider response remain unverified. Text chat is implemented; image/video/audio inputs, uploads, voice, citations, search and tool actions are not implemented by this batch. Move maps and sandbox checkout remain separate Phase 3 work items. Existing preview/canonical code is not replaced. Existing process-local gateway concurrency limits remain; this batch does not claim multi-instance locking or native hosted authentication acceptance. Full product completion is not asserted.

MONEY_DISABLED=true, migration 0036 HOLD, existing database custody and deployment gates remain. No existing DB was modified. No live provider call, spend, public deployment, or source merge was performed.
