'use strict';
// School video — domain service, bound to the tracked School core (baseline 86a17a7).
//
// Identity. The acting person is the customer session account (users.id). A school role is an active Organisation
// membership in a school-kind tenant (howdi_org_memberships -> bundle). Teaching and learning relationships come from the
// School core, never from this slice:
//   teacher of a section   howdi_school_section_subjects.teacher_user_id, or howdi_school_sections.class_teacher_user_id
//   student of a section   howdi_school_students (user_id = account, status = 'active', section_id)
//   guardian of a student  howdi_school_guardian_links (guardian_user_id = account, status = 'active') + newest consent row
//                          for scope 'video_progress' that is granted (the scope is proposed; until a core migration adds it,
//                          no consent can be recorded and guardian access fails closed)
// The tenant comes from the X-HOWDI-Space selector and must match an active school membership of the caller.
// Every query runs inside db.asTenant(...), so row-level security applies on top of these checks.
const crypto = require('crypto');
const { OrgError } = require('../org/org-db.cjs');
const { appendAudit } = require('../org/org-audit.cjs');

// Role precedence when a person holds several school roles and does not select one.
const ROLE_PRECEDENCE = ['principal', 'school_admin', 'hod', 'teacher', 'student', 'guardian'];
const ADMIN_ROLES = new Set(['principal', 'school_admin']);
const TEACHING_ROLES = new Set(['hod', 'teacher']);
const LANGUAGES = new Set(['en', 'te', 'hi']);
const REVIEW_REASONS = new Set(['ACCURACY', 'AGE_FIT', 'LANGUAGE', 'CAPTIONS', 'SAFETY', 'OTHER']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);
const CAPTION_MAX_BYTES = 512 * 1024;
const UPLOAD_TTL_SEC = 15 * 60;
const PLAYBACK_TTL_SEC = 10 * 60;
const COMPLETION_RATIO = 0.9;
const CONSENT_SCOPE = 'video_progress';
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const fail = (http, code, message) => new OrgError(http, code, message);

function randomCode(prefix) {
  let s = '';
  for (const b of crypto.randomBytes(6)) s += BASE32[b % 32];
  return `${prefix}-${s}`;
}

function text(v, { min = 0, max, field, required = false }) {
  if (v === undefined || v === null) {
    if (required) throw fail(400, 'INVALID_FIELD', `${field} is required.`);
    return '';
  }
  if (typeof v !== 'string') throw fail(400, 'INVALID_FIELD', `${field} must be text.`);
  const t = v.trim();
  if (t.length < min || t.length > max) throw fail(400, 'INVALID_FIELD', `${field} must be ${min}–${max} characters.`);
  return t;
}

function intIn(v, { min, max, field }) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw fail(400, 'INVALID_FIELD', `${field} must be a whole number from ${min} to ${max}.`);
  }
  return v;
}

const iso = (d) => (d ? new Date(d).toISOString() : null);
const tx = (db, actor, fn) => db.asTenant({ tenantId: actor.tenantId, userId: actor.userId }, fn);

// ---------------------------------------------------------------- actor
// Active school memberships of one account in one school, with capabilities of the chosen (or highest) role only.
async function membershipsOf(q, { userId, tenantCode, tenantId }) {
  const where = tenantId ? 't.id = $2' : 't.public_code = $2';
  const val = tenantId ? String(tenantId) : String(tenantCode);
  return (await q.query(
    `SELECT t.id AS tenant_id, t.public_code, b.code AS role, bc.capability
       FROM howdi_org.howdi_org_memberships m
       JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
       JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
       LEFT JOIN howdi_org.howdi_org_bundle_capabilities bc ON bc.bundle_id = b.id
      WHERE m.user_id = $1 AND m.status = 'active' AND t.status = 'active' AND t.kind = 'school'
        AND b.tenant_kind = 'school' AND ${where}`, [String(userId), val])).rows;
}

function pickRole(rows, wantedRole) {
  const byRole = new Map();
  for (const r of rows) {
    if (!byRole.has(r.role)) byRole.set(r.role, { role: r.role, caps: new Set(), tenantId: String(r.tenant_id), tenantCode: r.public_code });
    if (r.capability) byRole.get(r.role).caps.add(r.capability);
  }
  let held = [...byRole.values()];
  if (wantedRole !== undefined && wantedRole !== null) {
    if (!ROLE_PRECEDENCE.includes(wantedRole)) throw fail(400, 'INVALID_ROLE', 'Choose a valid School role.');
    held = held.filter((m) => m.role === wantedRole);
    if (!held.length) throw fail(403, 'ROLE_NOT_HELD', 'You do not hold that role in this school.');
  }
  held.sort((a, b) => ROLE_PRECEDENCE.indexOf(a.role) - ROLE_PRECEDENCE.indexOf(b.role));
  return held[0] || null;
}

function actorOf(userId, m) {
  return { userId: String(userId), tenantId: m.tenantId, tenantCode: m.tenantCode, role: m.role, caps: m.caps,
    can: (c) => m.caps.has(c) };
}

