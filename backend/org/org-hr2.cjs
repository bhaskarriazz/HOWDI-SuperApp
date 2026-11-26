'use strict';
// Organisation OS — HR workflows (migration 0015): recruitment (requisitions, candidates, interviews, offers), onboarding, shift rosters, employee tasks, policies with
// acknowledgements, text documents with access scopes, performance reviews and exit requests. Reuses org-hr's employee records, memberships, permissions and audit.
// NO pay, salary, payslip, bank, tax or settlement exists here (payroll stays off). An accepted offer or a completed exit changes nothing about membership or pay.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');

const T = 'howdi_org.howdi_org_';
const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const opt = (v, f, max) => (v == null || v === '' ? null : text(String(v), f, 1, max));
const whole = (v, f, min, max) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN); if (!Number.isInteger(n) || n < min || n > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return n; };
const day = (v, f) => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return v; };
const hhmm = (v, f) => { if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return v; };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const setCode = async (q, ctx, table, id, prefix) => { const c = prefix + id; await q.query(`UPDATE ${T}${table} SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, id, c]); return c; };
const same = (a, b) => String(a) === String(b);
const NOTFOUND = (what) => new OrgError(404, 'NOT_FOUND', `There is no ${what} with that code.`);
const BAD = (m) => new OrgError(409, 'BAD_TRANSITION', m);
const row = async (q, ctx, table, code, what, lock) => { const r = (await q.query(`SELECT * FROM ${T}${table} WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(code || '').toUpperCase().slice(0, 16)])).rows[0]; if (!r) throw NOTFOUND(what); return r; };
async function activeEmployee(q, ctx, userId) {
  const e = (await q.query(`SELECT e.id FROM ${T}employees e JOIN ${T}memberships m ON m.tenant_id = e.tenant_id AND m.user_id = e.user_id AND m.status = 'active' WHERE e.tenant_id = $1 AND e.user_id = $2 AND e.status = 'active' LIMIT 1`, [ctx.tenantId, String(userId)])).rows[0];
  if (!e) throw new OrgError(409, 'NOT_AN_EMPLOYEE', 'That person is not an active employee of this organisation.'); return e;
}
const activeMember = async (q, ctx, userId) => { if (!(await q.query(`SELECT 1 FROM ${T}memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`, [ctx.tenantId, String(userId)])).rows[0]) throw new OrgError(409, 'NOT_A_MEMBER', 'That person is not an active member of this organisation.'); };

