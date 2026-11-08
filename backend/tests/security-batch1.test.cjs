const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const security = require('../security-batch1.cjs');

const source = fs.readFileSync(require.resolve('../server.js'), 'utf8').replace(/\r\n/g, '\n');
const between = (start, end) => {
  const a = source.indexOf(start);
  assert.notEqual(a, -1, `missing source marker: ${start}`);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing source marker: ${end}`);
  return source.slice(a, b);
};

test('admin surface requires stored admin session; customer Bearer and static env token are not session credentials', () => {
  assert.equal(security.isAdminApiPath('/api/admin/users'), true);
  assert.equal(security.isAdminApiPath('/api/adminish'), false);
  assert.equal(security.isAdminLoginRequest('POST', '/api/admin/login'), true);
  assert.equal(security.isAdminLoginRequest('GET', '/api/admin/login'), false);
  assert.equal(security.adminSessionTokenFromRequest({ headers: { authorization: 'Bearer customer-token' } }), '');
  assert.equal(security.adminSessionTokenFromRequest({ headers: { 'x-howdi-admin-token': 'session-token' } }), 'session-token');
  assert.equal(security.checkAdminCredentials('admin', 'admin', { NODE_ENV: 'production' }).configured, false);
  assert.equal(security.checkAdminCredentials('admin', 'admin', { NODE_ENV: 'production', ADMIN_USERNAME: 'ops', ADMIN_PASSWORD: 'secret' }).authenticated, false);
  assert.match(source, /getAdminSessionFromRequest\(req\)/);
  assert.match(source, /howdi_admin_sessions/);
  assert.match(source, /ADMIN_AUTH_NOT_CONFIGURED/);
  assert.match(source, /pathname === "\/api\/admin\/login"/);
  assert.match(source, /securityBatch1\.checkAdminCredentials/);
});

test('admin session lookup queries howdi_admin_sessions and rejects customer bearer/static token without a stored session', async () => {
  const sessionSource = between('function adminTokenHash(token){', '    const adminAuthzInst='); // ADM security batches: module instances follow
  const seen = [];
  const context = {
    crypto,
    Buffer,
    process: { env: { HOWDI_ADMIN_TOKEN: 'static-admin-token' } },
    pool: { query: async (sql, params) => { seen.push({ sql: String(sql), params }); return { rows: [] }; } },
    getRequestIp: () => '127.0.0.1',
    adminStaffLib: require('../admin-staff.cjs'),
  };
  vm.runInNewContext(sessionSource, context);
  const getAdminSession = vm.runInNewContext('getAdminSessionFromRequest', context);
  assert.equal(await getAdminSession({ headers: { authorization: 'Bearer customer-token' } }), null);
  assert.equal(seen.length, 0);
  assert.equal(await getAdminSession({ headers: { 'x-howdi-admin-token': 'static-admin-token' } }), null);
  assert.equal(seen.length, 1);
  assert.match(seen[0].sql, /FROM howdi_admin_sessions/);
});

test('session actors ignore forged IDs and v163c attendance is restricted to the class teacher', () => {
  let sessionLookups = 0;
  const request = { body: { userId: 'B', teacherUserId: 'B', ownerUserId: 'B' }, query: { user_id: 'B' }, params: { userId: 'B' } };
  return security.resolveSessionActor(request, async () => { sessionLookups++; return { id: 'A' }; }).then(actor => {
    assert.equal(actor, 'A');
    assert.equal(sessionLookups, 1);
    const learn = between('app.post("/api/learn/v163c/live-classes"', 'console.log("[HOWDI] V16.3C');
    assert.match(learn, /howdiRequireAppSessionR2\(req,res\)/);
    assert.match(learn, /\[b\.courseId,actorId,b\.batchId/);
    assert.match(learn, /Only the class teacher can record attendance/);
    assert.match(learn, /String\(liveClass\.teacher_user_id\)!==String\(actorId\)/);
    assert.match(learn, /req\.params\.learnerId/); // learner is a legitimate target/resource ID
    assert.doesNotMatch(learn, /b\.(userId|teacherUserId|ownerUserId)/);
  });
});

test('forged cross-account Learn and HPay actor fields cannot redirect writes away from session user A', async () => {
  async function runRegisteredRoute(start, end, request) {
    const snippet = between(start, end);
    let handler;
    const writes = [];
    const pool = { query: async (sql, params) => { writes.push({ sql: String(sql), params }); return { rows: [{ id: 'created' }] }; } };
    vm.runInNewContext(snippet, {
      app: { post: (_path, fn) => { handler = fn; } },
      pool,
      howdiRequireAppSessionR2: async () => 'user-A',
      console,
    });
    const res = { value: null, json(v) { this.value = v; return this; }, status() { return this; } };
    await handler(request, res);
    return { writes, response: res.value };
  }
  const learn = await runRegisteredRoute(
    'app.post("/api/learn/v163c/live-classes"',
    '\n\napp.post("/api/learn/v163c/batches"',
    { body: { courseId: 'course-1', teacherUserId: 'user-B', userId: 'user-B', title: 'Class' } },
  );
  assert.equal(learn.writes[0].params[1], 'user-A');
  const hpay = await runRegisteredRoute(
    'app.post("/api/hpay/v164b/merchants"',
    '\n\napp.post("/api/hpay/v164b/payment-links"',
    { body: { userId: 'user-B', amount: 1000, module: 'HPAY' } },
  );
  assert.equal(hpay.writes[0].params[0], 'user-A');
});

test('HPay self-service derives actor from session and privileged operations require admin session', () => {
  const hpay = between('app.get("/api/hpay/v164a/wallet"', 'console.log("[HOWDI] V16.4B');
  assert.match(hpay, /howdiRequireAppSessionR2\(req,res\)/);
  assert.match(hpay, /Wallet transfers are disabled/);
  assert.match(hpay, /LEDGER_SETTLEMENT_REQUIRED/);
  assert.match(hpay, /payer_user_id=\$2/);
  assert.match(source, /requiresAdminSessionForAppRouteR2/);
  assert.match(source, /\/api\/hpay\/v164a\/admin\/review-queue/);
  assert.match(source, /\/api\/hpay\/v164b\/payouts/);
  assert.match(source, /\/api\/hpay\/v164b\/chargebacks/);
  assert.match(source, /escrow\\\/\[\^\/\]\+?\\\/status/);
});

test('production wallet simulation and dev-confirm fail closed even when development flag is true', () => {
  const production = { NODE_ENV: 'production', HOWDI_DEV_PAYMENT_SIMULATION: 'true' };
  assert.equal(security.devPaymentSimulationEnabled(production), false);
  assert.equal(security.devPaymentSimulationEnabled({ NODE_ENV: 'test', HOWDI_DEV_PAYMENT_SIMULATION: 'true' }), true);
  assert.equal(security.devPaymentSimulationEnabled({ NODE_ENV: 'development', HOWDI_DEV_PAYMENT_SIMULATION: 'false' }), false);
  assert.match(source, /WALLET_SIMULATION_DISABLED/);
  assert.match(source, /DEV_PAYMENT_SIMULATION_DISABLED/);
  assert.match(source, /if\(!securityBatch1\.devPaymentSimulationEnabled\(process\.env\)\)/);
});

test('reward wallet credit is derived from points and caller wallet_credit is ignored', () => {
  assert.equal(security.rewardWalletCreditForPoints(500), 50);
  assert.equal(security.rewardWalletCreditForPoints(500.5), null);
  const redeemAt = source.lastIndexOf('if(req.method==="POST" && pathname==="/api/rewards/redeem"){');
  const redeem = source.slice(redeemAt, source.indexOf('// HOWDI SAVED PAYMENTS', redeemAt));
  assert.match(redeem, /k5eRequireSelf\(req,res\)/);
  assert.match(redeem, /rewardWalletCreditForPoints\(pointsToRedeem\)/);
  assert.doesNotMatch(redeem.replace(/\/\/[^\n]*/g, ''), /body\.(user_id|userId|wallet_credit|walletCredit)/);
});

test('HPay webhook rejects unsigned/bad signatures and provider event replay is insert-only', async () => {
  const raw = Buffer.from('{"providerEventId":"evt-1","payload":{"amount":1000}}');
  const signature = crypto.createHmac('sha256', 'test-secret').update(raw).digest('hex');
  assert.equal(security.verifyHpayWebhookSignature(raw, signature, 'test-secret'), true);
  assert.equal(security.verifyHpayWebhookSignature(raw, '', 'test-secret'), false);
  assert.equal(security.verifyHpayWebhookSignature(raw, '0'.repeat(64), 'test-secret'), false);

  const route = between('app.post("/api/hpay/v164b/webhooks/:provider"', '\n\napp.get("/api/hpay/v164b/merchant/:merchantId/dashboard"');
  let handler;
  const events = new Map();
  const queries = [];
  const pool = { query: async (sql, params) => {
    queries.push(String(sql));
    if (String(sql).includes('INSERT INTO howdi_hpay_webhook_events_v164b')) {
      const key = `${params[0]}:${params[1]}`;
      if (events.has(key)) return { rows: [] };
      const row = { id: '1', provider: params[0], provider_event_id: params[1], event_type: params[2], signature_status: 'VERIFIED', processed: false };
      events.set(key, { row, payload: params[3] });
      return { rows: [row] };
    }
    if (String(sql).includes('SELECT id,provider,provider_event_id,event_type,signature_status,processed,created_at')) {
      return { rows: [events.get(`${params[0]}:${params[1]}`).row] };
    }
    throw new Error(`unexpected SQL ${sql}`);
  } };
  vm.runInNewContext(route, { app: { post: (_path, fn) => { handler = fn; } }, pool, process: { env: { HPAY_WEBHOOK_SECRET: 'test-secret' } }, securityBatch1: security, console });
  const response = () => ({ statusCode: 200, body: null, status(n) { this.statusCode = n; return this; }, json(b) { this.body = b; return this; } });
  const call = async (body, rawBody = raw, supplied = signature) => {
    const res = response();
    await handler({ body, rawBody, headers: { 'x-hpay-signature': supplied }, params: { provider: 'TEST' } }, res);
    return res;
  };
  const unsigned = await call({ providerEventId: 'evt-1' }, raw, '');
  assert.equal(unsigned.statusCode, 401);
  assert.equal(events.size, 0);
  const firstBody = { providerEventId: 'evt-1', payload: { amount: 1000 } };
  const firstRaw = Buffer.from(JSON.stringify(firstBody));
  const firstSignature = crypto.createHmac('sha256', 'test-secret').update(firstRaw).digest('hex');
  const first = await call(firstBody, firstRaw, firstSignature);
  const replayBody = { providerEventId: 'evt-1', payload: { amount: 1 } };
  const replayRaw = Buffer.from(JSON.stringify(replayBody));
  const replaySignature = crypto.createHmac('sha256', 'test-secret').update(replayRaw).digest('hex');
  const replay = await call(replayBody, replayRaw, replaySignature);
  assert.equal(first.body.duplicate, false);
  assert.equal(replay.body.duplicate, true);
  assert.equal(events.get('test:evt-1').payload, JSON.stringify({ amount: 1000 }));
  assert.equal(queries.filter(q => q.includes('INSERT INTO howdi_hpay_webhook_events_v164b')).length, 2);
  assert.match(queries[0], /ON CONFLICT\(provider,provider_event_id\) DO NOTHING/);
  assert.doesNotMatch(route, /signatureStatus/);
});

test('HPay webhook masks internal failures and keeps diagnostics bounded and secret-free', async () => {
  const route = between('app.post("/api/hpay/v164b/webhooks/:provider"', '\n\napp.get("/api/hpay/v164b/merchant/:merchantId/dashboard"');
  let handler;
  const secret = 'db-password=super-secret token=abc123';
  const logs = [];
  vm.runInNewContext(route, {
    app: { post: (_path, fn) => { handler = fn; } },
    pool: { query: async () => { throw Object.assign(new Error(secret), { code: 'XX999' }); } },
    process: { env: { HPAY_WEBHOOK_SECRET: 'test-secret' } },
    securityBatch1: security,
    console: { error: (...args) => logs.push(args.join(' ')) },
  });
  const raw = Buffer.from('{"providerEventId":"evt-failure"}');
  const signature = crypto.createHmac('sha256', 'test-secret').update(raw).digest('hex');
  const res = { statusCode: 200, body: null, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
  await handler({ body: { providerEventId: 'evt-failure' }, rawBody: raw, headers: { 'x-hpay-signature': signature }, params: { provider: 'cashfree' } }, res);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.error, 'Unable to process webhook');
  assert.doesNotMatch(JSON.stringify(res.body), /super-secret|abc123|XX999/);
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], /super-secret|abc123|XX999|password|token/i);
  assert.match(logs[0], /internal/);
});

test('payment webhook routes use a bounded body limit and generic adapter failures do not expose driver messages', () => {
  assert.match(source, /const HOWDI_PAYMENT_WEBHOOK_MAX_BYTES = 256 \* 1024/);
  assert.match(source, /howdiRouteBodyLimitR2\(pathname\)/);
  assert.match(source, /\/api\/payments\/adapter\/events/);
  assert.match(source, /\/api\/orders\/payment-provider-event/);
  const adapter = between('if(req.method==="POST" && pathname==="\/api\/payments\/adapter\/events")', 'const devPayMatch=');
  assert.doesNotMatch(adapter, /detail:error\.message/);
  assert.match(adapter, /Unable to process verified payment event/);
  const hpay = between('app.post("\/api\/hpay\/v164b\/webhooks\/:provider"', '\n\napp.get("\/api\/hpay\/v164b\/merchant\/:merchantId\/dashboard"');
  assert.doesNotMatch(hpay, /error:e\.message/);
  assert.match(hpay, /Unable to process webhook/);
});

test('vendor registration adds a pending application/role to an existing account, never active vendor privilege', () => {
  const register = between('if(req.method==="POST" && pathname==="/api/vendor/auth/register"){', 'if(req.method==="POST" && pathname==="/api/vendor/auth/login"){');
  // PTO-D11 H2 / SR-01 DEP-002: the public vendor route no longer creates accounts (unverified-phone binding).
  assert.doesNotMatch(register, /INSERT INTO users/);
  assert.match(register, /code:"ACCOUNT_REQUIRED"/);
  assert.match(register, /r\.code='CUSTOMER'/);
  assert.match(register, /'PENDING'.*'SUBMITTED'/s);
  assert.match(register, /howdi_vendor_applications/);
  assert.match(register, /roleStatus:\"PENDING\"/);
  assert.doesNotMatch(register, /INSERT INTO vendor_profiles/);
  assert.match(register, /role\.id\]\);/);
});

test('onboarding roles cannot self-activate without their existing verification/approval flow', () => {
  const center = between('const HOWDI_ROLE_CENTER_CONFIG = {', 'async function getHowdiRoleCenter');
  for (const role of ['VENDOR', 'WORKER', 'TEACHER']) assert.match(center, new RegExp(`${role}:.*mode:'ONBOARDING'`));
  const activate = between("app.post('/api/my-howdi/roles/:role/activate'", '// HOWDI V16.5B');
  assert.match(activate, /if\(cfg\.mode==='ONBOARDING'\)/);
  assert.match(activate, /status:\s*'onboarding_required'/);
  assert.match(activate, /return res\.status\(409\)/);
});

test('Shiprocket production webhook fails closed when its own secret is missing', () => {
  const shiprocket = between('function shiprocketWebhookTokenOk(req,parsedUrl){', 'function readShiprocketWebhookFields');
  assert.match(shiprocket, /if\(!expected\)return process\.env\.NODE_ENV!=="production"/);
  assert.match(shiprocket, /timingSafeEqual/);
  assert.match(source, /HPAY_WEBHOOK_SECRET/);
});

test('admin requests do not accept customer bearer token or runtime static admin token as authorization', () => {
  const appGuard = between('function requiresAdminSessionForAppRouteR2', 'async function getVendorForUser');
  assert.match(appGuard, /securityBatch1\.isAdminApiPath/);
  assert.match(source, /if\(securityBatch1\.isAdminApiPath\(pathname\)/);
  assert.match(source, /const howdiAdminSession=req\.adminSession\|\|null/);
  assert.doesNotMatch(appGuard, /HOWDI_ADMIN_TOKEN|ADMIN_TOKEN|authorization/i);
  const vibeAdmin = between('async function vibeAdminAuthorizedV151(req){', 'async function vibeHealthAuditV151');
  assert.match(vibeAdmin, /getAdminSessionFromRequest\(req\)/);
  assert.doesNotMatch(vibeAdmin, /HOWDI_ADMIN_TOKEN|ADMIN_TOKEN/);
  assert.equal((source.match(/if\(!vibeAdminAuthorizedV151\(req\)\)/g) || []).length, 0);
});
