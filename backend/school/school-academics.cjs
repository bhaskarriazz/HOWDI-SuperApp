'use strict';
// School OS — the daily cycle (attendance, homework, notices), results (enter → review → approve → publish) and fee records.
//
// Two rules are enforced here rather than in the UI:
//   * a teacher reaches only the sections they are responsible for — class teacher of the section, or teacher of a subject in it;
//   * results need two different people: whoever entered the marks can neither review nor approve them, and the reviewer and the
//     approver must also be different accounts. Holding several roles does not make one person into two.
// Fees are records only. Nothing in this file moves money, and every fee response says so.

const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const P = require('./school-people.cjs');
const { OrgError } = C;

const MARK_STATUS = ['present', 'absent', 'late', 'excused'];
const FEE_RECORD = ['paid_offline_recorded', 'waived'];
const COLLECTION_NOTE = 'Records only — the payment gateway is not connected, so no money moves in HOWDI.';

// ---------------------------------------------------------------- attendance
async function markAttendance(db, ctx, input) {
  C.need(ctx, 'attendance.mark');
  const onDate = C.date(input.date, { field: 'the date' });
  const period = input.period == null ? 0 : C.wholeNumber(input.period, { field: 'the period', min: 0, max: 12 });
  const marks = Array.isArray(input.marks) ? input.marks : null;
  if (!marks || !marks.length) throw new OrgError(400, 'INVALID_INPUT', 'Mark at least one student.');
  if (marks.length > 200) throw new OrgError(413, 'TOO_MANY_ROWS', 'Mark one section at a time.');
  if (onDate > today()) throw new OrgError(400, 'INVALID_INPUT', 'Attendance cannot be marked for a future date.');
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await S.resolveSection(q, ctx, input);
    await needsSection(q, ctx, section.id);
    const roster = new Map((await q.query(
      `SELECT id, admission_no FROM howdi_org.howdi_school_students WHERE tenant_id = $1 AND section_id = $2 AND status <> 'left'`,
      [ctx.tenantId, section.id])).rows.map((r) => [r.admission_no, r.id]));
    let saved = 0; const unknown = [];
    for (const m of marks) {
      const no = String((m && m.student) || '').trim();
      const status = C.oneOf(m && m.status, MARK_STATUS, 'the attendance status');
      const id = roster.get(no);
      if (!id) { unknown.push(no); continue; }
      await q.query(
        `INSERT INTO howdi_org.howdi_school_attendance (tenant_id, section_id, student_id, on_date, period, status, marked_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (tenant_id, section_id, on_date, period, student_id)
         DO UPDATE SET status = EXCLUDED.status, marked_by_user_id = EXCLUDED.marked_by_user_id, marked_at = now()`,
        [ctx.tenantId, section.id, id, onDate, period, status, ctx.userId]);
      saved += 1;
    }
    if (!saved) throw new OrgError(404, 'NO_MATCHING_STUDENTS', 'None of those admission numbers are in this section.');
    await S.audit(q, ctx, 'school.attendance_marked', 'section', `${year.name}/${cls.label}/${section.name}`,
      { on: onDate, period: String(period), marked: String(saved) });
    return { year: year.name, class: cls.label, section: section.name, date: onDate, period, saved, unknown };
  });
}

async function sectionAttendance(db, ctx, input) {
  C.need(ctx, 'attendance.view');
  const onDate = C.date(input.date, { field: 'the date' });
  const period = input.period == null ? 0 : C.wholeNumber(input.period, { field: 'the period', min: 0, max: 12 });
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await S.resolveSection(q, ctx, input);
    const rows = (await q.query(
      `SELECT st.admission_no, st.full_name, a.status
       FROM howdi_org.howdi_school_students st
       LEFT JOIN howdi_org.howdi_school_attendance a
         ON a.tenant_id = st.tenant_id AND a.student_id = st.id AND a.on_date = $3::date AND a.period = $4
       WHERE st.tenant_id = $1 AND st.section_id = $2 AND st.status <> 'left'
       ORDER BY st.admission_no`, [ctx.tenantId, section.id, onDate, period])).rows;
    const present = rows.filter((r) => r.status === 'present' || r.status === 'late').length;
    const marked = rows.filter((r) => r.status).length;
    return {
      year: year.name, class: cls.label, section: section.name, date: onDate, period,
      summary: { students: rows.length, marked, present, percent: marked ? Math.round((present / marked) * 100) : null },
      students: rows.map((r) => ({ admission_no: r.admission_no, name: r.full_name, status: r.status || null })),
    };
  });
}

