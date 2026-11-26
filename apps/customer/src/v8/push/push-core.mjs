export const HOWDI_FCM_TOKEN_KEY = "howdiFcmToken";
export const HOWDI_FCM_ACCOUNT_KEY = "howdiFcmAccount";
export const HOWDI_FCM_ACTIVE_KEY = "howdiPushEnabled";
export const HOWDI_FCM_WORKER = "/howdi-fcm-sw.js";
export const HOWDI_FCM_REGISTER_PATH = "/api/push/v1/tokens";

export function accountScopeForPush(user) {
  // Prefer the stable account identity exposed by the authenticated host. This
  // value is only a local comparison key; it is never sent to the push API.
  if (user?.id != null && String(user.id).trim()) return `id:${String(user.id).trim()}`;
  const raw = user?.public_username || user?.username || "";
  const handle = String(raw).trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_.-]{1,30}$/.test(handle) ? `handle:${handle}` : "";
}

export function getFirebaseWebConfig(env = {}) {
  const config = {
    apiKey: String(env.VITE_FIREBASE_API_KEY || "").trim(),
    authDomain: String(env.VITE_FIREBASE_AUTH_DOMAIN || "").trim(),
    projectId: String(env.VITE_FIREBASE_PROJECT_ID || "").trim(),
    messagingSenderId: String(env.VITE_FIREBASE_MESSAGING_SENDER_ID || "").trim(),
    appId: String(env.VITE_FIREBASE_APP_ID || "").trim(),
    vapidKey: String(env.VITE_FIREBASE_VAPID_KEY || "").trim(),
  };
  return Object.values(config).every(Boolean) ? config : null;
}

export function isSecurePushContext({ isSecureContext, protocol, hostname } = {}) {
  return isSecureContext === true || protocol === "https:" || hostname === "localhost" || hostname === "127.0.0.1";
}

export function hasRootServiceWorkerConflict(registrations = [], origin = "", workerPath = HOWDI_FCM_WORKER) {
  let rootScope;
  try { rootScope = new URL("/", origin).href; }
  catch { return true; }
  return registrations.some((registration) => {
    try {
      if (new URL(registration.scope).href !== rootScope) return false;
      const script = registration.active?.scriptURL || registration.waiting?.scriptURL || registration.installing?.scriptURL || "";
      if (!script) return true;
      const scriptUrl = new URL(script);
      return scriptUrl.origin !== origin || scriptUrl.pathname !== workerPath;
    } catch { return true; }
  });
}

export function safeNotificationRoute(raw, origin = "https://beta.howdi.in") {
  const value = String(raw || "").trim();
  if (!value || value.startsWith("//") || value.includes("\\")) return "/";
  try {
    const base = new URL(origin);
    const target = new URL(value, base);
    if (target.origin !== base.origin || !target.pathname.startsWith("/")) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}

const stableHash = (text) => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
};

export function notificationTag(payload = {}) {
  const data = payload.data || {};
  const supplied = data.notification_id || data.message_id || payload.messageId || payload.fcmMessageId;
  if (supplied && /^[A-Za-z0-9_.:-]{1,100}$/.test(String(supplied))) return `howdi-${supplied}`;
  const note = payload.notification || {};
  const route = safeNotificationRoute(data.route);
  return `howdi-${stableHash(`${String(note.title || "HOWDI")}|${String(note.body || "")}|${route}`)}`;
}

