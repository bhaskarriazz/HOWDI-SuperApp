'use strict';
// Preview switch off (and production) → Learn/roles answer 404 V8_CUSTOMER_PREVIEW_DISABLED, no V8 schema is created,
// HPay answers 503 HPAY_UNAVAILABLE, and unrelated routes behave exactly as before.
const K = require('./lib.cjs');
const { check, api } = K;
const LABEL = 'v8c 01 disabled-by-default';

const LEARN_PATHS = [['GET', '/api/v8/learn/courses'], ['GET', '/api/v8/learn/me'], ['GET', '/api/v8/roles/teacher/application'],
  ['PUT', '/api/v8/roles/teacher/application'], ['POST', '/api/v8/roles/teacher/application/submit'], ['POST', '/api/v8/learn/teach/courses']];
const ME_PATHS = [['GET', '/api/v8/me/profile'], ['PATCH', '/api/v8/me/profile'], ['GET', '/api/v8/me/family'], ['POST', '/api/v8/me/family/invite'], ['PUT', '/api/v8/me/size']];
const ME_CLOSED = [['GET', '/api/v8/me/deletion'], ['POST', '/api/v8/me/deletion'], ['GET', '/api/v8/me/export'], ['GET', '/api/v8/me/rewards'], ['POST', '/api/v8/me/rewards/redeem']];
const SHOP_PATHS = [['GET', '/api/v8/shop/products/PRD-0123456789AB'], ['POST', '/api/v8/shop/cart'], ['POST', '/api/v8/shop/checkout'], ['GET', '/api/v8/shop/addresses'], ['GET', '/api/v8/vendor/orders'], ['PUT', '/api/v8/vendor/application']];
const HPAY_PATHS = [['GET', '/api/v8/hpay'], ['GET', '/api/v8/hpay/pin'], ['POST', '/api/v8/hpay/pin'], ['POST', '/api/v8/hpay/qr/pay'], ['GET', '/api/v8/hpay/utilities/catalog']];

async function closedChecks(tag, token) {
  for (const [m, p] of LEARN_PATHS) {
    const r = await api(m, p, { token, body: m === 'GET' ? undefined : {} });
    check(`${tag}: ${m} ${p} → 404 disabled`, r.status === 404 && r.json && r.json.code === 'V8_CUSTOMER_PREVIEW_DISABLED', `${r.status} ${r.text.slice(0, 120)}`);
  }
  for (const [m, p] of ME_PATHS) {
    const r = await api(m, p, { token, body: m === 'GET' ? undefined : {} });
    check(`${tag}: ${m} ${p} → 404 disabled`, r.status === 404 && r.json && r.json.code === 'V8_CUSTOMER_PREVIEW_DISABLED', `${r.status} ${r.text.slice(0, 120)}`);
  }
  for (const [m, p] of ME_CLOSED) {
    const r = await api(m, p, { token, body: m === 'GET' ? undefined : {} });
    check(`${tag}: ${m} ${p} → 404 ME_FEATURE_DISABLED`, r.status === 404 && r.json && r.json.code === 'ME_FEATURE_DISABLED', `${r.status} ${r.text.slice(0, 120)}`);
  }
  for (const [m, p] of SHOP_PATHS) {
    const r = await api(m, p, { token, body: m === 'GET' ? undefined : {} });
    check(`${tag}: ${m} ${p} → 404 SHOP_FEATURE_DISABLED`, r.status === 404 && r.json && r.json.code === 'SHOP_FEATURE_DISABLED', `${r.status} ${r.text.slice(0, 120)}`);
  }
  for (const [m, p] of HPAY_PATHS) {
    const r = await api(m, p, { token, body: m === 'GET' ? undefined : { pin: '1234' } });
    check(`${tag}: ${m} ${p} → 503 HPay unavailable`, r.status === 503 && r.json && r.json.code === 'HPAY_UNAVAILABLE', `${r.status} ${r.text.slice(0, 120)}`);
  }
  const admin = await api('GET', '/api/admin/v8/roles/applications', { token });
  check(`${tag}: admin role queue needs the admin session`, admin.status === 401 && admin.json && admin.json.code === 'ADMIN_SESSION_REQUIRED', `${admin.status}`);
  for (const t of ['howdi_v8_role_apps', 'howdi_v8_role_app_events', 'howdi_v8_learn_payments', 'howdi_v8_refs2', 'howdi_v8_wallets', 'howdi_v8_hpay_pins', 'howdi_v8_ledger', 'howdi_v8_families', 'howdi_v8_family_members', 'howdi_v8_size_profiles', 'howdi_v8_account_deletions', 'howdi_v8_rewards', 'howdi_v8_shop_orders', 'howdi_v8_cart', 'howdi_v8_addresses']) {
    check(`${tag}: no ${t} table`, !(await K.tableExists(t)));
  }
  check(`${tag}: learning_courses not altered`, !(await K.columnExists('learning_courses', 'v8_teacher_user_id')));
}

K.run(LABEL, async () => {
  // 1. Default: preview flag absent on a *_preview database.
  let started = await K.startWith({});
  check('server starts (flag absent)', started, K.serverLog().slice(-600)); if (!started) return;
  const u = await K.mkUser('Disabled Default');
  await closedChecks('flag absent', u.token);
  const works = await api('GET', '/api/v8/works/home', { token: u.token });
  check('Works gate unchanged (404 WORKS_PREVIEW_DISABLED)', works.status === 404 && works.json && works.json.code === 'WORKS_PREVIEW_DISABLED', `${works.status}`);
  const health = await api('GET', '/api/health');
  check('health unchanged', health.status === 200);
  check('server log does not announce the preview', !/V8 customer preview\] ON/.test(K.serverLog()));
  await K.stop();

  // 2. Every flag on but NODE_ENV=production → still closed.
  started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'production' });
  console.log(`INFO production-mode boot: ${started ? 'started — closed checks run against it' : 'refused by the server'}`);
  if (!started) {
    // A production boot may legitimately refuse without production secrets; that is also "not served".
    check('production boot refused or closed', /production|required|missing/i.test(K.serverLog()), K.serverLog().slice(-400));
  } else {
    await closedChecks('production', u.token);
    check('server log does not announce the preview (production)', !/V8 customer preview\] ON/.test(K.serverLog()));
  }
  await K.stop();

  // 3. Preview flag on but the sandbox flag off → closed.
  started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1' });
  check('server starts (sandbox flag off)', started, K.serverLog().slice(-600));
  if (started) await closedChecks('sandbox off', u.token);
  return;
});
