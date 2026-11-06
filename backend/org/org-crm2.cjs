'use strict';
// Organisation OS — CRM territories and targets (migration 0017). Territories group leads and sellers; routing assigns an unassigned lead to the least-loaded active seller of
// its territory. Targets are goals measured from recorded leads, activities and CONFIRMED sales orders. No commission, incentive or payout exists (disabled pending financial rules).
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');
const T = 'howdi_org.howdi_org_';
const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const day = (v, f) => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v + 'T00:00:00Z'))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return v; };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const setCode = async (q, ctx, table, id, prefix) => { const c = prefix + id; await q.query(`UPDATE ${T}${table} SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, id, c]); return c; };
const code16 = (v) => String(v || '').toUpperCase().slice(0, 16);
async function territory(q, ctx, c, lock) { const t = (await q.query(`SELECT * FROM ${T}crm_territories WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, code16(c)])).rows[0]; if (!t) throw new OrgError(404, 'NOT_FOUND', 'There is no territory with that code.'); return t; }
const activeMember = async (q, ctx, uid) => { if (!(await q.query(`SELECT 1 FROM ${T}memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`, [ctx.tenantId, String(uid)])).rows[0]) throw new OrgError(409, 'NOT_A_MEMBER', 'Only active members can be used here.'); };

