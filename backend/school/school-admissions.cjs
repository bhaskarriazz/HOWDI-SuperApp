'use strict';
// School OS — admissions: an application recorded by the office, taken through a decision, and enrolled onto the roster.
//
//   submitted → under_review → interview → offered → accepted → enrolled
//                    │              │          │         └──────────────── withdrawn
//                    └─ waitlisted  └─ rejected└─ rejected / waitlisted
//
// Enrolling creates the roster record and the guardian link + one-time code exactly as a roster import does, so an admitted child
// goes through the same guardian-first activation as everyone else. The guardian's number is hashed on the way in, never stored.
// A public self-service application page is a separate, later step (see migration 0006 header).

const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const { OrgError } = C;

const TRANSITIONS = {
  submitted: ['under_review', 'withdrawn'],
  under_review: ['interview', 'offered', 'waitlisted', 'rejected', 'withdrawn'],
  interview: ['offered', 'waitlisted', 'rejected', 'withdrawn'],
  offered: ['accepted', 'withdrawn', 'rejected'],
  accepted: ['enrolled', 'withdrawn'],
  waitlisted: ['under_review', 'offered', 'rejected', 'withdrawn'],
  enrolled: [], rejected: [], withdrawn: [],
};
const DECIDE = new Set(['offered', 'accepted', 'rejected', 'waitlisted', 'enrolled']); // these need admission.decide; the rest admission.view + members.manage

