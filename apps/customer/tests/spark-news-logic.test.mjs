import test from "node:test";
import assert from "node:assert/strict";
import { newsQueryFor, normalizeCommunityArticles, safeArticleCover } from "../src/v8/zen/spark/sparkNewsLogic.mjs";

test("regional news queries are explicit; local search never guesses location", () => {
  assert.equal(newsQueryFor("world"), "latest world news");
  assert.equal(newsQueryFor("india"), "latest India news");
  assert.equal(newsQueryFor("telangana"), "latest Telangana news");
  assert.equal(newsQueryFor("local"), "");
  assert.equal(newsQueryFor("local", " Warangal "), "latest news Warangal");
  assert.equal(newsQueryFor("unknown"), "");
  assert.equal(newsQueryFor("local", "x".repeat(100)).length, 92);
});

test("community article section accepts only visible public article codes with matching routes", () => {
  const valid = { type: "article", public_key: "ART-0123456789AB", route: "/articles/ART-0123456789AB" };
  const data = normalizeCommunityArticles({ status: "success", sections: { trendingArticles: { state: "ready", items: [valid, { ...valid, type: "post" }, { ...valid, route: "/posts/ART-0123456789AB" }, { ...valid, public_key: "internal-41" }] } } });
  assert.deepEqual(data, [valid]);
  assert.deepEqual(normalizeCommunityArticles({ status: "success", sections: { trendingArticles: { state: "empty", items: [] } } }), []);
});

test("Connect API failures and malformed payloads remain errors rather than empty results", () => {
  assert.throws(() => normalizeCommunityArticles({ status: "success", sections: { trendingArticles: { state: "error", items: [] } } }), /temporarily unavailable/);
  assert.throws(() => normalizeCommunityArticles({ status: "error" }), /incomplete/);
  assert.throws(() => normalizeCommunityArticles({ status: "success", sections: { trendingArticles: { state: "ready", items: null } } }), /incomplete/);
});

test("article cover URLs allow only http(s), same-origin paths and bounded image data", () => {
  assert.equal(safeArticleCover("https://cdn.example.test/a.jpg"), "https://cdn.example.test/a.jpg");
  assert.equal(safeArticleCover("/media/a.jpg"), "/media/a.jpg");
  assert.equal(safeArticleCover("//evil.example/a.jpg"), "");
  assert.equal(safeArticleCover("javascript:alert(1)"), "");
  assert.equal(safeArticleCover(`data:image/png;base64,${"A".repeat(17000)}`), "");
});
