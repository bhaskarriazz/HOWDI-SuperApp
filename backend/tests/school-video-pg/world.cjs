'use strict';
// School video (rev 2) — seeded world and lesson helpers. Built on the School-core world (school A and school B, year 2027-28,
// Class 8 and Class 9, section A in each, subjects MATH and SCI, teachers, roster of three students with guardians).
const L = require('./lib.cjs');
const { U } = L;

const YEAR = '2027-28';
const CLASS8 = 'Class 8';
const CLASS9 = 'Class 9';

async function seedWorld(h, pool) {
  const SL = L.core();
  const S = await SL.seed(pool); // A (Sri Vidya), B (Green Valley), with principal, office, hod, kavitha, naresh, accountant in A
  await SL.setUpSchool(h, S.A);  // year, classes, sections, subjects, teachers, roster (A-101..A-103, all Class 8 A)

  // Student and guardian accounts: membership through the real flow, then activation of the roster rows (test-only shortcut).
  await L.addMember(S.db, U.owner, S.A, U.student, 'student');
  await L.addMember(S.db, U.owner, S.A, U.student2, 'student');
  await L.addMember(S.db, U.owner, S.A, U.studentOther, 'student');
  await L.addMember(S.db, U.owner, S.A, U.guardian, 'guardian');
  await L.activateRow({ tenantCode: S.A, admission: 'A-101', userId: U.student, sectionName: 'A', className: CLASS8, year: YEAR });
  await L.activateRow({ tenantCode: S.A, admission: 'A-102', userId: U.student2, sectionName: 'A', className: CLASS8, year: YEAR });
  await L.activateRow({ tenantCode: S.A, admission: 'A-103', userId: U.studentOther, sectionName: 'A', className: CLASS9, year: YEAR });
  await L.activateGuardian({ tenantCode: S.A, admission: 'A-101', userId: U.guardian });

  return { A: S.A, B: S.B, db: S.db, year: YEAR };
}

// Personas. The author teaches MATH in Class 8 A; the reviewer teaches SCI (not the author); the principal publishes; the
// office is a school administrator; naresh is the Class 9 teacher (no Class 8 teaching).
const persona = {
  author: (w) => ({ session: U.kavitha, space: w.A }),
  reviewer: (w) => ({ session: U.hod, space: w.A }),
  principal: (w) => ({ session: U.principal, space: w.A }),
  office: (w) => ({ session: U.office, space: w.A }),
  naresh: (w) => ({ session: U.naresh, space: w.A }),
  student: (w) => ({ session: U.student, space: w.A }),
  student2: (w) => ({ session: U.student2, space: w.A }),
  studentOther: (w) => ({ session: U.studentOther, space: w.A }),
  guardian: (w) => ({ session: U.guardian, space: w.A }),
  owner: (w) => ({ session: U.owner, space: w.A }),
  otherOwner: (w) => ({ session: U.otherOwner, space: w.B }),
  outsider: (w) => ({ session: U.outsider, space: w.A }),
};

const lessonBody = (overrides = {}) => {
  const defined = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined));
  return { title: 'Fractions: halves and quarters', description: 'Equal parts of a whole.', year: YEAR, subject: 'MATH',
    board: 'State Board', chapter: 'Fractions', topic: 'Halves', language: 'en', ...defined };
};

const sectionSel = { year: YEAR, class: CLASS8, section: 'A' };

async function createLesson(h, who, overrides) {
  const r = await L.call(h.port, { method: 'POST', path: '/api/v8/school/video/lessons', ...who, json: lessonBody(overrides) });
  if (r.status !== 201) throw new Error(`seed: lesson ${r.status} ${r.buf}`);
  return r.json.lesson.code;
}

async function upload(h, who, code, { kind = 'video', mime, buf, language }) {
  const init = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/uploads`, ...who,
    json: { kind, mime, bytes: buf.length, language } });
  if (init.status !== 201) return { init, put: null };
  const put = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${init.json.upload_token}`, session: who.session,
    raw: buf, headers: { 'content-type': mime } });
  return { init, put };
}
const uploadVideo = (h, who, code, size = 4096) => upload(h, who, code, { kind: 'video', mime: 'video/mp4', buf: L.mp4(size) });
const uploadCaptions = (h, who, code) => upload(h, who, code, { kind: 'caption', mime: 'text/vtt', buf: L.VTT, language: 'en' });

// Full path to a published lesson assigned to Class 8 A: author drafts with video and captions, submits, a different
// teacher approves, the principal publishes, the author assigns to their own section.
async function publishedLesson(h, w, { title, selector = sectionSel } = {}) {
  const code = await createLesson(h, persona.author(w), { title });
  const v = await uploadVideo(h, persona.author(w), code);
  if (!v.put || v.put.status !== 201) throw new Error(`seed: video ${v.put && v.put.status} ${v.put && v.put.buf}`);
  const c = await uploadCaptions(h, persona.author(w), code);
  if (!c.put || c.put.status !== 201) throw new Error(`seed: captions ${c.put && c.put.status}`);
  const s = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/submit`, ...persona.author(w) });
  if (s.status !== 200) throw new Error(`seed: submit ${s.status} ${s.buf}`);
  const a = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/review`, ...persona.reviewer(w), json: { decision: 'approve' } });
  if (a.status !== 200) throw new Error(`seed: approve ${a.status} ${a.buf}`);
  const p = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/publish`, ...persona.principal(w) });
  if (p.status !== 200) throw new Error(`seed: publish ${p.status} ${p.buf}`);
  if (selector) {
    const as1 = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/assignments`, ...persona.author(w), json: selector });
    if (as1.status !== 201) throw new Error(`seed: assign ${as1.status} ${as1.buf}`);
  }
  return code;
}

module.exports = { seedWorld, persona, lessonBody, sectionSel, createLesson, upload, uploadVideo, uploadCaptions, publishedLesson,
  YEAR, CLASS8, CLASS9 };
