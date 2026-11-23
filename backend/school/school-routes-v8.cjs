'use strict';
// School OS — member-facing routes, all under /api/v8/school.
//
// Identity comes only from the HOWDI customer session (deps.viewer). The school is chosen with the header
//   X-HOWDI-Space: ORG-XXXXXX
// which is a selector and nothing more: membership, role bundle and capabilities are re-derived from the database on every single
// request (resolveSpace), so a tampered header, body or query string can never grant anything. Internal ids are never returned —
// a school's own references are used instead (admission number, class and section, subject code, and ASM-/FEE-/GRD-/IMP- codes).
//
// Two routes deliberately work without a Space: previewing and claiming an invitation, because the person is not a member yet.
// They are driven entirely by the one-time code (see docs/school/API-CONTRACT.md).

const { createOrgDb, createReadiness } = require('../org/org-db.cjs');
const { resolveSpace } = require('../org/org-tenants.cjs');
const { ok, fail, readJson, handleError } = require('../org/org-http.cjs');
const { OrgError } = require('../org/org-db.cjs');
const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const P = require('./school-people.cjs');
const A = require('./school-academics.cjs');
const AD = require('./school-admissions.cjs');
const R = require('./school-reports.cjs');
const { createSchoolCertificates } = require('./school-certificates.cjs');
const { createSchoolLifecycle } = require('./school-lifecycle.cjs');
const { createSchoolHots } = require('./school-hots.cjs');

const BASE = '/api/v8/school';

