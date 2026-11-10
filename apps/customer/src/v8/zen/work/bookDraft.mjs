// WRK-DRAFT-001 (policy-enforced): a guest can prepare a Work booking request; the draft survives the sign-in journey in
// sessionStorage only (this tab, this session — never localStorage, never sent anywhere).
// Founder policy (2026-11-08): a draft keeps ONLY the selected service, the booking time and the general area. It never keeps the
// exact private address, landmark, postcode, coordinates, accuracy or the free-text problem description. After a restore the
// customer must re-enter the private address and the problem description before the request can be sent.
// 30-minute expiry, cleared on a successful send, on explicit cancel, and when read by a different worker's sheet.
// The one-time idempotency key is NOT stored; a restored sheet gets a fresh one.
// v2 key: drafts written by the earlier build (v1) may hold a private address, so v1 is removed whenever storage is touched.
//
// WRK-DRAFT-002 (account isolation, CW2 corrections 2026-11-10): ownership is bound to the app's EXISTING authenticated session
// boundary — the sign-in session token the app already keeps in localStorage (howdiSessionToken) — never to an invented hash of
// profile fields. A short hash is neither a unique identity nor a privacy boundary (it collides), and ctx.user field shapes change
// within one session; the session token does neither. The draft BLOB still stores only ref/ts + service/slot/area (the allow-list) —
// no identity and no token. Ownership lives in a separate guard key that records which session token owns the draft, and is compared
// in memory against the live token:
//   - a draft owned by one session is never returned to another session, and is removed the instant another session (or a guest)
//     reads it;
//   - a guest draft (no owner guard) restores for whoever signs in next (guest-to-login), then is CLAIMED to that session — and the
//     claim must SUCCEED before the restore is returned, so a failed ownership write denies and clears rather than failing open;
//   - the same session keeps its draft regardless of how ctx.user's fields change, because ownership never reads ctx.user.
export const DRAFT_KEY = "howdi.work.bookdraft.v2";
const LEGACY_DRAFT_KEY = "howdi.work.bookdraft.v1";
const OWNER_KEY = "howdi.work.bookdraft.owner"; // sessionStorage guard: the session token that owns the current draft ("" = guest)
const SESSION_TOKEN_KEY = "howdiSessionToken";  // the app's existing auth session boundary (localStorage), read only, never written here
export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const DRAFT_FIELDS = Object.freeze(["service", "slot", "area"]); // the allow-list; nothing else is ever written to the blob
const store = () => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };
const authStore = () => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

// The current signed-in session's token, or "" for a guest. Read-only use of the app's existing session boundary; never written here.
function sessionToken() { const a = authStore(); if (!a) return ""; try { return String(a.getItem(SESSION_TOKEN_KEY) || ""); } catch { return ""; } }
function purgeLegacy(s) { try { s.removeItem(LEGACY_DRAFT_KEY); } catch { /* storage blocked */ } }

export function clearDraft() {
  const s = store(); if (!s) return;
  try { s.removeItem(DRAFT_KEY); } catch { /* storage blocked */ }
  try { s.removeItem(OWNER_KEY); } catch { /* storage blocked */ }
  purgeLegacy(s);
}

// saveDraft(ref, data, { now }). The draft is owned by the session that saves it: a guest (no token) writes a guest draft; a signed-in
// session writes a draft owned by its token. The blob never contains the token or any identity.
export function saveDraft(ref, data, opts = {}) {
  const { now = Date.now() } = opts;
  const s = store(); if (!s || !ref) return false;
  purgeLegacy(s);
  const d = { ref: String(ref), ts: now }; for (const k of DRAFT_FIELDS) d[k] = String(data?.[k] ?? "").slice(0, 600);
  const token = sessionToken();
  try {
    s.setItem(DRAFT_KEY, JSON.stringify(d));
    if (token) s.setItem(OWNER_KEY, token); else s.removeItem(OWNER_KEY);
    return true;
  } catch { try { s.removeItem(DRAFT_KEY); s.removeItem(OWNER_KEY); } catch { /* storage blocked */ } return false; }
}

// loadDraft(ref, { now }). Only allow-listed fields are ever returned; ownership is never returned. When `ref` is given, only a draft
// for that worker is returned. Ownership is read internally from the live session token — the caller passes no identity.
export function loadDraft(ref, opts = {}) {
  const { now = Date.now() } = opts;
  const s = store(); if (!s) return null;
  purgeLegacy(s);
  let raw;
  try { raw = JSON.parse(s.getItem(DRAFT_KEY) || "null"); } catch { clearDraft(); return null; }
  if (!raw || typeof raw !== "object" || !raw.ref || now - Number(raw.ts || 0) > DRAFT_TTL_MS || now < Number(raw.ts || 0) - 60000) { if (raw) clearDraft(); return null; }
  // Ownership. The guard key must be readable; if it is not, we cannot prove ownership, so fail closed.
  let owner;
  try { owner = String(s.getItem(OWNER_KEY) || ""); } catch { clearDraft(); return null; }
  const live = sessionToken();
  if (owner) {
    // An owned draft: only its own session may read it. Any other session, or a guest, gets nothing and the draft is removed.
    if (owner !== live) { clearDraft(); return null; }
  }
  if (ref && String(ref) !== String(raw.ref)) return null; // a different worker's draft: not restored, not removed
  if (!owner && live) {
    // Guest-to-login: the first signed-in session to read a guest draft CLAIMS it, so a second session cannot inherit it. The claim
    // must succeed before the draft is returned; if the ownership write fails, deny and clear (fail closed), never return it unowned.
    try { s.setItem(OWNER_KEY, live); } catch { clearDraft(); return null; }
    if (String(s.getItem(OWNER_KEY) || "") !== live) { clearDraft(); return null; } // readback must confirm the claim
  }
  const d = { ref: String(raw.ref), ts: Number(raw.ts) || 0 };
  for (const k of DRAFT_FIELDS) d[k] = String(raw[k] ?? "").slice(0, 600);
  return d;
}
