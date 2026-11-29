'use strict';
// School OS — academic structure: years, classes, sections, subjects and the console summary.
//
// Every function runs inside one transaction in the school's verified context (db.asTenant), and every change appends an event to
// the organisation's hash-chained audit trail. Audit subjects and details carry structural references only — a year name, a class
// label, a subject code — never a person's name, number or any other personal detail: the trail is append-only and is also read by
// HOWDI administrators, who must never see a child's data.

const { appendAudit } = require('../org/org-audit.cjs');
const C = require('./school-core.cjs');
const { OrgError } = C;

const YEAR_NAME = /^[0-9]{4}(-[0-9]{2,4})?$/;        // 2027 or 2027-28
const SECTION_NAME = /^[A-Z0-9]{1,8}$/;
const SUBJECT_CODE = /^[A-Z][A-Z0-9_]{0,15}$/;

// ---------------------------------------------------------------- academic years
async function listYears(db, ctx) {
  C.need(ctx, 'members.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT name, starts_on, ends_on, status FROM howdi_org.howdi_school_years WHERE tenant_id = $1 ORDER BY starts_on DESC`,
    [ctx.tenantId])).rows.map(yearDto));
}

async function createYear(db, ctx, input) {
  C.need(ctx, 'school.structure');
  const name = C.text(input.name, { field: 'the year name', min: 4, max: 20, pattern: YEAR_NAME });
  const startsOn = C.date(input.starts_on, { field: 'the start date' });
  const endsOn = C.date(input.ends_on, { field: 'the end date' });
  if (endsOn <= startsOn) throw new OrgError(400, 'INVALID_INPUT', 'The year must end after it starts.');
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(
      `INSERT INTO howdi_org.howdi_school_years (tenant_id, name, starts_on, ends_on)
       VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id, name) DO NOTHING RETURNING name, starts_on, ends_on, status`,
      [ctx.tenantId, name, startsOn, endsOn]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `The year ${name} already exists.`);
    await audit(q, ctx, 'school.year_created', 'year', name, {});
    return yearDto(r.rows[0]);
  });
}

// Exactly one year is active at a time (a partial unique index enforces it); activating one closes the previous active year.
async function activateYear(db, ctx, name) {
  C.need(ctx, 'school.structure');
  const wanted = C.text(name, { field: 'the year name', min: 4, max: 20, pattern: YEAR_NAME });
  return db.asTenant(ctx, async (q) => {
    const y = (await q.query(`SELECT id, name, status FROM howdi_org.howdi_school_years WHERE tenant_id = $1 AND name = $2`,
      [ctx.tenantId, wanted])).rows[0];
    if (!y) throw new OrgError(404, 'NOT_FOUND', `There is no year called ${wanted}.`);
    if (y.status === 'closed') throw new OrgError(422, 'YEAR_CLOSED', `${wanted} is closed and cannot be made active again.`);
    if (y.status === 'active') return { name: y.name, status: y.status, changed: false };
    await q.query(`UPDATE howdi_org.howdi_school_years SET status = 'closed' WHERE tenant_id = $1 AND status = 'active'`, [ctx.tenantId]);
    await q.query(`UPDATE howdi_org.howdi_school_years SET status = 'active' WHERE id = $1`, [y.id]);
    await audit(q, ctx, 'school.year_activated', 'year', y.name, {});
    return { name: y.name, status: 'active', changed: true };
  });
}

