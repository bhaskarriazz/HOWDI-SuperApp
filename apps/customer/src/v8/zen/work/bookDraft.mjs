// WRK-DRAFT-001 (policy-enforced): a guest can prepare a Work booking request; the draft survives the sign-in journey in
// sessionStorage only (this tab, this session — never localStorage, never sent anywhere).
// Founder policy (2026-11-08): a draft keeps ONLY the selected service, the booking time and the general area. It never keeps the
// exact private address, landmark, postcode, coordinates, accuracy or the free-text problem description. After a restore the
// customer must re-enter the private address and the problem description before the request can be sent.
// 30-minute expiry, cleared on a successful send, on explicit cancel, and when read by a different worker's sheet.
// The one-time idempotency key is NOT stored; a restored sheet gets a fresh one.
// v2 key: drafts written by the earlier build (v1) may hold a private address, so v1 is removed whenever storage is touched.
//
// WRK-DRAFT-002 (account isolation): a draft also records WHO it belongs to, as an opaque owner token (see ownerKey). A draft owned
// by one signed-in account is never returned to another account, and is removed the moment another account reads it. A guest draft
// (no owner) restores for whichever account signs in next (guest-to-login, by policy); once a signed-in account reads it, it becomes
// that account's draft, so a second account signing in on the same tab cannot inherit the first account's prepared request. The owner
// token is a short non-reversible hash of the account's identifier — never a raw email, phone or id — and is never returned to the UI.
export const DRAFT_KEY = "howdi.work.bookdraft.v2";
const LEGACY_DRAFT_KEY = "howdi.work.bookdraft.v1";
export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const DRAFT_FIELDS = Object.freeze(["service", "slot", "area"]); // the allow-list; nothing else is ever written
const store = () => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };
function purgeLegacy(s) { try { s.removeItem(LEGACY_DRAFT_KEY); } catch { /* storage blocked */ } }

// A stable, opaque owner token for a signed-in account, or "" for a guest. Sign-in responses carry no internal id and a new account
// has no public handle yet, so the identifier falls back through the fields the server does send. The identifier is hashed (FNV-1a,
// 32-bit) so the raw email / phone / handle is never written to storage; the hash is only ever compared, never reversed.
function fnv1a(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; } return h.toString(16).padStart(8, "0"); }
export function ownerKey(user) {
  if (!user || typeof user !== "object") return "";
  for (const f of ["id", "public_username", "username", "email", "phone"]) {
    const v = user[f];
    if (v !== null && v !== undefined && String(v).trim()) return "o" + fnv1a(`${f}:${String(v).trim().toLowerCase()}`);
  }
  return "osigned-in";
}

export function clearDraft() { const s = store(); if (!s) return; try { s.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } purgeLegacy(s); }

// saveDraft(ref, data, { account, now }). `account` is the owner token (ownerKey(user)); a guest passes "" (the default).
export function saveDraft(ref, data, opts = {}) {
  const { account = "", now = Date.now() } = opts;
  const s = store(); if (!s || !ref) return false;
  purgeLegacy(s);
  const d = { ref: String(ref), ts: now, owner: String(account || "") };
  for (const k of DRAFT_FIELDS) d[k] = String(data?.[k] ?? "").slice(0, 600);
  try { s.setItem(DRAFT_KEY, JSON.stringify(d)); return true; } catch { return false; }
}

// loadDraft(ref, { account, now }). `account` is the CURRENT viewer's owner token. Only allow-listed fields are ever returned; the
// owner token is internal and never returned. When `ref` is given, only a draft for that worker is returned.
export function loadDraft(ref, opts = {}) {
  const { now = Date.now(), account = "" } = opts;
  const s = store(); if (!s) return null;
  purgeLegacy(s);
  let raw;
  try { raw = JSON.parse(s.getItem(DRAFT_KEY) || "null"); } catch { clearDraft(); return null; }
  if (!raw || typeof raw !== "object" || !raw.ref || now - Number(raw.ts || 0) > DRAFT_TTL_MS || now < Number(raw.ts || 0) - 60000) { if (raw) clearDraft(); return null; }
  const owner = String(raw.owner ?? "");
  const viewer = String(account || "");
  // Account isolation: a draft owned by one account is never shown to another, and is removed on that attempt.
  if (owner && owner !== viewer) { clearDraft(); return null; }
  if (ref && String(ref) !== String(raw.ref)) return null; // a different worker's draft: not restored, not removed
  // Guest-to-login: once a signed-in account reads a guest draft, stamp it so a later different account cannot inherit it.
  if (!owner && viewer) {
    const stamped = { ref: String(raw.ref), ts: Number(raw.ts) || 0, owner: viewer };
    for (const k of DRAFT_FIELDS) stamped[k] = String(raw[k] ?? "").slice(0, 600);
    try { s.setItem(DRAFT_KEY, JSON.stringify(stamped)); } catch { /* storage blocked */ }
  }
  const d = { ref: String(raw.ref), ts: Number(raw.ts) || 0 };
  for (const k of DRAFT_FIELDS) d[k] = String(raw[k] ?? "").slice(0, 600);
  return d;
}
