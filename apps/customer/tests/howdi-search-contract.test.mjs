// FB-1: execute Customer search against the current per-family K5B wire contract.
import test from "node:test";
import assert from "node:assert/strict";
import backend from "../../../backend/global-search-k5b.cjs";
import { fetchGlobalSearchK5B, GLOBAL_SEARCH_TYPES, typesForGlobalSearchScope, parseGlobalSearchDirectRoute } from "../src/globalSearchK5B.js";
import { resolveGlobalSearchPanelState, globalSearchTabCount } from "../src/globalSearchK5BUi.js";

const families = ["people", "creators", "posts", "articles", "vibes", "groups", "channels", "products", "workers", "teachers"];
const apiBase = "https://api.example.test/";
const query = "crochet bags";
const people = { type: "person", public_username: "anaya_crochet", display_name: "Anaya Rao",
  avatar_url: "/api/media/a.jpg", headline: "Crochet mentor", route: "/@anaya_crochet" };
const products = { type: "product", public_key: "PRD-0AA8BBB39907", title: "Sunflower Granny Tote",
  price: 899, image_url: "https://cdn.example/t.jpg", route: "/shop/products/PRD-0AA8BBB39907" };
const workers = { type: "worker", public_key: "WRK-FIXTURE", display_name: "Suresh Naidu", skill: "Plumber",
  route: "/works/workers/WRK-FIXTURE" };
const teachers = { type: "teacher", public_username: "crochet_teacher", display_name: "Crochet Teacher",
  avatar_url: "/api/media/teacher.jpg", course_count: 2, route: "/@crochet_teacher" };
const publicResults = { people: [people], products: [products], workers: [workers], teachers: [teachers] };
const reply = (body, ok = true) => ({ ok, json: async () => body });
const wire = (type, results, has_more = false) => ({ status: "success", query, type, results, has_more, next_cursor: null });

function fixture({ results = publicResults, more = [], unavailable = [] } = {}) {
  const calls = [];
  async function fetchImpl(rawUrl, opts) {
    const url = new URL(rawUrl, apiBase);
    const type = url.searchParams.get("type");
    calls.push({ url, opts });
    return unavailable.includes(type)
      ? reply({ status: "error", message: "Search unavailable" }, false)
      : reply(wire(type, results[type] || [], more.includes(type)));
  }
  return { calls, fetchImpl };
}

test("each supported family uses one GET request that the mounted backend handler accepts", async () => {
  assert.deepEqual([...GLOBAL_SEARCH_TYPES], families);
  assert.deepEqual([...backend.SEARCH_TYPES], families);
  const server = backend.createGlobalSearchK5B({
    pool: { query: async () => ({ rows: [] }) },
    getSessionUserFromRequest: async () => null,
    sendJSON: (res, status, body) => Object.assign(res, { status, body }),
    k5ePrivateProfileOkSql: () => "TRUE",
    connectPostVisibleSql: () => "TRUE",
    issueRefs: async () => new Map(),
    env: {},
  });
  const calls = [];
  const signal = new AbortController().signal;
  const headers = { Authorization: "Bearer fixture-only" };
  const result = await fetchGlobalSearchK5B({
    apiBase, query: " crochet  bags ", limit: 99, headers, signal,
    async fetchImpl(rawUrl, opts) {
      const url = new URL(rawUrl);
      const type = url.searchParams.get("type");
      assert.equal(url.origin, "https://api.example.test");
      assert.equal(url.pathname, "/api/search");
      assert.deepEqual([...url.searchParams.keys()].sort(), ["limit", "q", "type"]);
      assert.deepEqual(url.searchParams.getAll("type"), [type]);
      assert.ok(families.includes(type));
      assert.equal(url.searchParams.get("q"), query);
      assert.equal(url.searchParams.get("limit"), "20");
      assert.deepEqual(opts, { headers, cache: "no-store", signal });
      calls.push(type);
      const res = {};
      assert.equal(await server.handle({ method: "GET" }, res, url), true);
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, wire(type, []));
      return reply(res.body);
    },
  });
  assert.deepEqual(calls, families);
  assert.deepEqual(result.requested_types, families);
  assert.deepEqual(result.failed_types, []);
  assert.deepEqual(result.results, []);
});

test("normalizes the public DTOs and routes and drops internal fields and malformed destinations", async () => {
  const f = fixture({ results: { ...publicResults,
    people: [{ ...people, email: "private@example.test", user_id: "private-fixture-id" }, people,
      { ...people, route: "/users/42" }, { ...people, route: "https://outside.example.test/@anaya_crochet" }],
    workers: [workers, { ...workers, public_key: "42", route: "/works/workers/42" }],
  }, more: ["people"] });
  const result = await fetchGlobalSearchK5B({ fetchImpl: f.fetchImpl, apiBase, query });
  const byFamily = Object.fromEntries(result.results.map((item) => [item.family, item]));
  assert.deepEqual(result.results.map((item) => item.family), ["people", "products", "workers", "teachers"]);
  assert.equal(byFamily.people.public_username, "anaya_crochet");
  assert.equal(byFamily.people.title, "Anaya Rao");
  assert.equal(byFamily.products.image_url, "https://cdn.example/t.jpg");
  assert.equal(byFamily.workers.public_key, "WRK-FIXTURE");
  assert.equal(byFamily.teachers.meta, "2 public courses");
  assert.doesNotMatch(JSON.stringify(result.results), /private@example.test|private-fixture-id/);
  assert.deepEqual(result.has_more_types, ["people"]);
  for (const [family, kind] of [["people", "profile"], ["products", "product"], ["workers", "worker"], ["teachers", "profile"]]) {
    assert.equal(parseGlobalSearchDirectRoute(byFamily[family].route)?.kind, kind);
  }
});

