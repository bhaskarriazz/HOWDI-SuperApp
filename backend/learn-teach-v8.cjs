'use strict';
// =====================================================================================
// HOWDI V8 — Learn teacher authoring (course edit, lessons, quizzes, batches, doubts), added to the existing V8 Learn module (learn-v8.cjs).
// It reuses learning_courses / learning_course_modules / learning_course_lessons, the CRS/LSN public codes, the TEACHER role check, enrolment entitlements and the
// notification helper. New tables are prefixed learning_v8_. Only public codes (CRS/LSN/QZ/BCH/DBT) and @handles leave the server; the session decides who is acting.
//   teacher (own courses only):
//     POST /api/v8/learn/teach/courses/{CRS}/edit            title, tagline, description, category, level, language, outcomes (price is NOT editable here)
//     GET  /api/v8/learn/teach/courses/{CRS}/outline         lessons in order
//     POST /api/v8/learn/teach/courses/{CRS}/lessons         add a text lesson · POST …/lessons/order {order:[LSN…]}
//     POST /api/v8/learn/teach/lessons/{LSN}/edit|remove
//     GET|POST /api/v8/learn/teach/courses/{CRS}/quizzes     list / create · GET /teach/quizzes/{QZ} · POST /teach/quizzes/{QZ}/questions|questions/remove|ready|draft
//     GET|POST /api/v8/learn/teach/batches                   schedule a batch of a course · GET /teach/batches/{BCH} · POST …/{BCH}/status
//     GET  /api/v8/learn/teach/doubts?status=  · POST /teach/doubts/{DBT}/reply|close
//   learner (enrolled in the course):
//     GET /courses/{CRS}/quizzes (no answers) · POST /quizzes/{QZ}/attempt · GET /courses/{CRS}/batches · POST /batches/{BCH}/join|leave
//     POST /courses/{CRS}/doubts · GET /doubts (mine)
//     GET|POST /courses/{CRS}/work   practice evidence for a completed lesson (L05): SUBMITTED only, never auto-verified; an APPROVED item cannot be overwritten
//   teacher (own courses): GET /teach/courses/{CRS}/work · GET /teach/work/file?ref= · POST /teach/work/review {ref, decision, score?, feedback}; only APPROVED by an approved teacher profile writes VERIFIED passport evidence
// No payments, payouts, public publishing or provider calls. Publishing a course stays with the existing publish endpoint.
// =====================================================================================
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const EVID_DIR = path.join(__dirname, 'private_uploads', 'learning_evidence');
const EVID_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newCode = (p) => { const b = crypto.randomBytes(6); let s = ''; for (let i = 0; i < 6; i++) s += A32[b[i] % 32]; return `${p}-${s}`; };
const CAT = ['Crochet & Handmade', 'Tailoring & Textiles', 'Cooking', 'Digital skills', 'Business & Selling', 'Languages', 'Wellness'];
const LVL = ['beginner', 'intermediate', 'advanced'];
const RE = { CRS: /^CRS-[0-9A-F]{12}$/, LSN: /^LSN-[0-9A-F]{12}$/, QZ: /^QZ-[A-Z2-7]{6}$/, BCH: /^BCH-[A-Z2-7]{6}$/, DBT: /^DBT-[A-Z2-7]{6}$/, WRK: /^WRK-[0-9A-F]{12}$/ };
class Bad extends Error { constructor(s, c, m) { super(m); this.s = s; this.c = c; } }

