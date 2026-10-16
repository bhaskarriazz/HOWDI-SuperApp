'use strict';
// Shop S3 closure (founder + Codex ruling 2026-10-13), on the real server with synthetic vendors/products only:
//   * every /api/v8/shop and /api/v8/vendor path (all methods, descendants, trailing/repeated slashes, query strings) answers
//     404 SHOP_FEATURE_DISABLED with the preview switch off AND on;
//   * the legacy Shop S1 catalogue contract is unchanged: /api/shop/catalogue, /api/shop/catalogue/products,
//     /api/shop/catalogue/products/:id (numeric or PRD- public code), /api/shop/products, /api/products/most-purchased;
//   * hidden products (draft, archived, scheduled, inactive vendor, unapproved moderation) are absent and 404 on detail;
//   * no vendor/user identifier, email, phone or UUID in any catalogue response;
//   * no financial side effect: no V8 Shop/wallet/ledger table exists and legacy orders are untouched.
const K = require('./lib.cjs');
const A = require('../k5a-pg/lib.cjs'); // synthetic vendor/product fixtures used by the K5A/K5B suites
const { check, api, pool } = K;
const LABEL = 'v8c 04 shop closure + S1 catalogue';
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const SHOP_PATHS = ['/api/v8/shop', '/api/v8/shop/', '/api/v8/shop/products/PRD-0123456789AB', '/api/v8/shop/cart', '/api/v8/shop/wishlist', '/api/v8/shop/addresses',
  '/api/v8/shop/checkout', '/api/v8/shop/checkout/quote', '/api/v8/shop/orders', '/api/v8/shop/orders/ORD-0123456789AB/cancel', '/api/v8/shop//cart', '/api/v8//shop/cart//',
  '/api/v8/shop/cart?x=1&user_id=1', '/api/v8/vendor', '/api/v8/vendor/orders', '/api/v8/vendor/orders/ORD-0123456789AB/accept', '/api/v8/vendor/returns/RTN-0123456789AB/approve',
  '/api/v8/vendor/application/submit', '/api/v8/vendor/products', '/api/v8/vendor/store'];
const SHOP_TABLES = ['howdi_v8_shop_orders', 'howdi_v8_cart', 'howdi_v8_addresses', 'howdi_v8_checkout_idem', 'howdi_v8_product_reviews', 'howdi_v8_review_reports', 'howdi_v8_review_votes',
  'howdi_v8_shop_events', 'howdi_v8_ledger', 'howdi_v8_vendor_apps'];
const MONEY_TABLES = ['howdi_v8_wallets', 'howdi_v8_hpay_pins'];

async function rawReq(method, p, token) {
  const h = { 'content-type': 'application/json' }; if (token) h.authorization = 'Bearer ' + token;
  const r = await fetch(K.base() + p, { method, headers: h, body: ['GET', 'HEAD', 'OPTIONS'].includes(method) ? undefined : '{}' });
  const text = method === 'HEAD' ? '' : await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* HEAD has no body */ }
  return { status: r.status, json, text, cache: r.headers.get('cache-control') };
}
async function shopClosed(tag, token) {
  let n = 0, bad = [];
  for (const p of SHOP_PATHS) for (const m of METHODS) {
    const r = await rawReq(m, p, token); n++;
    // OPTIONS is answered by the server's global CORS preflight (204, no routing) before any handler; every other method is refused.
    const okStatus = m === 'OPTIONS' ? r.status === 204 && !r.text
      : r.status === 404 && (m === 'HEAD' || (r.json && r.json.code === 'SHOP_FEATURE_DISABLED')) && String(r.cache || '').includes('no-store');
    if (!okStatus) bad.push(`${m} ${p} → ${r.status} ${r.text.slice(0, 80)}`);
  }
  check(`${tag}: ${n} method×path combinations → 404 SHOP_FEATURE_DISABLED (no-store); OPTIONS = CORS preflight 204 only`, bad.length === 0, bad.slice(0, 5).join(' | '));
  for (const t of SHOP_TABLES) check(`${tag}: no ${t} table`, !(await K.tableExists(t)));
  // The support wrapper creates empty wallet/PIN tables in preview mode (S1 design); they must never gain a row.
  for (const t of MONEY_TABLES) {
    if (!(await K.tableExists(t))) { check(`${tag}: ${t} absent`, true); continue; }
    check(`${tag}: ${t} exists but is empty`, Number((await pool.query(`SELECT COUNT(*) n FROM ${t}`)).rows[0].n) === 0);
  }
}
const count = async (t) => (await K.tableExists(t)) ? Number((await pool.query(`SELECT COUNT(*) n FROM ${t}`)).rows[0].n) : -1;

