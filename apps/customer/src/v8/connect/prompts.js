// CONNECT-STORY-ADDYOURS-001 "Join the Vibe" — client data layer. NO UI here.
//
// API CONTRACT (typed, Codex Main implements; this file is the single place the frontend calls it — see tools/local-e2e/CODEX-PROMPTS-CONTRACT.md).
// Unsupported routes fail closed as "unavailable"; network errors stay retryable and no prompt state is invented.
//
//   type Prompt = {
//     id: string|number; code?: string; text: string;                               // 1–80 chars
//     kind: "personal" | "community"; community_id?: number; community_name?: string;
//     creator: { name: string; public_username: string };
//     status: "draft" | "active" | "ended" | "expired" | "removed";  (Codex 16 Oct: "draft" = created, goes live with the first story; "expired" = ended)                                      // removed/outside-audience are returned as 404
//     starts_at: ISO; ends_at: ISO; duration_hours: 24 | 72 | 168;
//     participant_count: number;                                                    // TRUSTED, server-computed (counting rules: Codex)
//     following_participant_count?: number;                                         // "from people you follow"
//     participant_preview?: { name: string }[];                                     // up to 4, only people the viewer may see
//     joined_by_viewer: boolean; mine: boolean; can_join: boolean;                  // can_join false when ended / blocked / audience
//     tab_label?: string;                                                           // "Trending today" | "Popular this week" …
//   };
//   GET  /api/connect/prompts?tab=trending|popular|near|communities|mine&cursor=&limit=  → { prompts: Prompt[], next_cursor, has_more }
//   GET  /api/connect/prompts/:id                                                        → { prompt: Prompt }       404 = unavailable
//   GET  /api/connect/prompts/:id/stories?scope=following|everyone|near&cursor=          → { stories: Story[], next_cursor, has_more }   (visibility + block filtered by the server)
//   POST /api/connect/prompts   { text, kind, community_id?, audience: everyone|following|close_friends, duration_hours: 24|72|168 } → { prompt }
//                                                                                         (following = accounts the creator follows; community: OWNER/ADMIN/MODERATOR)
//   POST /api/connect/stories   { …existing fields, prompt_id }                           → { story }                (server validates: prompt active, viewer may join)
//   POST /api/connect/trust-moderation/report { entityType:"STORY_PROMPT", entityId, reason }                        (existing route, new entity type)
//   Block: existing POST /api/connect/profile/username/:handle/block.   Mute stories: device-local today (C03-M1 has no route) — see mutedStore.
//
// Stories expire after 24 h independently of the prompt (the grid only ever contains stories still inside their own 24 h).

export const PROMPT_TABS = [["trending", "Trending"], ["popular", "Popular"], ["near", "Near you"], ["communities", "Communities"], ["mine", "Mine"]];
export const PROMPT_SCOPES = [["following", "People you follow"], ["everyone", "Everyone"], ["near", "Near you"]];
export const PROMPT_DURATIONS = [[24, "24 hours"], [72, "3 days"], [168, "7 days"]];
export const DEFAULT_PROMPT_DURATION = 168; // founder decision 15 Oct 2026: 7 days
export const PROMPT_MAX = 80;
export const COMMUNITY_PROMPT_ROLES = ["OWNER", "ADMIN", "MODERATOR"]; // founder decision: authorised community admins / moderators only (server enforces too)
export const STORY_AUDIENCES = Object.freeze(["Everyone", "Friends", "Close friends", "Only me"]);

// "unavailable" = the prompt API / prompt isn't there (404/405/501) · "network" = couldn't reach it (offline, 5xx, timeout) · "auth" = login needed
export function promptErrorKind(e) {
  const s = e && e.status;
  if (e && e.code === "LIMITED_PROMPTS_UNAVAILABLE") return "limited";
  if (e && e.code === "INVALID_AUDIENCE") return "audience";
  if (s === 404 || s === 405 || s === 410 || s === 501) return "unavailable";
  if (s === 401) return "auth";
  if (s === 403) return "denied";
  return "network";
}

export function timeLeft(p, now = Date.now()) {
  if (!p) return "";
  if (p.status === "ended" || p.status === "expired") return "ended";
  const ms = new Date(p.ends_at).getTime() - now; if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "ended";
  const h = Math.ceil(ms / 36e5);
  if (h < 24) return `open for ${h} more hour${h === 1 ? "" : "s"}`;
  const d = Math.ceil(h / 24); return `open for ${d} more day${d === 1 ? "" : "s"}`;
}
export const isEnded = (p) => !p || p.status === "ended" || p.status === "expired" || p.status === "removed" || (p.ends_at && new Date(p.ends_at).getTime() <= Date.now());
export const count = (n) => { const v = Number(n || 0); if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, "")}M`; if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, "")}k`; return String(v); };

