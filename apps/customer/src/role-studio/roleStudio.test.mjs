import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_ATLAS, filterRoleAtlas, isCanonicalPersona } from "./roleAtlas.mjs";
import { createFounderDemoStore, createFounderFixtureApi, founderDemoPolicy } from "./fixtureApi.mjs";
import { JOURNEYS, advanceJourney, journeyStatus } from "./journeys.mjs";
import { F1_FINANCE_SCENARIO, F1_PRODUCTS, makeSyntheticVendorOrders, summarizeOrderStatuses, rupeesFromPaise } from "./commerceDemo.mjs";

test("role atlas keeps local gallery keys distinct from canonical personas", () => {
  const keys = ROLE_ATLAS.map((r) => r.studioId);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(ROLE_ATLAS.some((r) => r.studioId === "student" && r.persona === "STUDENT"));
  assert.ok(ROLE_ATLAS.some((r) => r.studioId === "grocery" && r.scope.includes("not a new login role")));
  assert.ok(ROLE_ATLAS.some((r) => r.studioId === "platform-support" && r.mount === "blocked"));
  assert.equal(isCanonicalPersona({ persona: "STUDENT" }), true);
  assert.equal(isCanonicalPersona({ persona: "GROCERY_OPERATOR" }), false);
});

test("atlas search and group filters return only matching entries", () => {
  assert.deepEqual(filterRoleAtlas("learner", "All").map((r) => r.studioId), ["student"]);
  assert.ok(filterRoleAtlas("grocery", "Shop business").some((r) => r.studioId === "grocery"));
  assert.equal(filterRoleAtlas("nothing-matches", "All").length, 0);
});

test("fictional fixture API permits allowlisted reads only and never dispatches writes", async () => {
  const calls = [];
  const api = createFounderFixtureApi({ demoRole: "student", onCall: (call) => calls.push(call) });
  const spaces = await api("/api/v8/org/spaces");
  assert.equal(spaces.spaces[0].code, "SYNTH-SCHOOL");
  assert.equal((await api("/api/v8/school/me/today")).student.admission_no, "SYNTH-STU-001");
  await assert.rejects(api("/api/vendor/orders", { method: "POST", body: "{}" }), (e) => e.code === "DEMO_READ_ONLY" && e.requestAttempted === false);
  await assert.rejects(api("/api/example/not-allowlisted"), (e) => e.code === "DEMO_API_UNAVAILABLE" && e.status === 503);
  assert.equal(calls.some((c) => c.method === "POST"), true); // rejected before dispatch inside the adapter
  assert.equal(founderDemoPolicy.networkFetch, false);
  assert.equal(founderDemoPolicy.money.includes("No checkout"), true);
});

test("School rehearsal actions are role-scoped, observable in memory and never backend-persisted", async () => {
  const store = createFounderDemoStore();
  const principal = createFounderFixtureApi({ demoRole: "school-admin", store });
  const teacher = createFounderFixtureApi({ demoRole: "school-teacher", store });
  const student = createFounderFixtureApi({ demoRole: "student", store });
  const guardian = createFounderFixtureApi({ demoRole: "guardian", store });

  assert.equal((await principal("/api/v8/school/overview")).students, 128);
  assert.ok((await student("/api/v8/school/me/today")).homework.length);
  assert.equal((await guardian("/api/v8/org/roles")).roles.length, 0);
  assert.equal((await student("/api/v8/org/roles")).roles.length, 0);
  await assert.rejects(student("/api/v8/school/overview"), e => e.code === "NOT_ALLOWED" && e.status === 403);
  await assert.rejects(teacher("/api/v8/school/me/today"), e => e.code === "NOT_ALLOWED" && e.status === 403);
  await assert.rejects(guardian("/api/v8/school/attendance"), e => e.code === "NOT_ALLOWED" && e.status === 403);

  const attendance = await teacher("/api/v8/school/attendance", { method: "POST", body: {
    class: "7", section: "B", marks: [{ student: "SYNTH-STU-001", status: "absent" }],
  } });
  assert.equal(attendance.saved, 1);
  assert.equal(attendance.savedToBackend, false);
  assert.equal((await student("/api/v8/school/me/today")).attendance.today, "absent");

  const submitted = await student("/api/v8/school/homework/HW-DEMO01/submit", { method: "POST", body: { body: "My fictional answer" } });
  assert.equal(submitted.status, "submitted");
  assert.equal(submitted.saved, false);
  assert.equal((await student("/api/v8/school/me/today")).homework[0].submission, "submitted");
  await assert.rejects(guardian("/api/v8/school/homework/HW-DEMO01/submit", { method: "POST", body: { body: "Not allowed" } }), e => e.code === "DEMO_READ_ONLY" && e.sent === false);

  await teacher("/api/v8/school/notices", { method: "POST", body: { title: "Draft notice", publish: false } });
  await assert.rejects(teacher("/api/v8/school/notices", { method: "POST", body: { title: "Publish without grant" } }), e => e.code === "DEMO_READ_ONLY");
  const published = await principal("/api/v8/school/notices", { method: "POST", body: { title: "Synthetic principal notice", publish: true } });
  assert.equal(published.status, "published");
  assert.equal(published.savedToBackend, false);
  assert.ok((await student("/api/v8/school/me/today")).notices.some(n => n.title === "Synthetic principal notice"));
  await assert.rejects(student("/api/v8/school/notices?status=published"), e => e.code === "NOT_ALLOWED" && e.status === 403);

  await assert.rejects(teacher("/api/v8/school/timetable", { method: "POST", body: { slots: [] } }), e => e.code === "DEMO_READ_ONLY");
  const timetable = await principal("/api/v8/school/timetable", { method: "POST", body: { slots: [{ weekday: 3, period: 1, starts_at: "11:00", ends_at: "11:45", subject: "SCI" }] } });
  assert.equal(timetable.savedToBackend, false);
  assert.equal((await principal("/api/v8/school/timetable")).slots[0].starts_at, "11:00");
  await assert.rejects(student("/api/v8/school/timetable"), e => e.code === "NOT_ALLOWED" && e.status === 403);
  assert.match(founderDemoPolicy.writes, /in-memory demo state/);
});

