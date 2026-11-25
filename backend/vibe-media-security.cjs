"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream");

const PREFIX = "/media/vibes/";

function safeFolderForUser(userId) {
  return String(userId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
}

function opaqueFolderForUser(userId, secret, { production = process.env.NODE_ENV === "production" } = {}) {
  const key = String(secret || "");
  if (production && !key) throw new Error("HOWDI_CONNECT_REF_SECRET is required for Vibe media paths in production");
  if (!String(userId || "")) throw new Error("Vibe media owner is required");
  return require("node:crypto").createHmac("sha256", key || "howdi-local-development-only")
    .update(`howdi-vibe-media-folder-v1|${String(userId)}`).digest("hex").slice(0, 32);
}

function parseMediaPath(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith(PREFIX)) return null;
  let decoded;
  try { decoded = decodeURIComponent(pathname.slice(PREFIX.length)); } catch { return null; }
  const parts = decoded.split("/");
  if (parts.length !== 2) return null;
  const [folder, file] = parts;
  if (!/^[a-zA-Z0-9_-]{1,60}$/.test(folder) || !/^[a-zA-Z0-9._-]{1,150}$/.test(file)) return null;
  if (file === "." || file === ".." || folder === "." || folder === "..") return null;
  return { folder, file, suffix: `${PREFIX}${encodeURIComponent(folder)}/${encodeURIComponent(file)}` };
}

function parseByteRange(value, size) {
  if (value == null || value === "") return { kind: "full" };
  const raw = String(value);
  const match = /^bytes=(\d*)-(\d*)$/.exec(raw);
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(size) || size < 0) return { kind: "invalid" };
  let start;
  let end;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0 || size === 0) return { kind: "invalid" };
    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return { kind: "invalid" };
    end = Math.min(end, size - 1);
  }
  return { kind: "range", start, end };
}

function folderBelongsToUser(userId, folder, secret) {
  if (safeFolderForUser(userId) === folder) return true; // legacy stored media; always session/audience gated below
  try { return opaqueFolderForUser(userId, secret) === folder; } catch { return false; }
}

function canReadVibeMedia({ rows, viewerId, folder, mediaFolderSecret }) {
  const viewer = viewerId == null ? null : String(viewerId);
  const matches = Array.isArray(rows) ? rows : [];
  const linked = matches.filter((row) => folderBelongsToUser(row.creator_user_id, folder, mediaFolderSecret));
  if (linked.length) {
    // A reused object has one byte stream. Every binding must allow its delivery.
    return linked.every((row) => {
      const creator = String(row.creator_user_id || "");
      const owner = Boolean(viewer && viewer === creator);
      if (row.creator_active !== true || row.deleted_at != null) return false;
      if (row.processing_status !== "ready" || row.moderation_clear !== true || row.age_restricted !== false) return false;
      if (owner && String(row.status || "").toLowerCase() === "draft") return true;
      if (String(row.status || "").toLowerCase() !== "published" || row.publication_live !== true) return false;
      if (!owner && (row.vibe_blocked === true || row.connect_blocked === true)) return false;
      const visibility = String(row.visibility || "").toLowerCase();
      if (owner || visibility === "public") return true;
      return visibility === "followers" && viewer != null && row.is_follower === true;
    });
  }
  // Upload previews are not linked to a Vibe until the creator publishes/saves a draft.
  // New unlinked uploads use an opaque HMAC folder. Do not allow the legacy
  // sanitized account folder here: distinct account IDs can sanitize to the
  // same path. Legacy published/draft media remains available only when a
  // persisted Vibe row above proves ownership and audience.
  if (!viewer) return false;
  try { return opaqueFolderForUser(viewer, mediaFolderSecret) === folder; } catch { return false; }
}

function resolveInsideRoot(rootDir, folder, file, fsImpl = fs) {
  const root = path.resolve(rootDir);
  const target = path.resolve(root, folder, file);
  if (!target.startsWith(`${root}${path.sep}`)) return null;
  try {
    const realRoot = fsImpl.realpathSync(root);
    const realTarget = fsImpl.realpathSync(target);
    if (!realTarget.startsWith(`${realRoot}${path.sep}`)) return null;
    const stat = fsImpl.statSync(realTarget);
    if (!stat.isFile()) return null;
    return { fullPath: realTarget, stat };
  } catch { return null; }
}

function contentTypeFor(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4",
    ".webm": "video/webm", ".mov": "video/quicktime", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  })[ext] || "application/octet-stream";
}

