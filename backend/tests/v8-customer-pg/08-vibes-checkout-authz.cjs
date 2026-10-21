'use strict';
// UNDERLYING AUTHORIZATION CORRECTION — Vibes checkout-journey start/complete and cart-checkout-start (P0, 2026-10-21),
// tested WITHOUT the Shop S3 gate. The suite boots a copy of backend/server.js from which the S3 closure block has been
// removed, so every answer below comes from the handlers' own authentication and ownership checks: if S3 is ever reopened the
// original vulnerability (anyone could complete any checkout journey for any orderId and trigger creator-earnings
// reconciliation, cart conversion and touchpoint creation) must stay closed.
// TEST_SERVER_FILE=<path> boots another server file instead (negative control: run the same suite against the pre-fix server).
// Synthetic people/orders only. Real server, real PostgreSQL, whole-database fingerprint.
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const K = require('./lib.cjs');
const { check, pool } = K;
const BACKEND = path.join(__dirname, '../..');
let tmp = null;
if (!process.env.TEST_SERVER_FILE) {
  const src = fs.readFileSync(path.join(BACKEND, 'server.js'), 'utf8');
  const a = src.indexOf('// SHOP S3 CLOSURE'); const b = src.indexOf('// V16 app.* compatibility routes are checked first.');
  if (a < 0 || b < a) { console.log('FAIL could not locate the S3 gate block to remove'); process.exit(1); }
  tmp = path.join(BACKEND, '.authz-test-server-nogate.js');
  fs.writeFileSync(tmp, src.slice(0, a) + src.slice(b)); process.env.TEST_SERVER_FILE = tmp;
  if (/legacyOrderWrite\(|commerceWrite\(/.test(fs.readFileSync(tmp, 'utf8'))) { console.log('FAIL gate calls still present in the test copy'); process.exit(1); }
}
process.on('exit', () => { if (tmp) try { fs.unlinkSync(tmp); } catch { /* */ } });
async function snapshot() {
  const tables = (await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1`)).rows.map((r) => r.tablename); const s = {};
  for (const t of tables) {
    const expr = t === 'user_sessions' ? `(to_jsonb(x) - 'last_seen_at')::text` : 'x::text'; // session heartbeat only
    const r = (await pool.query(`SELECT COUNT(*)::int n, COALESCE(md5(string_agg(${expr},'|' ORDER BY ${expr})),'') h FROM "${t}" x`)).rows[0]; s[t] = `${r.n}:${r.h}`;
  }
  return s;
}
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((t) => a[t] !== b[t]);
const rand = () => crypto.randomBytes(4).toString('hex').toUpperCase();
async function order(user) {
  const r = (await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,payment_method,subtotal,discount_total,shipping_total,tax_total,grand_total,currency,delivery_city,delivery_state,delivery_name,delivery_phone,delivery_address_line1,created_at,updated_at,order_kind)
    VALUES($1,$2,'PLACED','PAID','UPI',100,0,0,0,100,'INR','Warangal','Telangana','Synthetic','9000011111','1 Synthetic Lane',NOW(),NOW(),'SALE') RETURNING id`, ['AZ' + rand(), user.id])).rows[0];
  const it = (await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,created_at) VALUES($1,'Synthetic tote',1,100,100,NOW()) RETURNING id`, [r.id])).rows[0];
  return { id: String(r.id), item: String(it.id) };
}
const attribution = (o, creator) => pool.query(`INSERT INTO vibe_order_attribution(order_id,order_item_id,creator_user_id,product_id,quantity,attributed_line_amount,attribution_status,payment_status,order_status,gross_revenue,net_revenue,converted_at)
  VALUES($1,$2,$3,'p1',1,100,'CONVERTED','PAID','PLACED',100,100,NOW())`, [o.id, o.item, creator]);
const cart = async (sess, viewer) => String((await pool.query(`INSERT INTO vibe_commerce_cart_sessions(session_id,viewer_user_id) VALUES($1,$2) RETURNING id`, [sess, viewer ? String(viewer) : null])).rows[0].id);
const journey = async (sess, viewer, cartId) => String((await pool.query(`INSERT INTO vibe_commerce_checkout_journeys(checkout_session_id,viewer_user_id,cart_session_id) VALUES($1,$2,$3) RETURNING id`, [sess, viewer ? String(viewer) : null, cartId || null])).rows[0].id);
const P = '/api/v1/vibes/commerce';
const row = async (t, where, args) => (await pool.query(`SELECT * FROM ${t} WHERE ${where}`, args)).rows[0];
K.run('v8c 08 vibes checkout authz (S3 gate removed)', async () => {
  const started = await K.startWith({});
  check('server starts', started, K.serverLog().slice(-400)); if (!started) return;
  const A = await K.member('Alice A', 'alice_az'), B = await K.member('Bob B', 'bob_az');
  const oA = await order(A), oB = await order(B);
  await attribution(oA, '888'); await attribution(oB, '777');
  const cA = await cart('cart-A', A.id), cB = await cart('cart-B', B.id), cAnon = await cart('cart-anon', null);
  await journey('js-A', A.id, cA); await journey('js-B', B.id, cB); await journey('js-legacy-anon', null, null);
  const post = (p, body, token, headers) => K.api('POST', P + p, { token, body, headers });
  const base = await snapshot();
  const unchanged = async (label) => { const d = diff(base, await snapshot()); check(label + ' — database unchanged', d.length === 0, d.join(',')); };

  // ---- complete: anonymous and forged identities ----
  let r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-B', orderId: oB.id });
  check('complete: anonymous caller → 401', r.status === 401, r.text.slice(0, 120));
  for (const [name, h, q] of [['x-user-id header', { 'x-user-id': String(B.id) }, ''], ['x-howdi-user-id header', { 'x-howdi-user-id': String(B.id) }, ''], ['userId query', {}, `?userId=${B.id}&user_id=${B.id}`], ['forged bearer', { authorization: 'Bearer forged-' + crypto.randomBytes(8).toString('hex') }, '']]) {
    r = await K.api('POST', P + '/checkout-journey/complete' + q, { body: { checkoutSessionId: 'js-B', orderId: oB.id, viewerUserId: String(B.id), userId: String(B.id) }, headers: h });
    check(`complete: forged identity (${name}) → 401`, r.status === 401, r.status);
  }
  await unchanged('complete anonymous/forged');
  // ---- complete: signed-in but not the owner ----
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-B', orderId: oB.id }, A.token); check("complete: A on B's journey with B's order → 404", r.status === 404, r.text.slice(0, 120));
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-A', orderId: oB.id }, A.token); check("complete: A's journey with B's order → 404", r.status === 404, r.status);
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-B', orderId: oA.id }, A.token); check("complete: B's journey with A's order → 404", r.status === 404, r.status);
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-legacy-anon', orderId: oA.id }, A.token); check('complete: a journey with no recorded owner cannot be completed by anyone → 404', r.status === 404, r.status);
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'nope', orderId: oA.id }, A.token); check('complete: unknown journey → 404', r.status === 404, r.status);
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-A', orderId: 'not-a-uuid' }, A.token); check('complete: malformed orderId → 400', r.status === 400, r.status);
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-A' }, A.token); check('complete: missing orderId → 400', r.status === 400, r.status);
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-A', orderId: '00000000-0000-4000-8000-000000000000' }, A.token); check('complete: a well-formed orderId that is nobody\'s → 404', r.status === 404, r.status);
  const e1 = await post('/checkout-journey/complete', { checkoutSessionId: 'js-B', orderId: oB.id }, A.token), e2 = await post('/checkout-journey/complete', { checkoutSessionId: 'nope', orderId: oB.id }, A.token);
  check('complete: unknown journey and another customer\'s journey answer identically (no enumeration)', e1.status === e2.status && e1.json?.code === e2.json?.code, [e1.status, e2.status]);
  await unchanged('complete by non-owner');
  // ---- start / cart-checkout-start ----
  r = await post('/checkout-journey/start', { checkoutSessionId: 'js-new', cartSessionId: 'cart-A' }); check('start: anonymous → 401', r.status === 401, r.status);
  r = await post('/cart-checkout-start', { sessionId: 'cart-B' }); check('cart-checkout-start: anonymous → 401', r.status === 401, r.status);
  r = await post('/checkout-journey/start', { checkoutSessionId: 'js-new', cartSessionId: 'cart-B' }, A.token); check("start: A with B's cart → 404", r.status === 404, r.status);
  r = await post('/checkout-journey/start', { checkoutSessionId: 'js-B', cartSessionId: 'cart-A' }, A.token); check("start: A re-using B's checkout session id → 404 (journey untouched)", r.status === 404, r.status);
  r = await post('/cart-checkout-start', { sessionId: 'cart-B' }, A.token); check("cart-checkout-start: A on B's cart → 404", r.status === 404, r.status);
  await unchanged('start/cart-checkout-start by anonymous or non-owner');
  // ---- legitimate flow (positive control: the correction does not break the real customer) ----
  r = await post('/cart-checkout-start', { sessionId: 'cart-anon' }, A.token); check('cart-checkout-start: own/unclaimed cart → 200 and claimed by the caller', r.status === 200 && (await row('vibe_commerce_cart_sessions', 'id=$1', [cAnon])).viewer_user_id === String(A.id), r.status);
  r = await post('/checkout-journey/start', { checkoutSessionId: 'js-A', cartSessionId: 'cart-A' }, A.token); check('start: owner re-starts own journey → 200', r.status === 200 && r.json?.journey?.viewer_user_id === String(A.id), r.status);
  const jb = await row('vibe_commerce_checkout_journeys', 'checkout_session_id=$1', ['js-B']);
  check("B's journey and cart were never touched by A", jb.status === 'STARTED' && jb.order_id === null && (await row('vibe_commerce_cart_sessions', 'id=$1', [cB])).status === 'ACTIVE');
  const before = await snapshot();
  const fire = (n, fn) => Promise.all(Array.from({ length: n }, fn));
  const anonBurst = await fire(20, () => post('/checkout-journey/complete', { checkoutSessionId: 'js-A', orderId: oA.id }));
  check('complete: 20 concurrent anonymous requests → all 401', anonBurst.every((x) => x.status === 401), anonBurst.map((x) => x.status));
  const forgedBurst = await fire(20, (_, i) => post('/checkout-journey/complete', { checkoutSessionId: 'js-B', orderId: oB.id }, i % 2 ? A.token : undefined));
  check("complete: 20 concurrent attempts on B's journey/order by A or anonymous → none succeed", forgedBurst.every((x) => x.status === 404 || x.status === 401), forgedBurst.map((x) => x.status));
  check('database unchanged after the concurrent hostile bursts', diff(before, await snapshot()).length === 0, diff(before, await snapshot()).join(','));
  const tp0 = (await pool.query(`SELECT COUNT(*)::int n FROM vibe_commerce_order_creator_touchpoints WHERE order_id=$1`, [oB.id])).rows[0].n;
  check("no creator touchpoint exists for B's order (no reconcile was triggered for it)", tp0 === 0);
  // owner completes concurrently: exactly one completion, the rest idempotent, no duplicate side effects
  const ownerBurst = await fire(10, () => post('/checkout-journey/complete', { checkoutSessionId: 'js-A', orderId: oA.id }, A.token));
  check('complete: owner, 10 concurrent requests → all 200, none 5xx', ownerBurst.every((x) => x.status === 200), ownerBurst.map((x) => x.status));
  const ja = await row('vibe_commerce_checkout_journeys', 'checkout_session_id=$1', ['js-A']);
  check('journey COMPLETED with A\'s order, cart CONVERTED, exactly one touchpoint for the owner\'s order',
    ja.status === 'COMPLETED' && String(ja.order_id) === oA.id && (await row('vibe_commerce_cart_sessions', 'id=$1', [cA])).status === 'CONVERTED' && (await pool.query(`SELECT COUNT(*)::int n FROM vibe_commerce_order_creator_touchpoints WHERE order_id=$1`, [oA.id])).rows[0].n === 1);
  const oA2 = await order(A);
  r = await post('/checkout-journey/complete', { checkoutSessionId: 'js-A', orderId: oA2.id }, A.token); check('complete: a completed journey cannot be re-pointed at another order → 409', r.status === 409, r.status);
  check("B's order and journey still untouched at the end", (await row('vibe_commerce_checkout_journeys', 'checkout_session_id=$1', ['js-B'])).status === 'STARTED' && (await pool.query(`SELECT COUNT(*)::int n FROM vibe_commerce_order_creator_touchpoints WHERE order_id=$1`, [oB.id])).rows[0].n === 0);
});