test("every journey is finite, local-only and advances no further than its final step", () => {
  for (const journey of JOURNEYS) {
    assert.ok(journey.steps.length >= 4, journey.id);
    let index = 0;
    while (index < journey.steps.length - 1) index = advanceJourney(journey, index);
    assert.equal(index, journey.steps.length - 1, journey.id);
    assert.equal(advanceJourney(journey, index), index, journey.id);
    assert.equal(journeyStatus(journey, index), journey.steps.at(-1).state, journey.id);
    assert.match(journey.grade, /Local-only synthetic state machine/);
  }
});

test("Shop COD copy cannot be mistaken for a live transaction", () => {
  const shop = JOURNEYS.find((j) => j.id === "shop-cod");
  assert.match(shop.money, /NON-FINANCIAL DEMO/);
  assert.match(shop.money, /no amount or ledger/);
  assert.ok(shop.steps.some((s) => /simulated COD record only/i.test(s.note)));
  assert.ok(shop.steps.every((s) => !/₹[0-9]|payment success|charged/i.test(`${s.event} ${s.note}`)));
});

test("F1 numeric finance example is deterministic and leaves unconfigured tax and fees unavailable", () => {
  assert.equal(F1_FINANCE_SCENARIO.exampleOrder.subtotalPaise - F1_FINANCE_SCENARIO.exampleOrder.discountPaise, F1_FINANCE_SCENARIO.exampleOrder.taxableBasePaise);
  assert.equal(F1_FINANCE_SCENARIO.exampleOrder.tax, null);
  assert.equal(F1_FINANCE_SCENARIO.exampleOrder.commission, null);
  assert.equal(F1_FINANCE_SCENARIO.exampleOrder.providerCost, null);
  assert.equal(F1_FINANCE_SCENARIO.exampleOrder.receivable, null);
  assert.equal(F1_FINANCE_SCENARIO.exampleOrder.taxableBasePaise + F1_FINANCE_SCENARIO.exampleOrder.shippingPaise + F1_FINANCE_SCENARIO.exampleOrder.packingPaise, F1_FINANCE_SCENARIO.exampleOrder.indicativeBeforeUnconfiguredItemsPaise);
  assert.equal(rupeesFromPaise(F1_FINANCE_SCENARIO.exampleOrder.indicativeBeforeUnconfiguredItemsPaise), "₹955");
  assert.ok(F1_PRODUCTS.every(product => product.sku.startsWith("DEMO-") && product.id.startsWith("demo-product-")));
});

test("F1 seller source fixture supplies deterministic fictional orders and inventory only", async () => {
  const api = createFounderFixtureApi({ demoRole: "seller" });
  const vendor = await api("/api/vendor/me");
  const orders = await api("/api/vendor/orders");
  const products = await api("/api/vendor/products");
  assert.equal(vendor.vendor.synthetic, true);
  assert.equal(vendor.vendor.businessName, "Fictional HOWDI Test Store");
  assert.equal(orders.orders.length, 10);
  assert.ok(orders.orders.every(order => order.synthetic === true));
  assert.ok(products.products.some(product => product.stock === 0));
  await assert.rejects(api("/api/vendor/products", { method: "POST", body: "{}" }), error => error.code === "DEMO_READ_ONLY" && error.sent === false);
});

test("F1 order status summary is derived from fixtures rather than arbitrary counters", () => {
  const counts = summarizeOrderStatuses(makeSyntheticVendorOrders(Date.UTC(2026, 10, 28, 12)));
  assert.equal(counts.received, 11);
  assert.equal(counts.pending, 1);
  assert.equal(counts.accepted, 2);
  assert.equal(counts.preparing, 1);
  assert.equal(counts.packed, 1);
  assert.equal(counts.shipped, 2);
  assert.equal(counts.outForDelivery, 1);
  assert.equal(counts.delivered, 1);
  assert.equal(counts.cancelled, 1);
  assert.equal(counts.returnRequested, 1);
});
