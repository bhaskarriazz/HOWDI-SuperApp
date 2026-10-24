'use strict';
// Commerce foundation (founder batch 24 Oct 2026, steps Q–S): payer ≠ beneficiary, entitlements, cancellation / refund / transfer
// / replacement as RECORDS. Preview-gated like Learn v8 (sandbox + _preview database). NO money moves here: every adjustment that
// implies money records money_movement = 'none' and names the settlement step that stays behind the admin money policy
// (HOWDI_ADMIN_MONEY_ENABLED, never set). Entitlement state is never coupled to payment success alone.
//
//   Order -> Order Item -> Beneficiary -> Product (course / product / service ref) -> Entitlement -> State
//   An order stays valid while individual items are cancelled, refunded (partially or fully), transferred or replaced.
//
// Routes (customer session; /api/v8/commerce/*):
//   POST /orders                  { items: [{ kind, product_ref, title, beneficiary_handle?, quantity?, amount_minor? }] }  -> draft order
//   GET  /orders, GET /orders/:code
//   POST /orders/:code/confirm    confirms the ORDER record (entitlements become `pending_activation`; activation is a separate step)
//   POST /entitlements/:code/activate   activation by the server rule (free item, recorded payment, or an admin-confirmed record)
//   GET  /entitlements            mine as beneficiary (and as payer, labelled)
//   POST /adjustments             { order: code, item?: code, kind: cancel|refund_full|refund_partial|transfer_batch|transfer_course|replacement, reason_code, to_ref?, amount_minor? }
//   GET  /adjustments?order=
const crypto = require('crypto');
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = (p) => p + '-' + Array.from(crypto.randomBytes(8), (b) => ALPHA[b % ALPHA.length]).join('');
const KINDS = ['course', 'product', 'service', 'booking', 'subscription'];
const ENT_STATES = ['pending_activation', 'active', 'paused', 'transferred', 'cancelled', 'completed', 'partially_refunded', 'fully_refunded'];
const ENT_TRANSITIONS = {
  pending_activation: ['active', 'cancelled'], active: ['paused', 'transferred', 'cancelled', 'completed', 'partially_refunded', 'fully_refunded'],
  paused: ['active', 'cancelled', 'fully_refunded'], partially_refunded: ['active', 'transferred', 'cancelled', 'fully_refunded', 'completed'], transferred: [], cancelled: [], completed: ['partially_refunded'], fully_refunded: [],
};
const ADJ = { cancel: 'cancelled', refund_full: 'fully_refunded', refund_partial: 'partially_refunded', transfer_batch: 'transferred', transfer_course: 'transferred', replacement: 'transferred' };
const REASONS = ['customer_request', 'duplicate_order', 'not_as_described', 'schedule_change', 'provider_cancelled', 'policy', 'other'];