async function resolveActor(db, { userId, spaceCode, wantedRole }) {
  if (!/^[1-9]\d{0,18}$/.test(String(userId))) return null;
  if (!/^ORG-[A-Z2-7]{6}$/.test(String(spaceCode || ''))) return null;
  const rows = await db.asUser(String(userId), (q) => membershipsOf(q, { userId, tenantCode: spaceCode }));
  if (!rows.length) return null;
  const m = pickRole(rows, wantedRole);
  return m ? actorOf(userId, m) : null;
}

// Used on every token use: the account must still hold an active school membership in that tenant.
async function actorFromUser(q, { userId, tenantId }) {
  const rows = await membershipsOf(q, { userId, tenantId });
  const m = pickRole(rows, null);
  return m ? actorOf(userId, m) : null;
}

// ---------------------------------------------------------------- School-core relationships
async function resolveYear(q, actor, name) {
  const row = (await q.query(`SELECT id, name, status FROM howdi_org.howdi_school_years WHERE tenant_id = $1 AND name = $2`,
    [actor.tenantId, text(name, { min: 4, max: 20, field: 'The year', required: true })])).rows[0];
  if (!row) throw fail(404, 'NOT_FOUND', 'There is no such academic year in this school.');
  return row;
}

async function resolveSubject(q, actor, year, code) {
  const row = (await q.query(`SELECT id, code, name FROM howdi_org.howdi_school_subjects WHERE tenant_id = $1 AND year_id = $2 AND code = $3`,
    [actor.tenantId, year.id, text(code, { min: 1, max: 16, field: 'The subject', required: true })])).rows[0];
  if (!row) throw fail(404, 'NOT_FOUND', 'There is no such subject in that year.');
  return row;
}

// Section selector, the same shape the core uses for homework: year, class label, section name.
async function resolveSection(q, actor, sel) {
  const year = await resolveYear(q, actor, sel && sel.year);
  const cls = (await q.query(`SELECT id, label FROM howdi_org.howdi_school_classes WHERE tenant_id = $1 AND year_id = $2 AND label = $3`,
    [actor.tenantId, year.id, text(sel && sel.class, { min: 1, max: 40, field: 'The class', required: true })])).rows[0];
  if (!cls) throw fail(404, 'NOT_FOUND', 'There is no such class in that year.');
  const section = (await q.query(`SELECT id, name, class_teacher_user_id FROM howdi_org.howdi_school_sections
                                   WHERE tenant_id = $1 AND class_id = $2 AND name = $3`,
    [actor.tenantId, cls.id, text(sel && sel.section, { min: 1, max: 8, field: 'The section', required: true })])).rows[0];
  if (!section) throw fail(404, 'NOT_FOUND', 'There is no such section in that class.');
  return { year, cls, section };
}

// Teaching relationship: subject teacher of the section, or class teacher of the section.
async function teachesSection(q, actor, sectionId) {
  return (await q.query(
    `SELECT 1 FROM howdi_org.howdi_school_sections s
      WHERE s.id = $1 AND s.tenant_id = $2 AND (s.class_teacher_user_id = $3
         OR EXISTS (SELECT 1 FROM howdi_org.howdi_school_section_subjects ss
                     WHERE ss.section_id = s.id AND ss.tenant_id = $2 AND ss.teacher_user_id = $3))
      LIMIT 1`, [String(sectionId), actor.tenantId, actor.userId])).rows.length > 0;
}

async function teachesSubjectInYear(q, actor, yearId, subjectId) {
  return (await q.query(
    `SELECT 1 FROM howdi_org.howdi_school_section_subjects ss
       JOIN howdi_org.howdi_school_sections s ON s.id = ss.section_id
       JOIN howdi_org.howdi_school_classes c ON c.id = s.class_id
      WHERE ss.tenant_id = $1 AND ss.subject_id = $2 AND ss.teacher_user_id = $3 AND c.year_id = $4 LIMIT 1`,
    [actor.tenantId, subjectId, actor.userId, yearId])).rows.length > 0;
}

// The student row for this account (roster rows without a user_id cannot play anything).
async function studentRowOf(q, actor) {
  return (await q.query(
    `SELECT id, section_id FROM howdi_org.howdi_school_students
      WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`, [actor.tenantId, actor.userId])).rows[0] || null;
}

// Student ids this guardian may see for video: active link and the newest video_progress consent is granted.
async function guardianStudentIds(q, actor) {
  return (await q.query(
    `SELECT gl.student_id FROM howdi_org.howdi_school_guardian_links gl
      WHERE gl.tenant_id = $1 AND gl.guardian_user_id = $2 AND gl.status = 'active'
        AND (SELECT c.granted FROM howdi_org.howdi_school_consents c
              WHERE c.link_id = gl.id AND c.scope = $3
              ORDER BY c.decided_at DESC, c.id DESC LIMIT 1) = true`,
    [actor.tenantId, actor.userId, CONSENT_SCOPE])).rows.map((r) => String(r.student_id));
}

