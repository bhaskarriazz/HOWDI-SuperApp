import test from "node:test";
import assert from "node:assert/strict";
import { mergeSources, unreadSummary, resolveDestination, cleanConnectTarget, planMarkOne, planMarkAll, toDisplay, hasInternalId, SOURCES } from "./zenNotifications.js";

// Payload shapes as the four existing routes return them (same fixtures style as components/howdiNotifications.test.mjs).
const general = [
  { id: 101, notification_type: "PAYMENT", title: "Refund processed", message: "Refund REF-883421 for order 4182 is complete.", is_read: false, created_at: "2026-10-03T09:00:00Z", reference_type: "refund" },
  { id: 102, notification_type: "LEARN", title: "Live class reminder", message: "Crochet basics starts at 6 pm", is_read: false, created_at: "2026-10-03T08:00:00Z", reference_type: "live_class" },
  { id: 103, notification_type: "SYSTEM", title: "Welcome to HOWDI", message: "Your account is ready", is_read: true, created_at: "2026-10-01T08:00:00Z" },
];
const orders = [{ id: "3f2c9a10-1111-4222-8333-944455556666", notification_type: "orders", title: "Order shipped", message: "Your crochet tote is on its way", is_read: false, created_at: "2026-10-03T07:00:00Z" }];
const works = [{ id: "55", type: "worker_accepted", title: "Worker accepted your booking", message: "Suresh accepted HOWDI-WORK-991. PIN 7319", isRead: false, createdAt: "2026-10-03T10:00:00Z" }];
const connect = [
  { id: "9", notification_type: "FOLLOW", message: "started following you", is_read: false, created_at: "2026-10-03T06:00:00Z", actor_public_username: "ravi_auto", target: { kind: "PROFILE", username: "ravi_auto" } },
  { id: "10", notification_type: "MESSAGE", message: "sent you a message", is_read: true, created_at: "2026-10-02T06:00:00Z", actor_public_username: "meera", target: null },
];
const all = () => mergeSources({ general, orders, works, connect });
const byKey = (items, key) => items.find((i) => i.key === key);

// ---------------------------------------------------------------- merge
test("merges the four sources into one list, newest first", () => {
  const items = all();
  assert.equal(items.length, 7);
  assert.deepEqual(items.map((i) => i.key), ["works:55", "general:101", "general:102", "orders:3f2c9a10-1111-4222-8333-944455556666", "connect:9", "connect:10", "general:103"]);
  assert.deepEqual([...new Set(items.map((i) => i.source))].sort(), [...SOURCES].sort());
});

test("accepts the routes' { notifications: [...] } bodies as well as bare arrays", () => {
  const a = mergeSources({ general: { status: "success", notifications: general }, orders: { notifications: orders }, works: { notifications: works }, connect: { notifications: connect } });
  assert.deepEqual(a, all());
});

test("missing, failed or malformed sources are treated as empty", () => {
  assert.deepEqual(mergeSources(), []);
  assert.deepEqual(mergeSources({ general: null, orders: "x", works: { notifications: "no" }, connect: undefined }), []);
  assert.equal(mergeSources({ general: [{ title: "no id" }, null, ...general] }).length, 3);
});

test("a notification repeated across pages appears once; a read copy wins", () => {
  const dup = { ...general[0], is_read: true, created_at: "2026-10-03T09:30:00Z" };
  const items = mergeSources({ general: [general[0], dup, general[0]], works: [...works, ...works] });
  assert.equal(items.filter((i) => i.key === "general:101").length, 1);
  assert.equal(items.filter((i) => i.key === "works:55").length, 1);
  const g = byKey(items, "general:101");
  assert.equal(g.unread, false);
  assert.equal(g.at, "2026-10-03T09:30:00Z");
});

test("the same id in two different sources is two entries, not a duplicate", () => {
  const items = mergeSources({ general: [{ ...general[0], id: 9 }], connect: [connect[0]] });
  assert.deepEqual(items.map((i) => i.key).sort(), ["connect:9", "general:9"]);
});

test("deterministic: input order does not change the output", () => {
  const a = mergeSources({ general, orders, works, connect });
  const b = mergeSources({ general: [...general].reverse(), orders, works, connect: [...connect].reverse() });
  assert.deepEqual(a, b);
});