// ---------------------------------------------------------------- homework
async function setHomework(db, ctx, input) {
  C.need(ctx, 'homework.manage');
  const title = C.text(input.title, { field: 'the title', min: 2, max: 120 });
  const details = C.text(input.details, { field: 'the details', min: 0, max: 2000, optional: true }) || '';
  const dueOn = C.date(input.due_on, { field: 'the due date' });
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await S.resolveSection(q, ctx, input);
    await needsSection(q, ctx, section.id);
    const subject = await S.resolveSubject(q, ctx, year, input.subject);
    const r = (await q.query(
      `INSERT INTO howdi_org.howdi_school_homework (tenant_id, section_id, subject_id, title, details, due_on, created_by_user_id, public_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, title, due_on, public_code`,
      [ctx.tenantId, section.id, subject.id, title, details, dueOn, ctx.userId, C.newCode(C.PREFIX.homework)])).rows[0];
    await S.audit(q, ctx, 'school.homework_set', 'section', `${year.name}/${cls.label}/${section.name}/${subject.code}`, { due_on: dueOn });
    return { code: r.public_code, year: year.name, class: cls.label, section: section.name, subject: subject.code, title: r.title, due_on: S.iso(r.due_on) };
  });
}

async function listHomework(db, ctx, input) {
  C.need(ctx, 'homework.view');
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await S.resolveSection(q, ctx, input);
    const rows = await homeworkRows(q, ctx, section.id, input.from);
    return { year: year.name, class: cls.label, section: section.name, homework: rows };
  });
}

async function homeworkRows(q, ctx, sectionId, from, studentId) {
  const since = from ? C.date(from, { field: 'the start date' }) : today();
  return (await q.query(
    `SELECT h.public_code, h.title, h.details, h.due_on, s.code AS subject, s.name AS subject_name,
            (SELECT x.status FROM howdi_org.howdi_school_homework_submissions x WHERE x.homework_id = h.id AND x.student_id = $4::bigint) AS submission
     FROM howdi_org.howdi_school_homework h JOIN howdi_org.howdi_school_subjects s ON s.id = h.subject_id
     WHERE h.tenant_id = $1 AND h.section_id = $2 AND h.due_on >= $3::date
     ORDER BY h.due_on, s.code LIMIT 100`, [ctx.tenantId, sectionId, since, studentId || null])).rows
    .map((r) => ({ code: r.public_code, title: r.title, details: r.details, due_on: S.iso(r.due_on), subject: r.subject, subject_name: r.subject_name, ...(studentId ? { submission: r.submission } : {}) }));
}

// ---------------------------------------------------------------- notices
async function createNotice(db, ctx, input) {
  const publish = input.publish !== false;
  C.need(ctx, publish ? 'notice.publish' : 'notice.draft');
  const audience = C.oneOf(input.audience || 'school', ['school', 'section', 'staff', 'guardians'], 'the audience');
  const title = C.text(input.title, { field: 'the title', min: 2, max: 120 });
  const body = C.text(input.body, { field: 'the notice', min: 0, max: 4000, optional: true }) || '';
  return db.asTenant(ctx, async (q) => {
    let sectionId = null; let where = 'the whole school';
    if (audience === 'section') {
      const r = await S.resolveSection(q, ctx, input);
      sectionId = r.section.id; where = `${r.cls.label} ${r.section.name}`;
    }
    const row = (await q.query(
      `INSERT INTO howdi_org.howdi_school_notices (tenant_id, audience, section_id, title, body, status, created_by_user_id, published_by_user_id, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, status`,
      [ctx.tenantId, audience, sectionId, title, body, publish ? 'published' : 'draft', ctx.userId,
        publish ? ctx.userId : null, publish ? new Date().toISOString() : null])).rows[0];
    await S.audit(q, ctx, publish ? 'school.notice_published' : 'school.notice_drafted', 'notice', `${audience}`, { audience });
    return { audience, to: where, title, status: row.status };
  });
}

async function listNotices(db, ctx, { status } = {}) {
  C.need(ctx, 'members.view');
  const want = status ? C.oneOf(status, ['draft', 'published'], 'the status') : null;
  return db.asTenant(ctx, async (q) => {
    const rows = (await q.query(
      `SELECT n.audience, n.title, n.body, n.status, n.published_at, c.label AS class, sec.name AS section
       FROM howdi_org.howdi_school_notices n
       LEFT JOIN howdi_org.howdi_school_sections sec ON sec.id = n.section_id
       LEFT JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       WHERE n.tenant_id = $1 AND ($2::text IS NULL OR n.status = $2::text)
       ORDER BY n.created_at DESC LIMIT 50`, [ctx.tenantId, want])).rows;
    return { notices: rows.map(noticeDto) };
  });
}

// ---------------------------------------------------------------- results
async function createAssessment(db, ctx, input) {
  C.need(ctx, 'marks.enter');
  const name = C.text(input.name, { field: 'the assessment name', min: 2, max: 60 });
  const maxMarks = C.amount(input.max_marks, { field: 'the maximum marks' });
  if (maxMarks <= 0 || maxMarks > 1000) throw new OrgError(400, 'INVALID_INPUT', 'Maximum marks must be between 1 and 1000.');
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await S.resolveSection(q, ctx, input);
    await needsSection(q, ctx, section.id);
    const subject = await S.resolveSubject(q, ctx, year, input.subject);
    const code = C.newCode(C.PREFIX.assessment);
    const r = (await q.query(
      `INSERT INTO howdi_org.howdi_school_assessments (tenant_id, public_code, year_id, section_id, subject_id, name, max_marks, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (tenant_id, section_id, subject_id, name) DO NOTHING
       RETURNING public_code, state`, [ctx.tenantId, code, year.id, section.id, subject.id, name, maxMarks, ctx.userId])).rows[0];
    if (!r) throw new OrgError(409, 'ALREADY_EXISTS', `${name} already exists for ${cls.label} ${section.name} ${subject.code}.`);
    await S.audit(q, ctx, 'school.assessment_created', 'assessment', r.public_code, { subject: subject.code });
    return { code: r.public_code, year: year.name, class: cls.label, section: section.name, subject: subject.code, name, max_marks: maxMarks, state: r.state };
  });
}