// Is the lesson assigned to a section this person learns in (student directly, or a consenting guardian's child)?
async function learnsInAssignedSection(q, actor, lessonId) {
  if (actor.role === 'student') {
    const st = await studentRowOf(q, actor);
    if (!st || !st.section_id) return false;
    return (await q.query(`SELECT 1 FROM howdi_org.howdi_school_video_assignments
                            WHERE lesson_id = $1 AND section_id = $2 AND removed_at IS NULL LIMIT 1`,
      [String(lessonId), String(st.section_id)])).rows.length > 0;
  }
  if (actor.role === 'guardian') {
    const ids = await guardianStudentIds(q, actor);
    if (!ids.length) return false;
    return (await q.query(
      `SELECT 1 FROM howdi_org.howdi_school_video_assignments a
         JOIN howdi_org.howdi_school_students st ON st.section_id = a.section_id AND st.status = 'active'
        WHERE a.lesson_id = $1 AND a.removed_at IS NULL AND st.id = ANY($2::bigint[]) LIMIT 1`,
      [String(lessonId), ids])).rows.length > 0;
  }
  return false;
}

async function assignedToTeacher(q, actor, lessonId) {
  return (await q.query(
    `SELECT 1 FROM howdi_org.howdi_school_video_assignments a
       JOIN howdi_org.howdi_school_sections s ON s.id = a.section_id
      WHERE a.lesson_id = $1 AND a.removed_at IS NULL AND s.tenant_id = $2 AND (s.class_teacher_user_id = $3
         OR EXISTS (SELECT 1 FROM howdi_org.howdi_school_section_subjects ss
                     WHERE ss.section_id = s.id AND ss.teacher_user_id = $3)) LIMIT 1`,
    [String(lessonId), actor.tenantId, actor.userId])).rows.length > 0;
}

// ---------------------------------------------------------------- visibility and playback rules
// Metadata visibility. Admins see the school's lessons. Authors see their own. Reviewers see lessons in review.
// Published lessons are visible to teachers with assign rights (the school library, for assignment) and to anyone
// the lesson is assigned to through a section they learn in.
async function canSee(q, actor, lesson) {
  if (ADMIN_ROLES.has(actor.role)) return true;
  if (String(lesson.author_user_id) === actor.userId) return true;
  if (actor.can('school.video.review') && lesson.status === 'IN_REVIEW') return true;
  if (lesson.status !== 'PUBLISHED') return false;
  if (TEACHING_ROLES.has(actor.role) && actor.can('school.video.assign')) return true;
  return learnsInAssignedSection(q, actor, lesson.id);
}

async function canPlay(q, actor, lesson, versionId, kind = 'video') {
  if (lesson.status === 'PUBLISHED') {
    if (kind === 'video' && String(versionId) !== String(lesson.published_version_id)) return false;
    return canSee(q, actor, lesson);
  }
  if (kind === 'video' && String(versionId) !== String(lesson.current_version_id)) return false;
  if (String(lesson.author_user_id) === actor.userId) return true;
  return actor.can('school.video.review') && lesson.status === 'IN_REVIEW';
}

async function loadLessonByCode(q, actor, code) {
  const row = (await q.query(`SELECT * FROM howdi_org.howdi_school_video_lessons WHERE tenant_id = $1 AND public_code = $2`,
    [actor.tenantId, String(code)])).rows[0];
  if (!row || !(await canSee(q, actor, row))) throw fail(404, 'NOT_FOUND', 'Lesson not found.');
  return row;
}

function requireAuthor(actor, lesson) {
  if (String(lesson.author_user_id) !== actor.userId) throw fail(403, 'NOT_AUTHOR', 'Only the author can change this lesson.');
}

async function captionLanguages(q, lessonId) {
  return (await q.query(`SELECT DISTINCT language FROM howdi_org.howdi_school_video_versions
                          WHERE lesson_id = $1 AND kind = 'caption' AND state = 'READY' ORDER BY language`,
    [String(lessonId)])).rows.map((r) => r.language);
}

async function lessonDto(q, actor, lesson) {
  const subject = (await q.query(`SELECT code, name FROM howdi_org.howdi_school_subjects WHERE id = $1`, [lesson.subject_id])).rows[0];
  const year = (await q.query(`SELECT name FROM howdi_org.howdi_school_years WHERE id = $1`, [lesson.year_id])).rows[0];
  const dto = {
    code: lesson.public_code, title: lesson.title, description: lesson.description, year: year ? year.name : null,
    subject: subject ? { code: subject.code, name: subject.name } : null,
    board: lesson.board, chapter: lesson.chapter, topic: lesson.topic, language: lesson.language, status: lesson.status,
    caption_languages: await captionLanguages(q, lesson.id), updated_at: iso(lesson.updated_at), published_at: iso(lesson.published_at),
  };
  if (ADMIN_ROLES.has(actor.role) || String(lesson.author_user_id) === actor.userId) {
    const v = (await q.query(`SELECT version_no, state, mime, bytes, failure_code FROM howdi_org.howdi_school_video_versions
                               WHERE lesson_id = $1 AND kind = 'video' ORDER BY version_no DESC LIMIT 1`, [String(lesson.id)])).rows[0];
    dto.video = v ? { version_no: v.version_no, state: v.state, mime: v.mime, bytes: v.bytes === null ? null : Number(v.bytes), failure_code: v.failure_code } : null;
    dto.sections = (await q.query(
      `SELECT c.label AS class, s.name AS section FROM howdi_org.howdi_school_video_assignments a
         JOIN howdi_org.howdi_school_sections s ON s.id = a.section_id
         JOIN howdi_org.howdi_school_classes c ON c.id = s.class_id
        WHERE a.lesson_id = $1 AND a.removed_at IS NULL ORDER BY c.label, s.name`, [String(lesson.id)])).rows
      .map((r) => ({ class: r.class, section: r.section }));
  }
  return dto;
}

