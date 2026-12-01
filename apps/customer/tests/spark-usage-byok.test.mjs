import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  formatSparkReset,
  formatTokenCount,
  normalizeSparkQuota,
  normalizeSparkStatus,
  normalizeTokenUsageReport,
  tokenThresholdState,
} from "../src/v8/zen/spark/sparkUsage.mjs";
import {
  CONNECTED_AI_PHASE as PHASE,
  connectedAiPhaseLabel,
  connectedAiReducer,
  createSparkConnectedAiClient,
  initialConnectedAiState,
  isByokEligible,
} from "../src/v8/zen/spark/sparkConnectedAi.mjs";
import { loadModule } from "./lib/load-jsx.mjs";

const statusFixture = (overrides = {}) => ({
  status: "success",
  provider: "mock",
  available: true,
  real_ai: false,
  mock: true,
  quota: { daily_limit: 30, used: 7, remaining: 23, resets_at: "2026-12-01T18:30:00.000Z" },
  features: { streaming: true, cancel: true },
  ...overrides,
});

test("current status response uses the actual configurable message quota, not a 20-credit wallet", () => {
  const normalized = normalizeSparkStatus(statusFixture());
  assert.equal(normalized.engine.mode, "mock");
  assert.equal(normalized.engine.label, "HOWDI Built-In · Mock provider (test output)");
  assert.deepEqual(normalized.quota, {
    unit: "messages", dailyLimit: 30, used: 7, remaining: 23,
    resetAt: "2026-12-01T18:30:00.000Z", usedPercent: 23,
  });
  assert.equal(normalizeSparkStatus(statusFixture({ quota: { daily_limit: 47, used: 46, remaining: 1, resets_at: "2026-12-02T18:30:00Z" } })).quota.dailyLimit, 47);
  assert.equal(JSON.stringify(normalized).includes("credits"), false);
});

test("provider mode distinguishes mock, server-managed provider, unavailable and unconfirmed", () => {
  assert.equal(normalizeSparkStatus(statusFixture({ provider: "gemini", real_ai: true, mock: false })).engine.label, "Server-managed provider · Gemini");
  assert.equal(normalizeSparkStatus(statusFixture({ provider: "unavailable", available: false, real_ai: false, mock: true })).engine.mode, "unavailable");
  assert.equal(normalizeSparkStatus(statusFixture({ real_ai: false, mock: false })).engine.mode, "unconfirmed");
  assert.equal(normalizeSparkStatus({ status: "error" }), null);
});

test("quota summary fails closed for malformed counts, inconsistent totals or reset times", () => {
  assert.equal(normalizeSparkQuota({ daily_limit: 30, used: 4, remaining: 25, resets_at: "2026-12-01T18:30:00Z" }), null);
  assert.equal(normalizeSparkQuota({ daily_limit: 30, used: 4, remaining: 26, resets_at: "not-a-date" }), null);
  assert.equal(normalizeSparkQuota({ daily_limit: -1, used: 4, remaining: 0, resets_at: "2026-12-01T18:30:00Z" }), null);
  assert.equal(normalizeSparkQuota({ daily_limit: 30, used: 0, remaining: "30", resets_at: "2026-12-01T18:30:00Z" }), null);
});

test("reset display follows the server instant for both current IST and proposed UTC cutovers", () => {
  assert.match(formatSparkReset("2026-12-01T18:30:00.000Z"), /2 Dec 2026, 12:00 am IST/);
  assert.match(formatSparkReset("2026-12-02T00:00:00.000Z"), /2 Dec 2026, 5:30 am IST/);
  assert.equal(formatSparkReset("invalid"), "Reset time unavailable");
});

test("weighted-credit display appears only in an explicit synthetic meter fixture", async () => {
  const { SparkQuotaMeter } = await loadModule("./src/v8/zen/spark/SparkUsage.jsx");
  const current = renderToStaticMarkup(React.createElement(SparkQuotaMeter, { quota: normalizeSparkStatus(statusFixture()).quota }));
  assert.match(current, /30 messages/);
  assert.doesNotMatch(current, /20 weighted credits/);

  const explicitlySynthetic = renderToStaticMarkup(React.createElement(SparkQuotaMeter, {
    quota: { dailyLimit: 20, used: 4, remaining: 16 },
    unitLabel: "weighted credits",
    fixtureLabel: "SYNTHETIC FIXTURE EVIDENCE",
  }));
  assert.match(explicitlySynthetic, /SYNTHETIC FIXTURE EVIDENCE/);
  assert.match(explicitlySynthetic, /20 weighted credits/);
});

