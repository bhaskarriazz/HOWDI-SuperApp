import assert from "node:assert/strict";
import { installDom, find, dispatch } from "./mini-dom.mjs";

export const PROFILE_ROUTE = "/api/kisan/profile";
export const KISAN_ACCOUNT_A = { username: "farmer_a", authEpoch: 10, sessionBoundary: "kisan-a" };
export const KISAN_ACCOUNT_B = { username: "farmer_b", authEpoch: 11, sessionBoundary: "kisan-b" };

export async function withKisanHandoff(run) {
  const { document } = installDom();
  const bodyClasses = new Set();
  document.body.classList = { add: (name) => bodyClasses.add(name), remove: (name) => bodyClasses.delete(name) };
  document.querySelector = () => null; // A mounted Kisan screen has no host shell header in this fixture.
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { loadModule } = await import("./load-jsx.mjs");
  const { K01, K03, getKisanScope } = await loadModule("./src/v8/zen/roles/ZenKisan.jsx");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const fetchBefore = globalThis.fetch;
  const profiles = new Map();
  const requests = [];
  const routes = [];
  const handoffs = [];
  const previews = [];
  const navigate = (screen, params) => handoffs.push({ screen, params });
  const reply = (area) => ({ ok: true, status: 200, json: async () => ({ profile: area ? { location_text: area } : null }) });

  globalThis.fetch = (url, options = {}) => {
    assert.equal(url, PROFILE_ROUTE);
    assert.equal(options.method ?? "GET", "GET");
    const token = options.headers?.Authorization;
    requests.push({ token, signal: options.signal });
    const profile = profiles.get(token);
    return Promise.resolve(profile).then(reply);
  };

  function context(account, { legacy = false } = {}) {
    const token = account?.username ? "Bearer fixture-" + account.username : null;
    return {
      user: account?.username ? { username: account.username, full_name: account.username } : null,
      authEpoch: account?.authEpoch,
      sessionBoundary: account?.sessionBoundary,
      headers: () => token ? { Authorization: token } : {},
      ...(legacy ? {} : { openZen: (...args) => routes.push({ kind: "zen", args }) }),
      openArea: (...args) => routes.push({ kind: "legacy", args }),
    };
  }

  try {
    await run({
      context, getKisanScope, requests, routes, handoffs, previews,
      profile: (account, area) => profiles.set("Bearer fixture-" + account.username, area),
      visibleText: () => container.textContent,
      show: (screen, ctx, params) => act(async () => {
        root.render(createElement(screen === "K01" ? K01 : K03, {
          ctx, params, go: navigate, back: () => {}, say: (message) => previews.push(message),
        }));
      }),
      press: (label) => act(async () => {
        const button = find(container, (node) => node.tagName === "BUTTON" && node.textContent.trim() === label);
        assert.ok(button, `Missing mounted Kisan action: ${label}`);
        dispatch(container, button, "click");
      }),
      settle: (resolve) => act(async () => { resolve(); }),
    });
  } finally {
    await act(async () => root.unmount());
    document.body.removeChild(container);
    globalThis.fetch = fetchBefore;
  }
}