async function audit(q, actor, action, subjectType, subjectRef, detail = {}) {
  await appendAudit(q, { tenantId: actor.tenantId, actorKind: 'member', actorUserId: actor.userId, action, subjectType, subjectRef, detail });
}

// ---------------------------------------------------------------- me and lists
async function getMe(db, actor) {
  return tx(db, actor, async () => ({ school: actor.tenantCode, role: actor.role, capabilities: [...actor.caps].sort() }));
}

async function listLessons(db, actor) {
  return tx(db, actor, async (q) => {
    const rows = (await q.query(`SELECT * FROM howdi_org.howdi_school_video_lessons WHERE tenant_id = $1 AND status <> 'ARCHIVED'
                                  ORDER BY updated_at DESC LIMIT 200`, [actor.tenantId])).rows;
    const out = [];
    for (const r of rows) if (await canSee(q, actor, r)) out.push(await lessonDto(q, actor, r));
    return out.slice(0, 100);
  });
}

async function getLesson(db, actor, code) {
  return tx(db, actor, async (q) => lessonDto(q, actor, await loadLessonByCode(q, actor, code)));
}

// ---------------------------------------------------------------- authoring
async function createLesson(db, actor, body) {
  if (!actor.can('school.video.author')) throw fail(403, 'NOT_ALLOWED', 'Your role cannot create lessons.');
  const language = body.language === undefined ? 'en' : body.language;
  if (!LANGUAGES.has(language)) throw fail(400, 'INVALID_LANGUAGE', 'Choose English, Telugu or Hindi.');
  const f = {
    title: text(body.title, { min: 3, max: 120, field: 'Title', required: true }),
    description: text(body.description, { max: 600, field: 'Description' }),
    board: text(body.board, { max: 40, field: 'Board' }),
    chapter: text(body.chapter, { max: 120, field: 'Chapter' }),
    topic: text(body.topic, { max: 120, field: 'Topic' }),
  };
  return tx(db, actor, async (q) => {
    const year = await resolveYear(q, actor, body.year);
    const subject = await resolveSubject(q, actor, year, body.subject);
    if (TEACHING_ROLES.has(actor.role) && !(await teachesSubjectInYear(q, actor, year.id, subject.id))) {
      throw fail(403, 'NOT_TEACHER_OF_SUBJECT', 'You can create lessons only for a subject you teach this year.');
    }
    const code = randomCode('LSN');
    const row = (await q.query(
      `INSERT INTO howdi_org.howdi_school_video_lessons
         (tenant_id, public_code, title, description, year_id, subject_id, board, chapter, topic, language, author_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [actor.tenantId, code, f.title, f.description, year.id, subject.id, f.board, f.chapter, f.topic, language, actor.userId])).rows[0];
    await audit(q, actor, 'school.video.lesson_created', 'school_video_lesson', code, { language });
    return lessonDto(q, actor, row);
  });
}

async function updateLesson(db, actor, code, body) {
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    requireAuthor(actor, lesson);
    if (!['DRAFT', 'CHANGES_REQUESTED'].includes(lesson.status)) throw fail(409, 'LESSON_LOCKED', 'This lesson cannot be edited in its current state.');
    const patch = {
      title: body.title === undefined ? lesson.title : text(body.title, { min: 3, max: 120, field: 'Title', required: true }),
      description: body.description === undefined ? lesson.description : text(body.description, { max: 600, field: 'Description' }),
      board: body.board === undefined ? lesson.board : text(body.board, { max: 40, field: 'Board' }),
      chapter: body.chapter === undefined ? lesson.chapter : text(body.chapter, { max: 120, field: 'Chapter' }),
      topic: body.topic === undefined ? lesson.topic : text(body.topic, { max: 120, field: 'Topic' }),
    };
    const row = (await q.query(
      `UPDATE howdi_org.howdi_school_video_lessons SET title=$2, description=$3, board=$4, chapter=$5, topic=$6, updated_at=now()
        WHERE id=$1 RETURNING *`, [lesson.id, patch.title, patch.description, patch.board, patch.chapter, patch.topic])).rows[0];
    await audit(q, actor, 'school.video.lesson_updated', 'school_video_lesson', code);
    return lessonDto(q, actor, row);
  });
}

// Step 1 of upload: validates the declared kind, type and size, creates an UPLOADING version and returns a one-use token.
async function initUpload(db, actor, code, body, { maxVideoBytes, signToken }) {
  const kind = body.kind;
  if (kind !== 'video' && kind !== 'caption') throw fail(400, 'INVALID_FIELD', 'Kind must be video or caption.');
  const mime = body.mime;
  if (kind === 'video' && !VIDEO_MIMES.has(mime)) throw fail(415, 'UNSUPPORTED_TYPE', 'Upload an MP4 or WebM video.');
  if (kind === 'caption' && mime !== 'text/vtt') throw fail(415, 'UNSUPPORTED_TYPE', 'Upload a WebVTT caption file.');
  const bytes = intIn(body.bytes, { min: 1, max: kind === 'video' ? maxVideoBytes : CAPTION_MAX_BYTES, field: 'File size' });
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    requireAuthor(actor, lesson);
    if (!['DRAFT', 'CHANGES_REQUESTED'].includes(lesson.status)) throw fail(409, 'LESSON_LOCKED', 'Media can only change while the lesson is a draft.');
    const language = body.language === undefined ? lesson.language : body.language;
    if (!LANGUAGES.has(language)) throw fail(400, 'INVALID_LANGUAGE', 'Choose English, Telugu or Hindi.');
    const next = (await q.query(`SELECT COALESCE(MAX(version_no), 0) + 1 AS n FROM howdi_org.howdi_school_video_versions
                                  WHERE lesson_id = $1 AND kind = $2 AND language = $3`, [lesson.id, kind, language])).rows[0].n;
    const expiresAt = new Date(Date.now() + UPLOAD_TTL_SEC * 1000);
    const v = (await q.query(
      `INSERT INTO howdi_org.howdi_school_video_versions
         (tenant_id, lesson_id, kind, language, version_no, mime, declared_bytes, upload_expires_at, created_by_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, version_no`,
      [actor.tenantId, lesson.id, kind, language, Number(next), mime, bytes, expiresAt, actor.userId])).rows[0];
    await audit(q, actor, 'school.video.upload_started', 'school_video_lesson', code, { kind, language, version_no: Number(v.version_no) });
    const token = signToken({ k: 'upload', v: String(v.id), t: actor.tenantId, u: actor.userId, e: Math.floor(expiresAt.getTime() / 1000), p: 0 });
    return { version_no: Number(v.version_no), kind, language, mime, max_bytes: bytes, expires_at: expiresAt.toISOString(), upload_token: token };
  });
}

// Loads and re-checks an upload before any bytes are stored. The author must still hold an active school role.
async function loadUploadForWrite(db, actor, versionId) {
  return tx(db, actor, async (q) => {
    const v = (await q.query(
      `SELECT v.*, l.status AS lesson_status, l.author_user_id FROM howdi_org.howdi_school_video_versions v
         JOIN howdi_org.howdi_school_video_lessons l ON l.id = v.lesson_id WHERE v.id = $1`, [String(versionId)])).rows[0];
    if (!v) throw fail(404, 'NOT_FOUND', 'Upload not found.');
    if (v.state !== 'UPLOADING') throw fail(409, 'UPLOAD_CLOSED', 'This upload has already been completed.');
    if (new Date(v.upload_expires_at).getTime() <= Date.now()) throw fail(410, 'UPLOAD_EXPIRED', 'This upload link has expired. Start the upload again.');
    if (String(v.created_by_user_id) !== actor.userId || String(v.author_user_id) !== actor.userId) {
      throw fail(403, 'NOT_AUTHOR', 'Only the author can upload to this lesson.');
    }
    if (!['DRAFT', 'CHANGES_REQUESTED'].includes(v.lesson_status)) throw fail(409, 'LESSON_LOCKED', 'Media can only change while the lesson is a draft.');
    return v;
  });
}

async function finishUpload(db, actor, version, outcome) {
  return tx(db, actor, async (q) => {
    if (outcome.ok) {
      const key = `t/${actor.tenantId}/v/${version.id}/${version.kind}`;
      await q.query(`UPDATE howdi_org.howdi_school_video_versions SET state='READY', bytes=$2, sha256=$3, storage_key=$4, finalized_at=now()
                      WHERE id=$1 AND state='UPLOADING'`, [version.id, outcome.bytes, outcome.sha256, key]);
      if (version.kind === 'video') {
        await q.query(`UPDATE howdi_org.howdi_school_video_lessons SET current_version_id=$2, updated_at=now() WHERE id=$1`,
          [version.lesson_id, version.id]);
      }
      await audit(q, actor, 'school.video.version_ready', 'school_video_version', `${version.kind}-${version.version_no}`,
        { kind: version.kind, version_no: Number(version.version_no), bytes: outcome.bytes });
      return { state: 'READY', version_no: Number(version.version_no), kind: version.kind, bytes: outcome.bytes };
    }
    await q.query(`UPDATE howdi_org.howdi_school_video_versions SET state='FAILED', failure_code=$2, finalized_at=now()
                    WHERE id=$1 AND state='UPLOADING'`, [version.id, outcome.code]);
    await audit(q, actor, 'school.video.upload_rejected', 'school_video_version', `${version.kind}-${version.version_no}`,
      { kind: version.kind, version_no: Number(version.version_no), failure_code: outcome.code });
    return { state: 'FAILED', version_no: Number(version.version_no), kind: version.kind, failure_code: outcome.code };
  });
}

async function submitForReview(db, actor, code) {
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    requireAuthor(actor, lesson);
    if (!['DRAFT', 'CHANGES_REQUESTED'].includes(lesson.status)) throw fail(409, 'INVALID_TRANSITION', 'Only a draft can be submitted.');
    const ready = (await q.query(`SELECT 1 FROM howdi_org.howdi_school_video_versions WHERE id = $1 AND lesson_id = $2 AND kind = 'video' AND state = 'READY'`,
      [lesson.current_version_id, lesson.id])).rows.length;
    if (!ready) throw fail(409, 'VIDEO_REQUIRED', 'Upload a video that finishes processing before you submit.');
    const row = (await q.query(`UPDATE howdi_org.howdi_school_video_lessons SET status='IN_REVIEW', updated_at=now()
                                 WHERE id=$1 AND status IN ('DRAFT','CHANGES_REQUESTED') RETURNING *`, [lesson.id])).rows[0];
    if (!row) throw fail(409, 'INVALID_TRANSITION', 'The lesson changed. Reload and try again.');
    await audit(q, actor, 'school.video.submitted', 'school_video_lesson', code, {});
    return lessonDto(q, actor, row);
  });
}

async function reviewLesson(db, actor, code, body) {
  if (!actor.can('school.video.review')) throw fail(403, 'NOT_ALLOWED', 'Your role cannot review lessons.');
  const decision = body.decision;
  if (decision !== 'approve' && decision !== 'request_changes') throw fail(400, 'INVALID_FIELD', 'Decision must be approve or request_changes.');
  const reason = body.reason_code === undefined ? 'OTHER' : body.reason_code;
  if (!REVIEW_REASONS.has(reason)) throw fail(400, 'INVALID_FIELD', 'Choose a valid reason.');
  const comment = text(body.comment, { max: 500, field: 'Comment' });
  if (decision === 'request_changes' && comment.length < 3) throw fail(400, 'COMMENT_REQUIRED', 'Say what should change (at least 3 characters).');
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    if (String(lesson.author_user_id) === actor.userId) throw fail(403, 'SELF_REVIEW_FORBIDDEN', 'You cannot review your own lesson.');
    if (lesson.status !== 'IN_REVIEW') throw fail(409, 'INVALID_TRANSITION', 'This lesson is not waiting for review.');
    const next = decision === 'approve' ? 'APPROVED' : 'CHANGES_REQUESTED';
    await q.query(`INSERT INTO howdi_org.howdi_school_video_reviews (tenant_id, lesson_id, version_id, reviewer_user_id, decision, comment)
                   VALUES ($1,$2,$3,$4,$5,$6)`,
      [actor.tenantId, lesson.id, lesson.current_version_id, actor.userId,
        decision === 'approve' ? 'approved' : 'changes_requested', decision === 'approve' ? '' : `${reason}: ${comment}`]);
    const row = (await q.query(`UPDATE howdi_org.howdi_school_video_lessons SET status=$2, updated_at=now()
                                 WHERE id=$1 AND status='IN_REVIEW' RETURNING *`, [lesson.id, next])).rows[0];
    await audit(q, actor, decision === 'approve' ? 'school.video.review_approved' : 'school.video.changes_requested',
      'school_video_lesson', code, { reason_code: decision === 'approve' ? null : reason });
    return lessonDto(q, actor, row);
  });
}

async function publishLesson(db, actor, code) {
  if (!actor.can('school.video.publish')) throw fail(403, 'NOT_ALLOWED', 'Your role cannot publish lessons.');
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    if (!['APPROVED', 'UNPUBLISHED'].includes(lesson.status)) throw fail(409, 'INVALID_TRANSITION', 'Only an approved lesson can be published.');
    const approved = (await q.query(`SELECT version_id, decision FROM howdi_org.howdi_school_video_reviews WHERE lesson_id = $1 ORDER BY id DESC LIMIT 1`,
      [lesson.id])).rows[0];
    if (!approved || approved.decision !== 'approved' || String(approved.version_id) !== String(lesson.current_version_id)) {
      throw fail(409, 'APPROVAL_STALE', 'The approved version does not match the current video. Submit it for review again.');
    }
    const captions = (await q.query(`SELECT 1 FROM howdi_org.howdi_school_video_versions WHERE lesson_id = $1 AND kind = 'caption' AND language = $2 AND state = 'READY'`,
      [lesson.id, lesson.language])).rows.length;
    if (!captions) throw fail(409, 'CAPTIONS_REQUIRED', `Add a caption file in ${lesson.language} before publishing.`);
    const row = (await q.query(`UPDATE howdi_org.howdi_school_video_lessons SET status='PUBLISHED', published_version_id=current_version_id,
                                  published_at=now(), updated_at=now() WHERE id=$1 AND status IN ('APPROVED','UNPUBLISHED') RETURNING *`, [lesson.id])).rows[0];
    if (!row) throw fail(409, 'INVALID_TRANSITION', 'The lesson changed. Reload and try again.');
    await audit(q, actor, 'school.video.published', 'school_video_lesson', code, {});
    return lessonDto(q, actor, row);
  });
}

async function unpublishLesson(db, actor, code) {
  if (!actor.can('school.video.publish')) throw fail(403, 'NOT_ALLOWED', 'Your role cannot unpublish lessons.');
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    const row = (await q.query(`UPDATE howdi_org.howdi_school_video_lessons SET status='UNPUBLISHED', updated_at=now()
                                 WHERE id=$1 AND status='PUBLISHED' RETURNING *`, [lesson.id])).rows[0];
    if (!row) throw fail(409, 'INVALID_TRANSITION', 'Only a published lesson can be unpublished.');
    await audit(q, actor, 'school.video.unpublished', 'school_video_lesson', code, {});
    return lessonDto(q, actor, row);
  });
}

// ---------------------------------------------------------------- assignment to School-core sections
async function assignLesson(db, actor, code, sel) {
  if (!actor.can('school.video.assign')) throw fail(403, 'NOT_ALLOWED', 'Your role cannot assign lessons.');
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    if (lesson.status !== 'PUBLISHED') throw fail(409, 'NOT_PUBLISHED', 'Only a published lesson can be assigned.');
    const { year, cls, section } = await resolveSection(q, actor, sel);
    if (year.id !== lesson.year_id) throw fail(409, 'YEAR_MISMATCH', 'The section is in a different academic year from the lesson.');
    if (TEACHING_ROLES.has(actor.role) && !(await teachesSection(q, actor, section.id))) {
      throw fail(403, 'NOT_IN_SECTION', 'You can only assign lessons to sections you teach.');
    }
    const exists = (await q.query(`SELECT 1 FROM howdi_org.howdi_school_video_assignments WHERE lesson_id=$1 AND section_id=$2 AND removed_at IS NULL`,
      [lesson.id, section.id])).rows.length;
    if (exists) throw fail(409, 'ALREADY_ASSIGNED', 'This lesson is already assigned to that section.');
    await q.query(`INSERT INTO howdi_org.howdi_school_video_assignments (tenant_id, lesson_id, section_id, assigned_by_user_id) VALUES ($1,$2,$3,$4)`,
      [actor.tenantId, lesson.id, section.id, actor.userId]);
    await audit(q, actor, 'school.video.assigned', 'school_video_lesson', code, { class: cls.label, section: section.name });
    return { lesson: code, year: year.name, class: cls.label, section: section.name };
  });
}

async function unassignLesson(db, actor, code, sel) {
  if (!actor.can('school.video.assign')) throw fail(403, 'NOT_ALLOWED', 'Your role cannot change assignments.');
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    const { cls, section } = await resolveSection(q, actor, sel);
    if (TEACHING_ROLES.has(actor.role) && !(await teachesSection(q, actor, section.id))) {
      throw fail(403, 'NOT_IN_SECTION', 'You can only change assignments for sections you teach.');
    }
    const row = (await q.query(`UPDATE howdi_org.howdi_school_video_assignments SET removed_at=now()
                                 WHERE lesson_id=$1 AND section_id=$2 AND removed_at IS NULL RETURNING id`, [lesson.id, section.id])).rows[0];
    if (!row) throw fail(404, 'NOT_ASSIGNED', 'This lesson is not assigned to that section.');
    await audit(q, actor, 'school.video.unassigned', 'school_video_lesson', code, { class: cls.label, section: section.name });
    return { lesson: code, class: cls.label, section: section.name, removed: true };
  });
}

// ---------------------------------------------------------------- playback
async function issuePlayback(db, actor, code, { signToken }) {
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    const versionId = lesson.status === 'PUBLISHED' ? lesson.published_version_id : lesson.current_version_id;
    if (!versionId) throw fail(409, 'NO_VIDEO', 'This lesson has no video yet.');
    if (!(await canPlay(q, actor, lesson, versionId))) {
      await audit(q, actor, 'school.video.playback_denied', 'school_video_lesson', code, {});
      throw fail(403, 'NOT_ALLOWED', 'You cannot play this lesson.');
    }
    const video = (await q.query(`SELECT id, mime, bytes FROM howdi_org.howdi_school_video_versions WHERE id=$1 AND state='READY' AND kind='video'`,
      [versionId])).rows[0];
    if (!video) throw fail(409, 'VIDEO_NOT_READY', 'The video is still being processed.');
    const captions = (await q.query(`SELECT DISTINCT ON (language) id, language FROM howdi_org.howdi_school_video_versions
                                      WHERE lesson_id=$1 AND kind='caption' AND state='READY' ORDER BY language, version_no DESC`, [lesson.id])).rows;
    const exp = Math.floor(Date.now() / 1000) + PLAYBACK_TTL_SEC;
    const preview = lesson.status === 'PUBLISHED' ? 0 : 1;
    const base = { t: actor.tenantId, u: actor.userId, e: exp, p: preview };
    await audit(q, actor, 'school.video.playback_issued', 'school_video_lesson', code, { preview: preview === 1 });
    return {
      expires_at: new Date(exp * 1000).toISOString(),
      video: { mime: video.mime, bytes: Number(video.bytes), stream_token: signToken({ ...base, k: 'video', v: String(video.id) }) },
      captions: captions.map((c) => ({ language: c.language, stream_token: signToken({ ...base, k: 'caption', v: String(c.id) }) })),
    };
  });
}

// Re-checks a playback token on every request: the account's live role, the lesson state and the assignment.
async function authorizeStream(db, token, { verify, userId }) {
  const p = verify(token, ['video', 'caption']);
  if (!p || String(p.u) !== String(userId)) return null;
  return tx(db, { tenantId: String(p.t), userId: String(userId) }, async (q) => {
    const actor = await actorFromUser(q, { userId, tenantId: p.t });
    if (!actor) return null;
    const v = (await q.query(`SELECT v.id, v.kind, v.mime, v.bytes, v.storage_key, v.state, v.lesson_id FROM howdi_org.howdi_school_video_versions v
                               WHERE v.id = $1 AND v.tenant_id = $2`, [String(p.v), String(p.t)])).rows[0];
    if (!v || v.state !== 'READY' || v.kind !== p.k) return null;
    const lesson = (await q.query(`SELECT * FROM howdi_org.howdi_school_video_lessons WHERE id = $1`, [v.lesson_id])).rows[0];
    if (!lesson) return null;
    if (!(await canPlay(q, actor, lesson, v.id, v.kind))) {
      await audit(q, actor, 'school.video.media_denied', 'school_video_lesson', lesson.public_code, { kind: v.kind });
      return null;
    }
    return { storageKey: v.storage_key, mime: v.mime, bytes: Number(v.bytes), kind: v.kind };
  });
}

// ---------------------------------------------------------------- progress (the student's own record)
async function recordProgress(db, actor, code, body) {
  if (!actor.can('school.video.progress')) throw fail(403, 'NOT_ALLOWED', 'Only students record lesson progress.');
  const position = intIn(body.position_s, { min: 0, max: 86400, field: 'Position' });
  const duration = body.duration_s === undefined || body.duration_s === null ? null : intIn(body.duration_s, { min: 1, max: 86400, field: 'Duration' });
  const completed = body.completed === true;
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    const st = await studentRowOf(q, actor);
    if (!st || lesson.status !== 'PUBLISHED' || !(await learnsInAssignedSection(q, actor, lesson.id))) {
      throw fail(404, 'NOT_FOUND', 'Lesson not found.');
    }
    const prev = (await q.query(`SELECT * FROM howdi_org.howdi_school_video_progress WHERE lesson_id=$1 AND student_id=$2`, [lesson.id, st.id])).rows[0];
    const maxPos = Math.max(prev ? prev.max_position_s : 0, position);
    const dur = duration !== null ? duration : prev ? prev.duration_s : null;
    const earned = completed && dur !== null && maxPos >= Math.ceil(dur * COMPLETION_RATIO);
    const completedAt = prev && prev.completed_at ? prev.completed_at : (earned ? new Date() : null);
    const row = (await q.query(
      `INSERT INTO howdi_org.howdi_school_video_progress (tenant_id, lesson_id, student_id, last_position_s, max_position_s, duration_s, completed_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (lesson_id, student_id) DO UPDATE SET last_position_s=EXCLUDED.last_position_s, max_position_s=EXCLUDED.max_position_s,
         duration_s=EXCLUDED.duration_s, completed_at=EXCLUDED.completed_at, updated_at=now()
       RETURNING last_position_s, max_position_s, duration_s, completed_at`,
      [actor.tenantId, lesson.id, st.id, position, maxPos, dur, completedAt])).rows[0];
    return { position_s: row.last_position_s, max_position_s: row.max_position_s, duration_s: row.duration_s, completed: !!row.completed_at };
  });
}

async function getProgress(db, actor, code) {
  return tx(db, actor, async (q) => {
    const lesson = await loadLessonByCode(q, actor, code);
    const st = await studentRowOf(q, actor);
    const row = st ? (await q.query(`SELECT last_position_s, max_position_s, duration_s, completed_at FROM howdi_org.howdi_school_video_progress
                                      WHERE lesson_id=$1 AND student_id=$2`, [lesson.id, st.id])).rows[0] : null;
    return row ? { position_s: row.last_position_s, max_position_s: row.max_position_s, duration_s: row.duration_s, completed: !!row.completed_at }
      : { position_s: 0, max_position_s: 0, duration_s: null, completed: false };
  });
}

module.exports = {
  resolveActor, actorFromUser, tx, getMe, listLessons, getLesson, createLesson, updateLesson, initUpload, loadUploadForWrite,
  finishUpload, submitForReview, reviewLesson, publishLesson, unpublishLesson, assignLesson, unassignLesson, issuePlayback,
  authorizeStream, recordProgress, getProgress, PLAYBACK_TTL_SEC, UPLOAD_TTL_SEC, CAPTION_MAX_BYTES, CONSENT_SCOPE,
};
