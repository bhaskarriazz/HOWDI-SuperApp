'use strict';
// School OS — people: roster import, students, invitations, guardian links, consent, and the student and guardian portals.
//
// The rules this file exists to enforce (docs/school/SCHOOL-OS-PRD.md §3):
//   * the school never creates, edits or deletes a HOWDI account — only a membership and a roster record;
//   * nobody is given a password: an invitation is a one-time code, stored only as a SHA-256 hash, valid for 7 days, usable once;
//   * a STUDENT cannot be activated by the school alone — a guardian must have claimed the link first;
//   * a guardian sees only their own linked child, and only the scopes they consented to; consent is append-only history and can
//     be withdrawn at any time;
//   * a guardian's contact number is matched by hash and never stored in the clear.

const { appendAudit } = require('../org/org-audit.cjs');
const { joinByInvitation } = require('../org/org-join.cjs');
const C = require('./school-core.cjs');
const S = require('./school-structure.cjs');
const { OrgError } = C;

const INVITE_DAYS = 7;
const CONSENT_SCOPES = ['attendance', 'homework', 'marks', 'fees', 'messaging'];
const CONSENT_TEXT_VERSION = '2026-10-20'; // bump when the consent wording changes; every answer records the version it agreed to
const ADMISSION_NO = /^[A-Za-z0-9/-]{1,24}$/;

// ---------------------------------------------------------------- roster import
// A row is validated, not trusted: the school fixes or skips what does not pass, and only then applies the job.
function validateStudentRow(row, { sections, storedContact = false }) {
  const errors = [];
  const out = {};
  const put = (key, fn) => { try { out[key] = fn(); } catch (e) { errors.push({ field: key, message: e.message }); } };
  put('admission_no', () => C.text(row.admission_no, { field: 'the admission number', min: 1, max: 24, pattern: ADMISSION_NO }));
  put('full_name', () => C.text(row.full_name, { field: "the student's name", min: 2, max: 80 }));
  put('class', () => C.text(row.class, { field: 'the class', min: 1, max: 40 }));
  put('section', () => C.text(row.section, { field: 'the section', min: 1, max: 8, pattern: /^[A-Z0-9]{1,8}$/ }));
  put('guardian_name', () => C.text(row.guardian_name, { field: "the guardian's name", min: 2, max: 80 }));
  put('guardian_relation', () => C.oneOf(row.guardian_relation || 'guardian', ['mother', 'father', 'guardian'], 'the relation'));
  if (!storedContact) put('guardian_contact', () => {
    const p = C.normalisePhone(row.guardian_contact);
    if (!p) throw new OrgError(400, 'INVALID_CONTACT', "Enter the guardian's 10-digit mobile number.");
    return p;
  });
  if (out.class && out.section && !sections.has(`${out.class}/${out.section}`)) {
    errors.push({ field: 'section', message: `There is no section ${out.section} in ${out.class}.` });
  }
  return { data: out, errors };
}

function validateStaffRow(row, { storedContact = false } = {}) {
  const errors = [];
  const out = {};
  const put = (key, fn) => { try { out[key] = fn(); } catch (e) { errors.push({ field: key, message: e.message }); } };
  put('full_name', () => C.text(row.full_name, { field: 'the name', min: 2, max: 80 }));
  put('role', () => C.oneOf(row.role, ['principal', 'school_admin', 'hod', 'teacher', 'accountant'], 'the role'));
  if (!storedContact) put('contact', () => {
    const p = C.normalisePhone(row.contact);
    if (!p) throw new OrgError(400, 'INVALID_CONTACT', 'Enter a 10-digit mobile number.');
    return p;
  });
  return { data: out, errors };
}

