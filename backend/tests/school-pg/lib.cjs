'use strict';
// School OS — shared test harness (disposable PostgreSQL only).
//
// Required environment (the names must end in _preview; backend/tests/school-pg/harness/pg-up.sh sets all of this up):
//   SCHOOL_TEST_APP_URL / ORG_TEST_APP_URL            postgresql://howdi_app:...@127.0.0.1:<port>/<db>_preview
//   SCHOOL_TEST_MIGRATOR_URL / ORG_TEST_MIGRATOR_URL  postgresql://howdi_migrator:...@127.0.0.1:<port>/<db>_preview
//
// Like the Organisation OS harness, this does NOT boot backend/server.js: it mounts the organisation and school modules on a local
// HTTP server with a test double for the customer session and for @handle lookup. Everything below the HTTP layer — services, SQL,
// row-level security, grants, the audit chain — is the real code.
//
// Every person, school and number below is fictional. No real institution, child or guardian appears in these tests.

const http = require('http');
const { Pool } = require('pg');
const { Client } = require('pg');

process.env.HOWDI_ORG_ACTIVE_KINDS = 'school'; // schools are refused everywhere else until a deployment switches them on

const { run: migrate } = require('../../scripts/migrate.cjs');
const { createOrgDb, createReadiness } = require('../../org/org-db.cjs');
const { createOrgV8 } = require('../../org/org-routes-v8.cjs');
const { createSchoolV8 } = require('../../school/school-routes-v8.cjs');
const T = require('../../org/org-tenants.cjs');

const APP_URL = process.env.SCHOOL_TEST_APP_URL || process.env.ORG_TEST_APP_URL;
const MIGRATOR_URL = process.env.SCHOOL_TEST_MIGRATOR_URL || process.env.ORG_TEST_MIGRATOR_URL;
for (const [k, v] of [['SCHOOL_TEST_APP_URL', APP_URL], ['SCHOOL_TEST_MIGRATOR_URL', MIGRATOR_URL]]) {
  if (!v) throw new Error(`${k} (or its ORG_TEST_ equivalent) is required`);
  if (!/_preview$/.test(new URL(v).pathname)) throw new Error(`${k} must point at a database ending in _preview`);
}

// Fictional accounts. The ids are test values for the session double; the handles are what a school types in.
const U = {
  correspondent: '7001', principal: '7002', office: '7003', hod: '7004',
  kavitha: '7005', naresh: '7006', accountant: '7007',
  guardianA: '7101', guardianB: '7102', studentA: '7201', studentB: '7202',
  otherHead: '7900', stranger: '7999',
};
const HANDLES = new Map(Object.entries({
  [U.correspondent]: 'rao', [U.principal]: 'principal.meera', [U.office]: 'office.sunita', [U.hod]: 'hod.vikram',
  [U.kavitha]: 'kavitha', [U.naresh]: 'naresh', [U.accountant]: 'accounts.devi',
  [U.guardianA]: 'guardian.asha', [U.guardianB]: 'guardian.ram', [U.studentA]: 'arjun', [U.studentB]: 'divya',
  [U.otherHead]: 'other.head', [U.stranger]: 'stranger',
}));
// Mobile numbers of the fictional accounts: the school typed these on the invitations (guardian i of the roster is 98765432(10+i)).
// A claim must come from the account that owns the number AND carry the fresh code; the double accepts only CONTACT_PROOF.
const PHONES = new Map(Object.entries({
  [U.guardianA]: '9876543211', [U.guardianB]: '9876543212', [U.studentA]: '9000007201', [U.studentB]: '9000007202', [U.stranger]: '9000007999',
  [U.kavitha]: '9000007005', [U.naresh]: '9000007006',
}));
const STUDENT_CONTACT = { 'A-101': '9000007201', 'A-102': '9000007202', 'S-31': '9000007201', 'A-201': '9000007202' };
const CONTACT_PROOF = '4242';
const myContacts = async (id) => ({ phone: PHONES.get(String(id)) || null, email: null });
const contact = { issue: async () => ({ ok: true, codeLength: 4 }), verify: async (id, code) => (String(code) === CONTACT_PROOF ? true : false) };
const resolveHandleToUserId = async (h) => {
  for (const [id, handle] of HANDLES) if (handle === String(h).toLowerCase()) return id;
  return null;
};
const resolveHandles = async (ids) => new Map(ids.filter((i) => HANDLES.has(String(i))).map((i) => [String(i), `@${HANDLES.get(String(i))}`]));