// ================================================================ recruitment
async function createRequisition(db, ctx, input) {
  need(ctx, 'hr.recruit'); const title = text(input.title, 'the title', 1, 80), n = whole(input.headcount == null ? 1 : input.headcount, 'the headcount', 1, 500), details = opt(input.details, 'the details', 1000) || '';
  return db.asTenant(ctx, async (q) => {
    let bid = null; if (input.branch) { const b = (await q.query(`SELECT id FROM ${T}branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.branch).toUpperCase()])).rows[0]; if (!b) throw new OrgError(404, 'NOT_FOUND', 'There is no open branch with that code.'); bid = b.id; }
    const r = await q.query(`INSERT INTO ${T}hr_requisitions (tenant_id, title, branch_id, headcount, details, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, title, bid, n, details, ctx.userId]);
    const code = await setCode(q, ctx, 'hr_requisitions', r.rows[0].id, 'RQ'); await audit(q, ctx, 'hr.requisition_created', 'requisition', code); return { code, title, headcount: n, status: 'draft' };
  });
}
async function listRequisitions(db, ctx) {
  need(ctx, 'hr.recruit', 'hr.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT r.code, r.title, r.headcount, r.status, b.code AS branch, (SELECT count(*)::int FROM ${T}hr_candidates c WHERE c.requisition_id = r.id) AS candidates FROM ${T}hr_requisitions r LEFT JOIN ${T}branches b ON b.id = r.branch_id WHERE r.tenant_id = $1 ORDER BY r.id DESC LIMIT 100`, [ctx.tenantId])).rows);
}
const RQ_NEXT = { draft: ['open', 'closed'], open: ['filled', 'closed'], filled: [], closed: [] };
async function setRequisitionStatus(db, ctx, input) {
  need(ctx, 'hr.recruit');
  return db.asTenant(ctx, async (q) => {
    const r = await row(q, ctx, 'hr_requisitions', input.code, 'requisition', true), to = String(input.status || '');
    if (!(RQ_NEXT[r.status] || []).includes(to)) throw BAD(`A ${r.status} requisition cannot become ${to}.`);
    await q.query(`UPDATE ${T}hr_requisitions SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.id, to]); await audit(q, ctx, 'hr.requisition_' + to, 'requisition', r.code); return { code: r.code, status: to };
  });
}
async function addCandidate(db, ctx, input) {
  need(ctx, 'hr.recruit'); const name = text(input.name, 'the name', 1, 100), ph = opt(input.phone, 'the phone', 20), em = opt(input.email, 'the email', 120), note = opt(input.note, 'the note', 500) || '';
  if (ph && !/^[0-9+ -]{6,20}$/.test(ph)) throw new OrgError(400, 'INVALID_INPUT', 'Check the phone.'); if (em && !/^[^@\s]+@[^@\s]+$/.test(em)) throw new OrgError(400, 'INVALID_INPUT', 'Check the email.');
  return db.asTenant(ctx, async (q) => {
    const rq = await row(q, ctx, 'hr_requisitions', input.requisition, 'requisition', true); if (rq.status !== 'open') throw BAD('Candidates can only be added to an open requisition.');
    const r = await q.query(`INSERT INTO ${T}hr_candidates (tenant_id, requisition_id, name, phone, email, note, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [ctx.tenantId, rq.id, name, ph, em, note, ctx.userId]);
    const code = await setCode(q, ctx, 'hr_candidates', r.rows[0].id, 'CN'); await audit(q, ctx, 'hr.candidate_added', 'candidate', code, { requisition: rq.code }); return { code, name, stage: 'applied' };
  });
}
async function listCandidates(db, ctx, input) {
  need(ctx, 'hr.recruit');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT c.code, c.name, c.phone, c.email, c.stage, c.note, r.code AS requisition, r.title FROM ${T}hr_candidates c JOIN ${T}hr_requisitions r ON r.id = c.requisition_id
    WHERE c.tenant_id = $1 AND ($2::text IS NULL OR r.code = $2) ORDER BY c.id DESC LIMIT 200`, [ctx.tenantId, input && input.requisition ? String(input.requisition).toUpperCase().slice(0, 16) : null])).rows);
}
const CN_NEXT = { applied: ['screening', 'rejected', 'withdrawn'], screening: ['interview', 'rejected', 'withdrawn'], interview: ['offer', 'rejected', 'withdrawn'], offer: ['rejected', 'withdrawn'], hired: [], rejected: [], withdrawn: [] };
async function moveCandidate(db, ctx, input) {
  need(ctx, 'hr.recruit');
  return db.asTenant(ctx, async (q) => {
    const c = await row(q, ctx, 'hr_candidates', input.code, 'candidate', true), to = String(input.stage || '');
    if (!(CN_NEXT[c.stage] || []).includes(to)) throw BAD(`A candidate who is ${c.stage} cannot move to ${to}. (Hiring happens when an offer is accepted.)`);
    await q.query(`UPDATE ${T}hr_candidates SET stage = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, c.id, to]);
    if (['rejected', 'withdrawn'].includes(to)) { await q.query(`UPDATE ${T}hr_interviews SET status = 'cancelled' WHERE tenant_id = $1 AND candidate_id = $2 AND status = 'scheduled'`, [ctx.tenantId, c.id]); await q.query(`UPDATE ${T}hr_offers SET status = 'withdrawn' WHERE tenant_id = $1 AND candidate_id = $2 AND status IN ('draft','sent')`, [ctx.tenantId, c.id]); }
    await audit(q, ctx, 'hr.candidate_' + to, 'candidate', c.code); return { code: c.code, stage: to };
  });
}
async function scheduleInterview(db, ctx, input) {
  need(ctx, 'hr.recruit'); const at = Date.parse(input.scheduled_at); if (!Number.isFinite(at) || !/[zZ]|[+-]\d{2}:?\d{2}$/.test(String(input.scheduled_at))) throw new OrgError(400, 'INVALID_INPUT', 'Check the time (include the time zone).'); if (at < Date.now()) throw new OrgError(400, 'INVALID_INPUT', 'The interview time is in the past.');
  const mode = ['in_person', 'phone', 'video'].includes(input.mode) ? input.mode : 'in_person';
  return db.asTenant(ctx, async (q) => {
    const c = await row(q, ctx, 'hr_candidates', input.candidate, 'candidate', true); if (!['screening', 'interview'].includes(c.stage)) throw BAD('Interviews can be scheduled once a candidate is in screening.');
    await activeMember(q, ctx, input.userId);
    if ((await q.query(`SELECT 1 FROM ${T}hr_interviews WHERE tenant_id = $1 AND interviewer_user_id = $2 AND status = 'scheduled' AND abs(extract(epoch FROM scheduled_at - $3::timestamptz)) < 3600 LIMIT 1`, [ctx.tenantId, String(input.userId), new Date(at)])).rows[0]) throw new OrgError(409, 'INTERVIEWER_BUSY', 'That interviewer has another interview within an hour.');
    const r = await q.query(`INSERT INTO ${T}hr_interviews (tenant_id, candidate_id, scheduled_at, mode, interviewer_user_id, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, c.id, new Date(at), mode, String(input.userId), ctx.userId]);
    const code = await setCode(q, ctx, 'hr_interviews', r.rows[0].id, 'IV'); if (c.stage === 'screening') await q.query(`UPDATE ${T}hr_candidates SET stage = 'interview' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, c.id]);
    await audit(q, ctx, 'hr.interview_scheduled', 'candidate', c.code, { interview: code }); return { code, candidate: c.code, scheduled_at: new Date(at).toISOString(), mode };
  });
}
async function listInterviews(db, ctx) {
  need(ctx, 'hr.recruit', 'self.work');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT i.code, c.code AS candidate, c.name, i.scheduled_at, i.mode, i.status, i.outcome, i.feedback, i.interviewer_user_id FROM ${T}hr_interviews i JOIN ${T}hr_candidates c ON c.id = i.candidate_id
    WHERE i.tenant_id = $1 AND ($2 OR i.interviewer_user_id = $3) ORDER BY i.scheduled_at DESC LIMIT 100`, [ctx.tenantId, ctx.can('hr.recruit'), String(ctx.userId)])).rows);
}
async function recordInterview(db, ctx, input) {
  need(ctx, 'hr.recruit', 'self.work'); const outcome = ['pass', 'fail', 'hold'].includes(input.outcome) ? input.outcome : null; if (!outcome) throw new OrgError(400, 'INVALID_INPUT', 'Choose pass, fail or hold.'); const fb = text(input.feedback, 'the feedback', 3, 1000);
  return db.asTenant(ctx, async (q) => {
    const i = await row(q, ctx, 'hr_interviews', input.code, 'interview', true); if (!ctx.can('hr.recruit') && !same(i.interviewer_user_id, ctx.userId)) throw NOTFOUND('interview'); if (i.status !== 'scheduled') throw BAD('That interview is not waiting for feedback.');
    await q.query(`UPDATE ${T}hr_interviews SET status = 'done', outcome = $3, feedback = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, i.id, outcome, fb]); await audit(q, ctx, 'hr.interview_recorded', 'interview', i.code, { outcome }); return { code: i.code, outcome };
  });
}
async function cancelInterview(db, ctx, input) {
  need(ctx, 'hr.recruit');
  return db.asTenant(ctx, async (q) => { const i = await row(q, ctx, 'hr_interviews', input.code, 'interview', true); if (i.status !== 'scheduled') throw BAD('Only a scheduled interview can be cancelled.'); await q.query(`UPDATE ${T}hr_interviews SET status = 'cancelled' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, i.id]); await audit(q, ctx, 'hr.interview_cancelled', 'interview', i.code); return { code: i.code, status: 'cancelled' }; });
}
async function createOffer(db, ctx, input) {
  need(ctx, 'hr.recruit'); const title = text(input.job_title, 'the job title', 1, 80), join = day(input.joining_on, 'the joining date'); if (join < istDay()) throw new OrgError(400, 'INVALID_INPUT', 'The joining date cannot be in the past.');
  return db.asTenant(ctx, async (q) => {
    const c = await row(q, ctx, 'hr_candidates', input.candidate, 'candidate', true); if (c.stage !== 'offer') throw BAD('Move the candidate to the offer stage first.');
    if ((await q.query(`SELECT 1 FROM ${T}hr_offers WHERE tenant_id = $1 AND candidate_id = $2 AND status IN ('draft','sent','accepted')`, [ctx.tenantId, c.id])).rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'This candidate already has a live offer.');
    const r = await q.query(`INSERT INTO ${T}hr_offers (tenant_id, candidate_id, job_title, joining_on, created_by_user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [ctx.tenantId, c.id, title, join, ctx.userId]);
    const code = await setCode(q, ctx, 'hr_offers', r.rows[0].id, 'OF'); await audit(q, ctx, 'hr.offer_created', 'candidate', c.code, { offer: code }); return { code, candidate: c.code, job_title: title, joining_on: join, status: 'draft', pay: 'not_recorded' };
  });
}
async function listOffers(db, ctx) {
  need(ctx, 'hr.recruit');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT o.code, o.job_title, o.joining_on::text AS joining_on, o.status, c.code AS candidate, c.name FROM ${T}hr_offers o JOIN ${T}hr_candidates c ON c.id = o.candidate_id WHERE o.tenant_id = $1 ORDER BY o.id DESC LIMIT 100`, [ctx.tenantId])).rows);
}
const OF_NEXT = { draft: ['sent', 'withdrawn'], sent: ['accepted', 'declined', 'withdrawn'], accepted: [], declined: [], withdrawn: [] };
async function setOfferStatus(db, ctx, input) {
  need(ctx, 'hr.recruit');
  return db.asTenant(ctx, async (q) => {
    const o = await row(q, ctx, 'hr_offers', input.code, 'offer', true), to = String(input.status || ''); if (!(OF_NEXT[o.status] || []).includes(to)) throw BAD(`A ${o.status} offer cannot become ${to}.`);
    await q.query(`UPDATE ${T}hr_offers SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, o.id, to]);
    if (to === 'accepted') await q.query(`UPDATE ${T}hr_candidates SET stage = 'hired' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, o.candidate_id]);
    if (to === 'declined') await q.query(`UPDATE ${T}hr_candidates SET stage = 'withdrawn' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, o.candidate_id]);
    await audit(q, ctx, 'hr.offer_' + to, 'offer', o.code); return { code: o.code, status: to };
  });
}
// ================================================================ onboarding, roster, tasks
const DEFAULT_CHECKLIST = ['Read the staff policies', 'Meet your manager', 'Confirm your work schedule', 'Learn the tools you will use', 'First-week check-in'];
async function startOnboarding(db, ctx, input) {
  need(ctx, 'hr.roster');
  return db.asTenant(ctx, async (q) => {
    await activeEmployee(q, ctx, input.userId); const due = input.due_on ? day(input.due_on, 'the due date') : null; let added = 0;
    for (const t of DEFAULT_CHECKLIST) added += (await q.query(`INSERT INTO ${T}hr_onboarding (tenant_id, user_id, title, due_on) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, [ctx.tenantId, String(input.userId), t, due])).rowCount;
    await audit(q, ctx, 'hr.onboarding_started', 'employee', 'checklist', { added }); return { added };
  });
}
async function addOnboardingItem(db, ctx, input) {
  need(ctx, 'hr.roster'); const t = text(input.title, 'the item', 1, 100);
  return db.asTenant(ctx, async (q) => { await activeEmployee(q, ctx, input.userId); const r = await q.query(`INSERT INTO ${T}hr_onboarding (tenant_id, user_id, title, due_on) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING title`, [ctx.tenantId, String(input.userId), t, input.due_on ? day(input.due_on, 'the due date') : null]); if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'That item is already on the list.'); await audit(q, ctx, 'hr.onboarding_item_added', 'employee', 'checklist'); return { title: t }; });
}
async function listOnboarding(db, ctx, input) {
  need(ctx, 'hr.view', 'self.work');
  return db.asTenant(ctx, async (q) => {
    const all = ctx.can('hr.view'), who = all && input && input.userId ? String(input.userId) : null;
    return (await q.query(`SELECT user_id AS employee_user_id, title, due_on::text AS due_on, done, done_at FROM ${T}hr_onboarding WHERE tenant_id = $1 AND ($2::text IS NULL AND ($3 OR user_id = $4::bigint) OR user_id = $2::bigint) ORDER BY user_id, id`, [ctx.tenantId, who, all, String(ctx.userId)])).rows;
  });
}
async function completeOnboardingItem(db, ctx, input) {
  need(ctx, 'hr.roster', 'self.work'); const t = text(input.title, 'the item', 1, 100);
  return db.asTenant(ctx, async (q) => {
    const uid = ctx.can('hr.roster') && input.userId ? String(input.userId) : String(ctx.userId);
    const r = await q.query(`UPDATE ${T}hr_onboarding SET done = true, done_at = now() WHERE tenant_id = $1 AND user_id = $2 AND title = $3 AND NOT done RETURNING title`, [ctx.tenantId, uid, t]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'There is no open checklist item with that title.'); await audit(q, ctx, 'hr.onboarding_item_done', 'employee', 'checklist'); return { title: t, done: true };
  });
}
async function createShift(db, ctx, input) {
  need(ctx, 'hr.roster'); const d = day(input.day, 'the day'), a = hhmm(input.starts_at, 'the start'), z = hhmm(input.ends_at, 'the end'); if (z <= a) throw new OrgError(400, 'INVALID_INPUT', 'A shift must end after it starts.'); if (d < istDay()) throw new OrgError(400, 'INVALID_INPUT', 'The day cannot be in the past.');
  return db.asTenant(ctx, async (q) => {
    const b = (await q.query(`SELECT id, code FROM ${T}branches WHERE tenant_id = $1 AND code = $2 AND status = 'active'`, [ctx.tenantId, String(input.branch || '').toUpperCase()])).rows[0]; if (!b) throw new OrgError(404, 'NOT_FOUND', 'There is no open branch with that code.');
    await activeEmployee(q, ctx, input.userId);
    await q.query(`SELECT pg_advisory_xact_lock($1, $2)`, [Number(ctx.tenantId) % 2147483647, Number(input.userId) % 2147483647]);
    if ((await q.query(`SELECT 1 FROM ${T}hr_shifts WHERE tenant_id = $1 AND user_id = $2 AND day = $3 AND status = 'scheduled' AND starts_at < $5::time AND ends_at > $4::time LIMIT 1`, [ctx.tenantId, String(input.userId), d, a, z])).rows[0]) throw new OrgError(409, 'SHIFT_OVERLAP', 'That person already has a shift that overlaps.');
    const r = await q.query(`INSERT INTO ${T}hr_shifts (tenant_id, branch_id, user_id, day, starts_at, ends_at, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [ctx.tenantId, b.id, String(input.userId), d, a, z, ctx.userId]);
    const code = await setCode(q, ctx, 'hr_shifts', r.rows[0].id, 'SH'); await audit(q, ctx, 'hr.shift_created', 'employee', code, { branch: b.code, day: d }); return { code, branch: b.code, day: d, starts_at: a, ends_at: z };
  });
}
async function cancelShift(db, ctx, input) {
  need(ctx, 'hr.roster');
  return db.asTenant(ctx, async (q) => { const s = await row(q, ctx, 'hr_shifts', input.code, 'shift', true); if (s.status !== 'scheduled') throw BAD('That shift is already cancelled.'); await q.query(`UPDATE ${T}hr_shifts SET status = 'cancelled' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id]); await audit(q, ctx, 'hr.shift_cancelled', 'employee', s.code); return { code: s.code, status: 'cancelled' }; });
}
const SHIFT_SQL = `SELECT s.code, b.code AS branch, s.user_id AS employee_user_id, s.day::text AS day, to_char(s.starts_at,'HH24:MI') AS starts_at, to_char(s.ends_at,'HH24:MI') AS ends_at FROM ${T}hr_shifts s JOIN ${T}branches b ON b.id = s.branch_id`;
async function listRoster(db, ctx, input) {
  need(ctx, 'hr.roster', 'hr.view'); const from = input && input.from ? day(input.from, 'the date') : istDay();
  return db.asTenant(ctx, async (q) => (await q.query(SHIFT_SQL + ` WHERE s.tenant_id = $1 AND s.status = 'scheduled' AND s.day >= $2::date AND ($3::text IS NULL OR b.code = $3) ORDER BY s.day, s.starts_at, s.id LIMIT 300`, [ctx.tenantId, from, input && input.branch ? String(input.branch).toUpperCase().slice(0, 16) : null])).rows);
}
async function myShifts(db, ctx) { need(ctx, 'self.work'); return db.asTenant(ctx, async (q) => (await q.query(SHIFT_SQL + ` WHERE s.tenant_id = $1 AND s.user_id = $2 AND s.status = 'scheduled' AND s.day >= $3::date ORDER BY s.day, s.starts_at LIMIT 100`, [ctx.tenantId, String(ctx.userId), istDay()])).rows); }
async function assignTask(db, ctx, input) {
  need(ctx, 'hr.roster'); const title = text(input.title, 'the title', 1, 100), details = opt(input.details, 'the details', 500) || '', due = input.due_on ? day(input.due_on, 'the due date') : null;
  return db.asTenant(ctx, async (q) => {
    await activeEmployee(q, ctx, input.userId);
    const r = await q.query(`INSERT INTO ${T}hr_tasks (tenant_id, title, details, assignee_user_id, due_on, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, title, details, String(input.userId), due, ctx.userId]);
    const code = await setCode(q, ctx, 'hr_tasks', r.rows[0].id, 'TK'); await audit(q, ctx, 'hr.task_assigned', 'employee', code); return { code, title, due_on: due, status: 'open' };
  });
}
const TASK_SQL = `SELECT code, title, details, due_on::text AS due_on, status, assignee_user_id FROM ${T}hr_tasks`;
async function listTasks(db, ctx) { need(ctx, 'hr.roster', 'hr.view'); return db.asTenant(ctx, async (q) => (await q.query(TASK_SQL + ` WHERE tenant_id = $1 ORDER BY (status = 'open') DESC, due_on NULLS LAST, id DESC LIMIT 200`, [ctx.tenantId])).rows); }
async function myTasks(db, ctx) { need(ctx, 'self.work'); return db.asTenant(ctx, async (q) => (await q.query(TASK_SQL + ` WHERE tenant_id = $1 AND assignee_user_id = $2 ORDER BY (status = 'open') DESC, due_on NULLS LAST, id DESC LIMIT 100`, [ctx.tenantId, String(ctx.userId)])).rows); }
async function finishTask(db, ctx, input) {
  need(ctx, 'hr.roster', 'self.work'); const cancel = input.cancel === true; if (cancel) need(ctx, 'hr.roster');
  return db.asTenant(ctx, async (q) => {
    const t = await row(q, ctx, 'hr_tasks', input.code, 'task', true); if (!ctx.can('hr.roster') && !same(t.assignee_user_id, ctx.userId)) throw NOTFOUND('task'); if (t.status !== 'open') throw BAD('That task is no longer open.');
    const to = cancel ? 'cancelled' : 'done'; await q.query(`UPDATE ${T}hr_tasks SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, t.id, to]); await audit(q, ctx, 'hr.task_' + to, 'employee', t.code); return { code: t.code, status: to };
  });
}
// ================================================================ policies and documents
async function publishPolicy(db, ctx, input) {
  need(ctx, 'hr.docs'); const title = text(input.title, 'the title', 1, 100), body = text(input.body, 'the policy text', 10, 5000);
  return db.asTenant(ctx, async (q) => { const r = await q.query(`INSERT INTO ${T}hr_policies (tenant_id, title, body, created_by_user_id) VALUES ($1,$2,$3,$4) RETURNING id`, [ctx.tenantId, title, body, ctx.userId]); const code = await setCode(q, ctx, 'hr_policies', r.rows[0].id, 'PL'); await audit(q, ctx, 'hr.policy_published', 'policy', code); return { code, title, version: 1 }; });
}
async function revisePolicy(db, ctx, input) {
  need(ctx, 'hr.docs'); const body = text(input.body, 'the policy text', 10, 5000);
  return db.asTenant(ctx, async (q) => { const p = await row(q, ctx, 'hr_policies', input.code, 'policy', true); if (p.status !== 'active') throw BAD('A retired policy cannot be revised.'); await q.query(`UPDATE ${T}hr_policies SET body = $3, version = version + 1 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, p.id, body]); await audit(q, ctx, 'hr.policy_revised', 'policy', p.code, { version: p.version + 1 }); return { code: p.code, version: p.version + 1 }; });
}
async function retirePolicy(db, ctx, input) {
  need(ctx, 'hr.docs');
  return db.asTenant(ctx, async (q) => { const p = await row(q, ctx, 'hr_policies', input.code, 'policy', true); if (p.status !== 'active') throw BAD('That policy is already retired.'); await q.query(`UPDATE ${T}hr_policies SET status = 'retired' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, p.id]); await audit(q, ctx, 'hr.policy_retired', 'policy', p.code); return { code: p.code, status: 'retired' }; });
}
async function listPolicies(db, ctx) {
  need(ctx, 'self.work', 'hr.view', 'hr.docs');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT p.code, p.title, p.body, p.version, p.status, EXISTS (SELECT 1 FROM ${T}hr_policy_acks a WHERE a.policy_id = p.id AND a.user_id = $2 AND a.version = p.version) AS acknowledged,
      CASE WHEN $3 THEN (SELECT count(*)::int FROM ${T}hr_policy_acks a WHERE a.policy_id = p.id AND a.version = p.version) END AS acknowledged_by
    FROM ${T}hr_policies p WHERE p.tenant_id = $1 AND (p.status = 'active' OR $3) ORDER BY p.status, p.id DESC LIMIT 100`, [ctx.tenantId, String(ctx.userId), ctx.can('hr.view') || ctx.can('hr.docs')])).rows);
}
async function acknowledgePolicy(db, ctx, input) {
  need(ctx, 'self.work');
  return db.asTenant(ctx, async (q) => {
    await activeEmployee(q, ctx, ctx.userId); const p = await row(q, ctx, 'hr_policies', input.code, 'policy', true); if (p.status !== 'active') throw BAD('That policy is retired.');
    const r = await q.query(`INSERT INTO ${T}hr_policy_acks (tenant_id, policy_id, user_id, version) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`, [ctx.tenantId, p.id, String(ctx.userId), p.version]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'You have already acknowledged this version.'); await audit(q, ctx, 'hr.policy_acknowledged', 'policy', p.code, { version: p.version }); return { code: p.code, version: p.version };
  });
}
async function policyAcks(db, ctx, input) {
  need(ctx, 'hr.view', 'hr.docs');
  return db.asTenant(ctx, async (q) => { const p = await row(q, ctx, 'hr_policies', input.code, 'policy');
    return (await q.query(`SELECT e.user_id AS employee_user_id, (a.id IS NOT NULL) AS acknowledged, a.acked_at FROM ${T}employees e LEFT JOIN ${T}hr_policy_acks a ON a.policy_id = $2 AND a.user_id = e.user_id AND a.version = $3 WHERE e.tenant_id = $1 AND e.status = 'active' ORDER BY e.id`, [ctx.tenantId, p.id, p.version])).rows; });
}
async function createDocument(db, ctx, input) {
  need(ctx, 'hr.docs'); const title = text(input.title, 'the title', 1, 100), body = text(input.body, 'the text', 1, 5000), cat = opt(input.category, 'the category', 30) || 'general', scope = ['company', 'personal', 'hr_only'].includes(input.scope) ? input.scope : null;
  if (!scope) throw new OrgError(400, 'INVALID_INPUT', 'Choose who can see this document.'); if (scope === 'personal' && !input.userId) throw new OrgError(400, 'INVALID_INPUT', 'A personal document needs the employee it is about.');
  return db.asTenant(ctx, async (q) => {
    if (scope === 'personal') await activeEmployee(q, ctx, input.userId);
    const id = (await q.query(`SELECT nextval('howdi_org.howdi_org_hr_documents_id_seq') AS id`)).rows[0].id, code = 'DC' + id; // documents are immutable once written, so the code is set at insert
    await q.query(`INSERT INTO ${T}hr_documents (id, tenant_id, code, title, category, body, scope, about_user_id, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [id, ctx.tenantId, code, title, cat, body, scope, scope === 'personal' ? String(input.userId) : null, ctx.userId]);
    await audit(q, ctx, 'hr.document_created', 'document', code, { scope }); return { code, title, scope };
  });
}
async function listDocuments(db, ctx) {
  need(ctx, 'self.work', 'hr.docs');
  // The target account id is used only by the owner/HR filter and is never a public document field.
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, title, category, scope, created_at FROM ${T}hr_documents WHERE tenant_id = $1 AND ($2 OR scope = 'company' OR (scope = 'personal' AND about_user_id = $3)) ORDER BY id DESC LIMIT 200`, [ctx.tenantId, ctx.can('hr.docs'), String(ctx.userId)])).rows);
}
async function viewDocument(db, ctx, input) {
  need(ctx, 'self.work', 'hr.docs');
  return db.asTenant(ctx, async (q) => {
    const d = await row(q, ctx, 'hr_documents', input.code, 'document'); const hr = ctx.can('hr.docs'), mine = d.scope === 'personal' && same(d.about_user_id, ctx.userId);
    if (!hr && !(d.scope === 'company' || mine)) throw NOTFOUND('document');
    if (d.scope !== 'company' && !mine) await audit(q, ctx, 'hr.document_viewed', 'document', d.code, { scope: d.scope });
    return { code: d.code, title: d.title, category: d.category, scope: d.scope, created_at: d.created_at, body: d.body };
  });
}
// ================================================================ performance and exit
const REVIEW_SQL = `SELECT code, subject_user_id, reviewer_user_id, period, status, rating, summary, employee_comment FROM ${T}hr_reviews`;
async function createReview(db, ctx, input) {
  need(ctx, 'hr.review'); const period = text(input.period, 'the period', 1, 30);
  return db.asTenant(ctx, async (q) => {
    if (same(input.userId, ctx.userId)) throw new OrgError(403, 'SELF_REVIEW', 'You cannot review yourself.'); await activeEmployee(q, ctx, input.userId);
    const r = await q.query(`INSERT INTO ${T}hr_reviews (tenant_id, subject_user_id, reviewer_user_id, period) VALUES ($1,$2,$3,$4) RETURNING id`, [ctx.tenantId, String(input.userId), String(ctx.userId), period]);
    const code = await setCode(q, ctx, 'hr_reviews', r.rows[0].id, 'PR'); await audit(q, ctx, 'hr.review_created', 'review', code); return { code, period, status: 'draft' };
  });
}
async function updateReview(db, ctx, input) {
  need(ctx, 'hr.review'); const summary = text(input.summary, 'the summary', 3, 2000), rating = input.rating == null || input.rating === '' ? null : whole(input.rating, 'the rating', 1, 5);
  return db.asTenant(ctx, async (q) => { const r = await row(q, ctx, 'hr_reviews', input.code, 'review', true); if (!same(r.reviewer_user_id, ctx.userId)) throw NOTFOUND('review'); if (r.status !== 'draft') throw BAD('Only a draft review can be edited.');
    await q.query(`UPDATE ${T}hr_reviews SET summary = $3, rating = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.id, summary, rating]); await audit(q, ctx, 'hr.review_updated', 'review', r.code); return { code: r.code, rating }; });
}
async function submitReview(db, ctx, input) {
  need(ctx, 'hr.review');
  return db.asTenant(ctx, async (q) => { const r = await row(q, ctx, 'hr_reviews', input.code, 'review', true); if (!same(r.reviewer_user_id, ctx.userId)) throw NOTFOUND('review'); if (r.status !== 'draft') throw BAD('Only a draft review can be submitted.'); if (!r.rating || !r.summary) throw new OrgError(409, 'INCOMPLETE', 'Add a rating and a summary first.');
    await q.query(`UPDATE ${T}hr_reviews SET status = 'submitted' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.id]); await audit(q, ctx, 'hr.review_submitted', 'review', r.code); return { code: r.code, status: 'submitted' }; });
}
async function acknowledgeReview(db, ctx, input) {
  need(ctx, 'self.work'); const comment = opt(input.comment, 'the comment', 1000);
  return db.asTenant(ctx, async (q) => { const r = await row(q, ctx, 'hr_reviews', input.code, 'review', true); if (!same(r.subject_user_id, ctx.userId)) throw NOTFOUND('review'); if (r.status !== 'submitted') throw BAD('There is nothing to acknowledge yet.');
    await q.query(`UPDATE ${T}hr_reviews SET status = 'acknowledged', employee_comment = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.id, comment]); await audit(q, ctx, 'hr.review_acknowledged', 'review', r.code); return { code: r.code, status: 'acknowledged' }; });
}
async function listReviews(db, ctx) {
  need(ctx, 'hr.review', 'self.work');
  return db.asTenant(ctx, async (q) => (await q.query(REVIEW_SQL + ` WHERE tenant_id = $1 AND ($2 OR (subject_user_id = $3 AND status <> 'draft') OR reviewer_user_id = $3) ORDER BY id DESC LIMIT 200`, [ctx.tenantId, ctx.can('hr.review'), String(ctx.userId)])).rows);
}
async function requestExit(db, ctx, input) {
  need(ctx, 'hr.review', 'self.work'); const last = day(input.last_day, 'the last day'), note = opt(input.note, 'the note', 500) || ''; const reason = ['resignation', 'end_of_term', 'dismissal', 'other'].includes(input.reason) ? input.reason : null; if (!reason) throw new OrgError(400, 'INVALID_INPUT', 'Choose a reason.');
  return db.asTenant(ctx, async (q) => {
    const uid = ctx.can('hr.review') && input.userId ? String(input.userId) : String(ctx.userId);
    if (!ctx.can('hr.review') && reason !== 'resignation') throw new OrgError(403, 'NOT_ALLOWED', 'You can only request your own resignation.');
    if (last < istDay()) throw new OrgError(400, 'INVALID_INPUT', 'The last day cannot be in the past.'); await activeEmployee(q, ctx, uid);
    let r; try { r = await q.query(`INSERT INTO ${T}hr_exits (tenant_id, user_id, last_day, reason, note, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, uid, last, reason, note, ctx.userId]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_EXISTS', 'There is already an open exit request for this person.'); throw e; }
    const code = await setCode(q, ctx, 'hr_exits', r.rows[0].id, 'EX'); await audit(q, ctx, 'hr.exit_requested', 'exit', code, { reason }); return { code, last_day: last, reason, status: 'requested', settlement: 'not_available' };
  });
}
const EXIT_SQL = `SELECT code, user_id AS employee_user_id, last_day::text AS last_day, reason, status, note FROM ${T}hr_exits`;
async function listExits(db, ctx) { need(ctx, 'hr.review', 'self.work'); return db.asTenant(ctx, async (q) => (await q.query(EXIT_SQL + ` WHERE tenant_id = $1 AND ($2 OR user_id = $3) ORDER BY id DESC LIMIT 100`, [ctx.tenantId, ctx.can('hr.review'), String(ctx.userId)])).rows); }
async function moveExit(db, ctx, input, from, to, action, guard) {
  need(ctx, 'hr.review');
  return db.asTenant(ctx, async (q) => {
    const x = await row(q, ctx, 'hr_exits', input.code, 'exit request', true); if (!from.includes(x.status)) throw BAD(`A ${x.status} exit request cannot do that.`); if (guard) await guard(q, x);
    await q.query(`UPDATE ${T}hr_exits SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, x.id, to]); await audit(q, ctx, action, 'exit', x.code);
    if (to === 'completed') await q.query(`UPDATE ${T}employees SET status = 'ended' WHERE tenant_id = $1 AND user_id = $2`, [ctx.tenantId, x.user_id]);
    return { code: x.code, status: to, settlement: 'not_available' };
  });
}
const approveExit = (db, ctx, i) => moveExit(db, ctx, i, ['requested'], 'approved', 'hr.exit_approved', async (q, x) => { if (same(x.user_id, ctx.userId)) throw new OrgError(403, 'SELF_APPROVAL', 'Someone else must approve your exit.'); });
const completeExit = (db, ctx, i) => moveExit(db, ctx, i, ['approved'], 'completed', 'hr.exit_completed', async (q, x) => {
  if (!(await q.query(`SELECT 1 FROM ${T}hr_exits WHERE id = $1 AND last_day <= $2::date`, [x.id, istDay()])).rows[0]) throw BAD('The last day has not arrived yet.');
});
const cancelExit = (db, ctx, i) => moveExit(db, ctx, i, ['requested', 'approved'], 'cancelled', 'hr.exit_cancelled');

const GET = { requisitions: 'listRequisitions', candidates: 'listCandidates', interviews: 'listInterviews', offers: 'listOffers', onboarding: 'listOnboarding', roster: 'listRoster', 'my-shifts': 'myShifts', tasks: 'listTasks', 'my-tasks': 'myTasks',
  policies: 'listPolicies', 'policy-acks': 'policyAcks', documents: 'listDocuments', document: 'viewDocument', reviews: 'listReviews', exits: 'listExits' };
const POST = { requisitions: 'createRequisition', 'requisitions/status': 'setRequisitionStatus', candidates: 'addCandidate', 'candidates/stage': 'moveCandidate', interviews: 'scheduleInterview', 'interviews/record': 'recordInterview', 'interviews/cancel': 'cancelInterview',
  offers: 'createOffer', 'offers/status': 'setOfferStatus', onboarding: 'startOnboarding', 'onboarding/item': 'addOnboardingItem', 'onboarding/done': 'completeOnboardingItem', shifts: 'createShift', 'shifts/cancel': 'cancelShift',
  tasks: 'assignTask', 'tasks/finish': 'finishTask', policies: 'publishPolicy', 'policies/revise': 'revisePolicy', 'policies/retire': 'retirePolicy', 'policies/ack': 'acknowledgePolicy', documents: 'createDocument',
  reviews: 'createReview', 'reviews/update': 'updateReview', 'reviews/submit': 'submitReview', 'reviews/ack': 'acknowledgeReview', exits: 'requestExit', 'exits/approve': 'approveExit', 'exits/complete': 'completeExit', 'exits/cancel': 'cancelExit' };
module.exports = { createRequisition, listRequisitions, setRequisitionStatus, addCandidate, listCandidates, moveCandidate, scheduleInterview, listInterviews, recordInterview, cancelInterview, createOffer, listOffers, setOfferStatus,
  startOnboarding, addOnboardingItem, listOnboarding, completeOnboardingItem, createShift, cancelShift, listRoster, myShifts, assignTask, listTasks, myTasks, finishTask, publishPolicy, revisePolicy, retirePolicy, listPolicies,
  acknowledgePolicy, policyAcks, createDocument, listDocuments, viewDocument, createReview, updateReview, submitReview, acknowledgeReview, listReviews, requestExit, listExits, approveExit, completeExit, cancelExit, GET, POST };
