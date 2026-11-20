'use strict';
const crypto = require('node:crypto');
const { mayAct } = require('./account-status.cjs');
const { environmentAllowed, databaseAllowed } = require('./phase3-preview-gate.cjs');
const BASE = '/api/v8/sandbox/checkout';
const INITIAL_BALANCE = 200000;
const CATALOGUE = Object.freeze([
  Object.freeze({ sku: 'TEST-TOTE', name: 'Synthetic tote — not for sale', unit_paise: 45000 }),
  Object.freeze({ sku: 'TEST-KIT', name: 'Synthetic craft kit — not for sale', unit_paise: 25000 }),
]);
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const need = (yes, status, code, message) => { if (!yes) throw fail(status, code, message); };
const SAFE = { sandbox: true, real_money: false, dispatch: false, currency: 'INR', unit: 'paise' };
const COD_CONSTRAINT = 'howdi_sandbox_checkout_orders_method_state_check';
const COD_SCHEMA_VERSION = 'howdi-sandbox-checkout-cod-v1';

function normalizeOrder(body) {
  need(body?.synthetic_preview === true, 400, 'SYNTHETIC_ONLY', 'Confirm synthetic test items only.');
  const method = body.payment_method;
  need(method === 'test_wallet' || method === 'cod_test', 400, 'PAYMENT_DISABLED', 'Choose a supported synthetic payment method.');
  if (method === 'test_wallet') {
    need(['success', 'decline'].includes(body.test_outcome), 400, 'OUTCOME_REQUIRED', 'Choose a simulated payment outcome.');
  } else {
    need(!Object.hasOwn(body, 'test_outcome'), 400, 'OUTCOME_NOT_ALLOWED', 'Test cash on delivery remains unpaid.');
  }
  need(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= CATALOGUE.length, 400, 'ITEMS_INVALID', 'Choose synthetic catalogue items.');
  const seen = new Set();
  const items = body.items.map(line => {
    const item = CATALOGUE.find(p => p.sku === line?.sku);
    need(item && !seen.has(item.sku), 400, 'ITEMS_INVALID', 'Unknown or duplicate synthetic item.');
    seen.add(item.sku);
    need(Number.isSafeInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 10, 400, 'QUANTITY_INVALID', 'Use a quantity from 1 to 10.');
    // Client prices, totals, wallet balances and account identifiers are never consumed.
    return { ...item, quantity: line.quantity, total_paise: item.unit_paise * line.quantity };
  }).sort((a, b) => a.sku.localeCompare(b.sku));
  return {
    items,
    total_paise: items.reduce((sum, p) => sum + p.total_paise, 0),
    ...(method === 'test_wallet' ? { test_outcome: body.test_outcome } : {}),
    payment_method: method,
  };
}