async function createImport(db, ctx, input) {
  C.need(ctx, 'roster.import');
  const kind = C.oneOf(input.kind, ['staff', 'student'], 'the list type');
  const rows = Array.isArray(input.rows) ? input.rows : null;
  if (!rows || !rows.length) throw new OrgError(400, 'INVALID_INPUT', 'Send at least one row.');
  if (rows.length > 2000) throw new OrgError(413, 'TOO_MANY_ROWS', 'Send at most 2000 rows at a time.');
  return db.asTenant(ctx, async (q) => {
    const sections = kind === 'student' ? await sectionKeys(q, ctx) : new Map();
    const code = C.newCode(C.PREFIX.importJob);
    const job = (await q.query(
      `INSERT INTO howdi_org.howdi_school_import_jobs (tenant_id, public_code, kind, status, created_by_user_id)
       VALUES ($1, $2, $3, 'validated', $4) RETURNING id, public_code`,
      [ctx.tenantId, code, kind, ctx.userId])).rows[0];
    let ok = 0; let bad = 0;
    for (let i = 0; i < rows.length; i += 1) {
      const v = kind === 'student' ? validateStudentRow(rows[i] || {}, { sections: new Set(sections.keys()) }) : validateStaffRow(rows[i] || {});
      const clean = withoutContact(v.data, kind);
      if (v.errors.length) bad += 1; else ok += 1;
      await q.query(
        `INSERT INTO howdi_org.howdi_school_import_rows (tenant_id, job_id, row_no, data, errors, action)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6)`,
        [ctx.tenantId, job.id, i + 1, JSON.stringify(clean), JSON.stringify(v.errors), v.errors.length ? 'pending' : 'ok']);
    }
    await q.query(`UPDATE howdi_org.howdi_school_import_jobs SET counts = $2::jsonb WHERE id = $1`,
      [job.id, JSON.stringify({ total: rows.length, ready: ok, needs_fix: bad })]);
    await S.audit(q, ctx, 'school.import_created', 'import', job.public_code, { kind, rows: String(rows.length) });
    return { code: job.public_code, kind, status: 'validated', counts: { total: rows.length, ready: ok, needs_fix: bad } };
  });
}

const contactKey = (kind) => kind === 'student' ? 'guardian_contact' : 'contact';

// Keep only a private binding hash and a two-digit hint, even when another field has a validation error.
function withoutContact(data, kind) {
  const out = { ...data };
  const key = contactKey(kind);
  const phone = C.normalisePhone(out[key]);
  delete out[key];
  if (phone) {
    out[`${key}_hint`] = `•••••${phone.slice(-2)}`;
    out[`${key}_hash`] = C.contactHash(phone).toString('hex');
  }
  return out;
}

function publicImportData(data) {
  const out = { ...data };
  // Older staged rows can still contain clear contacts. GET must never return those or a binding hash.
  for (const key of ['guardian_contact', 'contact']) {
    delete out[key];
    delete out[`${key}_hash`];
  }
  return out;
}

async function getImport(db, ctx, code, { cursor } = {}) {
  C.need(ctx, 'roster.import');
  if (!C.isCode(C.PREFIX.importJob, code)) throw new OrgError(404, 'NOT_FOUND', 'That import was not found.');
  return db.asTenant(ctx, async (q) => {
    const job = await importJob(q, ctx, code);
    const after = C.cursorAfter(cursor);
    const rows = (await q.query(
      `SELECT row_no, data, errors, action FROM howdi_org.howdi_school_import_rows
       WHERE tenant_id = $1 AND job_id = $2 AND ($3::int IS NULL OR row_no > $3::int)
       ORDER BY row_no LIMIT ${C.PAGE + 1}`, [ctx.tenantId, job.id, after])).rows;
    const p = C.page(rows, 'row_no');
    return { code: job.public_code, kind: job.kind, status: job.status, counts: job.counts,
      rows: p.items.map((row) => ({ ...row, data: publicImportData(row.data) })), next_cursor: p.next };
  });
}

async function updateImportRow(db, ctx, code, rowNo, input) {
  C.need(ctx, 'roster.import');
  const no = C.wholeNumber(rowNo, { field: 'the row number', min: 1, max: 2000 });
  const action = input.action ? C.oneOf(input.action, ['ok', 'skip'], 'the action') : null;
  return db.asTenant(ctx, async (q) => {
    const job = await importJob(q, ctx, code);
    if (job.status !== 'validated') throw new OrgError(409, 'IMPORT_CLOSED', 'This import has already been applied or cancelled.');
    const current = (await q.query(`SELECT data, errors FROM howdi_org.howdi_school_import_rows WHERE tenant_id = $1 AND job_id = $2 AND row_no = $3`,
      [ctx.tenantId, job.id, no])).rows[0];
    if (!current) throw new OrgError(404, 'NOT_FOUND', `Row ${no} is not part of this import.`);
    const key = contactKey(job.kind);
    const storedData = withoutContact(current.data, job.kind);
    let data = storedData; let errors = current.errors;
    if (input.data && typeof input.data === 'object') {
      const storedContact = !Object.hasOwn(input.data, key) && /^[a-f0-9]{64}$/.test(storedData[`${key}_hash`] || '');
      const merged = { ...stripHints(storedData), ...input.data };
      const sections = job.kind === 'student' ? new Set((await sectionKeys(q, ctx)).keys()) : new Set();
      const v = job.kind === 'student' ? validateStudentRow(merged, { sections, storedContact }) : validateStaffRow(merged, { storedContact });
      data = withoutContact(v.data, job.kind);
      if (storedContact) {
        data[`${key}_hash`] = storedData[`${key}_hash`];
        data[`${key}_hint`] = storedData[`${key}_hint`];
      }
      errors = v.errors;
    }
    if (action === 'ok' && errors.length) throw new OrgError(409, 'ROW_NEEDS_FIX', 'Fix the row validation errors before marking it ready.');
    const finalAction = action || (errors.length ? 'pending' : 'ok');
    await q.query(`UPDATE howdi_org.howdi_school_import_rows SET data = $4::jsonb, errors = $5::jsonb, action = $6
                   WHERE tenant_id = $1 AND job_id = $2 AND row_no = $3`,
      [ctx.tenantId, job.id, no, JSON.stringify(data), JSON.stringify(errors), finalAction]);
    await refreshCounts(q, ctx, job.id);
    await S.audit(q, ctx, 'school.import_row_updated', 'import', job.public_code, { row: String(no), action: finalAction });
    return { code: job.public_code, row_no: no, data: publicImportData(data), errors, action: finalAction };
  });
}

