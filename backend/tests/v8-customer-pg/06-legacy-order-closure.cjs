'use strict';
// Shop S3 closure — LEGACY ORDER WRITES (founder direction 2026-10-21, Option 2), on the real server and a real PostgreSQL
// database, synthetic people and orders only.
//   * every non-read request under /api/orders/** is refused before any handler (404 SHOP_FEATURE_DISABLED; the payment-provider
//     event answers 503 + Retry-After), for every write method, as the order's owner, as another person and signed out, in every
//     path spelling the server could route (trailing/repeated slashes, case, percent-encoding, dot segments, query strings,
//     backslashes, double encoding) and under method-override headers;
//   * the database is byte-identical before and after the whole battery (every table, no exclusions);
//   * authorised reads are unchanged: GET/HEAD/OPTIONS statuses are printed so they can be compared with the baseline run.
// MODE=baseline runs the same battery against a server WITHOUT the closure to show what the gap looked like: it records, never
// fails on, the answers and the database difference. Default MODE=closed asserts the closure.
const K = require('./lib.cjs');
const crypto = require('node:crypto');
const { check, pool } = K;
const MODE = process.env.MODE === 'baseline' ? 'baseline' : 'closed';
const LABEL = 'v8c 06 legacy order closure (' + MODE + ')';
const SECRET = 'closure-test-secret-' + crypto.randomBytes(6).toString('hex');
const PROVIDER = 'TESTPAY';
const UUID = '0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b';
const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE', 'PROPFIND', 'MKCOL', 'PURGE'];

async function raw(method, p, { token, headers, body } = {}) {
  const h = { 'content-type': 'application/json', ...(headers || {}) }; if (token) h.authorization = 'Bearer ' + token;
  let r;
  try { r = await fetch(K.base() + p, { method, headers: h, body: ['GET', 'HEAD', 'OPTIONS'].includes(method) ? undefined : (body === undefined ? '{}' : JSON.stringify(body)) }); }
  catch (e) { return { status: 0, text: String(e.message || e), json: null, headers: new Headers() }; }
  const text = method === 'HEAD' ? '' : await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, text, json, headers: r.headers };
}
// Whole-database fingerprint: every table in public, row count + md5 of its rows in a stable order. No exclusions.
async function snapshot() {
  const tables = (await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1`)).rows.map((r) => r.tablename);
  const snap = {};
  for (const t of tables) {
    const r = (await pool.query(`SELECT COUNT(*)::int n, COALESCE(md5(string_agg(x::text, '|' ORDER BY x::text)), '') h FROM "${t}" x`)).rows[0];
    snap[t] = `${r.n}:${r.h}`;
  }
  return snap;
}
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((t) => a[t] !== b[t]);

const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
const rand = () => crypto.randomBytes(4).toString('hex').toUpperCase();
async function order(user, over = {}) {
  const r = (await pool.query(
    `INSERT INTO orders(order_number,user_id,status,payment_status,payment_method,subtotal,discount_total,shipping_total,tax_total,grand_total,currency,delivery_city,delivery_state,delivery_name,delivery_phone,delivery_address_line1,created_at,updated_at,order_kind)
     VALUES($1,$2,$3,$4,$5,100,0,0,0,100,'INR','Warangal','Telangana','Synthetic Owner','9000011111','1 Synthetic Lane',$6,$6,'SALE') RETURNING id`,
    ['CL' + rand(), user.id, over.status || 'PLACED', over.pay || 'PENDING', over.method || 'COD', ago(60)])).rows[0];
  await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,created_at) VALUES($1,'Synthetic tote',1,100,100,$2)`, [r.id, ago(60)]);
  return String(r.id);
}