async function enterMarks(db, ctx, code, input) {
  C.need(ctx, 'marks.enter');
  const marks = Array.isArray(input.marks) ? input.marks : null;
  if (!marks || !marks.length) throw new OrgError(400, 'INVALID_INPUT', 'Enter at least one mark.');
  return db.asTenant(ctx, async (q) => {
    const a = await assessment(q, ctx, code);
    if (!['draft', 'returned', 'published'].includes(a.state)) {
      throw new OrgError(409, 'NOT_EDITABLE', 'These marks are being reviewed. Ask for them to be returned first.');
    }
    await needsSection(q, ctx, a.section_id);
    const roster = new Map((await q.query(
      `SELECT id, admission_no FROM howdi_org.howdi_school_students WHERE tenant_id = $1 AND section_id = $2 AND status <> 'left'`,
      [ctx.tenantId, a.section_id])).rows.map((r) => [r.admission_no, r.id]));
    let saved = 0; const unknown = [];
    for (const m of marks) {
      const no = String((m && m.student) || '').trim();
      const id = roster.get(no);
      if (!id) { unknown.push(no); continue; }
      let score = null;
      if (m.score !== null && m.score !== undefined && m.score !== '') {
        score = C.amount(m.score, { field: 'the score' });
        if (score > Number(a.max_marks)) throw new OrgError(400, 'INVALID_INPUT', `A score cannot be more than ${a.max_marks}.`);
      }
      const v = (await q.query(
        `SELECT coalesce(max(version), 0) + 1 AS v FROM howdi_org.howdi_school_marks WHERE tenant_id = $1 AND assessment_id = $2 AND student_id = $3`,
        [ctx.tenantId, a.id, id])).rows[0].v;
      await q.query(
        `INSERT INTO howdi_org.howdi_school_marks (tenant_id, assessment_id, student_id, score, version, entered_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6)`, [ctx.tenantId, a.id, id, score, v, ctx.userId]);
      saved += 1;
    }
    if (!saved) throw new OrgError(404, 'NO_MATCHING_STUDENTS', 'None of those admission numbers are in this section.');
    // A correction after publication goes back through review: the published figure never changes silently.
    const nextState = a.state === 'published' ? 'draft' : a.state === 'returned' ? 'draft' : a.state;
    await q.query(`UPDATE howdi_org.howdi_school_assessments SET state = $2, entered_by_user_id = $3, published_at = NULL, updated_at = now() WHERE id = $1`,
      [a.id, nextState, ctx.userId]);
    await S.audit(q, ctx, 'school.marks_entered', 'assessment', a.public_code, { saved: String(saved), state: nextState });
    return { code: a.public_code, saved, unknown, state: nextState };
  });
}

// draft → submitted (the teacher hands the marks to the head of department)
async function submitMarks(db, ctx, code) {
  C.need(ctx, 'marks.enter');
  return db.asTenant(ctx, async (q) => {
    const a = await assessment(q, ctx, code);
    if (a.state !== 'draft') throw new OrgError(409, 'ILLEGAL_TRANSITION', `These marks are ${human(a.state)} and cannot be submitted.`);
    await needsSection(q, ctx, a.section_id);
    await q.query(`UPDATE howdi_org.howdi_school_assessments SET state = 'submitted', entered_by_user_id = coalesce(entered_by_user_id, $2), updated_at = now() WHERE id = $1`,
      [a.id, ctx.userId]);
    await S.audit(q, ctx, 'school.marks_submitted', 'assessment', a.public_code, {});
    return { code: a.public_code, state: 'submitted' };
  });
}

// submitted → hod_approved | returned (head of department; never the person who entered them)
async function reviewMarks(db, ctx, code, input) {
  C.need(ctx, 'marks.review');
  const decision = C.oneOf(input.decision, ['approve', 'return'], 'the decision');
  return db.asTenant(ctx, async (q) => {
    const a = await assessment(q, ctx, code);
    if (a.state !== 'submitted') throw new OrgError(409, 'ILLEGAL_TRANSITION', `These marks are ${human(a.state)} and are not waiting for review.`);
    if (String(a.entered_by_user_id) === String(ctx.userId)) {
      throw new OrgError(403, 'SECOND_PERSON_REQUIRED', 'Marks have to be reviewed by someone other than the person who entered them.');
    }
    const to = decision === 'approve' ? 'hod_approved' : 'returned';
    await q.query(`UPDATE howdi_org.howdi_school_assessments SET state = $2, reviewed_by_user_id = $3, updated_at = now() WHERE id = $1`,
      [a.id, to, ctx.userId]);
    await S.audit(q, ctx, 'school.marks_reviewed', 'assessment', a.public_code, { decision });
    return { code: a.public_code, state: to };
  });
}

