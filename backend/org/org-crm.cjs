'use strict';
// Organisation OS — CRM / sales (migration 0010): customers, leads, assignment, pipeline stages, follow-ups, calls/visits/demos, quotations, sales orders,
// an append-only activity history and a sales report. The organisation's own records only. No payment, invoice, commission or target is created here.
// crm.view sees everything; crm.sell works only the leads assigned to the caller; crm.manage adds, imports, assigns and confirms orders.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { istDay } = require('./org-hr.cjs');

const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const opt = (v, f, max) => (v == null || v === '' ? null : text(String(v), f, 1, max));
const phone = (v) => { const p = opt(v, 'the phone number', 20); if (p && !/^[0-9+ -]{6,20}$/.test(p)) throw new OrgError(400, 'INVALID_INPUT', 'Check the phone number.'); return p; };
const email = (v) => { const e = opt(v, 'the email', 120); if (e && !/^[^@\s]+@[^@\s]+$/.test(e)) throw new OrgError(400, 'INVALID_INPUT', 'Check the email.'); return e; };
const day = (v, f) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`);
  const [year, month, date] = v.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (date < 1 || date > days[month - 1]) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`);
  return v;
};
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const NEXT = { new: ['contacted', 'qualified', 'lost'], contacted: ['qualified', 'lost'], qualified: ['proposal', 'lost'], proposal: ['qualified', 'won', 'lost'], won: [], lost: [] };
const seeAll = (ctx) => ctx.can('crm.view') || ctx.can('crm.manage');

