'use strict';
// School video — HTTP routes, mounted under /api/v8/school/video (the School OS prefix on the baseline).
//
//   Identity   the customer session (deps.viewer) is the only identity source. X-HOWDI-Space: ORG-XXXXXX selects the school.
//              X-HOWDI-School-Role optionally selects which school role acts; otherwise the highest-authority role acts.
//   Sections   NOT created here. Sections, classes, years, subjects and students are School-core records. Assignments name a
//              section with the same selector the core uses for homework: { year, class, section }.
//   Tokens     upload and playback use short-lived signed tokens bound to the account, the tenant and the version.
//   Privacy    responses carry public codes (LSN-, ORG-) and School-core names only. No storage keys, paths or internal ids.
const { ok, fail, readJson, handleError } = require('../org/org-http.cjs');
const { createOrgDb, createReadiness, OrgError } = require('../org/org-db.cjs');
const svc = require('./school-video-service.cjs');
const { StorageError, headCheckFor } = require('./school-video-storage.cjs');
const { createTokens } = require('./school-video-tokens.cjs');

const PREFIX = '/api/v8/school/video';
const LSN = 'LSN-[A-Z2-7]{6}';
const TOKEN = '[A-Za-z0-9_\\-.]{20,2048}';
const ROUTES = [
  ['GET', 'me', new RegExp(`^${PREFIX}/me$`)],
  ['GET', 'listLessons', new RegExp(`^${PREFIX}/lessons$`)],
  ['POST', 'createLesson', new RegExp(`^${PREFIX}/lessons$`)],
  ['GET', 'getLesson', new RegExp(`^${PREFIX}/lessons/(${LSN})$`)],
  ['PATCH', 'updateLesson', new RegExp(`^${PREFIX}/lessons/(${LSN})$`)],
  ['POST', 'initUpload', new RegExp(`^${PREFIX}/lessons/(${LSN})/uploads$`)],
  ['PUT', 'putUpload', new RegExp(`^${PREFIX}/uploads/(${TOKEN})$`)],
  ['POST', 'submit', new RegExp(`^${PREFIX}/lessons/(${LSN})/submit$`)],
  ['POST', 'review', new RegExp(`^${PREFIX}/lessons/(${LSN})/review$`)],
  ['POST', 'publish', new RegExp(`^${PREFIX}/lessons/(${LSN})/publish$`)],
  ['POST', 'unpublish', new RegExp(`^${PREFIX}/lessons/(${LSN})/unpublish$`)],
  ['POST', 'assign', new RegExp(`^${PREFIX}/lessons/(${LSN})/assignments$`)],
  ['POST', 'unassign', new RegExp(`^${PREFIX}/lessons/(${LSN})/assignments/remove$`)],
  ['GET', 'playback', new RegExp(`^${PREFIX}/lessons/(${LSN})/playback$`)],
  ['GET', 'media', new RegExp(`^${PREFIX}/media/(${TOKEN})$`)],
  ['GET', 'getProgress', new RegExp(`^${PREFIX}/lessons/(${LSN})/progress$`)],
  ['POST', 'postProgress', new RegExp(`^${PREFIX}/lessons/(${LSN})/progress$`)],
  ['POST', 'aiJobs', new RegExp(`^${PREFIX}/ai-jobs$`)],
];

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || ''));
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start; let end;
  if (m[1] === '') { const suffix = Number(m[2]); start = Math.max(0, size - suffix); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return { invalid: true };
  return { start, end };
}