async function ensureSchema(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS commerce_orders (
    id BIGSERIAL PRIMARY KEY, public_code VARCHAR(16) NOT NULL UNIQUE, payer_user_id BIGINT NOT NULL REFERENCES users(id),
    status VARCHAR(12) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'closed')), currency CHAR(3) NOT NULL DEFAULT 'INR',
    total_minor BIGINT NOT NULL DEFAULT 0 CHECK (total_minor >= 0), payment_ref VARCHAR(40), context JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), confirmed_at TIMESTAMPTZ)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS commerce_order_items (
    id BIGSERIAL PRIMARY KEY, public_code VARCHAR(16) NOT NULL UNIQUE, order_id BIGINT NOT NULL REFERENCES commerce_orders(id) ON DELETE CASCADE,
    kind VARCHAR(14) NOT NULL CHECK (kind IN ('course', 'product', 'service', 'booking', 'subscription')), product_ref VARCHAR(80) NOT NULL, title VARCHAR(160) NOT NULL,
    beneficiary_user_id BIGINT NOT NULL REFERENCES users(id), quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0), amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
    status VARCHAR(12) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cancelled', 'fulfilled', 'replaced')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS commerce_entitlements (
    id BIGSERIAL PRIMARY KEY, public_code VARCHAR(16) NOT NULL UNIQUE, item_id BIGINT NOT NULL REFERENCES commerce_order_items(id),
    beneficiary_user_id BIGINT NOT NULL REFERENCES users(id), payer_user_id BIGINT NOT NULL REFERENCES users(id), kind VARCHAR(14) NOT NULL, product_ref VARCHAR(80) NOT NULL,
    state VARCHAR(20) NOT NULL DEFAULT 'pending_activation' CHECK (state IN ('pending_activation', 'active', 'paused', 'transferred', 'cancelled', 'completed', 'partially_refunded', 'fully_refunded')),
    activation_basis VARCHAR(20) CHECK (activation_basis IS NULL OR activation_basis IN ('free', 'recorded_payment', 'admin_confirmed', 'transfer')),
    transferred_to BIGINT REFERENCES commerce_entitlements(id), starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS commerce_entitlement_events (
    id BIGSERIAL PRIMARY KEY, entitlement_id BIGINT NOT NULL REFERENCES commerce_entitlements(id), from_state VARCHAR(20), to_state VARCHAR(20) NOT NULL, actor VARCHAR(80) NOT NULL, reason_code VARCHAR(30), adjustment_id BIGINT, at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS commerce_adjustments (
    id BIGSERIAL PRIMARY KEY, public_code VARCHAR(16) NOT NULL UNIQUE, order_id BIGINT NOT NULL REFERENCES commerce_orders(id), item_id BIGINT REFERENCES commerce_order_items(id),
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('cancel', 'refund_full', 'refund_partial', 'transfer_batch', 'transfer_course', 'replacement')),
    reason_code VARCHAR(30) NOT NULL, amount_minor BIGINT CHECK (amount_minor IS NULL OR amount_minor >= 0), to_ref VARCHAR(80), requested_by_user_id BIGINT NOT NULL REFERENCES users(id),
    status VARCHAR(12) NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'applied', 'declined')),
    money_movement VARCHAR(10) NOT NULL DEFAULT 'none' CHECK (money_movement = 'none'), settlement_step VARCHAR(80), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE OR REPLACE FUNCTION commerce_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'commerce_entitlement_events is append-only'; END $$`);
  await pool.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'commerce_events_no_change') THEN CREATE TRIGGER commerce_events_no_change BEFORE UPDATE OR DELETE ON commerce_entitlement_events FOR EACH ROW EXECUTE FUNCTION commerce_events_immutable(); END IF; END $$`);
}

const err = (code, c, m) => Object.assign(new Error(m), { status: code, code: c });
async function moveEntitlement(client, ent, to, { actor, reasonCode, adjustmentId }) {
  if (!(ENT_TRANSITIONS[ent.state] || []).includes(to)) throw err(422, 'ILLEGAL_ENTITLEMENT_TRANSITION', `An entitlement that is ${ent.state} cannot become ${to}.`);
  await client.query(`UPDATE commerce_entitlements SET state = $2, updated_at = NOW() WHERE id = $1`, [ent.id, to]);
  await client.query(`INSERT INTO commerce_entitlement_events (entitlement_id, from_state, to_state, actor, reason_code, adjustment_id) VALUES ($1, $2, $3, $4, $5, $6)`, [ent.id, ent.state, to, actor, reasonCode || null, adjustmentId || null]);
}
// Guardian scope `pay` is the relationship rule for buying for a learner (never "payer = learner"); other beneficiaries need their consent later.
async function mayBuyFor(deps, payerId, beneficiaryId) {
  if (String(payerId) === String(beneficiaryId)) return { ok: true, basis: 'self' };
  const scopes = deps.guardianScopes ? await deps.guardianScopes(payerId, beneficiaryId) : null;
  if (scopes && scopes.includes('pay')) return { ok: true, basis: 'guardian' };
  return { ok: false };
}