async function createApplication(db, ctx, input) {
  C.need(ctx, 'admission.view');
  const applicant = C.text(input.applicant_name, { field: "the child's name", min: 2, max: 80 });
  const classLabel = C.text(input.class, { field: 'the class applied for', min: 1, max: 40 });
  const guardian = C.text(input.guardian_name, { field: "the guardian's name", min: 2, max: 80 });
  const relation = C.oneOf(input.guardian_relation || 'guardian', ['mother', 'father', 'guardian'], 'the relation');
  const phone = C.normalisePhone(input.guardian_contact);
  if (!phone) throw new OrgError(400, 'INVALID_CONTACT', "Enter the guardian's 10-digit mobile number.");
  const note = C.text(input.note, { field: 'the note', min: 0, max: 600, optional: true }) || '';
  return db.asTenant(ctx, async (q) => {
    const year = await S.resolveYear(q, ctx, input.year);
    const code = C.newCode('ADM');
    await q.query(
      `INSERT INTO howdi_org.howdi_school_admissions
         (tenant_id, public_code, year_id, applicant_name, class_label, guardian_name, guardian_relation, contact_hash, contact_hint, note, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [ctx.tenantId, code, year.id, applicant, classLabel, guardian, relation, C.contactHash(phone), `•••••${phone.slice(-2)}`, note, ctx.userId]);
    await S.audit(q, ctx, 'school.admission_recorded', 'admission', code, { year: year.name });
    return { code, year: year.name, applicant_name: applicant, class: classLabel, state: 'submitted' };
  });
}

async function listApplications(db, ctx, { state, cursor } = {}) {
  C.need(ctx, 'admission.view');
  const want = state ? C.oneOf(state, Object.keys(TRANSITIONS), 'the state') : null;
  return db.asTenant(ctx, async (q) => {
    const after = C.cursorAfter(cursor);
    const rows = (await q.query(
      `SELECT a.id, a.public_code, a.applicant_name, a.class_label, a.guardian_name, a.guardian_relation, a.contact_hint, a.note, a.state, a.created_at, a.updated_at,
              y.name AS year, st.admission_no
       FROM howdi_org.howdi_school_admissions a
       JOIN howdi_org.howdi_school_years y ON y.id = a.year_id
       LEFT JOIN howdi_org.howdi_school_students st ON st.id = a.enrolled_student_id
       WHERE a.tenant_id = $1 AND ($2::text IS NULL OR a.state = $2::text) AND ($3::bigint IS NULL OR a.id > $3::bigint)
       ORDER BY a.id LIMIT ${C.PAGE + 1}`, [ctx.tenantId, want, after])).rows;
    const p = C.page(rows);
    const counts = (await q.query(`SELECT state, count(*)::int n FROM howdi_org.howdi_school_admissions WHERE tenant_id = $1 GROUP BY state`, [ctx.tenantId])).rows;
    return { applications: p.items.map(dto), next_cursor: p.next, counts: Object.fromEntries(counts.map((c) => [c.state, c.n])) };
  });
}

// Moves an application one legal step. Enrolling needs an admission number and a section and creates the roster record.
async function decide(db, ctx, code, input) {
  const to = C.oneOf(input.to, Object.keys(TRANSITIONS), 'the next step');
  C.need(ctx, DECIDE.has(to) ? 'admission.decide' : 'admission.view');
  if (!C.isCode('ADM', code)) throw new OrgError(404, 'NOT_FOUND', 'That application was not found.');
  return db.asTenant(ctx, async (q) => {
    const a = (await q.query(
      `SELECT id, public_code, state, applicant_name, class_label, guardian_name, guardian_relation, encode(contact_hash, 'hex') AS contact_hash
       FROM howdi_org.howdi_school_admissions WHERE tenant_id = $1 AND public_code = $2 FOR UPDATE`, [ctx.tenantId, code])).rows[0];
    if (!a) throw new OrgError(404, 'NOT_FOUND', 'That application was not found.');
    if (!TRANSITIONS[a.state].includes(to)) throw new OrgError(409, 'ILLEGAL_TRANSITION', `An application that is ${human(a.state)} cannot become ${human(to)}.`);
    let enrolled = null;
    if (to === 'enrolled') {
      const admissionNo = C.text(input.admission_no, { field: 'the admission number', min: 1, max: 24, pattern: /^[A-Za-z0-9/-]{1,24}$/ });
      const { section, cls } = await S.resolveSection(q, ctx, { class: input.class || a.class_label, section: input.section });
      const st = (await q.query(
        `INSERT INTO howdi_org.howdi_school_students (tenant_id, admission_no, full_name, section_id, status)
         VALUES ($1, $2, $3, $4, 'roster') ON CONFLICT (tenant_id, admission_no) DO NOTHING RETURNING id, admission_no`,
        [ctx.tenantId, admissionNo, a.applicant_name, section.id])).rows[0];
      if (!st) throw new OrgError(409, 'ALREADY_EXISTS', `Admission number ${admissionNo} is already on the roster.`);
      const P = require('./school-people.cjs');
      const g = await P.addGuardianRow(q, ctx, st.id, { name: a.guardian_name, relation: a.guardian_relation, contactHashHex: a.contact_hash });
      await q.query(`UPDATE howdi_org.howdi_school_admissions SET enrolled_student_id = $2, class_label = $3 WHERE id = $1`, [a.id, st.id, cls.label]);
      enrolled = { admission_no: st.admission_no, class: cls.label, section: section.name, guardian: g.link.public_code, invite_code: g.inviteCode,
        note: 'The guardian’s one-time code is shown once. The student can activate only after the guardian confirms.' };
    }
    await q.query(`UPDATE howdi_org.howdi_school_admissions SET state = $2, decided_by_user_id = $3, updated_at = now() WHERE id = $1`, [a.id, to, ctx.userId]);
    await S.audit(q, ctx, 'school.admission_decided', 'admission', a.public_code, { from: a.state, to });
    return { code: a.public_code, state: to, ...(enrolled ? { enrolled } : {}) };
  });
}

const dto = (r) => ({ code: r.public_code, year: r.year, applicant_name: r.applicant_name, class: r.class_label, guardian_name: r.guardian_name,
  guardian_relation: r.guardian_relation, contact_hint: r.contact_hint, note: r.note, state: r.state, admission_no: r.admission_no || null,
  created_at: new Date(r.created_at).toISOString(), updated_at: new Date(r.updated_at).toISOString() });
const human = (s) => ({ submitted: 'new', under_review: 'under review', interview: 'at interview', offered: 'offered a place', accepted: 'accepted',
  enrolled: 'enrolled', waitlisted: 'on the waiting list', rejected: 'declined', withdrawn: 'withdrawn' }[s] || s);

module.exports = { createApplication, listApplications, decide, TRANSITIONS };