function createSchoolVideoV1(deps) {
  const { pool, viewer, resolveUserByHandle, storage } = deps;
  if (!storage) throw new Error('school video storage adapter is required');
  const db = deps.db || createOrgDb(pool);
  const ready = deps.ready || createReadiness(pool);
  const tokens = deps.tokens || createTokens(deps.tokenSecret);
  const maxVideoBytes = deps.maxVideoBytes || 200 * 1024 * 1024;
  const signToken = tokens.sign;
  void resolveUserByHandle; // reserved: assignment and progress use School-core records, not handles

  async function actorFor(req, userId) {
    const space = req.headers['x-howdi-space'];
    if (typeof space !== 'string' || !space) throw new OrgError(400, 'SPACE_REQUIRED', 'Choose a school first.');
    const roleHeader = req.headers['x-howdi-school-role'];
    const actor = await svc.resolveActor(db, { userId, spaceCode: space, wantedRole: roleHeader === undefined ? undefined : String(roleHeader) });
    if (!actor) throw new OrgError(403, 'NOT_A_MEMBER', 'You are not a member of this school.');
    return actor;
  }

  async function putUpload(req, res, token, userId) {
    const p = tokens.verify(token, ['upload']);
    if (!p || String(p.u) !== String(userId)) throw new OrgError(401, 'UPLOAD_TOKEN_INVALID', 'This upload link is not valid for your account.');
    const actor = await db.asTenant({ tenantId: String(p.t), userId: String(userId) }, (q) => svc.actorFromUser(q, { userId, tenantId: p.t }));
    if (!actor || !actor.can('school.video.author')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot upload here.');
    const version = await svc.loadUploadForWrite(db, actor, p.v);

    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== version.mime) { res.setHeader('Connection', 'close'); throw new OrgError(415, 'UNSUPPORTED_TYPE', 'The file type does not match what you declared.'); }
    if (req.headers['content-length'] === undefined) { res.setHeader('Connection', 'close'); throw new OrgError(411, 'LENGTH_REQUIRED', 'Send the file size.'); }
    if (Number(req.headers['content-length']) !== Number(version.declared_bytes)) {
      res.setHeader('Connection', 'close');
      throw new OrgError(400, 'LENGTH_MISMATCH', 'The file size does not match what you declared.');
    }
    let outcome;
    try {
      const written = await storage.write(`t/${actor.tenantId}/v/${version.id}/${version.kind}`, req, {
        maxBytes: Number(version.declared_bytes), checkHead: headCheckFor(version.kind, version.mime),
      });
      outcome = { ok: true, bytes: written.bytes, sha256: written.sha256 };
    } catch (e) {
      if (e instanceof StorageError && ['TOO_LARGE', 'INVALID_SIGNATURE', 'EMPTY'].includes(e.code)) {
        res.setHeader('Connection', 'close');
        outcome = { ok: false, code: e.code, message: e.message };
      } else {
        throw e; // storage not available: the version stays UPLOADING and can be retried until it expires
      }
    }
    const result = await svc.finishUpload(db, actor, version, outcome);
    if (!outcome.ok) { fail(res, 422, outcome.code, outcome.message); return; }
    ok(res, result, 201);
  }

  async function streamMedia(req, res, token, userId) {
    const auth = await svc.authorizeStream(db, token, { verify: tokens.verify, userId });
    if (!auth) throw new OrgError(404, 'NOT_FOUND', 'Media not found.');
    const size = auth.bytes;
    let start = 0; let end = size - 1; let status = 200;
    if (auth.kind === 'video') {
      const range = parseRange(req.headers.range, size);
      if (range && range.invalid) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Cache-Control': 'private, no-store' });
        res.end();
        return;
      }
      if (range) { start = range.start; end = range.end; status = 206; }
    }
    let opened;
    try { opened = await storage.open(auth.storageKey, { start, end }); }
    catch { throw new OrgError(404, 'NOT_FOUND', 'Media not found.'); }
    const headers = {
      'Content-Type': auth.mime, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    };
    if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    res.writeHead(status, headers);
    opened.stream.on('error', () => res.destroy());
    opened.stream.pipe(res);
  }

  async function dispatch(name, m, req, res, userId) {
    const code = m[1];
    if (name === 'putUpload') return putUpload(req, res, code, userId);
    if (name === 'media') return streamMedia(req, res, code, userId);

    const actor = await actorFor(req, userId);
    switch (name) {
      case 'me': return ok(res, await svc.getMe(db, actor));
      case 'listLessons': return ok(res, { lessons: await svc.listLessons(db, actor) });
      case 'createLesson': return ok(res, { lesson: await svc.createLesson(db, actor, await readJson(req)) }, 201);
      case 'getLesson': return ok(res, { lesson: await svc.getLesson(db, actor, code) });
      case 'updateLesson': return ok(res, { lesson: await svc.updateLesson(db, actor, code, await readJson(req)) });
      case 'initUpload': return ok(res, await svc.initUpload(db, actor, code, await readJson(req), { maxVideoBytes, signToken }), 201);
      case 'submit': return ok(res, { lesson: await svc.submitForReview(db, actor, code) });
      case 'review': return ok(res, { lesson: await svc.reviewLesson(db, actor, code, await readJson(req)) });
      case 'publish': return ok(res, { lesson: await svc.publishLesson(db, actor, code) });
      case 'unpublish': return ok(res, { lesson: await svc.unpublishLesson(db, actor, code) });
      case 'assign': return ok(res, await svc.assignLesson(db, actor, code, await readJson(req)), 201);
      case 'unassign': return ok(res, await svc.unassignLesson(db, actor, code, await readJson(req)));
      case 'playback': {
        const pb = await svc.issuePlayback(db, actor, code, { signToken });
        return ok(res, {
          expires_at: pb.expires_at,
          video: { mime: pb.video.mime, bytes: pb.video.bytes, stream_path: `${PREFIX}/media/${pb.video.stream_token}` },
          captions: pb.captions.map((c) => ({ language: c.language, stream_path: `${PREFIX}/media/${c.stream_token}` })),
        });
      }
      case 'getProgress': return ok(res, { progress: await svc.getProgress(db, actor, code) });
      case 'postProgress': return ok(res, { progress: await svc.recordProgress(db, actor, code, await readJson(req)) });
      case 'aiJobs': {
        // Contract only. No provider is configured: refused before any generation or spend.
        if (!actor.can('school.video.author')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot request generated drafts.');
        throw new OrgError(503, 'AI_PROVIDER_NOT_CONFIGURED', 'AI-generated drafts are not enabled for this school yet.');
      }
      default: throw new OrgError(404, 'NOT_FOUND', 'Not found.');
    }
  }

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (!p.startsWith(`${PREFIX}/`)) return false;
    try {
      const r = await ready();
      if (!r.ok) { fail(res, 503, 'SCHOOL_VIDEO_NOT_READY', 'School video is not available yet.'); return true; }
      let match = null; let name = null; let methodMismatch = false;
      for (const [method, n, re] of ROUTES) {
        const mm = re.exec(p);
        if (!mm) continue;
        if (method !== req.method) { methodMismatch = true; continue; }
        match = mm; name = n; break;
      }
      if (!match) {
        if (methodMismatch) fail(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed here.');
        else fail(res, 404, 'NOT_FOUND', 'Not found.');
        return true;
      }
      const v = await viewer(req);
      if (!v || !v.id) { fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in first.'); return true; }
      await dispatch(name, match, req, res, String(v.id));
      return true;
    } catch (e) {
      if (e instanceof StorageError) {
        const map = { NOT_CONFIGURED: [503, 'STORAGE_NOT_READY'], BAD_KEY: [500, 'SERVER_ERROR'] };
        const [http, code] = map[e.code] || [500, 'SERVER_ERROR'];
        fail(res, http, code, http === 503 ? 'Media storage is not available yet.' : 'Something went wrong. Please try again.');
        return true;
      }
      handleError(res, e);
      return true;
    }
  }

  return { handle };
}

module.exports = { createSchoolVideoV1, parseRange, ROUTES, PREFIX };