export function createPushWorkflow({
  getToken,
  registerServiceWorker,
  api,
  storage,
  deleteMessagingToken = async () => true,
  setWorkerActive = async () => {},
}) {
  async function enable({ user, permission, isCurrent = () => true }) {
    if (permission !== "granted") return { ok: false, code: permission === "denied" ? "PERMISSION_DENIED" : "PERMISSION_REQUIRED" };
    const scope = accountScopeForPush(user);
    if (!scope) return { ok: false, code: "PUBLIC_HANDLE_REQUIRED" };
    let existingToken = "";
    let existingScope = "";
    try {
      existingToken = storage.getItem(HOWDI_FCM_TOKEN_KEY) || "";
      existingScope = storage.getItem(HOWDI_FCM_ACCOUNT_KEY) || "";
    } catch { return { ok: false, code: "LOCAL_STORAGE_UNAVAILABLE" }; }
    // A token left by an older client without a local account binding cannot
    // safely be adopted: the backend may still associate it with another user.
    if (existingToken && !existingScope) {
      await setWorkerActive(false, "");
      try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "0"); } catch {}
      return { ok: false, code: "TOKEN_SCOPE_UNKNOWN" };
    }
    if (existingToken && existingScope !== scope) {
      await setWorkerActive(false, "");
      try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "0"); } catch {}
      return { ok: false, code: "ACCOUNT_SCOPE_MISMATCH" };
    }
    try {
      const registration = await registerServiceWorker();
      const token = String(await getToken(registration) || "").trim();
      if (!token) return { ok: false, code: "TOKEN_UNAVAILABLE" };
      if (!isCurrent()) return { ok: false, code: "SESSION_CHANGED" };
      const result = await api(HOWDI_FCM_REGISTER_PATH, {
        method: "POST",
        body: { token, platform: "WEB", appBundle: "in.howdi.superapp.customer-web" },
      });
      if (result?.ok !== true || result?.registered !== true) {
        return { ok: false, code: result?.error || "REGISTRATION_NOT_CONFIRMED" };
      }
      if (!isCurrent()) {
        await api(HOWDI_FCM_REGISTER_PATH, { method: "DELETE", body: { token } }).catch(() => {});
        await deleteMessagingToken().catch(() => {});
        return { ok: false, code: "SESSION_CHANGED" };
      }
      try {
        storage.setItem(HOWDI_FCM_TOKEN_KEY, token);
        storage.setItem(HOWDI_FCM_ACCOUNT_KEY, scope);
      } catch {
        await api(HOWDI_FCM_REGISTER_PATH, { method: "DELETE", body: { token } }).catch(() => {});
        await deleteMessagingToken().catch(() => {});
        return { ok: false, code: "LOCAL_STORAGE_UNAVAILABLE" };
      }
      const activated = await setWorkerActive(true, scope);
      if (activated !== true) {
        await api(HOWDI_FCM_REGISTER_PATH, { method: "DELETE", body: { token } }).catch(() => {});
        await deleteMessagingToken().catch(() => {});
        try { storage.removeItem(HOWDI_FCM_TOKEN_KEY); storage.removeItem(HOWDI_FCM_ACCOUNT_KEY); storage.setItem(HOWDI_FCM_ACTIVE_KEY, "0"); } catch {}
        return { ok: false, code: "WORKER_STATE_UNAVAILABLE" };
      }
      try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "1"); } catch {
        await setWorkerActive(false, "");
        await api(HOWDI_FCM_REGISTER_PATH, { method: "DELETE", body: { token } }).catch(() => {});
        await deleteMessagingToken().catch(() => {});
        try { storage.removeItem(HOWDI_FCM_TOKEN_KEY); storage.removeItem(HOWDI_FCM_ACCOUNT_KEY); } catch {}
        return { ok: false, code: "LOCAL_STORAGE_UNAVAILABLE" };
      }
      return { ok: true, code: "REGISTERED" };
    } catch (error) {
      return { ok: false, code: error?.code || "REGISTRATION_FAILED" };
    }
  }

  async function disable({ user, api: accountApi }) {
    let token = "";
    let storedScope = "";
    try {
      token = storage.getItem(HOWDI_FCM_TOKEN_KEY) || "";
      storedScope = storage.getItem(HOWDI_FCM_ACCOUNT_KEY) || "";
    } catch { return { ok: false, code: "LOCAL_STORAGE_UNAVAILABLE" }; }
    const scope = accountScopeForPush(user);
    if (token && storedScope && scope && storedScope !== scope) {
      await setWorkerActive(false, "");
      try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "0"); } catch {}
      return { ok: false, code: "ACCOUNT_SCOPE_MISMATCH" };
    }
    const workerStopped = await setWorkerActive(false, "");
    try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "0"); } catch {}
    if (workerStopped !== true) {
      try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "1"); } catch {}
      return { ok: false, code: "WORKER_STATE_UNAVAILABLE" };
    }
    if (token) {
      try {
        const result = await accountApi(HOWDI_FCM_REGISTER_PATH, { method: "DELETE", body: { token } });
        if (result?.ok !== true || result?.revoked !== true) {
          await setWorkerActive(true, storedScope || scope);
          try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "1"); } catch {}
          return { ok: false, code: result?.error || "REVOCATION_NOT_CONFIRMED" };
        }
      } catch (error) {
        await setWorkerActive(true, storedScope || scope);
        try { storage.setItem(HOWDI_FCM_ACTIVE_KEY, "1"); } catch {}
        return { ok: false, code: error?.code || "REVOCATION_FAILED" };
      }
    }
    await deleteMessagingToken().catch(() => {});
    try {
      storage.removeItem(HOWDI_FCM_TOKEN_KEY);
      storage.removeItem(HOWDI_FCM_ACCOUNT_KEY);
      storage.setItem(HOWDI_FCM_ACTIVE_KEY, "0");
    } catch { return { ok: false, code: "LOCAL_STORAGE_UNAVAILABLE" }; }
    return { ok: true, code: "REVOKED" };
  }

  return { enable, disable };
}

