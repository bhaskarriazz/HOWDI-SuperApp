'use strict';
// School OS — homework submissions (student text work, reviewed by the section's own teacher) and reports computed ONLY from records that already exist: published marks, attendance and
// fee records. No grade letters, ranks or pass/fail are invented (the school has not configured any), and fee reports are records — nothing here moves money.
const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const P = require('./school-people.cjs');
const A = require('./school-academics.cjs');
const { OrgError } = C;
const T = 'howdi_org.howdi_school_';
const istDay = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

// ---------------------------------------------------------------- homework submissions
async function hwRow(q, ctx, code, lock) {
  if (!C.isCode(C.PREFIX.homework, code)) throw new OrgError(404, 'NOT_FOUND', 'That homework was not found.');
  const h = (await q.query(`SELECT id, section_id, due_on, title, public_code FROM ${T}homework WHERE tenant_id = $1 AND public_code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, code])).rows[0];
  if (!h) throw new OrgError(404, 'NOT_FOUND', 'That homework was not found.'); return h;
}
async function submitHomework(db, ctx, code, input) {
  const me = await P.mySchool(db, ctx); const body = C.text(input.body, { field: 'your answer', min: 1, max: 2000 });
  return db.asTenant(ctx, async (q) => {
    const h = await hwRow(q, ctx, code, true);
    if (me.status === 'left' || String(h.section_id) !== String(me.section_id)) throw new OrgError(404, 'NOT_FOUND', 'That homework was not found.'); // other classes' homework looks missing
    const late = istDay() > S.iso(h.due_on);
    const old = (await q.query(`SELECT id, status FROM ${T}homework_submissions WHERE homework_id = $1 AND student_id = $2 FOR UPDATE`, [h.id, me.id])).rows[0];
    if (old && old.status === 'reviewed') throw new OrgError(409, 'BAD_TRANSITION', 'Your teacher has already reviewed this. You cannot change it.');
    if (old) await q.query(`UPDATE ${T}homework_submissions SET body = $3, late = $4, status = 'submitted', submitted_at = now() WHERE id = $1 AND tenant_id = $2`, [old.id, ctx.tenantId, body, late]);
    else await q.query(`INSERT INTO ${T}homework_submissions (tenant_id, homework_id, student_id, body, late) VALUES ($1,$2,$3,$4,$5)`, [ctx.tenantId, h.id, me.id, body, late]);
    await S.audit(q, ctx, 'school.homework_submitted', 'homework', h.public_code, { late });
    return { homework: h.public_code, status: 'submitted', late, resubmitted: !!old };
  });
}
async function listSubmissions(db, ctx, code) {
  C.need(ctx, 'homework.manage');
  return db.asTenant(ctx, async (q) => {
    const h = await hwRow(q, ctx, code); await A.needsSection(q, ctx, h.section_id);
    const rows = (await q.query(`SELECT st.admission_no, st.full_name, x.status, x.late, x.body, x.feedback, x.submitted_at FROM ${T}students st
      LEFT JOIN ${T}homework_submissions x ON x.student_id = st.id AND x.homework_id = $3 WHERE st.tenant_id = $1 AND st.section_id = $2 AND st.status <> 'left' ORDER BY st.admission_no`, [ctx.tenantId, h.section_id, h.id])).rows;
    return { homework: h.public_code, title: h.title, due_on: S.iso(h.due_on), submitted: rows.filter((r) => r.status).length, students: rows.length,
      submissions: rows.map((r) => ({ admission_no: r.admission_no, name: r.full_name, status: r.status || 'not_submitted', late: r.late || false, body: r.body || null, feedback: r.feedback || '', submitted_at: r.submitted_at ? new Date(r.submitted_at).toISOString() : null })) };
  });
}
async function reviewSubmission(db, ctx, code, input) {
  C.need(ctx, 'homework.manage'); const decision = C.oneOf(input.decision, ['reviewed', 'returned'], 'the decision'); const fb = C.text(input.feedback, { field: 'the feedback', min: 0, max: 500, optional: true }) || '';
  if (decision === 'returned' && !fb) throw new OrgError(400, 'INVALID_INPUT', 'Say what the student should fix when returning work.');
  return db.asTenant(ctx, async (q) => {
    const h = await hwRow(q, ctx, code); await A.needsSection(q, ctx, h.section_id);
    const st = await P.studentByAdmission(q, ctx, input.student); if (String(st.section_id) !== String(h.section_id)) throw new OrgError(404, 'NOT_FOUND', 'That student is not in this class.');
    const x = (await q.query(`SELECT id, status FROM ${T}homework_submissions WHERE homework_id = $1 AND student_id = $2 FOR UPDATE`, [h.id, st.id])).rows[0];
    if (!x) throw new OrgError(404, 'NOT_FOUND', 'That student has not submitted this homework.'); if (x.status !== 'submitted') throw new OrgError(409, 'BAD_TRANSITION', 'Only fresh work can be reviewed or returned.');
    await q.query(`UPDATE ${T}homework_submissions SET status = $3, feedback = $4, reviewed_by_user_id = $5, reviewed_at = now() WHERE id = $1 AND tenant_id = $2`, [x.id, ctx.tenantId, decision, fb, ctx.userId]);
    await S.audit(q, ctx, 'school.homework_reviewed', 'homework', h.public_code, { decision, student: C.studentRef(ctx, st.id) });
    return { homework: h.public_code, student: st.admission_no, status: decision };
  });
}
// ---------------------------------------------------------------- report cards
async function buildCard(q, ctx, st, { marks, attendance }) {
  const card = { student: { admission_no: st.admission_no, name: st.full_name, class: st.class, section: st.section }, grading: 'not_configured', withheld: [] };
  if (marks) {
    const rows = (await q.query(`SELECT DISTINCT ON (a.id) s.code AS subject, s.name AS subject_name, a.name, a.max_marks, m.score FROM ${T}assessments a JOIN ${T}subjects s ON s.id = a.subject_id
      LEFT JOIN ${T}marks m ON m.assessment_id = a.id AND m.student_id = $2 WHERE a.tenant_id = $1 AND a.section_id = $3 AND a.state = 'published' ORDER BY a.id, m.version DESC`, [ctx.tenantId, st.id, st.section_id])).rows;
    const by = new Map();
    for (const r of rows) {
      const k = r.subject; if (!by.has(k)) by.set(k, { subject: k, subject_name: r.subject_name, assessments: [], scored: 0, out_of: 0, absent: 0 });
      const s = by.get(k), sc = r.score === null ? null : Number(r.score), mx = Number(r.max_marks);
      s.assessments.push({ name: r.name, score: sc, max_marks: mx }); if (sc === null) s.absent += 1; else { s.scored += sc; s.out_of += mx; }
    }
    const subjects = [...by.values()].map((s) => ({ ...s, scored: Math.round(s.scored * 100) / 100, percent: pct(s.scored, s.out_of) }));
    const tot = subjects.reduce((a, s) => ({ scored: a.scored + s.scored, out_of: a.out_of + s.out_of }), { scored: 0, out_of: 0 });
    card.marks = { subjects, overall: { scored: Math.round(tot.scored * 100) / 100, out_of: tot.out_of, percent: pct(tot.scored, tot.out_of) }, note: 'Only published results are included. Absent assessments are listed but not counted.' };
  } else card.withheld.push('marks');
  if (attendance) {
    const a = (await q.query(`SELECT count(*)::int AS marked, count(*) FILTER (WHERE status = 'present')::int AS present, count(*) FILTER (WHERE status = 'late')::int AS late, count(*) FILTER (WHERE status = 'absent')::int AS absent, count(*) FILTER (WHERE status = 'excused')::int AS excused
      FROM ${T}attendance WHERE tenant_id = $1 AND student_id = $2`, [ctx.tenantId, st.id])).rows[0];
    card.attendance = { ...a, percent: pct(a.present + a.late, a.marked) };
  } else card.withheld.push('attendance');
  return card;
}
const cardStudent = (q, ctx, no) => P.studentByAdmission(q, ctx, no);
async function reportCard(db, ctx, input) {
  return db.asTenant(ctx, async (q) => {
    const st = await cardStudent(q, ctx, input.student);
    const senior = ctx.can('marks.approve') || ctx.can('marks.publish');
    if (!senior) { // otherwise only the class teacher of the student's own section
      const ok = st.section_id && (await q.query(`SELECT 1 FROM ${T}sections WHERE tenant_id = $1 AND id = $2 AND class_teacher_user_id = $3`, [ctx.tenantId, st.section_id, ctx.userId])).rows[0];
      if (!ok) throw new OrgError(403, 'NOT_ALLOWED', 'Report cards are for the class teacher, the principal and the correspondent.');
    }
    if (!st.section_id) throw new OrgError(409, 'NO_SECTION', 'This student is not placed in a class yet.');
    await S.audit(q, ctx, 'school.report_card_viewed', 'student', C.studentRef(ctx, st.id), {});
    return buildCard(q, ctx, st, { marks: true, attendance: true });
  });
}
async function myReportCard(db, ctx) {
  const me = await P.mySchool(db, ctx); if (!me.section_id) throw new OrgError(409, 'NO_SECTION', 'You are not placed in a class yet.');
  return db.asTenant(ctx, async (q) => buildCard(q, ctx, { id: me.id, admission_no: me.admission_no, full_name: me.full_name, section_id: me.section_id, class: me.class, section: me.section }, { marks: true, attendance: true }));
}
async function childReportCard(db, ctx, linkCode) {
  C.need(ctx, 'child.view'); if (!C.isCode(C.PREFIX.guardianLink, linkCode)) throw new OrgError(404, 'NOT_FOUND', 'That child was not found.');
  return db.asTenant(ctx, async (q) => {
    const l = (await q.query(`SELECT g.id, s.id AS id2, s.admission_no, s.full_name, s.section_id, sec.name AS section, c.label AS class FROM ${T}guardian_links g JOIN ${T}students s ON s.id = g.student_id
      LEFT JOIN ${T}sections sec ON sec.id = s.section_id LEFT JOIN ${T}classes c ON c.id = sec.class_id WHERE g.tenant_id = $1 AND g.public_code = $2 AND g.guardian_user_id = $3 AND g.status = 'active'`, [ctx.tenantId, linkCode, ctx.userId])).rows[0];
    if (!l) throw new OrgError(404, 'NOT_FOUND', 'That child was not found.'); if (!l.section_id) throw new OrgError(409, 'NO_SECTION', 'Your child is not placed in a class yet.');
    const consent = await P.consentOf(q, ctx, l.id);
    return buildCard(q, ctx, { id: l.id2, admission_no: l.admission_no, full_name: l.full_name, section_id: l.section_id, class: l.class, section: l.section }, { marks: !!consent.marks, attendance: !!consent.attendance });
  });
}
// ---------------------------------------------------------------- reports (staff)
const range = (input) => { const a = C.date(input.from, { field: 'the start date', optional: true }), z = C.date(input.to, { field: 'the end date', optional: true }); if (a && z && z < a) throw new OrgError(400, 'INVALID_INPUT', 'The end is before the start.'); return [a, z]; };
async function attendanceReport(db, ctx, input) {
  C.need(ctx, 'attendance.view'); const [a, z] = range(input);
  return db.asTenant(ctx, async (q) => {
    const sections = (await q.query(`SELECT c.label AS class, sec.name AS section, count(at.id)::int AS marked, count(*) FILTER (WHERE at.status = 'present')::int AS present, count(*) FILTER (WHERE at.status = 'late')::int AS late,
        count(*) FILTER (WHERE at.status = 'absent')::int AS absent, count(*) FILTER (WHERE at.status = 'excused')::int AS excused
      FROM ${T}sections sec JOIN ${T}classes c ON c.id = sec.class_id LEFT JOIN ${T}attendance at ON at.section_id = sec.id AND ($2::date IS NULL OR at.on_date >= $2) AND ($3::date IS NULL OR at.on_date <= $3)
      WHERE sec.tenant_id = $1 GROUP BY c.label, c.sort_order, sec.name ORDER BY c.sort_order, c.label, sec.name`, [ctx.tenantId, a, z])).rows.map((r) => ({ ...r, percent: pct(r.present + r.late, r.marked) }));
    const low = (await q.query(`SELECT st.admission_no, count(*)::int AS marked, count(*) FILTER (WHERE at.status IN ('present','late'))::int AS here FROM ${T}attendance at JOIN ${T}students st ON st.id = at.student_id
      WHERE at.tenant_id = $1 AND ($2::date IS NULL OR at.on_date >= $2) AND ($3::date IS NULL OR at.on_date <= $3) GROUP BY st.admission_no HAVING count(*) >= 5 AND count(*) FILTER (WHERE at.status IN ('present','late')) * 100 < 75 * count(*) ORDER BY st.admission_no LIMIT 100`, [ctx.tenantId, a, z])).rows;
    return { from: a, to: z, sections, below_75_percent: low.map((r) => ({ admission_no: r.admission_no, marked: r.marked, percent: pct(r.here, r.marked) })) };
  });
}
async function marksReport(db, ctx) {
  if (!(ctx.can('marks.approve') || ctx.can('marks.publish') || ctx.can('marks.review'))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role in this school cannot do this.');
  return db.asTenant(ctx, async (q) => ({ assessments: (await q.query(`WITH latest AS (SELECT DISTINCT ON (m.assessment_id, m.student_id) m.assessment_id, m.score FROM ${T}marks m WHERE m.tenant_id = $1 ORDER BY m.assessment_id, m.student_id, m.version DESC)
    SELECT a.public_code AS code, c.label AS class, sec.name AS section, s.code AS subject, a.name, a.max_marks, a.state, count(l.assessment_id)::int AS entered, count(l.score)::int AS scored, count(*) FILTER (WHERE l.assessment_id IS NOT NULL AND l.score IS NULL)::int AS absent,
      round(avg(l.score)::numeric, 2) AS average, min(l.score) AS lowest, max(l.score) AS highest
    FROM ${T}assessments a JOIN ${T}sections sec ON sec.id = a.section_id JOIN ${T}classes c ON c.id = sec.class_id JOIN ${T}subjects s ON s.id = a.subject_id LEFT JOIN latest l ON l.assessment_id = a.id
    WHERE a.tenant_id = $1 GROUP BY a.id, c.label, c.sort_order, sec.name, s.code ORDER BY c.sort_order, sec.name, s.code, a.id LIMIT 300`, [ctx.tenantId])).rows
    .map((r) => ({ ...r, max_marks: Number(r.max_marks), average: r.average == null ? null : Number(r.average), lowest: r.lowest == null ? null : Number(r.lowest), highest: r.highest == null ? null : Number(r.highest), average_percent: r.average == null ? null : pct(Number(r.average), Number(r.max_marks)) })) }));
}
async function feesReport(db, ctx) {
  C.need(ctx, 'fees.view');
  return db.asTenant(ctx, async (q) => {
    const by = (await q.query(`SELECT status, count(*)::int AS records, COALESCE(SUM(amount_paise),0)::bigint AS paise FROM ${T}fees WHERE tenant_id = $1 GROUP BY status ORDER BY status`, [ctx.tenantId])).rows.map((r) => ({ status: r.status, records: r.records, amount: C.rupees(r.paise) }));
    const terms = (await q.query(`SELECT term, count(*)::int AS records, COALESCE(SUM(amount_paise) FILTER (WHERE status = 'issued'),0)::bigint AS open_paise, count(*) FILTER (WHERE status = 'issued' AND due_on < $2::date)::int AS overdue FROM ${T}fees WHERE tenant_id = $1 GROUP BY term ORDER BY term`, [ctx.tenantId, istDay()])).rows
      .map((r) => ({ term: r.term, records: r.records, open_amount: C.rupees(r.open_paise), overdue_records: r.overdue }));
    return { by_status: by, by_term: terms, collection: A.COLLECTION_NOTE };
  });
}
module.exports = { submitHomework, listSubmissions, reviewSubmission, reportCard, myReportCard, childReportCard, attendanceReport, marksReport, feesReport };
