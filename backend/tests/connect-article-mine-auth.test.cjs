"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8").replace(/\r\n/g, "\n");
const start = source.indexOf('            if(req.method==="GET"&&pathname==="/api/connect/articles/mine"){');
assert.notEqual(start, -1, "Article draft-list route exists");
const end = source.indexOf('\n            if(req.method==="POST"&&pathname==="/api/connect/articles")', start);
assert.ok(end > start, "Article draft-list route has a bounded end");
const route = source.slice(start, end);

async function run({ authenticated = true, queryUserId = "202" } = {}) {
  const calls = [];
  const pool = { query: async (sql, params) => {
    calls.push({ sql: sql.replace(/\s+/g, " ").trim(), params });
    return { rows: [{ id: 41, article_title: "A-owned draft", post_status: "DRAFT" }], rowCount: 1 };
  } };
  const req = { method: "GET", headers: authenticated ? { authorization: "Bearer synthetic-session-A" } : {} };
  const url = new URL(`http://localhost/api/connect/articles/mine?userId=${queryUserId}`);
  const context = {
    req, res: {}, url, pathname: "/api/connect/articles/mine", pool,
    getSessionUserFromRequest: async () => authenticated ? { id: 101 } : null,
    sendJSON: (_res, status, body) => ({ status, body }),
  };
  const result = await vm.runInNewContext(`(async()=>{${route}\n})()`, context);
  return { ...result, calls };
}

test("Article drafts derive owner from the authenticated session, not query userId", async () => {
  const r = await run({ authenticated: true, queryUserId: "202" });
  assert.equal(r.status, 200);
  assert.equal(r.calls.length, 1);
  assert.deepEqual(Array.from(r.calls[0].params), [101]);
  assert.match(r.calls[0].sql, /WHERE user_id=\$1 AND post_type='ARTICLE'/);
});

test("Article draft list rejects unauthenticated access without querying private rows", async () => {
  const r = await run({ authenticated: false, queryUserId: "101" });
  assert.equal(r.status, 401);
  assert.equal(r.calls.length, 0);
});
