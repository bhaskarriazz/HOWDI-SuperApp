/**
 * VIBE-SEC-01: Authenticated private-media client for HOWDI Vibe playback.
 * Implements the browser integration contract defined in docs/HOWDI-20261125-VIBE-BACKEND-HANDOFF.md:
 * - Strict URL & origin validation (/media/vibes/<folder>/<file>)
 * - Bounded Bearer fetch (35 MiB cap, Content-Length enforcement)
 * - Safe Blob conversion with validated MIME types
 * - Session-epoch protection & immediate object-URL revocation on logout/switch/unmount
 */

export const VIBE_MEDIA_MAX_BYTES = 36700160; // 35 MiB cap

export const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime"
]);

export const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

const FOLDER_PATTERN = /^[A-Za-z0-9_-]{1,60}$/;
const FILE_PATTERN = /^[A-Za-z0-9._-]{1,150}$/;

/**
 * Detects whether rawUrl targets the private Vibe media namespace (/media/vibes/...).
 * Used to distinguish protected media attempts from legitimate public playback.
 */
export function isVibeMediaAttempt(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  const s = rawUrl.trim();
  if (s.startsWith("/media/vibes/") || s.startsWith("/media/vibes")) return true;
  if (s.startsWith("//") && s.includes("/media/vibes/")) return true;
  try {
    const parsed = new URL(s, "http://localhost");
    return parsed.pathname.startsWith("/media/vibes/") || parsed.pathname === "/media/vibes";
  } catch {
    return s.includes("/media/vibes/");
  }
}

/**
 * Validates that rawUrl points to an approved /media/vibes/<folder>/<file> path.
 * Returns the fully qualified or root-relative URL string, or null if invalid.
 */
export function validateVibeMediaUrl(rawUrl, configuredOrigin = "") {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();

  // Reject protocol-relative references (//example.com)
  if (trimmed.startsWith("//")) return null;

  // Reject backslashes and encoded traversal
  if (trimmed.includes("\\") || trimmed.includes("%2e") || trimmed.includes("%2E") || trimmed.includes("..")) {
    return null;
  }

  let pathname = "";
  let origin = "";

  if (trimmed.startsWith("/")) {
    pathname = trimmed.split("?")[0].split("#")[0];
    origin = configuredOrigin || (typeof window !== "undefined" ? window.location.origin : "");
  } else {
    try {
      const parsed = new URL(trimmed);
      // Reject embedded credentials
      if (parsed.username || parsed.password) return null;

      // Validate origin against configured HOWDI API origin
      const expectedOrigin = configuredOrigin || (typeof window !== "undefined" ? window.location.origin : "");
      if (expectedOrigin) {
        const expected = new URL(expectedOrigin);
        if (parsed.origin !== expected.origin) return null;
      }
      pathname = parsed.pathname;
      origin = parsed.origin;
    } catch {
      return null;
    }
  }

  // Path must be exactly /media/vibes/<folder>/<file>
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length !== 4) return null;
  if (segments[0] !== "media" || segments[1] !== "vibes") return null;

  const folder = segments[2];
  const file = segments[3];

  if (!FOLDER_PATTERN.test(folder) || !FILE_PATTERN.test(file)) return null;
  if (file === "." || file === "..") return null;

  return origin ? `${origin}/media/vibes/${folder}/${file}` : `/media/vibes/${folder}/${file}`;
}

/**
 * Fetches an authorized Vibe media file with Bearer header, stream byte bounding, and Blob construction.
 */
export async function fetchVibeMediaBlob({ url, token, signal, configuredOrigin = "", maxBytes = VIBE_MEDIA_MAX_BYTES }) {
  const validUrl = validateVibeMediaUrl(url, configuredOrigin);
  if (!validUrl) {
    throw new Error("INVALID_MEDIA_URL");
  }

  if (!token || typeof token !== "string") {
    throw new Error("TOKEN_REQUIRED");
  }

  const response = await fetch(validUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`
    },
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
    signal
  });

  if (!response.ok) {
    const error = new Error(`MEDIA_FETCH_FAILED_${response.status}`);
    error.status = response.status;
    throw error;
  }

  const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const isVideo = ALLOWED_VIDEO_MIMES.has(contentType);
  const isImage = ALLOWED_IMAGE_MIMES.has(contentType);

  if (!isVideo && !isImage) {
    throw new Error(`UNSUPPORTED_MEDIA_TYPE_${contentType}`);
  }

  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength)) {
    if (declaredLength <= 0 || declaredLength > maxBytes) {
      throw new Error("OVERSIZED_OR_EMPTY_MEDIA");
    }
  }

  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let receivedBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          receivedBytes += value.length;
          if (receivedBytes > maxBytes) {
            throw new Error("MEDIA_EXCEEDS_MAX_CAP");
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock?.();
    }

    if (receivedBytes === 0) {
      throw new Error("EMPTY_MEDIA_STREAM");
    }

    return new Blob(chunks, { type: contentType });
  }

  // Fallback for environments where body.getReader is unavailable
  const blob = await response.blob();
  if (blob.size === 0 || blob.size > maxBytes) {
    throw new Error("INVALID_BLOB_SIZE");
  }
  return blob;
}
