'use strict';
// Organisation OS — branches, departments, employee records, leave and attendance (migration 0007). Service layer only: every function takes a
// verified organisation context (resolveSpace), checks the capability itself, runs inside the tenant's row-level-security scope and writes an
// audit event for every change. Employees only ever reach their OWN leave and attendance; HR roles reach the organisation's.
// Payroll, payslips and any money movement are deliberately not here.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');

const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, field, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`); return t; };
const date = (v, field) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`);
  const [year, month, day] = v.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > days[month - 1]) throw new OrgError(400, 'INVALID_INPUT', `Check ${field}.`);
  return v;
};
const istDay = (now = Date.now()) => new Date(now + 330 * 60000).toISOString().slice(0, 10); // Asia/Kolkata calendar day
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });

// ---------------------------------------------------------------- branches and departments
async function listBranches(db, ctx) {
  need(ctx, 'structure.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, name, status FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 ORDER BY status, name`, [ctx.tenantId])).rows);
}
async function createBranch(db, ctx, input) {
  need(ctx, 'structure.manage');
  const code = text(String(input.code || '').toUpperCase(), 'the branch code', 1, 16); if (!/^[A-Z0-9_-]{1,16}$/.test(code)) throw new OrgError(400, 'INVALID_INPUT', 'Use letters, numbers, - or _ in the code.');
  const name = text(input.name, 'the branch name', 1, 80);
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_branches (tenant_id, code, name) VALUES ($1, $2, $3) ON CONFLICT (tenant_id, code) DO NOTHING RETURNING code, name, status`, [ctx.tenantId, code, name]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `A branch with code ${code} already exists.`);
    await audit(q, ctx, 'branch.created', 'branch', code);
    return r.rows[0];
  });
}
async function closeBranch(db, ctx, input) {
  need(ctx, 'structure.manage');
  const code = text(String(input.code || '').toUpperCase(), 'the branch code', 1, 16);
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`UPDATE howdi_org.howdi_org_branches SET status = 'closed' WHERE tenant_id = $1 AND code = $2 AND status = 'active' RETURNING code, name, status`, [ctx.tenantId, code]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'There is no open branch with that code.');
    await audit(q, ctx, 'branch.closed', 'branch', code);
    return r.rows[0];
  });
}
async function listDepartments(db, ctx) {
  need(ctx, 'structure.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT d.name, d.status, b.code AS branch FROM howdi_org.howdi_org_departments d LEFT JOIN howdi_org.howdi_org_branches b ON b.id = d.branch_id
     WHERE d.tenant_id = $1 ORDER BY d.status, d.name`, [ctx.tenantId])).rows);
}
async function createDepartment(db, ctx, input) {
  need(ctx, 'structure.manage');
  const name = text(input.name, 'the department name', 1, 80);
  return db.asTenant(ctx, async (q) => {
    let branchId = null;
    if (input.branch) {
      const b = (await q.query(`SELECT id FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.branch).toUpperCase()])).rows[0];
      if (!b) throw new OrgError(404, 'NOT_FOUND', 'There is no open branch with that code.');
      branchId = b.id;
    }
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_departments (tenant_id, branch_id, name) VALUES ($1, $2, $3) ON CONFLICT (tenant_id, name) DO NOTHING RETURNING name, status`, [ctx.tenantId, branchId, name]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', `A department called ${name} already exists.`);
    await audit(q, ctx, 'department.created', 'department', name);
    return r.rows[0];
  });
}

// ---------------------------------------------------------------- employees
async function listEmployees(db, ctx) {
  need(ctx, 'hr.view');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT e.user_id, e.job_title, e.joined_on, e.status, b.code AS branch, d.name AS department
     FROM howdi_org.howdi_org_employees e
     LEFT JOIN howdi_org.howdi_org_branches b ON b.id = e.branch_id LEFT JOIN howdi_org.howdi_org_departments d ON d.id = e.department_id
     WHERE e.tenant_id = $1 ORDER BY e.status, e.id`, [ctx.tenantId])).rows);
}
// An employee record can only be made for an ACTIVE member of this organisation: it never pulls anyone in.
async function addEmployee(db, ctx, input) {
  need(ctx, 'hr.manage');
  const title = text(input.title, 'the job title', 1, 80);
  return db.asTenant(ctx, async (q) => {
    const m = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`, [ctx.tenantId, String(input.userId)])).rows[0];
    if (!m) throw new OrgError(422, 'NOT_A_MEMBER', 'That person is not an active member of this organisation.');
    let branchId = null; let deptId = null;
    if (input.branch) { const b = (await q.query(`SELECT id FROM howdi_org.howdi_org_branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.branch).toUpperCase()])).rows[0]; if (!b) throw new OrgError(404, 'NOT_FOUND', 'There is no open branch with that code.'); branchId = b.id; }
    if (input.department) { const d = (await q.query(`SELECT id FROM howdi_org.howdi_org_departments WHERE tenant_id = $1 AND name = $2 AND status = 'active'`, [ctx.tenantId, String(input.department)])).rows[0]; if (!d) throw new OrgError(404, 'NOT_FOUND', 'There is no open department with that name.'); deptId = d.id; }
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_employees (tenant_id, user_id, job_title, branch_id, department_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (tenant_id, user_id) DO NOTHING RETURNING job_title, joined_on, status`, [ctx.tenantId, String(input.userId), title, branchId, deptId]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'This person already has an employee record.');
    await audit(q, ctx, 'employee.added', 'employee', 'record', { title });
    return r.rows[0];
  });
}
async function myEmployment(db, ctx) {
  need(ctx, 'self.work');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT e.job_title, e.joined_on, e.status, b.code AS branch, d.name AS department FROM howdi_org.howdi_org_employees e
     LEFT JOIN howdi_org.howdi_org_branches b ON b.id = e.branch_id LEFT JOIN howdi_org.howdi_org_departments d ON d.id = e.department_id
     WHERE e.tenant_id = $1 AND e.user_id = $2`, [ctx.tenantId, ctx.userId])).rows[0] || null);
}

// ---------------------------------------------------------------- leave
async function requestLeave(db, ctx, input) {
  need(ctx, 'self.work');
  const kind = ['casual', 'sick', 'unpaid', 'other'].includes(input.kind) ? input.kind : null; if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose a type of leave.');
  const from = date(input.starts_on, 'the first day'); const to = date(input.ends_on, 'the last day');
  if (to < from) throw new OrgError(400, 'INVALID_INPUT', 'The last day cannot be before the first day.');
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 60) throw new OrgError(400, 'INVALID_INPUT', 'Leave can be at most 61 days at a time.');
  const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 300) : '';
  return db.asTenant(ctx, async (q) => {
    const clash = (await q.query(`SELECT 1 FROM howdi_org.howdi_org_leave_requests WHERE tenant_id = $1 AND user_id = $2 AND status IN ('pending', 'approved') AND starts_on <= $4 AND ends_on >= $3 LIMIT 1`, [ctx.tenantId, ctx.userId, from, to])).rows[0];
    if (clash) throw new OrgError(409, 'OVERLAPS', 'You already have leave that overlaps these days.');
    const r = (await q.query(`INSERT INTO howdi_org.howdi_org_leave_requests (tenant_id, user_id, kind, starts_on, ends_on, reason) VALUES ($1, $2, $3, $4, $5, $6) RETURNING code, kind, starts_on, ends_on, status`, [ctx.tenantId, ctx.userId, kind, from, to, reason])).rows[0];
    await audit(q, ctx, 'leave.requested', 'leave', r.code, { kind });
    return r;
  });
}
async function cancelLeave(db, ctx, input) {
  need(ctx, 'self.work');
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`UPDATE howdi_org.howdi_org_leave_requests SET status = 'cancelled' WHERE tenant_id = $1 AND user_id = $2 AND code = $3 AND status = 'pending' RETURNING code, status`, [ctx.tenantId, ctx.userId, String(input.code || '')]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'There is no pending request of yours with that code.');
    await audit(q, ctx, 'leave.cancelled', 'leave', r.rows[0].code);
    return r.rows[0];
  });
}
async function listMyLeave(db, ctx) {
  need(ctx, 'self.work');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, kind, starts_on, ends_on, reason, status FROM howdi_org.howdi_org_leave_requests WHERE tenant_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 50`, [ctx.tenantId, ctx.userId])).rows);
}
async function listLeaveForReview(db, ctx) {
  need(ctx, 'hr.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, user_id, kind, starts_on, ends_on, reason, status FROM howdi_org.howdi_org_leave_requests WHERE tenant_id = $1 AND status <> 'cancelled' ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 100`, [ctx.tenantId])).rows);
}
async function decideLeave(db, ctx, input) {
  need(ctx, 'hr.manage');
  const decision = input.decision === 'approve' ? 'approved' : input.decision === 'decline' ? 'declined' : null; if (!decision) throw new OrgError(400, 'INVALID_INPUT', 'Approve or decline.');
  return db.asTenant(ctx, async (q) => {
    const l = (await q.query(`SELECT user_id, status FROM howdi_org.howdi_org_leave_requests WHERE tenant_id = $1 AND code = $2 FOR UPDATE`, [ctx.tenantId, String(input.code || '')])).rows[0];
    if (!l) throw new OrgError(404, 'NOT_FOUND', 'There is no leave request with that code.');
    if (String(l.user_id) === String(ctx.userId)) throw new OrgError(422, 'SELF_DECISION', 'You can’t decide your own leave.');
    if (l.status !== 'pending') throw new OrgError(422, 'ILLEGAL_TRANSITION', `This request is already ${l.status}.`);
    await q.query(`UPDATE howdi_org.howdi_org_leave_requests SET status = $2, decided_by_user_id = $3, decided_at = now() WHERE tenant_id = $1 AND code = $4`, [ctx.tenantId, decision, ctx.userId, String(input.code)]);
    await audit(q, ctx, decision === 'approved' ? 'leave.approved' : 'leave.declined', 'leave', input.code);
    return { code: String(input.code), status: decision };
  });
}

// ---------------------------------------------------------------- attendance (own punches; HR can read a day)
async function punch(db, ctx, input, now = Date.now()) {
  need(ctx, 'self.work');
  const dir = input.direction === 'out' ? 'out' : input.direction === 'in' ? 'in' : null; if (!dir) throw new OrgError(400, 'INVALID_INPUT', 'Punch in or out.');
  const day = istDay(now);
  return db.asTenant(ctx, async (q) => {
    if (dir === 'in') {
      const r = await q.query(`INSERT INTO howdi_org.howdi_org_attendance_punches (tenant_id, user_id, day, in_at) VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id, user_id, day) DO NOTHING RETURNING day, in_at, out_at`, [ctx.tenantId, ctx.userId, day, new Date(now).toISOString()]);
      if (!r.rows[0]) throw new OrgError(409, 'ALREADY_PUNCHED_IN', 'You already punched in today.');
      await audit(q, ctx, 'attendance.punched_in', 'attendance', day); return r.rows[0];
    }
    const r = await q.query(`UPDATE howdi_org.howdi_org_attendance_punches SET out_at = $4 WHERE tenant_id = $1 AND user_id = $2 AND day = $3 AND out_at IS NULL RETURNING day, in_at, out_at`, [ctx.tenantId, ctx.userId, day, new Date(now).toISOString()]);
    if (!r.rows[0]) throw new OrgError(409, 'NOT_PUNCHED_IN', 'Punch in first, or you already punched out today.');
    await audit(q, ctx, 'attendance.punched_out', 'attendance', day); return r.rows[0];
  });
}
async function listMyAttendance(db, ctx) {
  need(ctx, 'self.work');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT day, in_at, out_at FROM howdi_org.howdi_org_attendance_punches WHERE tenant_id = $1 AND user_id = $2 ORDER BY day DESC LIMIT 14`, [ctx.tenantId, ctx.userId])).rows);
}
async function listAttendanceDay(db, ctx, input) {
  need(ctx, 'hr.view');
  const day = input.day ? date(input.day, 'the day') : istDay();
  return { day, rows: await db.asTenant(ctx, async (q) => (await q.query(`SELECT user_id, in_at, out_at FROM howdi_org.howdi_org_attendance_punches WHERE tenant_id = $1 AND day = $2 ORDER BY in_at`, [ctx.tenantId, day])).rows) };
}

module.exports = { istDay, listBranches, createBranch, closeBranch, listDepartments, createDepartment, listEmployees, addEmployee, myEmployment,
  requestLeave, cancelLeave, listMyLeave, listLeaveForReview, decideLeave, punch, listMyAttendance, listAttendanceDay };