// Applying creates roster records and invitations. It creates no accounts and no passwords, and it returns every one-time code
// exactly once, in this response, for the school to hand over in person or in the app. The codes are not stored or logged.
async function applyImport(db, ctx, code) {
  C.need(ctx, 'roster.import');
  return db.asTenant(ctx, async (q) => {
    const job = await importJob(q, ctx, code);
    if (job.status !== 'validated') throw new OrgError(409, 'IMPORT_CLOSED', 'This import has already been applied or cancelled.');
    const rows = (await q.query(
      `SELECT row_no, data FROM howdi_org.howdi_school_import_rows WHERE tenant_id = $1 AND job_id = $2 AND action = 'ok' ORDER BY row_no`,
      [ctx.tenantId, job.id])).rows;
    if (!rows.length) throw new OrgError(409, 'NOTHING_TO_APPLY', 'No row is ready yet. Fix or skip the rows that need attention.');
    const sections = await sectionKeys(q, ctx);
    const created = []; const skipped = [];
    for (const r of rows) {
      const d = r.data;
      if (job.kind === 'student') {
        const sectionId = sections.get(`${d.class}/${d.section}`);
        if (!sectionId) { skipped.push({ row_no: r.row_no, reason: `There is no section ${d.section} in ${d.class}.` }); continue; }
        const st = (await q.query(
          `INSERT INTO howdi_org.howdi_school_students (tenant_id, admission_no, full_name, section_id, status)
           VALUES ($1, $2, $3, $4, 'roster') ON CONFLICT (tenant_id, admission_no) DO NOTHING RETURNING id, admission_no`,
          [ctx.tenantId, d.admission_no, d.full_name, sectionId])).rows[0];
        if (!st) { skipped.push({ row_no: r.row_no, reason: `Admission number ${d.admission_no} is already on the roster.` }); continue; }
        const g = await addGuardianRow(q, ctx, st.id, { name: d.guardian_name, relation: d.guardian_relation, contactHashHex: d.guardian_contact_hash });
        created.push({ row_no: r.row_no, admission_no: st.admission_no, guardian: g.link.public_code, invite_code: g.inviteCode, invite_for: d.guardian_name });
      } else {
        const inv = await createInvite(q, ctx, { kind: 'staff', displayName: d.full_name, roleBundle: d.role, contactHashHex: d.contact_hash });
        created.push({ row_no: r.row_no, name: d.full_name, role: d.role, invite: inv.public_code, invite_code: inv.code });
      }
    }
    await q.query(`UPDATE howdi_org.howdi_school_import_jobs SET status = 'applied', applied_at = now(), counts = $2::jsonb WHERE id = $1`,
      [job.id, JSON.stringify({ ...job.counts, applied: created.length, skipped: skipped.length })]);
    await S.audit(q, ctx, 'school.import_applied', 'import', job.public_code, { kind: job.kind, applied: String(created.length) });
    return {
      code: job.public_code, kind: job.kind, status: 'applied', created, skipped,
      note: 'Each invitation code is shown once, here. Hand it over in person or in the app — HOWDI cannot show it again, and no password is ever issued.',
    };
  });
}

