'use strict';

// School student lifecycle transitions built on the existing student, section, membership and audit contracts.
// No schema is created here. Promotions/transfers use compare-and-set source sections; leaving ends only this
// tenant's active `student` membership so customer identity and unrelated organisation memberships survive.
const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const { OrgError } = require('../org/org-db.cjs');

const ACTIONS = Object.freeze(['promote', 'transfer', 'leave']);
const REASONS = Object.freeze(['year_completed', 'section_change', 'school_transfer', 'withdrawal', 'other']);

function createSchoolLifecycle({ db }) {
  async function transition(ctx, admissionNo, input = {}) {
    C.needSchool(ctx);
    C.need(ctx, 'admission.decide');
    C.need(ctx, 'school.structure');
    const admission = C.text(admissionNo, { field: 'the admission number', min: 1, max: 24, pattern: /^[A-Za-z0-9/-]+$/ });
    const action = C.oneOf(input.action, ACTIONS, 'the student lifecycle action');
    const reason = C.oneOf(input.reason_code, REASONS, 'the reason');
    const expectedSection = C.text(input.expected_section, { field: 'the current section confirmation', min: 3, max: 80 });

    return db.asTenant(ctx, async (q) => {
      const student = (await q.query(`SELECT st.id,st.admission_no,st.user_id,st.status,st.section_id,
          sec.name AS section_name,cl.label AS class_label,y.id AS year_id,y.name AS year_name,y.status AS year_status
        FROM howdi_org.howdi_school_students st
        LEFT JOIN howdi_org.howdi_school_sections sec ON sec.id=st.section_id AND sec.tenant_id=st.tenant_id
        LEFT JOIN howdi_org.howdi_school_classes cl ON cl.id=sec.class_id AND cl.tenant_id=st.tenant_id
        LEFT JOIN howdi_org.howdi_school_years y ON y.id=cl.year_id AND y.tenant_id=st.tenant_id
        WHERE st.tenant_id=$1 AND st.admission_no=$2 FOR UPDATE OF st`, [ctx.tenantId, admission])).rows[0];
      if (!student) throw new OrgError(404, 'STUDENT_NOT_FOUND', 'That student was not found in this school.');
      if (student.status !== 'active' || !student.section_id || !student.year_id) throw new OrgError(409, 'STUDENT_NOT_ACTIVE', 'Only an active enrolled student can change lifecycle state.');
      const currentSection = `${student.year_name}/${student.class_label}/${student.section_name}`;
      if (currentSection !== expectedSection) throw new OrgError(409, 'SOURCE_SECTION_CHANGED', 'The student is no longer in the confirmed section. Reload the record and try again.');

      let target = null;
      if (action !== 'leave') {
        const targetInput = {
          year: C.text(input.target_year, { field: 'the target academic year', min: 4, max: 20 }),
          class: C.text(input.target_class, { field: 'the target class', min: 1, max: 40 }),
          section: C.text(input.target_section, { field: 'the target section', min: 1, max: 8, pattern: /^[A-Z0-9]{1,8}$/ }),
        };
        target = await S.resolveSection(q, ctx, targetInput);
        if (String(target.section.id) === String(student.section_id)) throw new OrgError(409, 'NO_LIFECYCLE_CHANGE', 'Choose a different target section.');
        if (action === 'promote' && (String(target.year.id) === String(student.year_id) || target.year.status !== 'active' || student.year_status !== 'closed'))
          throw new OrgError(409, 'ACADEMIC_YEAR_NOT_READY', 'Promotion is available only from a closed year into the active school year.');
        if (action === 'transfer' && (String(target.year.id) !== String(student.year_id) || target.year.status !== 'active'))
          throw new OrgError(409, 'TRANSFER_SCOPE_INVALID', 'A section transfer must remain within the student’s active academic year.');
      }

      if (action === 'leave' && student.user_id != null) {
        const ended = await q.query(`UPDATE howdi_org.howdi_org_memberships m
          SET status='ended',ended_at=now()
          FROM howdi_org.howdi_org_role_bundles b
          WHERE m.tenant_id=$1 AND m.user_id=$2 AND m.bundle_id=b.id AND b.tenant_kind='school' AND b.code='student' AND m.status='active'
          RETURNING m.id`, [ctx.tenantId, student.user_id]);
        if (ended.rowCount !== 1) throw new OrgError(409, 'STUDENT_MEMBERSHIP_NOT_ACTIVE', 'The linked student membership is not active; no lifecycle change was made.');
      }

      const updated = action === 'leave'
        ? (await q.query(`UPDATE howdi_org.howdi_school_students SET status='left',left_at=now()
            WHERE tenant_id=$1 AND id=$2 AND status='active' AND section_id=$3
            RETURNING admission_no,status`, [ctx.tenantId, student.id, student.section_id])).rows[0]
        : (await q.query(`UPDATE howdi_org.howdi_school_students SET section_id=$4
            WHERE tenant_id=$1 AND id=$2 AND status='active' AND section_id=$3
            RETURNING admission_no,status`, [ctx.tenantId, student.id, student.section_id, target.section.id])).rows[0];
      if (!updated) throw new OrgError(409, 'LIFECYCLE_STATE_CHANGED', 'The student record changed during this request; reload before trying again.');

      const event = action === 'promote' ? 'school.student_promoted' : action === 'transfer' ? 'school.student_transferred' : 'school.student_left';
      const ref = C.studentRef(ctx, student.id);
      await S.audit(q, ctx, event, 'student', ref, {
        reason_code: reason,
        from: currentSection,
        to: target ? `${target.year.name}/${target.cls.label}/${target.section.name}` : 'left',
        school_membership_ended: action === 'leave' && student.user_id != null ? 'yes' : 'not_applicable',
      });
      return { student: { admission_no: updated.admission_no, status: updated.status,
        section: target ? { year: target.year.name, class: target.cls.label, name: target.section.name } : null }, action };
    });
  }

  return { transition };
}

module.exports = { createSchoolLifecycle, ACTIONS, REASONS };
