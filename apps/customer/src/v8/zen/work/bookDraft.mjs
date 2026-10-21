// WRK-DRAFT-001: a guest can prepare a Work booking request; the draft survives the sign-in journey in sessionStorage only
// (this tab, this session — never localStorage, never sent anywhere). It holds the typed request, including the private address,
// so it is kept as briefly as possible: 30-minute expiry, cleared on a successful send, on explicit cancel, and when read by a
// different worker's sheet. The one-time idempotency key is NOT stored; a restored sheet gets a fresh one.
export const DRAFT_KEY = "howdi.work.bookdraft.v1";
export const DRAFT_TTL_MS = 30 * 60 * 1000;
const FIELDS = ["service", "summary", "area", "address", "landmark", "pincode", "slot"];
const store = () => { try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; } };
export function clearDraft() { try { store()?.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } }
export function saveDraft(ref, data, now = Date.now()) {
  const s = store(); if (!s || !ref) return false;
  const d = { ref: String(ref), ts: now }; for (const k of FIELDS) d[k] = String(data?.[k] ?? "").slice(0, 600);
  try { s.setItem(DRAFT_KEY, JSON.stringify(d)); return true; } catch { return false; }
}
// ref optional: when given, only a draft for that worker is returned.
export function loadDraft(ref, now = Date.now()) {
  const s = store(); if (!s) return null;
  try {
    const d = JSON.parse(s.getItem(DRAFT_KEY) || "null");
    if (!d || typeof d !== "object" || !d.ref || now - Number(d.ts || 0) > DRAFT_TTL_MS || now < Number(d.ts || 0) - 60000) { if (d) clearDraft(); return null; }
    if (ref && String(ref) !== d.ref) return null;
    return d;
  } catch { clearDraft(); return null; }
}
