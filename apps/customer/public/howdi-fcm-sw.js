/* HOWDI web push worker. FCM payloads are displayed only while this browser
 * has an explicitly enabled account scope recorded in IndexedDB. */
const DB_NAME = "howdi-web-push";
const DB_VERSION = 1;
const STORE = "state";

function openStateDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Push state unavailable"));
  });
}

async function readState() {
  const db = await openStateDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get("active");
      request.onsuccess = () => resolve(request.result || { enabled: false, accountScope: "" });
      request.onerror = () => reject(request.error || new Error("Push state unavailable"));
    });
  } finally { db.close(); }
}

async function writeState(value) {
  const db = await openStateDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, "active");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Push state unavailable"));
      tx.onabort = () => reject(tx.error || new Error("Push state unavailable"));
    });
  } finally { db.close(); }
}

function safeRoute(raw) {
  const value = String(raw || "").trim();
  if (!value || value.startsWith("//") || value.includes("\\")) return "/";
  try {
    const target = new URL(value, self.location.origin);
    if (target.origin !== self.location.origin) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch { return "/"; }
}

function tagFor(payload) {
  const data = payload?.data || {};
  const id = String(data.notification_id || data.message_id || payload?.messageId || "");
  if (/^[A-Za-z0-9_.:-]{1,100}$/.test(id)) return `howdi-${id}`;
  const text = `${payload?.notification?.title || "HOWDI"}|${payload?.notification?.body || ""}|${safeRoute(data.route)}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `howdi-${(hash >>> 0).toString(36)}`;
}

self.addEventListener("message", (event) => {
  const message = event.data || {};
  if (message.type !== "HOWDI_PUSH_STATE") return;
  const reply = event.ports?.[0];
  event.waitUntil(writeState({ enabled: message.enabled === true, accountScope: String(message.accountScope || "") })
    .then(() => reply?.postMessage({ ok: true }))
    .catch(() => reply?.postMessage({ ok: false })));
});

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let state;
    try { state = await readState(); } catch { return; }
    if (!state.enabled || !state.accountScope || Notification.permission !== "granted") return;
    let payload = {};
    try { payload = event.data?.json() || {}; } catch { return; }
    const note = payload.notification || {};
    const data = payload.data || {};
    const title = String(note.title || "HOWDI").slice(0, 100);
    const body = String(note.body || "").slice(0, 500);
    if (!body) return;
    await self.registration.showNotification(title, {
      body,
      icon: "/icons/howdi-icon-192.png",
      tag: tagFor(payload),
      renotify: false,
      data: { route: safeRoute(data.route) },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const route = safeRoute(event.notification.data?.route);
  event.waitUntil((async () => {
    const target = new URL(route, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target);
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
