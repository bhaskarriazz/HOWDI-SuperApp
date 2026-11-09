// Q-012B: session that ends while the app is open. Run: node apps/customer/tests/zen-session-ended.test.mjs
// Unit test of the decision rules only (injected storage, fetch and reload). The browser journey is in q012b-regression/run-journeys.mjs (J8).
import assert from "node:assert/strict";
import { accountKeyOf, endSessionIfRefused, isRefused } from "../src/v8/zen/sessionEnded.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log(`ok - ${name}`); };
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, has: (k) => m.has(k) }; };
const env = ({ status, token = "t-A", fail = false, swap = null } = {}) => {
  const e = { localStorage: store(token ? { howdiSessionToken: token, howdiUser: "{}" } : {}), sessionStorage: store(), calls: [], reloads: 0, released: 0 };
  e.fetch = async (url, init) => { e.calls.push({ url, auth: init.headers.Authorization }); if (swap) e.localStorage.setItem("howdiSessionToken", swap); if (fail) throw new TypeError("Failed to fetch"); return { status }; };
  e.reload = () => { e.reloads += 1; }; e.release = () => { e.released += 1; };
  return e;
};
const refused = Object.assign(new Error("Session expired"), { status: 401 });

await test("only a 401 counts as refused", () => { assert.equal(isRefused(refused), true); assert.equal(isRefused({ status: 403 }), false); assert.equal(isRefused({ status: 500 }), false); assert.equal(isRefused(null), false); });
await test("a non-401 error never checks the session", async () => { const e = env({ status: 401 }); assert.equal(await endSessionIfRefused({ status: 500 }, { env: e }), false); assert.equal(e.calls.length, 0); });
await test("server refuses the session too: token and member removed, caches released, sign-in flag set, one reload", async () => {
  const e = env({ status: 401 }); assert.equal(await endSessionIfRefused(refused, { apiBase: "http://api.test/", env: e }), true);
  assert.deepEqual(e.calls, [{ url: "http://api.test/api/profile/me", auth: "Bearer t-A" }]);
  assert.equal(e.localStorage.has("howdiSessionToken"), false); assert.equal(e.localStorage.has("howdiUser"), false);
  assert.equal(e.released, 1); assert.equal(e.sessionStorage.getItem("howdiPostLogout"), "1"); assert.equal(e.reloads, 1);
});
await test("403 on the session check also ends the session (same rule as app start-up)", async () => { const e = env({ status: 403 }); assert.equal(await endSessionIfRefused(refused, { env: e }), true); assert.equal(e.reloads, 1); });
await test("session still valid: one refused endpoint does not sign the member out", async () => { const e = env({ status: 200 }); assert.equal(await endSessionIfRefused(refused, { env: e }), false); assert.equal(e.localStorage.getItem("howdiSessionToken"), "t-A"); assert.equal(e.reloads, 0); assert.equal(e.released, 0); });
await test("server error on the check does not sign the member out", async () => { const e = env({ status: 503 }); assert.equal(await endSessionIfRefused(refused, { env: e }), false); assert.equal(e.localStorage.has("howdiSessionToken"), true); assert.equal(e.reloads, 0); });
await test("network failure on the check does not sign the member out", async () => { const e = env({ fail: true }); assert.equal(await endSessionIfRefused(refused, { env: e }), false); assert.equal(e.localStorage.has("howdiSessionToken"), true); assert.equal(e.reloads, 0); });
await test("no stored token: nothing is sent", async () => { const e = env({ status: 401, token: "" }); assert.equal(await endSessionIfRefused(refused, { env: e }), false); assert.equal(e.calls.length, 0); });
await test("a new sign-in during the check is left alone (token changed)", async () => { const e = env({ status: 401, swap: "t-B" }); assert.equal(await endSessionIfRefused(refused, { env: e }), false); assert.equal(e.localStorage.getItem("howdiSessionToken"), "t-B"); assert.equal(e.reloads, 0); assert.equal(e.released, 0); });
await test("several refused requests at once run one check and one reload", async () => {
  const e = env({ status: 401 }); const r = await Promise.all([endSessionIfRefused(refused, { env: e }), endSessionIfRefused(refused, { env: e }), endSessionIfRefused(refused, { env: e })]);
  assert.deepEqual(r, [true, true, true]); assert.equal(e.calls.length, 1); assert.equal(e.reloads, 1);
});
await test("account key: id, then public handle, then username, email, phone", () => {
  assert.equal(accountKeyOf({ id: 7, public_username: "asha_a" }), "id:7");
  assert.equal(accountKeyOf({ public_username: "Asha_A", email: "a@example.com" }), "public_username:asha_a");
  assert.equal(accountKeyOf({ public_username: null, email: "A@Example.com", phone: "9000000011" }), "email:a@example.com");
  assert.equal(accountKeyOf({ public_username: "", phone: "9000000011" }), "phone:9000000011");
});
await test("account key: two new accounts with no handle and no id get different keys", () => {
  const a = accountKeyOf({ full_name: "Nila New", public_username: null, email: "9000000033@howdi.local", phone: "9000000033" });
  const b = accountKeyOf({ full_name: "Omar Other", public_username: null, email: "9000000044@howdi.local", phone: "9000000044" });
  assert.notEqual(a, b);
});
await test("account key: guest is empty; a member with no usable field still counts as signed in", () => { assert.equal(accountKeyOf(null), ""); assert.equal(accountKeyOf(undefined), ""); assert.equal(accountKeyOf({ full_name: "X" }), "signed-in"); });

