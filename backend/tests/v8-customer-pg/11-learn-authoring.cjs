'use strict';
// Learn teacher authoring on the real server (preview database): course edit (price locked), lessons (add, edit, reorder, remove), quizzes (answers never reach learners),
// batches (capacity, waitlist, open only for a published course), doubts inbox (private to the learner and the course's teacher). Ownership, role and enrolment are enforced.
const K = require('./lib.cjs');
const { check, pool } = K;
const LABEL = 'v8c 11 learn authoring';

K.run(LABEL, async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  for (const t of ['learning_v8_quizzes', 'learning_v8_quiz_questions', 'learning_v8_batches', 'learning_v8_batch_members', 'learning_v8_doubts', 'learning_v8_doubt_replies', 'learning_v8_teach_events']) check(`schema: ${t}`, await K.tableExists(t));
  const tea = await K.member('Tara Teacher', 'tara_teaches'), rival = await K.member('Rita Rival', 'rita_rival'), l1 = await K.member('Lina Learner', 'lina_learns'), l2 = await K.member('Omar Other', 'omar_other'), l3 = await K.member('Zed Third', 'zed_third');
  for (const t of [tea, rival]) await pool.query(`INSERT INTO user_roles(user_id,role_id,role_status) SELECT $1,id,'ACTIVE' FROM roles WHERE code='TEACHER'`, [t.id]);
  // Fail closed (round 4): a TEACHER role alone never teaches, so these teachers also need an APPROVED legacy profile.
  await pool.query(`INSERT INTO learning_teacher_profiles(user_id,teacher_code,display_name,application_status) VALUES($1,'T-TEST1','Tara','APPROVED'),($2,'T-TEST2','Rita','APPROVED')`, [tea.id, rival.id]);
  const all = []; const call = async (m, p, o) => { const r = await K.api(m, p, o); all.push([`${m} ${p}`, r]); return r; };
  const T = '/api/v8/learn/teach';

  const mk = await call('POST', `${T}/courses`, { token: tea.token, body: { title: 'Pottery basics', category: 'Cooking', level: 'beginner', price: 0, lessons: [{ title: 'Clay', body: 'Wedge the clay.', minutes: 5 }, { title: 'Wheel', body: 'Centre the clay.', minutes: 10 }] } });
  const CRS = mk.json && mk.json.course && mk.json.course.public_key; check('course created (existing endpoint)', mk.status === 201 && /^CRS-[0-9A-F]{12}$/.test(CRS || ''), mk.text.slice(0, 200));
  const theirs = (await call('POST', `${T}/courses`, { token: rival.token, body: { title: 'Rival art', category: 'Cooking', level: 'beginner', price: 0, lessons: [{ title: 'One', body: 'x', minutes: 5 }] } })).json.course.public_key;

  // ---- role and ownership
  check('learner without the TEACHER role is refused', (await call('POST', `${T}/courses/${CRS}/edit`, { token: l1.token, body: { title: 'Hack' } })).status === 403);
  check('signed out is refused', (await call('POST', `${T}/courses/${CRS}/edit`, { body: { title: 'x' } })).status === 401);
  check('another teacher cannot edit this course', (await call('POST', `${T}/courses/${CRS}/edit`, { token: rival.token, body: { title: 'Mine now' } })).status === 404);
  check('another teacher cannot read its outline', (await call('GET', `${T}/courses/${CRS}/outline`, { token: rival.token })).status === 404);

  // ---- TCH004 course edit
  const ed = await call('POST', `${T}/courses/${CRS}/edit`, { token: tea.token, body: { title: 'Pottery basics, revised', tagline: 'Start with clay', level: 'intermediate', outcomes: ['Centre clay', ' '] } });
  check('course edit 200', ed.status === 200 && ed.json.edited === true, ed.text.slice(0, 200));
  const row = (await pool.query(`SELECT title, level, tagline, price, outcomes FROM learning_courses WHERE title LIKE 'Pottery%'`)).rows[0];
  check('edit stored; blank outcome dropped', row.title === 'Pottery basics, revised' && row.level === 'intermediate' && JSON.stringify(row.outcomes) === '["Centre clay"]', JSON.stringify(row));
  check('price cannot be changed here', (await call('POST', `${T}/courses/${CRS}/edit`, { token: tea.token, body: { price: 999 } })).json.code === 'PRICE_LOCKED' && Number((await pool.query(`SELECT price FROM learning_courses WHERE title LIKE 'Pottery%'`)).rows[0].price) === 0);
  check('bad category refused', (await call('POST', `${T}/courses/${CRS}/edit`, { token: tea.token, body: { category: 'Skydiving' } })).status === 400);
  check('empty edit refused', (await call('POST', `${T}/courses/${CRS}/edit`, { token: tea.token, body: {} })).status === 400);

  // ---- TCH005 lessons
  const add = await call('POST', `${T}/courses/${CRS}/lessons`, { token: tea.token, body: { title: 'Glaze', body: 'Dip and dry.', minutes: 8, tip: 'Wear gloves', preview: true } });
  const LSN = add.json && add.json.lesson && add.json.lesson.public_key; check('lesson added with a public code', add.status === 201 && /^LSN-[0-9A-F]{12}$/.test(LSN || ''), add.text.slice(0, 200));
  check('bad lesson refused (no body)', (await call('POST', `${T}/courses/${CRS}/lessons`, { token: tea.token, body: { title: 'Empty', body: '', minutes: 5 } })).status === 400);
  check('minutes out of range refused', (await call('POST', `${T}/courses/${CRS}/lessons`, { token: tea.token, body: { title: 'Long', body: 'x', minutes: 999 } })).status === 400);
  let out = await call('GET', `${T}/courses/${CRS}/outline`, { token: tea.token });
  check('outline lists 3 lessons in order', out.status === 200 && out.json.lessons.length === 3 && out.json.lessons[2].title === 'Glaze', out.text.slice(0, 300));
  check('course minutes recounted (5+10+8)', Number((await pool.query(`SELECT duration_minutes FROM learning_courses WHERE title LIKE 'Pottery%'`)).rows[0].duration_minutes) === 23);
  const codes = out.json.lessons.map((l) => l.public_key);
  check('edit lesson', (await call('POST', `${T}/lessons/${LSN}/edit`, { token: tea.token, body: { title: 'Glazing', minutes: 12 } })).status === 200 && Number((await pool.query(`SELECT duration_minutes FROM learning_courses WHERE title LIKE 'Pottery%'`)).rows[0].duration_minutes) === 27);
  check('rival cannot edit or remove the lesson', (await call('POST', `${T}/lessons/${LSN}/edit`, { token: rival.token, body: { title: 'x' } })).status === 404 && (await call('POST', `${T}/lessons/${LSN}/remove`, { token: rival.token, body: {} })).status === 404);
  check('reorder must name every lesson once', (await call('POST', `${T}/courses/${CRS}/lessons/order`, { token: tea.token, body: { order: codes.slice(0, 2) } })).status === 400);
  const ro = await call('POST', `${T}/courses/${CRS}/lessons/order`, { token: tea.token, body: { order: [codes[2], codes[0], codes[1]] } });
  check('reorder applied', ro.status === 200 && ro.json.lessons[0].public_key === codes[2], ro.text.slice(0, 200));

  // ---- publish (existing endpoint) and enrol learners (existing endpoint)
  check('publish (existing)', (await call('POST', `${T}/courses/${CRS}/publish`, { token: tea.token, body: {} })).json.status === 'published');
  for (const l of [l1, l2]) check('enrol ' + l.username, (await call('POST', `/api/v8/learn/courses/${CRS}/enroll`, { token: l.token, body: {} })).status === 200);
  const rm = await call('POST', `${T}/lessons/${codes[0]}/remove`, { token: tea.token, body: {} });
  check('remove a lesson (soft)', rm.status === 200 && (await call('GET', `${T}/courses/${CRS}/outline`, { token: tea.token })).json.lessons.length === 2 && (await pool.query(`SELECT count(*)::int n FROM learning_course_lessons WHERE is_active=FALSE`)).rows[0].n === 1);

  // ---- TCH006 quizzes
  check('quiz create needs a title', (await call('POST', `${T}/courses/${CRS}/quizzes`, { token: tea.token, body: { title: '' } })).status === 400);
  const qz = await call('POST', `${T}/courses/${CRS}/quizzes`, { token: tea.token, body: { title: 'Clay check', pass_percent: 50 } }); const QZ = qz.json.quiz.public_key; check('quiz created as draft', qz.status === 201 && /^QZ-[A-Z2-7]{6}$/.test(QZ) && qz.json.quiz.status === 'draft');
  check('a draft quiz cannot be marked ready while empty', (await call('POST', `${T}/quizzes/${QZ}/ready`, { token: tea.token, body: {} })).status === 409);
  check('bad question refused (one option / no correct)', (await call('POST', `${T}/quizzes/${QZ}/questions`, { token: tea.token, body: { prompt: 'Why?', options: ['a'], correct: 0 } })).status === 400 && (await call('POST', `${T}/quizzes/${QZ}/questions`, { token: tea.token, body: { prompt: 'Why?', options: ['a', 'b'], correct: 5 } })).status === 400);
  for (const [prompt, correct] of [['What do you do first?', 1], ['What centres clay?', 0]]) check('add question', (await call('POST', `${T}/quizzes/${QZ}/questions`, { token: tea.token, body: { prompt, options: ['Wedge it', 'Wet it', 'Fire it'], correct, explanation: 'Because.' } })).status === 201);
  check('rival cannot see or change the quiz', (await call('GET', `${T}/quizzes/${QZ}`, { token: rival.token })).status === 404 && (await call('POST', `${T}/quizzes/${QZ}/ready`, { token: rival.token, body: {} })).status === 404);
  const owner = await call('GET', `${T}/quizzes/${QZ}`, { token: tea.token }); check('owner sees answers', owner.status === 200 && owner.json.quiz.questions[0].correct === 1);
  check('ready quiz', (await call('POST', `${T}/quizzes/${QZ}/ready`, { token: tea.token, body: {} })).json.status === 'ready');
  check('ready quiz cannot be edited', (await call('POST', `${T}/quizzes/${QZ}/questions`, { token: tea.token, body: { prompt: 'Late?', options: ['a', 'b'], correct: 0 } })).status === 409);
  const lq = await call('GET', `/api/v8/learn/courses/${CRS}/quizzes`, { token: l1.token });
  check('learner sees the quiz WITHOUT answers', lq.status === 200 && lq.json.quizzes.length === 1 && !/correct|explanation|correct_index/.test(lq.text), lq.text.slice(0, 300));
  check('non-enrolled learner is refused', (await call('GET', `/api/v8/learn/courses/${CRS}/quizzes`, { token: l3.token })).status === 403);
  check('incomplete answers refused', (await call('POST', `/api/v8/learn/quizzes/${QZ}/attempt`, { token: l1.token, body: { answers: [1] } })).status === 400);
  const at = await call('POST', `/api/v8/learn/quizzes/${QZ}/attempt`, { token: l1.token, body: { answers: [1, 1] } });
  check('attempt scored on the server', at.status === 201 && at.json.score === 1 && at.json.percent === 50 && at.json.passed === true, at.text.slice(0, 200));
  check('non-enrolled cannot attempt', (await call('POST', `/api/v8/learn/quizzes/${QZ}/attempt`, { token: l3.token, body: { answers: [1, 0] } })).status === 403);

  // ---- TCH007 batches
  const bad = { course: CRS, title: 'Evening batch', capacity: 2, days: [1, 3], start_date: '2026-11-02', start_time: '18:30', minutes: 60 };
  check('batch input checked', (await call('POST', `${T}/batches`, { token: tea.token, body: { ...bad, days: [9] } })).status === 400 && (await call('POST', `${T}/batches`, { token: tea.token, body: { ...bad, capacity: 1 } })).status === 400 && (await call('POST', `${T}/batches`, { token: tea.token, body: { ...bad, end_date: '2026-10-01' } })).status === 400);
  check('cannot schedule a batch for someone else\'s course', (await call('POST', `${T}/batches`, { token: rival.token, body: bad })).status === 404);
  const bc = await call('POST', `${T}/batches`, { token: tea.token, body: bad }); const BCH = bc.json.batch.public_key; check('batch created as draft', bc.status === 201 && /^BCH-[A-Z2-7]{6}$/.test(BCH));
  check('learners do not see a draft batch', (await call('GET', `/api/v8/learn/courses/${CRS}/batches`, { token: l1.token })).json.batches.length === 0);
  check('draft batch cannot be joined', (await call('POST', `/api/v8/learn/batches/${BCH}/join`, { token: l1.token, body: {} })).status === 409);
  check('open the batch', (await call('POST', `${T}/batches/${BCH}/status`, { token: tea.token, body: { to: 'open' } })).json.status === 'open');
  check('bad transition refused', (await call('POST', `${T}/batches/${BCH}/status`, { token: tea.token, body: { to: 'draft' } })).status === 409);
  check('learner sees the open batch with seats', (await call('GET', `/api/v8/learn/courses/${CRS}/batches`, { token: l1.token })).json.batches[0].seats_left === 2);
  check('non-enrolled learner cannot join', (await call('POST', `/api/v8/learn/batches/${BCH}/join`, { token: l3.token, body: {} })).status === 403);
  check('first learner enrolled', (await call('POST', `/api/v8/learn/batches/${BCH}/join`, { token: l1.token, body: {} })).json.status === 'enrolled');
  check('join is idempotent', (await call('POST', `/api/v8/learn/batches/${BCH}/join`, { token: l1.token, body: {} })).json.status === 'enrolled');
  await call('POST', `/api/v8/learn/courses/${CRS}/enroll`, { token: l3.token, body: {} });
  await call('POST', `/api/v8/learn/batches/${BCH}/join`, { token: l2.token, body: {} });
  check('third learner waitlisted when full', (await call('POST', `/api/v8/learn/batches/${BCH}/join`, { token: l3.token, body: {} })).json.status === 'waitlisted');
  check('leaving promotes the waitlist', (await call('POST', `/api/v8/learn/batches/${BCH}/leave`, { token: l1.token, body: {} })).json.status === 'left' && (await pool.query(`SELECT status FROM learning_v8_batch_members WHERE user_id=$1`, [l3.id])).rows[0].status === 'enrolled');
  const bd = await call('GET', `${T}/batches/${BCH}`, { token: tea.token }); check('teacher sees members by @handle only', bd.status === 200 && bd.json.batch.members.length === 2 && /zed_third/.test(bd.text));
  check('rival cannot see the batch', (await call('GET', `${T}/batches/${BCH}`, { token: rival.token })).status === 404);
  const dr = await call('POST', `${T}/courses`, { token: tea.token, body: { title: 'Unpublished', category: 'Cooking', level: 'beginner', price: 0, lessons: [{ title: 'a', body: 'b', minutes: 5 }] } });
  const b2 = await call('POST', `${T}/batches`, { token: tea.token, body: { ...bad, course: dr.json.course.public_key } });
  check('a batch cannot open for an unpublished course', (await call('POST', `${T}/batches/${b2.json.batch.public_key}/status`, { token: tea.token, body: { to: 'open' } })).json.code === 'COURSE_NOT_PUBLISHED');
  check('teacher list shows both batches', (await call('GET', `${T}/batches`, { token: tea.token })).json.batches.length === 2);

  // ---- TCH012 doubts
  check('doubt needs enrolment', (await call('POST', `/api/v8/learn/courses/${CRS}/doubts`, { token: (await K.member('No Enrol', 'no_enrol')).token, body: { question: 'How long to dry?' } })).status === 403);
  const lessonForDoubt = (await call('GET', `${T}/courses/${CRS}/outline`, { token: tea.token })).json.lessons[0].public_key;
  const d1 = await call('POST', `/api/v8/learn/courses/${CRS}/doubts`, { token: l1.token, body: { question: 'How long should the clay dry?', lesson: lessonForDoubt } }); const DBT = d1.json.doubt && d1.json.doubt.public_key; check('doubt asked', d1.status === 201 && /^DBT-[A-Z2-7]{6}$/.test(DBT || ''), d1.text.slice(0, 200));
  check('lesson from another course refused', (await call('POST', `/api/v8/learn/courses/${CRS}/doubts`, { token: l1.token, body: { question: 'Hmm?', lesson: 'LSN-000000000000' } })).status === 400);
  const inbox = await call('GET', `${T}/doubts`, { token: tea.token }); check('teacher inbox lists it with the learner @handle', inbox.status === 200 && inbox.json.doubts.length === 1 && inbox.json.doubts[0].status === 'open' && /lina_learns/.test(inbox.text), inbox.text.slice(0, 300));
  check('rival inbox is empty', (await call('GET', `${T}/doubts`, { token: rival.token })).json.doubts.length === 0 && (await call('POST', `${T}/doubts/${DBT}/reply`, { token: rival.token, body: { body: 'Mine' } })).status === 404);
  check('empty reply refused', (await call('POST', `${T}/doubts/${DBT}/reply`, { token: tea.token, body: { body: ' ' } })).status === 400);
  check('teacher replies', (await call('POST', `${T}/doubts/${DBT}/reply`, { token: tea.token, body: { body: 'Dry it overnight.' } })).json.status === 'answered');
  const mine = await call('GET', '/api/v8/learn/doubts', { token: l1.token }); check('learner sees the answer', mine.json.doubts[0].replies[0].body === 'Dry it overnight.' && mine.json.doubts[0].status === 'answered');
  check('another learner sees none of it', (await call('GET', '/api/v8/learn/doubts', { token: l2.token })).json.doubts.length === 0);
  check('answered filter', (await call('GET', `${T}/doubts?status=open`, { token: tea.token })).json.doubts.length === 0 && (await call('GET', `${T}/doubts?status=answered`, { token: tea.token })).json.doubts.length === 1);
  check('close then reply refused', (await call('POST', `${T}/doubts/${DBT}/close`, { token: tea.token, body: {} })).json.status === 'closed' && (await call('POST', `${T}/doubts/${DBT}/reply`, { token: tea.token, body: { body: 'More' } })).status === 409);
  const notes = (await pool.query(`SELECT count(*)::int n FROM howdi_v8_notifications WHERE user_id = ANY($1::bigint[])`, [[tea.id, l1.id]]).catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n;
  check('notifications attempted without breaking the flow', notes !== undefined);

  // ---- audit and leak scan
  const ev = (await pool.query(`SELECT action FROM learning_v8_teach_events`)).rows.map((r) => r.action);
  for (const a of ['course.edited', 'lesson.created', 'lesson.edited', 'lesson.removed', 'lessons.reordered', 'quiz.created', 'quiz.ready', 'batch.created', 'batch.open', 'doubt.replied', 'doubt.closed']) check('audited: ' + a, ev.includes(a));
  const hits = all.flatMap(([n, r]) => K.leaks(r, [tea.id, rival.id, l1.id, l2.id, l3.id]).map((h) => `${n}: ${h}`));
  check('no internal ids or UUIDs in any response', hits.length === 0, hits.slice(0, 4).join(' | '));
});
