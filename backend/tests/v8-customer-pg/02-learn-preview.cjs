'use strict';
// Preview on (*_preview database, both flags, not production): the Learn screens' API contract works for free courses,
// paid enrolment is refused with nothing written, identity comes only from the session, no internal id leaks, role
// applications can be drafted and submitted but never approved from the customer side, and HPay stays refused.
const K = require('./lib.cjs');
const { check, api, pool } = K;
const LABEL = 'v8c 02 learn preview';
const CODE = /^CRS-[0-9A-F]{12}$/;

K.run(LABEL, async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  check('server announces the preview', /\[V8 customer preview\] ON/.test(K.serverLog()));
  for (const t of ['howdi_v8_role_apps', 'howdi_v8_role_app_events', 'howdi_v8_learn_payments', 'howdi_v8_refs2']) check(`schema: ${t} created`, await K.tableExists(t));
  check('no ledger table (no money path)', !(await K.tableExists('howdi_v8_ledger')));

  const lina = await K.member('Lina Learner', 'lina_learns');
  const omar = await K.member('Omar Other', 'omar_other');
  const ids = [lina.id, omar.id];
  const free = await K.course('Hand-building basics', { price: 0, lessons: 2 });
  const paid = await K.course('Wheel throwing masterclass', { price: 499, lessons: 1 });
  const draft = await K.course('Unreleased glaze course', { price: 0, lessons: 1, publish: 'DRAFT' });
  const all = [];
  const call = async (m, p, o) => { const r = await api(m, p, o); all.push([`${m} ${p}`, r]); return r; };

  // ---- catalogue (signed out) — contract used by apps/customer/src/v8/learn/V8Learn.jsx
  const list = await call('GET', '/api/v8/learn/courses?q=');
  check('catalogue 200', list.status === 200 && list.json && list.json.status === 'success', `${list.status} ${list.text.slice(0, 200)}`);
  const items = (list.json && (list.json.items || list.json.courses)) || [];
  const freeCard = items.find((c) => c.title === 'Hand-building basics');
  const paidCard = items.find((c) => c.title === 'Wheel throwing masterclass');
  check('catalogue lists published courses with public codes', freeCard && paidCard && CODE.test(freeCard.public_key || '') && CODE.test(paidCard.public_key || ''), JSON.stringify(items).slice(0, 300));
  check('catalogue hides draft courses', !items.some((c) => c.title === 'Unreleased glaze course'));
  check('free/paid flags', freeCard && freeCard.free === true && paidCard && paidCard.free === false);
  const F = freeCard ? freeCard.public_key : 'CRS-000000000000'; const P = paidCard ? paidCard.public_key : 'CRS-000000000000';

  const detail = await call('GET', `/api/v8/learn/courses/${F}`);
  const lessonKeys = ((detail.json && detail.json.course && detail.json.course.modules) || []).flatMap((m) => m.lessons.map((l) => l.public_key));
  check('course detail 200 with locked lesson codes', detail.status === 200 && lessonKeys.length === 2 && lessonKeys.every((k) => /^LSN-[0-9A-F]{12}$/.test(k)), detail.text.slice(0, 200));
  { const raw = await call('GET', `/api/v8/learn/courses/${free.id}`); check('raw UUID course path is not served (no course data)', raw.status !== 200 && !/Hand-building/.test(raw.text), `${raw.status}`); }

  // ---- enrolment
  const anon = await call('POST', `/api/v8/learn/courses/${F}/enroll`, { body: {} });
  check('enrol signed out → 401', anon.status === 401 && anon.json.code === 'SIGN_IN_REQUIRED');
  const spoof = await call('POST', `/api/v8/learn/courses/${F}/enroll`, { token: lina.token, body: { user_id: omar.id, userId: omar.id } });
  check('free enrol → 200 enrolled', spoof.status === 200 && spoof.json.enrolled === true && !spoof.json.paid && spoof.json.receipt === null, spoof.text.slice(0, 200));
  const ent = (await pool.query(`SELECT user_id FROM learning_course_entitlements WHERE course_id=$1`, [free.id])).rows.map((r) => Number(r.user_id));
  check('identity from the session only (client user_id ignored)', ent.length === 1 && ent[0] === lina.id, JSON.stringify(ent));
  const again = await call('POST', `/api/v8/learn/courses/${F}/enroll`, { token: lina.token, body: {} });
  check('repeat enrol is idempotent', again.status === 200 && again.json.already === true);

  const pay = await call('POST', `/api/v8/learn/courses/${P}/enroll`, { token: lina.token, body: { pin: '1234', idem_key: 'k1' } });
  check('paid enrol → 503 PAYMENT_PROVIDER_REQUIRED', pay.status === 503 && pay.json.code === 'PAYMENT_PROVIDER_REQUIRED', pay.text.slice(0, 200));
  const paidRows = (await pool.query(`SELECT (SELECT COUNT(*) FROM learning_course_entitlements WHERE course_id=$1)::int e, (SELECT COUNT(*) FROM user_course_enrollments WHERE course_id=$1)::int u,
    (SELECT COUNT(*) FROM howdi_v8_learn_payments)::int p, (SELECT COUNT(*) FROM howdi_v8_wallets)::int w, (SELECT COUNT(*) FROM howdi_v8_hpay_pins)::int pins`, [paid.id])).rows[0];
  check('paid refusal writes nothing (no entitlement, enrolment, payment, wallet or PIN row)', paidRows.e === 0 && paidRows.u === 0 && paidRows.p === 0 && paidRows.w === 0 && paidRows.pins === 0, JSON.stringify(paidRows));
  check('draft course not enrollable by code guess', (await call('POST', `/api/v8/learn/courses/CRS-0123456789AB/enroll`, { token: lina.token, body: {} })).status === 404);
  check('draft course stays unpublished', (await pool.query(`SELECT publish_status FROM learning_courses WHERE id=$1`, [draft.id])).rows[0].publish_status === 'DRAFT');

  // ---- lessons and progress
  const l1 = await call('GET', `/api/v8/learn/lessons/${lessonKeys[0]}`, { token: lina.token });
  check('enrolled learner opens a lesson', l1.status === 200 && l1.json.lesson && l1.json.lesson.can_complete === true, l1.text.slice(0, 200));
  const other = await call('GET', `/api/v8/learn/lessons/${lessonKeys[0]}`, { token: omar.token });
  check('non-enrolled member blocked (403 ENROLL_REQUIRED)', other.status === 403 && other.json.code === 'ENROLL_REQUIRED');
  const c1 = await call('POST', `/api/v8/learn/lessons/${lessonKeys[0]}/complete`, { token: lina.token, body: {} });
  check('complete lesson 1 → 50%', c1.status === 200 && c1.json.progress === 50 && c1.json.completed === false, c1.text.slice(0, 200));
  const c2 = await call('POST', `/api/v8/learn/lessons/${lessonKeys[1]}/complete`, { token: lina.token, body: {} });
  const cert = c2.json && c2.json.certificate;
  check('complete lesson 2 → 100% + certificate', c2.status === 200 && c2.json.completed === true && cert && /^HOWDI-[0-9A-F]{10}$/.test(cert.code || ''), c2.text.slice(0, 300));
  if (cert) {
    // Public verification is OFF (founder decision 2026-10-22): signed out → 401 and nothing about the learner; the signed-in owner still sees it.
    const anon = await call('GET', `/api/v8/learn/certificates/${cert.code}`);
    check('certificate detail signed out → 401, no learner data', anon.status === 401 && !/lina_learns/.test(anon.text), anon.text.slice(0, 200));
    const verify = await call('GET', `/api/v8/learn/certificates/${cert.code}`, { token: lina.token });
    check('owner sees their certificate: valid, @handle shown, no email/phone', verify.status === 200 && verify.json.certificate.status === 'valid' && /lina_learns/.test(verify.text)
      && !verify.text.includes(lina.email) && !verify.text.includes(lina.phone), verify.text.slice(0, 200));
  }
  const me = await call('GET', '/api/v8/learn/me', { token: lina.token });
  check('learn/me lists the completed course', me.status === 200 && me.json.completed.length === 1 && me.json.active.length === 0 && me.json.teacher === false, me.text.slice(0, 200));
  check('learn/me signed out → 401', (await call('GET', '/api/v8/learn/me')).status === 401);

  // ---- teacher workspace needs an approved TEACHER role
  const teach = await call('POST', '/api/v8/learn/teach/courses', { token: lina.token, body: { title: 'My course', price: 0 } });
  check('teach without approved role → 403', teach.status === 403 && teach.json.code === 'TEACHER_ROLE_REQUIRED');

  // ---- role applications: draft + submit only; approval is admin-only and not routed
  const form = await call('GET', '/api/v8/roles/teacher/application', { token: lina.token });
  check('application form 200', form.status === 200 && form.json.application === null && form.json.form && form.json.form.role === 'teacher');
  const put = await call('PUT', '/api/v8/roles/teacher/application', { token: lina.token, body: { skill: 'Pottery', experience_years: '6', languages: 'Telugu, English', bio: 'Potter for six years.', declaration: true, status: 'approved', user_id: omar.id } });
  check('draft saved; client status ignored', put.status === 200 && put.json.application.status === 'draft' && /^RAP-[0-9A-F]{12}$/.test(put.json.application.public_key), put.text.slice(0, 200));
  const sub = await call('POST', '/api/v8/roles/teacher/application/submit', { token: lina.token, body: {} });
  check('submit → submitted', sub.status === 200 && sub.json.application.status === 'submitted', sub.text.slice(0, 200));
  const apps = (await pool.query(`SELECT user_id, status FROM howdi_v8_role_apps`)).rows;
  check('application belongs to the session user', apps.length === 1 && Number(apps[0].user_id) === lina.id && apps[0].status === 'submitted', JSON.stringify(apps));
  const role = (await pool.query(`SELECT ur.role_status FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code='TEACHER'`, [lina.id])).rows[0];
  check('TEACHER role only PENDING (no self-approval)', role && role.role_status === 'PENDING', JSON.stringify(role));
  check('resubmit blocked', (await call('POST', '/api/v8/roles/teacher/application/submit', { token: lina.token, body: {} })).status === 409);
  const adminQ = await api('GET', '/api/admin/v8/roles/applications', { token: lina.token });
  check('admin role queue refused to a customer token', adminQ.status === 401 && adminQ.json.code === 'ADMIN_SESSION_REQUIRED');
  const adminA = await api('POST', `/api/admin/v8/roles/${put.json.application.public_key}/approve`, { token: lina.token, body: {} });
  check('admin approval refused to a customer token', adminA.status === 401);
  check('still PENDING after approval attempt', (await pool.query(`SELECT ur.role_status FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code='TEACHER'`, [lina.id])).rows[0].role_status === 'PENDING');
  check('unknown role → not served', (await call('GET', '/api/v8/roles/admin/application', { token: lina.token })).status === 404);

  // ---- HPay stays refused inside the preview
  for (const [m, p] of [['GET', '/api/v8/hpay/pin'], ['POST', '/api/v8/hpay/pin'], ['POST', '/api/v8/hpay/qr/pay']]) {
    const r = await api(m, p, { token: lina.token, body: m === 'GET' ? undefined : { pin: '1234', password: 'x' } });
    check(`${m} ${p} → 503 HPAY_UNAVAILABLE`, r.status === 503 && r.json.code === 'HPAY_UNAVAILABLE');
  }
  check('still no wallet, PIN or ledger rows', (await pool.query(`SELECT (SELECT COUNT(*) FROM howdi_v8_wallets)::int + (SELECT COUNT(*) FROM howdi_v8_hpay_pins)::int n`)).rows[0].n === 0 && !(await K.tableExists('howdi_v8_ledger')));

  // ---- no internal identifiers in any response
  for (const [name, r] of all) { const h = K.leaks(r, ids); check(`no internal ids: ${name}`, h.length === 0, h.join(', ')); }
  return;
});