function createVibeMediaHandler({ rootDir, getViewer, findAccessRows, mediaFolderSecret, allowedOrigins = [], fsImpl = fs }) {
  if (!rootDir || typeof getViewer !== "function" || typeof findAccessRows !== "function") {
    throw new TypeError("Vibe media handler requires rootDir, getViewer and findAccessRows");
  }

  return async function handleVibeMedia(req, res, pathname) {
    if (typeof pathname !== "string" || !pathname.startsWith(PREFIX)) return false;
    res.removeHeader?.("Access-Control-Allow-Origin");
    res.removeHeader?.("Access-Control-Allow-Credentials");
    const baseHeaders = {
      "Cache-Control": "private, no-store",
      "Pragma": "no-cache",
      "Vary": req.method === "OPTIONS"
        ? "Origin, Access-Control-Request-Method, Access-Control-Request-Headers"
        : "Authorization, Origin",
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-site",
    };
    const requestOrigin = String(req.headers.origin || "");
    const origins = allowedOrigins instanceof Set ? allowedOrigins : new Set(allowedOrigins.map((value) => String(value).trim()).filter(Boolean));
    if (requestOrigin && origins.has(requestOrigin)) {
      baseHeaders["Access-Control-Allow-Origin"] = requestOrigin;
      baseHeaders["Access-Control-Allow-Methods"] = "GET, HEAD, OPTIONS";
      baseHeaders["Access-Control-Expose-Headers"] = "Accept-Ranges, Content-Length, Content-Range";
    }
    const fail = (status, code, message, extra = {}) => {
      res.writeHead(status, { ...baseHeaders, "Content-Type": "application/json; charset=utf-8", ...extra });
      res.end(req.method === "HEAD" ? undefined : JSON.stringify({ status: "error", code, message }));
      return true;
    };
    if (req.method === "OPTIONS") {
      if (!requestOrigin || !origins.has(requestOrigin)) return fail(403, "ORIGIN_NOT_ALLOWED", "Media origin is not allowed.");
      const requestedMethod = String(req.headers["access-control-request-method"] || "").toUpperCase();
      const requestedHeaders = String(req.headers["access-control-request-headers"] || "")
        .split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
      if (!["GET", "HEAD"].includes(requestedMethod)
        || requestedHeaders.some((header) => !["authorization", "range"].includes(header))) {
        return fail(403, "PREFLIGHT_NOT_ALLOWED", "Media request is not allowed.");
      }
      res.writeHead(204, {
        ...baseHeaders,
        "Access-Control-Allow-Origin": requestOrigin,
        "Access-Control-Allow-Methods": "GET, HEAD",
        "Access-Control-Allow-Headers": "Authorization, Range",
        "Access-Control-Max-Age": "300",
      });
      res.end();
      return true;
    }
    if (req.method !== "GET" && req.method !== "HEAD") return fail(405, "METHOD_NOT_ALLOWED", "Use GET or HEAD.", { Allow: "GET, HEAD" });
    const parsed = parseMediaPath(pathname);
    if (!parsed) return fail(404, "MEDIA_NOT_FOUND", "Media is unavailable.");

    let viewer = null;
    if (req.headers.authorization !== undefined) {
      try { viewer = await getViewer(req); }
      catch { return fail(503, "MEDIA_AUTHORIZATION_UNAVAILABLE", "Media authorization is temporarily unavailable."); }
      if (!viewer?.id) return fail(404, "MEDIA_NOT_FOUND", "Media is unavailable.");
    }
    let rows;
    try { rows = await findAccessRows(parsed.suffix, viewer ? String(viewer.id) : null); }
    catch { return fail(503, "MEDIA_AUTHORIZATION_UNAVAILABLE", "Media authorization is temporarily unavailable."); }
    if (!canReadVibeMedia({ rows, viewerId: viewer?.id ?? null, folder: parsed.folder, mediaFolderSecret })) {
      return fail(404, "MEDIA_NOT_FOUND", "Media is unavailable.");
    }

    const resolved = resolveInsideRoot(rootDir, parsed.folder, parsed.file, fsImpl);
    if (!resolved) return fail(404, "MEDIA_NOT_FOUND", "Media is unavailable.");
    const { fullPath, stat } = resolved;
    const range = parseByteRange(req.headers.range, stat.size);
    if (range.kind === "invalid") return fail(416, "RANGE_NOT_SATISFIABLE", "Requested media range is unavailable.", { "Content-Range": `bytes */${stat.size}` });

    const headers = { ...baseHeaders, "Content-Type": contentTypeFor(fullPath) };
    let status = 200;
    let start = 0;
    let end = Math.max(0, stat.size - 1);
    if (range.kind === "range") {
      status = 206;
      start = range.start;
      end = range.end;
      headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
      headers["Content-Length"] = String(end - start + 1);
    } else {
      headers["Content-Length"] = String(stat.size);
    }
    res.writeHead(status, headers);
    if (req.method === "HEAD" || stat.size === 0) { res.end(); return true; }
    const stream = fsImpl.createReadStream(fullPath, range.kind === "range" ? { start, end } : undefined);
    pipeline(stream, res, () => { /* pipeline closes the file on disconnect or stream error. */ });
    return true;
  };
}

module.exports = { PREFIX, safeFolderForUser, opaqueFolderForUser, parseMediaPath, parseByteRange, canReadVibeMedia, resolveInsideRoot, createVibeMediaHandler };
