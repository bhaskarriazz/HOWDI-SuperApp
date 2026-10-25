// C06 New Vibe — upload helpers. PURE functions only: no React, no network, no timers, no state of their own.
// The component (VibeCreateV2.jsx) keeps the single source of truth for the upload; these functions only answer questions about it,
// so there is no second state machine to drift out of step with the screen.
//
// Backend facts this mirrors (backend/server.js `saveVibeStudioMedia`, `POST /api/v1/vibes/media/upload`):
//   one JSON request with a base64 data URL; media <= 8 MB, cover <= 4 MB; JPG PNG WEBP MP4 WEBM MOV; no sessions, chunks or offsets.
// So an interrupted upload can only be RESTARTED. The word "Resume" is therefore never produced unless the caller states, from a
// real server capability, that durable sessions exist (see `retryLabel`).

const MB = 1024 * 1024;
export const LIMITS = Object.freeze({ media: 8 * MB, cover: 4 * MB });
export const ALLOWED_TYPES = Object.freeze(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]);
export const ACCEPT = ALLOWED_TYPES.join(",");
export const UPLOAD_TIMEOUT_MS = 120000; // the component's XHR timeout, kept here so the message can name it

const mbText = (n) => `${n / MB} MB`;

// Decoded size of a base64 data URL, used only when a file has no `size` (a recorded blob always has one).
export function dataUrlBytes(dataUrl) {
  const m = String(dataUrl || "").match(/^data:[^;]+;base64,(.*)$/);
  if (!m) return 0;
  const b = m[1];
  return Math.floor((b.length * 3) / 4) - (b.endsWith("==") ? 2 : b.endsWith("=") ? 1 : 0);
}

/**
 * Check a chosen or recorded file BEFORE any bytes are sent.
 * @param file    {name?, type, size?, dataUrl?}
 * @param opts    {kind: "media"|"cover", online?: boolean}  (pass navigator.onLine; omitted = not checked)
 * @returns       {ok:true} | {ok:false, code, message}
 */
export function validateMedia(file, { kind = "media", online } = {}) {
  if (!file) return { ok: false, code: "NO_FILE", message: "Add a photo or video first." };
  const type = String(file.type || "").toLowerCase();
  if (!ALLOWED_TYPES.includes(type)) return { ok: false, code: "BAD_TYPE", message: "Choose a JPG, PNG or WEBP photo, or an MP4, WEBM or MOV video." };
  const size = Number.isFinite(file.size) && file.size > 0 ? file.size : dataUrlBytes(file.dataUrl);
  if (!size) return { ok: false, code: "EMPTY", message: "This file looks empty. Choose another one." };
  const max = LIMITS[kind === "cover" ? "cover" : "media"];
  if (size > max) return { ok: false, code: "TOO_LARGE", message: `This file is over ${mbText(max)}. Choose a shorter video or a smaller photo.` };
  if (online === false) return { ok: false, code: "OFFLINE", message: "You're offline. Connect to the internet, then try again. Your draft is kept." };
  return { ok: true };
}

/**
 * Turn whatever an upload or publish step threw into one friendly, consistent result.
 * The component throws Error with `.status` (HTTP) and/or `.network` (XHR error/timeout); the server sends `.message`.
 * @returns {code, message, retryable, keepDraft, needsLogin}
 *   keepDraft  = show the "saved as a draft" screen (the same rule the component already uses: network, no status, or >= 500)
 *   retryable  = trying the same file again can help
 *   needsLogin = call onRequireLogin
 */
