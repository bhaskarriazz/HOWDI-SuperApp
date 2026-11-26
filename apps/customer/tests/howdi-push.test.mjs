import test from "node:test";
import assert from "node:assert/strict";
import {
  HOWDI_FCM_ACTIVE_KEY,
  HOWDI_FCM_ACCOUNT_KEY,
  HOWDI_FCM_REGISTER_PATH,
  HOWDI_FCM_TOKEN_KEY,
  accountScopeForPush,
  createPushWorkflow,
  getFirebaseWebConfig,
  hasRootServiceWorkerConflict,
  isSecurePushContext,
  notificationTag,
  readPushSession,
  revokePushAtSessionBoundary,
  safeNotificationRoute,
  samePushSession,
} from "../src/v8/push/push-core.mjs";

function storage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    snapshot: () => Object.fromEntries(values),
  };
}

const alice = { id: 41, public_username: "@alice" };
const bob = { id: 42, public_username: "@bob" };
const registered = { ok: true, registered: true };
const revoked = { ok: true, revoked: true };

test("Firebase web config requires every public app value and VAPID key", () => {
  assert.equal(getFirebaseWebConfig({ VITE_FIREBASE_API_KEY: "public" }), null);
  const values = Object.fromEntries(["API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "MESSAGING_SENDER_ID", "APP_ID", "VAPID_KEY"].map((key) => [`VITE_FIREBASE_${key}`, "value"]));
  assert.deepEqual(getFirebaseWebConfig(values), {
    apiKey: "value", authDomain: "value", projectId: "value", messagingSenderId: "value", appId: "value", vapidKey: "value",
  });
});

test("push account scope uses stable account identity and never public display text", () => {
  assert.equal(accountScopeForPush(alice), "id:41");
  assert.equal(accountScopeForPush({ public_username: "@alice" }), "handle:alice");
  assert.equal(accountScopeForPush({ public_username: "invalid handle" }), "");
});

test("secure context and notification routes fail safely", () => {
  assert.equal(isSecurePushContext({ protocol: "https:" }), true);
  assert.equal(isSecurePushContext({ protocol: "http:", hostname: "localhost" }), true);
  assert.equal(isSecurePushContext({ protocol: "http:", hostname: "howdi.test" }), false);
  assert.equal(safeNotificationRoute("/connect/messages?thread=7", "https://beta.howdi.in"), "/connect/messages?thread=7");
  assert.equal(safeNotificationRoute("https://evil.test/login", "https://beta.howdi.in"), "/");
  assert.equal(safeNotificationRoute("//evil.test/path", "https://beta.howdi.in"), "/");
  assert.equal(safeNotificationRoute("/\\evil.test", "https://beta.howdi.in"), "/");
});

test("push registration preserves nested workers and blocks replacing another root worker", () => {
  const origin = "https://beta.howdi.in";
  const nestedWorker = { scope: `${origin}/learn/`, active: { scriptURL: `${origin}/learn/sw.js` } };
  const howdiWorker = { scope: `${origin}/`, active: { scriptURL: `${origin}/howdi-fcm-sw.js` } };
  const otherRootWorker = { scope: `${origin}/`, active: { scriptURL: `${origin}/sw.js` } };
  assert.equal(hasRootServiceWorkerConflict([nestedWorker], origin), false);
  assert.equal(hasRootServiceWorkerConflict([howdiWorker], origin), false);
  assert.equal(hasRootServiceWorkerConflict([otherRootWorker], origin), true);
});

test("notification tags deduplicate repeated provider payloads", () => {
  const payload = { notification: { title: "Message", body: "Hello" }, data: { route: "/messages" } };
  assert.equal(notificationTag(payload), notificationTag(payload));
  assert.equal(notificationTag({ data: { notification_id: "push-7" } }), "howdi-push-7");
});

test("session snapshot is absent for guest or incomplete identity", () => {
  assert.equal(readPushSession(storage()), null);
  assert.equal(readPushSession(storage({ howdiSessionToken: "s", howdiUser: JSON.stringify({ name: "Guest" }) })), null);
  assert.deepEqual(readPushSession(storage({ howdiSessionToken: "s", howdiUser: JSON.stringify(alice) })), { token: "s", accountScope: "id:41" });
  assert.equal(samePushSession({ token: "s", accountScope: "id:41" }, { token: "s", accountScope: "id:42" }), false);
  assert.equal(samePushSession(null, null), true);
});

test("enable requires permission and never stores a token before authenticated confirmation", async () => {
  const store = storage(); const calls = [];
  const workflow = createPushWorkflow({
    storage: store,
    registerServiceWorker: async () => ({ scope: "/" }),
    getToken: async () => "fcm-token-12345678901234567890",
    api: async (path, options) => { calls.push([path, options]); return { ok: true, registered: false }; },
    setWorkerActive: async () => true,
  });
  assert.equal((await workflow.enable({ user: alice, permission: "denied" })).code, "PERMISSION_DENIED");
  assert.equal((await workflow.enable({ user: alice, permission: "granted" })).code, "REGISTRATION_NOT_CONFIRMED");
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), null);
  assert.equal(calls[0][0], HOWDI_FCM_REGISTER_PATH);
});