// Deleting an import removes the uploaded personal details (names, hashed contacts) once the school no longer needs them.
async function purgeImport(db, ctx, code) {
  C.need(ctx, 'roster.import');
  return db.asTenant(ctx, async (q) => {
    const job = await importJob(q, ctx, code);
    await q.query(`DELETE FROM howdi_org.howdi_school_import_rows WHERE tenant_id = $1 AND job_id = $2`, [ctx.tenantId, job.id]);
    await q.query(`DELETE FROM howdi_org.howdi_school_import_jobs WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, job.id]);
    await S.audit(q, ctx, 'school.import_purged', 'import', job.public_code, {});
    return { code: job.public_code, purged: true };
  });
}

// ---------------------------------------------------------------- students
async function listStudents(db, ctx, { section, class: cls, year, cursor, status } = {}) {
  C.need(ctx, 'members.view');
  const wantStatus = status ? C.oneOf(status, ['roster', 'invited', 'active', 'left'], 'the status') : null;
  return db.asTenant(ctx, async (q) => {
    let sectionId = null;
    if (section) { const r = await S.resolveSection(q, ctx, { year, class: cls, section }); sectionId = r.section.id; }
    const after = C.cursorAfter(cursor);
    const rows = (await q.query(
      `SELECT s.id, s.admission_no, s.full_name, s.status, c.label AS class, sec.name AS section
       FROM howdi_org.howdi_school_students s
       LEFT JOIN howdi_org.howdi_school_sections sec ON sec.id = s.section_id
       LEFT JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       WHERE s.tenant_id = $1 AND ($2::bigint IS NULL OR s.id > $2::bigint)
         AND ($3::bigint IS NULL OR s.section_id = $3::bigint)
         AND ($4::text IS NULL OR s.status = $4::text)
       ORDER BY s.id LIMIT ${C.PAGE + 1}`, [ctx.tenantId, after, sectionId, wantStatus])).rows;
    const p = C.page(rows);
    return { students: p.items.map(studentDto), next_cursor: p.next };
  });
}

async function getStudent(db, ctx, admissionNo) {
  C.need(ctx, 'members.view');
  return db.asTenant(ctx, async (q) => {
    const st = await studentByAdmission(q, ctx, admissionNo);
    const guardians = (await q.query(
      `SELECT public_code, guardian_name, relation, status, activated_at FROM howdi_org.howdi_school_guardian_links
       WHERE tenant_id = $1 AND student_id = $2 ORDER BY id`, [ctx.tenantId, st.id])).rows;
    return {
      ...studentDto(st),
      guardians: guardians.map((g) => ({ code: g.public_code, name: g.guardian_name, relation: g.relation, status: g.status })),
    };
  });
}

// The student's own one-time code. Issuing it is safe at any time: the claim itself refuses until a guardian has confirmed.
async function inviteStudent(db, ctx, admissionNo, input = {}) {
  C.need(ctx, 'roster.import');
  return db.asTenant(ctx, async (q) => {
    const st = await studentByAdmission(q, ctx, admissionNo);
    if (st.status === 'active') throw new OrgError(409, 'ALREADY_ACTIVE', `${st.admission_no} has already activated their account.`);
    if (st.status === 'left') throw new OrgError(409, 'STUDENT_LEFT', `${st.admission_no} has left the school.`);
    await q.query(`UPDATE howdi_org.howdi_school_invites SET status = 'revoked' WHERE tenant_id = $1 AND student_id = $2 AND kind = 'student' AND status = 'sent'`,
      [ctx.tenantId, st.id]);
    const contactHashHex = input && input.contact ? C.contactHash(input.contact).toString('hex') : null;
    const inv = await createInvite(q, ctx, { kind: 'student', displayName: st.full_name, studentId: st.id, contactHashHex });
    if (st.status !== 'invited') await q.query(`UPDATE howdi_org.howdi_school_students SET status = 'invited' WHERE id = $1`, [st.id]);
    await S.audit(q, ctx, 'school.student_invited', 'student', C.studentRef(ctx, st.id), {});
    return {
      student: st.admission_no, invite: inv.public_code, invite_code: inv.code,
      contact_bound: !!contactHashHex,
      note: contactHashHex ? 'This code is shown once. A parent or guardian must have confirmed their link before the student can use it, and the student must confirm the mobile number on this invitation.'
        : 'This code cannot be used yet: add the student\'s mobile number to the invitation (send contact) — a code on its own never joins anyone.',
    };
  });
}

// ---------------------------------------------------------------- guardians and consent
async function addGuardian(db, ctx, admissionNo, input) {
  C.need(ctx, 'guardian.link');
  const name = C.text(input.name, { field: "the guardian's name", min: 2, max: 80 });
  const relation = C.oneOf(input.relation || 'guardian', ['mother', 'father', 'guardian'], 'the relation');
  const hash = C.contactHash(input.contact);
  return db.asTenant(ctx, async (q) => {
    const st = await studentByAdmission(q, ctx, admissionNo);
    const g = await addGuardianRow(q, ctx, st.id, { name, relation, contactHashHex: hash.toString('hex') });
    return {
      student: st.admission_no, guardian: { code: g.link.public_code, name, relation, status: 'proposed' },
      invite_code: g.inviteCode,
      note: 'This code is shown once. The guardian signs in with their own number and claims it; only then can the student be activated.',
    };
  });
}

async function revokeGuardianLink(db, ctx, code) {
  C.need(ctx, 'guardian.link');
  if (!C.isCode(C.PREFIX.guardianLink, code)) throw new OrgError(404, 'NOT_FOUND', 'That guardian link was not found.');
  return db.asTenant(ctx, async (q) => {
    const link = (await q.query(`SELECT id, public_code, status FROM howdi_org.howdi_school_guardian_links WHERE tenant_id = $1 AND public_code = $2`,
      [ctx.tenantId, code])).rows[0];
    if (!link) throw new OrgError(404, 'NOT_FOUND', 'That guardian link was not found.');
    if (link.status === 'withdrawn') return { code: link.public_code, status: 'withdrawn', changed: false };
    await q.query(`UPDATE howdi_org.howdi_school_guardian_links SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1`, [link.id]);
    await q.query(`UPDATE howdi_org.howdi_school_invites SET status = 'revoked' WHERE tenant_id = $1 AND link_id = $2 AND status = 'sent'`,
      [ctx.tenantId, link.id]);
    await S.audit(q, ctx, 'school.guardian_link_ended', 'guardian_link', link.public_code, { by: 'school' });
    return { code: link.public_code, status: 'withdrawn', changed: true };
  });
}

// The guardian's own decision, per scope. Append-only: the newest row for a scope is the answer that counts.
async function setConsent(db, ctx, code, input) {
  C.need(ctx, 'child.view');
  if (!C.isCode(C.PREFIX.guardianLink, code)) throw new OrgError(404, 'NOT_FOUND', 'That link was not found.');
  const scope = C.oneOf(input.scope, CONSENT_SCOPES, 'the scope');
  if (typeof input.granted !== 'boolean') throw new OrgError(400, 'INVALID_INPUT', 'Say yes or no to this permission.');
  return db.asTenant(ctx, async (q) => {
    const link = (await q.query(
      `SELECT id, public_code, status FROM howdi_org.howdi_school_guardian_links
       WHERE tenant_id = $1 AND public_code = $2 AND guardian_user_id = $3`, [ctx.tenantId, code, ctx.userId])).rows[0];
    if (!link) throw new OrgError(404, 'NOT_FOUND', 'That link was not found.');
    if (link.status !== 'active') throw new OrgError(409, 'LINK_NOT_ACTIVE', 'This link is not active.');
    await q.query(
      `INSERT INTO howdi_org.howdi_school_consents (tenant_id, link_id, scope, granted, text_version, method, decided_by_user_id)
       VALUES ($1, $2, $3, $4, $5, 'in_app', $6)`,
      [ctx.tenantId, link.id, scope, input.granted, CONSENT_TEXT_VERSION, ctx.userId]);
    await S.audit(q, ctx, 'school.consent_recorded', 'guardian_link', link.public_code, { scope, granted: input.granted ? 'yes' : 'no' });
    return { link: link.public_code, scope, granted: input.granted, recorded_at: new Date().toISOString() };
  });
}

// ---------------------------------------------------------------- invitations: preview and claim (the person is not a member yet)
// Both run in the signed-in person's own scope and set one extra per-transaction value — the hash of the code they typed — which the
// policy howdi_school_invites_claim_select matches. Without the code nothing is visible, so invitations cannot be listed or guessed.
async function previewInvite(db, userId, code) {
  const hash = C.inviteHash(code);
  return db.asUser(userId, async (q) => {
    const inv = await inviteByHash(q, hash);
    if (!inv) throw new OrgError(404, 'INVITE_NOT_VALID', 'This code is not valid any more. Ask the school for a new one.');
    const tenant = (await q.query(`SELECT display_name, public_code, kind, status FROM howdi_org.howdi_org_tenants WHERE id = $1`, [inv.tenant_id])).rows[0];
    return {
      kind: inv.kind,
      for_name: inv.display_name,
      role: inv.role_bundle,
      school: tenant ? { code: tenant.public_code, name: tenant.display_name } : null,
      expires_at: new Date(inv.expires_at).toISOString(),
    };
  });
}

async function claimInvite(db, userId, code, input = {}, deps = {}) {
  const hash = C.inviteHash(code);
  return db.asUser(userId, async (q) => {
    const inv = await inviteByHash(q, hash);
    if (!inv) throw new OrgError(404, 'INVITE_NOT_VALID', 'This code is not valid any more. Ask the school for a new one.');
    await proveRecipient(inv, userId, input, deps);
    await q.setScope('tenant', { tenantId: inv.tenant_id, userId });
    const tctx = { tenantId: String(inv.tenant_id), userId: String(userId) };

    if (inv.kind === 'staff') {
      await addMembershipDirect(q, tctx, userId, inv.role_bundle);
      await close(q, tctx, inv, userId, 'school.staff_joined', 'membership', inv.role_bundle, { role: inv.role_bundle });
      return { joined: true, as: inv.role_bundle };
    }

    if (inv.kind === 'guardian') {
      const link = (await q.query(`SELECT id, public_code, student_id, status FROM howdi_org.howdi_school_guardian_links WHERE tenant_id = $1 AND id = $2`,
        [tctx.tenantId, inv.link_id])).rows[0];
      if (!link || link.status === 'withdrawn' || link.status === 'rejected') throw new OrgError(409, 'LINK_NOT_AVAILABLE', 'This link is no longer available. Ask the school.');
      if (link.status !== 'active') {
        await q.query(`UPDATE howdi_org.howdi_school_guardian_links
                       SET guardian_user_id = $2, status = 'active', verified_method = 'invite_otp', activated_at = now() WHERE id = $1`,
          [link.id, String(userId)]);
      }
      await addMembershipDirect(q, tctx, userId, 'guardian');
      const scopes = Array.isArray(input.scopes) ? input.scopes.filter((s) => CONSENT_SCOPES.includes(String(s))) : [];
      for (const scope of CONSENT_SCOPES) {
        await q.query(
          `INSERT INTO howdi_org.howdi_school_consents (tenant_id, link_id, scope, granted, text_version, method, decided_by_user_id)
           VALUES ($1, $2, $3, $4, $5, 'invite_otp', $6)`,
          [tctx.tenantId, link.id, scope, scopes.includes(scope), CONSENT_TEXT_VERSION, String(userId)]);
      }
      await close(q, tctx, inv, userId, 'school.guardian_link_activated', 'guardian_link', link.public_code, { scopes: String(scopes.length) });
      return { joined: true, as: 'guardian', link: link.public_code, consented: scopes };
    }

    // student: only after a guardian has claimed their link for this student
    const st = (await q.query(`SELECT id, admission_no, status FROM howdi_org.howdi_school_students WHERE tenant_id = $1 AND id = $2`,
      [tctx.tenantId, inv.student_id])).rows[0];
    if (!st) throw new OrgError(404, 'NOT_FOUND', 'This student record no longer exists.');
    const guardian = (await q.query(
      `SELECT 1 FROM howdi_org.howdi_school_guardian_links WHERE tenant_id = $1 AND student_id = $2 AND status = 'active' LIMIT 1`,
      [tctx.tenantId, st.id])).rows[0];
    if (!guardian) throw new OrgError(409, 'GUARDIAN_REQUIRED', 'A parent or guardian has to confirm first. The school can tell you who was invited.');
    if (st.status !== 'active') {
      await q.query(`UPDATE howdi_org.howdi_school_students SET user_id = $2, status = 'active', activated_at = now() WHERE id = $1`,
        [st.id, String(userId)]);
    }
    await addMembershipDirect(q, tctx, userId, 'student');
    await close(q, tctx, inv, userId, 'school.student_activated', 'student', C.studentRef(tctx, st.id), {});
    return { joined: true, as: 'student' };
  });
}

// The invitation code alone never joins anyone. The person claiming has to be the person the invitation was made for: the mobile number
// on the invitation must be the one on THIS account, and they must prove they hold it right now with a fresh code sent to it.
// Invitations that carry no number (issued before this rule, or without one) are refused until the school adds it. Fail closed:
// when the verification service is not wired, nothing can be claimed.
async function proveRecipient(inv, userId, input, deps) {
  if (!inv.contact_hash) throw new OrgError(409, 'INVITE_NEEDS_CONTACT', 'This invitation has no mobile number on it yet. Ask the school to add yours and send a new code.');
  if (typeof deps.myContacts !== 'function' || !deps.contact || typeof deps.contact.verify !== 'function') throw new OrgError(503, 'CONTACT_VERIFICATION_UNAVAILABLE', 'Phone verification is not available right now.');
  const mine = await deps.myContacts(userId);
  let ok = false;
  try { ok = !!(mine && mine.phone) && C.contactHash(mine.phone).equals(inv.contact_hash); } catch { ok = false; }
  if (!ok) throw new OrgError(403, 'CONTACT_MISMATCH', 'This invitation was made for a different mobile number. Sign in with the account that has it, or ask the school to send a new one.');
  const proof = String(input && input.contact_code !== undefined && input.contact_code !== null ? input.contact_code : '').replace(/\D/g, '');
  if (!proof) throw new OrgError(401, 'CONTACT_CODE_REQUIRED', 'Enter the code we send to your mobile number to confirm it is you.');
  const r = await deps.contact.verify(userId, proof);
  if (r !== true) throw new OrgError(r && r.status === 429 ? 429 : 401, r && r.status === 429 ? 'CONTACT_CODE_RETRY_LATER' : 'CONTACT_CODE_INVALID', r && r.status === 429 ? 'Too many attempts. Try again later.' : "That code didn't work. Check it, or request a new one.");
}

// ---------------------------------------------------------------- portals
// A guardian sees their own children and only the scopes they consented to.
async function myChildren(db, ctx) {
  C.need(ctx, 'child.view');
  return db.asTenant(ctx, async (q) => {
    const links = (await q.query(
      `SELECT g.id, g.public_code, g.relation, s.id AS student_id, s.admission_no, s.full_name, s.status,
              c.label AS class, sec.name AS section
       FROM howdi_org.howdi_school_guardian_links g
       JOIN howdi_org.howdi_school_students s ON s.id = g.student_id
       LEFT JOIN howdi_org.howdi_school_sections sec ON sec.id = s.section_id
       LEFT JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       WHERE g.tenant_id = $1 AND g.guardian_user_id = $2 AND g.status = 'active' ORDER BY s.full_name`,
      [ctx.tenantId, ctx.userId])).rows;
    const out = [];
    for (const l of links) {
      out.push({
        link: l.public_code, relation: l.relation, admission_no: l.admission_no, name: l.full_name,
        class: l.class, section: l.section, status: l.status, consent: await consentOf(q, ctx, l.id),
      });
    }
    return { children: out, consent_text_version: CONSENT_TEXT_VERSION, scopes: CONSENT_SCOPES };
  });
}

async function consentOf(q, ctx, linkId) {
  const rows = (await q.query(
    `SELECT DISTINCT ON (scope) scope, granted FROM howdi_org.howdi_school_consents
     WHERE tenant_id = $1 AND link_id = $2 ORDER BY scope, decided_at DESC, id DESC`, [ctx.tenantId, linkId])).rows;
  const out = {};
  for (const s of CONSENT_SCOPES) out[s] = false;
  for (const r of rows) out[r.scope] = r.granted;
  return out;
}

// The signed-in student's own record. `self.view` only ever reaches their own row.
async function mySchool(db, ctx) {
  C.need(ctx, 'self.view');
  return db.asTenant(ctx, async (q) => {
    const st = (await q.query(
      `SELECT s.id, s.admission_no, s.full_name, s.status, sec.id AS section_id, sec.name AS section, c.label AS class
       FROM howdi_org.howdi_school_students s
       LEFT JOIN howdi_org.howdi_school_sections sec ON sec.id = s.section_id
       LEFT JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
       WHERE s.tenant_id = $1 AND s.user_id = $2`, [ctx.tenantId, ctx.userId])).rows[0];
    if (!st) throw new OrgError(404, 'NOT_FOUND', 'You do not have a student record in this school.');
    return st;
  });
}

// ---------------------------------------------------------------- internals
async function sectionKeys(q, ctx) {
  const rows = (await q.query(
    `SELECT sec.id, sec.name, c.label FROM howdi_org.howdi_school_sections sec
     JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
     JOIN howdi_org.howdi_school_years y ON y.id = c.year_id AND y.status = 'active'
     WHERE sec.tenant_id = $1`, [ctx.tenantId])).rows;
  return new Map(rows.map((r) => [`${r.label}/${r.name}`, r.id]));
}

async function importJob(q, ctx, code) {
  if (!C.isCode(C.PREFIX.importJob, code)) throw new OrgError(404, 'NOT_FOUND', 'That import was not found.');
  const job = (await q.query(`SELECT id, public_code, kind, status, counts FROM howdi_org.howdi_school_import_jobs WHERE tenant_id = $1 AND public_code = $2`,
    [ctx.tenantId, code])).rows[0];
  if (!job) throw new OrgError(404, 'NOT_FOUND', 'That import was not found.');
  return job;
}

async function refreshCounts(q, ctx, jobId) {
  const c = (await q.query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE action = 'ok')::int AS ready,
            count(*) FILTER (WHERE action = 'pending')::int AS needs_fix,
            count(*) FILTER (WHERE action = 'skip')::int AS skipped
     FROM howdi_org.howdi_school_import_rows WHERE tenant_id = $1 AND job_id = $2`, [ctx.tenantId, jobId])).rows[0];
  await q.query(`UPDATE howdi_org.howdi_school_import_jobs SET counts = $2::jsonb WHERE id = $1`, [jobId, JSON.stringify(c)]);
}

const stripHints = (d) => { const o = { ...d }; for (const k of Object.keys(o)) if (/_hint$|_hash$/.test(k)) delete o[k]; return o; };

async function addGuardianRow(q, ctx, studentId, { name, relation, contactHashHex }) {
  const code = C.newCode(C.PREFIX.guardianLink);
  const link = (await q.query(
    `INSERT INTO howdi_org.howdi_school_guardian_links (tenant_id, public_code, student_id, guardian_name, relation, contact_hash)
     VALUES ($1, $2, $3, $4, $5, decode($6, 'hex'))
     ON CONFLICT (tenant_id, student_id, contact_hash) DO NOTHING
     RETURNING id, public_code`, [ctx.tenantId, code, studentId, name, relation, contactHashHex])).rows[0];
  if (!link) throw new OrgError(409, 'ALREADY_LINKED', 'That guardian is already on this student’s record.');
  const inv = await createInvite(q, ctx, { kind: 'guardian', displayName: name, contactHashHex, linkId: link.id, studentId });
  await S.audit(q, ctx, 'school.guardian_proposed', 'guardian_link', link.public_code, { relation });
  return { link, inviteCode: inv.code };
}

async function createInvite(q, ctx, { kind, displayName, roleBundle = null, contactHashHex = null, studentId = null, linkId = null }) {
  const code = C.newInviteCode();
  const hash = C.inviteHash(code);
  const publicCode = C.newCode(C.PREFIX.invite);
  const row = (await q.query(
    `INSERT INTO howdi_org.howdi_school_invites
       (tenant_id, public_code, kind, token_hash, display_name, contact_hash, role_bundle, student_id, link_id, expires_at, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::text IS NULL THEN NULL ELSE decode($6, 'hex') END, $7, $8, $9, now() + ($10 || ' days')::interval, $11)
     RETURNING public_code`,
    [ctx.tenantId, publicCode, kind, hash, displayName, contactHashHex, roleBundle, studentId, linkId, String(INVITE_DAYS), ctx.userId])).rows[0];
  return { public_code: row.public_code, code };
}

async function inviteByHash(q, hash) {
  await q.query(`SELECT set_config('howdi_org.invite_hash', $1, true)`, [hash.toString('hex')]);
  return (await q.query(
    `SELECT id, tenant_id, kind, display_name, role_bundle, student_id, link_id, expires_at, contact_hash
     FROM howdi_org.howdi_school_invites WHERE token_hash = $1 AND status = 'sent' AND expires_at > now()`, [hash])).rows[0] || null;
}

// A person claiming an invitation is not a member yet, so this writes the membership itself rather than going through
// addMembership() (which requires an existing member with members.manage). The right to do it comes from the one-time code.
async function addMembershipDirect(q, ctx, userId, bundleCode) {
  const b = (await q.query(
    `SELECT b.id FROM howdi_org.howdi_org_role_bundles b JOIN howdi_org.howdi_org_tenants t ON t.kind = b.tenant_kind
     WHERE t.id = $1 AND b.code = $2`, [ctx.tenantId, bundleCode])).rows[0];
  if (!b) throw new OrgError(409, 'INVALID_ROLE', 'That role does not exist in this school.');
  await joinByInvitation(q, { tenantId: ctx.tenantId, userId, bundleId: b.id });
}

async function close(q, ctx, inv, userId, action, subjectType, subjectRef, detail) {
  const done = await q.query(
    `UPDATE howdi_org.howdi_school_invites SET status = 'claimed', claimed_by_user_id = $2, claimed_at = now()
     WHERE id = $1 AND status = 'sent' RETURNING id`, [inv.id, String(userId)]);
  if (!done.rows[0]) throw new OrgError(409, 'ALREADY_CLAIMED', 'This code has already been used.');
  await appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: String(userId), action, subjectType, subjectRef: String(subjectRef).slice(0, 64), detail });
}