// ---------------------------------------------------------------- unread
test("one unread total for bell and centre, split by source and category", () => {
  const s = unreadSummary(all());
  assert.equal(s.total, 5);
  assert.deepEqual(s.bySource, { general: 2, orders: 1, works: 1, connect: 1 });
  assert.deepEqual(s.byCategory, { hpay: 1, learn: 1, shop: 1, works: 1, connect: 1 });
  assert.deepEqual(unreadSummary([]), { total: 0, bySource: { general: 0, orders: 0, works: 0, connect: 0 }, byCategory: {} });
});

test("D-1 groundwork: the count follows the list, so marking items read lowers it", () => {
  const items = all();
  const { keys } = planMarkAll(items);
  const after = items.map((i) => (keys.includes(i.key) ? { ...i, unread: false } : i));
  assert.equal(unreadSummary(after).total, 0);
});

// ---------------------------------------------------------------- destinations
test("D-4 groundwork: a Connect follow notice resolves to the profile, not Messages", () => {
  assert.deepEqual(resolveDestination(byKey(all(), "connect:9")), { kind: "connect", target: { kind: "PROFILE", username: "ravi_auto" } });
});

test("Connect notice without a usable target falls back to the Connect area", () => {
  assert.deepEqual(resolveDestination(byKey(all(), "connect:10")), { kind: "area", area: "connect", view: "messages" });
  const bad = mergeSources({ connect: [{ ...connect[0], id: "11", target: { kind: "PROFILE", username: "<script>" } }] })[0];
  assert.deepEqual(resolveDestination(bad), { kind: "area", area: "connect", view: "messages" });
});

test("every Connect target kind the app handles is accepted with its required field only", () => {
  assert.deepEqual(cleanConnectTarget({ kind: "SPACE", id: 42, secret: "x" }), { kind: "SPACE", id: "42" });
  assert.deepEqual(cleanConnectTarget({ kind: "article", id: "7" }), { kind: "ARTICLE", id: "7" });
  for (const k of ["GROUP", "CHANNEL", "GROUP_CHANNEL"]) assert.deepEqual(cleanConnectTarget({ kind: k, id: "3" }), { kind: k, id: "3" });
  for (const k of ["LIVE", "VIBE", "POST", "STORY", "CALL"]) assert.deepEqual(cleanConnectTarget({ kind: k, id: "3" }), { kind: k });
  assert.deepEqual(cleanConnectTarget({ kind: "PROFILE", username: "@meera.k" }), { kind: "PROFILE", username: "meera.k" });
  assert.equal(cleanConnectTarget({ kind: "SPACE", id: "abc" }), null);
  assert.equal(cleanConnectTarget({ kind: "SPACE" }), null);
  assert.equal(cleanConnectTarget({ kind: "UNKNOWN", id: "1" }), null);
  assert.equal(cleanConnectTarget(null), null);
});

test("pillar notices resolve to their existing area and view; System is read in place", () => {
  const items = all();
  assert.deepEqual(resolveDestination(byKey(items, "works:55")), { kind: "area", area: "works", view: "bookings" });
  assert.deepEqual(resolveDestination(byKey(items, "general:101")), { kind: "area", area: "hpay", view: "home" });
  assert.deepEqual(resolveDestination(byKey(items, "general:102")), { kind: "area", area: "learn", view: "live" });
  assert.deepEqual(resolveDestination(byKey(items, "orders:3f2c9a10-1111-4222-8333-944455556666")), { kind: "area", area: "shop", view: "orders" });
  assert.deepEqual(resolveDestination(byKey(items, "general:103")), { kind: "none" });
  assert.deepEqual(resolveDestination(null), { kind: "none" });
  assert.deepEqual(resolveDestination({ source: "general", target: { area: "nowhere" } }), { kind: "none" });
});

// ---------------------------------------------------------------- mark read (plans only)
test("mark one uses each source's existing per-item route", () => {
  const items = all();
  assert.deepEqual(planMarkOne(byKey(items, "general:101")), { source: "general", key: "general:101", method: "POST", path: "/api/notifications/101/read", body: {} });
  assert.deepEqual(planMarkOne(byKey(items, "works:55")), { source: "works", key: "works:55", method: "PATCH", path: "/api/works/customer/notifications/55/read" });
  assert.deepEqual(planMarkOne(byKey(items, "connect:9")), { source: "connect", key: "connect:9", method: "PATCH", path: "/api/connect/notifications/9/read" });
});