test("enable rejects account A token for account B and unknown legacy token", async () => {
  let registeredCalls = 0; const deactivated = [];
  const base = {
    registerServiceWorker: async () => ({}), getToken: async () => "fcm-token-12345678901234567890",
    api: async () => { registeredCalls += 1; return registered; }, setWorkerActive: async (...args) => { deactivated.push(args); return true; },
  };
  const wrongAccount = createPushWorkflow({ ...base, storage: storage({ [HOWDI_FCM_TOKEN_KEY]: "old", [HOWDI_FCM_ACCOUNT_KEY]: "id:41" }) });
  assert.equal((await wrongAccount.enable({ user: bob, permission: "granted" })).code, "ACCOUNT_SCOPE_MISMATCH");
  const unknown = createPushWorkflow({ ...base, storage: storage({ [HOWDI_FCM_TOKEN_KEY]: "old" }) });
  assert.equal((await unknown.enable({ user: alice, permission: "granted" })).code, "TOKEN_SCOPE_UNKNOWN");
  assert.equal(registeredCalls, 0);
  assert.equal(deactivated.length, 2);
});

test("enable stores account-bound token only after backend and worker confirm", async () => {
  const store = storage(); const calls = [];
  const workflow = createPushWorkflow({
    storage: store,
    registerServiceWorker: async () => ({ scope: "/" }),
    getToken: async () => "fcm-token-12345678901234567890",
    api: async (path, options) => { calls.push([path, options]); return registered; },
    setWorkerActive: async (enabled, scope) => enabled && scope === "id:41",
  });
  const result = await workflow.enable({ user: alice, permission: "granted" });
  assert.deepEqual(result, { ok: true, code: "REGISTERED" });
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), "fcm-token-12345678901234567890");
  assert.equal(store.getItem(HOWDI_FCM_ACCOUNT_KEY), "id:41");
  assert.equal(store.getItem(HOWDI_FCM_ACTIVE_KEY), "1");
  assert.equal(calls[0][1].body.platform, "WEB");
});

test("worker-state failure compensates by deleting server and browser tokens", async () => {
  const store = storage(); const calls = []; let deleted = 0;
  const workflow = createPushWorkflow({
    storage: store,
    registerServiceWorker: async () => ({}), getToken: async () => "fcm-token-12345678901234567890",
    api: async (path, options) => { calls.push(options.method || "POST"); return options.method === "DELETE" ? revoked : registered; },
    deleteMessagingToken: async () => { deleted += 1; return true; }, setWorkerActive: async (enabled) => enabled ? false : true,
  });
  assert.equal((await workflow.enable({ user: alice, permission: "granted" })).code, "WORKER_STATE_UNAVAILABLE");
  assert.deepEqual(calls, ["POST", "DELETE"]);
  assert.equal(deleted, 1);
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), null);
});

test("session change after registration compensates and does not retain token", async () => {
  const store = storage(); const methods = []; let active = true;
  const workflow = createPushWorkflow({
    storage: store, registerServiceWorker: async () => ({}), getToken: async () => "fcm-token-12345678901234567890",
    api: async (_path, options) => { methods.push(options.method || "POST"); return options.method === "DELETE" ? revoked : registered; },
    deleteMessagingToken: async () => true, setWorkerActive: async () => true,
  });
  const result = await workflow.enable({ user: alice, permission: "granted", isCurrent: () => { const current = active; active = false; return current; } });
  assert.equal(result.code, "SESSION_CHANGED");
  assert.deepEqual(methods, ["POST", "DELETE"]);
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), null);
});

