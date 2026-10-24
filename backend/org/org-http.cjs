'use strict';
// Organisation OS — small HTTP helpers shared by the member routes and Admin API v1.
const { OrgError } = require('./org-db.cjs');

function send(res, http, body) {
  if (res.headersSent) return;
  res.writeHead(http, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
const ok = (res, body, http = 200) => send(res, http, { status: 'success', ...body });
const fail = (res, http, code, message) => send(res, http, { status: 'error', code, message });

function readJson(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '');
    if (!/^application\/json\b/i.test(type)) { reject(new OrgError(415, 'JSON_REQUIRED', 'Send a JSON body.')); return; }
    // The admin route gate may already have read and parsed the body (server getBody caches it on the request); reuse it.
    if (req.__howdiBodyP) {
      Promise.resolve(req.__howdiBodyP).then((v) => { if (req.rawBody && req.rawBody.length > limit) reject(new OrgError(413, 'BODY_TOO_LARGE', 'Request body is too large.')); else if (!v || typeof v !== 'object' || Array.isArray(v)) reject(new OrgError(400, 'INVALID_JSON', 'The JSON body could not be read.')); else resolve(v); },
        () => reject(new OrgError(400, 'INVALID_JSON', 'The JSON body could not be read.')));
      return;
    }
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new OrgError(413, 'BODY_TOO_LARGE', 'Request body is too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(); resolve(v); }
      catch { reject(new OrgError(400, 'INVALID_JSON', 'The JSON body could not be read.')); }
    });
    req.on('error', () => reject(new OrgError(400, 'INVALID_BODY', 'The request body could not be read.')));
  });
}

function handleError(res, e) {
  if (e instanceof OrgError) { fail(res, e.http, e.code, e.message); return; }
  console.error('[ORG]', e && e.message);
  fail(res, 500, 'SERVER_ERROR', 'Something went wrong. Please try again.');
}

module.exports = { send, ok, fail, readJson, handleError };