function createTeach(deps) {
  const { pool, getBody, notify, ok, fail, line, text, iso, key, code, isTeacher, lessonsOf, enrolled, authorCols, authorJoins, authorDto } = deps;

  async function ensureSchema() {
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_quizzes(id BIGSERIAL PRIMARY KEY, public_code VARCHAR(10) UNIQUE NOT NULL, course_id UUID NOT NULL REFERENCES learning_courses(id) ON DELETE CASCADE,
      lesson_id UUID REFERENCES learning_course_lessons(id) ON DELETE SET NULL, title VARCHAR(120) NOT NULL, pass_percent SMALLINT NOT NULL DEFAULT 60 CHECK (pass_percent BETWEEN 1 AND 100),
      status VARCHAR(5) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','ready')), created_by BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_quiz_questions(id BIGSERIAL PRIMARY KEY, quiz_id BIGINT NOT NULL REFERENCES learning_v8_quizzes(id) ON DELETE CASCADE, position SMALLINT NOT NULL,
      prompt VARCHAR(400) NOT NULL, options JSONB NOT NULL, correct_index SMALLINT NOT NULL, explanation VARCHAR(300), UNIQUE(quiz_id, position))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_quiz_attempts(id BIGSERIAL PRIMARY KEY, quiz_id BIGINT NOT NULL REFERENCES learning_v8_quizzes(id) ON DELETE CASCADE, user_id BIGINT NOT NULL,
      score SMALLINT NOT NULL, total SMALLINT NOT NULL, passed BOOLEAN NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_batches(id BIGSERIAL PRIMARY KEY, public_code VARCHAR(10) UNIQUE NOT NULL, course_id UUID NOT NULL REFERENCES learning_courses(id) ON DELETE CASCADE,
      teacher_user_id BIGINT NOT NULL, title VARCHAR(120) NOT NULL, capacity SMALLINT NOT NULL CHECK (capacity BETWEEN 2 AND 100), days_of_week SMALLINT[] NOT NULL, start_date DATE NOT NULL, end_date DATE,
      start_time TIME NOT NULL, duration_minutes SMALLINT NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240), timezone VARCHAR(40) NOT NULL DEFAULT 'Asia/Kolkata',
      status VARCHAR(9) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','paused','completed','cancelled')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (end_date IS NULL OR end_date >= start_date))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_batch_members(id BIGSERIAL PRIMARY KEY, batch_id BIGINT NOT NULL REFERENCES learning_v8_batches(id) ON DELETE CASCADE, user_id BIGINT NOT NULL,
      status VARCHAR(10) NOT NULL CHECK (status IN ('enrolled','waitlisted','left')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(batch_id, user_id))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_doubts(id BIGSERIAL PRIMARY KEY, public_code VARCHAR(10) UNIQUE NOT NULL, course_id UUID NOT NULL REFERENCES learning_courses(id) ON DELETE CASCADE,
      lesson_id UUID REFERENCES learning_course_lessons(id) ON DELETE SET NULL, learner_user_id BIGINT NOT NULL, question VARCHAR(1000) NOT NULL,
      status VARCHAR(8) NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), answered_at TIMESTAMPTZ)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS learning_v8_doubts_course ON learning_v8_doubts(course_id, status)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_doubt_replies(id BIGSERIAL PRIMARY KEY, doubt_id BIGINT NOT NULL REFERENCES learning_v8_doubts(id) ON DELETE CASCADE, author_user_id BIGINT NOT NULL,
      body VARCHAR(2000) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS learning_v8_teach_events(id BIGSERIAL PRIMARY KEY, actor_user_id BIGINT NOT NULL, action VARCHAR(40) NOT NULL, subject_type VARCHAR(16) NOT NULL, subject_ref VARCHAR(24) NOT NULL,
      detail JSONB NOT NULL DEFAULT '{}'::jsonb, at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  }

  // ---- learner practice evidence (reuses learning_practice_submissions / learning_skill_passport_evidence) ----
  function saveEvidence(uid, f) {
    if (!f || !f.dataUrl) return { name: null, mime: null, orig: null };
    const m = String(f.dataUrl).match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/); if (!m || !EVID_MIME[m[1].toLowerCase()]) bad('Add a JPG, PNG, WEBP or PDF file.');
    const raw = Buffer.from(m[2], 'base64'); if (raw.length > 4 * 1024 * 1024) bad('The file must be 4 MB or smaller.');
    fs.mkdirSync(EVID_DIR, { recursive: true }); const name = `${uid}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${EVID_MIME[m[1].toLowerCase()]}`;
    fs.writeFileSync(path.join(EVID_DIR, name), raw); return { name, mime: m[1].toLowerCase(), orig: line(f.name || 'evidence', 120) };
  }
  const workId = async (ref) => (RE.WRK.test(String(ref)) ? key(ref, 'LWRK') : null);
  const workDto = (r) => ({ status: r.status, score: r.status === 'APPROVED' || r.status === 'CHANGES_REQUIRED' || r.status === 'REJECTED' ? r.score : null, feedback: r.teacher_feedback || null, note: r.learner_note || null, file_name: r.evidence_original_name || null, submitted_at: iso(r.submitted_at), reviewed_at: iso(r.reviewed_at) });
  const audit = (uid, action, type, ref, detail, db = pool) => db.query(`INSERT INTO learning_v8_teach_events(actor_user_id,action,subject_type,subject_ref,detail) VALUES($1,$2,$3,$4,$5::jsonb)`, [uid, action, type, String(ref), JSON.stringify(detail || {})]);
  const bad = (m, c = 'INVALID_INPUT', s = 400) => { throw new Bad(s, c, m); };
  const must = (v, f, min, max) => { const t = line(v, max + 1); if (t.length < min || t.length > max) bad(`Check ${f}.`); return t; };
  const body = (v, f, min, max) => { const t = text(v, max + 1); if (t.length < min || t.length > max) bad(`Check ${f}.`); return t; };
  const own = async (crs, uid) => {
    const cid = RE.CRS.test(String(crs)) ? await key(crs, 'LCRS') : null; const c = cid ? (await pool.query(`SELECT * FROM learning_courses WHERE id=$1 AND v8_teacher_user_id=$2 AND is_active`, [cid, uid])).rows[0] : null;
    if (!c) bad('Not your course.', 'NOT_FOUND', 404); return c;
  };
  const ownLesson = async (lsn, uid) => {
    const lid = RE.LSN.test(String(lsn)) ? await key(lsn, 'LLSN') : null;
    const l = lid ? (await pool.query(`SELECT l.*, m.course_id FROM learning_course_lessons l JOIN learning_course_modules m ON m.id=l.module_id JOIN learning_courses c ON c.id=m.course_id WHERE l.id=$1 AND l.is_active AND c.v8_teacher_user_id=$2 AND c.is_active`, [lid, uid])).rows[0] : null;
    if (!l) bad('Not your lesson.', 'NOT_FOUND', 404); return l;
  };
  const ownQuiz = async (qz, uid, lock) => {
    const z = RE.QZ.test(String(qz)) ? (await pool.query(`SELECT z.* FROM learning_v8_quizzes z JOIN learning_courses c ON c.id=z.course_id WHERE z.public_code=$1 AND c.v8_teacher_user_id=$2 AND c.is_active${lock ? ' FOR UPDATE OF z' : ''}`, [qz, uid])).rows[0] : null;
    if (!z) bad('Not your quiz.', 'NOT_FOUND', 404); return z;
  };
  const ownBatch = async (b, uid) => { const r = RE.BCH.test(String(b)) ? (await pool.query(`SELECT * FROM learning_v8_batches WHERE public_code=$1 AND teacher_user_id=$2`, [b, uid])).rows[0] : null; if (!r) bad('Not your batch.', 'NOT_FOUND', 404); return r; };
  const outline = async (c) => { const ls = await lessonsOf(c.id); const lc = await Promise.all(ls.map((l) => code('LLSN', l.id))); return ls.map((l, i) => ({ public_key: lc[i], title: l.title, minutes: Number(l.duration_minutes) || 0, preview: Boolean(l.is_preview), number: i + 1 })); };
  async function firstModule(c) {
    const m = (await pool.query(`SELECT id FROM learning_course_modules WHERE course_id=$1 AND is_active ORDER BY sort_order, created_at LIMIT 1`, [c.id])).rows[0];
    return m ? m.id : (await pool.query(`INSERT INTO learning_course_modules(course_id,title,sort_order) VALUES($1,'Lessons',0) RETURNING id`, [c.id])).rows[0].id;
  }
  async function recount(courseId) { await pool.query(`UPDATE learning_courses SET duration_minutes=COALESCE((SELECT SUM(l.duration_minutes) FROM learning_course_lessons l JOIN learning_course_modules m ON m.id=l.module_id WHERE m.course_id=$1 AND l.is_active AND m.is_active),0), updated_at=NOW() WHERE id=$1`, [courseId]); }
  const lessonFields = (b, partial) => {
    const o = {}; const has = (k) => b[k] !== undefined;
    if (!partial || has('title')) o.title = must(b.title, 'the lesson title', 1, 120);
    if (!partial || has('body')) o.body = body(b.body, 'the lesson text', 1, 8000);
    if (has('minutes') || !partial) { const n = Number(b.minutes === undefined ? 5 : b.minutes); if (!Number.isInteger(n) || n < 1 || n > 240) bad('Check the minutes (1 to 240).'); o.minutes = n; }
    if (has('tip')) o.tip = line(b.tip, 300) || null; if (has('practice')) o.practice = text(b.practice, 600) || null; if (has('preview')) o.preview = Boolean(b.preview);
    return o;
  };
  const quizDto = (z, qs, withAnswers) => ({ public_key: z.public_code, title: z.title, pass_percent: z.pass_percent, status: z.status, lesson: undefined,
    questions: qs.map((q) => ({ position: q.position, prompt: q.prompt, options: q.options, ...(withAnswers ? { correct: q.correct_index, explanation: q.explanation || null } : {}) })) });
  const DAYS = (v) => { const d = [...new Set((Array.isArray(v) ? v : []).map(Number))]; if (!d.length || d.length > 7 || d.some((x) => !Number.isInteger(x) || x < 0 || x > 6)) bad('Choose the days of the week (0 = Sunday … 6 = Saturday).'); return d.sort(); };
  const dayStr = (v, f) => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) bad(`Check ${f}.`); return v; };
  const batchDto = (b, extra) => ({ public_key: b.public_code, title: b.title, capacity: b.capacity, days: b.days_of_week, start_date: typeof b.start_date === 'string' ? b.start_date : b.start_date.toISOString().slice(0, 10),
    end_date: b.end_date ? (typeof b.end_date === 'string' ? b.end_date : b.end_date.toISOString().slice(0, 10)) : null, start_time: String(b.start_time).slice(0, 5), minutes: b.duration_minutes, timezone: b.timezone, status: b.status, ...extra });

  async function teacherSide(req, res, p, uid) {
    let m;
    if ((m = p.match(/^\/api\/v8\/learn\/teach\/courses\/(CRS-[0-9A-F]{12})\/(edit|outline|lessons|lessons\/order|quizzes)$/))) {
      const c = await own(m[1], uid); const act = m[2];
      if (act === 'outline' && req.method === 'GET') return ok(res, { course: { public_key: m[1], title: c.title, status: c.publish_status === 'PUBLISHED' ? 'published' : 'draft', category: c.category, level: c.level, language: c.language, tagline: c.tagline || '', description: c.description || '', outcomes: c.outcomes || [] }, lessons: await outline(c), categories: CAT, levels: LVL }), true;
      if (act === 'edit' && req.method === 'POST') {
        const b = await getBody(req).catch(() => ({})); const set = []; const val = []; const add = (col, v) => { val.push(v); set.push(`${col}=$${val.length + 1}`); };
        if (b.title !== undefined) add('title', must(b.title, 'the title', 1, 120)); if (b.tagline !== undefined) add('tagline', line(b.tagline, 200) || null); if (b.description !== undefined) add('description', text(b.description, 2000) || null);
        if (b.category !== undefined) { if (!CAT.includes(b.category)) bad('Choose a category from the list.'); add('category', b.category); } if (b.level !== undefined) { if (!LVL.includes(b.level)) bad('Choose a level from the list.'); add('level', b.level); }
        if (b.language !== undefined) add('language', line(b.language, 40) || 'English'); if (b.outcomes !== undefined) add('outcomes', JSON.stringify((Array.isArray(b.outcomes) ? b.outcomes : []).map((x) => line(x, 140)).filter(Boolean).slice(0, 6)));
        if (b.price !== undefined) bad('Price changes are not available yet.', 'PRICE_LOCKED', 409);
        if (!set.length) bad('Nothing to change.');
        await pool.query(`UPDATE learning_courses SET ${set.join(', ')}, updated_at=NOW() WHERE id=$1`, [c.id, ...val]); await audit(uid, 'course.edited', 'course', m[1], { fields: set.map((s) => s.split('=')[0]) });
        return ok(res, { edited: true, course: { public_key: m[1] } }), true;
      }
      if (act === 'lessons' && req.method === 'POST') {
        const f = lessonFields(await getBody(req).catch(() => ({})), false); const mid = await firstModule(c);
        const n = (await pool.query(`SELECT COALESCE(MAX(l.sort_order),-1)+1 n FROM learning_course_lessons l JOIN learning_course_modules m ON m.id=l.module_id WHERE m.course_id=$1`, [c.id])).rows[0].n;
        if (Number((await pool.query(`SELECT COUNT(*) n FROM learning_course_lessons l JOIN learning_course_modules m ON m.id=l.module_id WHERE m.course_id=$1 AND l.is_active`, [c.id])).rows[0].n) >= 60) bad('A course can have up to 60 lessons.', 'LIMIT', 409);
        const id = (await pool.query(`INSERT INTO learning_course_lessons(module_id,title,lesson_type,content_text,duration_minutes,grandma_tip,practice_task,sort_order,is_preview) VALUES($1,$2,'TEXT',$3,$4,$5,$6,$7,$8) RETURNING id`, [mid, f.title, f.body, f.minutes, f.tip || null, f.practice || null, n, Boolean(f.preview)])).rows[0].id;
        await recount(c.id); const lc = await code('LLSN', id); await audit(uid, 'lesson.created', 'lesson', lc); return ok(res, { lesson: { public_key: lc, title: f.title } }, 201), true;
      }
      if (act === 'lessons/order' && req.method === 'POST') {
        const b = await getBody(req).catch(() => ({})); const ls = await lessonsOf(c.id); const codes = await Promise.all(ls.map((l) => code('LLSN', l.id))); const want = Array.isArray(b.order) ? b.order.map(String) : [];
        if (want.length !== codes.length || new Set(want).size !== want.length || !want.every((x) => codes.includes(x))) bad('Send every lesson of this course exactly once.');
        const client = await pool.connect();
        try { await client.query('BEGIN'); const byCode = new Map(codes.map((x, i) => [x, ls[i].id])); const mid = await firstModule(c);
          for (let i = 0; i < want.length; i++) await client.query(`UPDATE learning_course_lessons SET sort_order=$2, module_id=$3, updated_at=NOW() WHERE id=$1`, [byCode.get(want[i]), i, mid]);
          await client.query('COMMIT'); } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
        await audit(uid, 'lessons.reordered', 'course', m[1]); return ok(res, { lessons: await outline(c) }), true;
      }
      if (act === 'quizzes' && req.method === 'GET') {
        const rows = (await pool.query(`SELECT z.*, (SELECT COUNT(*)::int FROM learning_v8_quiz_questions q WHERE q.quiz_id=z.id) n FROM learning_v8_quizzes z WHERE z.course_id=$1 ORDER BY z.id`, [c.id])).rows;
        return ok(res, { quizzes: rows.map((z) => ({ public_key: z.public_code, title: z.title, status: z.status, pass_percent: z.pass_percent, questions: z.n })) }), true;
      }
      if (act === 'quizzes' && req.method === 'POST') {
        const b = await getBody(req).catch(() => ({})); const title = must(b.title, 'the quiz title', 1, 120); const pass = b.pass_percent === undefined ? 60 : Number(b.pass_percent); if (!Number.isInteger(pass) || pass < 1 || pass > 100) bad('Check the pass mark (1 to 100).');
        let lid = null; if (b.lesson) { const l = await ownLesson(b.lesson, uid); if (String(l.course_id) !== String(c.id)) bad('That lesson is in another course.'); lid = l.id; }
        for (let k = 0; k < 5; k++) { const cd = newCode('QZ'); try { await pool.query(`INSERT INTO learning_v8_quizzes(public_code,course_id,lesson_id,title,pass_percent,created_by) VALUES($1,$2,$3,$4,$5,$6)`, [cd, c.id, lid, title, pass, uid]); await audit(uid, 'quiz.created', 'quiz', cd); return ok(res, { quiz: { public_key: cd, title, status: 'draft', pass_percent: pass } }, 201), true; } catch (e) { if (e.code !== '23505') throw e; } }
        bad('Try again.', 'CODE_FAILED', 500);
      }
    }
    if ((m = p.match(/^\/api\/v8\/learn\/teach\/lessons\/(LSN-[0-9A-F]{12})\/(edit|remove)$/)) && req.method === 'POST') {
      const l = await ownLesson(m[1], uid);
      if (m[2] === 'edit') {
        const f = lessonFields(await getBody(req).catch(() => ({})), true); const set = []; const val = []; const add = (col, v) => { val.push(v); set.push(`${col}=$${val.length + 1}`); };
        if (f.title !== undefined) add('title', f.title); if (f.body !== undefined) add('content_text', f.body); if (f.minutes !== undefined) add('duration_minutes', f.minutes); if (f.tip !== undefined) add('grandma_tip', f.tip); if (f.practice !== undefined) add('practice_task', f.practice); if (f.preview !== undefined) add('is_preview', f.preview);
        if (!set.length) bad('Nothing to change.');
        await pool.query(`UPDATE learning_course_lessons SET ${set.join(', ')}, updated_at=NOW() WHERE id=$1`, [l.id, ...val]); await recount(l.course_id); await audit(uid, 'lesson.edited', 'lesson', m[1]); return ok(res, { edited: true }), true;
      }
      const c = (await pool.query(`SELECT publish_status FROM learning_courses WHERE id=$1`, [l.course_id])).rows[0]; const left = (await lessonsOf(l.course_id)).length;
      if (left <= 1 && c.publish_status === 'PUBLISHED') bad('Unpublish the course before removing its last lesson.', 'LAST_LESSON', 409);
      await pool.query(`UPDATE learning_course_lessons SET is_active=FALSE, updated_at=NOW() WHERE id=$1`, [l.id]); await recount(l.course_id); await audit(uid, 'lesson.removed', 'lesson', m[1]); return ok(res, { removed: true }), true;
    }
    if ((m = p.match(/^\/api\/v8\/learn\/teach\/quizzes\/(QZ-[A-Z2-7]{6})(?:\/(questions|questions\/remove|ready|draft))?$/))) {
      const sub = m[2];
      if (!sub && req.method === 'GET') { const z = await ownQuiz(m[1], uid); const qs = (await pool.query(`SELECT * FROM learning_v8_quiz_questions WHERE quiz_id=$1 ORDER BY position`, [z.id])).rows; return ok(res, { quiz: quizDto(z, qs, true) }), true; }
      if (req.method !== 'POST') return false;
      const client = await pool.connect();
      try {
        await client.query('BEGIN'); const z = (await client.query(`SELECT z.* FROM learning_v8_quizzes z JOIN learning_courses c ON c.id=z.course_id WHERE z.public_code=$1 AND c.v8_teacher_user_id=$2 AND c.is_active FOR UPDATE OF z`, [m[1], uid])).rows[0];
        if (!z) bad('Not your quiz.', 'NOT_FOUND', 404);
        const cnt = async () => (await client.query(`SELECT COUNT(*)::int n FROM learning_v8_quiz_questions WHERE quiz_id=$1`, [z.id])).rows[0].n;
        let out;
        if (sub === 'questions') {
          if (z.status === 'ready') bad('Set the quiz back to draft before changing its questions.', 'NOT_DRAFT', 409);
          const b = await getBody(req).catch(() => ({})); const prompt = must(b.prompt, 'the question', 3, 400); const opts = (Array.isArray(b.options) ? b.options : []).map((o) => line(o, 120)).filter(Boolean);
          if (opts.length < 2 || opts.length > 5 || new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) bad('Give 2 to 5 different options.'); const correct = Number(b.correct); if (!Number.isInteger(correct) || correct < 0 || correct >= opts.length) bad('Choose which option is correct.');
          const n = await cnt(); if (n >= 30) bad('A quiz can have up to 30 questions.', 'LIMIT', 409);
          await client.query(`INSERT INTO learning_v8_quiz_questions(quiz_id,position,prompt,options,correct_index,explanation) VALUES($1,$2,$3,$4::jsonb,$5,$6)`, [z.id, n + 1, prompt, JSON.stringify(opts), correct, line(b.explanation, 300) || null]); out = { added: true, position: n + 1 };
        } else if (sub === 'questions/remove') {
          if (z.status === 'ready') bad('Set the quiz back to draft before changing its questions.', 'NOT_DRAFT', 409);
          const b = await getBody(req).catch(() => ({})); const pos = Number(b.position); const r = await client.query(`DELETE FROM learning_v8_quiz_questions WHERE quiz_id=$1 AND position=$2`, [z.id, pos]);
          if (!r.rowCount) bad('No question at that position.', 'NOT_FOUND', 404); await client.query(`UPDATE learning_v8_quiz_questions SET position=position-1 WHERE quiz_id=$1 AND position>$2`, [z.id, pos]); out = { removed: true };
        } else if (sub === 'ready') {
          if (!(await cnt())) bad('Add at least one question first.', 'EMPTY', 409); await client.query(`UPDATE learning_v8_quizzes SET status='ready', updated_at=NOW() WHERE id=$1`, [z.id]); out = { status: 'ready' };
        } else if (sub === 'draft') { await client.query(`UPDATE learning_v8_quizzes SET status='draft', updated_at=NOW() WHERE id=$1`, [z.id]); out = { status: 'draft' }; }
        else bad('Not found.', 'NOT_FOUND', 404);
        await client.query(`INSERT INTO learning_v8_teach_events(actor_user_id,action,subject_type,subject_ref,detail) VALUES($1,$2,'quiz',$3,'{}')`, [uid, 'quiz.' + (sub === 'questions' ? 'question_added' : sub === 'questions/remove' ? 'question_removed' : sub), m[1]]);
        await client.query('COMMIT'); return ok(res, out, sub === 'questions' ? 201 : 200), true;
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }
    if (p === '/api/v8/learn/teach/batches' && req.method === 'GET') {
      const rows = (await pool.query(`SELECT b.*, c.title course_title, (SELECT COUNT(*)::int FROM learning_v8_batch_members bm WHERE bm.batch_id=b.id AND bm.status='enrolled') enrolled, (SELECT COUNT(*)::int FROM learning_v8_batch_members bm WHERE bm.batch_id=b.id AND bm.status='waitlisted') waitlisted
        FROM learning_v8_batches b JOIN learning_courses c ON c.id=b.course_id WHERE b.teacher_user_id=$1 ORDER BY b.start_date DESC, b.id DESC LIMIT 100`, [uid])).rows;
      const cc = await Promise.all(rows.map((r) => code('LCRS', r.course_id)));
      return ok(res, { batches: rows.map((b, i) => batchDto(b, { course: { public_key: cc[i], title: b.course_title }, enrolled: b.enrolled, waitlisted: b.waitlisted })) }), true;
    }
    if (p === '/api/v8/learn/teach/batches' && req.method === 'POST') {
      const b = await getBody(req).catch(() => ({})); const c = await own(b.course, uid); const title = must(b.title, 'the batch title', 3, 120); const cap = Number(b.capacity); if (!Number.isInteger(cap) || cap < 2 || cap > 100) bad('Check the capacity (2 to 100).');
      const days = DAYS(b.days); const sd = dayStr(b.start_date, 'the start date'); const ed = b.end_date ? dayStr(b.end_date, 'the end date') : null; if (ed && ed < sd) bad('The end date is before the start date.');
      if (typeof b.start_time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.start_time)) bad('Check the start time (HH:MM).'); const mins = Number(b.minutes === undefined ? 60 : b.minutes); if (!Number.isInteger(mins) || mins < 15 || mins > 240) bad('Check the length (15 to 240 minutes).');
      for (let k = 0; k < 5; k++) { const cd = newCode('BCH'); try { await pool.query(`INSERT INTO learning_v8_batches(public_code,course_id,teacher_user_id,title,capacity,days_of_week,start_date,end_date,start_time,duration_minutes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [cd, c.id, uid, title, cap, days, sd, ed, b.start_time, mins]);
        await audit(uid, 'batch.created', 'batch', cd); return ok(res, { batch: { public_key: cd, title, status: 'draft' } }, 201), true; } catch (e) { if (e.code !== '23505') throw e; } }
      bad('Try again.', 'CODE_FAILED', 500);
    }
    if ((m = p.match(/^\/api\/v8\/learn\/teach\/batches\/(BCH-[A-Z2-7]{6})(?:\/(status))?$/))) {
      const b = await ownBatch(m[1], uid);
      if (!m[2] && req.method === 'GET') {
        const mem = (await pool.query(`SELECT bm.status, bm.created_at, ${authorCols('bm.user_id', 'l_')} FROM learning_v8_batch_members bm ${authorJoins('bm.user_id', 'l_')} WHERE bm.batch_id=$1 AND bm.status<>'left' ORDER BY bm.id`, [b.id])).rows;
        return ok(res, { batch: batchDto(b, { members: mem.map((r) => ({ learner: authorDto(r, 'l_'), status: r.status, joined_at: iso(r.created_at) })) }) }), true;
      }
      if (m[2] === 'status' && req.method === 'POST') {
        const to = String((await getBody(req).catch(() => ({}))).to || ''); const T = { draft: ['open', 'cancelled'], open: ['paused', 'completed', 'cancelled'], paused: ['open', 'completed', 'cancelled'], completed: [], cancelled: [] };
        if (!(T[b.status] || []).includes(to)) bad(`A ${b.status} batch cannot become ${to || 'that'}.`, 'BAD_TRANSITION', 409);
        const pub = (await pool.query(`SELECT publish_status FROM learning_courses WHERE id=$1`, [b.course_id])).rows[0];
        if (to === 'open' && pub.publish_status !== 'PUBLISHED') bad('Publish the course before opening a batch.', 'COURSE_NOT_PUBLISHED', 409);
        await pool.query(`UPDATE learning_v8_batches SET status=$2, updated_at=NOW() WHERE id=$1`, [b.id, to]); await audit(uid, 'batch.' + to, 'batch', m[1]);
        return ok(res, { status: to }), true;
      }
    }
    if ((m = p.match(/^\/api\/v8\/learn\/teach\/courses\/(CRS-[0-9A-F]{12})\/work$/)) && req.method === 'GET') {
      const c = await own(m[1], uid);
      const rows = (await pool.query(`SELECT ps.id, ps.status, ps.score, ps.teacher_feedback, ps.learner_note, ps.evidence_original_name, ps.evidence_file, ps.submitted_at, ps.reviewed_at, l.id lesson_id, l.title, ${authorCols('ps.user_id', 'w_')}
        FROM learning_practice_submissions ps JOIN learning_course_lessons l ON l.id=ps.lesson_id ${authorJoins('ps.user_id', 'w_')} WHERE ps.course_id=$1 ORDER BY (ps.status IN ('SUBMITTED','UNDER_REVIEW')) DESC, ps.submitted_at DESC LIMIT 100`, [c.id])).rows;
      const cc = await Promise.all(rows.map((r) => code('LLSN', r.lesson_id)));
      const wc = await Promise.all(rows.map((r) => code('LWRK', r.id)));
      return ok(res, { work: rows.map((r, i) => ({ ref: wc[i], lesson: { public_key: cc[i], title: r.title }, learner: authorDto(r, 'w_'), has_file: Boolean(r.evidence_file), ...workDto(r) })) }), true;
    }
    if (p === '/api/v8/learn/teach/work/file' && req.method === 'GET') {
      const ref = await workId(url0(req).searchParams.get('ref')); const r = ref ? (await pool.query(`SELECT ps.evidence_file, ps.evidence_mime FROM learning_practice_submissions ps JOIN learning_courses c ON c.id=ps.course_id WHERE ps.id=$1 AND c.v8_teacher_user_id=$2`, [ref, uid])).rows[0] : null;
      if (!r || !r.evidence_file) bad('No file here.', 'NOT_FOUND', 404);
      const fp = path.join(EVID_DIR, path.basename(r.evidence_file)); if (!fs.existsSync(fp)) bad('No file here.', 'NOT_FOUND', 404);
      res.writeHead(200, { 'Content-Type': r.evidence_mime || 'application/octet-stream', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' }); res.end(fs.readFileSync(fp)); return true;
    }
    if (p === '/api/v8/learn/teach/work/review' && req.method === 'POST') {
      const b = await getBody(req).catch(() => ({})); const decision = String(b.decision || '').toUpperCase();
      if (!['APPROVED', 'CHANGES_REQUIRED', 'REJECTED'].includes(decision)) bad('Choose approve, ask for changes or decline.');
      const score = b.score == null || b.score === '' ? null : Number(b.score); if (score != null && (!Number.isInteger(score) || score < 0 || score > 100)) bad('Score must be 0 to 100.');
      const fb = b.feedback == null ? '' : text(b.feedback, 801); if (fb.length > 800) bad('Keep feedback under 800 characters.'); if (decision !== 'APPROVED' && fb.length < 3) bad('Tell the learner what to change.');
      const ref = await workId(b.ref);
      const sub = ref ? (await pool.query(`SELECT ps.*, l.title FROM learning_practice_submissions ps JOIN learning_courses c ON c.id=ps.course_id JOIN learning_course_lessons l ON l.id=ps.lesson_id WHERE ps.id=$1 AND c.v8_teacher_user_id=$2`, [ref, uid])).rows[0] : null;
      if (!sub) bad('Not your learner\'s work.', 'NOT_FOUND', 404);
      const tp = (await pool.query(`SELECT id FROM learning_teacher_profiles WHERE user_id=$1 AND application_status='APPROVED' LIMIT 1`, [uid])).rows[0];
      if (decision === 'APPROVED' && !tp) bad('Only an approved HOWDI teacher profile can verify work.', 'TEACHER_PROFILE_REQUIRED', 409);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`UPDATE learning_practice_submissions SET status=$2, score=$3, teacher_feedback=$4, reviewed_by=$5, reviewed_at=NOW(), updated_at=NOW() WHERE id=$1`, [ref, decision, score, fb || null, tp ? tp.id : null]);
        if (decision === 'APPROVED') await client.query(`INSERT INTO learning_skill_passport_evidence(user_id,course_id,evidence_type,evidence_ref,title,skill_label,score,verification_status,verified_by,verified_at,metadata) VALUES($1,$2,'PRACTICE',$3,$4,$5,$6,'VERIFIED',$7,NOW(),$8::jsonb)
          ON CONFLICT(user_id,evidence_type,evidence_ref) DO UPDATE SET title=EXCLUDED.title, skill_label=EXCLUDED.skill_label, score=EXCLUDED.score, verification_status='VERIFIED', verified_by=EXCLUDED.verified_by, verified_at=NOW(), metadata=EXCLUDED.metadata`,
          [sub.user_id, sub.course_id, ref, line(`Practice · ${sub.title}`, 200), line(sub.title, 120), score, tp.id, JSON.stringify({ feedback: fb || null })]);
        else await client.query(`UPDATE learning_skill_passport_evidence SET verification_status='REVOKED' WHERE evidence_type='PRACTICE' AND evidence_ref=$1`, [ref]);
        // Status, verified/revoked passport evidence and its audit must commit together.
        await audit(uid, 'work.' + decision.toLowerCase(), 'work', b.ref, { score }, client);
        await client.query('COMMIT');
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
      await notify(Number(sub.user_id), 'LEARN_WORK_REVIEWED', decision === 'APPROVED' ? 'Your work was approved' : decision === 'CHANGES_REQUIRED' ? 'Your teacher asked for changes' : 'Your teacher reviewed your work', line(sub.title, 120), '/learn/work', null);
      return ok(res, { status: decision }), true;
    }
    if (p === '/api/v8/learn/teach/doubts' && req.method === 'GET') {
      const st = url0(req).searchParams.get('status'); const f = ['open', 'answered', 'closed'].includes(st) ? st : null;
      const rows = (await pool.query(`SELECT d.public_code, d.question, d.status, d.created_at, d.answered_at, d.course_id, c.title course_title, l.title lesson_title, ${authorCols('d.learner_user_id', 'l_')},
          (SELECT COUNT(*)::int FROM learning_v8_doubt_replies r WHERE r.doubt_id=d.id) replies
        FROM learning_v8_doubts d JOIN learning_courses c ON c.id=d.course_id AND c.v8_teacher_user_id=$1 LEFT JOIN learning_course_lessons l ON l.id=d.lesson_id ${authorJoins('d.learner_user_id', 'l_')}
        WHERE ($2::text IS NULL OR d.status=$2) ORDER BY (d.status='open') DESC, d.created_at DESC LIMIT 100`, [uid, f])).rows;
      const cc = await Promise.all(rows.map((r) => code('LCRS', r.course_id)));
      return ok(res, { doubts: rows.map((r, i) => ({ public_key: r.public_code, question: r.question, status: r.status, asked_at: iso(r.created_at), answered_at: iso(r.answered_at), learner: authorDto(r, 'l_'), course: { public_key: cc[i], title: r.course_title }, lesson: r.lesson_title || null, replies: r.replies })) }), true;
    }
    if ((m = p.match(/^\/api\/v8\/learn\/teach\/doubts\/(DBT-[A-Z2-7]{6})(?:\/(reply|close))?$/))) {
      const d = (await pool.query(`SELECT d.* FROM learning_v8_doubts d JOIN learning_courses c ON c.id=d.course_id WHERE d.public_code=$1 AND c.v8_teacher_user_id=$2`, [m[1], uid])).rows[0];
      if (!d) bad('Not your learners\' doubt.', 'NOT_FOUND', 404);
      if (!m[2] && req.method === 'GET') {
        const rs = (await pool.query(`SELECT r.body, r.created_at, (r.author_user_id=$2) AS mine FROM learning_v8_doubt_replies r WHERE r.doubt_id=$1 ORDER BY r.id`, [d.id, uid])).rows;
        return ok(res, { doubt: { public_key: d.public_code, question: d.question, status: d.status, asked_at: iso(d.created_at), thread: rs.map((r) => ({ from: r.mine ? 'teacher' : 'learner', body: r.body, at: iso(r.created_at) })) } }), true;
      }
      if (m[2] === 'reply' && req.method === 'POST') {
        if (d.status === 'closed') bad('This doubt is closed.', 'CLOSED', 409); const txt = body((await getBody(req).catch(() => ({}))).body, 'your reply', 1, 2000);
        await pool.query(`INSERT INTO learning_v8_doubt_replies(doubt_id,author_user_id,body) VALUES($1,$2,$3)`, [d.id, uid, txt]); await pool.query(`UPDATE learning_v8_doubts SET status='answered', answered_at=COALESCE(answered_at,NOW()) WHERE id=$1`, [d.id]);
        await audit(uid, 'doubt.replied', 'doubt', m[1]); await notify(Number(d.learner_user_id), 'LEARN_DOUBT_ANSWERED', 'Your teacher answered your doubt', line(txt, 120), '/learn/mine', null); return ok(res, { status: 'answered' }, 201), true;
      }
      if (m[2] === 'close' && req.method === 'POST') { if (d.status === 'closed') bad('Already closed.', 'CLOSED', 409); await pool.query(`UPDATE learning_v8_doubts SET status='closed' WHERE id=$1`, [d.id]); await audit(uid, 'doubt.closed', 'doubt', m[1]); return ok(res, { status: 'closed' }), true; }
    }
    return false;
  }
  const url0 = (req) => new URL(req.url, 'http://x');

  async function learnerSide(req, res, p, uid) {
    let m;
    const course = async (crs) => { const cid = RE.CRS.test(String(crs)) ? await key(crs, 'LCRS') : null; const c = cid ? (await pool.query(`SELECT * FROM learning_courses WHERE id=$1 AND is_active`, [cid])).rows[0] : null; if (!c) bad('This course isn\'t available.', 'NOT_FOUND', 404);
      if (!(await enrolled(uid, c.id))) bad('Join the course first.', 'ENROLL_REQUIRED', 403); return c; };
    if ((m = p.match(/^\/api\/v8\/learn\/courses\/(CRS-[0-9A-F]{12})\/work$/))) {
      const c = await course(m[1]);
      if (req.method === 'GET') {
        const rows = (await pool.query(`SELECT l.id, l.title, l.practice_task, (lp.status='COMPLETED') done, ps.status, ps.score, ps.teacher_feedback, ps.learner_note, ps.evidence_original_name, ps.submitted_at, ps.reviewed_at
          FROM learning_course_lessons l JOIN learning_course_modules mo ON mo.id=l.module_id AND mo.is_active
          LEFT JOIN learning_lesson_progress lp ON lp.lesson_id=l.id AND lp.user_id=$2 LEFT JOIN learning_practice_submissions ps ON ps.lesson_id=l.id AND ps.user_id=$2
          WHERE mo.course_id=$1 AND l.is_active AND COALESCE(TRIM(l.practice_task),'')<>'' ORDER BY mo.sort_order, mo.created_at, l.sort_order, l.created_at`, [c.id, uid])).rows;
        const cc = await Promise.all(rows.map((r) => code('LLSN', r.id)));
        return ok(res, { tasks: rows.map((r, i) => ({ lesson: { public_key: cc[i], title: r.title }, task: line(r.practice_task, 400), lesson_done: r.done === true, submission: r.status ? workDto(r) : null })) }), true;
      }
      if (req.method === 'POST') {
        const b = await getBody(req).catch(() => ({})); const k = RE.LSN.test(String(b.lesson)) ? await key(b.lesson, 'LLSN') : null;
        const l = k ? (await pool.query(`SELECT l.id, l.title, l.practice_task FROM learning_course_lessons l JOIN learning_course_modules mo ON mo.id=l.module_id WHERE l.id=$1 AND mo.course_id=$2 AND l.is_active AND mo.is_active`, [k, c.id])).rows[0] : null;
        if (!l || !line(l.practice_task, 5)) bad('This lesson has no practice task.', 'NOT_FOUND', 404);
        if (!(await pool.query(`SELECT 1 FROM learning_lesson_progress WHERE user_id=$1 AND lesson_id=$2 AND status='COMPLETED'`, [uid, l.id])).rows[0]) bad('Finish the lesson first.', 'LESSON_NOT_DONE', 409);
        const prev = (await pool.query(`SELECT status FROM learning_practice_submissions WHERE user_id=$1 AND lesson_id=$2`, [uid, l.id])).rows[0];
        if (prev && prev.status === 'APPROVED') bad('This work is already approved.', 'ALREADY_APPROVED', 409);
        const note = b.note == null ? '' : text(b.note, 1001); if (note.length > 1000) bad('Keep the note under 1000 characters.');
        const f = saveEvidence(uid, b.file); if (!f.name && note.length < 3) bad('Add a photo or a short note.');
        const r = (await pool.query(`INSERT INTO learning_practice_submissions(user_id,course_id,lesson_id,evidence_file,evidence_mime,evidence_original_name,learner_note,status,submitted_at,updated_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,'SUBMITTED',NOW(),NOW()) ON CONFLICT(user_id,lesson_id) DO UPDATE SET evidence_file=COALESCE(EXCLUDED.evidence_file,learning_practice_submissions.evidence_file),
          evidence_mime=COALESCE(EXCLUDED.evidence_mime,learning_practice_submissions.evidence_mime), evidence_original_name=COALESCE(EXCLUDED.evidence_original_name,learning_practice_submissions.evidence_original_name),
          learner_note=EXCLUDED.learner_note, status='SUBMITTED', score=NULL, teacher_feedback=NULL, reviewed_by=NULL, submitted_at=NOW(), reviewed_at=NULL, updated_at=NOW() RETURNING *`,
          [uid, c.id, l.id, f.name, f.mime, f.orig, note || null])).rows[0];
        await audit(uid, 'work.submitted', 'lesson', b.lesson, { course: m[1] });
        if (c.v8_teacher_user_id) await notify(Number(c.v8_teacher_user_id), 'LEARN_WORK', 'A learner shared their work', line(l.title, 120), '/learn/teach', null);
        return ok(res, { submission: workDto(r) }, 201), true;
      }
    }
    if ((m = p.match(/^\/api\/v8\/learn\/courses\/(CRS-[0-9A-F]{12})\/(quizzes|batches|doubts)$/))) {
      if (m[2] === 'doubts' && req.method === 'POST') {
        const c = await course(m[1]); const b = await getBody(req).catch(() => ({})); const q = body(b.question, 'your question', 3, 1000); let lid = null;
        if (b.lesson) { const k = RE.LSN.test(String(b.lesson)) ? await key(b.lesson, 'LLSN') : null; const l = k ? (await pool.query(`SELECT l.id FROM learning_course_lessons l JOIN learning_course_modules mm ON mm.id=l.module_id WHERE l.id=$1 AND mm.course_id=$2`, [k, c.id])).rows[0] : null; if (!l) bad('That lesson is not in this course.'); lid = l.id; }
        if (Number((await pool.query(`SELECT COUNT(*) n FROM learning_v8_doubts WHERE learner_user_id=$1 AND created_at > NOW() - interval '1 day'`, [uid])).rows[0].n) >= 10) bad('You have asked a lot today. Try again tomorrow.', 'LIMIT', 429);
        if (!c.v8_teacher_user_id) bad('This course has no teacher to answer doubts.', 'NO_TEACHER', 409);
        for (let k = 0; k < 5; k++) { const cd = newCode('DBT'); try { await pool.query(`INSERT INTO learning_v8_doubts(public_code,course_id,lesson_id,learner_user_id,question) VALUES($1,$2,$3,$4,$5)`, [cd, c.id, lid, uid, q]);
          await notify(Number(c.v8_teacher_user_id), 'LEARN_DOUBT', 'A learner asked a doubt', line(q, 120), '/learn/teach', null); return ok(res, { doubt: { public_key: cd, status: 'open' } }, 201), true; } catch (e) { if (e.code !== '23505') throw e; } }
        bad('Try again.', 'CODE_FAILED', 500);
      }
      if (m[2] === 'quizzes' && req.method === 'GET') {
        const c = await course(m[1]); const rows = (await pool.query(`SELECT z.id, z.public_code, z.title, z.pass_percent, (SELECT COUNT(*)::int FROM learning_v8_quiz_questions q WHERE q.quiz_id=z.id) n,
          (SELECT MAX(a.score*100/a.total) FROM learning_v8_quiz_attempts a WHERE a.quiz_id=z.id AND a.user_id=$2) best FROM learning_v8_quizzes z WHERE z.course_id=$1 AND z.status='ready' ORDER BY z.id`, [c.id, uid])).rows;
        const out = []; for (const z of rows) { const qs = (await pool.query(`SELECT position, prompt, options FROM learning_v8_quiz_questions WHERE quiz_id=$1 ORDER BY position`, [z.id])).rows; out.push({ public_key: z.public_code, title: z.title, pass_percent: z.pass_percent, best_percent: z.best == null ? null : Number(z.best), questions: qs }); }
        return ok(res, { quizzes: out }), true;
      }
      if (m[2] === 'batches' && req.method === 'GET') {
        const c = await course(m[1]); const rows = (await pool.query(`SELECT b.*, (SELECT COUNT(*)::int FROM learning_v8_batch_members bm WHERE bm.batch_id=b.id AND bm.status='enrolled') taken, (SELECT bm.status FROM learning_v8_batch_members bm WHERE bm.batch_id=b.id AND bm.user_id=$2) mine
          FROM learning_v8_batches b WHERE b.course_id=$1 AND b.status IN ('open','paused') ORDER BY b.start_date`, [c.id, uid])).rows;
        return ok(res, { batches: rows.map((b) => batchDto(b, { seats_left: Math.max(0, b.capacity - b.taken), my_status: b.mine || null })) }), true;
      }
    }
    if ((m = p.match(/^\/api\/v8\/learn\/quizzes\/(QZ-[A-Z2-7]{6})\/attempt$/)) && req.method === 'POST') {
      const z = (await pool.query(`SELECT * FROM learning_v8_quizzes WHERE public_code=$1 AND status='ready'`, [m[1]])).rows[0]; if (!z) bad('This quiz isn\'t available.', 'NOT_FOUND', 404);
      if (!(await enrolled(uid, z.course_id))) bad('Join the course first.', 'ENROLL_REQUIRED', 403);
      const qs = (await pool.query(`SELECT * FROM learning_v8_quiz_questions WHERE quiz_id=$1 ORDER BY position`, [z.id])).rows; const a = (await getBody(req).catch(() => ({}))).answers;
      if (!Array.isArray(a) || a.length !== qs.length || a.some((x) => !Number.isInteger(x))) bad('Answer every question.');
      const score = qs.filter((q, i) => a[i] === q.correct_index).length; const pct = Math.round((100 * score) / qs.length); const passed = pct >= z.pass_percent;
      await pool.query(`INSERT INTO learning_v8_quiz_attempts(quiz_id,user_id,score,total,passed) VALUES($1,$2,$3,$4,$5)`, [z.id, uid, score, qs.length, passed]);
      return ok(res, { score, total: qs.length, percent: pct, passed, pass_percent: z.pass_percent, review: qs.map((q, i) => ({ position: q.position, correct: a[i] === q.correct_index, answer: q.correct_index, explanation: q.explanation || null })) }, 201), true;
    }
    if ((m = p.match(/^\/api\/v8\/learn\/batches\/(BCH-[A-Z2-7]{6})\/(join|leave)$/)) && req.method === 'POST') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN'); const b = (await client.query(`SELECT * FROM learning_v8_batches WHERE public_code=$1 FOR UPDATE`, [m[1]])).rows[0]; if (!b) bad('This batch isn\'t available.', 'NOT_FOUND', 404);
        if (!(await enrolled(uid, b.course_id))) bad('Join the course first.', 'ENROLL_REQUIRED', 403);
        const ex = (await client.query(`SELECT id, status FROM learning_v8_batch_members WHERE batch_id=$1 AND user_id=$2 FOR UPDATE`, [b.id, uid])).rows[0]; let out;
        if (m[2] === 'join') {
          if (b.status !== 'open') bad('This batch is not taking learners.', 'NOT_OPEN', 409); if (ex && ex.status !== 'left') { out = { status: ex.status }; } else {
            const taken = (await client.query(`SELECT COUNT(*)::int n FROM learning_v8_batch_members WHERE batch_id=$1 AND status='enrolled'`, [b.id])).rows[0].n; const st = taken >= b.capacity ? 'waitlisted' : 'enrolled';
            if (ex) await client.query(`UPDATE learning_v8_batch_members SET status=$2, created_at=NOW() WHERE id=$1`, [ex.id, st]); else await client.query(`INSERT INTO learning_v8_batch_members(batch_id,user_id,status) VALUES($1,$2,$3)`, [b.id, uid, st]); out = { status: st }; }
        } else {
          if (!ex || ex.status === 'left') bad('You are not in this batch.', 'NOT_FOUND', 404); await client.query(`UPDATE learning_v8_batch_members SET status='left' WHERE id=$1`, [ex.id]);
          if (ex.status === 'enrolled') await client.query(`UPDATE learning_v8_batch_members SET status='enrolled' WHERE id=(SELECT id FROM learning_v8_batch_members WHERE batch_id=$1 AND status='waitlisted' ORDER BY id LIMIT 1)`, [b.id]); out = { status: 'left' };
        }
        await client.query('COMMIT'); return ok(res, out, 201), true;
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }
    if (p === '/api/v8/learn/doubts' && req.method === 'GET') {
      const rows = (await pool.query(`SELECT d.id, d.public_code, d.question, d.status, d.created_at, d.course_id, c.title course_title FROM learning_v8_doubts d JOIN learning_courses c ON c.id=d.course_id WHERE d.learner_user_id=$1 ORDER BY d.created_at DESC LIMIT 50`, [uid])).rows;
      const out = []; for (const d of rows) out.push({ public_key: d.public_code, question: d.question, status: d.status, asked_at: iso(d.created_at), course: { public_key: await code('LCRS', d.course_id), title: d.course_title },
        replies: (await pool.query(`SELECT body, created_at FROM learning_v8_doubt_replies WHERE doubt_id=$1 ORDER BY id`, [d.id])).rows.map((r) => ({ body: r.body, at: iso(r.created_at) })) });
      return ok(res, { doubts: out }), true;
    }
    return false;
  }

  async function handle(req, res, p, uid) {
    try {
      if (p.startsWith('/api/v8/learn/teach/')) {
        if (!/^\/api\/v8\/learn\/teach\/(courses\/CRS-[0-9A-F]{12}\/(edit|outline|lessons|lessons\/order|quizzes|work)|lessons\/|quizzes\/|batches|doubts|work\/)/.test(p)) return false;
        if (!(await isTeacher(uid))) { fail(res, 403, 'TEACHER_ROLE_REQUIRED', 'Apply as a Teacher first. HOWDI approves each teacher.'); return true; }
        return await teacherSide(req, res, p, uid);
      }
      return await learnerSide(req, res, p, uid);
    } catch (e) { if (e instanceof Bad) { fail(res, e.s, e.c, e.message); return true; } throw e; }
  }
  return { ensureSchema, handle };
}
module.exports = { createTeach };