// hod_approved → principal_approved (principal; again a different person)
async function approveMarks(db, ctx, code) {
  C.need(ctx, 'marks.approve');
  return db.asTenant(ctx, async (q) => {
    const a = await assessment(q, ctx, code);
    if (a.state !== 'hod_approved') throw new OrgError(409, 'ILLEGAL_TRANSITION', `These marks are ${human(a.state)} and are not waiting for approval.`);
    if ([a.entered_by_user_id, a.reviewed_by_user_id].map(String).includes(String(ctx.userId))) {
      throw new OrgError(403, 'SECOND_PERSON_REQUIRED', 'Approval has to come from someone who did not enter or review these marks.');
    }
    await q.query(`UPDATE howdi_org.howdi_school_assessments SET state = 'principal_approved', approved_by_user_id = $2, updated_at = now() WHERE id = $1`,
      [a.id, ctx.userId]);
    await S.audit(q, ctx, 'school.marks_approved', 'assessment', a.public_code, {});
    return { code: a.public_code, state: 'principal_approved' };
  });
}

// principal_approved → published (students and guardians can see it; guardians only within the consented scope)
async function publishMarks(db, ctx, code) {
  C.need(ctx, 'marks.publish');
  return db.asTenant(ctx, async (q) => {
    const a = await assessment(q, ctx, code);
    if (a.state !== 'principal_approved') throw new OrgError(409, 'ILLEGAL_TRANSITION', `These marks are ${human(a.state)} and are not approved yet.`);
    await q.query(`UPDATE howdi_org.howdi_school_assessments SET state = 'published', published_at = now(), updated_at = now() WHERE id = $1`, [a.id]);
    await S.audit(q, ctx, 'school.marks_published', 'assessment', a.public_code, {});
    return { code: a.public_code, state: 'published' };
  });
}

async function listAssessments(db, ctx, { state, cursor } = {}) {
  C.need(ctx, 'members.view');
  const want = state ? C.oneOf(state, ['draft', 'submitted', 'returned', 'hod_approved', 'principal_approved', 'published'], 'the state') : null;
  return db.asTenant(ctx, async (q) => {
    const after = C.cursorAfter(cursor);
    const rows = (await q.query(
      `SELECT a.id, a.public_code, a.name, a.max_marks, a.state, a.published_at, s.code AS subject, sec.name AS section, c.label AS class
       FROM howdi_org.howdi_school_assessments a
       JOIN howdi_org.howdi_school_subjects s ON s.id = a.subject_id
       JOIN howdi_org.howdi_school_sections sec ON sec.id = a.section_id
       JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       WHERE a.tenant_id = $1 AND ($2::text IS NULL OR a.state = $2::text) AND ($3::bigint IS NULL OR a.id > $3::bigint)
       ORDER BY a.id LIMIT ${C.PAGE + 1}`, [ctx.tenantId, want, after])).rows;
    const p = C.page(rows);
    return {
      assessments: p.items.map((r) => ({ code: r.public_code, class: r.class, section: r.section, subject: r.subject,
        name: r.name, max_marks: Number(r.max_marks), state: r.state, published_at: r.published_at ? new Date(r.published_at).toISOString() : null })),
      next_cursor: p.next,
    };
  });
}

async function assessmentMarks(db, ctx, code) {
  C.need(ctx, 'marks.enter');
  return db.asTenant(ctx, async (q) => {
    const a = await assessment(q, ctx, code);
    const rows = (await q.query(
      `SELECT DISTINCT ON (m.student_id) st.admission_no, st.full_name, m.score, m.version
       FROM howdi_org.howdi_school_marks m JOIN howdi_org.howdi_school_students st ON st.id = m.student_id
       WHERE m.tenant_id = $1 AND m.assessment_id = $2
       ORDER BY m.student_id, m.version DESC`, [ctx.tenantId, a.id])).rows;
    return {
      code: a.public_code, name: a.name, max_marks: Number(a.max_marks), state: a.state,
      marks: rows.map((r) => ({ admission_no: r.admission_no, name: r.full_name, score: r.score === null ? null : Number(r.score), version: r.version })),
    };
  });
}

// ---------------------------------------------------------------- fees (records only)
async function issueFee(db, ctx, input) {
  C.need(ctx, 'fees.record');
  const term = C.text(input.term, { field: 'the term', min: 2, max: 24 });
  const paise = C.toPaise(input.amount);
  const dueOn = C.date(input.due_on, { field: 'the due date', optional: true });
  return db.asTenant(ctx, async (q) => {
    const st = await P.studentByAdmission(q, ctx, input.student);
    const code = C.newCode(C.PREFIX.fee);
    const r = (await q.query(
      `INSERT INTO howdi_org.howdi_school_fees (tenant_id, public_code, student_id, term, amount_paise, due_on, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (tenant_id, student_id, term) DO NOTHING RETURNING public_code, status`,
      [ctx.tenantId, code, st.id, term, paise, dueOn, ctx.userId])).rows[0];
    if (!r) throw new OrgError(409, 'ALREADY_EXISTS', `A ${term} fee record already exists for ${st.admission_no}.`);
    await S.audit(q, ctx, 'school.fee_issued', 'fee', r.public_code, { term });
    return { code: r.public_code, student: st.admission_no, term, amount: C.rupees(paise), due_on: dueOn, status: r.status, collection: COLLECTION_NOTE };
  });
}