test("token meter never fabricates missing values or calculates an unreported total", () => {
  assert.equal(normalizeTokenUsageReport(null), null);
  assert.equal(normalizeTokenUsageReport({ available: false, session: { input: 0, output: 0, totalReported: 0 } }), null);
  const partial = normalizeTokenUsageReport({ available: true, session: { input: 120, output: 55 } });
  assert.equal(partial.session.input, 120);
  assert.equal(partial.session.output, 55);
  assert.equal(partial.session.totalReported, null);
  assert.equal(formatTokenCount(partial.session.totalReported), "Usage unavailable");
  assert.equal(tokenThresholdState(partial.monthly?.totalReported, "1000"), "unavailable");
});

test("in-memory token threshold reports warning and reached states without claiming enforcement", () => {
  assert.equal(tokenThresholdState(700, "1000"), "below");
  assert.equal(tokenThresholdState(800, "1000"), "warning");
  assert.equal(tokenThresholdState(1000, "1000"), "reached");
  assert.equal(tokenThresholdState(1001, "1000"), "reached");
  assert.equal(tokenThresholdState(10, "0"), "unavailable");
});

test("BYOK eligibility fails closed for minors, unknown age, School Student and missing consent", () => {
  assert.equal(isByokEligible({ ageVerified: false, adult: false, serverEligible: true, billingConsent: true }), false);
  assert.equal(isByokEligible({ ageVerified: false, adult: false, serverEligible: false, billingConsent: false }), false);
  assert.equal(isByokEligible({ ageVerified: true, adult: true, schoolStudent: true, serverEligible: true, billingConsent: true }), false);
  assert.equal(isByokEligible({ ageVerified: true, adult: true, serverEligible: true, billingConsent: false }), false);
  assert.equal(isByokEligible({ ageVerified: true, adult: true, serverEligible: true, billingConsent: true }), true);
});

test("BYOK reducer requires capability, eligibility, consent and server acknowledgment", () => {
  let state = initialConnectedAiState();
  assert.equal(state.phase, PHASE.BUILT_IN);
  state = connectedAiReducer(state, { type: "CAPABILITY_UNAVAILABLE" });
  assert.equal(state.phase, PHASE.BACKEND_UNAVAILABLE);
  assert.equal(connectedAiPhaseLabel(state.phase), "Backend capability unavailable");

  state = connectedAiReducer(state, { type: "CAPABILITY_CONFIRMED_DISCONNECTED", serverConfirmed: false });
  assert.equal(state.phase, PHASE.BACKEND_UNAVAILABLE);
  state = connectedAiReducer(state, { type: "CAPABILITY_CONFIRMED_DISCONNECTED", serverConfirmed: true });
  assert.equal(state.phase, PHASE.NOT_CONNECTED);
  state = connectedAiReducer(state, { type: "VERIFY_START", capabilityAvailable: true, serverEligible: false, billingConsent: true });
  assert.equal(state.phase, PHASE.BACKEND_UNAVAILABLE);
  state = connectedAiReducer(state, { type: "CAPABILITY_CONFIRMED_DISCONNECTED", serverConfirmed: true });
  state = connectedAiReducer(state, { type: "VERIFY_START", capabilityAvailable: true, serverEligible: true, billingConsent: true });
  assert.equal(state.phase, PHASE.VERIFYING);
  state = connectedAiReducer(state, { type: "VERIFY_SUCCEEDED", serverConfirmed: false, provider: "OpenAI", maskedHint: "••••1234" });
  assert.equal(state.phase, PHASE.VERIFYING);
  state = connectedAiReducer(state, { type: "VERIFY_SUCCEEDED", serverConfirmed: true, provider: "OpenAI", maskedHint: "••••1234", apiKey: "sk-sensitive" });
  assert.equal(state.phase, PHASE.CONNECTED);
  assert.deepEqual(state, { phase: PHASE.CONNECTED, provider: "OpenAI", maskedHint: "••••1234", previousPhase: null });

  state = connectedAiReducer(state, { type: "SWITCH_START", serverEligible: true, billingConsent: true });
  assert.equal(state.phase, PHASE.SWITCHING_PROVIDER);
  state = connectedAiReducer(state, { type: "SWITCH_SUCCEEDED", serverConfirmed: true, provider: "Anthropic", maskedHint: "••••9876" });
  assert.equal(state.phase, PHASE.ACTIVE_PROVIDER);
  state = connectedAiReducer(state, { type: "DISCONNECT_START", serverEligible: true });
  assert.equal(state.phase, PHASE.DISCONNECTING);
  state = connectedAiReducer(state, { type: "DISCONNECT_SUCCEEDED", serverConfirmed: true });
  assert.equal(state.phase, PHASE.NOT_CONNECTED);

  state = connectedAiReducer(state, { type: "VERIFY_START", capabilityAvailable: true, serverEligible: true, billingConsent: true });
  state = connectedAiReducer(state, { type: "VERIFY_FAILED" });
  assert.equal(state.phase, PHASE.VERIFICATION_FAILED);
  state = connectedAiReducer(state, { type: "USAGE_UNAVAILABLE" });
  assert.equal(state.phase, PHASE.USAGE_UNAVAILABLE);
  state = connectedAiReducer(state, { type: "USAGE_AVAILABLE" });
  assert.equal(state.phase, PHASE.VERIFICATION_FAILED);
});

