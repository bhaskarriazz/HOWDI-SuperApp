'use strict';
// Shop S3 closure profile — what the legacy checkout MUST do while S3 closure is in force (founder direction 2026-10-21).
// It does not replace tests/shop-s2-pg (the 179 historical assertions stay as the pre-closure baseline); it states the
// closed-state expectations for the same entry points: quote/order/cancel writes refused with SHOP_FEATURE_DISABLED, stock and
// order tables untouched, webhook 503 + Retry-After, and the read-only paths (cart validate, product reads, order reads) intact.
const K = require('../shop-s2-pg/lib.cjs');
const { api, pool, mkUser, mkVendor, mkProduct, check, finish } = K;
const DISABLED = (r) => r.status === 404 && r.json && r.json.code === 'SHOP_FEATURE_DISABLED';
const count = async (t) => Number((await pool.query(`SELECT COUNT(*)::int n FROM ${t}`)).rows[0].n);
(async () => {
  const alice = await mkUser('Alice Buyer', 'alice_s3'); const maker = await mkUser('Asha Maker', 'asha_s3');
  const v = await mkVendor(maker, 'Asha Crochet'); const p1 = await mkProduct(v, 'Tote', { price: 500, stock: 5 }); const p2 = await mkProduct(v, 'Pouch', { price: 300, stock: 50 });
  const snap = async () => ({ orders: await count('orders'), items: await count('order_items'), locks: await count('checkout_quote_locks'), stock: (await pool.query(`SELECT id,stock FROM vendor_products ORDER BY id`)).rows.map((r) => r.id + ':' + r.stock).join(',') });
  const before = await snap();
  // -- closed writes --
  let r = await api('POST', '/api/orders/pricing-quote', { token: alice.token, body: { items: [{ product_id: p1, quantity: 1 }] } });
  check('S3 quote (signed in) is disabled, not served', DISABLED(r), r);
  r = await api('POST', '/api/orders/pricing-quote', { body: { items: [{ product_id: p1, quantity: 1 }] } });
  check('S3 quote (signed out) is disabled — the closure answers before the 401 the baseline gave', DISABLED(r), r);
  r = await api('POST', '/api/orders', { token: alice.token, body: { items: [{ product_id: p1, quantity: 1 }], payment_method: 'COD' } });
  check('S3 place order is disabled', DISABLED(r), r);
  const many = await Promise.all(Array.from({ length: 8 }, (_, i) => api('POST', '/api/orders', { token: alice.token, body: { items: [{ product_id: i % 2 ? p1 : p2, quantity: 1 }] } })));
  check('S3 8 concurrent order attempts: all disabled, none 500', many.every(DISABLED), many.map((x) => x.status));
  for (const [m, pth] of [['POST', '/api/orders/11111111-1111-4111-8111-111111111111/cancel'], ['POST', '/api/orders/11111111-1111-4111-8111-111111111111/returns/items'], ['POST', '/api/orders/11111111-1111-4111-8111-111111111111/payment-retry'], ['POST', '/api/orders/11111111-1111-4111-8111-111111111111/delivery-exceptions/1/action']]) {
    r = await api(m, pth, { token: alice.token, body: {} }); check(`S3 ${m} ${pth.replace(/[0-9a-f-]{36}/, '{id}')} is disabled`, DISABLED(r), r);
  }
  r = await api('POST', '/api/orders/payment-provider-event', { body: { event_id: 'e1' } });
  check('S3 payment-provider-event answers 503 SHOP_FEATURE_DISABLED (provider retries later)', r.status === 503 && r.json && r.json.code === 'SHOP_FEATURE_DISABLED', r);
  const after = await snap();
  check('S3 no order, order item or quote lock created; no stock moved', JSON.stringify(before) === JSON.stringify(after), { before, after });
  // -- paths that must keep working --
  r = await api('POST', '/api/shop/cart/validate', { body: { items: [{ productId: p1, quantity: 2 }] } });
  check('S3 cart validate still answers (read-only price + stock check)', r.status === 200 && r.json && JSON.stringify(r.json).includes(String(p1)), r);
  check('S3 cart validate changed nothing', JSON.stringify(await snap()) === JSON.stringify(before));
  r = await api('GET', '/api/orders/me', { token: alice.token }); check('S3 own order list is still readable (200, no orders)', r.status === 200, r);
  r = await api('GET', '/api/orders/me'); check('S3 order list signed out is still 401', r.status === 401, r);
  await finish('shop-s3 closure profile');
})().catch((e) => { console.log('CRASH', e.message); process.exit(1); });