// ---------------------------------------------------------------- classes and sections
async function listClasses(db, ctx, { year, resolveHandles } = {}) {
  C.need(ctx, 'members.view');
  return db.asTenant(ctx, async (q) => {
    const y = await resolveYear(q, ctx, year);
    const rows = (await q.query(
      `SELECT c.label, c.sort_order, s.name AS section,
              (s.class_teacher_user_id IS NOT NULL) AS class_teacher_assigned,
              s.class_teacher_user_id,
              (SELECT count(*)::int FROM howdi_org.howdi_school_students st
                WHERE st.tenant_id = c.tenant_id AND st.section_id = s.id AND st.status <> 'left') AS students
       FROM howdi_org.howdi_school_classes c
       LEFT JOIN howdi_org.howdi_school_sections s ON s.class_id = c.id
       WHERE c.tenant_id = $1 AND c.year_id = $2
       ORDER BY c.sort_order, c.label, s.name`, [ctx.tenantId, y.id])).rows;
    const teacherIds = [...new Set(rows.map((r) => r.class_teacher_user_id).filter((id) => id != null).map(String))];
    const teacherHandles = typeof resolveHandles === 'function' ? await resolveHandles(teacherIds) : new Map();
    const byClass = new Map();
    for (const r of rows) {
      if (!byClass.has(r.label)) byClass.set(r.label, { label: r.label, sort_order: r.sort_order, sections: [] });
      if (r.section) byClass.get(r.label).sections.push({
        name: r.section,
        students: r.students,
        class_teacher: teacherHandles.get(String(r.class_teacher_user_id)) || null,
        class_teacher_assigned: r.class_teacher_assigned === true,
      });
    }
    return { year: y.name, classes: [...byClass.values()] };
  });
}

async function createClass(db, ctx, input) {
  C.need(ctx, 'school.structure');
  const label = C.text(input.label, { field: 'the class name', min: 1, max: 40 });
  const sortOrder = input.sort_order == null ? 0 : C.wholeNumber(input.sort_order, { field: 'the order', min: 0, max: 999 });
  return db.asTenant(ctx, async (q) => {
    const y = await resolveYear(q, ctx, input.year);
    const r = await q.query(
      `INSERT INTO howdi_org.howdi_school_classes (tenant_id, year_id, label, sort_order)
       VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id, year_id, label) DO NOTHING RETURNING label, sort_order`,
      [ctx.tenantId, y.id, label, sortOrder]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `${label} already exists in ${y.name}.`);
    await audit(q, ctx, 'school.class_created', 'class', `${y.name}/${label}`, {});
    return { year: y.name, label: r.rows[0].label, sort_order: r.rows[0].sort_order, sections: [] };
  });
}

async function createSection(db, ctx, input) {
  C.need(ctx, 'school.structure');
  const name = C.text(input.name, { field: 'the section name', min: 1, max: 8, pattern: SECTION_NAME });
  return db.asTenant(ctx, async (q) => {
    const { cls, year } = await resolveClass(q, ctx, input);
    const teacherId = input.class_teacher ? await memberId(q, ctx, input.class_teacher) : null;
    const r = await q.query(
      `INSERT INTO howdi_org.howdi_school_sections (tenant_id, class_id, name, class_teacher_user_id)
       VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id, class_id, name) DO NOTHING RETURNING name`,
      [ctx.tenantId, cls.id, name, teacherId]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `Section ${name} already exists in ${cls.label}.`);
    await audit(q, ctx, 'school.section_created', 'section', `${year.name}/${cls.label}/${name}`, {});
    return { year: year.name, class: cls.label, name, students: 0 };
  });
}

async function setClassTeacher(db, ctx, input) {
  C.need(ctx, 'school.structure');
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await resolveSection(q, ctx, input);
    const teacherId = input.teacher ? await memberId(q, ctx, input.teacher) : null;
    await q.query(`UPDATE howdi_org.howdi_school_sections SET class_teacher_user_id = $2 WHERE id = $1`, [section.id, teacherId]);
    await audit(q, ctx, 'school.class_teacher_set', 'section', `${year.name}/${cls.label}/${section.name}`, { assigned: teacherId ? 'yes' : 'no' });
    const handle = input.teacher ? String(input.teacher).trim().replace(/^@/, '').toLowerCase() : null;
    return { year: year.name, class: cls.label, section: section.name,
      class_teacher: handle ? `@${handle}` : null, class_teacher_assigned: Boolean(teacherId) };
  });
}

