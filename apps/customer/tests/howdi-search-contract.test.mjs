// FB-1 item 1: header search speaks the backend contract (backend/search-k5b.cjs):
// GET /api/search?q=&types=person,product,worker,course&limit=  →  {status, results:[{type,…,route}], has_more:{…}}
import assert from "node:assert/strict";
import { fetchGlobalSearchK5B, unsupportedGlobalSearchTypes, typesForGlobalSearchScope, parseGlobalSearchDirectRoute } from "../src/globalSearchK5B.js";
import { resolveGlobalSearchPanelState, globalSearchTabCount } from "../src/globalSearchK5BUi.js";
let pass = 0; const t = async (n, fn) => { await fn(); pass += 1; console.log("ok -", n); };
const reply = (body, ok = true) => async (url) => { reply.last = url; return { ok, json: async () => body }; };
const RESULTS = { status: "success", query: {}, has_more: { person: true, product: false, worker: false, course: false }, results: [
  { type: "person", pillar: "connect", title: "Anaya Rao", subtitle: "@anaya_crochet", image: "/api/media/a.jpg", badges: [], route: "/@anaya_crochet" },
  { type: "product", pillar: "shop", title: "Sunflower Granny Tote", subtitle: "₹899", image: "https://cdn.example/t.jpg", badges: [], route: "/shop/products/PRD-0AA8BBB39907" },
  { type: "course", pillar: "learn", title: "Granny Squares to Sell", subtitle: "Beginner", image: null, badges: [], route: "/learn/courses/CRS-45497C3B5173" },
  { type: "worker", pillar: "works", title: "Suresh Naidu", subtitle: "Plumber", image: null, badges: [], route: "/works/workers/HW-0001" } ] };

await t("one request with types= (backend vocabulary), never type=", async () => {
  const f = reply(RESULTS); const r = await fetchGlobalSearchK5B({ fetchImpl: f, apiBase: "http://api", query: "crochet", limit: 5 });
  const u = new URL(reply.last); assert.deepEqual([...u.searchParams.keys()].sort(), ["limit", "q", "types"]);
  assert.equal(u.searchParams.get("types"), "person,product,worker,course"); assert.equal(u.searchParams.get("q"), "crochet");
  assert.equal(r.results.length, 4); assert.deepEqual(r.failed_types, []);
});
await t("results bucketed by family; images resolved; has_more mapped", async () => {
  const r = await fetchGlobalSearchK5B({ fetchImpl: reply(RESULTS), apiBase: "http://api", query: "crochet" });
  const fam = Object.fromEntries(r.results.map((x) => [x.family, x]));
  assert.equal(fam.people.public_username, "anaya_crochet"); assert.equal(fam.people.image_url, "http://api/api/media/a.jpg");
  assert.equal(fam.products.image_url, "https://cdn.example/t.jpg"); assert.equal(fam.courses.route, "/learn/courses/CRS-45497C3B5173");
  assert.ok(r.has_more_types.includes("people")); assert.ok(!r.has_more_types.includes("products"));
});
await t("unsupported families are reported, not requested", async () => {
  assert.deepEqual(unsupportedGlobalSearchTypes(typesForGlobalSearchScope("content")), ["posts", "articles", "vibes"]);
  let called = false; const r = await fetchGlobalSearchK5B({ fetchImpl: async () => { called = true; }, query: "crochet", types: typesForGlobalSearchScope("content") });
  assert.equal(called, false); assert.deepEqual(r.unsupported_types, ["posts", "articles", "vibes"]);
  assert.equal(resolveGlobalSearchPanelState({ query: "crochet", results: [], failedTypes: [], requestedTypes: r.requested_types, settled: true, unsupportedTypes: r.unsupported_types }), "unsupported");
});
await t("backend failure → failed_types = searchable families → 'unavailable' (no stale rows)", async () => {
  const r = await fetchGlobalSearchK5B({ fetchImpl: reply({ status: "error" }, false), query: "crochet" });
  assert.deepEqual(r.results, []); assert.deepEqual(r.failed_types.sort(), ["courses", "people", "products", "workers"]);
  assert.equal(resolveGlobalSearchPanelState({ query: "crochet", results: [], failedTypes: r.failed_types, requestedTypes: r.requested_types, settled: true, unsupportedTypes: r.unsupported_types }), "unavailable");
});
await t("course route is an allowed direct route", async () => {
  assert.deepEqual(parseGlobalSearchDirectRoute("/learn/courses/CRS-45497C3B5173")?.kind, "course");
});
await t("FB-1b tab counts: only complete backend lists are counted, never guessed", async () => {
  const r = await fetchGlobalSearchK5B({ fetchImpl: reply(RESULTS), apiBase: "http://api", query: "crochet", limit: 5 });
  assert.equal(globalSearchTabCount(r, typesForGlobalSearchScope("people")), null, "people has_more=true → no count");
  assert.equal(globalSearchTabCount(r, typesForGlobalSearchScope("shop")), 1);
  assert.equal(globalSearchTabCount(r, typesForGlobalSearchScope("works")), 1);
  assert.equal(globalSearchTabCount(r, typesForGlobalSearchScope("learn")), 1, "teachers unsupported, courses complete");
  assert.equal(globalSearchTabCount(r, typesForGlobalSearchScope("content")), null, "posts have no backend search");
  const failed = await fetchGlobalSearchK5B({ fetchImpl: reply({ status: "error" }, false), query: "crochet" });
  assert.equal(globalSearchTabCount(failed, typesForGlobalSearchScope("shop")), null, "failed request → no count");
  const shopOnly = await fetchGlobalSearchK5B({ fetchImpl: reply(RESULTS), query: "crochet", types: ["products"] });
  assert.equal(globalSearchTabCount(shopOnly, typesForGlobalSearchScope("works")), null, "family not requested → no count");
});
console.log(`search-contract: ${pass} passed`);