async function createTerritory(db, ctx, input) {
  need(ctx, 'crm.manage'); const name = text(input.name, 'the name', 1, 60), note = input.note ? text(input.note, 'the note', 1, 200) : '';
  return db.asTenant(ctx, async (q) => {
    let r; try { r = await q.query(`INSERT INTO ${T}crm_territories (tenant_id, name, note, created_by_user_id) VALUES ($1,$2,$3,$4) RETURNING id`, [ctx.tenantId, name, note, ctx.userId]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_EXISTS', 'A territory with that name exists.'); throw e; }
    const code = await setCode(q, ctx, 'crm_territories', r.rows[0].id, 'TR'); await audit(q, ctx, 'crm.territory_created', 'territory', code); return { code, name, status: 'active' };
  });
}
async function listTerritories(db, ctx) {
  need(ctx, 'crm.view', 'crm.manage', 'crm.sell');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT t.code, t.name, t.note, t.status,
      (SELECT count(*)::int FROM ${T}crm_territory_sellers s WHERE s.territory_id = t.id AND s.active) AS sellers,
      (SELECT count(*)::int FROM ${T}crm_leads l WHERE l.territory_id = t.id) AS leads,
      (SELECT count(*)::int FROM ${T}crm_leads l WHERE l.territory_id = t.id AND l.stage = 'won') AS won,
      (SELECT array_agg(s.user_id ORDER BY s.id) FROM ${T}crm_territory_sellers s WHERE s.territory_id = t.id AND s.active) AS seller_user_ids
    FROM ${T}crm_territories t WHERE t.tenant_id = $1 AND ($2 OR EXISTS (SELECT 1 FROM ${T}crm_territory_sellers s WHERE s.territory_id = t.id AND s.user_id = $3 AND s.active)) ORDER BY t.id LIMIT 100`,
    [ctx.tenantId, ctx.can('crm.view') || ctx.can('crm.manage'), String(ctx.userId)])).rows.map(({ seller_user_ids, ...r }) => ({ ...r, sellers_list: (seller_user_ids || []).map((id) => ({ seller_user_id: String(id) })) })));
}
async function closeTerritory(db, ctx, input) {
  need(ctx, 'crm.manage');
  return db.asTenant(ctx, async (q) => { const t = await territory(q, ctx, input.code, true); if (t.status === 'closed') throw new OrgError(409, 'BAD_TRANSITION', 'Already closed.'); await q.query(`UPDATE ${T}crm_territories SET status = 'closed' WHERE id = $1 AND tenant_id = $2`, [t.id, ctx.tenantId]); await audit(q, ctx, 'crm.territory_closed', 'territory', t.code); return { code: t.code, status: 'closed' }; });
}
async function setSeller(db, ctx, input) {
  need(ctx, 'crm.manage'); const on = input.active !== false;
  return db.asTenant(ctx, async (q) => {
    const t = await territory(q, ctx, input.code, true); if (t.status !== 'active') throw new OrgError(409, 'BAD_TRANSITION', 'That territory is closed.');
    if (on) { await activeMember(q, ctx, input.userId); if (!(await q.query(`SELECT 1 FROM ${T}memberships m JOIN ${T}role_bundles b ON b.id = m.bundle_id JOIN ${T}bundle_capabilities c ON c.bundle_id = b.id WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.status = 'active' AND c.capability = 'crm.sell' LIMIT 1`, [ctx.tenantId, String(input.userId)])).rows[0]) throw new OrgError(409, 'NOT_A_SELLER', 'That person’s role does not work sales leads.'); }
    await q.query(`INSERT INTO ${T}crm_territory_sellers (tenant_id, territory_id, user_id, active) VALUES ($1,$2,$3,$4) ON CONFLICT (territory_id, user_id) DO UPDATE SET active = EXCLUDED.active`, [ctx.tenantId, t.id, String(input.userId), on]);
    await audit(q, ctx, on ? 'crm.territory_seller_added' : 'crm.territory_seller_removed', 'territory', t.code, { subject_user_id: String(input.userId) }); return { code: t.code, seller_user_id: String(input.userId), active: on };
  });
}
// Put a lead into a territory; an unassigned lead goes to the territory's active seller with the fewest open leads (ties: the earliest added).
async function routeLead(db, ctx, input) {
  need(ctx, 'crm.manage');
  return db.asTenant(ctx, async (q) => {
    const t = await territory(q, ctx, input.territory, true); if (t.status !== 'active') throw new OrgError(409, 'BAD_TRANSITION', 'That territory is closed.');
    const l = (await q.query(`SELECT id, code, assigned_user_id, stage FROM ${T}crm_leads WHERE tenant_id = $1 AND code = $2 FOR UPDATE`, [ctx.tenantId, code16(input.number)])).rows[0]; if (!l) throw new OrgError(404, 'NOT_FOUND', 'There is no lead with that number.');
    if (['won', 'lost'].includes(l.stage)) throw new OrgError(409, 'BAD_TRANSITION', 'A closed lead cannot be moved.');
    let assignee = l.assigned_user_id;
    if (assignee == null && input.auto_assign !== false) {
      const pick = (await q.query(`SELECT s.user_id FROM ${T}crm_territory_sellers s
        JOIN ${T}memberships m ON m.tenant_id = s.tenant_id AND m.user_id = s.user_id AND m.status = 'active'
        JOIN ${T}role_bundles b ON b.id = m.bundle_id
        JOIN ${T}bundle_capabilities c ON c.bundle_id = b.id AND c.capability = 'crm.sell'
        WHERE s.tenant_id = $2 AND s.territory_id = $1 AND s.active
        GROUP BY s.user_id, s.id
        ORDER BY (SELECT count(*) FROM ${T}crm_leads x WHERE x.tenant_id = $2 AND x.assigned_user_id = s.user_id AND x.stage NOT IN ('won','lost')), s.id LIMIT 1`, [t.id, ctx.tenantId])).rows[0];
      if (pick) assignee = pick.user_id;
    }
    await q.query(`UPDATE ${T}crm_leads SET territory_id = $3, assigned_user_id = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, l.id, t.id, assignee]);
    await q.query(`INSERT INTO ${T}crm_activities (tenant_id, lead_id, kind, summary, happened_on, by_user_id) VALUES ($1,$2,'assign',$3,$4,$5)`, [ctx.tenantId, l.id, `Territory ${t.code}${assignee != null && l.assigned_user_id == null ? ' (auto-assigned)' : ''}`, istDay(), ctx.userId]);
    await audit(q, ctx, 'crm.lead_routed', 'lead', l.code, { territory: t.code }); return { number: l.code, territory: t.code, assigned_user_id: assignee == null ? null : String(assignee) };
  });
}
// ---- targets
async function setTarget(db, ctx, input) {
  need(ctx, 'crm.manage'); const metric = ['orders_paise', 'leads_won', 'activities'].includes(input.metric) ? input.metric : null; if (!metric) throw new OrgError(400, 'INVALID_INPUT', 'Choose what the target measures.');
  const goal = Number(input.goal); if (!Number.isInteger(goal) || goal < 1 || goal > 1e11) throw new OrgError(400, 'INVALID_INPUT', 'Check the goal.');
  const a = day(input.from, 'the start'), z = day(input.to, 'the end'); if (z < a) throw new OrgError(400, 'INVALID_INPUT', 'The end is before the start.'); if ((Date.parse(z) - Date.parse(a)) / 86400000 > 366) throw new OrgError(400, 'INVALID_INPUT', 'A target period is at most a year.');
  return db.asTenant(ctx, async (q) => {
    await activeMember(q, ctx, input.userId);
    let r; try { r = await q.query(`INSERT INTO ${T}crm_targets (tenant_id, user_id, metric, goal, period_start, period_end, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [ctx.tenantId, String(input.userId), metric, goal, a, z, ctx.userId]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_EXISTS', 'That person already has this target for the period. Cancel it first to replace it.'); throw e; }
    const code = await setCode(q, ctx, 'crm_targets', r.rows[0].id, 'TG'); await audit(q, ctx, 'crm.target_set', 'target', code, { metric, goal, subject_user_id: String(input.userId) }); return { code, metric, goal, from: a, to: z, status: 'active' };
  });
}
async function cancelTarget(db, ctx, input) {
  need(ctx, 'crm.manage');
  return db.asTenant(ctx, async (q) => { const t = (await q.query(`SELECT id, code, status FROM ${T}crm_targets WHERE tenant_id = $1 AND code = $2 FOR UPDATE`, [ctx.tenantId, code16(input.code)])).rows[0]; if (!t) throw new OrgError(404, 'NOT_FOUND', 'There is no target with that code.'); if (t.status !== 'active') throw new OrgError(409, 'BAD_TRANSITION', 'Already cancelled.');
    await q.query(`UPDATE ${T}crm_targets SET status = 'cancelled' WHERE id = $1 AND tenant_id = $2`, [t.id, ctx.tenantId]); await audit(q, ctx, 'crm.target_cancelled', 'target', t.code); return { code: t.code, status: 'cancelled' }; });
}
// Progress is computed from real records each time; nothing is stored or estimated. A seller sees only their own targets.
async function targetProgress(db, ctx) {
  need(ctx, 'crm.view', 'crm.manage', 'crm.sell'); const all = ctx.can('crm.view') || ctx.can('crm.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT t.code, t.user_id AS seller_user_id, t.metric, t.goal::text AS goal, t.period_start::text AS from, t.period_end::text AS to, t.status,
      (CASE t.metric
        WHEN 'orders_paise' THEN (SELECT COALESCE(SUM(o.total_paise), 0) FROM ${T}crm_orders o JOIN ${T}crm_leads l ON l.id = o.lead_id WHERE o.tenant_id = t.tenant_id AND o.status = 'confirmed' AND l.assigned_user_id = t.user_id
          AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN t.period_start AND t.period_end)
        WHEN 'leads_won' THEN (SELECT count(*) FROM ${T}crm_activities a JOIN ${T}crm_leads l ON l.id = a.lead_id WHERE a.tenant_id = t.tenant_id AND a.kind = 'stage' AND a.summary LIKE '% → won%' AND l.assigned_user_id = t.user_id AND l.stage = 'won' AND a.happened_on BETWEEN t.period_start AND t.period_end)
        ELSE (SELECT count(*) FROM ${T}crm_activities a WHERE a.tenant_id = t.tenant_id AND a.by_user_id = t.user_id AND a.kind IN ('call','visit','demo') AND a.happened_on BETWEEN t.period_start AND t.period_end) END)::bigint AS actual
    FROM ${T}crm_targets t WHERE t.tenant_id = $1 AND ($2 OR t.user_id = $3) ORDER BY t.status, t.period_end DESC, t.id DESC LIMIT 200`, [ctx.tenantId, all, String(ctx.userId)])).rows
    .map((r) => ({ ...r, actual: String(r.actual), percent: Math.min(1000, Math.floor(Number(r.actual) * 100 / Number(r.goal))) })));
}
async function territoryReport(db, ctx) {
  need(ctx, 'crm.view', 'crm.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT COALESCE(t.code, 'NONE') AS territory, COALESCE(t.name, 'No territory') AS name, count(*)::int AS leads, count(*) FILTER (WHERE l.stage = 'won')::int AS won, count(*) FILTER (WHERE l.stage NOT IN ('won','lost'))::int AS open,
      count(*) FILTER (WHERE l.assigned_user_id IS NULL AND l.stage NOT IN ('won','lost'))::int AS unassigned,
      COALESCE((SELECT SUM(o.total_paise) FROM ${T}crm_orders o JOIN ${T}crm_leads l2 ON l2.id = o.lead_id WHERE o.tenant_id = $1 AND o.status = 'confirmed' AND l2.territory_id IS NOT DISTINCT FROM t.id), 0)::bigint AS orders_paise
    FROM ${T}crm_leads l LEFT JOIN ${T}crm_territories t ON t.id = l.territory_id WHERE l.tenant_id = $1 GROUP BY t.id, t.code, t.name ORDER BY t.id NULLS LAST`, [ctx.tenantId])).rows.map((r) => ({ ...r, orders_paise: Number(r.orders_paise) })));
}
async function salesReport(db, ctx, input) {
  need(ctx, 'crm.view', 'crm.manage'); const a = input && input.from ? day(input.from, 'the start') : null, z = input && input.to ? day(input.to, 'the end') : null;
  return db.asTenant(ctx, async (q) => ({
    from: a, to: z,
    leads_created: (await q.query(`SELECT count(*)::int n FROM ${T}crm_leads WHERE tenant_id = $1 AND ($2::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date >= $2) AND ($3::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date <= $3)`, [ctx.tenantId, a, z])).rows[0].n,
    quotes: (await q.query(`SELECT status, count(*)::int n FROM ${T}crm_quotes WHERE tenant_id = $1 AND ($2::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date >= $2) AND ($3::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date <= $3) GROUP BY status ORDER BY status`, [ctx.tenantId, a, z])).rows,
    orders: (await q.query(`SELECT count(*)::int n, COALESCE(SUM(total_paise),0)::bigint AS total_paise FROM ${T}crm_orders WHERE tenant_id = $1 AND status = 'confirmed' AND ($2::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date >= $2) AND ($3::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date <= $3)`, [ctx.tenantId, a, z])).rows.map((r) => ({ n: r.n, total_paise: Number(r.total_paise) }))[0],
    by_seller: (await q.query(`SELECT l.assigned_user_id AS seller_user_id, count(DISTINCT l.id)::int AS leads, count(DISTINCT l.id) FILTER (WHERE l.stage = 'won')::int AS won, COALESCE(SUM(o.total_paise) FILTER (WHERE o.status = 'confirmed'), 0)::bigint AS orders_paise
      FROM ${T}crm_leads l LEFT JOIN ${T}crm_orders o ON o.lead_id = l.id AND ($2::date IS NULL OR (o.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $2) AND ($3::date IS NULL OR (o.created_at AT TIME ZONE 'Asia/Kolkata')::date <= $3) WHERE l.tenant_id = $1 GROUP BY l.assigned_user_id ORDER BY leads DESC`, [ctx.tenantId, a, z])).rows.map((r) => ({ ...r, orders_paise: Number(r.orders_paise) })),
    commission: 'not_available',
  }));
}
const GET = { territories: 'listTerritories', targets: 'targetProgress', 'territory-report': 'territoryReport', report: 'salesReport' };
const POST = { territories: 'createTerritory', 'territories/close': 'closeTerritory', 'territories/seller': 'setSeller', 'territories/route': 'routeLead', targets: 'setTarget', 'targets/cancel': 'cancelTarget' };
module.exports = { createTerritory, listTerritories, closeTerritory, setSeller, routeLead, setTarget, cancelTarget, targetProgress, territoryReport, salesReport, GET, POST };