// ---------------------------------------------------------------- subjects
async function listSubjects(db, ctx, { year } = {}) {
  C.need(ctx, 'members.view');
  return db.asTenant(ctx, async (q) => {
    const y = await resolveYear(q, ctx, year);
    const rows = (await q.query(
      `SELECT code, name FROM howdi_org.howdi_school_subjects WHERE tenant_id = $1 AND year_id = $2 ORDER BY code`,
      [ctx.tenantId, y.id])).rows;
    return { year: y.name, subjects: rows };
  });
}

async function createSubject(db, ctx, input) {
  C.need(ctx, 'school.structure');
  const code = C.text(input.code, { field: 'the subject code', min: 1, max: 16, pattern: SUBJECT_CODE });
  const name = C.text(input.name, { field: 'the subject name', min: 2, max: 60 });
  return db.asTenant(ctx, async (q) => {
    const y = await resolveYear(q, ctx, input.year);
    const r = await q.query(
      `INSERT INTO howdi_org.howdi_school_subjects (tenant_id, year_id, code, name)
       VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id, year_id, code) DO NOTHING RETURNING code, name`,
      [ctx.tenantId, y.id, code, name]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `Subject ${code} already exists in ${y.name}.`);
    await audit(q, ctx, 'school.subject_created', 'subject', `${y.name}/${code}`, {});
    return { year: y.name, ...r.rows[0] };
  });
}

// Who teaches this subject in this section.
async function assignSubjectTeacher(db, ctx, input) {
  C.need(ctx, 'school.structure');
  return db.asTenant(ctx, async (q) => {
    const { section, cls, year } = await resolveSection(q, ctx, input);
    const subject = await resolveSubject(q, ctx, year, input.subject);
    const teacherId = input.teacher ? await memberId(q, ctx, input.teacher) : null;
    await q.query(
      `INSERT INTO howdi_org.howdi_school_section_subjects (tenant_id, section_id, subject_id, teacher_user_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, section_id, subject_id) DO UPDATE SET teacher_user_id = EXCLUDED.teacher_user_id`,
      [ctx.tenantId, section.id, subject.id, teacherId]);
    await audit(q, ctx, 'school.subject_assigned', 'section_subject', `${year.name}/${cls.label}/${section.name}/${subject.code}`,
      { assigned: teacherId ? 'yes' : 'no' });
    return { year: year.name, class: cls.label, section: section.name, subject: subject.code, teacher_user_id: teacherId };
  });
}

