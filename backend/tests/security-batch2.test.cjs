const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../server.js'), 'utf8').replace(/\r\n/g, '\n');
const between = (start, end) => {
  const a = source.indexOf(start);
  assert.notEqual(a, -1, `missing source marker: ${start}`);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing source marker: ${end}`);
  return source.slice(a, b);
};
const response = () => ({ statusCode: 200, body: null, status(n) { this.statusCode = n; return this; }, json(b) { this.body = b; return this; } });

async function runRoute(snippet, method, req, deps = {}) {
  let handler;
  const routes = { [method]: (_path, fn) => { handler = fn; } };
  vm.runInNewContext(snippet, { app: routes, console, ...deps });
  assert.equal(typeof handler, 'function');
  const res = response();
  await handler(req, res);
  return res;
}

test('v166C resolves bearer sessions authoritatively and ignores forged req.user', async () => {
  const session = between('async function getSessionUserFromRequest(req) {', '// K5E — HOWDI CONNECT IDENTITY GUARD');
  assert.match(session, /s\.is_active=TRUE/);
  assert.match(session, /s\.expires_at > NOW\(\)/);
  // SR-01 DEP-010: the helper also requires an explicitly ACTIVE account on an active user row.
  assert.match(session, /u\.is_active IS TRUE/);
  assert.match(session, /UPPER\(TRIM\(COALESCE\(u\.account_status,''\)\)\) = 'ACTIVE'/);
  const auth = between('async function howdiRequireAuthV166C(req,res){', 'async function howdiRolesV166C');
  const tokens = new Map([['valid-A', { id: 'user-A', public_username: 'a', is_active: true, account_status: 'ACTIVE' }]]);
  const pool = { query: async (sql, params) => {
    if (String(sql).includes('FROM user_sessions s')) return { rows: tokens.has(params[0]) ? [tokens.get(params[0])] : [] };
    return { rows: [] };
  } };
  const context = { pool, sr01: require('../security-sr01.cjs'),sr04: require('../security-sr04.cjs') };
  vm.runInNewContext(`${session}\n${auth}`, context);
  const requireAuth = vm.runInNewContext('howdiRequireAuthV166C', context);
  for (const token of ['', 'invalid', 'expired', 'revoked']) {
    const res = response();
    const req = { headers: { authorization: token ? `Bearer ${token}` : '' }, user: { id: 'user-B' } };
    assert.equal(await requireAuth(req, res), null);
    assert.equal(res.statusCode, 401);
  }
  const req = { headers: { authorization: 'Bearer valid-A' }, user: { id: 'user-B' } };
  const res = response();
  assert.equal(await requireAuth(req, res), 'user-A');
  assert.equal(req.__howdiAuthenticatedUserV166C.id, 'user-A');
});

test('v166C admin operations reject customer bearer and forged req.user without an admin session', async () => {
  const auth = between('async function howdiRequireAuthV166C(req,res){', 'async function howdiRolesV166C');
  const roles = between('async function howdiRequireRoleV166C(req,res,allowed){', 'function howdiPublicSafeV166C');
  const context = { getSessionUserFromRequest: async () => ({ id: 'customer-A' }), getAdminSessionFromRequest: async () => null, pool: { query: async () => ({ rows: [{ code: 'ADMIN' }] }) } };
  vm.runInNewContext(`${auth}\n${roles}`, context);
  const requireRole = vm.runInNewContext('howdiRequireRoleV166C', context);
  const res = response();
  const authResult = await requireRole({ headers: { authorization: 'Bearer customer-token', 'x-howdi-admin-token': 'static-env-token' }, user: { id: 'admin-B' } }, res, ['ADMIN']);
  assert.equal(authResult, null);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'ADMIN_SESSION_REQUIRED');
});

test('v163a Learn self-read/write uses session actor, not a forged body/query identity', async () => {
  const progress = between('app.put("/api/learn/v163a/courses/:courseId/lessons/:lessonId/progress"', 'app.get("/api/learn/v163a/my-learning"');
  const res = await runRoute(progress, 'put', {
    body: { userId: 'user-B', progressPercent: 10 }, query: { user_id: 'user-B' },
    params: { courseId: 'course-1', lessonId: 'lesson-1' },
  }, { howdiRequireAppSessionR2: async () => 'user-A', pool: { query: async (_sql, params) => ({ rows: [{ id: 1, user_id: params[0] }] }) } });
  assert.equal(res.body.progress.user_id, 'user-A');
  const scan = between('app.get("/api/learn/v163a/my-learning"', 'app.post("/api/learn/v163a/bookmarks');
  assert.match(scan, /\[uid\]/);
  assert.doesNotMatch(scan, /req\.query\.(userId|user_id)|req\.user/);
});

test('v163b teacher authoring binds ownership to active session actor', async () => {
  const route = between('app.post("/api/learn/v163b/teacher/courses"', 'app.patch("/api/learn/v163b/teacher/courses/:id/status"');
  let insertParams;
  const res = await runRoute(route, 'post', { body: { teacherUserId: 'user-B', userId: 'user-B', title: 'Course' } }, {
    howdiRequireAppRoleR2: async () => 'user-A', pool: { query: async (_sql, params) => { insertParams = params; return { rows: [{ teacher_user_id: params[0] }] }; } },
  });
  assert.equal(insertParams[0], 'user-A');
  assert.equal(res.body.course.teacher_user_id, 'user-A');
});

test('forged ₹1 cannot create HPay payment intent for a ₹1,000 client-claimed obligation', async () => {
  const route = between('app.post("/api/hpay/v164a/payment-intents"', 'app.post("/api/hpay/v164a/transfers"');
  const writes = [];
  const res = await runRoute(route, 'post', { body: { userId: 'user-B', amount: 1, referenceId: 'order-1000' } }, {
    howdiRequireAppSessionR2: async () => 'user-A', pool: { query: async (...args) => { writes.push(args); return { rows: [] }; } },
  });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, 'SERVER_PRICING_REQUIRED');
  assert.equal(writes.length, 0);
});

test('Shop payment intent uses persisted checkout grand_total and session ownership', async () => {
  const route = between('app.post("/api/shop/v162b/checkout/:id/payment-intent"', 'app.get("/api/shop/v162b/orders/:orderId/timeline"');
  let sql, params;
  const res = await runRoute(route, 'post', { params: { id: 'checkout-1' }, body: { userId: 'user-B', amount: 1, currency: 'INR' } }, {
    howdiRequireAppSessionR2: async () => 'user-A', pool: { query: async (q, p) => { sql = String(q); params = p; return { rows: [{ amount: 1000, user_id: 'user-A' }] }; } },
  });
  assert.match(sql, /c\.grand_total/);
  assert.match(sql, /c\.user_id=\$2/);
  assert.deepEqual(Array.from(params), ['checkout-1', 'user-A', null]);
  assert.equal(res.body.paymentIntent.amount, 1000);
});

test('refund requests and escrow releases fail closed absent verified provider settlement', async () => {
  const refund = between('app.post("/api/hpay/v164a/refunds"', 'app.post("/api/hpay/v164a/escrow"');
  const refundRes = await runRoute(refund, 'post', { body: { paymentIntentId: 4, amount: 1 } }, {
    howdiRequireAppSessionR2: async () => 'user-A', pool: { query: async () => { throw new Error('must not write'); } },
  });
  assert.equal(refundRes.statusCode, 409);
  assert.equal(refundRes.body.code, 'VERIFIED_PAYMENT_REQUIRED');
  const refundReplay = await runRoute(refund, 'post', { body: { paymentIntentId: 4, amount: 1000 } }, {
    howdiRequireAppSessionR2: async () => 'user-A', pool: { query: async () => { throw new Error('must not write'); } },
  });
  assert.equal(refundReplay.statusCode, 409);
  assert.equal(refundReplay.body.code, 'VERIFIED_PAYMENT_REQUIRED');
  const escrow = between('app.patch("/api/hpay/v164a/escrow/:id/status"', 'app.get("/api/hpay/v164a/settlements"');
  const escrowRes = await runRoute(escrow, 'patch', { body: { status: 'RELEASED' }, params: { id: '1' }, adminSession: { id: 'admin-session' } }, {
    pool: { query: async () => { throw new Error('must not write'); } },
  });
  assert.equal(escrowRes.statusCode, 409);
  assert.equal(escrowRes.body.code, 'VERIFIED_PAYMENT_REQUIRED');
});

test('admin payout ignores caller amount and is unique per persisted settlement', async () => {
  const route = between('app.post("/api/hpay/v164b/payouts"', 'app.post("/api/hpay/v164b/chargebacks"');
  let payouts = 0;
  const pool = { query: async (sql, params) => {
    sql = String(sql);
    if (sql.includes('INSERT INTO howdi_hpay_payouts_v164b')) {
      assert.match(sql, /s\.net_amount/);
      assert.match(sql, /ON CONFLICT\(settlement_id\)/);
      assert.equal(params.includes(1), false);
      if (payouts++ === 0) return { rows: [{ id: 1, amount: 1000, settlement_id: 22 }] };
      return { rows: [] };
    }
    if (sql.includes('SELECT * FROM howdi_hpay_payouts_v164b')) return { rows: [{ id: 1, amount: 1000, settlement_id: 22 }] };
    throw new Error(`unexpected SQL ${sql}`);
  } };
  const req = { body: { settlementId: 22, amount: 1, beneficiaryUserId: 'user-B' }, adminSession: { id: 'admin-session' } };
  const first = await runRoute(route, 'post', req, { pool });
  const replay = await runRoute(route, 'post', req, { pool });
  assert.equal(first.body.payout.amount, 1000);
  assert.equal(first.body.duplicate, false);
  assert.equal(replay.body.payout.amount, 1000);
  assert.equal(replay.body.duplicate, true);
});

test('a verified provider event cannot settle an already-paid commerce attempt twice', () => {
  const commerce = between('async function verifyCommercePaymentEventV153F(', '/* HOWDI V15.3G');
  assert.match(commerce, /attempt\.provider_event_id===eventId\)return \{duplicate:true/);
  assert.match(commerce, /tx\.status\|\|''\)\.toUpperCase\(\)==='PAID'[\s\S]*attempt\.status\|\|''\)\.toUpperCase\(\)==='VERIFIED_PAID'[\s\S]*return \{duplicate:true/);
  assert.match(commerce, /Payment attempt has already been settled/);
  const adapter = between('if(req.method==="POST" && pathname==="/api/payments/adapter/events")', 'const devPayMatch=pathname.match');
  assert.match(adapter, /PAYMENT_ALREADY_SETTLED/);
});

test('core refund transitions lock records, enforce one-way states and cap reserved refunds', () => {
  const refunds = between('async function createPaymentRefund(transactionId,body={})', 'async function transitionPaymentRefund(refundId,action,body={})');
  assert.ok(refunds.includes('SELECT * FROM payment_transactions WHERE id=$1 FOR UPDATE'));
  assert.ok(refunds.includes("status IN ('REQUESTED','APPROVED','PROCESSED')"));
  assert.ok(refunds.includes('amount>refundable+0.0001'));
  const transitions = between('async function transitionPaymentRefund(refundId,action,body={})', 'function ');
  assert.ok(transitions.includes('SELECT r.*,p.amount AS payment_amount') && transitions.includes('FOR UPDATE OF r'));
  assert.match(transitions, /Only requested refunds can be approved/);
  assert.match(transitions, /Only approved refunds can be marked processed/);
});

test('static admin tokens do not satisfy product admin routes; privileged registration stays pending', () => {
  assert.match(source, /getAdminSessionFromRequest\(req\)/);
  assert.match(source, /HOWDI_CONNECT_REF_SECRET is required in production/);
  // SR-04 → OTP-4 (23 Oct): developer OTP output now goes only through the test-only delivery adapter (otp-delivery.cjs:
  // NODE_ENV test/development + explicit opt-in), and production start-up refuses any test delivery setting.
  assert.match(source, /otpDelivery\.deliver\(\{ phone, code \}\)/);
  // Start-up refusal, not just call presence: a failed check must exit inside the same block, and the check must run before the
  // database pool is built. The real subprocess refusal (server exits non-zero with the OTP-4 message) is otp4-unit.test.cjs test 6.
  assert.match(source, /const deliveryCheck = otpDelivery\.startupCheck\(process\.env\);\s*if \(!deliveryCheck\.ok\) \{[^}]*process\.exit\(1\)/);
  const gate = source.indexOf('otpDelivery.startupCheck(process.env)');
  assert.notEqual(gate, -1);
  assert.ok(gate < source.indexOf('const pool = new Pool({'), 'OTP-4 start-up refusal must run before the database pool is built');
  const otpDeliveryAdapter = require('../otp-delivery.cjs');
  assert.equal(otpDeliveryAdapter.startupCheck({ NODE_ENV: 'production', HOWDI_OTP_DELIVERY: 'test-file' }).ok, false);
  assert.equal(otpDeliveryAdapter.startupCheck({ NODE_ENV: 'production', HOWDI_DEV_OTP_LOG: '1' }).ok, false);
  assert.equal(otpDeliveryAdapter.startupCheck({ NODE_ENV: 'production' }).ok, true);
  assert.doesNotMatch(source, /\.dev-otp-log\.jsonl/);
  assert.doesNotMatch(between('function requiresAdminSessionForAppRouteR2', 'async function getVendorForUser'), /HOWDI_ADMIN_TOKEN|ADMIN_TOKEN/);
  const vendor = between('if(req.method==="POST" && pathname==="/api/vendor/auth/register"){', 'if(req.method==="POST" && pathname==="/api/vendor/auth/login"){');
  assert.match(vendor, /'PENDING'.*'SUBMITTED'/s);
  assert.match(vendor, /code='CUSTOMER'[\s\S]*code='VENDOR'[\s\S]*'PENDING'/);
  assert.match(source, /if\(!securityBatch1\.devPaymentSimulationEnabled\(process\.env\)\)/);
});