async function handle(req, res, pathname, deps) {
  if (!pathname.startsWith('/api/v8/commerce/')) return false;
  const { pool, sendJSON, getBody, requireSelf, resolveHandle, resolveHandles } = deps;
  const send = (code, body) => { sendJSON(res, code, body); return true; };
  const userId = await requireSelf(req, res); if (userId === null) return true;
  const sub = pathname.slice('/api/v8/commerce'.length); let m;
  const actor = `user:${String(userId).slice(-4).padStart(4, '*')}`;
  try {
    if (req.method === 'POST' && sub === '/orders') {
      const body = (await getBody(req)) || {};
      const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
      if (!items.length) throw err(400, 'ITEMS_REQUIRED', 'Add at least one item.');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const code = newCode('ORD'); let total = 0; const out = [];
        const o = (await client.query(`INSERT INTO commerce_orders (public_code, payer_user_id, context) VALUES ($1, $2, $3::jsonb) RETURNING id`, [code, userId, JSON.stringify({ source: String(body.source || 'customer').slice(0, 30) })])).rows[0];
        for (const it of items) {
          if (!KINDS.includes(it.kind)) throw err(400, 'INVALID_ITEM', 'Each item needs a kind: course, product, service, booking or subscription.');
          const ref = String(it.product_ref || '').slice(0, 80); const title = String(it.title || '').trim().slice(0, 160); if (!ref || title.length < 2) throw err(400, 'INVALID_ITEM', 'Each item needs a product reference and a title.');
          let ben = userId;
          if (it.beneficiary_handle) { ben = await resolveHandle(String(it.beneficiary_handle).replace(/^@/, '')); if (!ben) throw err(404, 'PERSON_NOT_FOUND', `No HOWDI member has the handle @${String(it.beneficiary_handle).replace(/^@/, '')}.`);
            const may = await mayBuyFor(deps, userId, ben); if (!may.ok) throw err(403, 'NOT_GUARDIAN', `You can buy for @${String(it.beneficiary_handle).replace(/^@/, '')} only with an active guardian relationship that allows paying.`); }
          const qty = Number.isInteger(it.quantity) && it.quantity > 0 ? it.quantity : 1; const amt = Number.isInteger(it.amount_minor) && it.amount_minor >= 0 ? it.amount_minor : 0; total += amt * qty;
          const ic = newCode('ITM');
          const row = (await client.query(`INSERT INTO commerce_order_items (public_code, order_id, kind, product_ref, title, beneficiary_user_id, quantity, amount_minor) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [ic, o.id, it.kind, ref, title, ben, qty, amt])).rows[0];
          const ec = newCode('ENT');
          await client.query(`INSERT INTO commerce_entitlements (public_code, item_id, beneficiary_user_id, payer_user_id, kind, product_ref) VALUES ($1, $2, $3, $4, $5, $6)`, [ec, row.id, ben, userId, it.kind, ref]);
          await client.query(`INSERT INTO commerce_entitlement_events (entitlement_id, from_state, to_state, actor) SELECT id, NULL, 'pending_activation', $2 FROM commerce_entitlements WHERE public_code = $1`, [ec, actor]);
          out.push({ item: ic, entitlement: ec, kind: it.kind, product_ref: ref, title, beneficiary_handle: it.beneficiary_handle ? '@' + String(it.beneficiary_handle).replace(/^@/, '') : null, quantity: qty, amount_minor: amt });
        }
        await client.query(`UPDATE commerce_orders SET total_minor = $2 WHERE id = $1`, [o.id, total]);
        await client.query('COMMIT');
        return send(201, { status: 'success', order: code, state: 'draft', total_minor: total, currency: 'INR', items: out, note: 'Entitlements wait for activation; confirming the order records it and never moves money.' });
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }
    if (req.method === 'GET' && sub === '/orders') {
      const rows = (await pool.query(`SELECT public_code, status, total_minor, currency, created_at, confirmed_at FROM commerce_orders WHERE payer_user_id = $1 ORDER BY id DESC LIMIT 50`, [userId])).rows;
      return send(200, { status: 'success', orders: rows.map((r) => ({ order: r.public_code, state: r.status, total_minor: Number(r.total_minor), currency: r.currency, created_at: r.created_at, confirmed_at: r.confirmed_at })) });
    }
    if ((m = sub.match(/^\/orders\/(ORD-[A-Z0-9]{8})$/)) && req.method === 'GET') {
      const o = (await pool.query(`SELECT id, public_code, status, total_minor, currency, created_at, confirmed_at, payer_user_id FROM commerce_orders WHERE public_code = $1`, [m[1]])).rows[0];
      if (!o) throw err(404, 'NOT_FOUND', 'Order not found.');
      const items = (await pool.query(`SELECT i.public_code AS item, i.kind, i.product_ref, i.title, i.beneficiary_user_id, i.quantity, i.amount_minor, i.status, e.public_code AS entitlement, e.state FROM commerce_order_items i LEFT JOIN commerce_entitlements e ON e.item_id = i.id AND e.transferred_to IS NULL WHERE i.order_id = $1 ORDER BY i.id`, [o.id])).rows;
      const mineAsBeneficiary = items.some((i) => String(i.beneficiary_user_id) === String(userId));
      if (String(o.payer_user_id) !== String(userId) && !mineAsBeneficiary) throw err(404, 'NOT_FOUND', 'Order not found.');
      const hs = await resolveHandles(items.map((i) => String(i.beneficiary_user_id)));
      // a beneficiary who is not the payer sees only their own items
      const visible = String(o.payer_user_id) === String(userId) ? items : items.filter((i) => String(i.beneficiary_user_id) === String(userId));
      return send(200, { status: 'success', order: o.public_code, state: o.status, you_are: String(o.payer_user_id) === String(userId) ? 'payer' : 'beneficiary', total_minor: Number(o.total_minor), currency: o.currency,
        items: visible.map((i) => ({ item: i.item, kind: i.kind, product_ref: i.product_ref, title: i.title, beneficiary_handle: hs.get(String(i.beneficiary_user_id)) || null, quantity: i.quantity, amount_minor: Number(i.amount_minor), item_state: i.status, entitlement: i.entitlement, entitlement_state: i.state })) });
    }
    if ((m = sub.match(/^\/orders\/(ORD-[A-Z0-9]{8})\/confirm$/)) && req.method === 'POST') {
      const r = await pool.query(`UPDATE commerce_orders SET status = 'confirmed', confirmed_at = NOW() WHERE public_code = $1 AND payer_user_id = $2 AND status = 'draft' RETURNING id, total_minor`, [m[1], userId]);
      if (!r.rows[0]) throw err(404, 'NOT_FOUND', 'No draft order with that code.');
      // free items activate on confirmation; priced items stay pending until a recorded payment or an admin-confirmed record (both outside this batch)
      const client = await pool.connect();
      try { await client.query('BEGIN');
        const ents = (await client.query(`SELECT e.id, e.state, e.public_code, i.amount_minor FROM commerce_entitlements e JOIN commerce_order_items i ON i.id = e.item_id WHERE i.order_id = $1 AND e.transferred_to IS NULL`, [r.rows[0].id])).rows;
        let activated = 0; for (const e of ents) if (Number(e.amount_minor) === 0) { await moveEntitlement(client, e, 'active', { actor }); await client.query(`UPDATE commerce_entitlements SET activation_basis = 'free', starts_at = NOW() WHERE id = $1`, [e.id]); activated++; }
        await client.query('COMMIT');
        return send(200, { status: 'success', order: m[1], state: 'confirmed', activated_free: activated, pending_activation: ents.length - activated, money_movement: 'none', settlement: Number(r.rows[0].total_minor) > 0 ? 'payment recording and activation are separate, gated steps' : 'nothing to settle' });
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }
    if (req.method === 'GET' && sub === '/entitlements') {
      const rows = (await pool.query(`SELECT e.public_code, e.kind, e.product_ref, e.state, e.activation_basis, e.beneficiary_user_id, e.payer_user_id, e.starts_at, e.ends_at, i.title, o.public_code AS order_code
        FROM commerce_entitlements e JOIN commerce_order_items i ON i.id = e.item_id JOIN commerce_orders o ON o.id = i.order_id WHERE (e.beneficiary_user_id = $1 OR e.payer_user_id = $1) AND e.transferred_to IS NULL ORDER BY e.id DESC LIMIT 100`, [userId])).rows;
      const hs = await resolveHandles(rows.flatMap((r) => [String(r.beneficiary_user_id), String(r.payer_user_id)]));
      return send(200, { status: 'success', entitlements: rows.map((r) => ({ entitlement: r.public_code, kind: r.kind, product_ref: r.product_ref, title: r.title, state: r.state, activation_basis: r.activation_basis, order: r.order_code,
        you_are: String(r.beneficiary_user_id) === String(userId) ? (String(r.payer_user_id) === String(userId) ? 'beneficiary_and_payer' : 'beneficiary') : 'payer', beneficiary_handle: hs.get(String(r.beneficiary_user_id)) || null, starts_at: r.starts_at, ends_at: r.ends_at })) });
    }
    if (req.method === 'POST' && sub === '/adjustments') {
      const body = (await getBody(req)) || {};
      if (!ADJ[body.kind]) throw err(400, 'INVALID_INPUT', `kind must be one of ${Object.keys(ADJ).join(', ')}.`);
      if (!REASONS.includes(body.reason_code)) throw err(400, 'REASON_REQUIRED', `reason_code must be one of ${REASONS.join(', ')}.`);
      const o = (await pool.query(`SELECT id, status FROM commerce_orders WHERE public_code = $1 AND payer_user_id = $2`, [String(body.order || ''), userId])).rows[0];
      if (!o) throw err(404, 'NOT_FOUND', 'No order of yours with that code.');
      if (o.status !== 'confirmed') throw err(409, 'ORDER_NOT_CONFIRMED', 'Only a confirmed order can be adjusted.');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const items = (await client.query(`SELECT i.id, i.public_code, i.status, i.amount_minor, i.kind, i.product_ref, i.beneficiary_user_id, e.id AS ent_id, e.public_code AS ent_code, e.state FROM commerce_order_items i LEFT JOIN commerce_entitlements e ON e.item_id = i.id AND e.transferred_to IS NULL WHERE i.order_id = $1 ${body.item ? 'AND i.public_code = $2' : ''} ORDER BY i.id FOR UPDATE OF i`, body.item ? [o.id, String(body.item)] : [o.id])).rows;
        if (!items.length) throw err(404, 'NOT_FOUND', 'No such item on this order.');
        if (body.kind.startsWith('transfer') || body.kind === 'replacement') { if (items.length !== 1) throw err(400, 'ITEM_REQUIRED', 'Name the one item to transfer or replace.'); if (!body.to_ref) throw err(400, 'TO_REQUIRED', 'Say where it moves to (to_ref).'); }
        if (body.kind === 'refund_partial' && !(Number.isInteger(body.amount_minor) && body.amount_minor > 0)) throw err(400, 'AMOUNT_REQUIRED', 'A partial refund needs amount_minor.');
        const code = newCode('ADJ');
        const settlement = body.kind.startsWith('refund') || (body.kind === 'cancel' && items.some((i) => Number(i.amount_minor) > 0)) ? 'finance.refund.initiate (admin money policy; disabled)' : null;
        const a = (await client.query(`INSERT INTO commerce_adjustments (public_code, order_id, item_id, kind, reason_code, amount_minor, to_ref, requested_by_user_id, settlement_step) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          [code, o.id, items.length === 1 && body.item ? items[0].id : null, body.kind, body.reason_code, body.kind === 'refund_partial' ? body.amount_minor : body.kind === 'refund_full' ? items.reduce((s, i) => s + Number(i.amount_minor), 0) : null, body.to_ref ? String(body.to_ref).slice(0, 80) : null, userId, settlement])).rows[0];
        const results = [];
        for (const it of items) {
          if (!it.ent_id) continue;
          const ent = { id: it.ent_id, state: it.state };
          const target = ADJ[body.kind];
          if (body.kind.startsWith('transfer') || body.kind === 'replacement') {
            // the old entitlement ends as transferred; a new one starts for the same beneficiary at the new ref (batch / course / replacement item)
            await moveEntitlement(client, ent, 'transferred', { actor, reasonCode: body.reason_code, adjustmentId: a.id });
            const nc = newCode('ENT');
            const n = (await client.query(`INSERT INTO commerce_entitlements (public_code, item_id, beneficiary_user_id, payer_user_id, kind, product_ref, state, activation_basis, starts_at) VALUES ($1, $2, $3, $4, $5, $6, 'active', 'transfer', NOW()) RETURNING id`, [nc, it.id, it.beneficiary_user_id, userId, it.kind, String(body.to_ref).slice(0, 80)])).rows[0];
            await client.query(`UPDATE commerce_entitlements SET transferred_to = $2 WHERE id = $1`, [it.ent_id, n.id]);
            await client.query(`INSERT INTO commerce_entitlement_events (entitlement_id, from_state, to_state, actor, reason_code, adjustment_id) VALUES ($1, NULL, 'active', $2, $3, $4)`, [n.id, actor, body.reason_code, a.id]);
            if (body.kind === 'replacement') await client.query(`UPDATE commerce_order_items SET status = 'replaced' WHERE id = $1`, [it.id]);
            results.push({ item: it.public_code, from: it.ent_code, to: nc, state: 'active' });
          } else {
            await moveEntitlement(client, ent, target, { actor, reasonCode: body.reason_code, adjustmentId: a.id });
            if (body.kind === 'cancel' || body.kind === 'refund_full') await client.query(`UPDATE commerce_order_items SET status = 'cancelled' WHERE id = $1`, [it.id]);
            results.push({ item: it.public_code, entitlement: it.ent_code, state: target });
          }
        }
        await client.query(`UPDATE commerce_adjustments SET status = 'applied' WHERE id = $1`, [a.id]);
        await client.query('COMMIT');
        return send(201, { status: 'success', adjustment: code, kind: body.kind, order: String(body.order), results, money_movement: 'none', settlement_step: settlement, note: 'The order stays valid; other items are untouched.' });
      } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }
    if (req.method === 'GET' && sub === '/adjustments') {
      const url = new URL(req.url, 'http://x'); const order = url.searchParams.get('order') || '';
      const rows = (await pool.query(`SELECT a.public_code, a.kind, a.reason_code, a.amount_minor, a.to_ref, a.status, a.money_movement, a.settlement_step, a.created_at, i.public_code AS item FROM commerce_adjustments a JOIN commerce_orders o ON o.id = a.order_id LEFT JOIN commerce_order_items i ON i.id = a.item_id WHERE o.payer_user_id = $1 AND ($2 = '' OR o.public_code = $2) ORDER BY a.id DESC LIMIT 100`, [userId, order])).rows;
      return send(200, { status: 'success', adjustments: rows.map((r) => ({ adjustment: r.public_code, item: r.item, kind: r.kind, reason_code: r.reason_code, amount_minor: r.amount_minor == null ? null : Number(r.amount_minor), to_ref: r.to_ref, state: r.status, money_movement: r.money_movement, settlement_step: r.settlement_step, created_at: r.created_at })) });
    }
    return send(404, { status: 'error', message: 'Not found.' });
  } catch (e) {
    if (e && e.status) return send(e.status, { status: 'error', code: e.code, message: e.message });
    throw e;
  }
}
module.exports = { ensureSchema, handle, ENT_STATES, ENT_TRANSITIONS, ADJ, REASONS, KINDS };
