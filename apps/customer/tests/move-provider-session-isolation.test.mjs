// Mount the real MoveProvider and capture committed renders while authenticated sessions change.
// No network, browser, or new dependency.
import assert from "node:assert/strict";
import { installDom, dispatch } from "./lib/mini-dom.mjs";
const { document } = installDom();
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { loadModule } = await import("./lib/load-jsx.mjs");
const { MoveProvider, useMove } = await loadModule("./src/v8/zen/move/moveCore.jsx");
const { act, createElement: h, useLayoutEffect } = React;

let pass = 0;
const t = async (name, fn) => { await fn(); pass += 1; console.log("ok -", name); };
const storeFor = () => {
  let token = "";
  let serial = 0;
  return {
    login: (who) => { token = `${who}-${++serial}-${"a1b2c3d4e5f6".repeat(4)}`; },
    headers: () => token ? { Authorization: `Bearer ${token}` } : {},
    who: () => token.split("-")[0] || "",
  };
};
const makeApi = (store) => {
  const calls = [];
  const api = (path) => new Promise((resolve, reject) => calls.push({ path, who: store.who(), resolve, reject }));
  return { api, calls };
};
const payload = (who, suffix = "") => ({
  config: { zone: `${who} zone${suffix}` },
  data: { rides: [{ code: `${who} ride${suffix}` }], applications: [] },
});
const answer = async (call, value, error) => act(async () => {
  if (error) call.reject(error);
  else call.resolve(value);
  await Promise.resolve();
});

await t("account and session changes hide prior data/drafts immediately, discard late responses, and retry within the new session", async () => {
  const store = storeFor();
  const { api, calls } = makeApi(store);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const commits = [];
  const root = createRoot(container);
  let pendingAction;
  function Probe() {
    const mv = useMove();
    useLayoutEffect(() => {
      commits.push(container.textContent);
    }, [mv]);
    return h("main", null,
      `zone=${mv.config?.zone || ""};ride=${mv.data?.rides?.[0]?.code || ""};status=${mv.status};stale=${mv.stale};error=${mv.error};pickup=${mv.draft.pickup}`,
      h("button", { onClick: () => mv.setDraft({ pickup: "A private draft" }) }, "Set draft"),
      h("button", { onClick: () => mv.refresh() }, "Retry"),
      h("button", { onClick: () => { pendingAction = mv.act("/applications/test"); } }, "Act"),
    );
  }
  const render = async (user) => act(async () => {
    root.render(h(MoveProvider, { ctx: { user: user ? { name: user } : null, headers: store.headers, api } }, h(Probe)));
  });
  const click = async (text) => act(async () => {
    const button = [...container.childNodes[0].childNodes].find((node) => node.tagName === "BUTTON" && node.textContent === text);
    assert.ok(button, `button ${text} exists`);
    dispatch(container, button, "click");
  });

  store.login("A");
  await render("A");
  assert.deepEqual(calls.map(({ who, path }) => [who, path]), [["A", "/api/v8/rides/config"], ["A", "/api/v8/rides"]]);
  const a = payload("A");
  await answer(calls[0], a.config);
  await answer(calls[1], a.data);
  assert.match(container.textContent, /A zone;ride=A ride/);
  await click("Set draft");
  assert.match(container.textContent, /pickup=A private draft/);

  await click("Retry");
  const oldRefresh = calls.slice(2, 4);
  assert.equal(oldRefresh.length, 2);
  store.login("B");
  const beforeSwitch = commits.length;
  await render("B");
  const firstBCommit = commits[beforeSwitch];
  assert.ok(firstBCommit, "captured first committed render under B");
  assert.doesNotMatch(firstBCommit, /A zone|A ride|A private draft/);
  assert.match(firstBCommit, /pickup=/, "draft resets on session change");
  assert.deepEqual(calls.slice(4, 6).map(({ who }) => who), ["B", "B"]);

  await answer(oldRefresh[0], { zone: "A late private config" });
  await answer(oldRefresh[1], { rides: [{ code: "A late private ride" }] });
  assert.doesNotMatch(container.textContent, /A zone|A ride|A late private/);
  const b = payload("B");
  await answer(calls[4], b.config);
  await answer(calls[5], b.data);
  assert.match(container.textContent, /B zone;ride=B ride/);
  assert.doesNotMatch(container.textContent, /A /);

  await click("Retry");
  const failingRetry = calls.slice(6, 8);
  await answer(failingRetry[0], { zone: "B zone" });
  await answer(failingRetry[1], null, new Error("temporary network failure"));
  assert.match(container.textContent, /status=ok;stale=true;error=temporary network failure/);
  assert.match(container.textContent, /B zone;ride=B ride/);
  assert.doesNotMatch(container.textContent, /A /);

  await click("Retry");
  const successfulRetry = calls.slice(8, 10);
  assert.deepEqual(successfulRetry.map(({ who }) => who), ["B", "B"]);
  const retried = payload("B", " refreshed");
  await answer(successfulRetry[0], retried.config);
  await answer(successfulRetry[1], retried.data);
  assert.match(container.textContent, /B zone refreshed;ride=B ride refreshed;status=ok;stale=false/);

  store.login("B"); // same account, new authenticated session
  const beforeReplacement = commits.length;
  await render("B");
  assert.doesNotMatch(commits[beforeReplacement], /B zone refreshed|B ride refreshed/);
  assert.deepEqual(calls.slice(10, 12).map(({ who }) => who), ["B", "B"]);
  await answer(calls[10], { zone: "B new-session zone" });
  await answer(calls[11], { rides: [{ code: "B new-session ride" }] });
  assert.match(container.textContent, /B new-session zone;ride=B new-session ride/);

  store.login("C");
  const beforeStorageSwitch = commits.length;
  await act(async () => globalThis.dispatchWindowEvent("storage"));
  assert.doesNotMatch(commits[beforeStorageSwitch], /B new-session zone|B new-session ride/);
  assert.deepEqual(calls.slice(12, 14).map(({ who }) => who), ["C", "C"]);
  await answer(calls[12], { zone: "C zone" });
  await answer(calls[13], { rides: [{ code: "C ride" }] });
  assert.match(container.textContent, /C zone;ride=C ride/);

  await click("Act");
  store.login("D");
  await act(async () => globalThis.dispatchWindowEvent("storage"));
  await answer(calls[14], { ok: true });
  assert.deepEqual(await pendingAction, { ok: false, error: "Session changed. Please retry." });
  assert.deepEqual(calls.slice(15, 17).map(({ who }) => who), ["D", "D"]);
  await answer(calls[15], { zone: "D zone" });
  await answer(calls[16], { rides: [{ code: "D ride" }] });
  assert.match(container.textContent, /D zone;ride=D ride/);
  assert.doesNotMatch(container.textContent, /B new-session|C zone|C ride/);

  await act(async () => root.unmount());
  document.body.removeChild(container);
});

console.log(`move-provider-session-isolation: ${pass} passed`);
