'use strict';
// Organisation OS — Pharmacy FOUNDATION (migration 0013), non-dispensing. A per-branch switch, a non-sensitive product catalogue on Store Operations items, and
// stock / expiry read straight from the existing ledger. There is no prescription, patient, medical-record, dispensing, regulated-sale, cart or payment code
// or table anywhere; those stay unavailable until the privacy, legal and professional-authorisation contracts are approved.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');
const { _internal: S } = require('./org-store.cjs');

const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const T = 'howdi_org.howdi_org_';
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const opt = (v, f, max) => { if (v == null || v === '') return null; const t = String(v).trim(); if (t.length < 1 || t.length > max || /[<>]/.test(t)) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const FORMS = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'device', 'other'];

async function listSettings(db, ctx) {
  need(ctx, 'pharm.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT b.code AS branch, b.name, COALESCE(s.enabled, false) AS enabled FROM ${T}branches b LEFT JOIN ${T}pharm_settings s ON s.branch_id = b.id WHERE b.tenant_id = $1 AND b.status = 'active' ORDER BY b.code`, [ctx.tenantId])).rows);
}
async function setSettings(db, ctx, input) {
  need(ctx, 'pharm.manage');
  return db.asTenant(ctx, async (q) => {
    const b = await S.branchByCode(q, ctx, input.branch), on = input.enabled === true;
    await q.query(`INSERT INTO ${T}pharm_settings (tenant_id, branch_id, enabled) VALUES ($1,$2,$3) ON CONFLICT (tenant_id, branch_id) DO UPDATE SET enabled = EXCLUDED.enabled`, [ctx.tenantId, b.id, on]);
    await audit(q, ctx, 'pharm.settings_set', 'branch', b.code, { enabled: on }); return { branch: b.code, enabled: on };
  });
}
async function upsertProduct(db, ctx, input) {
  need(ctx, 'pharm.manage');
  const form = FORMS.includes(input.form) ? input.form : null; if (!form) throw new OrgError(400, 'INVALID_INPUT', 'Choose a form.');
  const storage = input.storage === 'cold' ? 'cold' : 'room', strength = opt(input.strength, 'the strength', 40), maker = opt(input.manufacturer, 'the manufacturer', 80);
  return db.asTenant(ctx, async (q) => {
    const it = await S.itemByCode(q, ctx, input.sku);
    await q.query(`INSERT INTO ${T}pharm_products (tenant_id, item_id, form, strength, manufacturer, requires_prescription, storage) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (tenant_id, item_id) DO UPDATE SET form = EXCLUDED.form, strength = EXCLUDED.strength, manufacturer = EXCLUDED.manufacturer, requires_prescription = EXCLUDED.requires_prescription, storage = EXCLUDED.storage`,
      [ctx.tenantId, it.id, form, strength, maker, input.requires_prescription === true, storage]);
    await audit(q, ctx, 'pharm.product_set', 'item', it.sku, { form, requires_prescription: input.requires_prescription === true }); return { sku: it.sku, form, strength, manufacturer: maker, requires_prescription: input.requires_prescription === true, storage };
  });
}
const STOCK = `COALESCE((SELECT SUM(m.qty) FROM ${T}stock_movements m JOIN ${T}branches b ON b.id = m.branch_id WHERE m.tenant_id = $1 AND m.item_id = i.id AND ($2::text IS NULL OR b.code = $2)), 0)::int`;
const NEAREST = `(SELECT MIN(x.expiry_on)::text FROM (SELECT batch_code, MAX(expiry_on) AS expiry_on, SUM(qty) AS n FROM ${T}stock_movements m2 JOIN ${T}branches b2 ON b2.id = m2.branch_id WHERE m2.tenant_id = $1 AND m2.item_id = i.id AND m2.batch_code IS NOT NULL AND ($2::text IS NULL OR b2.code = $2) GROUP BY batch_code HAVING SUM(qty) > 0) x)`;
async function listProducts(db, ctx, input) {
  need(ctx, 'pharm.view');
  const br = input && input.branch ? String(input.branch).toUpperCase().slice(0, 16) : null;
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT i.sku, i.name, i.unit, p.form, p.strength, p.manufacturer, p.requires_prescription, p.storage, i.tracks_batches, ${STOCK} AS on_hand, ${NEAREST} AS nearest_expiry
    FROM ${T}pharm_products p JOIN ${T}items i ON i.id = p.item_id WHERE p.tenant_id = $1 AND i.status = 'active' ORDER BY i.name LIMIT 300`, [ctx.tenantId, br])).rows);
}
async function productDetail(db, ctx, input) {
  need(ctx, 'pharm.view');
  return db.asTenant(ctx, async (q) => {
    const it = await S.itemByCode(q, ctx, input.sku);
    const p = (await q.query(`SELECT form, strength, manufacturer, requires_prescription, storage FROM ${T}pharm_products WHERE tenant_id = $1 AND item_id = $2`, [ctx.tenantId, it.id])).rows[0];
    if (!p) throw new OrgError(404, 'NOT_FOUND', 'That item is not in the pharmacy catalogue.');
    const stock = (await q.query(`SELECT b.code AS branch, SUM(m.qty)::int AS on_hand FROM ${T}stock_movements m JOIN ${T}branches b ON b.id = m.branch_id WHERE m.tenant_id = $1 AND m.item_id = $2 GROUP BY b.code HAVING SUM(m.qty) <> 0 ORDER BY b.code`, [ctx.tenantId, it.id])).rows;
    const batches = (await q.query(`SELECT b.code AS branch, m.batch_code, MAX(m.expiry_on)::text AS expiry_on, SUM(m.qty)::int AS on_hand FROM ${T}stock_movements m JOIN ${T}branches b ON b.id = m.branch_id WHERE m.tenant_id = $1 AND m.item_id = $2 AND m.batch_code IS NOT NULL GROUP BY b.code, m.batch_code HAVING SUM(m.qty) > 0 ORDER BY MAX(m.expiry_on) NULLS LAST`, [ctx.tenantId, it.id])).rows;
    return { sku: it.sku, name: it.name, ...p, stock, batches, sale: 'not_available' };
  });
}
async function expiry(db, ctx, input) {
  need(ctx, 'pharm.view');
  const within = input && input.within_days != null && input.within_days !== '' ? Number(input.within_days) : null; if (within != null && (!Number.isInteger(within) || within < 0 || within > 3650)) throw new OrgError(400, 'INVALID_INPUT', 'Check the window.');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT i.sku, i.name, b.code AS branch, m.batch_code, MAX(m.expiry_on)::text AS expiry_on, SUM(m.qty)::int AS on_hand, (MAX(m.expiry_on) < $2::date) AS expired
    FROM ${T}stock_movements m JOIN ${T}items i ON i.id = m.item_id JOIN ${T}pharm_products p ON p.item_id = i.id JOIN ${T}branches b ON b.id = m.branch_id
    WHERE m.tenant_id = $1 AND m.batch_code IS NOT NULL GROUP BY i.sku, i.name, b.code, m.batch_code HAVING SUM(m.qty) > 0 AND ($3::int IS NULL OR MAX(m.expiry_on) <= ($2::date + $3::int))
    ORDER BY MAX(m.expiry_on) NULLS LAST, i.sku LIMIT 300`, [ctx.tenantId, istDay(), within])).rows);
}
const GET = { settings: 'listSettings', products: 'listProducts', product: 'productDetail', expiry: 'expiry' };
const POST = { settings: 'setSettings', products: 'upsertProduct' };
module.exports = { listSettings, setSettings, upsertProduct, listProducts, productDetail, expiry, GET, POST };
