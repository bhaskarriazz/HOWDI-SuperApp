'use strict';
// Organisation OS — Website builder DRAFTS (migration 0014). Sites, pages, plain-text sections, template/theme choice, basic SEO, internal preview and an
// append-only version history with restore. Status is pinned to 'draft' in the database: there is no publishing, hosting, domain, DNS, analytics or payment.
// Text only: markup characters are refused so a future publisher can never receive injected HTML.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');

const need = (ctx, cap) => { if (!ctx.can(cap)) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const T = 'howdi_org.howdi_org_';
const audit = (q, ctx, action, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: 'site', subjectRef: String(ref), detail: detail || {} });
const plain = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); if (/[<>]/.test(t)) throw new OrgError(400, 'INVALID_INPUT', `Use plain text in ${f}.`); return t; };
const slug = (v) => { const s = String(v == null ? '' : v).trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(s)) throw new OrgError(400, 'INVALID_INPUT', 'Check the page address (letters, numbers and -).'); return s; };
const KINDS = ['business', 'shop', 'portfolio', 'blog', 'restaurant', 'school'];
const TEMPLATES = { basic: 'Simple business page', 'shop-front': 'Shop front', portfolio: 'Portfolio', blog: 'Blog', restaurant: 'Restaurant' };
const THEMES = { light: 'Light', dark: 'Dark', warm: 'Warm' };
const SECTIONS = ['heading', 'text', 'list', 'contact'];
const MAX = { sites: 5, pages: 20, sections: 30 };

