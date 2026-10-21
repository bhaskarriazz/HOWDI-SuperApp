'use strict';
// Shop S3 EXTENDED CLOSURE (2026-10-21) on the real server + PostgreSQL, synthetic data only. This suite tests the S3 GATE
// (the server as shipped); the authorization correction underneath it is tested separately, gate removed, by 08.
//   * every identified Vibes checkout-state and vendor order/return/shipment write is refused before any handler
//     (404 SHOP_FEATURE_DISABLED) for anonymous callers, owners, other customers and forged identities, for every write
//     method, in encoded / double-slash / dot-segment / case spellings, under method-override headers, and in concurrent bursts;
//   * the whole database (every table) is identical afterwards;
//   * authorised reads and the classified non-checkout paths keep working (they are printed, not assumed).
const crypto = require('node:crypto');
const K = require('./lib.cjs');
const { check, pool } = K;
async function snapshot() {
  const tables = (await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1`)).rows.map((r) => r.tablename); const s = {};
  for (const t of tables) {
    const expr = t === 'user_sessions' ? `(to_jsonb(x) - 'last_seen_at')::text` : 'x::text'; // session heartbeat only (any authenticated read)
    const r = (await pool.query(`SELECT COUNT(*)::int n, COALESCE(md5(string_agg(${expr},'|' ORDER BY ${expr})),'') h FROM "${t}" x`)).rows[0]; s[t] = `${r.n}:${r.h}`;
  }
  return s;
}
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((t) => a[t] !== b[t]);
const rand = () => crypto.randomBytes(4).toString('hex').toUpperCase();
const DISABLED = (r) => r.status === 404 && r.json && r.json.code === 'SHOP_FEATURE_DISABLED';
K.run('v8c 09 extended closure', async () => {
  const started = await K.startWith({});
  check('server starts', started, K.serverLog().slice(-400)); if (!started) return;
  const A = await K.member('Alice A', 'alice_ec'), B = await K.member('Bob B', 'bob_ec'), V = await K.member('Vera Vendor', 'vera_ec');
  const vp = (await pool.query(`INSERT INTO vendor_profiles(user_id,business_name,owner_name,status) VALUES($1,'Vera Crafts','Vera','active') RETURNING id`, [V.id])).rows[0].id;
  const ord = async (u) => {
    const r = (await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,payment_method,subtotal,discount_total,shipping_total,tax_total,grand_total,currency,delivery_city,delivery_state,delivery_name,delivery_phone,delivery_address_line1,created_at,updated_at,order_kind)
      VALUES($1,$2,'PLACED','PAID','UPI',100,0,0,0,100,'INR','Warangal','Telangana','Synthetic','9000011111','1 Synthetic Lane',NOW(),NOW(),'SALE') RETURNING id`, ['EC' + rand(), u.id])).rows[0];
    await pool.query(`INSERT INTO order_items(order_id,vendor_profile_id,product_name,quantity,unit_price,line_total,created_at) VALUES($1,$2,'Synthetic tote',1,100,100,NOW())`, [r.id, vp]);
    return String(r.id);
  };
  const oA = await ord(A);
  const cartB = String((await pool.query(`INSERT INTO vibe_commerce_cart_sessions(session_id,viewer_user_id) VALUES('cart-B-ec',$1) RETURNING id`, [String(B.id)])).rows[0].id);
  await pool.query(`INSERT INTO vibe_commerce_checkout_journeys(checkout_session_id,viewer_user_id,cart_session_id) VALUES('js-B-ec',$1,$2)`, [String(B.id), cartB]);
  const R = '0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b';
  const routes = [
    ['POST', '/api/v1/vibes/commerce/checkout-journey/start', { checkoutSessionId: 'js-B-ec', cartSessionId: 'cart-B-ec' }],
    ['POST', '/api/v1/vibes/commerce/checkout-journey/complete', { checkoutSessionId: 'js-B-ec', orderId: oA }],
    ['POST', '/api/v1/vibes/commerce/cart-checkout-start', { sessionId: 'cart-B-ec' }],
    ['POST', '/api/v1/vibes/commerce/direct-checkout/issue', { selectionId: R }],
    ['POST', '/api/v1/vibes/commerce/direct-checkout/link-order', { checkoutToken: 'x', orderId: oA }],
    ['POST', '/api/v1/vibes/commerce/selection/validate', { productId: '1', quantity: 1, idempotencyKey: 'k' }],
    ['POST', '/api/v1/vibes/commerce/selection/consume', { id: R }],
    ['POST', `/api/v1/vibes/commerce/live/${R}/checkout-start`, {}],
    ['POST', `/api/vendor/orders/${oA}/return`, { reasonCode: 'X' }],
    ['PUT', `/api/vendor/orders/${oA}/status`, { status: 'PACKED' }],
    ['POST', `/api/vendor/shipments/${R}/shiprocket/create`, {}],
    ['POST', `/api/vendor/shipments/${R}/fulfillment`, { action: 'ship' }],
    ['PUT', `/api/vendor/shipments/${R}/delivery-method`, {}],
  ];
  const before = await snapshot(); let n = 0; const bad = [];
  const spell = (p) => [p, p + '/', p.toUpperCase(), p.replace(/\//g, '//'), p.replace('/api/', '/api%2f'), '/x/..' + p, p.replace('/api/', '/api/./'), p + '?_method=GET'];
  const who = [['anonymous', undefined, {}], ['owner A', A.token, {}], ['other B', B.token, {}], ['vendor', V.token, {}], ['forged x-user-id', undefined, { 'x-user-id': String(B.id) }], ['forged bearer', 'forged-' + rand(), {}]];
  for (const [m0, p0, body] of routes) for (const p of spell(p0)) for (const [, token, headers] of who) for (const m of [m0, 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const r = await K.api(m, p, { token, body, headers }); n++;
    // the upper-cased spelling can legitimately be an unrouted path; the closure must still have answered it (it is judged case-folded)
    if (!DISABLED(r)) bad.push(`${m} ${p} ${token ? 'tok' : 'anon'} → ${r.status}`);
  }
  check(`every write (${n} requests: ${routes.length} routes × 8 spellings × 6 identities × 4-5 methods) is refused with 404 SHOP_FEATURE_DISABLED`, bad.length === 0, bad.slice(0, 6).join(' | '));
  for (const h of ['x-http-method-override', 'x-http-method', 'x-method-override']) {
    const r = await K.api('GET', '/api/vendor/returns', { token: V.token, headers: { [h]: 'POST' } }); check(`GET + ${h}: POST is closed`, DISABLED(r), r.status);
  }
  const burst = await Promise.all(Array.from({ length: 60 }, (_, i) => K.api('POST', routes[i % routes.length][1], { token: i % 2 ? A.token : undefined, body: routes[i % routes.length][2] })));
  check('60 concurrent hostile/owner requests across all closed routes: all refused, none 5xx', burst.every(DISABLED), burst.map((x) => x.status).filter((s) => s !== 404));
  const d = diff(before, await snapshot());
  console.log('INFO  tables changed by the battery: ' + (d.length ? d.join(',') : 'none'));
  check('database fingerprint identical after the whole battery (all tables)', d.length === 0, d.join(','));
  // ---- reads and classified non-closed paths still work ----
  const reads = [];
  const g = async (label, p, token) => { const r = await K.api('GET', p, { token }); reads.push(`${label} → ${r.status}`); return r; };
  const vo = await g('vendor GET /api/vendor/orders', '/api/vendor/orders', V.token), vr = await g('vendor GET /api/vendor/returns', '/api/vendor/returns', V.token);
  const an = await g('anonymous GET /api/vendor/returns', '/api/vendor/returns'), cr = await g('GET cart-recovery', '/api/v1/vibes/commerce/cart-recovery', A.token);
  const om = await g('GET /api/orders/me (owner)', '/api/orders/me', A.token);
  console.log('INFO  reads: ' + reads.join(' | '));
  check('authorised vendor reads still answer 200', vo.status === 200 && vr.status === 200, reads.join(' | '));
  check('anonymous vendor read is still refused by authentication (401), not by the closure', an.status === 401, an.status);
  check('other authorised GETs still answer 200 (cart-recovery, own orders)', cr.status === 200 && om.status === 200, [cr.status, om.status]);
  const cv = await K.api('POST', '/api/shop/cart/validate', { body: { items: [] } });
  check('POST /api/shop/cart/validate (read-only) is not closed', !DISABLED(cv), cv.status);
  const cs = await K.api('POST', '/api/v1/vibes/commerce/cart-sync', { token: A.token, body: { sessionId: 'x' } });
  check('cart-sync (classified: cart state only) is not closed — Connect/Vibes features are not expanded into', !DISABLED(cs), cs.status);
  check('suite finished', true);
});