async function studentByAdmission(q, ctx, admissionNo) {
  const no = C.text(admissionNo, { field: 'the admission number', min: 1, max: 24, pattern: ADMISSION_NO });
  const st = (await q.query(
    `SELECT s.id, s.admission_no, s.full_name, s.status, s.section_id, c.label AS class, sec.name AS section
     FROM howdi_org.howdi_school_students s
     LEFT JOIN howdi_org.howdi_school_sections sec ON sec.id = s.section_id
     LEFT JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
     WHERE s.tenant_id = $1 AND s.admission_no = $2`, [ctx.tenantId, no])).rows[0];
  if (!st) throw new OrgError(404, 'NOT_FOUND', `No student with admission number ${no}.`);
  return st;
}

const studentDto = (r) => ({ admission_no: r.admission_no, name: r.full_name, class: r.class || null, section: r.section || null, status: r.status });

module.exports = {
  CONSENT_SCOPES, CONSENT_TEXT_VERSION, INVITE_DAYS,
  createImport, getImport, updateImportRow, applyImport, purgeImport,
  listStudents, getStudent, inviteStudent, addGuardian, revokeGuardianLink, setConsent,
  previewInvite, claimInvite, myChildren, mySchool, consentOf, studentByAdmission,
  validateStudentRow, validateStaffRow, addGuardianRow,
};