async function recordFee(db, ctx, code, input) {
  C.need(ctx, 'fees.record');
  const as = C.oneOf(input.as, FEE_RECORD, 'the record type');
  return db.asTenant(ctx, async (q) => {
    if (!C.isCode(C.PREFIX.fee, code)) throw new OrgError(404, 'NOT_FOUND', 'That fee record was not found.');
    const f = (await q.query(`SELECT id, public_code, status FROM howdi_org.howdi_school_fees WHERE tenant_id = $1 AND public_code = $2`,
      [ctx.tenantId, code])).rows[0];
    if (!f) throw new OrgError(404, 'NOT_FOUND', 'That fee record was not found.');
    if (f.status !== 'issued') throw new OrgError(409, 'ALREADY_RECORDED', 'This fee has already been recorded.');
    await q.query(`UPDATE howdi_org.howdi_school_fees SET status = $2, recorded_by_user_id = $3, recorded_at = now() WHERE id = $1`,
      [f.id, as, ctx.userId]);
    await S.audit(q, ctx, 'school.fee_recorded', 'fee', f.public_code, { as });
    return { code: f.public_code, status: as, collection: COLLECTION_NOTE };
  });
}

async function listFees(db, ctx, { status, cursor } = {}) {
  C.need(ctx, 'fees.view');
  const want = status ? C.oneOf(status, ['issued', 'paid_offline_recorded', 'waived'], 'the status') : null;
  return db.asTenant(ctx, async (q) => {
    const after = C.cursorAfter(cursor);
    const rows = (await q.query(
      `SELECT f.id, f.public_code, f.term, f.amount_paise, f.status, f.due_on, st.admission_no, st.full_name
       FROM howdi_org.howdi_school_fees f JOIN howdi_org.howdi_school_students st ON st.id = f.student_id
       WHERE f.tenant_id = $1 AND ($2::text IS NULL OR f.status = $2::text) AND ($3::bigint IS NULL OR f.id > $3::bigint)
       ORDER BY f.id LIMIT ${C.PAGE + 1}`, [ctx.tenantId, want, after])).rows;
    const p = C.page(rows);
    return {
      fees: p.items.map((r) => ({ code: r.public_code, student: r.admission_no, name: r.full_name, term: r.term,
        amount: C.rupees(r.amount_paise), status: r.status, due_on: r.due_on ? S.iso(r.due_on) : null })),
      next_cursor: p.next, collection: COLLECTION_NOTE,
    };
  });
}

// ---------------------------------------------------------------- student and guardian views
async function studentToday(db, ctx, { on } = {}) {
  const onDate = on ? C.date(on, { field: 'the date' }) : today();
  const me = await P.mySchool(db, ctx);
  return db.asTenant(ctx, async (q) => ({ student: { admission_no: me.admission_no, name: me.full_name, class: me.class, section: me.section },
    ...(await dayFor(q, ctx, { studentId: me.id, sectionId: me.section_id, onDate, scopes: ALL_SCOPES })) }));
}

async function childView(db, ctx, linkCode, { on } = {}) {
  C.need(ctx, 'child.view');
  const onDate = on ? C.date(on, { field: 'the date' }) : today();
  if (!C.isCode(C.PREFIX.guardianLink, linkCode)) throw new OrgError(404, 'NOT_FOUND', 'That child was not found.');
  return db.asTenant(ctx, async (q) => {
    const l = (await q.query(
      `SELECT g.id, s.id AS student_id, s.admission_no, s.full_name, s.section_id, sec.name AS section, c.label AS class
       FROM howdi_org.howdi_school_guardian_links g
       JOIN howdi_org.howdi_school_students s ON s.id = g.student_id
       LEFT JOIN howdi_org.howdi_school_sections sec ON sec.id = s.section_id
       LEFT JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       WHERE g.tenant_id = $1 AND g.public_code = $2 AND g.guardian_user_id = $3 AND g.status = 'active'`,
      [ctx.tenantId, linkCode, ctx.userId])).rows[0];
    if (!l) throw new OrgError(404, 'NOT_FOUND', 'That child was not found.');
    const consent = await P.consentOf(q, ctx, l.id);
    const scopes = Object.keys(consent).filter((k) => consent[k]);
    return {
      child: { admission_no: l.admission_no, name: l.full_name, class: l.class, section: l.section },
      consent,
      ...(await dayFor(q, ctx, { studentId: l.student_id, sectionId: l.section_id, onDate, scopes })),
    };
  });
}

