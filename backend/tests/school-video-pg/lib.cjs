'use strict';
// School video (rev 2) — test harness on top of the tracked School-core harness (baseline 86a17a7).
//
// Required (disposable databases only; names must end in _preview):
//   SCHOOL_VIDEO_TEST_APP_URL       postgresql://howdi_app:...@host/<db>_preview          (runtime role)
//   SCHOOL_VIDEO_TEST_MIGRATOR_URL  postgresql://howdi_migrator:...@host/<db>_preview     (migration role)
// Without both, database-backed suites skip. The School-core harness reads the same URLs (or its own ORG_/SCHOOL_TEST_ names).
//
// The School-core world (schools, years, classes, sections, subjects, teachers, roster) is built by the tracked School-core
// helpers through their real routes. Accounts that the School-core flow would activate through invitations are activated
// here by test-only SQL, and the scope of that shortcut is stated in each suite that uses it.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Pool, Client } = require('pg');

const APP_URL = process.env.SCHOOL_VIDEO_TEST_APP_URL || '';
const MIG_URL = process.env.SCHOOL_VIDEO_TEST_MIGRATOR_URL || '';
const enabled = !!(APP_URL && MIG_URL);
if (enabled) {
  for (const u of [APP_URL, MIG_URL]) {
    if (!/_preview$/.test(new URL(u).pathname)) throw new Error('school video test URLs must point at a _preview database');
  }
  // The School-core harness reads these names.
  process.env.SCHOOL_TEST_APP_URL = process.env.SCHOOL_TEST_APP_URL || APP_URL;
  process.env.SCHOOL_TEST_MIGRATOR_URL = process.env.SCHOOL_TEST_MIGRATOR_URL || MIG_URL;
}
const skipReason = enabled ? false : 'SCHOOL_VIDEO_TEST_APP_URL / SCHOOL_VIDEO_TEST_MIGRATOR_URL not set';

let SL = null;
const core = () => { if (!SL) SL = require('../school-pg/lib.cjs'); return SL; };

const { createOrgDb, createReadiness, setScope } = require('../../org/org-db.cjs');
const T = require('../../org/org-tenants.cjs');
const { createOrgV8 } = require('../../org/org-routes-v8.cjs');
const { createSchoolV8 } = require('../../school/school-routes-v8.cjs');
const { createSchoolVideoV1 } = require('../../school-video/school-video-routes.cjs');
const { createStorage } = require('../../school-video/school-video-storage.cjs');
const { createTokens } = require('../../school-video/school-video-tokens.cjs');

const MAX_VIDEO = 1024 * 1024;
const TOKEN_SECRET = crypto.randomBytes(32).toString('hex');
const pool = () => new Pool({ connectionString: APP_URL, max: 5 });

// Test accounts. Ids are test values for the session double; the School-core world gives the handles used in its routes.
const U = {
  owner: '7001', principal: '7002', office: '7003', hod: '7004', kavitha: '7005', naresh: '7006', accountant: '7007',
  guardian: '7101', student: '7201', student2: '7202', studentOther: '7203', otherOwner: '7900', outsider: '7999',
};

// Migration and School-core world. Runs the real migration runner (0001–0033 and 0036).
async function freshMigrated() { return core().freshMigrated(); }

// Test-only activation of a roster row (School core activates students through invitations; that flow is covered by the
// School-core suites). Runs as the owner under tenant scope, so row-level security still applies to the update.
async function activateRow({ tenantCode, admission, userId, sectionName, className, year }) {
  const c = new Client({ connectionString: MIG_URL });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query('SET ROLE howdi_org_owner');
    await setScope(c, 'admin', { admin: 'test.seeder' });
    const t = (await c.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [tenantCode])).rows[0];
    await setScope(c, 'tenant', { tenantId: t.id, userId: '1' });
    const sec = (await c.query(
      `SELECT s.id FROM howdi_org.howdi_school_sections s JOIN howdi_org.howdi_school_classes k ON k.id = s.class_id
         JOIN howdi_org.howdi_school_years y ON y.id = k.year_id
        WHERE s.tenant_id = $1 AND y.name = $2 AND k.label = $3 AND s.name = $4`, [t.id, year, className, sectionName])).rows[0];
    await c.query(`UPDATE howdi_org.howdi_school_students SET user_id = $3, status = 'active', activated_at = now(), section_id = $4
                    WHERE tenant_id = $1 AND admission_no = $2`, [t.id, admission, userId, sec.id]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { await c.end(); }
}