// ---------------------------------------------------------------- console summary (CA04 / CAD1)
// Deliberately counts rather than lists: the same screen must work for a school of 100 and a school of 1000.
async function overview(db, ctx, { on } = {}) {
  C.need(ctx, 'members.view');
  const day = on ? C.date(on, { field: 'the date' }) : null;
  return db.asTenant(ctx, async (q) => {
    const y = (await q.query(`SELECT id, name FROM howdi_org.howdi_school_years WHERE tenant_id = $1 AND status = 'active'`, [ctx.tenantId])).rows[0] || null;
    const date = day || new Date().toISOString().slice(0, 10);
    const counts = (await q.query(
      `SELECT
         (SELECT count(*)::int FROM howdi_org.howdi_school_students s WHERE s.tenant_id = $1 AND s.status <> 'left') AS students,
         (SELECT count(*)::int FROM howdi_org.howdi_school_students s WHERE s.tenant_id = $1 AND s.status = 'active') AS students_active,
         (SELECT count(*)::int FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
            WHERE m.tenant_id = $1 AND m.status = 'active' AND b.code NOT IN ('student', 'guardian')) AS staff,
         (SELECT count(*)::int FROM howdi_org.howdi_school_sections sec WHERE sec.tenant_id = $1) AS sections,
         (SELECT count(*)::int FROM howdi_org.howdi_school_attendance a
            WHERE a.tenant_id = $1 AND a.on_date = $2::date AND a.status IN ('present', 'late')) AS present_today,
         (SELECT count(*)::int FROM howdi_org.howdi_school_attendance a WHERE a.tenant_id = $1 AND a.on_date = $2::date) AS marked_today,
         (SELECT count(*)::int FROM howdi_org.howdi_school_notices n WHERE n.tenant_id = $1 AND n.status = 'draft') AS notices_draft,
         (SELECT count(*)::int FROM howdi_org.howdi_school_assessments a WHERE a.tenant_id = $1 AND a.state IN ('submitted', 'hod_approved')) AS results_waiting,
         (SELECT count(*)::int FROM howdi_org.howdi_school_fees f WHERE f.tenant_id = $1 AND f.status = 'issued') AS fees_open,
         (SELECT coalesce(sum(f.amount_paise), 0)::bigint FROM howdi_org.howdi_school_fees f WHERE f.tenant_id = $1 AND f.status = 'issued') AS fees_open_paise,
         (SELECT coalesce(sum(f.amount_paise), 0)::bigint FROM howdi_org.howdi_school_fees f WHERE f.tenant_id = $1 AND f.status = 'paid_offline_recorded') AS fees_recorded_paise,
         (SELECT count(*)::int FROM howdi_org.howdi_school_guardian_links g WHERE g.tenant_id = $1 AND g.status = 'proposed') AS guardian_links_waiting`,
      [ctx.tenantId, date])).rows[0];
    return {
      space: ctx.code,
      year: y ? y.name : null,
      date,
      students: counts.students,
      students_active: counts.students_active,
      staff: counts.staff,
      sections: counts.sections,
      attendance_today: { marked: counts.marked_today, present: counts.present_today,
        percent: counts.marked_today ? Math.round((counts.present_today / counts.marked_today) * 100) : null },
      notices_draft: counts.notices_draft,
      results_waiting: counts.results_waiting,
      guardian_links_waiting: counts.guardian_links_waiting,
      // Fees are records only — no money moves anywhere in HOWDI School until the payment gateway is connected.
      fees: { open: counts.fees_open, open_amount: C.rupees(counts.fees_open_paise), recorded_amount: C.rupees(counts.fees_recorded_paise), collection: 'not_connected' },
    };
  });
}

// The sections this member is responsible for — class teacher of the section, or teacher of a subject in it. Any member may ask;
// it only ever returns their own classes, so a teacher's home screen needs no wider permission.
async function myClasses(db, ctx) {
  return db.asTenant(ctx, async (q) => {
    const rows = (await q.query(
      `SELECT DISTINCT c.label AS class, sec.name AS section, y.name AS year,
              (sec.class_teacher_user_id = $2) AS is_class_teacher,
              (SELECT count(*)::int FROM howdi_org.howdi_school_students st WHERE st.tenant_id = sec.tenant_id AND st.section_id = sec.id AND st.status <> 'left') AS students
       FROM howdi_org.howdi_school_sections sec
       JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       JOIN howdi_org.howdi_school_years y ON y.id = c.year_id
       LEFT JOIN howdi_org.howdi_school_section_subjects ss ON ss.section_id = sec.id AND ss.teacher_user_id = $2
       WHERE sec.tenant_id = $1 AND (sec.class_teacher_user_id = $2 OR ss.id IS NOT NULL)
       ORDER BY y.name DESC, c.label, sec.name`, [ctx.tenantId, ctx.userId])).rows;
    const subjects = (await q.query(
      `SELECT c.label AS class, sec.name AS section, s.code AS subject
       FROM howdi_org.howdi_school_section_subjects ss
       JOIN howdi_org.howdi_school_sections sec ON sec.id = ss.section_id
       JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       JOIN howdi_org.howdi_school_subjects s ON s.id = ss.subject_id
       WHERE ss.tenant_id = $1 AND ss.teacher_user_id = $2 ORDER BY c.label, sec.name, s.code`, [ctx.tenantId, ctx.userId])).rows;
    return { classes: rows, subjects };
  });
}

