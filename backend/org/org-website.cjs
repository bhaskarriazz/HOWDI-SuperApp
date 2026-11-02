'use strict';
// Organisation OS — Website builder DRAFTS (migration 0014). Sites, pages, plain-text sections, template/theme choice, basic SEO, internal preview and an
// append-only version history with restore. Status is pinned to 'draft' in the database: there is no publishing, hosting, domain, DNS, analytics or payment.
// Text only: markup characters are refused so a future publisher can never receive injected HTML.
// Website Studio starter APIs (migration 0034) extend these same tenant-scoped records with the persisted 15-item metadata catalog,
// bounded schemaVersion=1 draft documents, retry-safe creation, optimistic revision checks and append-only draft snapshots.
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
const STUDIO_SECTION_TYPES = new Set(['hero', 'text', 'gallery', 'productGrid', 'faq', 'contact', 'footer']);
const STUDIO_THEMES = new Set(['zen-blue-light', 'zen-blue-dark']);
const STUDIO_LIMITS = { sections: 24, documentBytes: 24 * 1024 };
const STUDIO_HEADINGS = Object.freeze({ hero: 'Welcome', text: 'About us', gallery: 'Gallery', productGrid: 'Explore products', faq: 'Frequently asked questions', contact: 'Contact', footer: 'More information' });
async function lockWebsiteCreation(q, tenantId) {
  await q.query(`SELECT pg_advisory_xact_lock(hashtextextended('howdi_org_web_site_create:' || $1::text, 0))`, [String(tenantId)]);
}
function studioText(value, field = 'text', max = 80) {
  if (typeof value !== 'string') throw new OrgError(400, 'INVALID_DRAFT', `Check ${field}.`);
  const clean = value.normalize('NFC').trim();
  if (!clean || clean.length > max || /[\u0000-\u001f\u007f<>]/u.test(clean)) throw new OrgError(400, 'INVALID_DRAFT', `Check ${field}.`);
  return clean;
}
function studioPlain(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}
function validateStudioDraft(input, expectedTemplate = null) {
  if (!studioPlain(input) || input.schemaVersion !== 1 || typeof input.templateId !== 'string') throw new OrgError(400, 'INVALID_DRAFT', 'The site draft is not valid.');
  const allowed = ['schemaVersion', 'templateId', 'title', 'theme', 'sections', 'nextSectionId'];
  if (Reflect.ownKeys(input).some((key) => !allowed.includes(key))) throw new OrgError(400, 'INVALID_DRAFT', 'The site draft contains unsupported fields.');
  if (!/^ST-FREE-(?:00[1-9]|0(?:1[0-5]))$/.test(input.templateId) || (expectedTemplate && input.templateId !== expectedTemplate)) throw new OrgError(400, 'INVALID_TEMPLATE', 'Choose an available starter template.');
  const title = studioText(input.title, 'title');
  if (!STUDIO_THEMES.has(input.theme)) throw new OrgError(400, 'INVALID_THEME', 'Choose an available Zen theme.');
  if (!Array.isArray(input.sections) || input.sections.length < 1 || input.sections.length > STUDIO_LIMITS.sections) throw new OrgError(400, 'INVALID_DRAFT', 'The site draft has an invalid number of sections.');
  const ids = new Set();
  let maxSectionId = 0;
  const sections = input.sections.map((section) => {
    if (!studioPlain(section) || Reflect.ownKeys(section).some((key) => !['id', 'type', 'heading', 'visible'].includes(key)) ||
      typeof section.id !== 'string' || !/^sec-[0-9]{1,4}$/.test(section.id) || ids.has(section.id) ||
      typeof section.type !== 'string' || !STUDIO_SECTION_TYPES.has(section.type) || typeof section.visible !== 'boolean') {
      throw new OrgError(400, 'INVALID_DRAFT', 'A site section is not valid.');
    }
    ids.add(section.id);
    maxSectionId = Math.max(maxSectionId, Number(section.id.slice(4)));
    return { id: section.id, type: section.type, heading: studioText(section.heading, 'section heading'), visible: section.visible };
  });
  if (!Number.isSafeInteger(input.nextSectionId) || input.nextSectionId <= maxSectionId || input.nextSectionId > 10000) throw new OrgError(400, 'INVALID_DRAFT', 'The site draft counter is not valid.');
  const draft = { schemaVersion: 1, templateId: input.templateId, title, theme: input.theme, sections, nextSectionId: input.nextSectionId };
  if (Buffer.byteLength(JSON.stringify(draft), 'utf8') > STUDIO_LIMITS.documentBytes) throw new OrgError(413, 'DRAFT_TOO_LARGE', 'The site draft is too large.');
  return draft;
}
function studioCreateKey(value) {
  if (value == null || value === '') throw new OrgError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'A save request key is required.');
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{8,80}$/.test(value)) throw new OrgError(400, 'INVALID_IDEMPOTENCY_KEY', 'Check the save request key.');
  return value;
}
function starterDocument(template, title) {
  const layout = Array.isArray(template.layout) ? template.layout : [];
  if (!layout.length || layout.length > STUDIO_LIMITS.sections || layout.some((kind) => !STUDIO_SECTION_TYPES.has(kind))) throw new OrgError(500, 'TEMPLATE_INVALID', 'The starter catalog is unavailable.');
  return validateStudioDraft({ schemaVersion: 1, templateId: template.template_id, title, theme: 'zen-blue-light',
    sections: layout.map((type, index) => ({ id: `sec-${index + 1}`, type, heading: STUDIO_HEADINGS[type], visible: true })), nextSectionId: layout.length + 1 }, template.template_id);
}