const catalogue = async (db, ctx) => { need(ctx, 'web.view'); return { templates: Object.entries(TEMPLATES).map(([id, name]) => ({ id, name, free: true })), themes: Object.entries(THEMES).map(([id, name]) => ({ id, name, free: true })), kinds: KINDS, premium: 'not_available', publishing: 'not_available' }; };
async function siteRow(q, ctx, c, lock) {
  const s = (await q.query(`SELECT * FROM ${T}web_sites WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(c || '').toUpperCase().slice(0, 16)])).rows[0];
  if (!s) throw new OrgError(404, 'NOT_FOUND', 'There is no site with that code.'); return s;
}
async function pageRow(q, ctx, site, sl) {
  const p = (await q.query(`SELECT * FROM ${T}web_pages WHERE tenant_id = $1 AND site_id = $2 AND slug = $3 FOR UPDATE`, [ctx.tenantId, site.id, slug(sl)])).rows[0];
  if (!p) throw new OrgError(404, 'NOT_FOUND', 'There is no such page.'); return p;
}
async function tree(q, ctx, site) {
  const pages = (await q.query(`SELECT id, slug, title, position, in_menu FROM ${T}web_pages WHERE tenant_id = $1 AND site_id = $2 ORDER BY position, id`, [ctx.tenantId, site.id])).rows;
  for (const p of pages) { p.sections = (await q.query(`SELECT kind, heading, body FROM ${T}web_sections WHERE tenant_id = $1 AND page_id = $2 ORDER BY position, id`, [ctx.tenantId, p.id])).rows; delete p.id; }
  return { site: { code: site.code, name: site.name, kind: site.kind, template: site.template, theme: site.theme, seo_title: site.seo_title, seo_description: site.seo_description, status: 'draft' }, pages };
}
async function createSite(db, ctx, input) {
  need(ctx, 'web.edit');
  const name = plain(input.name, 'the site name', 1, 80), kind = KINDS.includes(input.kind) ? input.kind : null; if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose what kind of website.');
  const tpl = input.template && TEMPLATES[input.template] ? input.template : 'basic';
  return db.asTenant(ctx, async (q) => {
    if ((await q.query(`SELECT count(*)::int n FROM ${T}web_sites WHERE tenant_id = $1`, [ctx.tenantId])).rows[0].n >= MAX.sites) throw new OrgError(409, 'LIMIT', `An organisation can hold ${MAX.sites} site drafts.`);
    const r = await q.query(`INSERT INTO ${T}web_sites (tenant_id, name, kind, template, created_by_user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [ctx.tenantId, name, kind, tpl, ctx.userId]);
    const code = 'S' + r.rows[0].id; await q.query(`UPDATE ${T}web_sites SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.rows[0].id, code]);
    const p = await q.query(`INSERT INTO ${T}web_pages (tenant_id, site_id, slug, title) VALUES ($1,$2,'home','Home') RETURNING id`, [ctx.tenantId, r.rows[0].id]);
    await q.query(`INSERT INTO ${T}web_sections (tenant_id, page_id, kind, heading, body) VALUES ($1,$2,'heading',$3,'')`, [ctx.tenantId, p.rows[0].id, name]);
    await audit(q, ctx, 'web.site_created', code, { kind, template: tpl }); return { code, name, kind, template: tpl, theme: 'light', status: 'draft' };
  });
}
async function listSites(db, ctx) { need(ctx, 'web.view'); return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, name, kind, template, theme, status, (SELECT count(*)::int FROM ${T}web_pages p WHERE p.site_id = s.id) AS pages, (SELECT count(*)::int FROM ${T}web_versions v WHERE v.site_id = s.id) AS versions FROM ${T}web_sites s WHERE s.tenant_id = $1 ORDER BY s.id`, [ctx.tenantId])).rows); }
async function preview(db, ctx, input) { need(ctx, 'web.view'); return db.asTenant(ctx, async (q) => ({ ...(await tree(q, ctx, await siteRow(q, ctx, input.code))), preview: 'internal', published: false })); }
async function setLook(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true); const tpl = input.template == null ? s.template : input.template, th = input.theme == null ? s.theme : input.theme;
    if (!TEMPLATES[tpl]) throw new OrgError(409, 'NOT_AVAILABLE', 'That template is not available. Premium templates and themes cannot be bought yet.'); if (!THEMES[th]) throw new OrgError(409, 'NOT_AVAILABLE', 'That theme is not available. Premium themes cannot be bought yet.');
    await q.query(`UPDATE ${T}web_sites SET template = $3, theme = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id, tpl, th]); await audit(q, ctx, 'web.look_set', s.code, { template: tpl, theme: th }); return { code: s.code, template: tpl, theme: th };
  });
}
async function setSeo(db, ctx, input) {
  need(ctx, 'web.edit');
  const t = input.seo_title ? plain(input.seo_title, 'the title', 1, 70) : null, d = input.seo_description ? plain(input.seo_description, 'the description', 1, 160) : null;
  return db.asTenant(ctx, async (q) => { const s = await siteRow(q, ctx, input.code, true); await q.query(`UPDATE ${T}web_sites SET seo_title = $3, seo_description = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id, t, d]); await audit(q, ctx, 'web.seo_set', s.code); return { code: s.code, seo_title: t, seo_description: d }; });
}
async function addPage(db, ctx, input) {
  need(ctx, 'web.edit'); const sl = slug(input.slug), title = plain(input.title, 'the page title', 1, 80);
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true); const n = (await q.query(`SELECT count(*)::int n, COALESCE(MAX(position), 0) + 1 AS next FROM ${T}web_pages WHERE site_id = $1`, [s.id])).rows[0];
    if (n.n >= MAX.pages) throw new OrgError(409, 'LIMIT', `A site can hold ${MAX.pages} pages.`);
    const r = await q.query(`INSERT INTO ${T}web_pages (tenant_id, site_id, slug, title, position, in_menu) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING slug`, [ctx.tenantId, s.id, sl, title, n.next, input.in_menu !== false]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'A page with that address already exists.'); await audit(q, ctx, 'web.page_added', s.code, { slug: sl }); return { code: s.code, slug: sl, title };
  });
}
async function updatePage(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true), p = await pageRow(q, ctx, s, input.slug);
    const title = input.title == null ? p.title : plain(input.title, 'the page title', 1, 80), pos = input.position == null ? p.position : Number(input.position), menu = input.in_menu == null ? p.in_menu : input.in_menu === true;
    if (!Number.isInteger(pos) || pos < 0 || pos > 100) throw new OrgError(400, 'INVALID_INPUT', 'Check the position.');
    await q.query(`UPDATE ${T}web_pages SET title = $3, position = $4, in_menu = $5 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, p.id, title, pos, menu]); await audit(q, ctx, 'web.page_updated', s.code, { slug: p.slug }); return { code: s.code, slug: p.slug, title, position: pos, in_menu: menu };
  });
}
async function removePage(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true), p = await pageRow(q, ctx, s, input.slug); if (p.slug === 'home') throw new OrgError(409, 'HOME_PAGE', 'The home page cannot be removed.');
    await q.query(`DELETE FROM ${T}web_sections WHERE tenant_id = $1 AND page_id = $2`, [ctx.tenantId, p.id]); await q.query(`DELETE FROM ${T}web_pages WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, p.id]);
    await audit(q, ctx, 'web.page_removed', s.code, { slug: p.slug }); return { code: s.code, removed: p.slug };
  });
}
async function addSection(db, ctx, input) {
  need(ctx, 'web.edit'); const kind = SECTIONS.includes(input.kind) ? input.kind : null; if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose a section type.');
  const heading = input.heading ? plain(input.heading, 'the heading', 1, 100) : '', body = input.body ? plain(input.body, 'the text', 1, 2000) : ''; if (!heading && !body) throw new OrgError(400, 'INVALID_INPUT', 'A section needs a heading or text.');
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true), p = await pageRow(q, ctx, s, input.page); const n = (await q.query(`SELECT count(*)::int n, COALESCE(MAX(position), 0) + 1 AS next FROM ${T}web_sections WHERE page_id = $1`, [p.id])).rows[0];
    if (n.n >= MAX.sections) throw new OrgError(409, 'LIMIT', `A page can hold ${MAX.sections} sections.`);
    await q.query(`INSERT INTO ${T}web_sections (tenant_id, page_id, position, kind, heading, body) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, p.id, n.next, kind, heading, body]); await audit(q, ctx, 'web.section_added', s.code, { page: p.slug, kind }); return { code: s.code, page: p.slug, position: n.n + 1 };
  });
}
async function nth(q, ctx, p, pos) {
  const r = (await q.query(`SELECT id FROM ${T}web_sections WHERE tenant_id = $1 AND page_id = $2 ORDER BY position, id OFFSET $3 LIMIT 1`, [ctx.tenantId, p.id, Math.max(0, Number(pos) - 1)])).rows[0];
  if (!Number.isInteger(Number(pos)) || Number(pos) < 1 || !r) throw new OrgError(404, 'NOT_FOUND', 'There is no such section.'); return r;
}
async function updateSection(db, ctx, input) {
  need(ctx, 'web.edit'); const heading = input.heading == null ? null : plain(input.heading || ' ', 'the heading', 0, 100).trim(), body = input.body == null ? null : String(input.body).trim();
  if (body != null) plain(body || ' ', 'the text', 0, 2000);
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true), p = await pageRow(q, ctx, s, input.page), sec = await nth(q, ctx, p, input.position);
    await q.query(`UPDATE ${T}web_sections SET heading = COALESCE($3, heading), body = COALESCE($4, body) WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, sec.id, heading, body]); await audit(q, ctx, 'web.section_updated', s.code, { page: p.slug }); return { code: s.code, page: p.slug, position: Number(input.position) };
  });
}
async function removeSection(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true), p = await pageRow(q, ctx, s, input.page), sec = await nth(q, ctx, p, input.position);
    await q.query(`DELETE FROM ${T}web_sections WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, sec.id]); await audit(q, ctx, 'web.section_removed', s.code, { page: p.slug }); return { code: s.code, page: p.slug, removed: Number(input.position) };
  });
}
async function snap(q, ctx, s, note, count) {
  const n = (await q.query(`SELECT COALESCE(MAX(number), 0) + 1 AS n FROM ${T}web_versions WHERE site_id = $1`, [s.id])).rows[0].n; const t = await tree(q, ctx, s);
  await q.query(`INSERT INTO ${T}web_versions (tenant_id, site_id, number, note, snapshot, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, s.id, n, note, JSON.stringify(t), ctx.userId]); return n;
}
async function saveVersion(db, ctx, input) {
  need(ctx, 'web.edit'); const note = input.note ? plain(input.note, 'the note', 1, 120) : '';
  return db.asTenant(ctx, async (q) => { const s = await siteRow(q, ctx, input.code, true); const n = await snap(q, ctx, s, note); await audit(q, ctx, 'web.version_saved', s.code, { number: n }); return { code: s.code, number: n, note }; });
}
async function listVersions(db, ctx, input) {
  need(ctx, 'web.view');
  return db.asTenant(ctx, async (q) => { const s = await siteRow(q, ctx, input.code); return (await q.query(`SELECT number, note, created_at, created_by_user_id FROM ${T}web_versions WHERE tenant_id = $1 AND site_id = $2 ORDER BY number DESC LIMIT 100`, [ctx.tenantId, s.id])).rows; });
}
async function restoreVersion(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await siteRow(q, ctx, input.code, true); const v = (await q.query(`SELECT snapshot FROM ${T}web_versions WHERE tenant_id = $1 AND site_id = $2 AND number = $3`, [ctx.tenantId, s.id, Number(input.number)])).rows[0];
    if (!v) throw new OrgError(404, 'NOT_FOUND', 'There is no such version.');
    const saved = await snap(q, ctx, s, `Before restoring version ${Number(input.number)}`);
    const t = v.snapshot; await q.query(`DELETE FROM ${T}web_sections WHERE tenant_id = $1 AND page_id IN (SELECT id FROM ${T}web_pages WHERE site_id = $2)`, [ctx.tenantId, s.id]); await q.query(`DELETE FROM ${T}web_pages WHERE tenant_id = $1 AND site_id = $2`, [ctx.tenantId, s.id]);
    await q.query(`UPDATE ${T}web_sites SET name = $3, kind = $4, template = $5, theme = $6, seo_title = $7, seo_description = $8 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id, t.site.name, t.site.kind, t.site.template, t.site.theme, t.site.seo_title, t.site.seo_description]);
    for (const p of t.pages) { const r = await q.query(`INSERT INTO ${T}web_pages (tenant_id, site_id, slug, title, position, in_menu) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, s.id, p.slug, p.title, p.position, p.in_menu]);
      let i = 1; for (const x of p.sections) await q.query(`INSERT INTO ${T}web_sections (tenant_id, page_id, position, kind, heading, body) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, r.rows[0].id, i++, x.kind, x.heading, x.body]); }
    await audit(q, ctx, 'web.version_restored', s.code, { number: Number(input.number), backup: saved }); return { code: s.code, restored: Number(input.number), backup_version: saved };
  });
}
const GET = { catalogue: 'catalogue', sites: 'listSites', preview: 'preview', versions: 'listVersions' };
const POST = { sites: 'createSite', look: 'setLook', seo: 'setSeo', pages: 'addPage', 'pages/update': 'updatePage', 'pages/remove': 'removePage', sections: 'addSection', 'sections/update': 'updateSection', 'sections/remove': 'removeSection', versions: 'saveVersion', 'versions/restore': 'restoreVersion' };
module.exports = { catalogue, createSite, listSites, preview, setLook, setSeo, addPage, updatePage, removePage, addSection, updateSection, removeSection, saveVersion, listVersions, restoreVersion, GET, POST };