function createSchoolV8(deps) {
  const { pool, viewer, resolveHandleToUserId } = deps;
  const db = deps.db || createOrgDb(pool);
  const ready = deps.ready || createReadiness(pool);
  const certificates = createSchoolCertificates({ pool, db, artifacts: deps.certificateArtifacts || null });
  const studentLifecycle = createSchoolLifecycle({ db });
  const hots = createSchoolHots({ pool, db, mediaStore: deps.hotsMediaStore || null,
    provider: deps.hotsProvider || null, learnerPolicy: deps.hotsLearnerPolicy || null });

  // Routes are matched in order: [method, pattern, needsSpace, handler(ctxOrUser, body, url, params)]
  const ROUTES = [
    ['GET', '/overview', true, (ctx, b, url) => S.overview(db, ctx, { on: url.searchParams.get('date') })],

    ['GET', '/years', true, (ctx) => S.listYears(db, ctx).then((years) => ({ years }))],
    ['POST', '/years', true, (ctx, b) => S.createYear(db, ctx, b)],
    ['POST', '/years/:name/activate', true, (ctx, b, url, p) => S.activateYear(db, ctx, p.name)],

    ['GET', '/classes', true, (ctx, b, url) => S.listClasses(db, ctx, { year: url.searchParams.get('year') })],
    ['POST', '/classes', true, (ctx, b) => S.createClass(db, ctx, b)],
    ['POST', '/sections', true, (ctx, b) => S.createSection(db, ctx, b)],
    ['POST', '/sections/class-teacher', true, (ctx, b) => S.setClassTeacher(db, ctx, b)],
    ['GET', '/subjects', true, (ctx, b, url) => S.listSubjects(db, ctx, { year: url.searchParams.get('year') })],
    ['POST', '/subjects', true, (ctx, b) => S.createSubject(db, ctx, b)],
    ['POST', '/subjects/teacher', true, (ctx, b) => S.assignSubjectTeacher(db, ctx, b)],

    // Higher-education semantic aliases (College, University, Institute)
    ['GET', '/departments', true, (ctx, b, url) => S.listClasses(db, ctx, { year: url.searchParams.get('year') })],
    ['POST', '/departments', true, (ctx, b) => S.createClass(db, ctx, b)],
    ['GET', '/programmes', true, (ctx, b, url) => S.listClasses(db, ctx, { year: url.searchParams.get('year') })],
    ['POST', '/programmes', true, (ctx, b) => S.createClass(db, ctx, b)],
    ['GET', '/courses', true, (ctx, b, url) => S.listSubjects(db, ctx, { year: url.searchParams.get('year') })],
    ['POST', '/courses', true, (ctx, b) => S.createSubject(db, ctx, b)],
    ['GET', '/batches', true, (ctx, b, url) => S.listClasses(db, ctx, { year: url.searchParams.get('year') })],
    ['POST', '/batches', true, (ctx, b) => S.createSection(db, ctx, b)],
    ['GET', '/transcripts', true, (ctx, b, url) => R.reportCard(db, ctx, { student: url.searchParams.get('student') })],
    ['GET', '/me/transcript', true, (ctx) => R.myReportCard(db, ctx)],

    ['POST', '/imports', true, (ctx, b) => P.createImport(db, ctx, b)],
    ['GET', '/imports/:code', true, (ctx, b, url, p) => P.getImport(db, ctx, p.code, { cursor: url.searchParams.get('cursor') })],
    ['POST', '/imports/:code/rows/:row', true, (ctx, b, url, p) => P.updateImportRow(db, ctx, p.code, p.row, b)],
    ['POST', '/imports/:code/apply', true, (ctx, b, url, p) => P.applyImport(db, ctx, p.code)],
    ['POST', '/imports/:code/purge', true, (ctx, b, url, p) => P.purgeImport(db, ctx, p.code)],

    ['GET', '/students', true, (ctx, b, url) => P.listStudents(db, ctx, {
      year: url.searchParams.get('year'), class: url.searchParams.get('class'), section: url.searchParams.get('section'),
      status: url.searchParams.get('status'), cursor: url.searchParams.get('cursor') })],
    ['GET', '/students/:no', true, (ctx, b, url, p) => P.getStudent(db, ctx, p.no)],
    ['POST', '/students/:no/invite', true, (ctx, b, url, p) => P.inviteStudent(db, ctx, p.no, b)],
    ['POST', '/students/:no/guardians', true, (ctx, b, url, p) => P.addGuardian(db, ctx, p.no, b)],
    ['POST', '/students/:no/lifecycle', true, (ctx, b, url, p) => studentLifecycle.transition(ctx, p.no, b)],
    ['POST', '/guardian-links/:code/revoke', true, (ctx, b, url, p) => P.revokeGuardianLink(db, ctx, p.code)],
    ['POST', '/guardian-links/:code/consent', true, (ctx, b, url, p) => P.setConsent(db, ctx, p.code, b)],

    ['POST', '/attendance', true, (ctx, b) => A.markAttendance(db, ctx, b)],
    ['GET', '/attendance', true, (ctx, b, url) => A.sectionAttendance(db, ctx, {
      year: url.searchParams.get('year'), class: url.searchParams.get('class'), section: url.searchParams.get('section'),
      date: url.searchParams.get('date'), period: url.searchParams.get('period') })],

    ['POST', '/homework', true, (ctx, b) => A.setHomework(db, ctx, b)],
    ['GET', '/homework', true, (ctx, b, url) => A.listHomework(db, ctx, {
      year: url.searchParams.get('year'), class: url.searchParams.get('class'), section: url.searchParams.get('section'),
      from: url.searchParams.get('from') })],

    ['POST', '/timetable', true, (ctx, b) => A.setTimetable(db, ctx, b)],
    ['GET', '/timetable', true, (ctx, b, url) => A.sectionTimetable(db, ctx, { year: url.searchParams.get('year'), class: url.searchParams.get('class'), section: url.searchParams.get('section') })],
    ['POST', '/notes', true, (ctx, b) => A.createNote(db, ctx, b)],
    ['GET', '/notes', true, (ctx, b, url) => A.listNotes(db, ctx, { year: url.searchParams.get('year'), class: url.searchParams.get('class'), section: url.searchParams.get('section') })],
    ['POST', '/notes/:code/withdraw', true, (ctx, b, url, p) => A.withdrawNote(db, ctx, p.code)],
    ['POST', '/homework/:code/submit', true, (ctx, b, url, p) => R.submitHomework(db, ctx, p.code, b)],
    ['GET', '/homework/:code/submissions', true, (ctx, b, url, p) => R.listSubmissions(db, ctx, p.code)],
    ['POST', '/homework/:code/review', true, (ctx, b, url, p) => R.reviewSubmission(db, ctx, p.code, b)],
    ['GET', '/report-card', true, (ctx, b, url) => R.reportCard(db, ctx, { student: url.searchParams.get('student') })],
    ['GET', '/me/report-card', true, (ctx) => R.myReportCard(db, ctx)],
    ['GET', '/me/children/:code/report-card', true, (ctx, b, url, p) => R.childReportCard(db, ctx, p.code)],
    ['GET', '/reports/attendance', true, (ctx, b, url) => R.attendanceReport(db, ctx, { from: url.searchParams.get('from'), to: url.searchParams.get('to') })],
    ['GET', '/reports/marks', true, (ctx) => R.marksReport(db, ctx)],
    ['GET', '/reports/fees', true, (ctx) => R.feesReport(db, ctx)],

    // School-issued certificate lifecycle is separate from Learn certificates. It remains 503 until its owner-reviewed schema
    // proposal and private artifact adapter are installed; these endpoints never fall back to Learn tables.
    ['GET', '/certificates', true, (ctx, b, url) => certificates.list(ctx, { state: url.searchParams.get('state'), cursor: url.searchParams.get('cursor') })],
    ['GET', '/me/certificates', true, (ctx) => certificates.own(ctx)],
    ['POST', '/certificates/requests', true, (ctx, b) => certificates.request(ctx, b)],
    ['GET', '/certificates/:code/verify', true, (ctx, b, url, p) => certificates.verify(ctx, p.code)],
    ['GET', '/certificates/:code/download', true, (ctx, b, url, p) => certificates.download(ctx, p.code)],
    ['GET', '/certificates/:code', true, (ctx, b, url, p) => certificates.detail(ctx, p.code)],
    ['POST', '/certificates/:code/review', true, (ctx, b, url, p) => certificates.review(ctx, p.code, b)],
    ['POST', '/certificates/:code/decision', true, (ctx, b, url, p) => certificates.decide(ctx, p.code, b)],
    ['POST', '/certificates/:code/issue', true, (ctx, b, url, p) => certificates.issue(ctx, p.code)],
    ['POST', '/certificates/:code/revoke', true, (ctx, b, url, p) => certificates.revoke(ctx, p.code, b)],
    ['POST', '/certificates/:code/reissue', true, (ctx, b, url, p) => certificates.reissue(ctx, p.code, b)],
    ['POST', '/notices', true, (ctx, b) => A.createNotice(db, ctx, b)],
    ['GET', '/notices', true, (ctx, b, url) => A.listNotices(db, ctx, { status: url.searchParams.get('status') })],

    // HOTS uses a separate media-job contract. It remains fail-closed until its owner-reviewed schema,
    // private media store, learner eligibility/consent policy, and approved generation provider are installed.
    ['POST', '/hots/media-jobs', true, (ctx, b) => hots.create(ctx, b)],
    ['GET', '/hots/media-jobs', true, (ctx, b, url) => hots.list(ctx, { state: url.searchParams.get('state'), cursor: url.searchParams.get('cursor') })],
    ['GET', '/hots/media-jobs/:code', true, (ctx, b, url, p) => hots.detail(ctx, p.code)],
    ['GET', '/hots/media-jobs/:code/preview', true, (ctx, b, url, p) => hots.teacherPreview(ctx, p.code)],
    ['POST', '/hots/media-jobs/:code/generate', true, (ctx, b, url, p) => hots.generate(ctx, p.code)],
    ['POST', '/hots/media-jobs/:code/retry', true, (ctx, b, url, p) => hots.generate(ctx, p.code, { retry: true })],
    ['POST', '/hots/media-jobs/:code/refresh', true, (ctx, b, url, p) => hots.refresh(ctx, p.code)],
    ['POST', '/hots/media-jobs/:code/cancel', true, (ctx, b, url, p) => hots.cancel(ctx, p.code)],
    ['POST', '/hots/media-jobs/:code/review', true, (ctx, b, url, p) => hots.review(ctx, p.code, b)],
    ['POST', '/hots/media-jobs/:code/approval', true, (ctx, b, url, p) => hots.approve(ctx, p.code, b)],
    ['POST', '/hots/media-jobs/:code/assignments', true, (ctx, b, url, p) => hots.assign(ctx, p.code, b)],
    ['GET', '/hots/assignments/:code/content', true, (ctx, b, url, p) => hots.learnerContent(ctx, p.code)],
    ['POST', '/hots/assignments/:code/progress', true, (ctx, b, url, p) => hots.progress(ctx, p.code, b)],

    ['POST', '/assessments', true, (ctx, b) => A.createAssessment(db, ctx, b)],
    ['GET', '/assessments', true, (ctx, b, url) => A.listAssessments(db, ctx, { state: url.searchParams.get('state'), cursor: url.searchParams.get('cursor') })],
    ['GET', '/assessments/:code/marks', true, (ctx, b, url, p) => A.assessmentMarks(db, ctx, p.code)],
    ['POST', '/assessments/:code/marks', true, (ctx, b, url, p) => A.enterMarks(db, ctx, p.code, b)],
    ['POST', '/assessments/:code/submit', true, (ctx, b, url, p) => A.submitMarks(db, ctx, p.code)],
    ['POST', '/assessments/:code/review', true, (ctx, b, url, p) => A.reviewMarks(db, ctx, p.code, b)],
    ['POST', '/assessments/:code/approve', true, (ctx, b, url, p) => A.approveMarks(db, ctx, p.code)],
    ['POST', '/assessments/:code/publish', true, (ctx, b, url, p) => A.publishMarks(db, ctx, p.code)],

    ['POST', '/fees', true, (ctx, b) => A.issueFee(db, ctx, b)],
    ['GET', '/fees', true, (ctx, b, url) => A.listFees(db, ctx, { status: url.searchParams.get('status'), cursor: url.searchParams.get('cursor') })],
    ['POST', '/fees/:code/record', true, (ctx, b, url, p) => A.recordFee(db, ctx, p.code, b)],

    ['POST', '/admissions', true, (ctx, b) => AD.createApplication(db, ctx, b)],
    ['GET', '/admissions', true, (ctx, b, url) => AD.listApplications(db, ctx, { state: url.searchParams.get('state'), cursor: url.searchParams.get('cursor') })],
    ['POST', '/admissions/:code/decide', true, (ctx, b, url, p) => AD.decide(db, ctx, p.code, b)],

    ['GET', '/me/classes', true, (ctx) => S.myClasses(db, ctx)],
    ['GET', '/me/today', true, (ctx, b, url) => A.studentToday(db, ctx, { on: url.searchParams.get('date') })],
    ['GET', '/me/children', true, (ctx) => P.myChildren(db, ctx)],
    ['GET', '/me/children/:code', true, (ctx, b, url, p) => A.childView(db, ctx, p.code, { on: url.searchParams.get('date') })],

    // No Space: the person is not a member yet and holds only the one-time code.
    ['GET', '/invites/preview', false, (user, b, url) => P.previewInvite(db, user.id, url.searchParams.get('code'))],
    ['POST', '/invites/claim', false, (user, b) => P.claimInvite(db, user.id, b.code, b, { myContacts: deps.myContacts, contact: deps.contact })],
    ['POST', '/invites/contact-code', false, async (user) => {
      if (!deps.contact) throw new OrgError(503, 'CONTACT_VERIFICATION_UNAVAILABLE', 'Phone verification is not available right now.');
      const r = await deps.contact.issue(user.id);
      if (!r || r.ok !== true) throw new OrgError(429, 'CONTACT_CODE_COOLDOWN', 'Please wait a moment before requesting another code.');
      return { sent: true, code_length: r.codeLength || 4 };
    }],
  ];

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    const isSchool = p === BASE || p.startsWith(`${BASE}/`);
    const isInst = p === '/api/v8/institution' || p.startsWith('/api/v8/institution/');
    if (!isSchool && !isInst) return false;
    const basePrefix = isInst ? '/api/v8/institution' : BASE;
    try {
      const r = await ready();
      if (!r.ok) { fail(res, 503, 'ORG_NOT_READY', 'School and institution features are not available yet.'); return true; }
      const v = await viewer(req);
      if (!v || !v.id) { fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in first.'); return true; }

      const sub = p.slice(basePrefix.length) || '/';
      if (sub === '/certificates' || sub.startsWith('/certificates/') || sub === '/me/certificates' || sub === '/hots' || sub.startsWith('/hots/')) res.setHeader('Cache-Control', 'no-store');
      const match = ROUTES.map((route) => ({ route, params: matchPath(route[0], route[1], req.method, sub) })).find((m) => m.params);
      if (!match) { fail(res, 404, 'NOT_FOUND', 'Not found.'); return true; }
      const [, , needsSpace, run] = match.route;

      // Several routes are plain actions (activate, apply, submit, approve, publish) and carry no body at all. A body is parsed
      // only when one was actually sent, and then it must be JSON, exactly as the organisation routes require.
      const sentBody = Number(req.headers['content-length'] || 0) > 0 || !!req.headers['transfer-encoding'];
      const body = req.method === 'GET' || !sentBody ? {} : await readJson(req);
      if (!needsSpace) { ok(res, await run({ id: String(v.id) }, body, url, match.params)); return true; }

      const space = req.headers['x-howdi-space'];
      if (typeof space !== 'string' || !space) { fail(res, 400, 'SPACE_REQUIRED', 'Choose a school first.'); return true; }
      const ctx = await resolveSpace(db, String(v.id), space);
      if (!ctx) { fail(res, 403, 'NOT_A_MEMBER', 'You are not a member of this school.'); return true; }
      C.needSchool(ctx);
      ctx.resolveHandle = resolveHandleToUserId;
      ok(res, await run(ctx, body, url, match.params));
      return true;
    } catch (e) { handleError(res, e); return true; }
  }

  return { handle, _routes: ROUTES.map(([m, path]) => `${m} ${BASE}${path}`) };
}

// Tiny path matcher: literal segments plus :name placeholders. Nothing from a path ever reaches SQL without validation.
function matchPath(routeMethod, pattern, method, path) {
  if (routeMethod !== method) return null;
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].startsWith(':')) { params[a[i].slice(1)] = decodeURIComponent(b[i]); continue; }
    if (a[i] !== b[i]) return null;
  }
  return params;
}

// Resolves a public @handle to a HOWDI account id, read-only, from the existing Connect profiles table. The school services then
// confirm that the account is an active member of that school before using it, so this can never be used to find strangers.
function createHandleResolver(pool) {
  return async function resolveHandleToUserId(handle) {
    const h = String(handle || '').trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9._-]{2,40}$/.test(h)) return null;
    const row = (await pool.query(`SELECT user_id::text AS id FROM howdi_connect_profiles WHERE lower(public_username) = $1 LIMIT 1`, [h])).rows[0];
    return row ? row.id : null;
  };
}

module.exports = { createSchoolV8, createHandleResolver, matchPath, BASE };
