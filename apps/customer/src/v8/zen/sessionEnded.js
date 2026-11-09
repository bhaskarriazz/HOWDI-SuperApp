// Q-012B: a session that ends while the app is open (expired or revoked on the server).
// The app checks the session only when it starts or when the signed-in account changes, so a member whose session ended later kept
// seeing "Session expired · Try again" on every screen while the header still showed them as signed in.
//
// endSessionIfRefused(): called by the Zen transport (zenApi.js) when a READ is refused with 401. It asks the server ONCE whether the session is still
// valid (GET /api/profile/me with the same token, the app's own start-up rule). Only when the server refuses that too is the session
// treated as over: the token and stored member are removed, the account caches are released, and the app reloads onto the sign-in
// screen (the same steps as a normal sign-out). Nothing of the ended session stays on the device or on screen, and no pending
// destination or form survives into the next sign-in.
//
// Fail-safe rules: one refused endpoint alone never ends a session; a network failure never ends a session; a token that was replaced
// while the check was running (a new sign-in) is left alone; the check runs at most once at a time.
import { releaseAccountCaches } from "../../howdiAccountCache.js";

const TOKEN_KEY = "howdiSessionToken";
const USER_KEY = "howdiUser";
const POST_LOGOUT_KEY = "howdiPostLogout"; // read once by the app after the reload: opens the sign-in screen with "You've been signed out."

// A stable account key for one signed-in member. Sign-in responses carry no internal id, and a new account has no public handle yet,
// so the key falls back through the fields the server does send. Two different accounts never share a key unless every field is absent.
// The key lives in memory only (loader state); it is never written to storage, so it may use the email or phone the server returns.
export function accountKeyOf(user) {
  if (!user || typeof user !== "object") return "";
  for (const f of ["id", "public_username", "username", "email", "phone"]) {
    const v = user[f];
    if (v !== null && v !== undefined && String(v).trim()) return `${f}:${String(v).trim().toLowerCase()}`;
  }
  return "signed-in";
}

export const isRefused = (error) => Number(error?.status) === 401;

let running = null;

// Returns a promise of true when the session was ended (the page is reloading), false otherwise.
export function endSessionIfRefused(error, { apiBase = "", env } = {}) {
  if (!isRefused(error)) return Promise.resolve(false);
  if (running) return running;
  const e = env || {};
  const store = e.localStorage || (typeof localStorage !== "undefined" ? localStorage : null);
  const session = e.sessionStorage || (typeof sessionStorage !== "undefined" ? sessionStorage : null);
  const doFetch = e.fetch || ((...a) => fetch(...a));
  const release = e.release || releaseAccountCaches;
  const reload = e.reload || (() => window.location.reload());
  const read = () => { try { return store?.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
  const token = read();
  if (!token) return Promise.resolve(false); // already signed out
  running = (async () => {
    try {
      let status = 0;
      try {
        const r = await doFetch(`${String(apiBase || "").replace(/\/+$/, "")}/api/profile/me`, { cache: "no-store", headers: { Authorization: `Bearer ${token}` } });
        status = r.status;
      } catch { return false; } // offline or unreachable: not proof that the session ended
      if (status !== 401 && status !== 403) return false; // the session is still valid; only that one request was refused
      if (read() !== token) return false; // a different session was stored meanwhile: leave it alone
      try { store.removeItem(TOKEN_KEY); store.removeItem(USER_KEY); } catch { return false; }
      try { release(); } catch { /* caches are cleared again at the next sign-in */ }
      try { session?.setItem(POST_LOGOUT_KEY, "1"); } catch { /* the reload still signs the member out */ }
      reload();
      return true;
    } finally { running = null; }
  })();
  return running;
}