async function leadRow(q, ctx, number, lock) {
  const l = (await q.query(`SELECT * FROM howdi_org.howdi_org_crm_leads WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(number || '').toUpperCase().slice(0, 16)])).rows[0];
  // a seller who is not assigned gets the same answer as for a lead that does not exist
  if (!l || (!seeAll(ctx) && String(l.assigned_user_id) !== String(ctx.userId))) throw new OrgError(404, 'NOT_FOUND', 'There is no lead with that number.');
  return l;
}
const act = (q, ctx, leadId, kind, summary, on) => q.query(`INSERT INTO howdi_org.howdi_org_crm_activities (tenant_id, lead_id, kind, summary, happened_on, by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, leadId, kind, summary, on || istDay(), ctx.userId]);
const setCode = async (q, ctx, table, id, prefix) => { const c = prefix + id; await q.query(`UPDATE howdi_org.${table} SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, id, c]); return c; };
const LEAD_COLS = `l.code, l.name, l.phone, l.source, l.stage, l.assigned_user_id, l.lost_reason, l.created_at, c.code AS customer`;

// ---------------------------------------------------------------- leads
async function createLead(db, ctx, input) {
  need(ctx, 'crm.manage', 'crm.sell');
  const name = text(input.name, 'the name', 1, 100), ph = phone(input.phone), source = input.source ? text(input.source, 'the source', 1, 30) : 'walk-in';
  return db.asTenant(ctx, async (q) => {
    const assignee = ctx.can('crm.manage') ? null : ctx.userId; // a seller's own lead starts with the seller
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_crm_leads (tenant_id, name, phone, source, assigned_user_id, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, name, ph, source, assignee, ctx.userId]);
    const code = await setCode(q, ctx, 'howdi_org_crm_leads', r.rows[0].id, 'L');
    await act(q, ctx, r.rows[0].id, 'note', `Lead created from ${source}`);
    await audit(q, ctx, 'crm.lead_created', 'lead', code);
    return { code, name, stage: 'new' };
  });
}
async function importLeads(db, ctx, input) {
  need(ctx, 'crm.manage');
  const rows = Array.isArray(input.rows) ? input.rows : []; if (!rows.length || rows.length > 200) throw new OrgError(400, 'INVALID_INPUT', 'Send between 1 and 200 rows.');
  const source = input.source ? text(input.source, 'the source', 1, 30) : 'import';
  return db.asTenant(ctx, async (q) => {
    let added = 0; const skipped = [];
    for (let i = 0; i < rows.length; i++) {
      try {
        const name = text(rows[i] && rows[i].name, 'the name', 1, 100), ph = phone(rows[i].phone);
        const r = await q.query(`INSERT INTO howdi_org.howdi_org_crm_leads (tenant_id, name, phone, source, created_by_user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [ctx.tenantId, name, ph, source, ctx.userId]);
        await setCode(q, ctx, 'howdi_org_crm_leads', r.rows[0].id, 'L'); await act(q, ctx, r.rows[0].id, 'note', `Imported (${source})`); added++;
      } catch (e) { if (!(e instanceof OrgError)) throw e; skipped.push({ row: i + 1, why: e.message }); }
    }
    await audit(q, ctx, 'crm.leads_imported', 'lead', source, { added, skipped: skipped.length });
    return { added, skipped };
  });
}
async function listLeads(db, ctx, input) {
  need(ctx, 'crm.view', 'crm.manage', 'crm.sell');
  const stage = Object.keys(NEXT).includes(input && input.stage) ? input.stage : null, mine = !seeAll(ctx) || (input && input.mine === 'true');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT ${LEAD_COLS} FROM howdi_org.howdi_org_crm_leads l LEFT JOIN howdi_org.howdi_org_crm_customers c ON c.id = l.customer_id AND c.tenant_id = l.tenant_id
     WHERE l.tenant_id = $1 AND ($2::text IS NULL OR l.stage = $2) AND (NOT $3 OR l.assigned_user_id = $4) ORDER BY l.id DESC LIMIT 200`, [ctx.tenantId, stage, mine, ctx.userId])).rows);
}
async function leadDetail(db, ctx, input) {
  need(ctx, 'crm.view', 'crm.manage', 'crm.sell');
  return db.asTenant(ctx, async (q) => {
    const l = await leadRow(q, ctx, input.number);
    const head = (await q.query(`SELECT ${LEAD_COLS} FROM howdi_org.howdi_org_crm_leads l LEFT JOIN howdi_org.howdi_org_crm_customers c ON c.id = l.customer_id AND c.tenant_id = l.tenant_id WHERE l.tenant_id = $1 AND l.id = $2`, [ctx.tenantId, l.id])).rows[0];
    const activities = (await q.query(`SELECT kind, summary, happened_on::text AS happened_on, by_user_id FROM howdi_org.howdi_org_crm_activities WHERE tenant_id = $1 AND lead_id = $2 ORDER BY id DESC LIMIT 100`, [ctx.tenantId, l.id])).rows;
    const followups = (await q.query(`SELECT 'F' || id AS code, due_on::text AS due_on, kind, note, status, assigned_user_id FROM howdi_org.howdi_org_crm_followups WHERE tenant_id = $1 AND lead_id = $2 ORDER BY due_on DESC LIMIT 50`, [ctx.tenantId, l.id])).rows;
    const quotes = (await q.query(`SELECT code, status FROM howdi_org.howdi_org_crm_quotes WHERE tenant_id = $1 AND lead_id = $2 ORDER BY id DESC`, [ctx.tenantId, l.id])).rows;
    return { ...head, activities, followups, quotes };
  });
}
async function assignLead(db, ctx, input) {
  need(ctx, 'crm.manage');
  return db.asTenant(ctx, async (q) => {
    const l = await leadRow(q, ctx, input.number, true);
    if (!(await q.query(`SELECT 1 FROM howdi_org.howdi_org_memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'`, [ctx.tenantId, input.userId])).rows[0]) throw new OrgError(409, 'NOT_A_MEMBER', 'Only active members can be assigned leads.');
    await q.query(`UPDATE howdi_org.howdi_org_crm_leads SET assigned_user_id = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, l.id, input.userId]);
    await act(q, ctx, l.id, 'assign', 'Lead assigned'); await audit(q, ctx, 'crm.lead_assigned', 'lead', l.code);
    return { code: l.code, assigned_user_id: String(input.userId) };
  });
}
async function moveStage(db, ctx, input) {
  need(ctx, 'crm.manage', 'crm.sell');
  const to = String(input.stage || ''); const why = to === 'lost' ? text(input.reason, 'the reason', 3, 200) : null;
  return db.asTenant(ctx, async (q) => {
    const l = await leadRow(q, ctx, input.number, true);
    if (!(NEXT[l.stage] || []).includes(to)) throw new OrgError(409, 'BAD_TRANSITION', `A ${l.stage} lead cannot move to ${to}.`);
    await q.query(`UPDATE howdi_org.howdi_org_crm_leads SET stage = $3, lost_reason = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, l.id, to, why]);
    await act(q, ctx, l.id, 'stage', `${l.stage} → ${to}${why ? ': ' + why : ''}`); await audit(q, ctx, 'crm.stage_changed', 'lead', l.code, { from: l.stage, to });
    return { code: l.code, stage: to };
  });
}
async function logActivity(db, ctx, input) {
  need(ctx, 'crm.manage', 'crm.sell');
  const kind = ['note', 'call', 'visit', 'demo'].includes(input.kind) ? input.kind : null; if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose note, call, visit or demo.');
  const summary = text(input.summary, 'the summary', 3, 300), on = input.on ? day(input.on, 'the date') : istDay();
  if (on > istDay()) throw new OrgError(400, 'INVALID_INPUT', 'An activity cannot be dated in the future; schedule a follow-up instead.');
  return db.asTenant(ctx, async (q) => {
    const l = await leadRow(q, ctx, input.number, true);
    if (l.stage === 'won' || l.stage === 'lost') throw new OrgError(409, 'LEAD_CLOSED', 'This lead is closed.');
    await act(q, ctx, l.id, kind, summary, on); await audit(q, ctx, 'crm.activity_logged', 'lead', l.code, { kind });
    return { code: l.code, kind };
  });
}
// ---------------------------------------------------------------- follow-ups
async function scheduleFollowup(db, ctx, input) {
  need(ctx, 'crm.manage', 'crm.sell');
  const due = day(input.due_on, 'the due date'), kind = ['call', 'visit', 'demo', 'other'].includes(input.kind) ? input.kind : 'call', note = input.note ? text(input.note, 'the note', 1, 200) : '';
  if (due < istDay()) throw new OrgError(400, 'INVALID_INPUT', 'The due date cannot be in the past.');
  return db.asTenant(ctx, async (q) => {
    const l = await leadRow(q, ctx, input.number, true);
    if (l.stage === 'won' || l.stage === 'lost') throw new OrgError(409, 'LEAD_CLOSED', 'This lead is closed.');
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_crm_followups (tenant_id, lead_id, due_on, kind, note, assigned_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, l.id, due, kind, note, l.assigned_user_id || ctx.userId]);
    await audit(q, ctx, 'crm.followup_scheduled', 'lead', l.code, { due_on: due, kind });
    return { code: 'F' + r.rows[0].id, lead: l.code, due_on: due, kind };
  });
}
async function listFollowups(db, ctx, input) {
  need(ctx, 'crm.view', 'crm.manage', 'crm.sell');
  const mine = !seeAll(ctx) || (input && input.mine === 'true');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT 'F' || f.id AS code, l.code AS lead, l.name, f.due_on::text AS due_on, f.kind, f.note, f.assigned_user_id, (f.due_on < $2::date) AS overdue
     FROM howdi_org.howdi_org_crm_followups f JOIN howdi_org.howdi_org_crm_leads l ON l.id = f.lead_id
     WHERE f.tenant_id = $1 AND f.status = 'open' AND (NOT $3 OR f.assigned_user_id = $4) ORDER BY f.due_on LIMIT 200`, [ctx.tenantId, istDay(), mine, ctx.userId])).rows);
}
async function closeFollowup(db, ctx, input) {
  need(ctx, 'crm.manage', 'crm.sell');
  const id = /^F(\d{1,15})$/.exec(String(input.code || '').toUpperCase()); if (!id) throw new OrgError(400, 'INVALID_INPUT', 'Check the follow-up code.');
  const status = input.cancel ? 'cancelled' : 'done';
  return db.asTenant(ctx, async (q) => {
    const f = (await q.query(`SELECT f.id, f.lead_id, f.kind FROM howdi_org.howdi_org_crm_followups f WHERE f.tenant_id = $1 AND f.id = $2 AND f.status = 'open'`, [ctx.tenantId, id[1]])).rows[0];
    const l = f && (await q.query(`SELECT code FROM howdi_org.howdi_org_crm_leads WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, f.lead_id])).rows[0];
    if (!f) throw new OrgError(404, 'NOT_FOUND', 'There is no open follow-up with that code.');
    await leadRow(q, ctx, l.code); // same visibility as the lead
    await q.query(`UPDATE howdi_org.howdi_org_crm_followups SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, f.id, status]);
    if (status === 'done') await act(q, ctx, f.lead_id, f.kind === 'other' ? 'note' : f.kind, `Follow-up done${input.summary ? ': ' + text(input.summary, 'the summary', 1, 200) : ''}`);
    await audit(q, ctx, 'crm.followup_' + status, 'lead', l.code);
    return { code: 'F' + f.id, status };
  });
}
// ---------------------------------------------------------------- customers
async function listCustomers(db, ctx) {
  need(ctx, 'crm.view', 'crm.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, name, phone, email, note, created_at FROM howdi_org.howdi_org_crm_customers WHERE tenant_id = $1 ORDER BY id DESC LIMIT 200`, [ctx.tenantId])).rows);
}
async function createCustomer(db, ctx, input) {
  need(ctx, 'crm.manage');
  const name = text(input.name, 'the name', 1, 100), ph = phone(input.phone), em = email(input.email), note = input.note ? text(input.note, 'the note', 1, 300) : '';
  return db.asTenant(ctx, async (q) => {
    let r; try { r = await q.query(`INSERT INTO howdi_org.howdi_org_crm_customers (tenant_id, name, phone, email, note, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, name, ph, em, note, ctx.userId]); }
    catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_EXISTS', 'A customer with that phone number already exists.'); throw e; }
    const code = await setCode(q, ctx, 'howdi_org_crm_customers', r.rows[0].id, 'C');
    await audit(q, ctx, 'crm.customer_created', 'customer', code);
    return { code, name };
  });
}
async function convertLead(db, ctx, input) {
  need(ctx, 'crm.manage');
  return db.asTenant(ctx, async (q) => {
    const l = await leadRow(q, ctx, input.number, true);
    if (l.customer_id) throw new OrgError(409, 'ALREADY_EXISTS', 'This lead already has a customer record.');
    let c = l.phone ? (await q.query(`SELECT id, code FROM howdi_org.howdi_org_crm_customers WHERE tenant_id = $1 AND phone = $2`, [ctx.tenantId, l.phone])).rows[0] : null;
    if (!c) { const r = await q.query(`INSERT INTO howdi_org.howdi_org_crm_customers (tenant_id, name, phone, created_by_user_id) VALUES ($1,$2,$3,$4) RETURNING id`, [ctx.tenantId, l.name, l.phone, ctx.userId]); c = { id: r.rows[0].id, code: await setCode(q, ctx, 'howdi_org_crm_customers', r.rows[0].id, 'C') }; }
    await q.query(`UPDATE howdi_org.howdi_org_crm_leads SET customer_id = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, l.id, c.id]);
    await act(q, ctx, l.id, 'note', `Linked to customer ${c.code}`); await audit(q, ctx, 'crm.lead_converted', 'lead', l.code, { customer: c.code });
    return { lead: l.code, customer: c.code };
  });
}
// ---------------------------------------------------------------- quotations and sales orders
async function quoteView(q, ctx, qt) {
  const lines = (await q.query(`SELECT i.sku, i.name, l.qty, l.price_paise, (l.qty * l.price_paise)::int AS line_paise FROM howdi_org.howdi_org_crm_quote_lines l JOIN howdi_org.howdi_org_items i ON i.id = l.item_id WHERE l.tenant_id = $1 AND l.quote_id = $2 ORDER BY l.id`, [ctx.tenantId, qt.id])).rows;
  return { code: qt.code, status: qt.status, lines, total_paise: lines.reduce((a, l) => a + l.line_paise, 0) };
}
async function createQuote(db, ctx, input) {
  need(ctx, 'crm.manage', 'crm.sell');
  const ls = Array.isArray(input.lines) ? input.lines : []; if (!ls.length || ls.length > 50) throw new OrgError(400, 'INVALID_INPUT', 'Add between 1 and 50 lines.');
  return db.asTenant(ctx, async (q) => {
    const l = await leadRow(q, ctx, input.number, true);
    if (l.stage === 'won' || l.stage === 'lost') throw new OrgError(409, 'LEAD_CLOSED', 'This lead is closed.');
    const prepared = [];
    for (const x of ls) {
      const qty = Number(x && x.qty); if (!Number.isInteger(qty) || qty < 1 || qty > 100000) throw new OrgError(400, 'INVALID_INPUT', 'Check the quantity.');
      const it = (await q.query(`SELECT id, price_paise FROM howdi_org.howdi_org_items WHERE tenant_id = $1 AND sku = $2 AND status = 'active'`, [ctx.tenantId, String(x.sku || '').toUpperCase()])).rows[0];
      if (!it) throw new OrgError(404, 'NOT_FOUND', `No active item with SKU ${String(x.sku || '').slice(0, 32)}.`);
      prepared.push({ id: it.id, qty, price: it.price_paise });
    }
    const r = await q.query(`INSERT INTO howdi_org.howdi_org_crm_quotes (tenant_id, lead_id, created_by_user_id) VALUES ($1,$2,$3) RETURNING id`, [ctx.tenantId, l.id, ctx.userId]);
    const code = await setCode(q, ctx, 'howdi_org_crm_quotes', r.rows[0].id, 'Q');
    for (const p of prepared) await q.query(`INSERT INTO howdi_org.howdi_org_crm_quote_lines (tenant_id, quote_id, item_id, qty, price_paise) VALUES ($1,$2,$3,$4,$5)`, [ctx.tenantId, r.rows[0].id, p.id, p.qty, p.price]);
    await act(q, ctx, l.id, 'quote', `Quotation ${code} drafted`); await audit(q, ctx, 'crm.quote_created', 'quote', code, { lead: l.code });
    return quoteView(q, ctx, { id: r.rows[0].id, code, status: 'draft' });
  });
}
async function quoteRow(q, ctx, code, lock) {
  const qt = (await q.query(`SELECT * FROM howdi_org.howdi_org_crm_quotes WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(code || '').toUpperCase().slice(0, 16)])).rows[0];
  if (!qt) throw new OrgError(404, 'NOT_FOUND', 'There is no quotation with that number.');
  const lead = (await q.query(`SELECT code FROM howdi_org.howdi_org_crm_leads WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, qt.lead_id])).rows[0];
  await leadRow(q, ctx, lead.code); return { ...qt, lead: lead.code };
}
async function listQuotes(db, ctx) {
  need(ctx, 'crm.view', 'crm.manage', 'crm.sell');
  return db.asTenant(ctx, async (q) => (await q.query(
    `SELECT qt.code, qt.status, l.code AS lead, l.name, COALESCE((SELECT SUM(x.qty * x.price_paise) FROM howdi_org.howdi_org_crm_quote_lines x WHERE x.quote_id = qt.id), 0)::int AS total_paise
     FROM howdi_org.howdi_org_crm_quotes qt JOIN howdi_org.howdi_org_crm_leads l ON l.id = qt.lead_id
     WHERE qt.tenant_id = $1 AND ($2 OR l.assigned_user_id = $3) ORDER BY qt.id DESC LIMIT 100`, [ctx.tenantId, seeAll(ctx), ctx.userId])).rows);
}
async function quoteDetail(db, ctx, input) {
  need(ctx, 'crm.view', 'crm.manage', 'crm.sell');
  return db.asTenant(ctx, async (q) => quoteView(q, ctx, await quoteRow(q, ctx, input.code)));
}
const QNEXT = { draft: ['sent', 'rejected'], sent: ['accepted', 'rejected'], accepted: [], rejected: [] };
async function setQuoteStatus(db, ctx, input) {
  need(ctx, 'crm.manage', 'crm.sell');
  const to = String(input.status || '');
  return db.asTenant(ctx, async (q) => {
    const qt = await quoteRow(q, ctx, input.code, true);
    if (!(QNEXT[qt.status] || []).includes(to)) throw new OrgError(409, 'BAD_TRANSITION', `A ${qt.status} quotation cannot become ${to}.`);
    await q.query(`UPDATE howdi_org.howdi_org_crm_quotes SET status = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, qt.id, to]);
    await audit(q, ctx, 'crm.quote_' + to, 'quote', qt.code); return { code: qt.code, status: to };
  });
}
async function confirmOrder(db, ctx, input) {
  need(ctx, 'crm.manage');
  return db.asTenant(ctx, async (q) => {
    const qt = await quoteRow(q, ctx, input.code, true);
    if (qt.status !== 'accepted') throw new OrgError(409, 'QUOTE_NOT_ACCEPTED', 'Only an accepted quotation can become a sales order.');
    const total = (await quoteView(q, ctx, qt)).total_paise;
    let r; try { r = await q.query(`INSERT INTO howdi_org.howdi_org_crm_orders (tenant_id, quote_id, lead_id, total_paise, created_by_user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [ctx.tenantId, qt.id, qt.lead_id, total, ctx.userId]); }
    catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY_EXISTS', 'This quotation already has a sales order.'); throw e; }
    const code = await setCode(q, ctx, 'howdi_org_crm_orders', r.rows[0].id, 'SO');
    const lead = await leadRow(q, ctx, qt.lead, true);
    if (lead.stage === 'proposal') { await q.query(`UPDATE howdi_org.howdi_org_crm_leads SET stage = 'won' WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, lead.id]); await act(q, ctx, lead.id, 'stage', 'proposal → won'); }
    await act(q, ctx, lead.id, 'order', `Sales order ${code} confirmed`); await audit(q, ctx, 'crm.order_confirmed', 'order', code, { quote: qt.code, total_paise: total });
    return { code, quote: qt.code, status: 'confirmed', total_paise: total, payment_processing: 'not_connected' };
  });
}
async function listOrders(db, ctx) {
  need(ctx, 'crm.view', 'crm.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT o.code, o.status, o.total_paise, qt.code AS quote, l.code AS lead, l.name, o.created_at FROM howdi_org.howdi_org_crm_orders o JOIN howdi_org.howdi_org_crm_quotes qt ON qt.id = o.quote_id JOIN howdi_org.howdi_org_crm_leads l ON l.id = o.lead_id WHERE o.tenant_id = $1 ORDER BY o.id DESC LIMIT 100`, [ctx.tenantId])).rows);
}
async function cancelOrder(db, ctx, input) {
  need(ctx, 'crm.manage');
  return db.asTenant(ctx, async (q) => {
    const r = await q.query(`UPDATE howdi_org.howdi_org_crm_orders SET status = 'cancelled' WHERE tenant_id = $1 AND code = $2 AND status = 'confirmed' RETURNING code`, [ctx.tenantId, String(input.code || '').toUpperCase().slice(0, 16)]);
    if (!r.rows[0]) throw new OrgError(404, 'NOT_FOUND', 'There is no confirmed sales order with that number.');
    await audit(q, ctx, 'crm.order_cancelled', 'order', r.rows[0].code); return { code: r.rows[0].code, status: 'cancelled' };
  });
}
// ---------------------------------------------------------------- reporting foundation
async function report(db, ctx) {
  need(ctx, 'crm.view', 'crm.manage');
  return db.asTenant(ctx, async (q) => {
    const one = async (sql) => (await q.query(sql, sql.includes("$2") ? [ctx.tenantId, istDay()] : [ctx.tenantId])).rows;
    return {
      stages: await one(`SELECT stage, count(*)::int AS n FROM howdi_org.howdi_org_crm_leads WHERE tenant_id = $1 GROUP BY stage ORDER BY stage`),
      by_seller: await one(`SELECT assigned_user_id, count(*)::int AS leads, count(*) FILTER (WHERE stage = 'won')::int AS won FROM howdi_org.howdi_org_crm_leads WHERE tenant_id = $1 GROUP BY assigned_user_id ORDER BY leads DESC`),
      followups_open: (await one(`SELECT count(*)::int AS n, count(*) FILTER (WHERE due_on < $2::date)::int AS overdue FROM howdi_org.howdi_org_crm_followups WHERE tenant_id = $1 AND status = 'open'`))[0],
      activities_30d: await one(`SELECT kind, count(*)::int AS n FROM howdi_org.howdi_org_crm_activities WHERE tenant_id = $1 AND happened_on >= ($2::date - 30) GROUP BY kind ORDER BY kind`),
      quotes: await one(`SELECT status, count(*)::int AS n FROM howdi_org.howdi_org_crm_quotes WHERE tenant_id = $1 GROUP BY status ORDER BY status`),
      orders: (await one(`SELECT count(*)::int AS n, COALESCE(SUM(total_paise), 0)::int AS total_paise FROM howdi_org.howdi_org_crm_orders WHERE tenant_id = $1 AND status = 'confirmed'`))[0],
    };
  });
}

module.exports = { createLead, importLeads, listLeads, leadDetail, assignLead, moveStage, logActivity, scheduleFollowup, listFollowups, closeFollowup, listCustomers, createCustomer, convertLead,
  createQuote, listQuotes, quoteDetail, setQuoteStatus, confirmOrder, listOrders, cancelOrder, report };
