'use strict';

const fs = require('node:fs');
const path = require('node:path');

function createVibeMediaSecurity({ pool, getVibeViewer, VIBE_MEDIA_DIR, sr04 }) {
  if (!pool || typeof getVibeViewer !== 'function' || !VIBE_MEDIA_DIR) {
    throw new TypeError('vibe media security requires pool, getVibeViewer, and VIBE_MEDIA_DIR');
  }

  async function serveVibeStudioMedia(req, pathname, res) {
    const prefix = "/media/vibes/";
    if (!pathname.startsWith(prefix)) return false;
    let relative = "";
    try { relative = decodeURIComponent(pathname.slice(prefix.length)); } catch { return false; }
    const parts = relative.split("/").filter(Boolean);
    if (parts.length !== 2) return false;
    const folder = parts[0].replace(/[^a-zA-Z0-9_-]/g, "");
    const file = parts[1].replace(/[^a-zA-Z0-9._-]/g, "");
    if (!folder || !file) return false;
    const full = path.join(VIBE_MEDIA_DIR, folder, file);
    const root = path.resolve(VIBE_MEDIA_DIR) + path.sep;
    if (!path.resolve(full).startsWith(root) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return false;

    // P0 Vibe Privacy Security — Authenticated media delivery and ACL enforcement
    let viewer = null;
    try {
      viewer = await getVibeViewer(req);
      if (!viewer) {
        const rawUrl = req.url || "";
        const qIdx = rawUrl.indexOf("?");
        if (qIdx !== -1) {
          const sp = new URLSearchParams(rawUrl.slice(qIdx));
          const token = sp.get("token") || sp.get("auth") || sp.get("ticket");
          if (token && (!sr04 || sr04.plausibleToken(token))) {
            const fakeReq = Object.create(req);
            fakeReq.headers = Object.assign({}, req.headers, { authorization: `Bearer ${token}` });
            viewer = await getVibeViewer(fakeReq);
          }
        }
      }
    } catch {}

    const relativePath = `/media/vibes/${folder}/${file}`;
    let vibe = null;
    try {
      const q = await pool.query(`
        SELECT v.id, v.creator_user_id, v.visibility, v.status, v.deleted_at
        FROM vibes v
        LEFT JOIN vibe_media vm ON vm.vibe_id = v.id
        WHERE vm.media_url LIKE $1 OR v.cover_url LIKE $1
        LIMIT 1
      `, [`%${relativePath}%`]);
      vibe = q.rows[0] || null;
    } catch {}

    const isOwner = viewer && (
      (vibe && String(viewer.id) === String(vibe.creator_user_id)) ||
      (!vibe && String(viewer.id).replace(/[^a-zA-Z0-9_-]/g, "_") === folder)
    );

    let allowed = false;
    let statusCode = 403;
    let statusMessage = "Access denied";

    if (vibe) {
      if (vibe.deleted_at) {
        res.writeHead(404, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store, private",
          "X-Content-Type-Options": "nosniff"
        });
        res.end(JSON.stringify({ status: "error", code: "NOT_FOUND", message: "Media not found" }));
        return true;
      }

      const visibility = String(vibe.visibility || "public").toLowerCase();
      const status = String(vibe.status || "draft").toLowerCase();

      if (status === "draft") {
        if (isOwner) {
          allowed = true;
        } else if (!viewer) {
          statusCode = 401;
          statusMessage = "Authentication required";
        } else {
          statusCode = 403;
          statusMessage = "Draft media is private to the creator";
        }
      } else if (visibility === "private") {
        if (isOwner) {
          allowed = true;
        } else if (!viewer) {
          statusCode = 401;
          statusMessage = "Authentication required";
        } else {
          statusCode = 403;
          statusMessage = "Private media access denied";
        }
      } else if (visibility === "followers") {
        if (isOwner) {
          allowed = true;
        } else if (!viewer) {
          statusCode = 401;
          statusMessage = "Authentication required";
        } else {
          try {
            const fq = await pool.query(`
              SELECT 1 FROM vibe_follows
              WHERE creator_user_id = $1 AND follower_user_id = $2
              LIMIT 1
            `, [String(vibe.creator_user_id), String(viewer.id)]);
            if (fq.rows.length > 0) {
              allowed = true;
            } else {
              statusCode = 403;
              statusMessage = "Followers-only media access denied";
            }
          } catch {
            statusCode = 403;
            statusMessage = "Followers verification unavailable";
          }
        }
      } else {
        // Public published Vibe
        allowed = true;
      }
    } else {
      // Unlinked draft media: creator only
      if (isOwner) {
        allowed = true;
      } else if (!viewer) {
        statusCode = 401;
        statusMessage = "Authentication required";
      } else {
        statusCode = 403;
        statusMessage = "Access denied";
      }
    }

    if (!allowed) {
      res.writeHead(statusCode, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "Pragma": "no-cache",
        "X-Content-Type-Options": "nosniff"
      });
      res.end(JSON.stringify({ status: "error", code: statusCode === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: statusMessage }));
      return true;
    }

    const stat = fs.statSync(full), ext = path.extname(full).toLowerCase();
    const type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".mp4" ? "video/mp4" : ext === ".webm" ? "video/webm" : ext === ".mov" ? "video/quicktime" : "image/jpeg";
    const isPublic = vibe && String(vibe.visibility).toLowerCase() === "public" && String(vibe.status).toLowerCase() === "published";
    const cacheControl = isPublic ? "public, max-age=86400, stale-while-revalidate=3600" : "private, no-cache, no-store, must-revalidate";

    const common = {
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": isPublic ? "*" : (req.headers.origin || ""),
      "Vary": isPublic ? "Origin" : "Origin, Authorization, Cookie",
      "X-Content-Type-Options": "nosniff"
    };
    if (!isPublic) common["Pragma"] = "no-cache";

    const range = String(req.headers.range || "");
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const start = m[1] ? Math.max(0, Number(m[1])) : 0;
        const end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : Math.min(stat.size - 1, start + 1024 * 1024 - 1);
        if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < stat.size) {
          res.writeHead(206, { ...common, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
          fs.createReadStream(full, { start, end }).pipe(res);
          return true;
        } else {
          res.writeHead(416, { ...common, "Content-Range": `bytes */${stat.size}` });
          res.end();
          return true;
        }
      }
    }

    res.writeHead(200, { ...common, "Content-Length": stat.size });
    fs.createReadStream(full).pipe(res);
    return true;
  }

  return { serveVibeStudioMedia };
}

module.exports = { createVibeMediaSecurity };