const quiet = () => {};
const migrateCmd = (command, extra = {}) => migrate({ command, url: MIGRATOR_URL, log: quiet, ...extra });

async function withMigrator(fn) {
  const c = new Client({ connectionString: MIGRATOR_URL });
  await c.connect();
  try { await c.query('SET ROLE howdi_org_owner'); return await fn(c); } finally { await c.end(); }
}
async function resetSchema() {
  await withMigrator(async (c) => {
    for (const r of (await c.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'howdi_org'`)).rows) {
      await c.query(`DROP TABLE IF EXISTS howdi_org."${r.tablename}" CASCADE`);
    }
    for (const r of (await c.query(`SELECT p.oid::regprocedure::text AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'howdi_org'`)).rows) {
      await c.query(`DROP FUNCTION IF EXISTS ${r.sig} CASCADE`);
    }
  });
}
async function freshMigrated() { await resetSchema(); await migrateCmd('up'); }
const appPool = (max = 5) => new Pool({ connectionString: APP_URL, max });

const RC = (to) => T.REASON_CODES[to][0];

// Two fictional schools, both active, each with its own staff. School A is the one most tests use.
//   A "Sri Vidya Model School (example)" — correspondent rao, principal meera, office sunita, hod vikram,
//                                          teachers kavitha and naresh, accountant devi
//   B "Green Valley Public School (example)" — correspondent other.head
async function seed(pool) {
  const db = createOrgDb(pool);
  const sup = { username: 'test.supervisor', roles: ['org_supervisor'] };
  let n = 0;
  const key = () => `school-seed-${String(++n).padStart(4, '0')}-xxxxxxxx`;
  async function activate(code) {
    let s = 'applied';
    for (const to of ['under_verification', 'approved', 'provisioned', 'handed_over', 'active']) {
      await T.transitionTenant(db, { admin: sup, code, to, reasonCode: RC(to), expectedStatus: s, idempotencyKey: key() });
      s = to;
    }
  }
  const A = (await T.createTenantApplication(db, { userId: U.correspondent, kind: 'school', displayName: 'Sri Vidya Model School (example)' })).code;
  const B = (await T.createTenantApplication(db, { userId: U.otherHead, kind: 'school', displayName: 'Green Valley Public School (example)' })).code;
  await activate(A); await activate(B);

  const ctxA = await T.resolveSpace(db, U.correspondent, A);
  const add = async (ctx, userId, role) => {
    await T.addMembership(db, ctx, { userId, role });
    await T.setMembershipStatus(db, ctx, { userId, role, to: 'active' });
  };
  await add(ctxA, U.principal, 'principal');
  await add(ctxA, U.office, 'school_admin');
  await add(ctxA, U.hod, 'hod');
  await add(ctxA, U.kavitha, 'teacher');
  await add(ctxA, U.naresh, 'teacher');
  await add(ctxA, U.accountant, 'accountant');
  return { A, B, db };
}

// A local HTTP server with the organisation and school modules mounted.
//   x-test-session: <userId>      the customer session double
//   x-howdi-space: ORG-XXXXXX     the chosen school, exactly as the real client sends it
async function startHarness(pool) {
  const db = createOrgDb(pool);
  const ready = createReadiness(pool, { ttlMs: 0 });
  const viewer = async (req) => {
    const s = req.headers['x-test-session'];
    return s && /^[1-9]\d*$/.test(String(s)) ? { id: String(s) } : null;
  };
  const org = createOrgV8({ pool, db, ready, viewer, resolveHandles, resolveHandle: resolveHandleToUserId });
  const school = createSchoolV8({ pool, db, ready, viewer, resolveHandleToUserId, myContacts, contact });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (await school.handle(req, res, url)) return;
      if (await org.handle(req, res, url)) return;
      res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"status":"error","code":"NOT_FOUND"}');
    } catch (e) {
      if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 'error', message: e.message })); }
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    async call(method, path, { headers = {}, body, raw } = {}) {
      const h = { ...headers };
      // Convenience for the many fixtures that only care about the flow after a legitimate claim: unless a test asks for the raw
      // request (raw: true) the claim carries the fresh code and a student invitation carries the student's own number.
      if (!raw) {
        if (method === 'POST' && /\/invites\/claim$/.test(path)) body = { contact_code: CONTACT_PROOF, ...(body || {}) };
        const m = /\/students\/([A-Z0-9-]+)\/invite$/.exec(path);
        if (method === 'POST' && m && STUDENT_CONTACT[m[1]]) body = { contact: STUDENT_CONTACT[m[1]], ...(body || {}) };
      }
      if (body !== undefined) h['content-type'] = 'application/json';
      const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch { json = null; }
      return { status: r.status, json, headers: r.headers };
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

// Reads the database directly, inside a verified context, so a test can check what was actually stored (row-level security
// returns nothing at all without one — which is the point of it).
async function inTenant(spaceCode, fn) {
  const c = new Client({ connectionString: APP_URL });
  await c.connect();
  try {
    await c.query(`SELECT set_config('howdi_org.scope', 'admin', false), set_config('howdi_org.admin', 'test.inspector', false)`);
    const t = (await c.query(`SELECT id FROM howdi_org.howdi_org_tenants WHERE public_code = $1`, [spaceCode])).rows[0];
    if (!t) throw new Error(`no tenant ${spaceCode}`);
    await c.query(`SELECT set_config('howdi_org.scope', 'tenant', false), set_config('howdi_org.tenant_id', $1, false),
                          set_config('howdi_org.admin', '', false)`, [String(t.id)]);
    return await fn(c, String(t.id));
  } finally { await c.end(); }
}

const as = (userId, space) => (space ? { 'x-test-session': String(userId), 'x-howdi-space': space } : { 'x-test-session': String(userId) });

// Builds the structure most tests need: year 2027-28 (active), classes 8 and 9, sections A/B, subjects MATH and SCI,
// class teachers and subject teachers, and a roster of `count` students with one guardian each.
async function setUpSchool(h, space, { count = 3 } = {}) {
  const head = as(U.correspondent, space);
  await h.call('POST', '/api/v8/school/years', { headers: head, body: { name: '2027-28', starts_on: '2027-06-01', ends_on: '2028-04-30' } });
  await h.call('POST', '/api/v8/school/years/2027-28/activate', { headers: head });
  for (const label of ['Class 8', 'Class 9']) await h.call('POST', '/api/v8/school/classes', { headers: head, body: { label } });
  await h.call('POST', '/api/v8/school/sections', { headers: head, body: { class: 'Class 8', name: 'A', class_teacher: '@kavitha' } });
  await h.call('POST', '/api/v8/school/sections', { headers: head, body: { class: 'Class 9', name: 'A', class_teacher: '@naresh' } });
  await h.call('POST', '/api/v8/school/subjects', { headers: head, body: { code: 'MATH', name: 'Mathematics' } });
  await h.call('POST', '/api/v8/school/subjects', { headers: head, body: { code: 'SCI', name: 'Science' } });
  await h.call('POST', '/api/v8/school/subjects/teacher', { headers: head, body: { class: 'Class 8', section: 'A', subject: 'MATH', teacher: '@kavitha' } });
  await h.call('POST', '/api/v8/school/subjects/teacher', { headers: head, body: { class: 'Class 8', section: 'A', subject: 'SCI', teacher: '@hod.vikram' } });

  const rows = [];
  for (let i = 1; i <= count; i += 1) {
    rows.push({ admission_no: `A-${100 + i}`, full_name: `Student ${i} (example)`, class: 'Class 8', section: 'A',
      guardian_name: `Guardian ${i} (example)`, guardian_relation: i % 2 ? 'mother' : 'father', guardian_contact: `98765432${String(10 + i).slice(-2)}` });
  }
  const job = await h.call('POST', '/api/v8/school/imports', { headers: head, body: { kind: 'student', rows } });
  const applied = await h.call('POST', `/api/v8/school/imports/${job.json.code}/apply`, { headers: head });
  return { head, job: job.json, applied: applied.json };
}

module.exports = { PHONES, CONTACT_PROOF, STUDENT_CONTACT, APP_URL, MIGRATOR_URL, inTenant, U, HANDLES, resolveHandles, resolveHandleToUserId, migrateCmd, withMigrator, resetSchema,
  freshMigrated, appPool, seed, startHarness, as, setUpSchool, RC };