test("disable requires confirmed server revoke and keeps retry state on failure", async () => {
  const token = "fcm-token-12345678901234567890";
  const store = storage({ [HOWDI_FCM_TOKEN_KEY]: token, [HOWDI_FCM_ACCOUNT_KEY]: "id:41", [HOWDI_FCM_ACTIVE_KEY]: "1" });
  const workflow = createPushWorkflow({ storage: store, api: async () => revoked, setWorkerActive: async () => true });
  const result = await workflow.disable({ user: alice, api: async () => ({ ok: false, revoked: false }) });
  assert.equal(result.code, "REVOCATION_NOT_CONFIRMED");
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), token);
  assert.equal(store.getItem(HOWDI_FCM_ACTIVE_KEY), "1");
});

test("disable does not claim success when worker off state is unconfirmed", async () => {
  const token = "fcm-token-12345678901234567890"; let apiCalls = 0;
  const store = storage({ [HOWDI_FCM_TOKEN_KEY]: token, [HOWDI_FCM_ACCOUNT_KEY]: "id:41", [HOWDI_FCM_ACTIVE_KEY]: "1" });
  const workflow = createPushWorkflow({ storage: store, setWorkerActive: async () => false });
  const result = await workflow.disable({ user: alice, api: async () => { apiCalls += 1; return revoked; } });
  assert.equal(result.code, "WORKER_STATE_UNAVAILABLE");
  assert.equal(apiCalls, 0);
  assert.equal(store.getItem(HOWDI_FCM_ACTIVE_KEY), "1");
});

test("disable revokes before clearing local token and active state", async () => {
  const token = "fcm-token-12345678901234567890"; const calls = [];
  const store = storage({ [HOWDI_FCM_TOKEN_KEY]: token, [HOWDI_FCM_ACCOUNT_KEY]: "id:41", [HOWDI_FCM_ACTIVE_KEY]: "1" });
  const workflow = createPushWorkflow({ storage: store, setWorkerActive: async (enabled) => { calls.push(`worker:${enabled}`); return true; }, deleteMessagingToken: async () => { calls.push("delete-firebase"); return true; } });
  const result = await workflow.disable({ user: alice, api: async (_path, options) => { calls.push(`api:${options.method}`); return revoked; } });
  assert.equal(result.ok, true);
  assert.deepEqual(calls, ["worker:false", "api:DELETE", "delete-firebase"]);
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), null);
  assert.equal(store.getItem(HOWDI_FCM_ACTIVE_KEY), "0");
});

test("account A to B revokes with A's session before clearing its token", async () => {
  const token = "fcm-token-12345678901234567890";
  const store = storage({ [HOWDI_FCM_TOKEN_KEY]: token, [HOWDI_FCM_ACCOUNT_KEY]: "id:41", [HOWDI_FCM_ACTIVE_KEY]: "1" });
  const order = [];
  const result = await revokePushAtSessionBoundary({
    previous: { token: "session-a", accountScope: "id:41" },
    token, accountScope: "id:41", storage: store,
    stopWorker: async () => { order.push("worker-off"); return true; },
    revoke: async (oldSession, fcmToken) => { order.push(`revoke:${oldSession.token}:${fcmToken}`); return true; },
  });
  assert.deepEqual(result, { ok: true, code: "REVOKED" });
  assert.deepEqual(order, ["worker-off", `revoke:session-a:${token}`]);
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), null);
});

test("failed account A revocation keeps A binding inactive and blocks B adoption", async () => {
  const token = "fcm-token-12345678901234567890";
  const store = storage({ [HOWDI_FCM_TOKEN_KEY]: token, [HOWDI_FCM_ACCOUNT_KEY]: "id:41", [HOWDI_FCM_ACTIVE_KEY]: "1" });
  const result = await revokePushAtSessionBoundary({
    previous: { token: "session-a", accountScope: "id:41" },
    token, accountScope: "id:41", storage: store,
    stopWorker: async () => true,
    revoke: async () => false,
  });
  assert.deepEqual(result, { ok: false, code: "REVOCATION_UNCONFIRMED" });
  assert.equal(store.getItem(HOWDI_FCM_TOKEN_KEY), token);
  assert.equal(store.getItem(HOWDI_FCM_ACCOUNT_KEY), "id:41");
  assert.equal(store.getItem(HOWDI_FCM_ACTIVE_KEY), "0");
  const b = createPushWorkflow({ storage: store, api: async () => registered, setWorkerActive: async () => true });
  assert.equal((await b.enable({ user: bob, permission: "granted" })).code, "ACCOUNT_SCOPE_MISMATCH");
});