// ---------------------------------------------------------------- resolvers shared with the other school services
async function resolveYear(q, ctx, name) {
  const row = name
    ? (await q.query(`SELECT id, name, status FROM howdi_org.howdi_school_years WHERE tenant_id = $1 AND name = $2`, [ctx.tenantId, String(name).trim()])).rows[0]
    : (await q.query(`SELECT id, name, status FROM howdi_org.howdi_school_years WHERE tenant_id = $1 AND status = 'active'`, [ctx.tenantId])).rows[0];
  if (!row) {
    throw name
      ? new OrgError(404, 'NOT_FOUND', `There is no year called ${name}.`)
      : new OrgError(409, 'NO_ACTIVE_YEAR', 'Set up an academic year first.');
  }
  return row;
}
async function resolveClass(q, ctx, input) {
  const year = await resolveYear(q, ctx, input.year);
  const label = C.text(input.class ?? input.label, { field: 'the class', min: 1, max: 40 });
  const cls = (await q.query(`SELECT id, label FROM howdi_org.howdi_school_classes WHERE tenant_id = $1 AND year_id = $2 AND label = $3`,
    [ctx.tenantId, year.id, label])).rows[0];
  if (!cls) throw new OrgError(404, 'NOT_FOUND', `There is no class called ${label} in ${year.name}.`);
  return { cls, year };
}
async function resolveSection(q, ctx, input) {
  const { cls, year } = await resolveClass(q, ctx, input);
  const name = C.text(input.section ?? input.name, { field: 'the section', min: 1, max: 8, pattern: SECTION_NAME });
  const section = (await q.query(`SELECT id, name, class_teacher_user_id FROM howdi_org.howdi_school_sections WHERE tenant_id = $1 AND class_id = $2 AND name = $3`,
    [ctx.tenantId, cls.id, name])).rows[0];
  if (!section) throw new OrgError(404, 'NOT_FOUND', `There is no section ${name} in ${cls.label}.`);
  return { section, cls, year };
}
async function resolveSubject(q, ctx, year, code) {
  const c = C.text(code, { field: 'the subject', min: 1, max: 16, pattern: SUBJECT_CODE });
  const row = (await q.query(`SELECT id, code, name FROM howdi_org.howdi_school_subjects WHERE tenant_id = $1 AND year_id = $2 AND code = $3`,
    [ctx.tenantId, year.id, c])).rows[0];
  if (!row) throw new OrgError(404, 'NOT_FOUND', `There is no subject ${c} in ${year.name}.`);
  return row;
}

// A staff member is named by their public @handle. The handle is resolved to an account only among this school's active members,
// so the route can never be used to look up or enumerate people who are not in this school. The resolver itself is supplied per
// request on the verified context (ctx.resolveHandle), never imported as global state.
async function memberId(q, ctx, handle) {
  const h = String(handle || '').trim().replace(/^@/, '').toLowerCase();
  if (!/^[a-z0-9._-]{2,40}$/.test(h)) throw new OrgError(400, 'INVALID_INPUT', 'Enter a @handle like @kavitha.');
  if (typeof ctx.resolveHandle !== 'function') throw new OrgError(503, 'NOT_CONFIGURED', 'Staff lookup is not available.');
  const id = await ctx.resolveHandle(h);
  const member = id && (await q.query(
    `SELECT 1 FROM howdi_org.howdi_org_memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`,
    [ctx.tenantId, String(id)])).rows[0];
  if (!member) throw new OrgError(404, 'NOT_A_MEMBER', `@${h} is not a member of this school.`);
  return String(id);
}

const audit = (q, ctx, action, subjectType, subjectRef, detail) => appendAudit(q, {
  tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType, subjectRef: String(subjectRef).slice(0, 64), detail,
});

const yearDto = (r) => ({ name: r.name, starts_on: iso(r.starts_on), ends_on: iso(r.ends_on), status: r.status });
// A DATE column arrives as a Date at local midnight. toISOString() would shift it a day in any timezone ahead of UTC
// (IST among them), so the day is read from the local parts instead.
const iso = (d) => { if (d == null) return null; if (!(d instanceof Date)) return String(d).slice(0, 10);
  const pad = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

module.exports = {
  listYears, createYear, activateYear, listClasses, createClass, createSection, setClassTeacher,
  listSubjects, createSubject, assignSubjectTeacher, overview, myClasses,
  resolveYear, resolveClass, resolveSection, resolveSubject, memberId, audit, iso,
};