export function classifyUploadError(e, { online } = {}) {
  const status = Number(e && e.status) || 0;
  const raw = String((e && e.message) || "");
  const lower = raw.toLowerCase();
  const out = (code, message, retryable, keepDraft = false, needsLogin = false) => ({ code, message, retryable, keepDraft, needsLogin });
  if (status === 401) return out("AUTH", "Please sign in again to post your Vibe.", false, false, true);
  if (online === false) return out("OFFLINE", "You're offline. Connect to the internet, then retry. Your draft is kept.", true, true);
  if (status === 413 || /\b8 mb\b|\b4 mb\b|too large|payload/.test(lower)) return out("TOO_LARGE", "This file is too large for Vibes right now. Choose a shorter video or a smaller photo.", false);
  if (/must be jpg|invalid vibe media|unsupported|mime/.test(lower)) return out("BAD_TYPE", "That file type isn't supported. Choose a JPG, PNG or WEBP photo, or an MP4, WEBM or MOV video.", false);
  if (/choose a photo or video|add a photo or video/.test(lower)) return out("NO_FILE", "Add a photo or video first.", false);
  if (status === 429) return out("BUSY", "Too many tries in a short time. Wait a minute, then retry.", true);
  if (e && e.timeout) return out("TIMEOUT", `The upload took longer than ${UPLOAD_TIMEOUT_MS / 60000} minutes and was stopped. Nothing was posted. Retry on a stronger connection.`, true, true);
  if (e && e.network) return out("NETWORK", "The network got weak, so the upload stopped. Nothing was posted. Retry when the connection is better.", true, true);
  if (!status || status >= 500) return out("SERVER", "HOWDI couldn't finish this just now. Nothing was posted. Please retry.", true, true);
  return out("REJECTED", raw || "This Vibe couldn't be posted. Check it and try again.", false);
}

// ---- reuse of already-uploaded media (G3: a failure AFTER the file was stored must not upload it again) -----------------------------
// The component holds `uploaded` = the {url,type,mimeType,fileSizeBytes} the server returned, and `uploadedFor` = fileFingerprint(file)
// at that time. These two functions decide whether it is still valid; they hold no state.
export const fileFingerprint = (file) => (file ? `${file.name || ""}|${String(file.type || "").toLowerCase()}|${file.size || dataUrlBytes(file.dataUrl)}|${String(file.dataUrl || "").length}` : "");

/** The stored media for this exact file, or null if the user changed the file (or nothing was stored). */
export function reusableMedia(uploaded, uploadedFor, file) {
  if (!uploaded || !uploaded.url || !uploadedFor || !file) return null;
  return uploadedFor === fileFingerprint(file) ? uploaded : null;
}

/** Which step a (re)try must run next. `uploaded` is the reusable media (or null); `vibe` the created draft Vibe {id} (or null). */
export function nextStep({ uploaded, vibe } = {}) {
  if (!uploaded) return "upload";
  if (!vibe || !vibe.id) return "create";
  return "publish";
}
export const STEP_LABEL = Object.freeze({ upload: "uploading your file", create: "saving your Vibe", publish: "posting your Vibe" });

/** The honest figure for an interrupted screen: a stop after the file was stored is not "stopped at 100%". */
export function stoppedText(pct, step, kept) {
  const where = step === "upload" ? `Stopped at ${Math.max(0, Math.min(99, Math.round(pct || 0)))}%` : `Your file is uploaded. Stopped while ${STEP_LABEL[step] || "posting"}`;
  return `${where}${kept ? " · draft kept on this device" : " · keep this page open to retry"}`;
}

// ---- wording: Retry vs Resume ---------------------------------------------------------------------------------------------------------
/**
 * The button label for an interrupted upload. Only a server that really keeps durable upload sessions may say "Resume".
 * `capabilities.durableUploads` must come from the API, never be hard-coded true. Default and every restart path: "Retry upload".
 */
export function retryLabel({ busy = false, pct = 0, capabilities } = {}) {
  if (busy) return `Uploading ${Math.round(pct)}%`;
  return capabilities && capabilities.durableUploads === true ? "Resume upload" : "Retry upload";
}

// ---- accessible progress -------------------------------------------------------------------------------------------------------------
// A live region that announced every percent would be unusable. Announce at quarter points, on phase changes and on the outcome.
export function progressAnnouncement(prevPct, pct, phase) {
  if (phase === "stopped") return "Upload stopped. Nothing was posted.";
  if (phase === "done") return "Upload finished. Posting your Vibe.";
  if (phase === "posted") return "Your Vibe is live.";
  if (phase === "cancelled") return "Upload cancelled. Your draft is kept.";
  const q = (n) => Math.floor(Math.max(0, Math.min(100, n || 0)) / 25);
  if (pct <= 0 || q(pct) > q(prevPct)) return `Uploading, ${Math.min(99, Math.round(pct || 0))} percent.`;
  return "";
}
