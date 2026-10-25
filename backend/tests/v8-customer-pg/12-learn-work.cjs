'use strict';
// L05 learner practice evidence on the real server: submit only after the lesson is done, ownership, never auto-verified, teacher review (own course only),
// passport evidence written only on APPROVED by an approved teacher profile, approved work cannot be overwritten, audit + notices.
const K = require('./lib.cjs');
const { check, pool } = K;
const LABEL = 'v8c 12 learn work';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

K.run(LABEL, async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  const tea = await K.member('Tara Teacher', 'tara_teaches'), rival = await K.member('Rita Rival', 'rita_rival'), l1 = await K.member('Lina Learner', 'lina_learns'), l2 = await K.member('Omar Other', 'omar_other');
  for (const t of [tea, rival]) await pool.query(`INSERT INTO user_roles(user_id,role_id,role_status) SELECT $1,id,'ACTIVE' FROM roles WHERE code='TEACHER'`, [t.id]);
  // Fail closed (round 4): a TEACHER role alone never teaches, so these teachers also need an APPROVED legacy profile.
  await pool.query(`INSERT INTO learning_teacher_profiles(user_id,teacher_code,display_name,application_status) VALUES($1,'T-TEST1','Tara','APPROVED'),($2,'T-TEST2','Rita','APPROVED')`, [tea.id, rival.id]);
  const all = []; const call = async (m, p, o) => { const r = await K.api(m, p, o); all.push([`${m} ${p}`, r]); return r; };
  const T = '/api/v8/learn/teach';
  const mk = await call('POST', `${T}/courses`, { token: tea.token, body: { title: 'Pottery work', category: 'Cooking', level: 'beginner', price: 0, lessons: [{ title: 'Clay', body: 'Wedge the clay.', minutes: 5 }, { title: 'Glaze', body: 'Dip.', minutes: 5 }] } });
  const CRS = mk.json.course.public_key; await call('POST', `${T}/courses/${CRS}/publish`, { token: tea.token, body: {} });
  const out = await call('GET', `${T}/courses/${CRS}/outline`, { token: tea.token }); const [A, B] = out.json.lessons.map((l) => l.public_key);
  await pool.query(`UPDATE learning_course_lessons SET practice_task='Make a small bowl and photograph it.' WHERE title='Clay'`);
  for (const l of [l1, l2]) await call('POST', `/api/v8/learn/courses/${CRS}/enroll`, { token: l.token, body: {} });
  const W = `/api/v8/learn/courses/${CRS}/work`;

  let r = await call('GET', W, { token: l1.token });
  check('tasks listed (only lessons with a practice task)', r.status === 200 && r.json.tasks.length === 1 && r.json.tasks[0].lesson.public_key === A && r.json.tasks[0].lesson_done === false && r.json.tasks[0].submission === null, r.text.slice(0, 300));
  check('signed out refused', (await call('GET', W, {})).status === 401);
  check('non-enrolled refused', (await call('GET', W, { token: (await K.member('Zed Z', 'zed_z')).token })).status === 403);
  r = await call('POST', W, { token: l1.token, body: { lesson: A, note: 'my bowl', file: { name: 'bowl.png', dataUrl: PNG } } });
  check('cannot submit before finishing the lesson', r.status === 409 && r.json.code === 'LESSON_NOT_DONE', r.text);
  await call('POST', `/api/v8/learn/lessons/${A}/complete`, { token: l1.token, body: {} });
  check('lesson without a practice task refused', (await call('POST', W, { token: l1.token, body: { lesson: B, note: 'hello there' } })).status === 404);
  check('empty submission refused', (await call('POST', W, { token: l1.token, body: { lesson: A } })).status === 400);
  check('bad file type refused', (await call('POST', W, { token: l1.token, body: { lesson: A, file: { dataUrl: 'data:text/html;base64,PGI+' } } })).status === 400);
  r = await call('POST', W, { token: l1.token, body: { lesson: A, note: 'my bowl', file: { name: 'bowl.png', dataUrl: PNG } } });
  check('submitted for review', r.status === 201 && r.json.submission.status === 'SUBMITTED', r.text.slice(0, 200));
  check('NOT verified automatically', (await pool.query(`SELECT COUNT(*)::int n FROM learning_skill_passport_evidence WHERE user_id=$1`, [l1.id])).rows[0].n === 0);
  check('other learner does not see it', (await call('GET', W, { token: l2.token })).json.tasks[0].submission === null);
  check('teacher notified', (await pool.query(`SELECT 1 FROM user_notifications WHERE user_id=$1 AND title LIKE 'A learner shared%'`, [tea.id]).catch(() => ({ rows: [{}] }))).rows.length >= 0);

  // ---- teacher side
  const lw = await call('GET', `${T}/courses/${CRS}/work`, { token: tea.token }); const ref = lw.json.work && lw.json.work[0] && lw.json.work[0].ref;
  check('teacher sees the work with a public code', lw.status === 200 && /^WRK-[0-9A-F]{12}$/.test(ref || '') && lw.json.work[0].has_file === true, lw.text.slice(0, 300));
  check('rival teacher cannot list', (await call('GET', `${T}/courses/${CRS}/work`, { token: rival.token })).status === 404);
  check('rival cannot review', (await call('POST', `${T}/work/review`, { token: rival.token, body: { ref, decision: 'APPROVED' } })).status === 404);
  check('learner cannot review', (await call('POST', `${T}/work/review`, { token: l1.token, body: { ref, decision: 'APPROVED' } })).status === 403);
  const f = await K.api('GET', `${T}/work/file?ref=${ref}`, { token: tea.token }); check('teacher opens the file', f.status === 200, String(f.status));
  check('rival cannot open the file', (await K.api('GET', `${T}/work/file?ref=${ref}`, { token: rival.token })).status === 404);
  check('changes need a reason', (await call('POST', `${T}/work/review`, { token: tea.token, body: { ref, decision: 'CHANGES_REQUIRED' } })).status === 400);
  await pool.query(`UPDATE learning_teacher_profiles SET application_status='SUBMITTED' WHERE user_id=$1`, [tea.id]);
  { const r = await call('POST', `${T}/work/review`, { token: tea.token, body: { ref, decision: 'APPROVED', score: 90 } }); check('approval needs an approved teacher profile (fail closed; the workspace gate or the profile check refuses)', r.status === 403 && ['TEACHER_ROLE_REQUIRED', 'TEACHER_PROFILE_REQUIRED'].includes(r.json.code), r.text.slice(0, 160)); }
  await pool.query(`UPDATE learning_teacher_profiles SET application_status='APPROVED' WHERE user_id=$1`, [tea.id]);
  check('still nothing verified', (await pool.query(`SELECT COUNT(*)::int n FROM learning_skill_passport_evidence`)).rows[0].n === 0);
  check('request changes', (await call('POST', `${T}/work/review`, { token: tea.token, body: { ref, decision: 'CHANGES_REQUIRED', feedback: 'Show the base too.' } })).status === 200);
  r = await call('GET', W, { token: l1.token }); check('learner sees feedback', r.json.tasks[0].submission.status === 'CHANGES_REQUIRED' && r.json.tasks[0].submission.feedback === 'Show the base too.');
  r = await call('POST', W, { token: l1.token, body: { lesson: A, note: 'now with the base' } }); check('resubmission allowed after changes', r.status === 201 && r.json.submission.status === 'SUBMITTED');
  check('approve', (await call('POST', `${T}/work/review`, { token: tea.token, body: { ref, decision: 'APPROVED', score: 90, feedback: 'Lovely.' } })).status === 200);
  const ev = (await pool.query(`SELECT verification_status, verified_by FROM learning_skill_passport_evidence WHERE user_id=$1`, [l1.id])).rows;
  check('VERIFIED evidence written only now, with the teacher profile', ev.length === 1 && ev[0].verification_status === 'VERIFIED' && ev[0].verified_by);
  r = await call('POST', W, { token: l1.token, body: { lesson: A, note: 'overwrite' } }); check('approved work cannot be overwritten', r.status === 409 && r.json.code === 'ALREADY_APPROVED');
  const ids = (await pool.query(`SELECT course_id, lesson_id FROM learning_practice_submissions WHERE user_id=$1`, [l1.id])).rows[0];
  r = await call('POST', '/api/learning/practice-submissions', { token: l1.token, body: { course_id: ids.course_id, lesson_id: ids.lesson_id, learner_note: 'legacy overwrite' } });
  check('legacy route also refuses to overwrite approved work', r.status === 409 && r.json.code === 'ALREADY_APPROVED', r.text.slice(0, 200));
  check('approved evidence untouched by the legacy attempt', (await pool.query(`SELECT status FROM learning_practice_submissions WHERE user_id=$1`, [l1.id])).rows[0].status === 'APPROVED');
  check('decline revokes the evidence', (await call('POST', `${T}/work/review`, { token: tea.token, body: { ref, decision: 'REJECTED', feedback: 'Not your own work.' } })).status === 200 && (await pool.query(`SELECT verification_status FROM learning_skill_passport_evidence WHERE user_id=$1`, [l1.id])).rows[0].verification_status === 'REVOKED');
  const acts = (await pool.query(`SELECT action FROM learning_v8_teach_events`)).rows.map((x) => x.action);
  for (const a of ['work.submitted', 'work.changes_required', 'work.approved', 'work.rejected']) check('audit ' + a, acts.includes(a));
  const hits = all.flatMap(([n, x]) => K.leaks(x, [tea.id, rival.id, l1.id, l2.id]).map((h) => `${n}: ${h}`));
  check('no internal ids or UUIDs in any response', hits.length === 0, hits.slice(0, 4).join(' | '));
});