K.run(LABEL, async () => {
  const started = await K.startWith({ HOWDI_PAYMENT_PROVIDER: PROVIDER, HOWDI_PAYMENT_ADAPTER_SECRET: SECRET });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  const owner = await K.mkUser('Order Owner'), other = await K.mkUser('Other Person');
  const own = await order(owner), paid = await order(owner, { status: 'CONFIRMED', pay: 'PAID', method: 'UPI' }), theirs = await order(other);

  // ---- the paths: every write route the server has under /api/orders/**, with the owner's real order ids
  const routes = [
    '/api/orders', '/api/orders/pricing-quote', '/api/orders/payment-provider-event',
    `/api/orders/${own}/cancel`, `/api/orders/${paid}/cancel-paid`, `/api/orders/${paid}/cancellation-refund-retry`,
    `/api/orders/${own}/returns/items`, `/api/orders/${paid}/returns/items/${UUID}/refund-retry`, `/api/orders/${own}/replacement-cancel`,
    `/api/orders/${own}/delivery-exceptions/1/action`, `/api/orders/${own}/payment-retry`, `/api/orders/${theirs}/cancel`,
    `/api/orders/${own}/tax-documents/INV-1/export-token`, `/api/orders/${own}/tax-documents/INV-1/notify`, `/api/orders/${own}/something-new-later`,
  ];
  const variants = (p) => [
    p, p + '/', p + '//', p.replace('/api/orders', '//api//orders'), p.toUpperCase(), p.replace('/api/orders', '/Api/Orders'),
    p + '?user_id=1&x=%00', p.replace('/api/orders', '/api/%6frders'), p.replace('/api/orders', '/api%2forders'), p.replace('/api/orders', '/api/orders%2f.'),
    p.replace('/api/orders', '/api/shop/../orders'), p.replace('/api/orders', '/api/./orders'), p.replace('/api/orders', '/api/%2e/orders'),
    p.replace('/api/orders', '/api/%256frders'), '/' + p.slice(1).replace(/\//g, '%2f'),
    p.replace('/api/orders', '\\api\\orders'), p.replace('/api/orders', '/api/orders;x=1'),
  ];
  const all = []; for (const r of routes) for (const v of variants(r)) all.push(v);
  const uniq = [...new Set(all)];

  const before = await snapshot();
  const answers = {}; const bad = []; let n = 0;
  const who = [['owner', owner.token], ['other person', other.token], ['signed out', null]];
  for (const p of uniq) for (const m of WRITE_METHODS) for (const [, token] of who) {
    const r = await raw(m, p, { token }); n++;
    const key = `${r.status}${r.json && r.json.code ? ' ' + r.json.code : ''}`; answers[key] = (answers[key] || 0) + 1;
    if (MODE === 'closed') {
      // every write is a closed answer: 404 SHOP_FEATURE_DISABLED (503 for the payment event). A plain 404 would mean the gate did
      // not run for that spelling, so it is counted as a bypass candidate even though no handler matched.
      let d = p; for (let i = 0; i < 2; i++) { try { d = decodeURIComponent(d); } catch { break; } }
      const evt = /(^|\/)payment-provider-event\/*$/i.test(require('node:path').posix.normalize(d.replace(/\\/g, '/').split('?')[0]));
      const closedAnswer = r.json && r.json.code === 'SHOP_FEATURE_DISABLED' && ((evt && !p.includes(';')) ? r.status === 503 : r.status === 404);
      const unroutable = false;
      if (!closedAnswer && !unroutable) bad.push(`${m} ${p} [${token ? 'authed' : 'anon'}] → ${r.status} ${r.text.slice(0, 70)}`);
    }
  }
  const after = await snapshot();
  const changed = diff(before, after);
  console.log(`INFO  ${n} write requests (${uniq.length} path spellings × ${WRITE_METHODS.length} methods × 3 callers); answers: ${JSON.stringify(answers)}`);
  console.log(`INFO  tables changed by the battery: ${changed.length ? changed.join(', ') : 'none'}`);
  if (MODE === 'baseline') { console.log('INFO  baseline mode: recorded only, nothing asserted about the closure'); }
  else {
    check(`${n} write requests all refused by the closure (no handler answer, no bypass)`, bad.length === 0, bad.slice(0, 6).join(' | '));
    check('the database is identical before and after the whole battery (every table, no exclusions)', changed.length === 0, changed.join(','));
    const closedCount = Object.entries(answers).filter(([k]) => /SHOP_FEATURE_DISABLED/.test(k)).reduce((s, [, v]) => s + v, 0);
    check('the closure answer is the dominant answer (spot-check the gate really ran)', closedCount > n * 0.5, JSON.stringify(answers));
  }

  // ---- the payment-provider event, with a VALIDLY SIGNED body: not verified, not processed, no retry storm
  const ev = { event_id: 'evt-' + rand(), checkout_id: 'chk', provider_payment_id: 'pay_' + rand(), payment_status: 'PAID', amount: 100, currency: 'INR', transaction_code: 'PT-DOES-NOT-EXIST' };
  const canon = [PROVIDER, ev.event_id, ev.checkout_id, ev.provider_payment_id, ev.payment_status, Number(ev.amount).toFixed(2), ev.currency].join('|');
  const sig = crypto.createHmac('sha256', SECRET).update(canon).digest('hex');
  const hv = { 'x-howdi-payment-provider': PROVIDER, 'x-howdi-provider-signature': sig };
  const good = await raw('POST', '/api/orders/payment-provider-event', { headers: hv, body: ev });
  const forged = await raw('POST', '/api/orders/payment-provider-event', { headers: { ...hv, 'x-howdi-provider-signature': 'f'.repeat(64) }, body: ev });
  console.log(`INFO  payment event: valid signature → ${good.status} ${good.json && (good.json.code || good.json.message)} | forged signature → ${forged.status} ${forged.json && (forged.json.code || forged.json.message)} | Retry-After=${good.headers.get('retry-after')}`);
  if (MODE === 'closed') {
    check('valid-signature payment event → 503 SHOP_FEATURE_DISABLED with Retry-After (not 200, not processed)', good.status === 503 && good.json.code === 'SHOP_FEATURE_DISABLED' && good.headers.get('retry-after') === '3600', good.text.slice(0, 120));
    check('forged-signature event gets the same answer (the signature is not even evaluated)', forged.status === 503 && forged.json.code === 'SHOP_FEATURE_DISABLED');
    check('no payment/order table changed after the events', diff(after, await snapshot()).length === 0);
  }

  // ---- method override: a read carrying a write verb is closed; the same read without it is untouched
  const ov = await raw('GET', `/api/orders/${own}/cancel`, { token: owner.token, headers: { 'x-http-method-override': 'POST' } });
  const ov2 = await raw('GET', '/api/orders', { token: owner.token, headers: { 'x-http-method': 'DELETE' } });
  console.log(`INFO  GET + X-HTTP-Method-Override: POST → ${ov.status} ${ov.json && ov.json.code}; GET + X-HTTP-Method: DELETE → ${ov2.status} ${ov2.json && ov2.json.code}`);
  if (MODE === 'closed') check('method-override headers naming a write verb are closed', ov.status === 404 && ov.json.code === 'SHOP_FEATURE_DISABLED' && ov2.status === 404 && ov2.json.code === 'SHOP_FEATURE_DISABLED');
  const harmless = await raw('GET', '/api/orders/me', { token: owner.token, headers: { 'x-http-method-override': 'GET' } });
  if (MODE === 'closed') check('an override that names a read verb does not close a read', harmless.status === 200, String(harmless.status));

  // ---- reads: authorised behaviour preserved (printed for the baseline comparison, asserted in closed mode)
  const reads = [
    ['owner', 'GET', '/api/orders/me', owner.token], ['owner', 'GET', `/api/orders/${own}`, owner.token], ['owner', 'GET', `/api/orders/${own}/action-policy`, owner.token],
    ['owner', 'GET', `/api/orders/${own}/returns/status`, owner.token], ['owner', 'GET', `/api/orders/${own}/cancellation-status`, owner.token],
    ['owner', 'GET', `/api/orders/${own}/fulfillment-timeline`, owner.token], ['owner', 'GET', `/api/orders/${own}/payment-status`, owner.token],
    ['owner', 'GET', `/api/orders/${own}/delivery-resolution`, owner.token], ['owner', 'GET', `/api/orders/${own}/resolution-center`, owner.token],
    ['owner', 'GET', `/api/orders/${own}/tax-documents`, owner.token],
    ['other person', 'GET', `/api/orders/${own}`, other.token], ['other person', 'GET', `/api/orders/${own}/action-policy`, other.token],
    ['signed out', 'GET', '/api/orders/me', null], ['signed out', 'GET', `/api/orders/${own}`, null],
    ['owner', 'HEAD', '/api/orders/me', owner.token], ['owner', 'HEAD', `/api/orders/${own}`, owner.token], ['signed out', 'OPTIONS', '/api/orders', null], ['owner', 'OPTIONS', `/api/orders/${own}/cancel`, owner.token],
  ];
  const readResults = [];
  for (const [who2, m, p, token] of reads) { const r = await raw(m, p, { token }); readResults.push(`${who2} ${m} ${p.replace(own, '{own}').replace(theirs, '{theirs}')} → ${r.status}`); }
  for (const line of readResults) console.log('READ  ' + line);
  if (MODE === 'closed') {
    const st = (i) => Number(readResults[i].split('→')[1]);
    check('owner reads: list, detail, action-policy, returns/status all answer 200', [0, 1, 2, 3].every((i) => st(i) === 200), readResults.slice(0, 4).join(' | '));
    check('another person cannot read the owner’s order (ownership check intact)', st(10) !== 200 && st(11) !== 200, readResults.slice(10, 12).join(' | '));
    check('signed-out reads are still refused by authentication (401)', st(12) === 401 && st(13) === 401, readResults.slice(12, 14).join(' | '));
    check('OPTIONS is still the CORS preflight (204)', st(16) === 204 && st(17) === 204, readResults.slice(16).join(' | '));
  }
  check('suite finished', true);
});