const ALL_SCOPES = ['attendance', 'homework', 'marks', 'fees', 'messaging'];

// One shared shape for "a school day for one student", filtered by what the viewer may see.
async function dayFor(q, ctx, { studentId, sectionId, onDate, scopes }) {
  const out = { date: onDate, withheld: [] };
  const allow = (s) => { if (scopes.includes(s)) return true; out.withheld.push(s); return false; };

  if (allow('attendance')) {
    const a = (await q.query(
      `SELECT period, status FROM howdi_org.howdi_school_attendance WHERE tenant_id = $1 AND student_id = $2 AND on_date = $3::date ORDER BY period`,
      [ctx.tenantId, studentId, onDate])).rows;
    const month = (await q.query(
      `SELECT count(*)::int AS marked, count(*) FILTER (WHERE status IN ('present', 'late'))::int AS present
       FROM howdi_org.howdi_school_attendance WHERE tenant_id = $1 AND student_id = $2 AND on_date >= date_trunc('month', $3::date)`,
      [ctx.tenantId, studentId, onDate])).rows[0];
    out.attendance = { today: a.map((r) => ({ period: r.period, status: r.status })),
      month: { marked: month.marked, present: month.present, percent: month.marked ? Math.round((month.present / month.marked) * 100) : null } };
  }
  if (sectionId && allow('homework')) out.homework = await homeworkRows(q, ctx, sectionId, onDate, studentId);
  if (allow('marks')) {
    out.results = (await q.query(
      `SELECT DISTINCT ON (a.id) a.name, a.max_marks, a.published_at, s.code AS subject, m.score
       FROM howdi_org.howdi_school_assessments a
       JOIN howdi_org.howdi_school_subjects s ON s.id = a.subject_id
       LEFT JOIN howdi_org.howdi_school_marks m ON m.assessment_id = a.id AND m.student_id = $2
       WHERE a.tenant_id = $1 AND a.section_id = $3 AND a.state = 'published'
       ORDER BY a.id, m.version DESC LIMIT 50`, [ctx.tenantId, studentId, sectionId])).rows
      .map((r) => ({ subject: r.subject, name: r.name, score: r.score === null ? null : Number(r.score), max_marks: Number(r.max_marks),
        published_at: r.published_at ? new Date(r.published_at).toISOString() : null }));
  }
  if (allow('fees')) {
    out.fees = {
      items: (await q.query(
        `SELECT public_code, term, amount_paise, status, due_on FROM howdi_org.howdi_school_fees
         WHERE tenant_id = $1 AND student_id = $2 ORDER BY id DESC LIMIT 20`, [ctx.tenantId, studentId])).rows
        .map((r) => ({ code: r.public_code, term: r.term, amount: C.rupees(r.amount_paise), status: r.status, due_on: r.due_on ? S.iso(r.due_on) : null })),
      collection: COLLECTION_NOTE,
    };
  }
  if (sectionId) {
    const wd = new Date(onDate + 'T12:00:00Z').getUTCDay();
    out.timetable = { weekday: wd, periods: wd >= 1 && wd <= 6 ? await ttRows(q, ctx, sectionId, wd) : [] };
    out.notes = await noteRows(q, ctx, sectionId);
    out.notices = (await q.query(
      `SELECT title, body, audience, published_at FROM howdi_org.howdi_school_notices
       WHERE tenant_id = $1 AND status = 'published' AND (audience = 'school' OR audience = 'guardians' OR (audience = 'section' AND section_id = $2))
       ORDER BY published_at DESC LIMIT 10`, [ctx.tenantId, sectionId])).rows.map(noticeDto);
    out.subjects = (await q.query(
      `SELECT s.code, s.name FROM howdi_org.howdi_school_section_subjects ss
       JOIN howdi_org.howdi_school_subjects s ON s.id = ss.subject_id
       WHERE ss.tenant_id = $1 AND ss.section_id = $2 ORDER BY s.code`, [ctx.tenantId, sectionId])).rows;
  }
  return out;
}

