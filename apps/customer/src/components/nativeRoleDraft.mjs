export const LEGACY_ROLE_DRAFT_KEY = "howdiOnboardingRole";
export const NATIVE_ROLE_DRAFT_KEY = "howdi.onboarding.role-draft.v2";

const DRAFT_FIELDS = {
  personal: { "": 0 },
  business: { "": 2 },
  worker: { "": 2 },
  teacher: { "": 0, TEACHER: 2, LEARNER: 2 },
  kisan: { "": 1 },
  organisation: { "": 2 },
};

export function emptyRoleDraft(role = null, sub = null) {
  return { role, sub, detail1: "", detail2: "" };
}

export function selectDraftRole(draft, role) {
  return draft.role === role ? draft : emptyRoleDraft(role);
}

export function selectDraftSubrole(draft, sub) {
  return draft.sub === sub ? draft : emptyRoleDraft(draft.role, sub);
}

function validateDraft(value) {
  if (!value || !Object.hasOwn(DRAFT_FIELDS, value.role)) return null;
  const sub = value.sub ?? "";
  const fields = DRAFT_FIELDS[value.role];
  if (!Object.hasOwn(fields, sub)) return null;
  const count = fields[sub];
  return {
    role: value.role,
    sub: sub || null,
    detail1: count > 0 && typeof value.detail1 === "string" ? value.detail1 : "",
    detail2: count > 1 && typeof value.detail2 === "string" ? value.detail2 : "",
  };
}

async function draftKey(sessionToken) {
  const bytes = new TextEncoder().encode(`howdi/native-role-draft/v2\0${sessionToken}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const encode = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const decode = (hex) => {
  if (typeof hex !== "string" || !/^(?:[\da-f]{2})+$/i.test(hex)) throw new Error("Invalid draft data");
  return Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
};

export function tabRoleStorage() {
  try { return globalThis.sessionStorage; } catch { return null; }
}

export function discardRoleDraft(storage, key = NATIVE_ROLE_DRAFT_KEY) {
  try { storage?.removeItem(key); } catch { /* drafts are optional when storage is unavailable */ }
}

export async function readRoleDraft(storage, sessionToken, isCurrent) {
  try {
    if (!sessionToken || !isCurrent()) return null;
    const stored = JSON.parse(storage?.getItem(NATIVE_ROLE_DRAFT_KEY) || "null");
    if (!stored || stored.iv?.length !== 24) return null;
    const key = await draftKey(sessionToken);
    const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(stored.iv) }, key, decode(stored.data));
    return isCurrent() ? validateDraft(JSON.parse(new TextDecoder().decode(clear))) : null;
  } catch { return null; }
}

// The tab retains a draft across refreshes of this session. The bearer never
// enters storage as part of the draft. A different bearer cannot open it.
export async function saveRoleDraft(storage, sessionToken, draft, isCurrent) {
  try {
    if (!storage || !sessionToken || !isCurrent()) return false;
    const value = validateDraft(draft);
    if (!value) return false;
    const key = await draftKey(sessionToken);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value)));
    if (!isCurrent()) return false;
    storage.setItem(NATIVE_ROLE_DRAFT_KEY, JSON.stringify({ iv: encode(iv), data: encode(new Uint8Array(data)) }));
    return true;
  } catch { return false; }
}