// ---- the transport (zenApi) starts the check only for a refused READ
const { zenApi } = await import("../src/v8/zen/zenApi.js");
const globals = (status) => {
  const g = { reloads: 0, calls: [] };
  globalThis.localStorage = store({ howdiSessionToken: "t-A", howdiUser: "{}" }); globalThis.sessionStorage = store();
  globalThis.window = { location: { reload: () => { g.reloads += 1; } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  g.fetchImpl = async (url, init = {}) => { g.calls.push({ url, method: init.method || "GET", auth: init.headers?.Authorization });
    if (String(url).endsWith("/api/profile/me")) return { ok: status === 200, status, json: async () => ({}) };
    return { ok: false, status: g.next, json: async () => ({ message: "Session expired" }) }; };
  return g;
};
const settle = () => new Promise((r) => setTimeout(r, 20));
const call = async (g, status, method = "GET") => { g.next = status; let err = null; try { await zenApi({ apiBase: "http://api.test", getAuthHeaders: () => ({ Authorization: "Bearer t-A" }), fetchImpl: g.fetchImpl }, "/api/addresses/me", { method }); } catch (e) { err = e; } await settle(); return err; };
await test("zenApi: a refused read is still returned to the caller with its status", async () => { const g = globals(200); const e = await call(g, 401); assert.equal(e?.status, 401); assert.equal(e?.message, "Session expired"); });
await test("zenApi: refused read + session refused -> signed out once (token removed, reload)", async () => {
  const g = globals(401); await call(g, 401);
  assert.equal(g.calls.filter((c) => c.url.endsWith("/api/profile/me")).length, 1); assert.equal(globalThis.localStorage.has("howdiSessionToken"), false); assert.equal(g.reloads, 1);
});
await test("zenApi: refused read + session still valid -> member stays signed in", async () => { const g = globals(200); await call(g, 401); assert.equal(globalThis.localStorage.getItem("howdiSessionToken"), "t-A"); assert.equal(g.reloads, 0); });
await test("zenApi: a refused WRITE never starts the check (its form and message stay)", async () => { const g = globals(401); await call(g, 401, "PUT"); assert.equal(g.calls.some((c) => c.url.endsWith("/api/profile/me")), false); assert.equal(globalThis.localStorage.has("howdiSessionToken"), true); assert.equal(g.reloads, 0); });
await test("zenApi: a 403 or 500 read never starts the check", async () => { for (const st of [403, 500]) { const g = globals(401); await call(g, st); assert.equal(g.calls.some((c) => c.url.endsWith("/api/profile/me")), false, String(st)); assert.equal(g.reloads, 0); } });
delete globalThis.localStorage; delete globalThis.sessionStorage; delete globalThis.window;
console.log(`zen-session-ended: ${passed} passed`);