K.run(LABEL, async () => {
  // ---- A. switch off: closed by policy, not by absence
  let started = await K.startWith({});
  check('server starts (flag absent)', started, K.serverLog().slice(-600)); if (!started) return;
  const guest = await K.mkUser('Shop Guest');
  await shopClosed('flag absent', guest.token);
  await shopClosed('flag absent, signed out', null);
  await K.stop();

  // ---- B. preview on: still closed; legacy S1 catalogue unchanged on synthetic data
  started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts (preview on)', started, K.serverLog().slice(-600)); if (!started) return;
  await shopClosed('preview on', guest.token);
  const ordersBefore = await count('orders'), returnsBefore = await count('order_returns');

  const owner = await A.member('Asha Potter', { username: 'asha_s3' });
  const dormant = await A.member('Dormant Owner', { username: 'dormant_s3' });
  const vLive = await A.vendor(owner, { business: 'S3 Clay Studio' });
  const vOff = await A.vendor(dormant, { status: 'inactive', business: 'S3 Dormant Kiln' });
  const P = {
    visible: await A.product(vLive, 'S3TEST Glazed Mug'),
    approved: await A.product(vLive, 'S3TEST Approved Vase', { moderation: 'APPROVED' }),
    draft: await A.product(vLive, 'S3TEST Draft Jug', { status: 'draft' }),
    archived: await A.product(vLive, 'S3TEST Archived Plate', { archived: true }),
    future: await A.product(vLive, 'S3TEST Future Bowl', { future: true }),
    rejected: await A.product(vLive, 'S3TEST Rejected Tile', { moderation: 'REJECTED' }),
    dormant: await A.product(vOff, 'S3TEST Dormant Cup'),
  };
  const secrets = [owner.id, dormant.id, vLive.id, vOff.id];
  const all = [];
  const call = async (m, p, o) => { const r = await api(m, p, o); all.push([`${m} ${p}`, r]); return r; };
  const names = (r) => JSON.stringify(r.json || {}).match(/S3TEST [A-Za-z ]+/g) || [];

  // list
  const list = await call('GET', '/api/shop/catalogue/products');
  const seen = new Set(names(list));
  check('S1 list 200', list.status === 200 && list.json && list.json.status === 'success', `${list.status} ${list.text.slice(0, 160)}`);
  check('S1 list shows published products (default + explicit APPROVED moderation)', seen.has('S3TEST Glazed Mug') && seen.has('S3TEST Approved Vase'), [...seen].join(','));
  for (const [k, title] of [['draft', 'S3TEST Draft Jug'], ['archived', 'S3TEST Archived Plate'], ['future', 'S3TEST Future Bowl'], ['rejected', 'S3TEST Rejected Tile'], ['dormant', 'S3TEST Dormant Cup']]) {
    check(`S1 list hides ${k}`, !seen.has(title));
    const d = await call('GET', `/api/shop/catalogue/products/${P[k].id}`);
    check(`S1 detail of ${k} → 404 (indistinguishable from unknown)`, d.status === 404 && !names(d).length, `${d.status}`);
  }
  // detail by numeric id (legacy contract) and by PRD public code (K5A/K5B contract)
  const det = await call('GET', `/api/shop/catalogue/products/${P.visible.id}`);
  check('S1 detail by numeric id 200', det.status === 200 && names(det).includes('S3TEST Glazed Mug'), det.text.slice(0, 160));
  const srch = await call('GET', '/api/search?q=s3test&type=products&limit=20');
  const items = (srch.json && srch.json.results) || [];
  const hit = items.find((x) => x.title === 'S3TEST Glazed Mug');
  check('K5B search issues a PRD code for the visible product', srch.status === 200 && hit && /^PRD-[0-9A-F]{12}$/.test(hit.public_key) && hit.route === '/shop/products/' + hit.public_key, srch.text.slice(0, 200));
  check('K5B search never lists hidden products', !items.some((x) => /Draft|Archived|Future|Rejected|Dormant/.test(x.title)), items.map((x) => x.title).join(','));
  if (hit) {
    const byCode = await call('GET', `/api/shop/catalogue/products/${hit.public_key}`);
    check('S1 detail by PRD code 200 and same product', byCode.status === 200 && names(byCode).includes('S3TEST Glazed Mug'), byCode.text.slice(0, 160));
    check('PRD code equals the K5A reference row', (await A.refFor('PRODUCT', P.visible.id)) === hit.public_key);
  }
  check('unknown PRD code → 404', (await call('GET', '/api/shop/catalogue/products/PRD-000000000000')).status === 404);
  check('malformed id → 400/404, never 200', [400, 404].includes((await call('GET', '/api/shop/catalogue/products/not-an-id')).status));
  check('UUID-shaped id → 400/404, never 200', [400, 404].includes((await call('GET', '/api/shop/catalogue/products/550e8400-e29b-41d4-a716-446655440000')).status));
  // sibling catalogue contracts stay served
  const tree = await call('GET', '/api/shop/catalogue');
  check('GET /api/shop/catalogue 200 with categories', tree.status === 200 && tree.json && Array.isArray(tree.json.categories), tree.text.slice(0, 120));
  const legacyList = await call('GET', '/api/shop/products');
  check('GET /api/shop/products 200 (unfiltered)', legacyList.status === 200 && legacyList.json && legacyList.json.status === 'success' && Array.isArray(legacyList.json.products), `${legacyList.status} ${legacyList.text.slice(0, 120)}`);
  // KNOWN PRE-EXISTING (baseline 50508ce, untouched by this branch): a filtered call binds LIMIT as text in getCustomerProductRows
  // (PostgreSQL 42804) and answers 500. Recorded, not fixed and not masked — the route is outside the authorised change set.
  const filtered = await call('GET', '/api/shop/products?q=s3test');
  console.log(`INFO known pre-existing: GET /api/shop/products?q=... → ${filtered.status} ${(filtered.json && filtered.json.message) || ''}`);
  const most = await call('GET', '/api/products/most-purchased');
  check('GET /api/products/most-purchased 200', most.status === 200 && most.json && most.json.status !== 'error', `${most.status} ${most.text.slice(0, 120)}`);

  // privacy: no vendor/user identifiers, emails, phones or UUIDs in any catalogue response
  for (const [name, r] of all) { const h = K.leaks(r, secrets); check(`no internal identifiers: ${name}`, h.length === 0, h.join(', ')); }
  for (const [name, r] of all) check(`no email/phone: ${name}`, !r.text.includes(owner.email) && !r.text.includes(owner.phone) && !r.text.includes(dormant.email));

  // no financial side effects
  check('legacy orders untouched', (await count('orders')) === ordersBefore && (await count('order_returns')) === returnsBefore);
  for (const t of SHOP_TABLES) check(`after catalogue use: no ${t} table`, !(await K.tableExists(t)));
  for (const t of MONEY_TABLES) check(`after catalogue use: ${t} has no rows`, !(await K.tableExists(t)) || Number((await pool.query(`SELECT COUNT(*) n FROM ${t}`)).rows[0].n) === 0);
  check('catalogue reads created no vendor_products rows beyond fixtures', Number((await pool.query(`SELECT COUNT(*) n FROM vendor_products WHERE name LIKE 'S3TEST %'`)).rows[0].n) === 7);
  return;
});