// Test-only link activation (School core activates a guardian link when the guardian claims it).
async function activateGuardian({ tenantCode, admission, userId }) {
  const c = new Client({ connectionString: MIG_URL });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query('SET ROLE howdi_org_owner');
    await setScope(c, 'admin', { admin: 'test.seeder' });
    const t = (await c.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [tenantCode])).rows[0];
    await setScope(c, 'tenant', { tenantId: t.id, userId: '1' });
    await c.query(`UPDATE howdi_org.howdi_school_guardian_links gl SET guardian_user_id = $3, status = 'active', verified_method = 'in_person', activated_at = now()
                    FROM howdi_org.howdi_school_students st
                    WHERE st.id = gl.student_id AND gl.tenant_id = $1 AND st.admission_no = $2`, [t.id, admission, userId]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { await c.end(); }
}

// Organisation-level add (the real membership flow): the owner adds the person; the person is activated.
async function addMember(db, ownerUserId, schoolCode, userId, role) {
  const ctx = await T.resolveSpace(db, ownerUserId, schoolCode);
  if (!ctx) throw new Error(`seed: no owner context for ${schoolCode}`);
  await T.addMembership(db, ctx, { userId, role });
  await T.setMembershipStatus(db, ctx, { userId, role, to: 'active' });
}

function mp4(size) { const b = Buffer.alloc(size); b.writeUInt32BE(24, 0); b.write('ftypisom', 4, 'latin1'); return b; }
function webm(size) { const b = Buffer.alloc(size); Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(b, 0); return b; }
const VTT = Buffer.from('WEBVTT\n\n00:00.000 --> 00:02.000\nWelcome to the lesson.\n', 'utf8');

// Local HTTP server: School-core routes (org, school) and the School video routes, video first so that its prefix wins.
async function startHarness({ pool: p, storageDir }) {
  const dir = storageDir || fs.mkdtempSync(path.join(os.tmpdir(), 'sv2-test-'));
  const storage = createStorage({ driver: 'local', root: dir });
  const db = createOrgDb(p);
  const ready = createReadiness(p, { ttlMs: 0 });
  const viewer = async (req) => {
    const s = req.headers['x-test-session'];
    return s && /^[1-9]\d*$/.test(String(s)) ? { id: String(s) } : null;
  };
  const SLib = core();
  const org = createOrgV8({ pool: p, db, ready, viewer, resolveHandles: SLib.resolveHandles, resolveHandle: SLib.resolveHandleToUserId });
  const school = createSchoolV8({ pool: p, db, ready, viewer, resolveHandleToUserId: SLib.resolveHandleToUserId,
    myContacts: async () => ({ phone: null, email: null }), contact: { issue: async () => ({ ok: true, codeLength: 4 }), verify: async () => false } });
  const video = createSchoolVideoV1({ pool: p, viewer, resolveUserByHandle: SLib.resolveHandleToUserId, storage, tokenSecret: TOKEN_SECRET,
    maxVideoBytes: MAX_VIDEO, ready: async () => ({ ok: true }) });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (await video.handle(req, res, url)) return;
      if (await school.handle(req, res, url)) return;
      if (await org.handle(req, res, url)) return;
      res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"status":"error","code":"NOT_FOUND"}');
    } catch (e) {
      if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 'error', message: e.message })); }
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  // Same shape as the School-core harness's call(), for its setUpSchool helper.
  const callCore = async (method, p2, { headers = {}, body } = {}) => {
    const h = { ...headers };
    if (body !== undefined) h['content-type'] = 'application/json';
    const r = await fetch(`http://127.0.0.1:${port}${p2}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { json = null; }
    return { status: r.status, json, headers: r.headers };
  };
  return { port, storageDir: dir, tokens: createTokens(TOKEN_SECRET), call: callCore, close: () => new Promise((r) => server.close(r)) };
}

// Request helper for the video routes (same options as the earlier handoff tests).
function call(port, { method = 'GET', path: p, session, space, role, body, json, raw, headers = {}, chunked = false }) {
  return new Promise((resolve, reject) => {
    const h = { ...headers };
    if (session) h['x-test-session'] = String(session);
    if (space) h['x-howdi-space'] = space;
    if (role) h['x-howdi-school-role'] = role;
    let payload = null;
    if (json !== undefined) { payload = Buffer.from(JSON.stringify(json)); h['content-type'] = 'application/json'; }
    if (raw !== undefined) payload = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    if (payload && !chunked) h['content-length'] = String(payload.length);
    if (chunked) h['transfer-encoding'] = 'chunked';
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let parsed = null;
        try { parsed = JSON.parse(buf.toString('utf8')); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, buf, json: parsed });
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    if (payload && chunked) { req.write(payload); req.end(); } else { req.end(payload || undefined); }
  });
}

module.exports = {
  enabled, skipReason, U, freshMigrated, pool, startHarness, call, core, addMember, activateRow, activateGuardian,
  mp4, webm, VTT, MAX_VIDEO, TOKEN_SECRET, createOrgDb, T,
};
