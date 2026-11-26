'use strict';

const crypto = require('node:crypto');
const { environmentAllowed, databaseAllowed } = require('./phase3-preview-gate.cjs');
const { mayAct } = require('./account-status.cjs');
const { actorContextConfigured, beginActorTransaction, trackClient, rollbackAndGetDiscardError,
  withActorTransaction, withWebhookTransaction } = require('./sandbox-payment-db-context.cjs');

const BASE = '/api/v8/sandbox/checkout';
const TABLE_MARKER = 'howdi-sandbox-provider-orders-v3-rls';
const EVENT_MARKER = 'howdi-sandbox-provider-events-v3-rls';
const REFUND_MARKER = 'howdi-sandbox-provider-refunds-v2-rls';
const REFUND_EVENT_MARKER = 'howdi-sandbox-provider-refund-events-v2-rls';
const ACTOR_KEY_MARKER = 'howdi-sandbox-payment-actor-keys-v1';
const CONTEXT_NONCE_MARKER = 'howdi-sandbox-payment-context-nonces-v1';
const API_VERSION = '2026-01-01';
const CODE = () => 'SCP-' + crypto.randomBytes(12).toString('hex').toUpperCase();
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const UUID_NAMESPACE = Buffer.from('6ba7b8109dad11d180b400c04fd430c8', 'hex');
function stableUuid(value) {
  const digest = crypto.createHash('sha1').update(UUID_NAMESPACE).update(String(value)).digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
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
    if (!sandboxEnabled() || env.MONEY_DISABLED !== 'true' || !actorContextConfigured(env)) return null;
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

  const queryAsActor = (uid, sql, values = []) => withActorTransaction(pool, uid, env,
    client => client.query(sql, values));
  const oneAsActor = async (uid, sql, values = []) => (await queryAsActor(uid, sql, values)).rows[0];
  const queryAsWebhook = (provider, providerOrderId, sql, values = []) =>
    withWebhookTransaction(pool, provider, providerOrderId, env, client => client.query(sql, values));
  const oneAsWebhook = async (provider, providerOrderId, sql, values = []) =>
    (await queryAsWebhook(provider, providerOrderId, sql, values)).rows[0];

  async function initialize() {
    schemaReady = false;
    if (!sandboxEnabled()) return false;
    const name = (await pool.query('SELECT current_database() AS name')).rows[0]?.name;
    if (!databaseAllowed(name)) return false;
    const state = await one(pool, `WITH RECURSIVE runtime_role_tree(oid) AS (
      SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user
      UNION
      SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN runtime_role_tree t ON m.member=t.oid
    ) SELECT
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_orders'),'pg_class')=$1 AND
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_events'),'pg_class')=$2 AND
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_refunds'),'pg_class')=$3 AND
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_refund_events'),'pg_class')=$4 AND
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_payment_actor_keys'),'pg_class')=$5 AND
      pg_catalog.obj_description(pg_catalog.to_regclass('public.howdi_sandbox_payment_context_nonces'),'pg_class')=$6 AND
      (SELECT pg_catalog.count(*)=6 AND pg_catalog.bool_and(c.relrowsecurity AND c.relforcerowsecurity
          AND c.relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='howdi_b0_dba'))
         FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relname=ANY(ARRAY['howdi_sandbox_payment_actor_keys',
          'howdi_sandbox_payment_context_nonces','howdi_sandbox_provider_orders','howdi_sandbox_provider_events',
          'howdi_sandbox_provider_refunds','howdi_sandbox_provider_refund_events'])) AND
      (SELECT pg_catalog.count(*)=4 AND pg_catalog.bool_and(cmd='ALL' AND
          pg_catalog.array_position(roles,'howdi_b0_runtime'::name) IS NOT NULL)
         FROM pg_catalog.pg_policies WHERE schemaname='public' AND policyname IN
        ('howdi_sandbox_provider_orders_scope','howdi_sandbox_provider_events_scope',
         'howdi_sandbox_provider_refunds_scope','howdi_sandbox_provider_refund_events_scope')) AND
      (SELECT pg_catalog.count(*)=6 AND pg_catalog.bool_and(cmd='ALL' AND
          pg_catalog.array_position(roles,'howdi_b0_dba'::name) IS NOT NULL)
         FROM pg_catalog.pg_policies WHERE schemaname='public' AND policyname IN
        ('howdi_sandbox_payment_actor_keys_owner','howdi_sandbox_payment_nonces_owner',
         'howdi_sandbox_provider_orders_owner','howdi_sandbox_provider_events_owner',
         'howdi_sandbox_provider_refunds_owner','howdi_sandbox_provider_refund_events_owner')) AND
      (SELECT pg_catalog.count(*)=10 AND pg_catalog.bool_and(p.prosecdef AND
          p.proowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='howdi_b0_dba') AND
          p.proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp'])
         FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname=ANY(ARRAY[
          'howdi_sandbox_payment_actor_payload_valid','howdi_sandbox_payment_webhook_payload_valid',
          'howdi_sandbox_payment_constant_time_equal',
          'howdi_sandbox_payment_authorize_actor_context','howdi_sandbox_payment_authorize_webhook_context',
          'howdi_sandbox_payment_actor_context_valid','howdi_sandbox_payment_actor_id',
          'howdi_sandbox_payment_webhook_scope','howdi_sandbox_payment_actor_context_ready',
          'howdi_sandbox_payment_cleanup_context_nonces'])) AND
      EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user AND NOT r.rolsuper AND NOT r.rolbypassrls
        AND r.rolname <> 'howdi_b0_dba') AND
      NOT pg_catalog.pg_has_role(current_user,'howdi_b0_dba','MEMBER') AND
      NOT EXISTS (SELECT 1 FROM runtime_role_tree t JOIN pg_catalog.pg_roles r ON r.oid=t.oid
        WHERE r.rolsuper OR r.rolbypassrls OR r.rolname='howdi_b0_dba') AND
      pg_catalog.has_schema_privilege(current_user,'public','USAGE') AND
      NOT pg_catalog.has_schema_privilege(current_user,'public','CREATE') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_orders','SELECT') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_orders','INSERT') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','state','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','provider_order_id','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','payment_session_id','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','provider_payment_id','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','last_verified_at','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_orders','updated_at','UPDATE') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_events','SELECT') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_events','INSERT') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_refunds','SELECT') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_refunds','INSERT') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_refunds','state','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_refunds','provider_refund_id','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_refunds','last_verified_at','UPDATE') AND
      pg_catalog.has_column_privilege(current_user,'public.howdi_sandbox_provider_refunds','updated_at','UPDATE') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_refund_events','SELECT') AND
      pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_provider_refund_events','INSERT') AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_actor_keys','SELECT') AND
      NOT EXISTS (SELECT 1 FROM unnest(ARRAY['howdi_sandbox_provider_orders','howdi_sandbox_provider_events',
        'howdi_sandbox_provider_refunds','howdi_sandbox_provider_refund_events']) t(name)
        WHERE pg_catalog.has_table_privilege(current_user,'public.'||t.name,'DELETE') OR
          pg_catalog.has_table_privilege(current_user,'public.'||t.name,'TRUNCATE')) AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_context_nonces','SELECT') AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_actor_keys','INSERT') AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_actor_keys','UPDATE') AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_actor_keys','DELETE') AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_context_nonces','INSERT') AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_context_nonces','UPDATE') AND
      NOT pg_catalog.has_table_privilege(current_user,'public.howdi_sandbox_payment_context_nonces','DELETE') AND
      pg_catalog.has_function_privilege(current_user,'public.howdi_sandbox_payment_actor_id()','EXECUTE') AND
      pg_catalog.has_function_privilege(current_user,'public.howdi_sandbox_payment_webhook_scope(text,text)','EXECUTE') AND
      pg_catalog.has_function_privilege(current_user,'public.howdi_sandbox_payment_actor_context_ready()','EXECUTE') AND
      CASE WHEN pg_catalog.to_regprocedure('public.howdi_sandbox_payment_authorize_actor_context()') IS NOT NULL
        THEN pg_catalog.has_function_privilege(current_user,
          pg_catalog.to_regprocedure('public.howdi_sandbox_payment_authorize_actor_context()')::oid,'EXECUTE')
        ELSE FALSE END AND
      CASE WHEN pg_catalog.to_regprocedure('public.howdi_sandbox_payment_authorize_webhook_context()') IS NOT NULL
        THEN pg_catalog.has_function_privilege(current_user,
          pg_catalog.to_regprocedure('public.howdi_sandbox_payment_authorize_webhook_context()')::oid,'EXECUTE')
        ELSE FALSE END AND
      NOT pg_catalog.has_function_privilege(current_user,'public.howdi_sandbox_payment_cleanup_context_nonces()','EXECUTE') AND
      COALESCE(public.howdi_sandbox_payment_actor_context_ready(),false) AS ready`,
    [TABLE_MARKER, EVENT_MARKER, REFUND_MARKER, REFUND_EVENT_MARKER, ACTOR_KEY_MARKER, CONTEXT_NONCE_MARKER]);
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

  async function providerRequest(url, config, method, body, extraHeaders = {}) {
    const headers = { 'content-type': 'application/json' };
    if (config.provider === 'razorpay_test') {
      headers.authorization = 'Basic ' + Buffer.from(config.keyId + ':' + config.keySecret).toString('base64');
    } else {
      headers['x-client-id'] = config.clientId;
      headers['x-client-secret'] = config.clientSecret;
      headers['x-api-version'] = config.apiVersion;
    }
    Object.assign(headers, extraHeaders);
    let response;
    try {
      response = await fetchImpl(url, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: 'error', signal: AbortSignal.timeout(8000) });
    } catch { throw Object.assign(fail(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider outcome requires reconciliation.'), { uncertain: true }); }
    let data;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok) {
      // Only known validation/auth/not-found responses are definite here. Conflict,
      // throttling, timeout and server errors can follow an accepted/idempotent request;
      // reconcile them instead of claiming rejection or creating a second operation.
      const definite = [400, 401, 403, 404, 422].includes(response.status);
      throw Object.assign(fail(definite ? 502 : 503, definite ? 'PROVIDER_REJECTED' : 'PROVIDER_OUTCOME_UNCERTAIN',
        definite ? 'The sandbox provider rejected this order.' : 'Provider outcome requires reconciliation.'), { uncertain: !definite });
    }
    if (!data || typeof data !== 'object') {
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

  const providerResult = (state, paymentSessionId = null, paymentId = null) => ({ state, paymentSessionId, paymentId });

  async function reconcile(row, callback, config) {
    if (row.provider === 'razorpay_test') {
      const orderId = callback.razorpay_order_id;
      const paymentId = callback.razorpay_payment_id;
      const signature = callback.razorpay_signature;
      need(orderId === row.provider_order_id && /^pay_[A-Za-z0-9]+$/.test(paymentId || '') &&
        /^[a-f0-9]{64}$/i.test(signature || ''), 400, 'PAYMENT_CALLBACK_INVALID', 'Payment confirmation is incomplete.');
      const expected = crypto.createHmac('sha256', config.keySecret).update(orderId + '|' + paymentId).digest('hex');
      need(digestMatches(signature, expected), 401, 'PAYMENT_SIGNATURE_INVALID', 'Payment confirmation could not be verified.');
      return providerResult(await verifyRazorpayPayment(row, paymentId, config), null, paymentId);
    }
    if (callback.order_id != null) need(callback.order_id === row.provider_order_id, 409,
      'PAYMENT_ORDER_MISMATCH', 'Provider order does not match this test order.');
    const order = await providerRequest(providerOrderUrl(row.provider, row.provider_order_id), config, 'GET');
    need(order.order_id === row.provider_order_id && Math.round(Number(order.order_amount) * 100) === Number(row.total_paise) &&
      order.order_currency === row.currency, 409, 'PAYMENT_ORDER_MISMATCH', 'Provider order does not match this test order.');
    need(typeof order.payment_session_id === 'string' && order.payment_session_id.length >= 16 &&
      order.payment_session_id.length <= 2048, 503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider session requires reconciliation.');
    if (order.order_status === 'EXPIRED') return providerResult('expired', order.payment_session_id);
    if (order.order_status === 'TERMINATED')
      return providerResult('cancelled', order.payment_session_id);
    // A termination request is not terminal. Hide checkout while the provider is
    // still resolving it; a later server lookup decides the final state.
    if (order.order_status === 'TERMINATION_REQUESTED')
      return providerResult('uncertain', order.payment_session_id);
    need(['ACTIVE','PAID'].includes(order.order_status),503,'PROVIDER_OUTCOME_UNCERTAIN',
      'Provider order status requires reconciliation.');

    // An order summary is not sufficient evidence of payment. Require a successful
    // payment row with exact order, amount and currency bindings before marking paid.
    const payments = await providerRequest(`https://sandbox.cashfree.com/pg/orders/${encodeURIComponent(row.provider_order_id)}/payments`, config, 'GET');
    need(Array.isArray(payments), 503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider payments require reconciliation.');
    const successful = payments.filter(payment => payment?.payment_status === 'SUCCESS');
    if (successful.length > 1) throw fail(409, 'PAYMENT_ORDER_MISMATCH', 'Multiple successful provider payments require manual reconciliation.');
    const matched = successful.find(payment => payment.order_id === row.provider_order_id &&
      payment.cf_payment_id != null && String(payment.cf_payment_id).length > 0 &&
      Math.round(Number(payment.order_amount) * 100) === Number(row.total_paise) &&
      payment.order_currency === row.currency &&
      Math.round(Number(payment.payment_amount) * 100) === Number(row.total_paise) &&
      payment.payment_currency === row.currency);
    if (successful.length && !matched) throw fail(409, 'PAYMENT_ORDER_MISMATCH', 'Provider payment does not match this test order.');
    if (order.order_status === 'PAID') {
      need(matched, 503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Paid order is awaiting matching payment evidence.');
      return providerResult('paid', order.payment_session_id, String(matched.cf_payment_id));
    }
    need(!matched,503,'PROVIDER_OUTCOME_UNCERTAIN','Payment is successful while provider order is not paid.');
    return providerResult('pending', order.payment_session_id, matched ? String(matched.cf_payment_id) : null);
  }

  async function createProviderOrder(uid, provider, items, requestKey, requestHash) {
    const db = await pool.connect();
    const tracked = trackClient(db);
    let discardError = null;
    let row, duplicate = false;
    try {
      await beginActorTransaction(db, uid, env);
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
    } catch (e) { discardError = await rollbackAndGetDiscardError(db, tracked, e); throw e; }
    finally { tracked.release(discardError); }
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
          order_expiry_time: new Date(row.expires_at).toISOString(),
          // Use a provider-approved sandbox test number only. Never forward real Customer PII.
          customer_details: { customer_id: 'howdi_' + row.code, customer_phone: config.testPhone },
          order_note: 'HOWDI synthetic sandbox checkout',
        }, { 'x-idempotency-key': stableUuid(`howdi-cashfree-order:${row.code}`) });
        providerCreated = true;
        if (!(external.order_id === row.code && typeof external.payment_session_id === 'string' &&
          external.payment_session_id.length >= 16 && external.payment_session_id.length <= 2048)) {
          throw Object.assign(fail(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Provider order requires reconciliation.'), { uncertain: true });
        }
      }
      row = await oneAsActor(uid, `UPDATE public.howdi_sandbox_provider_orders SET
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
      await queryAsActor(uid, `UPDATE public.howdi_sandbox_provider_orders SET state=$2,updated_at=NOW()
        ,provider_order_id=COALESCE(provider_order_id,$3),payment_session_id=COALESCE(payment_session_id,$4)
        WHERE code=$1 AND state='creating'`, [row.code, state, providerOrderId, paymentSessionId]).catch(() => {});
      throw e;
    }
  }

  const refundCode = () => 'SFR-' + crypto.randomBytes(12).toString('hex').toUpperCase();
  const refundState = (provider, status) => {
    if (provider === 'razorpay_test') {
      if (status === 'processed') return 'succeeded';
      if (status === 'failed') return 'failed';
      if (['created','pending'].includes(status)) return 'pending';
    } else {
      if (status === 'SUCCESS') return 'succeeded';
      if (['PENDING','PENDING_APPROVAL','ONHOLD'].includes(status)) return 'pending';
      if (['CANCELLED','REJECTED'].includes(status)) return 'failed';
    }
    throw Object.assign(fail(503, 'PROVIDER_OUTCOME_UNCERTAIN', 'Refund status requires reconciliation.'), { uncertain: true });
  };
  const refundDto = row => ({ code: row.code, order_code: row.order_code, state: row.state,
    amount_paise: Number(row.amount_paise), currency: row.currency, created_at: row.created_at,
    updated_at: row.updated_at, sandbox: true, real_money: false, dispatch: false });

  async function recordRefundReconciliation(refund, state, eventId, payloadHash, providerRefundId) {
    const db = await pool.connect();
    const tracked = trackClient(db);
    let discardError = null;
    try {
      await beginActorTransaction(db, refund.user_id, env);
      const current = await one(db, `SELECT * FROM public.howdi_sandbox_provider_refunds
        WHERE code=$1 AND user_id=$2 FOR UPDATE`, [refund.code, refund.user_id]);
      need(current, 404, 'REFUND_NOT_FOUND', 'Sandbox refund was not found.');
      need(['pending','succeeded','failed','uncertain'].includes(state),500,
        'REFUND_STATE_INVALID','Provider refund state is invalid.');
      const event = await one(db, `INSERT INTO public.howdi_sandbox_provider_refund_events
        (provider,event_id,user_id,refund_code,payload_sha256,verified_state)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(provider,event_id) DO NOTHING RETURNING event_id`,
      [current.provider, eventId, current.user_id, current.code, payloadHash, state]);
      if (!event) {
        const prior = await one(db, `SELECT refund_code,user_id,payload_sha256,verified_state
          FROM public.howdi_sandbox_provider_refund_events WHERE provider=$1 AND event_id=$2 AND user_id=$3`, [current.provider,eventId,current.user_id]);
        need(prior && prior.refund_code === current.code && Number(prior.user_id) === Number(current.user_id) && prior.payload_sha256 === payloadHash && prior.verified_state === state,
          409, 'PROVIDER_EVENT_CONFLICT', 'Provider refund event conflicts with recorded evidence.');
        await db.query('COMMIT');
        return { row: current, duplicate: true };
      }
      const updated = await one(db, `UPDATE public.howdi_sandbox_provider_refunds SET
        state=CASE WHEN state='succeeded' THEN state
          WHEN state='failed' AND $2='pending' THEN state ELSE $2 END,
        provider_refund_id=COALESCE($3,provider_refund_id),last_verified_at=NOW(),updated_at=NOW()
        WHERE code=$1 AND user_id=$4 RETURNING *`,
      [current.code,state,providerRefundId,current.user_id]);
      await db.query('COMMIT');
      return { row: updated, duplicate: false };
    } catch (e) { discardError = await rollbackAndGetDiscardError(db, tracked, e); throw e; }
    finally { tracked.release(discardError); }
  }

  async function createProviderRefund(uid, orderCode, amountPaise, requestKey, requestHash) {
    const db = await pool.connect();
    const tracked = trackClient(db);
    let discardError = null;
    let order, refund, duplicate = false;
    try {
      await beginActorTransaction(db, uid, env);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`howdi:sandbox-refund:${uid}:${orderCode}`]);
      order = await one(db, `SELECT * FROM public.howdi_sandbox_provider_orders
        WHERE code=$1 AND user_id=$2 FOR UPDATE`, [orderCode,uid]);
      need(order,404,'ORDER_NOT_FOUND','Sandbox order was not found.');
      refund = await one(db, `SELECT * FROM public.howdi_sandbox_provider_refunds
        WHERE user_id=$1 AND request_key=$2 FOR UPDATE`, [uid,requestKey]);
      if (refund) {
        need(refund.request_hash === requestHash && refund.order_code === orderCode,409,
          'KEY_CONFLICT','Retry key belongs to a different sandbox refund.');
        duplicate = true;
        need(!['creating','uncertain'].includes(refund.state),409,'PROVIDER_RECONCILIATION_REQUIRED',
          'This refund is awaiting provider reconciliation. Do not retry with a new key.');
      } else {
        need(order.state === 'paid' && order.provider_payment_id,409,'ORDER_NOT_REFUNDABLE',
          'Only a verified sandbox payment can be refunded.');
        need(Number.isSafeInteger(amountPaise) && amountPaise >= 100,400,'REFUND_AMOUNT_INVALID',
          'Refund amount must be at least 100 paise.');
        const reserved = await one(db, `SELECT COALESCE(sum(amount_paise),0)::bigint AS amount
          FROM public.howdi_sandbox_provider_refunds WHERE order_code=$1
          AND state IN ('creating','pending','succeeded','uncertain')`,[orderCode]);
        need(Number(reserved.amount) + amountPaise <= Number(order.total_paise),409,
          'REFUND_AMOUNT_EXCEEDS_CAPTURE','Refund amount exceeds the unrefunded payment amount.');
        const newRefundCode = refundCode();
        refund = await one(db, `INSERT INTO public.howdi_sandbox_provider_refunds
          (code,user_id,order_code,request_key,request_hash,provider,provider_payment_id,provider_refund_id,amount_paise,currency,state)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'creating') RETURNING *`,
        [newRefundCode,uid,orderCode,requestKey,requestHash,order.provider,order.provider_payment_id,
          order.provider === 'cashfree_sandbox' ? newRefundCode : null,amountPaise,order.currency]);
      }
      await db.query('COMMIT');
    } catch(e) { discardError = await rollbackAndGetDiscardError(db, tracked, e); throw e; }
    finally { tracked.release(discardError); }
    if (duplicate) return { row: refund, duplicate: true };

    let external;
    try {
      const config = providerConfig(order.provider);
      need(config,503,'PROVIDER_CONFIGURATION_REQUIRED','This sandbox provider is not configured.');
      if (order.provider === 'razorpay_test') {
        external = await providerRequest(`https://api.razorpay.com/v1/payments/${encodeURIComponent(order.provider_payment_id)}/refund`,
          config,'POST',{ amount: amountPaise, receipt: `HOWDI-${refund.code}`,
            notes: { howdi_sandbox_refund: refund.code } },
          { 'x-refund-idempotency': stableUuid(`howdi-razorpay-refund:${refund.code}`) });
        need(typeof external.id === 'string' && /^rfnd_[A-Za-z0-9]+$/.test(external.id) &&
          external.payment_id === order.provider_payment_id && Number(external.amount) === amountPaise &&
          (external.currency == null || external.currency === order.currency),503,
          'PROVIDER_OUTCOME_UNCERTAIN','Provider refund requires reconciliation.');
      } else {
        external = await providerRequest(`https://sandbox.cashfree.com/pg/orders/${encodeURIComponent(order.provider_order_id)}/refunds`,
          config,'POST',{ refund_amount: amountPaise / 100, refund_id: refund.code,
            refund_note: 'HOWDI synthetic sandbox refund', refund_speed: 'STANDARD' },
          { 'x-idempotency-key': stableUuid(`howdi-cashfree-refund:${refund.code}`) });
        need(external.refund_id === refund.code && external.order_id === order.provider_order_id &&
          Math.round(Number(external.refund_amount) * 100) === amountPaise &&
          (external.refund_currency == null || external.refund_currency === order.currency),503,
          'PROVIDER_OUTCOME_UNCERTAIN','Provider refund requires reconciliation.');
      }
      const state = refundState(order.provider,order.provider === 'razorpay_test' ? external.status : external.refund_status);
      const providerRefundId = order.provider === 'razorpay_test' ? external.id : external.refund_id;
      return await recordRefundReconciliation(refund,state,'create:'+sha256(refund.code),
        sha256(JSON.stringify({ id:providerRefundId, amount:amountPaise, state })),providerRefundId);
    } catch(e) {
      const failedState = e.uncertain || external ? 'uncertain' : 'failed';
      const possibleRefundId = order.provider === 'razorpay_test' && /^rfnd_[A-Za-z0-9]+$/.test(external?.id || '') ? external.id :
        order.provider === 'cashfree_sandbox' && external?.refund_id === refund.code ? external.refund_id : null;
      await recordRefundReconciliation(refund,failedState,'create-outcome:'+sha256(refund.code+':'+failedState),
        sha256(JSON.stringify({ refund:refund.code,state:failedState,error_code:e.code || 'PROVIDER_ERROR' })),possibleRefundId).catch(()=>{});
      throw e;
    }
  }

  async function reconcileProviderRefund(refund, order) {
    const config = providerConfig(refund.provider);
    need(config,503,'PROVIDER_CONFIGURATION_REQUIRED','This sandbox provider is not configured.');
    let providerRefundId = refund.provider_refund_id;
    if (!providerRefundId && refund.provider === 'razorpay_test') {
      const collection = await providerRequest(`https://api.razorpay.com/v1/payments/${encodeURIComponent(refund.provider_payment_id)}/refunds?count=100`,
        config,'GET');
      const matches = Array.isArray(collection?.items) ? collection.items.filter(item =>
        item?.receipt === `HOWDI-${refund.code}` || item?.notes?.howdi_sandbox_refund === refund.code) : [];
      need(matches.length <= 1,409,'PROVIDER_REFUND_AMBIGUOUS','Multiple provider refunds match this operation.');
      need(matches.length === 1 && typeof matches[0].id === 'string',409,'PROVIDER_RECONCILIATION_REQUIRED',
        'Provider has not returned a refund reference; do not retry automatically.');
      providerRefundId = matches[0].id;
    }
    need(providerRefundId,409,'PROVIDER_RECONCILIATION_REQUIRED',
      'Provider has not returned a refund reference; do not retry automatically.');
    const url = refund.provider === 'razorpay_test'
      ? `https://api.razorpay.com/v1/refunds/${encodeURIComponent(providerRefundId)}`
      : `https://sandbox.cashfree.com/pg/orders/${encodeURIComponent(order.provider_order_id)}/refunds/${encodeURIComponent(providerRefundId)}`;
    const external = await providerRequest(url,config,'GET');
    const valid = refund.provider === 'razorpay_test'
      ? external.id === providerRefundId && external.payment_id === refund.provider_payment_id &&
        Number(external.amount) === Number(refund.amount_paise) && (external.currency == null || external.currency === refund.currency)
      : external.refund_id === providerRefundId && external.order_id === order.provider_order_id &&
        Math.round(Number(external.refund_amount) * 100) === Number(refund.amount_paise) &&
        (external.refund_currency == null || external.refund_currency === refund.currency);
    need(valid,409,'PAYMENT_ORDER_MISMATCH','Provider refund does not match this sandbox refund.');
    const externalStatus = refund.provider === 'razorpay_test' ? external.status : external.refund_status;
    const state = refundState(refund.provider,externalStatus);
    return recordRefundReconciliation(refund,state,'reconcile:'+sha256(refund.code+':'+externalStatus),
      sha256(JSON.stringify({ id:external.id || external.refund_id, amount:refund.amount_paise, state })),providerRefundId);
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

  async function recordReconciliation(row, evidence, eventId, payloadHash) {
    const db = await pool.connect();
    const tracked = trackClient(db);
    let discardError = null;
    try {
      await beginActorTransaction(db, row.user_id, env);
      const current = await one(db, `SELECT * FROM public.howdi_sandbox_provider_orders
        WHERE code=$1 AND user_id=$2 FOR UPDATE`, [row.code, row.user_id]);
      need(current, 404, 'ORDER_NOT_FOUND', 'Sandbox order was not found.');
      const state = evidence.state;
      need(['pending','paid','declined','failed','expired','uncertain','cancelled'].includes(state), 500,
        'RECONCILIATION_STATE_INVALID', 'Provider reconciliation state is invalid.');
      const event = await one(db, `INSERT INTO public.howdi_sandbox_provider_events
        (provider,event_id,user_id,order_code,payload_sha256,verified_state)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(provider,event_id) DO NOTHING RETURNING event_id`,
      [current.provider, eventId, current.user_id, current.code, payloadHash, state]);
      if (!event) {
        const prior = await one(db, `SELECT order_code,user_id,payload_sha256,verified_state
          FROM public.howdi_sandbox_provider_events WHERE provider=$1 AND event_id=$2 AND user_id=$3`, [current.provider, eventId,current.user_id]);
        need(prior && prior.order_code === current.code && Number(prior.user_id) === Number(current.user_id) && prior.payload_sha256 === payloadHash && prior.verified_state === state,
          409, 'PROVIDER_EVENT_CONFLICT', 'Provider event identity conflicts with recorded evidence.');
        await db.query('COMMIT');
        return { row: current, duplicate: true };
      }
      const updated = await one(db, `UPDATE public.howdi_sandbox_provider_orders SET
        state=CASE WHEN state='paid' THEN state
          WHEN state IN ('declined','failed','expired','cancelled') AND $2='pending' THEN state
          WHEN $2='paid' THEN 'paid' ELSE $2 END,
        payment_session_id=COALESCE($4,payment_session_id),
        provider_payment_id=COALESCE($5,provider_payment_id),
        last_verified_at=NOW(),updated_at=NOW()
        WHERE code=$1 AND user_id=$3 RETURNING *`, [current.code, state, current.user_id,
        evidence.paymentSessionId, evidence.paymentId]);
      await db.query('COMMIT');
      return { row: updated, duplicate: !event };
    } catch (e) { discardError = await rollbackAndGetDiscardError(db, tracked, e); throw e; }
    finally { tracked.release(discardError); }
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
      const expected = crypto.createHmac('sha256', config.webhookSecret)
        .update(Buffer.concat([Buffer.from(timestamp, 'utf8'), raw])).digest('base64');
      need(digestMatches(signature, expected, 'base64'), 401, 'WEBHOOK_SIGNATURE_INVALID', 'Webhook signature could not be verified.');
      eventId = sha256(timestamp + ':' + sha256(raw));
    }
    let payload;
    try { payload = JSON.parse(bodyText); } catch { throw fail(400, 'WEBHOOK_INVALID', 'Webhook body is invalid.'); }
    const providerOrderId = provider === 'razorpay_test'
      ? payload?.payload?.payment?.entity?.order_id || payload?.payload?.order?.entity?.id
      : payload?.data?.order?.order_id || payload?.data?.order_id;
    need(typeof providerOrderId === 'string' && providerOrderId.length <= 100, 400, 'WEBHOOK_INVALID', 'Webhook order reference is missing.');
    const row = await oneAsWebhook(provider, providerOrderId, `SELECT * FROM public.howdi_sandbox_provider_orders
      WHERE provider=$1 AND provider_order_id=$2`, [provider, providerOrderId]);
    need(row, 404, 'ORDER_NOT_FOUND', 'Sandbox order was not found.');
    let evidence;
    if (provider === 'razorpay_test') {
      const payment = payload?.payload?.payment?.entity;
      need(typeof payload?.event === 'string' && payload.event.startsWith('payment.') &&
        payment?.order_id === row.provider_order_id && typeof payment?.id === 'string', 400,
        'WEBHOOK_INVALID', 'Webhook payment reference is missing.');
      evidence = providerResult(await verifyRazorpayPayment(row, payment.id, config), null, payment.id);
    } else {
      evidence = await reconcile(row, { order_id: row.provider_order_id }, config);
    }
    const eventHash = sha256(raw);
    const reconciled = await recordReconciliation(row, evidence, eventId, eventHash);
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
        const row = await oneAsActor(uid, 'SELECT * FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2', [codeMatch[1], uid]);
        need(row, 404, 'ORDER_NOT_FOUND', 'Sandbox order not found.');
        return json(res, 200, { status: 'success', order: orderDto(row) });
      }
      const verifyMatch = path.match(/^\/api\/v8\/sandbox\/checkout\/provider-orders\/(SCP-[A-F0-9]{24})\/verify$/);
      if (req.method === 'POST' && verifyMatch) {
        const row = await oneAsActor(uid, 'SELECT * FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2', [verifyMatch[1], uid]);
        need(row, 404, 'ORDER_NOT_FOUND', 'Sandbox order not found.');
        if (row.state === 'paid') return json(res, 200, { status: 'success', order: orderDto(row), duplicate: true });
        const recoverableCashfree = row.provider === 'cashfree_sandbox' && row.state === 'uncertain';
        need(row.provider_order_id && (recoverableCashfree || !['creating', 'uncertain', 'failed', 'declined', 'expired', 'cancelled'].includes(row.state)),
          409, row.state === 'uncertain' || row.state === 'creating' ? 'PROVIDER_RECONCILIATION_REQUIRED' : 'ORDER_NOT_PAYABLE',
          'Sandbox payment cannot be verified in its current state.');
        const body = await getBody(req) || {};
        const evidence = await reconcile(row, body, providerConfig(row.provider));
        const eventId = 'verify:' + sha256(row.provider_order_id + ':' +
          (evidence.paymentId || body.razorpay_payment_id || '') + ':' + evidence.state);
        const reconciled = await recordReconciliation(row, evidence, eventId,
          sha256(JSON.stringify({ provider_order_id: row.provider_order_id, ...evidence })));
        return json(res, 200, { status: 'success', order: orderDto(reconciled.row), duplicate: reconciled.duplicate });
      }
      const refundMatch = path.match(/^\/api\/v8\/sandbox\/checkout\/provider-orders\/(SCP-[A-F0-9]{24})\/refunds(?:\/(SFR-[A-F0-9]{24})\/reconcile)?$/);
      if (refundMatch) {
        const orderCode = refundMatch[1];
        const refundCodeValue = refundMatch[2];
        const order = await oneAsActor(uid, 'SELECT * FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2', [orderCode,uid]);
        need(order,404,'ORDER_NOT_FOUND','Sandbox order was not found.');
        if (req.method === 'GET' && !refundCodeValue) {
          const rows = (await queryAsActor(uid, `SELECT * FROM public.howdi_sandbox_provider_refunds
            WHERE order_code=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 50`,[orderCode,uid])).rows;
          return json(res,200,{ status:'success',refunds:rows.map(refundDto),sandbox:true,real_money:false });
        }
        if (req.method === 'POST' && refundCodeValue) {
          const refund = await oneAsActor(uid, `SELECT * FROM public.howdi_sandbox_provider_refunds
            WHERE code=$1 AND order_code=$2 AND user_id=$3`,[refundCodeValue,orderCode,uid]);
          need(refund,404,'REFUND_NOT_FOUND','Sandbox refund was not found.');
          if (refund.state === 'succeeded' || refund.state === 'failed')
            return json(res,200,{status:'success',refund:refundDto(refund),duplicate:true});
          const result = await reconcileProviderRefund(refund,order);
          return json(res,200,{status:'success',refund:refundDto(result.row),duplicate:result.duplicate});
        }
        if (req.method === 'POST' && !refundCodeValue) {
          const body = await getBody(req) || {};
          const amountPaise = body.amount_paise;
          need(Number.isSafeInteger(amountPaise) && amountPaise >= 100,400,'REFUND_AMOUNT_INVALID',
            'Refund amount must be at least 100 paise.');
          const key = req.headers['idempotency-key'];
          need(typeof key === 'string' && /^[A-Za-z0-9_-]{16,100}$/.test(key),400,'KEY_REQUIRED',
            'A retry-safe refund request key is required.');
          const requestHash = sha256(JSON.stringify({ order_code:orderCode,amount_paise:amountPaise }));
          const result = await createProviderRefund(uid,orderCode,amountPaise,key,requestHash);
          return json(res,result.duplicate ? 200 : 201,{status:'success',refund:refundDto(result.row),
            duplicate:result.duplicate,sandbox:true,real_money:false,dispatch:false});
        }
        throw fail(405,'METHOD_NOT_ALLOWED','Unsupported sandbox refund action.');
      }
      if (req.method === 'GET' && path === BASE + '/provider-orders') {
        const rows = (await queryAsActor(uid, `SELECT * FROM public.howdi_sandbox_provider_orders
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

module.exports = { createSandboxPaymentProviders, normalizedItems, TABLE_MARKER, EVENT_MARKER,
  REFUND_MARKER, REFUND_EVENT_MARKER, API_VERSION, stableUuid };