test("relative public avatars resolve against the configured API base and retain same-origin behavior", async () => {
  const f = fixture();
  const types = ["people", "teachers"];
  const remote = await fetchGlobalSearchK5B({ fetchImpl: f.fetchImpl, apiBase, query, types });
  assert.deepEqual(remote.results.map((item) => item.image_url), [
    "https://api.example.test/api/media/a.jpg",
    "https://api.example.test/api/media/teacher.jpg",
  ]);
  const sameOrigin = await fetchGlobalSearchK5B({ fetchImpl: f.fetchImpl, query, types });
  assert.deepEqual(sameOrigin.results.map((item) => item.image_url), ["/api/media/a.jpg", "/api/media/teacher.jpg"]);
});

test("content and Learn request supported families, with no synthetic course or payment family", async () => {
  const f = fixture({ results: { ...publicResults,
    teachers: [...publicResults.teachers, { type: "course", title: "Unsupported wire item", route: "/learn/courses/CRS-45497C3B5173" }],
  } });
  const content = await fetchGlobalSearchK5B({ fetchImpl: f.fetchImpl, query, types: typesForGlobalSearchScope("content") });
  assert.deepEqual(content.requested_types, ["posts", "articles", "vibes"]);
  const learn = await fetchGlobalSearchK5B({
    fetchImpl: f.fetchImpl, query, types: [...typesForGlobalSearchScope("learn"), "courses", "hpay", "payouts"],
  });
  assert.deepEqual(learn.requested_types, ["teachers"]);
  assert.deepEqual(learn.results.map((item) => item.type), ["teacher"]);
  assert.deepEqual(f.calls.map(({ url }) => url.searchParams.get("type")), ["posts", "articles", "vibes", "teachers"]);
  assert.equal(parseGlobalSearchDirectRoute("/learn/courses/CRS-45497C3B5173")?.kind, "course");
  assert.equal(parseGlobalSearchDirectRoute("/hpay/payouts"), null);
});

test("a failed family stays isolated and a fully failed subsequent request carries no stale rows", async () => {
  const types = ["people", "workers"];
  const f = fixture({ unavailable: ["workers"] });
  const partial = await fetchGlobalSearchK5B({ fetchImpl: f.fetchImpl, query, types });
  assert.deepEqual(partial.failed_types, ["workers"]);
  assert.deepEqual(partial.results.map((item) => item.family), ["people"]);
  const down = fixture({ unavailable: types });
  const result = await fetchGlobalSearchK5B({ fetchImpl: down.fetchImpl, query, types });
  assert.deepEqual(result.failed_types, types);
  assert.deepEqual(result.results, []);
  assert.equal(resolveGlobalSearchPanelState({
    query, results: result.results, failedTypes: result.failed_types, requestedTypes: result.requested_types,
    settled: true, unsupportedTypes: result.unsupported_types,
  }), "unavailable");
});

test("one abort signal cancels the whole fanout and is not converted into a family failure", async () => {
  const controller = new AbortController();
  const seen = [];
  const pending = fetchGlobalSearchK5B({
    query, types: ["people", "products"], signal: controller.signal,
    fetchImpl(url, opts) {
      assert.equal(opts.signal, controller.signal);
      seen.push(url);
      return new Promise((resolve, reject) => opts.signal.addEventListener("abort", () => reject(opts.signal.reason), { once: true }));
    },
  });
  assert.equal(seen.length, 2);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("tab counts use completed family windows and never an incomplete or failed count", async () => {
  const f = fixture({ more: ["people"], unavailable: ["workers"] });
  const result = await fetchGlobalSearchK5B({ fetchImpl: f.fetchImpl, apiBase, query, limit: 5 });
  assert.deepEqual(result.has_more_types, ["people"]);
  assert.equal(globalSearchTabCount(result, typesForGlobalSearchScope("people")), null);
  assert.equal(globalSearchTabCount(result, typesForGlobalSearchScope("shop")), 1);
  assert.equal(globalSearchTabCount(result, typesForGlobalSearchScope("works")), null);
  assert.equal(globalSearchTabCount(result, typesForGlobalSearchScope("learn")), 1);
  assert.equal(globalSearchTabCount(result, typesForGlobalSearchScope("content")), 0);

  const shopOnly = await fetchGlobalSearchK5B({ fetchImpl: fixture().fetchImpl, query, types: ["products"], limit: 1 });
  assert.deepEqual(shopOnly.has_more_types, ["products"], "a full capped window alone is inconclusive");
  assert.equal(globalSearchTabCount(shopOnly, typesForGlobalSearchScope("shop")), null);
  assert.equal(globalSearchTabCount(shopOnly, typesForGlobalSearchScope("works")), null);
});
