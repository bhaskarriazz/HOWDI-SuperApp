import {
  HOWDI_FCM_ACCOUNT_KEY,
  HOWDI_FCM_ACTIVE_KEY,
  HOWDI_FCM_TOKEN_KEY,
  HOWDI_FCM_WORKER,
  accountScopeForPush,
  createPushWorkflow,
  getFirebaseWebConfig,
  isSecurePushContext,
  notificationTag,
  readPushSession,
  revokePushAtSessionBoundary,
  safeNotificationRoute,
  samePushSession,
} from "./push-core.mjs";

const env = import.meta.env || {};
const config = getFirebaseWebConfig(env);
let messagingPromise;
let firebaseAppApi;
let firebaseMessagingApi;
let foregroundStop = null;
let foregroundSessionKey = "";
let currentSession = readPushSession();
let currentFcmToken = "";
let currentFcmScope = "";
let runtimeStarted = false;

try {
  currentFcmToken = localStorage.getItem(HOWDI_FCM_TOKEN_KEY) || "";
  currentFcmScope = localStorage.getItem(HOWDI_FCM_ACCOUNT_KEY) || "";
} catch { /* push stays disabled when storage is unavailable */ }

function apiBase() {
  const configured = String(env.VITE_API_BASE_URL || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  return globalThis.location?.origin || "";
}

function messaging() {
  if (!messagingPromise) messagingPromise = (async () => {
    if (!config || !globalThis.isSecureContext) return null;
    [firebaseAppApi, firebaseMessagingApi] = await Promise.all([import("firebase/app"), import("firebase/messaging")]);
    if (!(await firebaseMessagingApi.isSupported())) return null;
    const app = firebaseAppApi.getApps().find((entry) => entry.name === "howdi-web-push") || firebaseAppApi.initializeApp({
      apiKey: config.apiKey,
      authDomain: config.authDomain,
      projectId: config.projectId,
      messagingSenderId: config.messagingSenderId,
      appId: config.appId,
    }, "howdi-web-push");
    return firebaseMessagingApi.getMessaging(app);
  })().catch(() => null);
  return messagingPromise;
}

async function workerRegistration() {
  if (!globalThis.navigator?.serviceWorker || !isSecurePushContext(globalThis)) {
    throw Object.assign(new Error("Web push needs a supported browser and secure origin."), { code: "PUSH_UNSUPPORTED" });
  }
  try { await globalThis.__howdiServiceWorkerCleanup; } catch { /* registration performs its own conflict check below */ }
  const registrations = await navigator.serviceWorker.getRegistrations();
  const conflict = registrations.find((registration) => {
    const script = registration.active?.scriptURL || registration.waiting?.scriptURL || registration.installing?.scriptURL || "";
    try { return script && new URL(script).origin === location.origin && new URL(script).pathname !== HOWDI_FCM_WORKER; }
    catch { return Boolean(script); }
  });
  if (conflict) throw Object.assign(new Error("Another service worker controls this site. Push setup is paused to avoid replacing it."), { code: "SERVICE_WORKER_CONFLICT" });
  return navigator.serviceWorker.register(HOWDI_FCM_WORKER, { scope: "/", updateViaCache: "none" });
}

function workerCommand(type, detail = {}) {
  return new Promise((resolve) => {
    const registration = navigator.serviceWorker?.getRegistration
      ? navigator.serviceWorker.getRegistration(HOWDI_FCM_WORKER).catch(() => null)
      : Promise.resolve(null);
    registration.then((reg) => {
      const target = reg?.active || reg?.waiting || reg?.installing || navigator.serviceWorker?.controller;
      // No registration means there is no background handler to display a
      // notification, so an off transition is already safe.
      if (!target) return resolve(!reg);
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(false); }, 1200);
      channel.port1.onmessage = (event) => { clearTimeout(timer); channel.port1.close(); resolve(event.data?.ok === true); };
      target.postMessage({ type, ...detail }, [channel.port2]);
    }).catch(() => resolve(false));
  });
}

async function activeNotificationRegistration() {
  const registration = await navigator.serviceWorker.getRegistration(HOWDI_FCM_WORKER).catch(() => null);
  return registration;
}