// ---------------------------------------------------------------- timetable and study / exam notes
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
// The whole weekly timetable of one section is replaced in one step by someone with the structure permission (school staff, not teachers). Subjects must already be taught in that section.
async function setTimetable(db, ctx, input) {
  C.need(ctx, 'school.structure');
  const days = Array.isArray(input.slots) ? input.slots : null;
  if (!days) throw new OrgError(400, 'INVALID_INPUT', 'Send the timetable slots.');
  if (days.length > 72) throw new OrgError(413, 'TOO_MANY_ROWS', 'A section has at most 72 periods a week.');
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await S.resolveSection(q, ctx, input);
    const seen = new Set(); const rows = [];
    for (const d of days) {
      const weekday = C.wholeNumber(d && d.weekday, { field: 'the weekday', min: 1, max: 6 }), period = C.wholeNumber(d && d.period, { field: 'the period', min: 1, max: 12 });
      if (seen.has(weekday + ':' + period)) throw new OrgError(400, 'INVALID_INPUT', 'Each period can be used once a day.');
      seen.add(weekday + ':' + period);
      if (!HHMM.test(String(d.starts_at)) || !HHMM.test(String(d.ends_at)) || String(d.ends_at) <= String(d.starts_at)) throw new OrgError(400, 'INVALID_INPUT', 'Use times like 09:00 and 09:45; a period must end after it starts.');
      const subject = await S.resolveSubject(q, ctx, year, d.subject);
      if (!(await q.query(`SELECT 1 FROM howdi_org.howdi_school_section_subjects WHERE tenant_id = $1 AND section_id = $2 AND subject_id = $3`, [ctx.tenantId, section.id, subject.id])).rows[0]) throw new OrgError(409, 'NOT_TAUGHT', `${subject.code} is not taught in this section yet.`);
      rows.push({ weekday, period, starts_at: d.starts_at, ends_at: d.ends_at, subject: subject.id, room: C.text(d.room, { field: 'the room', min: 0, max: 20, optional: true }) || '' });
    }
    for (const w of new Set(rows.map((r) => r.weekday))) { // periods of one day must not overlap
      const day = rows.filter((r) => r.weekday === w).sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1));
      for (let i = 1; i < day.length; i++) if (day[i].starts_at < day[i - 1].ends_at) throw new OrgError(400, 'INVALID_INPUT', 'Two periods on the same day overlap.');
    }
    await q.query(`DELETE FROM howdi_org.howdi_school_timetable WHERE tenant_id = $1 AND section_id = $2`, [ctx.tenantId, section.id]);
    for (const r of rows) await q.query(`INSERT INTO howdi_org.howdi_school_timetable (tenant_id, section_id, weekday, period, starts_at, ends_at, subject_id, room) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [ctx.tenantId, section.id, r.weekday, r.period, r.starts_at, r.ends_at, r.subject, r.room]);
    await S.audit(q, ctx, 'school.timetable_set', 'section', `${year.name}/${cls.label}/${section.name}`, { periods: rows.length });
    return { year: year.name, class: cls.label, section: section.name, periods: rows.length };
  });
}
const ttRows = async (q, ctx, sectionId, weekday) => (await q.query(
  `SELECT t.weekday, t.period, to_char(t.starts_at, 'HH24:MI') AS starts_at, to_char(t.ends_at, 'HH24:MI') AS ends_at, s.code AS subject, s.name AS subject_name, t.room
   FROM howdi_org.howdi_school_timetable t JOIN howdi_org.howdi_school_subjects s ON s.id = t.subject_id
   WHERE t.tenant_id = $1 AND t.section_id = $2 AND ($3::int IS NULL OR t.weekday = $3) ORDER BY t.weekday, t.period`, [ctx.tenantId, sectionId, weekday])).rows;
async function sectionTimetable(db, ctx, input) {
  C.need(ctx, 'homework.view');
  return db.asTenant(ctx, async (q) => { const { section, cls, year } = await S.resolveSection(q, ctx, input); return { year: year.name, class: cls.label, section: section.name, slots: await ttRows(q, ctx, section.id, null) }; });
}
async function resolveNotesSection(q, ctx, input) {
  if (input.year != null && typeof input.year !== 'string') {
    throw new OrgError(400, 'INVALID_INPUT', 'Enter the academic year.');
  }
  const selectedYear = input.year == null ? null : C.text(input.year, { field: 'the academic year', min: 4, max: 20 });
  const scope = await S.resolveSection(q, ctx, { ...input, year: selectedYear });
  if (!selectedYear) {
    // Legacy callers default to the active year only when the labels identify one section.
    // A saved class/section selection from another year must never be silently retargeted.
    const otherYear = (await q.query(
      `SELECT 1 FROM howdi_org.howdi_school_sections sec
       JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
       WHERE sec.tenant_id = $1 AND c.label = $2 AND sec.name = $3 AND c.year_id <> $4
       LIMIT 1`, [ctx.tenantId, scope.cls.label, scope.section.name, scope.year.id])).rows[0];
    if (otherYear) throw new OrgError(409, 'ACADEMIC_YEAR_REQUIRED', 'Choose the academic year for this class and section.');
  }
  return scope;
}
async function createNote(db, ctx, input) {
  C.need(ctx, 'homework.manage');
  const title = C.text(input.title, { field: 'the title', min: 2, max: 120 }), body = C.text(input.body, { field: 'the notes', min: 1, max: 4000 });
  const kind = input.kind === 'exam' ? 'exam' : 'notes';
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await resolveNotesSection(q, ctx, input);
    const subject = await S.resolveSubject(q, ctx, year, input.subject);
    // Check the selected subject and the current teacher relationship in the write statement.
    const r = (await q.query(
      `INSERT INTO howdi_org.howdi_school_notes (tenant_id, public_code, section_id, subject_id, title, body, kind, created_by_user_id)
       SELECT sec.tenant_id, $2, sec.id, ss.subject_id, $5, $6, $7, $8
       FROM howdi_org.howdi_school_sections sec
       JOIN howdi_org.howdi_school_section_subjects ss ON ss.tenant_id = sec.tenant_id AND ss.section_id = sec.id
       WHERE sec.tenant_id = $1 AND sec.id = $3 AND ss.subject_id = $4
         AND (sec.class_teacher_user_id = $8 OR ss.teacher_user_id = $8)
       RETURNING public_code`,
      [ctx.tenantId, C.newCode(C.PREFIX.note), section.id, subject.id, title, body, kind, ctx.userId])).rows[0];
    if (!r) throw new OrgError(403, 'NOT_YOUR_CLASS', 'You cannot publish notes for this subject in this section.');
    await S.audit(q, ctx, 'school.note_published', 'section', `${year.name}/${cls.label}/${section.name}/${subject.code}`, { kind });
    return { code: r.public_code, year: year.name, class: cls.label, section: section.name, subject: subject.code, title, kind };
  });
}
async function withdrawNote(db, ctx, code) {
  C.need(ctx, 'homework.manage');
  if (!C.isCode(C.PREFIX.note, code)) throw new OrgError(404, 'NOT_FOUND', 'That note was not found.');
  return db.asTenant(ctx, async (q) => {
    const r = (await q.query(`UPDATE howdi_org.howdi_school_notes SET status = 'withdrawn' WHERE tenant_id = $1 AND public_code = $2 AND created_by_user_id = $3 AND status = 'published' RETURNING public_code`, [ctx.tenantId, code, ctx.userId])).rows[0];
    if (!r) throw new OrgError(404, 'NOT_FOUND', 'That note was not found, or it is not yours.');
    await S.audit(q, ctx, 'school.note_withdrawn', 'note', code, {}); return { code, status: 'withdrawn' };
  });
}
const noteRows = async (q, ctx, sectionId) => (await q.query(
  `SELECT n.public_code, n.title, n.body, n.kind, n.created_at, s.code AS subject, s.name AS subject_name FROM howdi_org.howdi_school_notes n JOIN howdi_org.howdi_school_subjects s ON s.id = n.subject_id
   WHERE n.tenant_id = $1 AND n.section_id = $2 AND n.status = 'published' ORDER BY n.id DESC LIMIT 30`, [ctx.tenantId, sectionId])).rows
  .map((r) => ({ code: r.public_code, title: r.title, body: r.body, kind: r.kind, subject: r.subject, subject_name: r.subject_name, published_at: new Date(r.created_at).toISOString() }));
async function listNotes(db, ctx, input) {
  C.need(ctx, 'homework.view');
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await resolveNotesSection(q, ctx, input);
    return { year: year.name, class: cls.label, section: section.name, notes: await noteRows(q, ctx, section.id) };
  });
}

// ---------------------------------------------------------------- internals
// A teacher reaches only their own sections. Someone who may see the whole school (a principal or office admin) does not get to
// mark or set work for a class they have nothing to do with: this check is about the relationship, not seniority.
async function needsSection(q, ctx, sectionId) {
  const mine = (await q.query(
    `SELECT 1 FROM howdi_org.howdi_school_sections sec
      WHERE sec.tenant_id = $1 AND sec.id = $2 AND sec.class_teacher_user_id = $3
     UNION ALL
     SELECT 1 FROM howdi_org.howdi_school_section_subjects ss
      WHERE ss.tenant_id = $1 AND ss.section_id = $2 AND ss.teacher_user_id = $3
     LIMIT 1`, [ctx.tenantId, sectionId, ctx.userId])).rows[0];
  if (!mine) throw new OrgError(403, 'NOT_YOUR_CLASS', 'You are not the teacher for this class.');
}

async function assessment(q, ctx, code) {
  if (!C.isCode(C.PREFIX.assessment, code)) throw new OrgError(404, 'NOT_FOUND', 'That assessment was not found.');
  const a = (await q.query(
    `SELECT id, public_code, section_id, name, max_marks, state, entered_by_user_id, reviewed_by_user_id, approved_by_user_id
     FROM howdi_org.howdi_school_assessments WHERE tenant_id = $1 AND public_code = $2`, [ctx.tenantId, code])).rows[0];
  if (!a) throw new OrgError(404, 'NOT_FOUND', 'That assessment was not found.');
  return a;
}

const noticeDto = (r) => ({ audience: r.audience, to: r.audience === 'section' ? `${r.class || ''} ${r.section || ''}`.trim() : r.audience,
  title: r.title, body: r.body, status: r.status || 'published', published_at: r.published_at ? new Date(r.published_at).toISOString() : null });
const today = () => new Date().toISOString().slice(0, 10);
const human = (state) => ({ draft: 'still being entered', submitted: 'waiting for review', returned: 'returned for correction',
  hod_approved: 'waiting for approval', principal_approved: 'approved and waiting to be published', published: 'published' }[state] || state);

module.exports = {
  homeworkRows, needsSection,
  markAttendance, sectionAttendance, setHomework, listHomework, createNotice, listNotices,
  createAssessment, enterMarks, submitMarks, reviewMarks, approveMarks, publishMarks, listAssessments, assessmentMarks,
  setTimetable, sectionTimetable, createNote, withdrawNote, listNotes,
  issueFee, recordFee, listFees, studentToday, childView, COLLECTION_NOTE,
};
