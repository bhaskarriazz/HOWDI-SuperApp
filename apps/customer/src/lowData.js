// E05 low-data decisions (lowData.js). Pure: no network, no DOM writes, no storage writes, no React.
// Source of truth is the existing XA02 preference `data.saver` in howdiNewPrefs (key howdi.prefs.v1). This module only READS it
// and never mutates it. Call-quality (`data.lowCalls`) is deliberately separate and is NOT part of the media decision.
// There is no backend image-size contract, so no URL is ever rewritten: the only "smaller" source is a caller-supplied
// `smallSrc` (for example an existing `thumbnail` field). With no such value the original source is returned unchanged.
import { loadPrefs, normalizePrefs } from "./howdiNewPrefs.js";

export const MEDIA_KINDS = Object.freeze(["image", "video"]);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" && v.trim() ? v : undefined);

// Is Data Saver on? Accepts a prefs object (raw or normalised), or nothing (then reads stored prefs). Anything unexpected = off,
// so media behaves exactly as it does today. Only a literal `true` enables it.
export function isDataSaverOn(prefs) {
  let p = prefs;
  if (p === undefined) { try { p = loadPrefs(); } catch { return false; } }
  if (!isObj(p)) return false;
  let n; try { n = normalizePrefs(p); } catch { return false; }
  return n.data.saver === true;
}

// Summary of the current mode. `callQuality` just reports the separate call preference; nothing here depends on it.
export function lowDataState(prefs) {
  const enabled = isDataSaverOn(prefs);
  let callLow = false;
  try { const p = prefs === undefined ? loadPrefs() : prefs; callLow = isObj(p) && isObj(p.data) && p.data.lowCalls === true; } catch { /* keep false */ }
  return Object.freeze({ enabled, autoplay: !enabled, callQuality: callLow ? "low" : "normal" });
}

// Should this item wait for a tap? `userRequested` (manual per-item load) always wins. Unsupported kinds are never deferred.
export function shouldDefer(kind, prefs, { userRequested = false } = {}) {
  if (userRequested === true) return false;
  if (!MEDIA_KINDS.includes(kind)) return false;
  return isDataSaverOn(prefs);
}

// Props to spread on <video> or <img>. Disabled => `{}`-equivalent "today's behaviour" is signalled by `deferred:false`
// and NO opinions on autoplay/preload/loading (undefined), so existing screens keep their own attributes.
export function mediaHints(kind, prefs, { userRequested = false, src, smallSrc, poster } = {}) {
  const base = { kind, deferred: false, src: str(src) };
  if (!MEDIA_KINDS.includes(kind)) return Object.freeze({ ...base, supported: false });
  if (!shouldDefer(kind, prefs, { userRequested })) {
    // saver off, or the person tapped to load: full source. A tapped video may play; it is their action.
    return Object.freeze({ ...base, supported: true, userRequested: userRequested === true, ...(userRequested === true && isDataSaverOn(prefs) && kind === "video" ? { preload: "auto", autoPlay: false } : {}) });
  }
  if (kind === "video") {
    return Object.freeze({ ...base, supported: true, deferred: true, autoPlay: false, preload: "none", poster: str(poster), loadLabel: "Play" });
  }
  const small = str(smallSrc);
  return Object.freeze({ ...base, supported: true, deferred: !small, src: small || base.src, loading: "lazy", decoding: "async", loadLabel: "Load photo", usedSmallSource: !!small });
}

// Convenience for image sources: the caller-supplied smaller source when saver is on and not overridden, else the original.
export function pickImageSrc(prefs, { src, smallSrc, userRequested = false } = {}) {
  const s = str(smallSrc);
  return s && shouldDefer("image", prefs, { userRequested }) ? s : str(src);
}