export function createHowdiPushWorkflow({ api, storage = globalThis.localStorage } = {}) {
  return createPushWorkflow({
    api,
    storage,
    registerServiceWorker: workerRegistration,
    getToken: async (registration) => {
      if (!config) throw Object.assign(new Error("Firebase Web Messaging is not configured."), { code: "FIREBASE_CONFIG_MISSING" });
      const instance = await messaging();
      if (!instance) throw Object.assign(new Error("This browser does not support Firebase Web Messaging."), { code: "MESSAGING_UNSUPPORTED" });
      return firebaseMessagingApi.getToken(instance, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
    },
    deleteMessagingToken: async () => {
      const instance = await messaging();
      return instance ? firebaseMessagingApi.deleteToken(instance) : false;
    },
    setWorkerActive: (enabled, accountScope) => workerCommand("HOWDI_PUSH_STATE", { enabled: Boolean(enabled), accountScope: String(accountScope || "") }),
  });
}

export async function enableHowdiPush({ user, api, isCurrent = () => true }) {
  if (!config) return { ok: false, code: "FIREBASE_CONFIG_MISSING" };
  if (!globalThis.Notification || Notification.permission !== "granted") return { ok: false, code: globalThis.Notification?.permission === "denied" ? "PERMISSION_DENIED" : "PERMISSION_REQUIRED" };
  const result = await createHowdiPushWorkflow({ api }).enable({ user, permission: Notification.permission, isCurrent });
  if (result.ok) {
    try { currentFcmToken = localStorage.getItem(HOWDI_FCM_TOKEN_KEY) || ""; currentFcmScope = localStorage.getItem(HOWDI_FCM_ACCOUNT_KEY) || ""; currentSession = readPushSession(); } catch {}
  }
  return result;
}

export async function disableHowdiPush({ user, api }) {
  const result = await createHowdiPushWorkflow({ api }).disable({ user, api });
  if (result.ok) {
    foregroundStop?.(); foregroundStop = null; foregroundSessionKey = "";
    currentFcmToken = ""; currentFcmScope = "";
  }
  return result;
}

function notifyForeground(payload, expectedScope) {
  const active = readPushSession();
  let optedIn = false;
  try { optedIn = localStorage.getItem(HOWDI_FCM_ACTIVE_KEY) === "1" && localStorage.getItem(HOWDI_FCM_ACCOUNT_KEY) === expectedScope && Boolean(localStorage.getItem(HOWDI_FCM_TOKEN_KEY)); } catch {}
  if (!optedIn || !active || active.accountScope !== expectedScope || !samePushSession(active, currentSession)) return;
  const note = payload?.notification || {};
  const data = payload?.data || {};
  const title = String(note.title || "HOWDI").slice(0, 100);
  const body = String(note.body || "").slice(0, 500);
  const route = safeNotificationRoute(data.route, globalThis.location?.origin);
  void activeNotificationRegistration().then((registration) => registration?.showNotification(title, {
    body,
    icon: "/icons/howdi-icon-192.png",
    tag: notificationTag(payload),
    renotify: false,
    data: { route },
  }));
}

async function attachForeground() {
  const storedToken = (() => { try { return localStorage.getItem(HOWDI_FCM_TOKEN_KEY) || ""; } catch { return ""; } })();
  const storedScope = (() => { try { return localStorage.getItem(HOWDI_FCM_ACCOUNT_KEY) || ""; } catch { return ""; } })();
  const activeOptIn = (() => { try { return localStorage.getItem(HOWDI_FCM_ACTIVE_KEY) === "1"; } catch { return false; } })();
  const active = readPushSession();
  const nextKey = active ? `${active.accountScope}:${active.token}` : "";
  if (foregroundStop && foregroundSessionKey === nextKey && activeOptIn && storedScope === active.accountScope && storedToken) return;
  foregroundStop?.(); foregroundStop = null; foregroundSessionKey = "";
  if (!config || !active || !activeOptIn || active.accountScope !== storedScope || !storedToken || globalThis.Notification?.permission !== "granted") {
    if (activeOptIn && storedToken && active && active.accountScope === storedScope && globalThis.Notification?.permission !== "granted") {
      try { localStorage.setItem(HOWDI_FCM_ACTIVE_KEY, "0"); } catch {}
      void workerCommand("HOWDI_PUSH_STATE", { enabled: false, accountScope: "" });
      const response = await fetch(`${apiBase()}/api/push/v1/tokens`, {
        method: "DELETE", cache: "no-store", credentials: "same-origin",
        headers: { Authorization: `Bearer ${active.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ token: storedToken }),
      }).catch(() => null);
      const result = await response?.json().catch(() => ({}));
      if (response?.ok && result?.ok === true && result?.revoked === true) {
        try { localStorage.removeItem(HOWDI_FCM_TOKEN_KEY); localStorage.removeItem(HOWDI_FCM_ACCOUNT_KEY); } catch {}
        currentFcmToken = ""; currentFcmScope = "";
      }
    }
    if (storedScope && active?.accountScope !== storedScope) void workerCommand("HOWDI_PUSH_STATE", { enabled: false, accountScope: "" });
    return;
  }
  const instance = await messaging();
  if (!instance || !samePushSession(active, currentSession)) return;
  let registration;
  try { registration = await workerRegistration(); } catch { return; }
  const workerReady = await workerCommand("HOWDI_PUSH_STATE", { enabled: true, accountScope: active.accountScope });
  if (!workerReady || !samePushSession(readPushSession(), active)) return;

  // Refresh the signed-in browser token through the existing authenticated
  // route, including on return visits so last_seen and server revocation recover.
  let refreshed = "";
  try {
    refreshed = String(await getToken(instance, { vapidKey: config.vapidKey, serviceWorkerRegistration: registration }) || "").trim();
    if (refreshed) {
      const response = await fetch(`${apiBase()}/api/push/v1/tokens`, {
        method: "POST", cache: "no-store", credentials: "same-origin",
        headers: { Authorization: `Bearer ${active.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ token: refreshed, platform: "WEB", appBundle: "in.howdi.superapp.customer-web" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.ok !== true || result?.registered !== true) return;
      if (!samePushSession(readPushSession(), active)) {
        await fetch(`${apiBase()}/api/push/v1/tokens`, {
          method: "DELETE", cache: "no-store", credentials: "same-origin",
          headers: { Authorization: `Bearer ${active.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ token: refreshed }),
        }).catch(() => {});
        return;
      }
      if (refreshed !== storedToken) {
        try { localStorage.setItem(HOWDI_FCM_TOKEN_KEY, refreshed); localStorage.setItem(HOWDI_FCM_ACCOUNT_KEY, active.accountScope); }
        catch {
          await fetch(`${apiBase()}/api/push/v1/tokens`, {
            method: "DELETE", cache: "no-store", credentials: "same-origin",
            headers: { Authorization: `Bearer ${active.token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ token: refreshed }),
          }).catch(() => {});
          return;
        }
        void fetch(`${apiBase()}/api/push/v1/tokens`, {
          method: "DELETE", cache: "no-store", credentials: "same-origin",
          headers: { Authorization: `Bearer ${active.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ token: storedToken }),
        }).catch(() => {});
      }
      currentFcmToken = refreshed; currentFcmScope = active.accountScope;
    } else if (!refreshed) return;
  } catch { return; }

  if (!samePushSession(readPushSession(), active)) return;
  currentFcmToken = refreshed || storedToken; currentFcmScope = active.accountScope;
  foregroundStop = firebaseMessagingApi.onMessage(instance, (payload) => notifyForeground(payload, active.accountScope));
  foregroundSessionKey = nextKey;
}

async function logoutPreviousSession(previous, token, scope) {
  if (!previous?.token || !token || scope !== previous.accountScope) return false;
  try {
    const response = await fetch(`${apiBase()}/api/auth/logout`, {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { Authorization: `Bearer ${previous.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fcm_token: token }),
    });
    const result = await response.json().catch(() => ({}));
    return response.ok && result?.status === "success";
  } catch { return false; }
}

async function reconcileSession() {
  const next = readPushSession();
  if (samePushSession(currentSession, next)) { await attachForeground(); return; }
  const previous = currentSession;
  foregroundStop?.(); foregroundStop = null;

  let token = ""; let scope = "";
  try {
    token = localStorage.getItem(HOWDI_FCM_TOKEN_KEY) || "";
    scope = localStorage.getItem(HOWDI_FCM_ACCOUNT_KEY) || "";
  } catch { /* keep app session transition independent from local storage */ }

  if (token && !scope && previous?.accountScope) scope = previous.accountScope;
  if (!token && currentFcmToken) { token = currentFcmToken; scope = currentFcmScope; }
  // The old token stays bound to the old account unless /logout confirms the
  // revocation. That blocks account B from inheriting account A's device token.
  let pushStorage;
  try { pushStorage = globalThis.localStorage; } catch { pushStorage = null; }
  const boundaryResult = await revokePushAtSessionBoundary({
    previous,
    token,
    accountScope: scope,
    storage: pushStorage,
    stopWorker: () => workerCommand("HOWDI_PUSH_STATE", { enabled: false, accountScope: "" }),
    revoke: logoutPreviousSession,
  });
  if (boundaryResult.ok && token) { currentFcmToken = ""; currentFcmScope = ""; }
  else if (token) { currentFcmToken = token; currentFcmScope = scope; }

  currentSession = next;
  await attachForeground();
}

export function startHowdiPushRuntime() {
  if (runtimeStarted || typeof window === "undefined") return;
  runtimeStarted = true;
  currentSession = readPushSession();
  try {
    const storedScope = localStorage.getItem(HOWDI_FCM_ACCOUNT_KEY) || "";
    if (storedScope && currentSession?.accountScope !== storedScope) {
      localStorage.setItem(HOWDI_FCM_ACTIVE_KEY, "0");
      void workerCommand("HOWDI_PUSH_STATE", { enabled: false, accountScope: "" });
    }
  } catch {}
  const onBoundary = () => { void reconcileSession(); };
  window.addEventListener("howdi:auth-change", onBoundary);
  window.addEventListener("howdi:user", onBoundary);
  window.addEventListener("storage", onBoundary);
  // Some legacy session-expiry paths update localStorage in the same tab
  // without an event. Poll only the two auth keys, never retain another token.
  const timer = window.setInterval(() => {
    const next = readPushSession();
    if (!samePushSession(next, currentSession)) void reconcileSession();
  }, 2500);
  window.addEventListener("pagehide", () => { clearInterval(timer); foregroundStop?.(); foregroundStop = null; }, { once: true });
  window.addEventListener("pageshow", () => { void reconcileSession(); });
  void attachForeground();
}

export const howdiPushCapabilities = Object.freeze({
  get configured() { return Boolean(config); },
  get supported() { return Boolean(config && globalThis.isSecureContext && globalThis.navigator?.serviceWorker && globalThis.Notification); },
  accountScopeForPush,
});
