// Focused tests for the customer bridge client (Batch 7): error mapping, payload building, privacy of report targets, plan shaping.
//   node --test apps/customer/tests/zen-bridge-client.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const spark = path.join(here, "../src/v8/zen/spark");
const B = await import(pathToFileURL(path.join(spark, "bridge/bridgeClient.mjs")).href);

test("describeError maps statuses to renderable kinds", () => {
  assert.equal(B.describeError({ status: 401 }).kind, "signin");
  assert.equal(B.describeError({ status: 403, message: "no" }).kind, "denied");
  assert.equal(B.describeError({ status: 404 }).kind, "missing");
  assert.equal(B.describeError({ status: 429 }).kind, "limit");
  assert.equal(B.describeError({ status: 400, message: "bad" }).message, "bad");
  assert.deepEqual([B.describeError({ status: 409, body: { existing: "BST-2001" } }).kind, B.describeError({ status: 409, body: { existing: "BST-2001" } }).existing], ["duplicate", "BST-2001"]);
  assert.equal(B.describeError({ offlineBeforeSend: true, message: "Offline" }).kind, "unavailable");
  assert.equal(B.describeError(new TypeError("Failed to fetch")).kind, "unavailable");
  assert.equal(B.describeError({ status: 500 }).kind, "error");
});

test("buildBoostPayload: only what the API takes, no ids, no links, no price", () => {
  const draft = { kind: "post", post: { id: "uuid-secret", vibe_code: "VB-12", caption: "Warm blankets https://shop.example/x www.evil.example" }, goal: "reach", mode: "custom", locs: ["Warangal"], radius: 15, ageMin: 18, ageMax: 45, interests: ["Handmade"], days: 7, storeGoal: "visits" };
  const p = B.buildBoostPayload(draft, "Asha");
  assert.equal(p.type, "Vibe"); assert.equal(p.target, "VB-12");
  assert.ok(!/https?:|www\./i.test(p.name + p.headline), "links stripped");
  assert.ok(!JSON.stringify(p).includes("uuid-secret"), "internal id never sent");
  assert.ok(!("price" in p) && !("budget" in p) && !("user_id" in p));
  assert.deepEqual(p.preferences.locations, ["Warangal"]);
  const s = B.buildBoostPayload({ ...draft, kind: "store" }, "Asha");
  assert.equal(s.type, "Store"); assert.ok(!("target" in s));
  assert.equal(B.buildBoostPayload({ ...draft, post: { vibe_code: "VB-1", caption: "" } }, "A").name, "My Vibe");
});

test("canSubmitBoost: samples and unpublished posts cannot be submitted", () => {
  assert.equal(B.canSubmitBoost({ kind: "post", post: { sample: true } }), false);
  assert.equal(B.canSubmitBoost({ kind: "post", post: null }), false);
  assert.equal(B.canSubmitBoost({ kind: "post", post: { vibe_code: "VB-1" } }), true);
  assert.equal(B.canSubmitBoost({ kind: "store", post: null }), true);
});

test("status pills: approved is never shown as live/running", () => {
  assert.equal(B.BOOST_PILL.approved[0], "Approved — Not Active");
  for (const [label] of Object.values(B.BOOST_PILL)) assert.ok(!/live|running|active now/i.test(label.replace("Not Active", "")), label);
  assert.equal(B.boostGroup({ status: "pending" }), "review"); assert.equal(B.boostGroup({ status: "changes_requested" }), "review");
  assert.equal(B.boostGroup({ status: "approved" }), "approved"); assert.equal(B.boostGroup({ status: "rejected" }), "finished");
});

test("reportTarget sends only the origin and refuses private/official/non-web", () => {
  const r = B.reportTarget("http://Evil-Jobs.site/apply?token=SECRET&phone=999#frag");
  assert.deepEqual([r.ok, r.origin, r.host], [true, "https://evil-jobs.site", "evil-jobs.site"]);
  assert.ok(!JSON.stringify(r).includes("SECRET"));
  for (const bad of ["", "javascript:alert(1)", "ftp://x.example.org", "http://192.168.1.4/", "localhost:3000", "router.local", "not a url", "https://howdi.in/help", "https://pay.howdi.in/"]) assert.equal(B.reportTarget(bad).ok, false, bad);
  assert.equal(B.reportTarget("scam-site.example.org").ok, true);
});

test("planRows: shapes only the canonical informational catalog; purchase and access remain disabled", () => {
  const data = { billing_available: false, organisation_access: false, plans: [
    { plan_code: "HOWDI_MEMBER", name: "HOWDI Member", price: 0, catalog_status: "AVAILABLE", purchase_enabled: false, benefits: ["Member profile badge"] },
    { plan_code: "HOWDI_PLUS", name: "HOWDI Plus", price: null, catalog_status: "PRICING_NOT_FINAL", purchase_enabled: false, benefits: ["Member profile badge", "Enhanced member benefits"] },
    { plan_code: "HOWDI_PREMIUM", name: "HOWDI Premium", price: null, catalog_status: "PRICING_NOT_FINAL", purchase_enabled: false, benefits: ["Premium member benefits"] },
  ] };
  const v = B.planRows(data);
  assert.deepEqual(v.plans.map((p) => p.slug), ["HOWDI_MEMBER", "HOWDI_PLUS", "HOWDI_PREMIUM"]);
  assert.deepEqual(v.plans.map((p) => p.price), ["Included", "Pricing not finalized", "Pricing not finalized"]);
  assert.equal(v.billingAvailable, false);
  assert.equal(v.organisationAccess, false);
  assert.deepEqual(v.rows.find((row) => row.label === "Member profile badge").cells.map((c) => c.text), ["Listed benefit", "Listed benefit", "Not listed"]);
  assert.deepEqual(v.rows.find((row) => row.label === "Member profile badge").cells.map((c) => c.on), [true, true, false]);
  assert.ok(v.plans.every((plan) => !plan.purchaseEnabled));
  assert.ok(!v.plans.some((plan) => ["free", "plus", "pro", "org"].includes(plan.slug)));
});

test("plan discovery uses the canonical membership API", async () => {
  const paths = [];
  await B.plansApi(async (url) => { paths.push(url); return { plans: [] }; }).get();
  assert.deepEqual(paths, ["/api/memberships/plans"]);
});

test("scope guards: network only in the bridge client; no payment/entitlement/enforcement code; SmartView stays network-free", () => {
  const read = (f) => fs.readFileSync(path.join(spark, f), "utf8");
  const parts = read("bridge/BridgeParts.jsx"), client = read("bridge/bridgeClient.mjs"), sv = read("smartview/SmartView.jsx"), boost = read("BoostScreens.jsx");
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(parts + sv + boost), "components use ctx.api only");
  assert.ok(!/fetch\(|XMLHttpRequest/.test(client));
  assert.ok(!/ctx\.api\(/.test(sv), "SmartView.jsx itself makes no calls; the report sheet does, on an explicit tap");
  for (const f of [parts, client, boost]) assert.ok(!/\/api\/hpay|\/api\/subscription\/(subscribe|checkout|upgrade)|payment_intent|checkout\(|razorpay|\/enforce/i.test(f), "no payment/billing/enforcement endpoints");
  assert.ok(/Price to be announced/.test(boost) && !/₹\s?\d/.test(boost.replace(/₹0/g, "")), "no invented prices in Boost");
  assert.ok(!/Preview — boosts can't be submitted/.test(boost), "old fake-submit message removed");
});