test("production BYOK adapter makes no request and accepts no key argument", async () => {
  const client = createSparkConnectedAiClient();
  assert.equal((await client.getConnectionState()).phase, PHASE.BACKEND_UNAVAILABLE);
  assert.equal(await client.getUsage(), null);
  assert.equal(client.verify.length, 0);
  await assert.rejects(client.verify(), { code: "BACKEND_CAPABILITY_UNAVAILABLE" });
  await assert.rejects(client.activate(), { code: "BACKEND_CAPABILITY_UNAVAILABLE" });
  await assert.rejects(client.disconnect(), { code: "BACKEND_CAPABILITY_UNAVAILABLE" });
  const source = await fs.readFile(new URL("../src/v8/zen/spark/sparkConnectedAi.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|console\.(log|info|warn|error)|fetch\s*\(/);
});

test("SP11, SmartView and canonical pillar navigation remain present", async () => {
  const root = new URL("../src/v8/zen/spark/", import.meta.url);
  const zenSource = await fs.readFile(new URL("ZenSpark.jsx", root), "utf8");
  const chatSource = await fs.readFile(new URL("sparkChat.mjs", root), "utf8");
  assert.match(zenSource, /SP11/);
  assert.match(zenSource, /SCREENS as SMARTVIEW/);
  assert.match(chatSource, /Connect[\s\S]*Shop[\s\S]*Spark[\s\S]*Move[\s\S]*Work[\s\S]*Learn/);
  const studio = await loadModule("./src/v8/zen/spark/SparkShopStudio.jsx");
  const smartview = await loadModule("./src/v8/zen/spark/smartview/index.js");
  assert.equal(typeof studio.SP11, "function");
  assert.ok(smartview.SCREENS.SV01);
  assert.ok(smartview.SCREENS.SV05);
  const siteStudio = await fs.readFile(new URL("../src/v8/zen/site-studio/SiteStudio.jsx", import.meta.url), "utf8");
  const vendorStore = await fs.readFile(new URL("../src/v8/zen/roles/ZenBizB.jsx", import.meta.url), "utf8");
  assert.match(siteStudio, /export const WEB003/);
  assert.match(siteStudio, /export const WEB008/);
  assert.match(siteStudio, /Generic preview · not published/);
  assert.match(vendorStore, /go\("BZ06"\)/);
  assert.match(vendorStore, /go\("WEB003"/);
});