const catalogue = async (db, ctx) => { need(ctx, 'web.view'); return { templates: Object.entries(TEMPLATES).map(([id, name]) => ({ id, name, free: true })), themes: Object.entries(THEMES).map(([id, name]) => ({ id, name, free: true })), kinds: KINDS, premium: 'not_available', publishing: 'not_available' }; };
async function studioCatalogue(db, ctx) {
  need(ctx, 'web.view');
  return db.asTenant(ctx, async (q) => {
    const templates = (await q.query(`SELECT template_id, name, category, kind, layout, price_paise, licence FROM ${T}web_studio_templates WHERE active = TRUE ORDER BY template_id`)).rows;
    return { templates, themes: [...STUDIO_THEMES], premium: 'not_available', publishing: 'not_available' };
  });
}
async function studioTemplate(q, id) {
  const row = (await q.query(`SELECT template_id, name, category, kind, layout, price_paise, licence FROM ${T}web_studio_templates WHERE template_id = $1 AND active = TRUE`, [String(id || '')])).rows[0];
  if (!row) throw new OrgError(404, 'TEMPLATE_NOT_FOUND', 'That starter template is not available.');
  return row;
}
function studioSiteResult(row) {
  return { code: row.code, status: 'draft', revision: Number(row.studio_revision), draft: row.draft_document };
}
async function listStudioDrafts(db, ctx) {
  need(ctx, 'web.view');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, name AS title, template AS template_id, theme, studio_revision AS revision, draft_updated_at
    FROM ${T}web_sites WHERE tenant_id = $1 AND draft_document IS NOT NULL ORDER BY draft_updated_at DESC, id DESC`, [ctx.tenantId])).rows
    .map((row) => ({ code: row.code, title: row.title, template_id: row.template_id, theme: row.theme, revision: Number(row.revision), updated_at: row.draft_updated_at })));
}
async function getStudioDraft(db, ctx, input) {
  need(ctx, 'web.view');
  return db.asTenant(ctx, async (q) => studioSiteResult(await siteRow(q, ctx, input.code)));
}
async function createStudioDraft(db, ctx, input) {
  need(ctx, 'web.edit');
  const requestKey = studioCreateKey(input.requestKey);
  return db.asTenant(ctx, async (q) => {
    // Serialize all website creation paths so the shared five-site limit is race-safe.
    await lockWebsiteCreation(q, ctx.tenantId);
    const template = await studioTemplate(q, input.templateId);
    const title = studioText(input.title == null ? template.name : input.title, 'title');
    if (requestKey) {
      const existing = (await q.query(`SELECT code, draft_document, studio_revision FROM ${T}web_sites WHERE tenant_id = $1 AND create_idempotency_key = $2`, [ctx.tenantId, requestKey])).rows[0];
      if (existing) {
        if (existing.draft_document.templateId !== template.template_id || existing.draft_document.title !== title) throw new OrgError(409, 'IDEMPOTENCY_KEY_REUSED', 'That save request key was already used for another draft.');
        return studioSiteResult(existing);
      }
    }
    const count = Number((await q.query(`SELECT count(*)::int AS n FROM ${T}web_sites WHERE tenant_id = $1`, [ctx.tenantId])).rows[0].n);
    if (count >= MAX.sites) throw new OrgError(409, 'LIMIT', `An organisation can hold ${MAX.sites} site drafts.`);
    const draft = starterDocument(template, title);
    const inserted = (await q.query(`INSERT INTO ${T}web_sites
      (tenant_id, name, kind, template, theme, status, created_by_user_id, draft_document, studio_revision, draft_updated_at, create_idempotency_key)
      VALUES ($1,$2,$3,$4,$5,'draft',$6,$7::jsonb,1,now(),$8) RETURNING id`,
    [ctx.tenantId, title, template.kind, template.template_id, draft.theme, ctx.userId, JSON.stringify(draft), requestKey])).rows[0];
    const code = `S${inserted.id}`;
    await q.query(`UPDATE ${T}web_sites SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, inserted.id, code]);
    await q.query(`INSERT INTO ${T}web_pages (tenant_id, site_id, slug, title) VALUES ($1,$2,'home','Home')`, [ctx.tenantId, inserted.id]);
    await audit(q, ctx, 'web.studio_draft_created', code, { template: template.template_id, revision: 1 });
    return { code, status: 'draft', revision: 1, draft };
  });
}
async function saveStudioDraft(db, ctx, input) {
  need(ctx, 'web.edit');
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1) throw new OrgError(400, 'INVALID_REVISION', 'Reload the site draft and try again.');
  return db.asTenant(ctx, async (q) => {
    const site = await siteRow(q, ctx, input.code, true);
    if (!site.draft_document) throw new OrgError(409, 'NOT_STUDIO_DRAFT', 'This site is not a starter Studio draft.');
    if (Number(site.studio_revision) !== input.expectedRevision) throw new OrgError(409, 'DRAFT_CONFLICT', 'This draft changed elsewhere. Reload before saving.');
    const draft = validateStudioDraft(input.draft, site.template);
    await q.query(`UPDATE ${T}web_sites SET name = $3, theme = $4, draft_document = $5::jsonb,
      studio_revision = studio_revision + 1, draft_updated_at = now() WHERE tenant_id = $1 AND id = $2`,
    [ctx.tenantId, site.id, draft.title, draft.theme, JSON.stringify(draft)]);
    const revision = Number(site.studio_revision) + 1;
    await audit(q, ctx, 'web.studio_draft_saved', site.code, { revision });
    return { code: site.code, status: 'draft', revision, draft };
  });
}
async function saveStudioVersion(db, ctx, input) {
  need(ctx, 'web.edit');
  const note = input.note ? plain(input.note, 'the note', 1, 120) : 'Studio draft checkpoint';
  return db.asTenant(ctx, async (q) => {
    const site = await siteRow(q, ctx, input.code, true);
    if (!site.draft_document) throw new OrgError(409, 'NOT_STUDIO_DRAFT', 'This site is not a starter Studio draft.');
    const number = await snap(q, ctx, site, note);
    await audit(q, ctx, 'web.studio_version_saved', site.code, { number });
    return { code: site.code, number, note };
  });
}
async function listStudioVersions(db, ctx, input) {
  need(ctx, 'web.view');
  return db.asTenant(ctx, async (q) => {
    const site = await siteRow(q, ctx, input.code);
    return (await q.query(`SELECT number, note, created_at FROM ${T}web_versions WHERE tenant_id = $1 AND site_id = $2
      AND snapshot ? 'studioDraft' ORDER BY number DESC LIMIT 100`, [ctx.tenantId, site.id])).rows;
  });
}
async function restoreStudioVersion(db, ctx, input) {
  need(ctx, 'web.edit');
  if (!Number.isSafeInteger(Number(input.number)) || Number(input.number) < 1) throw new OrgError(400, 'INVALID_VERSION', 'Choose a saved version.');
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1) throw new OrgError(400, 'INVALID_REVISION', 'Reload the site draft and try again.');
  return db.asTenant(ctx, async (q) => {
    const site = await siteRow(q, ctx, input.code, true);
    if (!site.draft_document) throw new OrgError(409, 'NOT_STUDIO_DRAFT', 'This site is not a starter Studio draft.');
    if (Number(site.studio_revision) !== input.expectedRevision) throw new OrgError(409, 'DRAFT_CONFLICT', 'This draft changed elsewhere. Reload before restoring.');
    const version = (await q.query(`SELECT snapshot FROM ${T}web_versions WHERE tenant_id = $1 AND site_id = $2 AND number = $3`, [ctx.tenantId, site.id, Number(input.number)])).rows[0];
    if (!version || !version.snapshot || !version.snapshot.studioDraft) throw new OrgError(404, 'VERSION_NOT_FOUND', 'There is no Studio version with that number.');
    const draft = validateStudioDraft(version.snapshot.studioDraft, site.template);
    const backup = await snap(q, ctx, site, `Before restoring Studio version ${Number(input.number)}`);
    await q.query(`UPDATE ${T}web_sites SET name = $3, theme = $4, draft_document = $5::jsonb,
      studio_revision = studio_revision + 1, draft_updated_at = now() WHERE tenant_id = $1 AND id = $2`,
    [ctx.tenantId, site.id, draft.title, draft.theme, JSON.stringify(draft)]);
    const revision = Number(site.studio_revision) + 1;
    await audit(q, ctx, 'web.studio_version_restored', site.code, { number: Number(input.number), backup, revision });
    return { code: site.code, restored: Number(input.number), backup_version: backup, revision, draft };
  });
}
async function siteRow(q, ctx, c, lock) {
  const s = (await q.query(`SELECT * FROM ${T}web_sites WHERE tenant_id = $1 AND code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, String(c || '').toUpperCase().slice(0, 16)])).rows[0];
  if (!s) throw new OrgError(404, 'NOT_FOUND', 'There is no site with that code.'); return s;
}
async function legacyEditableSiteRow(q, ctx, code) {
  const site = await siteRow(q, ctx, code, true);
  if (site.draft_document) throw new OrgError(409, 'STUDIO_EDITOR_REQUIRED', 'Edit this starter draft in Website Studio.');
  return site;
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
    await lockWebsiteCreation(q, ctx.tenantId);
    if ((await q.query(`SELECT count(*)::int n FROM ${T}web_sites WHERE tenant_id = $1`, [ctx.tenantId])).rows[0].n >= MAX.sites) throw new OrgError(409, 'LIMIT', `An organisation can hold ${MAX.sites} site drafts.`);
    const r = await q.query(`INSERT INTO ${T}web_sites (tenant_id, name, kind, template, created_by_user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [ctx.tenantId, name, kind, tpl, ctx.userId]);
    const code = 'S' + r.rows[0].id; await q.query(`UPDATE ${T}web_sites SET code = $3 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, r.rows[0].id, code]);
    const p = await q.query(`INSERT INTO ${T}web_pages (tenant_id, site_id, slug, title) VALUES ($1,$2,'home','Home') RETURNING id`, [ctx.tenantId, r.rows[0].id]);
    await q.query(`INSERT INTO ${T}web_sections (tenant_id, page_id, kind, heading, body) VALUES ($1,$2,'heading',$3,'')`, [ctx.tenantId, p.rows[0].id, name]);
    await audit(q, ctx, 'web.site_created', code, { kind, template: tpl }); return { code, name, kind, template: tpl, theme: 'light', status: 'draft' };
  });
}
async function listSites(db, ctx) { need(ctx, 'web.view'); return db.asTenant(ctx, async (q) => (await q.query(`SELECT code, name, kind, template, theme, status, (SELECT count(*)::int FROM ${T}web_pages p WHERE p.site_id = s.id) AS pages, (SELECT count(*)::int FROM ${T}web_versions v WHERE v.site_id = s.id) AS versions FROM ${T}web_sites s WHERE s.tenant_id = $1 ORDER BY s.id`, [ctx.tenantId])).rows); }
async function preview(db, ctx, input) { need(ctx, 'web.view'); return db.asTenant(ctx, async (q) => { const site = await siteRow(q, ctx, input.code); return { ...(await tree(q, ctx, site)), ...(site.draft_document ? { studioDraft: site.draft_document, revision: Number(site.studio_revision) } : {}), preview: 'internal', published: false }; }); }
async function setLook(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await legacyEditableSiteRow(q, ctx, input.code); const tpl = input.template == null ? s.template : input.template, th = input.theme == null ? s.theme : input.theme;
    if (!TEMPLATES[tpl]) throw new OrgError(409, 'NOT_AVAILABLE', 'That template is not available. Premium templates and themes cannot be bought yet.'); if (!THEMES[th]) throw new OrgError(409, 'NOT_AVAILABLE', 'That theme is not available. Premium themes cannot be bought yet.');
    await q.query(`UPDATE ${T}web_sites SET template = $3, theme = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id, tpl, th]); await audit(q, ctx, 'web.look_set', s.code, { template: tpl, theme: th }); return { code: s.code, template: tpl, theme: th };
  });
}
async function setSeo(db, ctx, input) {
  need(ctx, 'web.edit');
  const t = input.seo_title ? plain(input.seo_title, 'the title', 1, 70) : null, d = input.seo_description ? plain(input.seo_description, 'the description', 1, 160) : null;
  return db.asTenant(ctx, async (q) => { const s = await legacyEditableSiteRow(q, ctx, input.code); await q.query(`UPDATE ${T}web_sites SET seo_title = $3, seo_description = $4 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id, t, d]); await audit(q, ctx, 'web.seo_set', s.code); return { code: s.code, seo_title: t, seo_description: d }; });
}
async function addPage(db, ctx, input) {
  need(ctx, 'web.edit'); const sl = slug(input.slug), title = plain(input.title, 'the page title', 1, 80);
  return db.asTenant(ctx, async (q) => {
    const s = await legacyEditableSiteRow(q, ctx, input.code); const n = (await q.query(`SELECT count(*)::int n, COALESCE(MAX(position), 0) + 1 AS next FROM ${T}web_pages WHERE site_id = $1`, [s.id])).rows[0];
    if (n.n >= MAX.pages) throw new OrgError(409, 'LIMIT', `A site can hold ${MAX.pages} pages.`);
    const r = await q.query(`INSERT INTO ${T}web_pages (tenant_id, site_id, slug, title, position, in_menu) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING slug`, [ctx.tenantId, s.id, sl, title, n.next, input.in_menu !== false]);
    if (!r.rows[0]) throw new OrgError(409, 'ALREADY_EXISTS', 'A page with that address already exists.'); await audit(q, ctx, 'web.page_added', s.code, { slug: sl }); return { code: s.code, slug: sl, title };
  });
}
async function updatePage(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await legacyEditableSiteRow(q, ctx, input.code), p = await pageRow(q, ctx, s, input.slug);
    const title = input.title == null ? p.title : plain(input.title, 'the page title', 1, 80), pos = input.position == null ? p.position : Number(input.position), menu = input.in_menu == null ? p.in_menu : input.in_menu === true;
    if (!Number.isInteger(pos) || pos < 0 || pos > 100) throw new OrgError(400, 'INVALID_INPUT', 'Check the position.');
    await q.query(`UPDATE ${T}web_pages SET title = $3, position = $4, in_menu = $5 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, p.id, title, pos, menu]); await audit(q, ctx, 'web.page_updated', s.code, { slug: p.slug }); return { code: s.code, slug: p.slug, title, position: pos, in_menu: menu };
  });
}
async function removePage(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await legacyEditableSiteRow(q, ctx, input.code), p = await pageRow(q, ctx, s, input.slug); if (p.slug === 'home') throw new OrgError(409, 'HOME_PAGE', 'The home page cannot be removed.');
    await q.query(`DELETE FROM ${T}web_sections WHERE tenant_id = $1 AND page_id = $2`, [ctx.tenantId, p.id]); await q.query(`DELETE FROM ${T}web_pages WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, p.id]);
    await audit(q, ctx, 'web.page_removed', s.code, { slug: p.slug }); return { code: s.code, removed: p.slug };
  });
}
async function addSection(db, ctx, input) {
  need(ctx, 'web.edit'); const kind = SECTIONS.includes(input.kind) ? input.kind : null; if (!kind) throw new OrgError(400, 'INVALID_INPUT', 'Choose a section type.');
  const heading = input.heading ? plain(input.heading, 'the heading', 1, 100) : '', body = input.body ? plain(input.body, 'the text', 1, 2000) : ''; if (!heading && !body) throw new OrgError(400, 'INVALID_INPUT', 'A section needs a heading or text.');
  return db.asTenant(ctx, async (q) => {
    const s = await legacyEditableSiteRow(q, ctx, input.code), p = await pageRow(q, ctx, s, input.page); const n = (await q.query(`SELECT count(*)::int n, COALESCE(MAX(position), 0) + 1 AS next FROM ${T}web_sections WHERE page_id = $1`, [p.id])).rows[0];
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
    const s = await legacyEditableSiteRow(q, ctx, input.code), p = await pageRow(q, ctx, s, input.page), sec = await nth(q, ctx, p, input.position);
    await q.query(`UPDATE ${T}web_sections SET heading = COALESCE($3, heading), body = COALESCE($4, body) WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, sec.id, heading, body]); await audit(q, ctx, 'web.section_updated', s.code, { page: p.slug }); return { code: s.code, page: p.slug, position: Number(input.position) };
  });
}
async function removeSection(db, ctx, input) {
  need(ctx, 'web.edit');
  return db.asTenant(ctx, async (q) => {
    const s = await legacyEditableSiteRow(q, ctx, input.code), p = await pageRow(q, ctx, s, input.page), sec = await nth(q, ctx, p, input.position);
    await q.query(`DELETE FROM ${T}web_sections WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, sec.id]); await audit(q, ctx, 'web.section_removed', s.code, { page: p.slug }); return { code: s.code, page: p.slug, removed: Number(input.position) };
  });
}
async function snap(q, ctx, s, note, count) {
  const n = (await q.query(`SELECT COALESCE(MAX(number), 0) + 1 AS n FROM ${T}web_versions WHERE tenant_id = $1 AND site_id = $2`, [ctx.tenantId, s.id])).rows[0].n; const t = await tree(q, ctx, s);
  const snapshot = { ...t, ...(s.draft_document ? { studioDraft: s.draft_document, studioRevision: Number(s.studio_revision) } : {}) };
  await q.query(`INSERT INTO ${T}web_versions (tenant_id, site_id, number, note, snapshot, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, s.id, n, note, JSON.stringify(snapshot), ctx.userId]); return n;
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
    const s = await legacyEditableSiteRow(q, ctx, input.code); const v = (await q.query(`SELECT snapshot FROM ${T}web_versions WHERE tenant_id = $1 AND site_id = $2 AND number = $3`, [ctx.tenantId, s.id, Number(input.number)])).rows[0];
    if (!v) throw new OrgError(404, 'NOT_FOUND', 'There is no such version.');
    const saved = await snap(q, ctx, s, `Before restoring version ${Number(input.number)}`);
    const t = v.snapshot; await q.query(`DELETE FROM ${T}web_sections WHERE tenant_id = $1 AND page_id IN (SELECT id FROM ${T}web_pages WHERE site_id = $2)`, [ctx.tenantId, s.id]); await q.query(`DELETE FROM ${T}web_pages WHERE tenant_id = $1 AND site_id = $2`, [ctx.tenantId, s.id]);
    await q.query(`UPDATE ${T}web_sites SET name = $3, kind = $4, template = $5, theme = $6, seo_title = $7, seo_description = $8 WHERE tenant_id = $1 AND id = $2`, [ctx.tenantId, s.id, t.site.name, t.site.kind, t.site.template, t.site.theme, t.site.seo_title, t.site.seo_description]);
    for (const p of t.pages) { const r = await q.query(`INSERT INTO ${T}web_pages (tenant_id, site_id, slug, title, position, in_menu) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, s.id, p.slug, p.title, p.position, p.in_menu]);
      let i = 1; for (const x of p.sections) await q.query(`INSERT INTO ${T}web_sections (tenant_id, page_id, position, kind, heading, body) VALUES ($1,$2,$3,$4,$5,$6)`, [ctx.tenantId, r.rows[0].id, i++, x.kind, x.heading, x.body]); }
    await audit(q, ctx, 'web.version_restored', s.code, { number: Number(input.number), backup: saved }); return { code: s.code, restored: Number(input.number), backup_version: saved };
  });
}
const GET = { catalogue: 'catalogue', sites: 'listSites', preview: 'preview', versions: 'listVersions',
  'studio/catalogue': 'studioCatalogue', 'studio/drafts': 'listStudioDrafts', 'studio/draft': 'getStudioDraft', 'studio/versions': 'listStudioVersions' };
const POST = { sites: 'createSite', look: 'setLook', seo: 'setSeo', pages: 'addPage', 'pages/update': 'updatePage', 'pages/remove': 'removePage', sections: 'addSection', 'sections/update': 'updateSection', 'sections/remove': 'removeSection', versions: 'saveVersion', 'versions/restore': 'restoreVersion',
  'studio/drafts': 'createStudioDraft', 'studio/drafts/save': 'saveStudioDraft', 'studio/versions': 'saveStudioVersion', 'studio/versions/restore': 'restoreStudioVersion' };
module.exports = { catalogue, createSite, listSites, preview, setLook, setSeo, addPage, updatePage, removePage, addSection, updateSection, removeSection, saveVersion, listVersions, restoreVersion,
  studioCatalogue, listStudioDrafts, getStudioDraft, createStudioDraft, saveStudioDraft, saveStudioVersion, listStudioVersions, restoreStudioVersion, validateStudioDraft, GET, POST };