function createSandboxCheckout({ pool, getBody, getSessionUserFromRequest, sendJSON, env = process.env, fetchImpl = globalThis.fetch }) {
  const providerPayments = require('./sandbox-payment-providers.cjs').createSandboxPaymentProviders({
    pool, getBody, getSessionUserFromRequest, sendJSON, catalogue: CATALOGUE, env, fetchImpl,
  });
  let ready = false;
  let codSchemaReady = false;
  const enabled = () => ready && environmentAllowed(env, 'HOWDI_SANDBOX_CHECKOUT');
  const codEnabled = () => codSchemaReady && env.HOWDI_SANDBOX_COD === '1';
  async function initialize() {
    ready = false;
    codSchemaReady = false;
    if (!environmentAllowed(env, 'HOWDI_SANDBOX_CHECKOUT')) return false;
    const name = (await pool.query('SELECT current_database() AS name')).rows[0]?.name;
    if (!databaseAllowed(name)) return false;
    // No startup DDL or elevated runtime privileges. An authorized operator provisions the two
    // sandbox-only tables using the separate SQL file on a disposable preview database.
    await pool.query('SELECT user_id,balance_paise FROM howdi_sandbox_checkout_accounts LIMIT 0');
    await pool.query('SELECT code,user_id,request_key,request_hash,payload,state,balance_after FROM howdi_sandbox_checkout_orders LIMIT 0');
    if (env.HOWDI_SANDBOX_COD === '1') {
      const { rows } = await pool.query(`
        SELECT pg_catalog.to_regclass('howdi_sandbox_checkout_orders') = pg_catalog.to_regclass('public.howdi_sandbox_checkout_orders') AND
          EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
            WHERE conrelid = pg_catalog.to_regclass('public.howdi_sandbox_checkout_orders')
              AND conname = $1 AND contype = 'c' AND convalidated
              AND pg_catalog.obj_description(oid, 'pg_constraint') = $2) AND
          NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint
            WHERE conrelid = pg_catalog.to_regclass('public.howdi_sandbox_checkout_orders')
              AND conname = 'howdi_sandbox_checkout_orders_state_check') AS ready
      `, [COD_CONSTRAINT, COD_SCHEMA_VERSION]);
      codSchemaReady = rows[0]?.ready === true;
    }
    ready = true;
    await providerPayments.initialize().catch(() => false);
    return true;
  }
  const ok = (res, data, status = 200) => sendJSON(res, status, { status: 'success', ...SAFE, ...data });
  const dto = r => ({
    code: r.code, state: r.state, items: r.payload.items, total_paise: r.payload.total_paise,
    balance_after: Number(r.balance_after), created_at: r.created_at,
    payment_method: r.state === 'cod_pending' ? 'cod_test' : 'test_wallet',
    payment_status: r.state === 'cod_pending' ? 'unpaid' : r.state,
    ...SAFE,
  });
  async function handle(req, res, url) {
    const path = url.pathname.replace(/\/+$/, '');
    if (!(path === BASE || path.startsWith(BASE + '/'))) return false;
    if (await providerPayments.handle(req, res, url)) return true;
    res.setHeader('Cache-Control', 'no-store');
    try {
      need(enabled(), 404, 'SANDBOX_DISABLED', 'Synthetic checkout is not enabled on this preview host.');
      const user = await getSessionUserFromRequest(req);
      need(mayAct(user) && Number.isSafeInteger(Number(user.id)) && Number(user.id) > 0, 401, 'SIGN_IN_REQUIRED', 'Sign in to run a synthetic checkout.');
      const uid = Number(user.id);
      if (req.method === 'GET' && path === BASE + '/config') {
        const row = (await pool.query('SELECT balance_paise FROM howdi_sandbox_checkout_accounts WHERE user_id=$1', [uid])).rows[0];
        const paymentMethods = {
          test_wallet: { enabled: true },
          cod_test: codEnabled() ? { enabled: true } : {
            enabled: false,
            reason_code: env.HOWDI_SANDBOX_COD === '1' ? 'COD_SCHEMA_NOT_READY' : 'COD_DISABLED',
          },
          ...providerPayments.capabilities(),
        };
        ok(res, { enabled: true, catalogue: CATALOGUE, balance_paise: row ? Number(row.balance_paise) : INITIAL_BALANCE, payment_methods: paymentMethods }); return true;
      }
      if (req.method === 'GET' && path === BASE + '/orders') {
        const rows = (await pool.query('SELECT * FROM howdi_sandbox_checkout_orders WHERE user_id=$1 ORDER BY created_at DESC,code DESC LIMIT 50', [uid])).rows;
        ok(res, { orders: rows.map(dto) }); return true;
      }
      const match = path.match(/^\/api\/v8\/sandbox\/checkout\/orders\/(SCX-[A-F0-9]{24})$/);
      if (req.method === 'GET' && match) {
        const row = (await pool.query('SELECT * FROM howdi_sandbox_checkout_orders WHERE code=$1 AND user_id=$2', [match[1], uid])).rows[0];
        need(row, 404, 'ORDER_NOT_FOUND', 'Test order not found.'); ok(res, { order: dto(row) }); return true;
      }
      if (req.method !== 'POST' || path !== BASE + '/orders') throw fail(405, 'METHOD_NOT_ALLOWED', 'Unsupported synthetic checkout action.');
      const key = req.headers['idempotency-key'];
      need(typeof key === 'string' && /^[A-Za-z0-9_-]{16,100}$/.test(key), 400, 'KEY_REQUIRED', 'A retry-safe request key is required.');
      const payload = normalizeOrder(await getBody(req));
      const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
      const db = await pool.connect();
      let output, duplicate = false;
      try {
        await db.query('BEGIN');
        // Serializes all synthetic operations for this account across processes (including missing wallets).
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['howdi:sandbox-checkout:' + uid]);
        const existing = (await db.query('SELECT * FROM howdi_sandbox_checkout_orders WHERE user_id=$1 AND request_key=$2', [uid, key])).rows[0];
        if (existing) {
          need(existing.request_hash === hash, 409, 'KEY_CONFLICT', 'This retry key belongs to a different test order.');
          output = existing; duplicate = true;
        } else {
          const cod = payload.payment_method === 'cod_test';
          need(!cod || codEnabled(), 503, 'COD_UNAVAILABLE', 'Test cash on delivery is unavailable on this preview host.');
          const count = (await db.query("SELECT count(*)::int AS n FROM howdi_sandbox_checkout_orders WHERE user_id=$1 AND created_at>NOW()-interval '1 day'", [uid])).rows[0].n;
          need(count < 100, 429, 'SANDBOX_LIMIT', 'Daily synthetic order limit reached.');
          await db.query('INSERT INTO howdi_sandbox_checkout_accounts(user_id,balance_paise) VALUES($1,$2) ON CONFLICT DO NOTHING', [uid, INITIAL_BALANCE]);
          const wallet = (await db.query('SELECT balance_paise FROM howdi_sandbox_checkout_accounts WHERE user_id=$1 FOR UPDATE', [uid])).rows[0];
          const balance = Number(wallet.balance_paise);
          const paid = !cod && payload.test_outcome === 'success' && balance >= payload.total_paise;
          const after = paid ? balance - payload.total_paise : balance;
          if (paid) await db.query('UPDATE howdi_sandbox_checkout_accounts SET balance_paise=$2 WHERE user_id=$1', [uid, after]);
          const state = cod ? 'cod_pending' : (paid ? 'simulated_paid' : 'simulated_declined');
          output = (await db.query('INSERT INTO howdi_sandbox_checkout_orders(code,user_id,request_key,request_hash,payload,state,balance_after) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
            ['SCX-' + crypto.randomBytes(12).toString('hex').toUpperCase(), uid, key, hash, payload, state, after])).rows[0];
        }
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
      ok(res, { order: dto(output), duplicate }, duplicate ? 200 : 201); return true;
    } catch (e) {
      // Do not log database errors containing fixtures, user ids or query details.
      sendJSON(res, e.status || 503, { status: 'error', code: e.status ? e.code : 'SANDBOX_UNAVAILABLE', message: e.status ? e.message : 'Synthetic checkout is temporarily unavailable. Retry with the same request key.' }); return true;
    }
  }
  return { initialize, handle, enabled };
}
module.exports = { createSandboxCheckout, normalizeOrder, CATALOGUE, INITIAL_BALANCE };
