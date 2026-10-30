// Focused test: Creator workspace (C15) wires weekly Views / New followers to the insights endpoint, honestly.
//   node --test apps/customer/tests/connect-creator-insights.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, "../src/v8/connect/CreatorV2.jsx"), "utf8");
const server = fs.readFileSync(path.join(here, "../../../backend/server.js"), "utf8");

test("client reads only the session-derived insights route and shows em-dash when it fails", () => {
  assert.match(src, /api\("\/api\/v1\/vibes\/mine\/insights\?days=7"\)/);
  assert.match(src, /ins \? n\(ins\.views\) : "—"/);
  assert.match(src, /ins \? n\(ins\.newFollowers\) : "—"/);
  assert.ok(!/userId=/.test(src), "never sends a client userId");
  assert.ok(!/creator-dashboard/.test(src), "does not use the legacy userId-in-query dashboard");
});
test("C15 overview and Insights expose an accessible retry using the existing read-only request", () => {
  assert.equal((src.match(/>Retry insights<\/button>/g) || []).length, 2, "both approved C15 presentations can retry");
  assert.match(src, /role="alert">This week's numbers didn't load/);
  assert.match(src, /role="alert">Insights didn't load\. Nothing here is estimated\./);
  assert.match(src, /onClick=\{\(\) => loadInsights\(\)\}/);
  assert.match(src, /const request = \+\+insightRequest\.current; setIns\(undefined\)/);
  assert.match(src, /request !== insightRequest\.current/);
  assert.match(src, /request === insightRequest\.current\) setIns\(null\)/);
  assert.match(src, /loadInsights\(\(\) => live\)/);
  assert.match(src, /insightRequest\.current \+= 1/);
});
test("Members stay uncounted and Earnings/Boost stay on hold", () => {
  assert.match(src, /<small>Members<\/small><b title="Memberships aren't live yet">—<\/b>/);
  assert.match(src, /Earnings are on hold while HOWDI Pay is on hold/);
  assert.match(src, /Boost is on hold until payments are cleared/);
});
test("backend route is GET-only, session-derived and read-only", () => {
  const i = server.indexOf("pathname==='/api/v1/vibes/mine/insights'"); assert.ok(i > 0);
  const body = server.slice(i, i + 1800);
  assert.match(server.slice(i - 40, i + 10), /req\.method==='GET'/);
  assert.match(body, /getVibeViewer\(req\)/); assert.match(body, /401/);
  assert.ok(!/\b(INSERT INTO|UPDATE\s+\w+\s+SET|DELETE FROM)\b/i.test(body.split("return sendJSON(res,200")[0]), "no writes");
  assert.ok(!/url\.searchParams\.get\('userId'\)|body\.userId/.test(body));
});