export function readPushSession(storage = globalThis.localStorage) {
  try {
    const token = storage?.getItem("howdiSessionToken") || "";
    const user = JSON.parse(storage?.getItem("howdiUser") || "null");
    const accountScope = accountScopeForPush(user);
    return token && accountScope ? { token, accountScope } : null;
  } catch { return null; }
}

export function samePushSession(a, b) {
  if (!a && !b) return true;
  return Boolean(a && b && a.token === b.token && a.accountScope === b.accountScope);
}

/**
 * Disable the local worker first, then ask the old authenticated HOWDI session
 * to revoke its token. A failed request keeps the old account binding in place
 * so another account cannot adopt the same browser token.
 */
export async function revokePushAtSessionBoundary({ previous, token, accountScope, storage, stopWorker, revoke }) {
  try { storage?.setItem(HOWDI_FCM_ACTIVE_KEY, "0"); } catch {}
  try { await stopWorker?.(); } catch { /* remote revocation still prevents new sends */ }
  if (!token) return { ok: true, code: "NO_DEVICE_TOKEN" };
  if (!previous?.token || !accountScope || accountScope !== previous.accountScope || typeof revoke !== "function") {
    return { ok: false, code: "ACCOUNT_SCOPE_MISMATCH" };
  }
  try {
    storage?.setItem(HOWDI_FCM_TOKEN_KEY, token);
    storage?.setItem(HOWDI_FCM_ACCOUNT_KEY, accountScope);
  } catch { return { ok: false, code: "LOCAL_STORAGE_UNAVAILABLE" }; }
  let confirmed = false;
  try { confirmed = (await revoke(previous, token)) === true; } catch { confirmed = false; }
  if (!confirmed) return { ok: false, code: "REVOCATION_UNCONFIRMED" };
  try {
    if (storage?.getItem(HOWDI_FCM_TOKEN_KEY) === token) {
      storage.removeItem(HOWDI_FCM_TOKEN_KEY);
      storage.removeItem(HOWDI_FCM_ACCOUNT_KEY);
      storage.setItem(HOWDI_FCM_ACTIVE_KEY, "0");
    }
  } catch { return { ok: false, code: "LOCAL_STORAGE_UNAVAILABLE" }; }
  return { ok: true, code: "REVOKED" };
}