test("mark one returns null for read items, orders (no per-item route) and unsafe ids", () => {
  const items = all();
  assert.equal(planMarkOne(byKey(items, "general:103")), null);
  assert.equal(planMarkOne(byKey(items, "orders:3f2c9a10-1111-4222-8333-944455556666")), null);
  assert.equal(planMarkOne({ source: "general", unread: true, sourceId: "../1", key: "general:x" }), null);
  assert.equal(planMarkOne({ source: "connect", unread: true, sourceId: "9/../../x", key: "connect:x" }), null);
  assert.equal(planMarkOne(null), null);
});

test("D-3 groundwork: mark all persists every unread general notice through its per-item route", () => {
  const { operations, keys } = planMarkAll(all());
  assert.deepEqual(operations, [
    { source: "general", key: "general:101", method: "POST", path: "/api/notifications/101/read", body: {} },
    { source: "general", key: "general:102", method: "POST", path: "/api/notifications/102/read", body: {} },
    { source: "orders", method: "POST", path: "/api/notifications/read-all", body: {} },
    { source: "works", method: "PATCH", path: "/api/works/customer/notifications/read-all" },
    { source: "connect", method: "PATCH", path: "/api/connect/notifications/read-all" },
  ]);
  assert.deepEqual([...keys].sort(), ["connect:9", "general:101", "general:102", "orders:3f2c9a10-1111-4222-8333-944455556666", "works:55"].sort());
});

test("mark all skips sources with nothing unread and is empty when all is read", () => {
  const items = all().map((i) => (i.source === "general" ? i : { ...i, unread: false }));
  assert.deepEqual(planMarkAll(items).operations.map((o) => o.source), ["general", "general"]);
  assert.deepEqual(planMarkAll(all().map((i) => ({ ...i, unread: false }))), { operations: [], keys: [] });
  assert.deepEqual(planMarkAll([]), { operations: [], keys: [] });
});

test("an unread item whose id is unsafe is not claimed as read by mark all", () => {
  const items = [{ key: "general:x", source: "general", sourceId: "x y", unread: true, category: "system" }];
  assert.deepEqual(planMarkAll(items), { operations: [], keys: [] });
});

test("planning never calls the network", () => {
  const saved = globalThis.fetch; let calls = 0;
  globalThis.fetch = () => { calls += 1; return Promise.resolve(); };
  try { planMarkAll(all()); planMarkOne(all()[0]); resolveDestination(all()[0]); } finally { globalThis.fetch = saved; }
  assert.equal(calls, 0);
});

// ---------------------------------------------------------------- display safety
test("display rows carry no source id, raw row or target", () => {
  for (const it of all()) {
    const d = toDisplay(it);
    assert.deepEqual(Object.keys(d).sort(), ["at", "category", "key", "message", "title", "unread"]);
    assert.equal(hasInternalId(d.title), false, d.title);
    assert.equal(hasInternalId(d.message), false, d.message);
  }
});

test("codes, PINs, UUIDs and long numbers are removed from display text", () => {
  const w = toDisplay(byKey(all(), "works:55"));
  assert.equal(w.message.includes("HOWDI-WORK-991"), false);
  assert.equal(/7319/.test(w.message), false);
  const r = toDisplay(byKey(all(), "general:101"));
  assert.equal(/883421|4182/.test(r.message), false);
  const raw = toDisplay({ key: "general:1", source: "general", title: "Order #48213 ready 3f2c9a10-1111-4222-8333-944455556666", message: "OTP 123456 for TXN-77812", unread: true });
  assert.equal(hasInternalId(raw.title), false);
  assert.equal(hasInternalId(raw.message), false);
});

test("a public @handle title is kept; an empty title gets a neutral fallback", () => {
  assert.equal(toDisplay(byKey(all(), "connect:9")).title, "@ravi_auto");
  assert.equal(toDisplay({ key: "general:2", source: "general", title: "", message: "" }).title, "HOWDI update");
  assert.equal(toDisplay(null).title, "HOWDI update");
});

test("hasInternalId flags the patterns it guards against", () => {
  for (const s of ["3f2c9a10-1111-4222-8333-944455556666", "REF-883421", "PIN 7319", "Order #4821", "123456"]) assert.equal(hasInternalId(s), true, s);
  for (const s of ["Your crochet tote is on its way", "@ravi_auto started following you", "Class at 6 pm"]) assert.equal(hasInternalId(s), false, s);
});
