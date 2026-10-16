// Story music — local service (Founder-approved missed-flow exception, 2026-10-07).
// Backend truth today: a Story stores `music_track` as a label (VARCHAR 120). There is no music catalogue, audio,
// duration, favourites store or clip/segment model, and none is built here. This service serves the four HOWDI mood
// tracks the Story composer already offered, as LOCAL PREVIEW DATA (label only: no audio, no duration). It is not a
// production catalogue; a licensed catalogue/provider can later replace fetchTracks() without changing the UI.
export const BUILTIN_TRACKS = [
  { id: "howdi-soft-acoustic", title: "Soft acoustic", mood: "Calm", genre: "Acoustic", tint: "#f97316" },
  { id: "howdi-happy-beat", title: "Happy beat", mood: "Happy", genre: "Pop", tint: "#ec4899" },
  { id: "howdi-calm-ambient", title: "Calm ambient", mood: "Relaxed", genre: "Ambient", tint: "#0d9488" },
  { id: "howdi-festival-vibe", title: "Festival vibe", mood: "Celebration", genre: "Folk", tint: "#7c3aed" },
];
export const MUSIC_CATALOGUE_SOURCE = "local-preview";
const SAVED_KEY = "howdiStoryMusicSaved";

export async function fetchTracks({ q = "", mood = "", genre = "" } = {}) {
  const needle = q.trim().toLowerCase();
  return BUILTIN_TRACKS.filter((t) => (!needle || `${t.title} ${t.mood} ${t.genre}`.toLowerCase().includes(needle)) && (!mood || t.mood === mood) && (!genre || t.genre === genre));
}

// Saved songs stay on this device only (no favourites backend yet).
export function loadSaved() {
  try { const v = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}
export function setSaved(id, on) {
  try { const cur = new Set(loadSaved()); on ? cur.add(id) : cur.delete(id); localStorage.setItem(SAVED_KEY, JSON.stringify([...cur])); } catch { /* ignore */ }
}
// What a Story stores today: the label (backend keeps 120 characters, no segment offset).
export const trackLabel = (t) => (t ? String(t.title).slice(0, 120) : "");
export const findTrackByLabel = (label) => BUILTIN_TRACKS.find((t) => t.title === label) || null;
export const MOODS = ["Calm", "Happy", "Relaxed", "Celebration"];
export const GENRES = ["Acoustic", "Pop", "Ambient", "Folk"];
