import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { homeNotificationRoutes, markAllHomeNotificationsRead, markHomeNotificationRead } from "../src/v8/zen/home/homeNotifications.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("mark all reconciles only the sources whose authenticated read routes succeeded", async () => {
  const calls = [];
  const result = await markAllHomeNotificationsRead(async (url, options) => {
    calls.push([url, options]);
    if (url === "/api/connect/notifications/read-all") throw new Error("offline");
    return { status: "success" };
  }, ["general", "orders", "works", "connect", "v8works"].map((source) => ({ source, unread: true })));

  assert.deepEqual(calls.map(([url, options]) => [url, options.method]), [
    ["/api/notifications/read-all", "POST"],
    ["/api/works/customer/notifications/read-all", "PATCH"],
    ["/api/connect/notifications/read-all", "PATCH"],
    ["/api/v8/works/notifications/read", "POST"],
  ]);
  assert.deepEqual([...result.readSources].sort(), ["general", "orders", "v8works", "works"]);
  assert.deepEqual([...result.failedSources], ["connect"]);
});

test("mark one uses only supported per-item routes and leaves orders for mark-all", async () => {
  const calls = [];
  const api = async (url, options) => { calls.push([url, options]); return { status: "success" }; };

  assert.equal(await markHomeNotificationRead(api, { source: "orders", sourceId: "7" }), false);
  for (const [source, sourceId, path, method] of [
    ["general", "101", "/api/notifications/101/read", "POST"],
    ["works", "55", "/api/works/customer/notifications/55/read", "PATCH"],
    ["connect", "9", "/api/connect/notifications/9/read", "PATCH"],
    ["v8works", "BKG-0123456789AB", "/api/v8/works/notifications/read", "POST"],
  ]) {
    assert.equal(await markHomeNotificationRead(api, { source, sourceId }), true);
    assert.equal(calls.at(-1)[0], path);
    assert.equal(calls.at(-1)[1].method, method);
  }
  assert.deepEqual(calls.at(-1)[1].body, { booking: "BKG-0123456789AB" });
  assert.equal(calls.length, 4);
});

test("specific notification destinations accept only existing public routes", () => {
  const routes = homeNotificationRoutes({
    general: [
      { id: 1, action_path: "/learn/courses/CRS-ABCDEF012345" },
      { id: 2, action_path: "https://example.test/redirect" },
      { id: 3, action_path: "/users/123" },
    ],
    orders: [{ id: "order-1", action_url: "https://example.test/redirect", action_target: "/shop/products/PRD-ABCDEF012345" }],
    connect: [
      { id: "message-1", target: { kind: "PROFILE", username: "ravi_auto", route: "https://example.test/redirect" } },
      { id: "message-2", target: { kind: "PROFILE", user_id: 123 } },
    ],
  });

  assert.deepEqual([...routes], [
    ["general:1", "/learn/courses/CRS-ABCDEF012345"],
    ["orders:order-1", "/shop/products/PRD-ABCDEF012345"],
    ["connect:message-1", "/@ravi_auto"],
  ]);
});

test("G04 includes every source in partial-load feedback and keeps failed reads actionable", () => {
  const home = read("../src/v8/zen/home/HomeMain.jsx");
  assert.match(home, /partial: r\.some\(\(x\) => x\.status === "rejected"\)/);
  assert.match(home, /ctx\.openRoute\(it\.directRoute, \{ title: it\.title \}\)/);
  assert.match(home, /result\.readSources\.has\(item\.source\)/);
  assert.match(home, /We couldn't mark .* as read\./);
  assert.match(home, /onClick=\{retryAction\}/);
});
