// WRK-DRAFT-001 (policy-enforced): a guest can prepare a Work booking request; the draft survives the sign-in journey in
// sessionStorage only (this tab, this session — never localStorage, never sent anywhere).
// Founder policy (2026-11-08): a draft keeps ONLY the selected service, the booking time and the general area. It never keeps the
// exact private address, landmark, postcode, coordinates, accuracy or the free-text problem description. After a restore the
// customer must re-enter the private address and the problem description before the request can be sent.
// 30-minute expiry, cleared on a successful send, on explicit cancel, and when read by a different worker's sheet.
// The one-time idempotency key is NOT stored; a restored sheet gets a fresh one.
// v2 key: drafts written by the earlier build (v1) may hold a private address, so v1 is removed whenever storage is touched.
export const DRAFT_KEY = "howdi.work.bookdraft.v2";
const LEGACY_DRAFT_KEY = "howdi.work.bookdraft.v1";
export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const DRAFT_FIELDS = Object.freeze(["service", "slot", "area"]); // the allow-list; nothing else is ever written
const store = () => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };
function purgeLegacy(s) { try { s.removeItem(LEGACY_DRAFT_KEY); } catch { /* storage blocked */ } }
export function clearDraft() { const s = store(); if (!s) return; try { s.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } purgeLegacy(s); }
export function saveDraft(ref, data, now = Date.now()) {
  const s = store(); if (!s || !ref) return false;
  purgeLegacy(s);
  const d = { ref: String(ref), ts: now }; for (const k of DRAFT_FIELDS) d[k] = String(data?.[k] ?? "").slice(0, 600);
  try { s.setItem(DRAFT_KEY, JSON.stringify(d)); return true; } catch { return false; }
}
// ref optional: when given, only a draft for that worker is returned. Only allow-listed fields are ever returned.
export function loadDraft(ref, now = Date.now()) {
  const s = store(); if (!s) return null;
  purgeLegacy(s);
  try {
    const raw = JSON.parse(s.getItem(DRAFT_KEY) || "null");
    if (!raw || typeof raw !== "object" || !raw.ref || now - Number(raw.ts || 0) > DRAFT_TTL_MS || now < Number(raw.ts || 0) - 60000) { if (raw) clearDraft(); return null; }
    if (ref && String(ref) !== raw.ref) return null;
    const d = { ref: String(raw.ref), ts: Number(raw.ts) || 0 };
    for (const k of DRAFT_FIELDS) d[k] = String(raw[k] ?? "").slice(0, 600);
    return d;
  } catch { clearDraft(); return null; }
}
