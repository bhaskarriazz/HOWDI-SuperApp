'use strict';

const crypto = require('node:crypto');
const { environmentAllowed, databaseAllowed } = require('./phase3-preview-gate.cjs');
const { mayAct } = require('./account-status.cjs');

const BASE = '/api/v8/sandbox/checkout';
const TABLE_MARKER = 'howdi-sandbox-provider-orders-v1';
const EVENT_MARKER = 'howdi-sandbox-provider-events-v1';
const API_VERSION = '2025-01-01';
const CODE = () => 'SCP-' + crypto.randomBytes(12).toString('hex').toUpperCase();
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const need = (condition, status, code, message) => { if (!condition) throw fail(status, code, message); };
const one = async (db, sql, values) => (await db.query(sql, values)).rows[0];
const safeText = (v, max = 254) => typeof v === 'string' && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);

function digestMatches(actual, expected, encoding = 'hex') {
  if (typeof actual !== 'string') return false;
  if (encoding === 'hex' && !/^[a-f0-9]+$/i.test(actual)) return false;
  if (encoding === 'base64' && !/^[A-Za-z0-9+/]+={0,2}$/.test(actual)) return false;
  let left, right;
  try { left = Buffer.from(actual, encoding); right = Buffer.from(expected, encoding); } catch { return false; }
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function normalizedItems(body, catalogue) {
  need(body?.synthetic_preview === true && !Object.hasOwn(body, 'test_outcome'), 400,
    'SYNTHETIC_ONLY', 'Use the synthetic preview order flow.');
  need(body.payment_method === 'razorpay_test' || body.payment_method === 'cashfree_sandbox',
    400, 'PAYMENT_METHOD_INVALID', 'Choose an available sandbox provider.');
  need(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= catalogue.length,
    400, 'ITEMS_INVALID', 'Choose synthetic catalogue items.');
  const seen = new Set();
  return body.items.map(line => {
    const item = catalogue.find(candidate => candidate.sku === line?.sku);
    need(item && !seen.has(item.sku), 400, 'ITEMS_INVALID', 'Unknown or duplicate synthetic item.');
    seen.add(item.sku);
    need(Number.isSafeInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 10,
      400, 'QUANTITY_INVALID', 'Use a quantity from 1 to 10.');
    return { sku: item.sku, name: item.name, unit_paise: item.unit_paise,
      quantity: line.quantity, total_paise: item.unit_paise * line.quantity };
  }).sort((a, b) => a.sku.localeCompare(b.sku));
}

function createSandboxPaymentProviders({ pool, getBody, getSessionUserFromRequest, sendJSON,
  catalogue, env = process.env, fetchImpl = globalThis.fetch }) {
  let schemaReady = false;
  const sandboxEnabled = () => environmentAllowed(env, 'HOWDI_SANDBOX_CHECKOUT');
  const providerConfig = provider => {
    if (!sandboxEnabled() || env.MONEY_DISABLED !== 'true') return null;
    if (provider === 'razorpay_test') {
      const keyId = env.HOWDI_RAZORPAY_TEST_KEY_ID;
      const keySecret = env.HOWDI_RAZORPAY_TEST_KEY_SECRET;
      const webhookSecret = env.HOWDI_RAZORPAY_TEST_WEBHOOK_SECRET;
      if (env.HOWDI_SANDBOX_RAZORPAY_TEST !== '1' || !/^rzp_test_[A-Za-z0-9]{8,}$/.test(keyId || '') ||
          !safeText(keySecret, 256) || !keySecret || !safeText(webhookSecret, 256) || !webhookSecret) return null;
      return { provider, keyId, keySecret, webhookSecret };
    }
    if (provider === 'cashfree_sandbox') {
      const clientId = env.HOWDI_CASHFREE_SANDBOX_CLIENT_ID;
      const clientSecret = env.HOWDI_CASHFREE_SANDBOX_CLIENT_SECRET;
      const webhookSecret = env.HOWDI_CASHFREE_SANDBOX_WEBHOOK_SECRET;
      const testPhone = env.HOWDI_CASHFREE_SANDBOX_TEST_PHONE;
      if (env.HOWDI_SANDBOX_CASHFREE !== '1' || !safeText(clientId, 256) || !clientId ||
          !safeText(clientSecret, 256) || !clientSecret || !safeText(webhookSecret, 256) || !webhookSecret ||
          !/^\d{10}$/.test(testPhone || '')) return null;
      return { provider, clientId, clientSecret, webhookSecret, testPhone, apiVersion: API_VERSION };
    }
    return null;
  };

  async function initialize() {
    schemaReady = false;
    if (!sandboxEnabled()) return false;
    const name = (await pool.query('SELECT current_database() AS name')).rows[0]?.name;
    if (!databaseAllowed(name)) return false;
    const state = await one(pool, `SELECT
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_orders'),'pg_class')=$1 AND
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_events'),'pg_class')=$2 AND
      has_table_privilege(current_user,'public.howdi_sandbox_provider_orders','SELECT') AND
      has_table_privilege(current_user,'public.howdi_sandbox_provider_orders','INSERT') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','state','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','provider_order_id','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','payment_session_id','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','last_verified_at','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','updated_at','UPDATE') AND
      has_table_privilege(current_user,'public.howdi_sandbox_provider_events','SELECT') AND
      has_table_privilege(current_user,'public.howdi_sandbox_provider_events','INSERT') AS ready`, [TABLE_MARKER, EVENT_MARKER]);
    schemaReady = state?.ready === true;
    return schemaReady;
  }

  function capabilities() {
    return Object.fromEntries(['razorpay_test', 'cashfree_sandbox'].map(provider => {
      const enabled = schemaReady && Boolean(providerConfig(provider));
      return [provider, { enabled, environment: 'sandbox', reason_code: enabled ? null :
        (!schemaReady ? 'PROVIDER_SCHEMA_NOT_READY' : 'PROVIDER_CONFIGURATION_REQUIRED') }];
    }));
  }

  // The parent checkout dispatcher treats true as "this request was handled".
  // Return it only after writing a matched provider response so it never falls
  // through and attempts a second response/header mutation.
  const json = (res, status, value) => {
    if (typeof res.getHeader !== 'function' || res.getHeader('Cache-Control') !== 'no-store') res.setHeader('Cache-Control', 'no-store');
    sendJSON(res, status, value);
    return true;
  };
  const orderDto = row => ({
    code: row.code, state: row.state, payment_method: row.provider,
    payment_status: row.state === 'paid' ? 'paid' : row.state === 'declined' || row.state === 'failed' ? 'failed' : row.state,
    items: row.items, total_paise: Number(row.total_paise), currency: row.currency,
    created_at: row.created_at, expires_at: row.expires_at,
    // An uncertain order is never made payable from the client. Provider identifiers remain
    // private until the server has durably recorded a confirmed pending order.
    provider_order_id: row.state === 'pending' || row.state === 'paid' ? row.provider_order_id || null : null,
    payment_session_id: row.state === 'pending' || row.state === 'paid' ? row.payment_session_id || null : null,
    ...(!(row.provider_order_id && ['pending', 'paid'].includes(row.state)) ? {} : { checkout: row.provider === 'razorpay_test'
      ? { key_id: providerConfig(row.provider)?.keyId || null, order_id: row.provider_order_id,
          amount: Number(row.total_paise), currency: 'INR' }
      : { order_id: row.provider_order_id, payment_session_id: row.payment_session_id,
          environment: 'sandbox' } }),
    sandbox: true, real_money: false, dispatch: false, unit: 'paise',
  });

  async function providerRequest(url, config, method, body) {
    const headers = { 'content-type': 'application/json' };
    if (config.provider === 'razorpay_test') {
      headers.authorization = 'Basic ' + Buffer.from(config.keyId + ':' + config.keySecret).toString('base64');
    } else {
      headers['x-client-id'] = config.clientId;
      headers['x-client-secret'] = config.clientSecret;
      headers['x-api-version'] = config.apiVersion;
    }
    let response;
    try {
      response = await fetchImpl(url, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: 'error', signal: AbortSignal.timeout(8000) });
    } catch { throw Object.assign(fail(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider outcome requires reconciliation.'), { uncertain: true }); }
    let data;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok) {
      // A request timeout can occur after the provider created the order. Do not classify it as
      // a definite rejection; reconciliation is required just as for transport/5xx failures.
      const definite = response.status >= 400 && response.status < 500 && response.status !== 408;
      throw Object.assign(fail(definite ? 502 : 503, definite ? 'PROVIDER_REJECTED' : 'PROVIDER_OUTCOME_UNCERTAIN',
        definite ? 'The sandbox provider rejected this order.' : 'Provider outcome requires reconciliation.'), { uncertain: !definite });
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw Object.assign(fail(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider outcome requires reconciliation.'), { uncertain: true });
    }
    return data;
  }

  function providerOrderUrl(provider, id) {
    const enc = encodeURIComponent(id);
    if (provider === 'razorpay_test') return `https://api.razorpay.com/v1/orders/${enc}`;
    return `https://sandbox.cashfree.com/pg/orders/${enc}`;
  }

  async function verifyRazorpayPayment(row, paymentId, config) {
    need(/^pay_[A-Za-z0-9]+$/.test(paymentId || ''), 400,
      'PAYMENT_CALLBACK_INVALID', 'Payment confirmation is incomplete.');
    const payment = await providerRequest(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, config, 'GET');
    need(payment.id === paymentId && payment.order_id === row.provider_order_id &&
      Number(payment.amount) === Number(row.total_paise) && payment.currency === row.currency,
    409, 'PAYMENT_ORDER_MISMATCH', 'Provider payment does not match this test order.');
    return payment.status === 'captured' ? 'paid' : payment.status === 'failed' ? 'declined' : 'pending';
  }

  async function reconcile(row, callback, config) {
    if (row.provider === 'razorpay_test') {
      const orderId = callback.razorpay_order_id;
      const paymentId = callback.razorpay_payment_id;
      const signature = callback.razorpay_signature;
      need(orderId === row.provider_order_id && /^pay_[A-Za-z0-9]+$/.test(paymentId || '') &&
        /^[a-f0-9]{64}$/i.test(signature || ''), 400, 'PAYMENT_CALLBACK_INVALID', 'Payment confirmation is incomplete.');
      const expected = crypto.createHmac('sha256', config.keySecret).update(orderId + '|' + paymentId).digest('hex');
      need(digestMatches(signature, expected), 401, 'PAYMENT_SIGNATURE_INVALID', 'Payment confirmation could not be verified.');
      return verifyRazorpayPayment(row, paymentId, config);
    }
    if (callback.order_id != null) need(callback.order_id === row.provider_order_id, 409,
      'PAYMENT_ORDER_MISMATCH', 'Provider order does not match this test order.');
    const order = await providerRequest(providerOrderUrl(row.provider, row.provider_order_id), config, 'GET');
    need(order.order_id === row.provider_order_id && Math.round(Number(order.order_amount) * 100) === Number(row.total_paise) &&
      order.order_currency === row.currency, 409, 'PAYMENT_ORDER_MISMATCH', 'Provider order does not match this test order.');
    if (order.order_status === 'PAID') return 'paid';
    if (order.order_status === 'EXPIRED') return 'expired';
    return 'pending';
  }

  async function createProviderOrder(uid, provider, items, requestKey, requestHash) {
    const db = await pool.connect();
    let row, duplicate = false;
    try {
      await db.query('BEGIN');
      // Serialize the per-account daily cap and duplicate-key lookup in the same short transaction.
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`howdi:sandbox-provider:${uid}`]);
      row = await one(db, 'SELECT * FROM public.howdi_sandbox_provider_orders WHERE user_id=$1 AND request_key=$2 FOR UPDATE', [uid, requestKey]);
      if (row) {
        need(row.request_hash === requestHash, 409, 'KEY_CONFLICT', 'Retry key belongs to a different sandbox order.');
        duplicate = true;
        if (row.state === 'creating' || row.state === 'uncertain') {
          throw fail(409, 'PROVIDER_RECONCILIATION_REQUIRED', 'This request is awaiting provider reconciliation. Do not retry with a new key.');
        }
      } else {
        const recent = await one(db, `SELECT count(*)::int AS count FROM public.howdi_sandbox_provider_orders
          WHERE user_id=$1 AND created_at>NOW()-INTERVAL '1 day'`, [uid]);
        need(recent.count < 20, 429, 'SANDBOX_LIMIT', 'Daily sandbox provider order limit reached.');
        const total = items.reduce((n, item) => n + item.total_paise, 0);
        need(Number.isSafeInteger(total) && total >= 100, 400, 'AMOUNT_INVALID', 'Sandbox order amount is invalid.');
        const account = await one(db, 'SELECT id FROM public.users WHERE id=$1 AND is_active IS TRUE', [uid]);
        need(account, 401, 'SIGN_IN_REQUIRED', 'Sign in to use sandbox checkout.');
        const code = CODE();
        row = await one(db, `INSERT INTO public.howdi_sandbox_provider_orders
          (code,user_id,request_key,request_hash,provider,items,total_paise,currency,state,provider_order_id,expires_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,'INR','creating',$8,NOW()+INTERVAL '15 minutes') RETURNING *`,
        [code, uid, requestKey, requestHash, provider, JSON.stringify(items), total,
          provider === 'cashfree_sandbox' ? code : null]);
      }
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
    finally { db.release(); }
    if (duplicate) return { row, duplicate: true };

    let providerCreated = false;
    let external = null;
    try {
      const config = providerConfig(provider);
      need(config, 503, 'PROVIDER_CONFIGURATION_REQUIRED', 'This sandbox provider is not configured.');
      if (provider === 'razorpay_test') {
        external = await providerRequest('https://api.razorpay.com/v1/orders', config, 'POST', {
          amount: Number(row.total_paise), currency: 'INR', receipt: row.code,
          notes: { howdi_sandbox_order: row.code },
        });
        providerCreated = true;
        if (!(typeof external.id === 'string' && /^order_[A-Za-z0-9]+$/.test(external.id) &&
          Number(external.amount) === Number(row.total_paise) && external.currency === 'INR' &&
          external.receipt === row.code)) throw Object.assign(fail(503, 'PROVIDER_OUTCOME_UNCERTAIN',
            'Provider order requires reconciliation.'), { uncertain: true });
      } else {
        external = await providerRequest('https://sandbox.cashfree.com/pg/orders', config, 'POST', {
          order_id: row.code, order_amount: Number(row.total_paise) / 100, order_currency: 'INR',
          // Use a provider-approved sandbox test number only. Never forward real Customer PII.
          customer_details: { customer_id: 'howdi_' + row.code, customer_phone: config.testPhone },
          order_note: 'HOWDI synthetic sandbox checkout',
        });
        providerCreated = true;
        if (!(external.order_id === row.code && typeof external.payment_session_id === 'string' &&
          external.payment_session_id.length >= 16 && external.payment_session_id.length <= 2048)) {
          throw Object.assign(fail(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider order requires reconciliation.'), { uncertain: true });
        }
      }
      row = await one(pool, `UPDATE public.howdi_sandbox_provider_orders SET
        provider_order_id=$2,payment_session_id=$3,state='pending',updated_at=NOW()
        WHERE code=$1 AND user_id=$4 AND state='creating' RETURNING *`,
      [row.code, provider === 'razorpay_test' ? external.id : external.order_id,
        provider === 'cashfree_sandbox' ? external.payment_session_id : null, uid]);
      need(row, 503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider order requires reconciliation.');
      return { row, duplicate: false };
    } catch (e) {
      const state = e.uncertain || providerCreated ? 'uncertain' : 'failed';
      const providerOrderId = provider === 'razorpay_test' && /^order_[A-Za-z0-9]+$/.test(external?.id || '')
        ? external.id
        : provider === 'cashfree_sandbox' && external?.order_id === row.code ? external.order_id : null;
      const paymentSessionId = provider === 'cashfree_sandbox' && typeof external?.payment_session_id === 'string' &&
        external.payment_session_id.length >= 16 && external.payment_session_id.length <= 2048
        ? external.payment_session_id : null;
      await pool.query(`UPDATE public.howdi_sandbox_provider_orders SET state=$2,updated_at=NOW()
        ,provider_order_id=COALESCE(provider_order_id,$3),payment_session_id=COALESCE(payment_session_id,$4)
        WHERE code=$1 AND state='creating'`, [row.code, state, providerOrderId, paymentSessionId]).catch(() => {});
      throw e;
    }
  }

  async function readRaw(req, max = 262144) {
    return new Promise((resolve, reject) => {
      const chunks = []; let size = 0; let settled = false;
      const done = (err, value) => { if (settled) return; settled = true; clearTimeout(timer); err ? reject(err) : resolve(value); };
      const timer = setTimeout(() => { req.destroy(); done(fail(408, 'WEBHOOK_TIMEOUT', 'Webhook request timed out.')); }, 5000);
      req.on('data', chunk => { size += chunk.length; if (size > max) { req.destroy(); done(fail(413, 'WEBHOOK_TOO_LARGE', 'Webhook request is too large.')); } else chunks.push(chunk); });
      req.on('end', () => done(null, Buffer.concat(chunks)));
      req.on('error', () => done(fail(400, 'WEBHOOK_INVALID', 'Webhook request could not be read.')));
    });
  }

  async function recordReconciliation(row, state, eventId, payloadHash) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const current = await one(db, `SELECT * FROM public.howdi_sandbox_provider_orders
        WHERE code=$1 AND user_id=$2 FOR UPDATE`, [row.code, row.user_id]);
      need(current, 404, 'ORDER_NOT_FOUND', 'Sandbox order was not found.');
      const event = await one(db, `INSERT INTO public.howdi_sandbox_provider_events
        (provider,event_id,order_code,payload_sha256,verified_state)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(provider,event_id) DO NOTHING RETURNING event_id`,
      [current.provider, eventId, current.code, payloadHash, state]);
      if (!event) {
        const prior = await one(db, `SELECT order_code,payload_sha256,verified_state
          FROM public.howdi_sandbox_provider_events WHERE provider=$1 AND event_id=$2`, [current.provider, eventId]);
        need(prior && prior.order_code === current.code && prior.payload_sha256 === payloadHash && prior.verified_state === state,
          409, 'PROVIDER_EVENT_CONFLICT', 'Provider event identity conflicts with recorded evidence.');
        await db.query('COMMIT');
        return { row: current, duplicate: true };
      }
      const updated = await one(db, `UPDATE public.howdi_sandbox_provider_orders SET
        state=CASE WHEN state='paid' THEN state
          WHEN state IN ('declined','failed','expired') AND $2='pending' THEN state
          WHEN $2='paid' THEN 'paid' ELSE $2 END,
        last_verified_at=NOW(),updated_at=NOW()
        WHERE code=$1 AND user_id=$3 RETURNING *`, [current.code, state, current.user_id]);
      await db.query('COMMIT');
      return { row: updated, duplicate: !event };
    } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
    finally { db.release(); }
  }

  async function webhook(req, res, provider) {
    need(schemaReady && sandboxEnabled(), 404, 'SANDBOX_DISABLED', 'Sandbox webhook is unavailable.');
    const config = providerConfig(provider);
    need(config, 404, 'SANDBOX_DISABLED', 'Sandbox webhook is unavailable.');
    const raw = await readRaw(req);
    const bodyText = raw.toString('utf8');
    const signature = provider === 'razorpay_test' ? req.headers['x-razorpay-signature'] : req.headers['x-webhook-signature'];
    let eventId;
    if (provider === 'razorpay_test') {
      const providerEventId = req.headers['x-razorpay-event-id'];
      need(typeof providerEventId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(providerEventId), 400,
        'WEBHOOK_INVALID', 'Webhook event identity is required.');
      const expected = crypto.createHmac('sha256', config.webhookSecret).update(raw).digest('hex');
      need(digestMatches(signature, expected), 401, 'WEBHOOK_SIGNATURE_INVALID', 'Webhook signature could not be verified.');
      eventId = providerEventId;
    } else {
      const timestamp = req.headers['x-webhook-timestamp'];
      need(typeof timestamp === 'string' && /^\d{10,16}$/.test(timestamp), 400, 'WEBHOOK_INVALID', 'Webhook timestamp is required.');
      const expected = crypto.createHmac('sha256', config.webhookSecret).update(timestamp + bodyText).digest('base64');
      need(digestMatches(signature, expected, 'base64'), 401, 'WEBHOOK_SIGNATURE_INVALID', 'Webhook signature could not be verified.');
      eventId = sha256(timestamp + ':' + sha256(raw));
    }
    let payload;
    try { payload = JSON.parse(bodyText); } catch { throw fail(400, 'WEBHOOK_INVALID', 'Webhook body is invalid.'); }
    const providerOrderId = provider === 'razorpay_test'
      ? payload?.payload?.payment?.entity?.order_id || payload?.payload?.order?.entity?.id
      : payload?.data?.order?.order_id || payload?.data?.order_id;
    need(typeof providerOrderId === 'string' && providerOrderId.length <= 100, 400, 'WEBHOOK_INVALID', 'Webhook order reference is missing.');
    const row = await one(pool, `SELECT * FROM public.howdi_sandbox_provider_orders
      WHERE provider=$1 AND provider_order_id=$2`, [provider, providerOrderId]);
    need(row, 404, 'ORDER_NOT_FOUND', 'Sandbox order was not found.');
    let state;
    if (provider === 'razorpay_test') {
      const payment = payload?.payload?.payment?.entity;
      need(typeof payload?.event === 'string' && payload.event.startsWith('payment.') &&
        payment?.order_id === row.provider_order_id && typeof payment?.id === 'string', 400,
        'WEBHOOK_INVALID', 'Webhook payment reference is missing.');
      state = await verifyRazorpayPayment(row, payment.id, config);
    } else {
      state = await reconcile(row, {}, config);
    }
    const eventHash = sha256(raw);
    const reconciled = await recordReconciliation(row, state, eventId, eventHash);
    if (reconciled.duplicate) return json(res, 200, { status: 'success', duplicate: true });
    return json(res, 200, { status: 'success', reconciled: true });
  }

  async function handle(req, res, url) {
    const path = url.pathname.replace(/\/+$/, '');
    const webhookMatch = path.match(/^\/api\/v8\/sandbox\/checkout\/providers\/(razorpay|cashfree)\/webhook$/);
    if (webhookMatch && req.method === 'POST') {
      try {
        const provider = webhookMatch[1] === 'razorpay' ? 'razorpay_test' : 'cashfree_sandbox';
        return await webhook(req, res, provider);
      } catch (e) {
        if (e.status) return json(res, e.status, { status: 'error', code: e.code });
        return json(res, 503, { status: 'error', code: 'WEBHOOK_RECONCILIATION_UNAVAILABLE' });
      }
    }
    if (!(path === BASE + '/provider-orders' || path.startsWith(BASE + '/provider-orders/'))) return false;
    try {
      need(sandboxEnabled() && schemaReady, 503, 'PROVIDER_SCHEMA_NOT_READY', 'Sandbox provider checkout is not configured.');
      const user = await getSessionUserFromRequest(req);
      need(mayAct(user) && Number.isSafeInteger(Number(user?.id)) && Number(user.id) > 0,
        401, 'SIGN_IN_REQUIRED', 'Sign in to use sandbox checkout.');
      const uid = Number(user.id);
      const codeMatch = path.match(/^\/api\/v8\/sandbox\/checkout\/provider-orders\/(SCP-[A-F0-9]{24})$/);
      if (req.method === 'GET' && codeMatch) {
        const row = await one(pool, 'SELECT * FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2', [codeMatch[1], uid]);
        need(row, 404, 'ORDER_NOT_FOUND', 'Sandbox order not found.');
        return json(res, 200, { status: 'success', order: orderDto(row) });
      }
      const verifyMatch = path.match(/^\/api\/v8\/sandbox\/checkout\/provider-orders\/(SCP-[A-F0-9]{24})\/verify$/);
      if (req.method === 'POST' && verifyMatch) {
        const row = await one(pool, 'SELECT * FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2', [verifyMatch[1], uid]);
        need(row, 404, 'ORDER_NOT_FOUND', 'Sandbox order not found.');
        if (row.state === 'paid') return json(res, 200, { status: 'success', order: orderDto(row), duplicate: true });
        need(row.provider_order_id && !['creating', 'uncertain', 'failed', 'declined', 'expired'].includes(row.state),
          409, row.state === 'uncertain' || row.state === 'creating' ? 'PROVIDER_RECONCILIATION_REQUIRED' : 'ORDER_NOT_PAYABLE',
          'Sandbox payment cannot be verified in its current state.');
        const body = await getBody(req) || {};
        const state = await reconcile(row, body, providerConfig(row.provider));
        const eventId = 'verify:' + sha256(row.provider_order_id + ':' +
          (typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id + ':' : '') + state);
        const reconciled = await recordReconciliation(row, state, eventId,
          sha256(JSON.stringify({ provider_order_id: row.provider_order_id, state })));
        return json(res, 200, { status: 'success', order: orderDto(reconciled.row), duplicate: reconciled.duplicate });
      }
      if (req.method === 'GET' && path === BASE + '/provider-orders') {
        const rows = (await pool.query(`SELECT * FROM public.howdi_sandbox_provider_orders
          WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [uid])).rows;
        return json(res, 200, { status: 'success', orders: rows.map(orderDto) });
      }
      if (req.method !== 'POST' || path !== BASE + '/provider-orders') {
        throw fail(405, 'METHOD_NOT_ALLOWED', 'Unsupported provider checkout action.');
      }
      const body = await getBody(req) || {};
      const method = body.payment_method;
      need(body.payment_method === method && ['razorpay_test', 'cashfree_sandbox'].includes(method),
        400, 'PAYMENT_METHOD_INVALID', 'Choose a supported sandbox payment method.');
      need(providerConfig(method), 503, 'PROVIDER_CONFIGURATION_REQUIRED', 'This sandbox provider is not configured.');
      const key = req.headers['idempotency-key'];
      need(typeof key === 'string' && /^[A-Za-z0-9_-]{16,100}$/.test(key), 400,
        'KEY_REQUIRED', 'A retry-safe request key is required.');
      const items = normalizedItems(body, catalogue);
      const request = { payment_method: method, items };
      const hash = sha256(JSON.stringify(request));
      const result = await createProviderOrder(uid, method, items, key, hash);
      return json(res, result.duplicate ? 200 : 201, {
        status: 'success', order: orderDto(result.row), duplicate: result.duplicate,
        sandbox: true, real_money: false, dispatch: false,
      });
    } catch (e) {
      const status = Number.isInteger(e.status) ? e.status : 503;
      const code = typeof e.code === 'string' ? e.code : 'SANDBOX_PROVIDER_UNAVAILABLE';
      return json(res, status, { status: 'error', code,
        message: Number.isInteger(e.status) ? e.message : 'Sandbox provider checkout is temporarily unavailable.' });
    }
  }

  return { initialize, capabilities, handle };
}

module.exports = { createSandboxPaymentProviders, normalizedItems, TABLE_MARKER, EVENT_MARKER, API_VERSION };
