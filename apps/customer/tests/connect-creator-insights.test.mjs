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
  assert.equal((src.match(/onClick=\{\(\) => loadInsights\(undefined, true\)\}/g) || []).length, 2, "both retries explicitly opt into loading state");
  assert.match(src, /const request = \+\+insightRequest\.current;\s*if \(showLoading\) setIns\(undefined\)/);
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

test("automatic refreshes caused by a changing login callback keep the last insights visible; explicit Retry shows loading", async () => {
  const { installDom, find, dispatch } = await import("./lib/mini-dom.mjs");
  const { document } = installDom();
  document.body.classList = { add() {}, remove() {} };
  document.querySelector = () => null;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./lib/load-jsx.mjs");
  const CreatorV2 = (await loadModule("./src/v8/connect/CreatorV2.jsx")).default;
  const { act, createElement: h, useState } = React;
  const pending = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (url) => {
    if (String(url).includes("/api/v1/vibes/mine/insights")) return new Promise((resolve) => pending.push(resolve));
    const data = String(url).includes("/api/v8/me/profile") ? { profile: { me: { name: "Asha", public_username: "asha" } } }
      : String(url).includes("/api/connect/public-profile/") ? { profile: { follower_count: 9 } } : { items: [] };
    return Promise.resolve({ ok: true, json: async () => data });
  };
  const container = document.createElement("div"); document.body.appendChild(container);
  const root = createRoot(container); let bump;
  const authenticatedUser = { public_username: "asha" };
  const mockScope = { phase: "signed_in", boundary: "session-0123456789abcdef0123456789abcdef", handle: "@asha", isCurrent: () => true };
  function Host() {
    const [, setTick] = useState(0);
    bump = () => setTick((n) => n + 1);
    return h(CreatorV2, { apiBase: "", getAuthHeaders: () => ({}), user: authenticatedUser, sessionScope: mockScope, initialTab: "OVERVIEW", onRequireLogin: () => {} });
  }
  const render = () => act(async () => { root.render(h(Host)); });
  const rerender = () => act(async () => { bump(); });
  const answer = (i, data) => act(async () => { pending[i]({ ok: true, json: async () => data }); });
  const hasButton = (text) => find(container, (node) => node.nodeType === 1 && node.tagName === "BUTTON" && node.textContent.trim() === text);
  const metric = (id) => find(container, (node) => node.nodeType === 1 && node.getAttribute("data-testid") === id)?.textContent;
  const text = () => container.textContent;
  try {
    await render();
    assert.equal(pending.length, 1, "initial automatic insights request is pending");
    await answer(0, { status: "success", views: 41, newFollowers: 6, vibesViewed: 12, topVibes: [] });
    assert.match(text(), /41/); assert.match(text(), /6/);

    await rerender();
    assert.equal(pending.length, 2, "new onRequireLogin identity triggers the existing automatic refresh");
    assert.equal(metric("cw2-views"), "41"); assert.equal(metric("cw2-newf"), "6");
    assert.doesNotMatch(text(), /Loading this week's numbers|Loading…/);

    await rerender();
    assert.equal(pending.length, 3, "a second callback identity change triggers another automatic refresh");
    assert.equal(metric("cw2-views"), "41"); assert.equal(metric("cw2-newf"), "6");
    assert.doesNotMatch(text(), /Loading this week's numbers|Loading…/);
    await answer(1, { status: "success", views: 99, newFollowers: 99, vibesViewed: 99, topVibes: [] });
    assert.match(text(), /41/); assert.match(text(), /6/); // superseded request cannot overwrite current data
    await answer(2, { status: "success", views: 42, newFollowers: 7, vibesViewed: 13, topVibes: [] });
    assert.match(text(), /42/); assert.match(text(), /7/);

    // Force an explicit retry path, then verify its native button remains focusable and click-activatable.
    await rerender(); assert.equal(pending.length, 4);
    await answer(3, { status: "error" });
    const retry = hasButton("Retry insights"); assert.ok(retry, "retry button is shown after a failed request");
    assert.equal(retry.getAttribute("type"), "button");
    retry.focus(); assert.equal(document.activeElement, retry, "retry can receive keyboard focus");
    await act(async () => { dispatch(container, retry, "click"); });
    assert.equal(pending.length, 5, "retry activates a new request");
    assert.match(text(), /Loading this week's numbers/);
    await answer(4, { status: "success", views: 43, newFollowers: 8, vibesViewed: 14, topVibes: [] });
    assert.match(text(), /43/); assert.match(text(), /8/);
  } finally {
    await act(async () => { root.unmount(); });
    document.body.removeChild(container);
    globalThis.fetch = originalFetch;
  }
});
