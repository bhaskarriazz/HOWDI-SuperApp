'use strict';
// READ-ONLY AUDIT of the Learn Razorpay endpoints (founder direction 2026-10-21, section C) — NOT part of Shop S3 and NOT a gate.
// Real server + scratch PostgreSQL, synthetic people, DUMMY credentials. No provider call is made or authorised: every request
// below is one the server answers BEFORE it would contact api.razorpay.com (authentication, ownership, state, order-id match,
// signature). The one path that does reach the provider (razorpay-order on an unpaid priced purchase) is deliberately not exercised;
// it is audited from the code (see the evidence package). Answers: do the endpoints operate when credentials are configured?
// SR-01 DEP-011 (22 Oct 2026): the answer is now NO. Legacy Learn payments are closed by a code constant (backend/security-sr01.cjs),
// so with credentials configured every request below answers 503 LEGACY_PAYMENTS_CLOSED before any authentication, ownership,
// signature or provider step, and the status endpoint reports closed with no key id.
const crypto = require('node:crypto');
const K = require('./lib.cjs');
const { check, pool } = K;
async function snapshot() {
  const tables = (await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1`)).rows.map((r) => r.tablename); const s = {};
  for (const t of tables) { const expr = t === 'user_sessions' ? `(to_jsonb(x) - 'last_seen_at')::text` : 'x::text'; const r = (await pool.query(`SELECT COUNT(*)::int n, COALESCE(md5(string_agg(${expr},'|' ORDER BY ${expr})),'') h FROM "${t}" x`)).rows[0]; s[t] = `${r.n}:${r.h}`; }
  return s;
}
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((t) => a[t] !== b[t]);
const API = '/api/learning';
K.run('v8c 10 learn razorpay audit (read-only)', async () => {
  // ---- phase 1: credentials NOT configured ----
  let ok = await K.startWith({ RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '' }); check('server starts (no credentials)', ok, K.serverLog().slice(-300)); if (!ok) return;
  const A = await K.member('Alice A', 'alice_rz'), B = await K.member('Bob B', 'bob_rz');
  const paidCourse = await K.course('Paid pottery', { price: 499 });
  const mk = async (u, code, status = 'PENDING', pstatus = 'PENDING', checkout = null, price = 499, course = paidCourse) => String((await pool.query(`INSERT INTO learning_course_purchases(purchase_code,user_id,course_id,list_price,payable_amount,payment_status,purchase_status,provider_checkout_id) VALUES($1,$2,$3,$4,$4,$5,$6,$7) RETURNING id`, [code, u.id, course.id, price, status, pstatus, checkout])).rows[0].id);
  const pA = await mk(A, 'AUD-A'), pPaid = await mk(B, 'AUD-PAID', 'PAID', 'ACTIVE', 'order_paid');
  let r = await K.api('GET', `${API}/razorpay/status`); check('status (unconfigured): configured=false, no key id exposed', r.status === 200 && r.json.configured === false && r.json.key_id === null, r.text.slice(0, 160));
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-order`, { token: A.token, body: {} }); check('razorpay-order unconfigured → 503 before anything else', r.status === 503, r.status);
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-verify`, { token: A.token, body: {} }); check('razorpay-verify unconfigured → 503', r.status === 503, r.status);
  K.stop && await K.stop();
  // ---- phase 2: credentials configured (dummy values; nothing below reaches the provider) ----
  ok = await K.startWith({ RAZORPAY_KEY_ID: 'rzp_test_AUDITDUMMY0001', RAZORPAY_KEY_SECRET: 'audit-dummy-secret-not-real' }); check('server starts (dummy credentials configured)', ok, K.serverLog().slice(-300)); if (!ok) return;
  r = await K.api('GET', `${API}/razorpay/status`); check('status (configured): closed=true, configured=false, no key id — SR-01 closure holds even with credentials', r.status === 200 && r.json.configured === false && r.json.closed === true && r.json.key_id === null, r.text.slice(0, 160));
  console.log('INFO  status endpoint is unauthenticated and returns: ' + Object.keys(r.json || {}).join(',') + ' (mode=' + (r.json && r.json.mode) + ')');
  const pOrderMatch = await mk(A, 'AUD-A2', 'PENDING', 'PENDING', 'order_A2', 299, await K.course('Second pottery', { price: 299 }));
  const before = await snapshot();
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-order`, { body: {} }); check('razorpay-order: anonymous → 401 — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)', r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-order`, { token: 'forged-' + crypto.randomBytes(6).toString('hex'), body: {} }); check('razorpay-order: forged session → 401 — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)', r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-order`, { token: B.token, body: {} }); check("razorpay-order: another learner on A's purchase → 404 (ownership), no provider call — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)", r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pPaid}/razorpay-order`, { token: B.token, body: {} }); check('razorpay-order: already-paid purchase → 409 (no second provider order) — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)', r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-verify`, { body: { razorpay_payment_id: 'pay_x', razorpay_order_id: 'order_x', razorpay_signature: 'ab' } }); check('razorpay-verify: anonymous → 401 — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)', r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-verify`, { token: B.token, body: { razorpay_payment_id: 'pay_x', razorpay_order_id: 'order_x', razorpay_signature: 'ab' } }); check("razorpay-verify: another learner on A's purchase → 404 — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)", r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-verify`, { token: A.token, body: { razorpay_payment_id: 'pay_x' } }); check('razorpay-verify: incomplete details → 400 — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)', r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pA}/razorpay-verify`, { token: A.token, body: { razorpay_payment_id: 'pay_x', razorpay_order_id: 'order_other', razorpay_signature: 'ab' } }); check("razorpay-verify: an order id that is not the purchase's own → 409 (before the signature and the provider) — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)", r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pOrderMatch}/razorpay-verify`, { token: A.token, body: { razorpay_payment_id: 'pay_x', razorpay_order_id: 'order_A2', razorpay_signature: 'ab12' } }); check('razorpay-verify: matching order id, FORGED signature → 401 (HMAC checked before any provider call) — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)', r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  r = await K.api('POST', `${API}/course-purchases/${pOrderMatch}/razorpay-verify`, { token: A.token, body: { razorpay_payment_id: 'pay_x', razorpay_order_id: 'order_A2', razorpay_signature: crypto.createHmac('sha256', 'wrong-secret').update('order_A2|pay_x').digest('hex') } }); check('razorpay-verify: well-formed signature made with the WRONG secret → 401 — now 503 LEGACY_PAYMENTS_CLOSED (SR-01)', r.status === 503 && r.json && r.json.code === 'LEGACY_PAYMENTS_CLOSED', r.status);
  const d = diff(before, await snapshot()); console.log('INFO  tables changed by the audit requests: ' + (d.length ? d.join(',') : 'none'));
  check('database unchanged by every refused request above', d.length === 0, d.join(','));
  const ent = (await pool.query(`SELECT COUNT(*)::int n FROM learning_course_entitlements WHERE user_id=$1`, [A.id])).rows[0].n;
  check('no entitlement was granted to A by any forged/anonymous/foreign verify', ent === 0, ent);
});