// ---------- story draft (device-local; survives a failed publish and a reload) ----------
// Media is kept only when it fits (localStorage is ~5 MB); otherwise the draft keeps the text/music/audience/prompt and says the media must be chosen again.
// Drafts belong to the verified account id of the signed-in user (host user object). No id means no draft: every read, write and
// delete fails closed, and a stored record must carry the same owner to be returned. Legacy v1 (username or "me") records are never read.
export function draftOwnerOf(user) { const id = user ? user.id : null; if (typeof id === "string" && id.trim()) return id.trim(); if (typeof id === "number" && Number.isFinite(id)) return String(id); return null; }
const draftKey = (owner) => (owner ? `howdiStoryDraft:v2:${owner}` : null);
const MAX_DRAFT_MEDIA = 1500000;
export function saveDraft(owner, d) {
  const key = draftKey(owner); if (!key) return { ok: false, mediaDropped: false };
  try {
    const keepMedia = d.media && d.media.data && d.media.data.length <= MAX_DRAFT_MEDIA;
    const rec = { text: d.text || "", track: d.track || null, audience: d.audience || "Everyone", audienceListCode: d.audience === "Named list" ? String(d.audienceListCode || "") : "", audienceListSummary: d.audience === "Named list" && d.audienceListSummary ? { name: String(d.audienceListSummary.name || ""), emoji: String(d.audienceListSummary.emoji || ""), memberCount: Number(d.audienceListSummary.memberCount || 0), version: Number(d.audienceListSummary.version || 0) } : null, publishRequestKey: d.audience === "Named list" ? String(d.publishRequestKey || "") : "", prompt: d.prompt ? { id: d.prompt.id, text: d.prompt.text, creator: d.prompt.creator || null, participant_count: d.prompt.participant_count, ends_at: d.prompt.ends_at, status: d.prompt.status } : null,
      createdPrompt: d.createdPrompt && d.createdPrompt.id != null ? { id: d.createdPrompt.id, text: d.createdPrompt.text || "" } : null,
      media: keepMedia ? d.media : null, mediaDropped: Boolean(d.media && !keepMedia), savedAt: Date.now(), owner };
    localStorage.setItem(key, JSON.stringify(rec)); return { ok: true, mediaDropped: rec.mediaDropped };
  } catch { return { ok: false, mediaDropped: false }; }
}
export function restoreCreatedPrompt(promptProp, draft) {
  const created = draft?.createdPrompt;
  if (created?.id == null) return null;
  if (!promptProp) return created;
  return promptProp.draft && String(draft.prompt?.id) === String(promptProp.id) ? created : null;
}
export function loadDraft(owner) { const key = draftKey(owner); if (!key) return null; try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v && typeof v === "object" && v.owner === owner ? v : null; } catch { return null; } }
export function clearDraft(owner) { const key = draftKey(owner); if (!key) return; try { localStorage.removeItem(key); } catch { /* ignore */ } }

// ---------- Mute <name>'s stories (C03-M1). Saved on this device first; ALSO sent to the account when the server accepts it (Codex 16 Oct 2026:
// GET /api/connect/stories/muted · POST|DELETE /api/connect/stories/mute/:handle, session-owned). The UI only says "saved to your account" when the server answered. ----------
export async function syncMute(api, handle, on, who) { // → "account" | "device"; never throws. A failed write is remembered as pending so a later server read can't silently undo it.
  if (!api || !handle) return "device";
  try { await api(`/api/connect/stories/mute/${encodeURIComponent(handle)}`, { method: on ? "POST" : "DELETE" }); setPending(who, handle, null); return "account"; } catch { setPending(who, handle, on ? "on" : "off"); return "device"; }
}
export async function pullMuted(api, who) { // the account's muted list is authoritative (GET after sign-in / account switch); only changes that FAILED to reach the account stay on top. null when the server could not be reached.
  if (!api || !who) return null;
  try { const d = await api("/api/connect/stories/muted"); const old = new Map(loadMuted(who).map((m) => [m.handle, m])); const pend = loadPending(who);
    const next = []; const seen = new Set();
    for (const m of d.muted || []) if (m && m.handle && pend[m.handle] !== "off") { seen.add(m.handle); next.push({ handle: m.handle, name: m.name || (old.get(m.handle) || {}).name || m.handle }); }
    for (const [h, v] of Object.entries(pend)) if (v === "on" && !seen.has(h)) next.push(old.get(h) || { handle: h, name: h });
    try { localStorage.setItem(muteKey(who), JSON.stringify(next)); } catch { /* storage blocked */ } return next; } catch { return null; }
}
// Device mute caches are keyed ONLY by the authoritative session boundary. No boundary means no key: nothing is read or written.
const pendKey = (who) => (who ? `howdiStoryMutePending:v1:${who}` : null);
function loadPending(who) { const k = pendKey(who); if (!k) return {}; try { const v = JSON.parse(localStorage.getItem(k) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } }
function setPending(who, handle, v) { const k = pendKey(who); if (!k) return; try { const p = loadPending(who); if (v) p[handle] = v; else delete p[handle]; localStorage.setItem(k, JSON.stringify(p)); } catch { /* storage blocked */ } }
const muteKey = (who) => (who ? `howdiStoryMuted:v1:${who}` : null);
export function loadMuted(who) { const k = muteKey(who); if (!k) return []; try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v.filter((x) => x && x.handle) : []; } catch { return []; } }
// Device persistence is verified, never assumed: it counts only when the stored list for this scope now contains the handle.
export function muteDeviceSaved(who, handle) { return loadMuted(who).some((m) => m.handle === handle); }
// The message mirrors what actually persisted. r is syncMute's result ("account" | "device").
export function muteResultMessage(name, r, deviceSaved) {
  const first = String(name || "").split(" ")[0];
  if (r === "account") return `Muted ${first}'s stories. Saved to your account.`;
  if (deviceSaved) return `Muted ${first}'s stories on this device.`;
  return "Couldn't save this mute. Try again.";
}
export function setMuted(who, handle, name, on) {
  const k = muteKey(who); if (!k) return [];
  try { const cur = loadMuted(who).filter((m) => m.handle !== handle); if (on) cur.push({ handle, name: name || handle }); localStorage.setItem(k, JSON.stringify(cur)); return cur; } catch { return loadMuted(who); }
}
