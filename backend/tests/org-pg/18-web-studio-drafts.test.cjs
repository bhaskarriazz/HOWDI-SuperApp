'use strict';
// Website Studio: persisted 15-item starter catalog, tenant-owned validated drafts, optimistic concurrency and immutable snapshots.
process.env.ORG_TEST_INCLUDE_MIGRATIONS = '0007,0008,0009,0010,0011,0012,0013,0014,0015,0034';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S;
test.before(async () => { await L.freshMigrated(); pool = L.appPool(6); S = await L.seed(pool); h = await L.startHarness(pool); });
test.after(async () => { await h.close(); await pool.end(); });
const get = (p, who, sp) => h.call('GET', p, { headers: L.asMember(who, { 'x-howdi-space': sp }) });
const post = (p, who, sp, body) => h.call('POST', p, { headers: L.asMember(who, { 'x-howdi-space': sp }), body });
const O = '/api/v8/org';
const clone = (v) => JSON.parse(JSON.stringify(v));

test('starter catalog is persisted, public to authorised tenant members, and runtime read-only', async () => {
  assert.equal((await h.call('GET', `${O}/web/studio/catalogue`)).status, 401);
  assert.equal((await get(`${O}/web/studio/catalogue`, L.U.outsider, S.A)).status, 403);
  const response = await get(`${O}/web/studio/catalogue`, L.U.ravi_catalog, S.A);
  assert.equal(response.status, 200);
  assert.equal(response.json.templates.length, 15);
  assert.deepEqual(response.json.templates.map((x) => x.template_id), Array.from({ length: 15 }, (_, i) => `ST-FREE-${String(i + 1).padStart(3, '0')}`));
  assert.ok(response.json.templates.every((x) => x.price_paise === 0 && x.licence === 'HOWDI-STARTER-DRAFT'));
  assert.deepEqual(new Set(response.json.themes), new Set(['zen-blue-light', 'zen-blue-dark']));
  assert.equal(response.json.publishing, 'not_available');
  await assert.rejects(pool.query(`UPDATE howdi_org.howdi_org_web_studio_templates SET name='forged' WHERE template_id='ST-FREE-001'`));
});

test('create retries are idempotent and drafts use session tenant, role and audit scope', async () => {
  assert.equal((await post(`${O}/web/studio/drafts`, L.U.ended, S.A, { templateId: 'ST-FREE-001', requestKey: 'retry-key-0001' })).status, 403);
  const input = { templateId: 'ST-FREE-002', title: 'Ravi local shop', requestKey: 'retry-key-0002', tenant_id: S.B, created_by_user_id: L.U.outsider };
  const first = await post(`${O}/web/studio/drafts`, L.U.ravi_catalog, S.A, input);
  const retry = await post(`${O}/web/studio/drafts`, L.U.ravi_catalog, S.A, input);
  assert.equal(first.status, 201);
  assert.equal(retry.status, 201);
  assert.equal(first.json.item.code, retry.json.item.code);
  assert.equal((await post(`${O}/web/studio/drafts`, L.U.ravi_catalog, S.A, { templateId: 'ST-FREE-001', title: 'Different payload', requestKey: 'retry-key-0002' })).json.code, 'IDEMPOTENCY_KEY_REUSED');
  assert.equal(first.json.item.draft.templateId, 'ST-FREE-002');
  assert.equal(first.json.item.draft.title, 'Ravi local shop');
  assert.equal(first.json.item.status, 'draft');
  assert.equal(Object.hasOwn(first.json.item, 'tenant_id'), false);
  assert.equal(Object.hasOwn(first.json.item, 'created_by_user_id'), false);
  const list = await get(`${O}/web/studio/drafts`, L.U.ravi_catalog, S.A);
  assert.equal(list.json.rows.filter((x) => x.code === first.json.item.code).length, 1);
  const audit = await get(`${O}/audit`, L.U.lakshmi, S.A);
  assert.ok(audit.json.events.some((e) => e.action === 'web.studio_draft_created'));
  return { code: first.json.item.code };
});

test('draft reads/saves are tenant-isolated, validated, and reject stale concurrent revisions', async (t) => {
  const created = await post(`${O}/web/studio/drafts`, L.U.ravi_catalog, S.A, { templateId: 'ST-FREE-001', requestKey: 'retry-key-0003' });
  const code = created.json.item.code;
  const legacyLook = await post(`${O}/web/look`, L.U.ravi_catalog, S.A, { code, theme: 'dark' });
  assert.equal(legacyLook.status, 409);
  assert.equal(legacyLook.json.code, 'STUDIO_EDITOR_REQUIRED');
  const legacySection = await post(`${O}/web/sections`, L.U.ravi_catalog, S.A, { code, page: 'home', kind: 'text', heading: 'Out of band', body: 'Must not change a Studio draft.' });
  assert.equal(legacySection.status, 409);
  assert.equal(legacySection.json.code, 'STUDIO_EDITOR_REQUIRED');
  const read = await get(`${O}/web/studio/draft?code=${code}`, L.U.ravi_catalog, S.A);
  assert.equal(read.json.item.revision, 1);
  assert.equal((await get(`${O}/web/studio/draft?code=${code}`, L.U.arjun, S.B)).status, 404);
  const changed = clone(read.json.item.draft);
  changed.sections[0].heading = 'My studio';
  changed.theme = 'zen-blue-dark';
  const save = await post(`${O}/web/studio/drafts/save`, L.U.ravi_catalog, S.A, { code, expectedRevision: 1, draft: changed, userId: L.U.outsider });
  assert.equal(save.status, 201);
  assert.equal(save.json.item.revision, 2);
  assert.equal(save.json.item.draft.sections[0].heading, 'My studio');
  assert.equal((await post(`${O}/web/studio/drafts/save`, L.U.ravi_catalog, S.A, { code, expectedRevision: 1, draft: changed })).json.code, 'DRAFT_CONFLICT');
  const invalid = clone(save.json.item.draft); invalid.sections[0].html = '<script>';
  assert.equal((await post(`${O}/web/studio/drafts/save`, L.U.ravi_catalog, S.A, { code, expectedRevision: 2, draft: invalid })).status, 400);
  assert.equal((await post(`${O}/web/studio/drafts/save`, L.U.arjun, S.B, { code, expectedRevision: 2, draft: changed })).status, 404);
  assert.equal((await get(`${O}/web/preview?code=${code}`, L.U.ravi_catalog, S.A)).json.item.published, false);
  assert.ok((await get(`${O}/web/preview?code=${code}`, L.U.ravi_catalog, S.A)).json.item.studioDraft);
  assert.equal((await post(`${O}/web/publish`, L.U.lakshmi, S.A, { code })).status >= 400, true);
  t.diagnostic('Synthetic account IDs used only by the Organisation PG harness.');
});

test('Studio version restore creates a backup and never publishes', async () => {
  const created = await post(`${O}/web/studio/drafts`, L.U.ravi_catalog, S.A, { templateId: 'ST-FREE-005', requestKey: 'retry-key-0004' });
  const code = created.json.item.code;
  assert.equal((await post(`${O}/web/studio/versions`, L.U.ravi_catalog, S.A, { code, note: 'initial' })).status, 201);
  const legacyRestore = await post(`${O}/web/versions/restore`, L.U.ravi_catalog, S.A, { code, number: 1 });
  assert.equal(legacyRestore.status, 409);
  assert.equal(legacyRestore.json.code, 'STUDIO_EDITOR_REQUIRED');
  const edited = clone(created.json.item.draft); edited.title = 'Updated noticeboard'; edited.sections[0].heading = 'Updates';
  assert.equal((await post(`${O}/web/studio/drafts/save`, L.U.ravi_catalog, S.A, { code, expectedRevision: 1, draft: edited })).status, 201);
  const versions = await get(`${O}/web/studio/versions?code=${code}`, L.U.ravi_catalog, S.A);
  assert.equal(versions.json.rows.length, 1);
  const restored = await post(`${O}/web/studio/versions/restore`, L.U.ravi_catalog, S.A, { code, number: 1, expectedRevision: 2 });
  assert.equal(restored.status, 201);
  assert.equal(restored.json.item.revision, 3);
  assert.equal(restored.json.item.draft.title, 'School Noticeboard');
  assert.equal((await get(`${O}/web/studio/versions?code=${code}`, L.U.ravi_catalog, S.A)).json.rows.length, 2);
});

test('legacy and Studio site creation share the existing five-site tenant limit under concurrency', async () => {
  let sites = (await get(`${O}/web/sites`, L.U.ravi_catalog, S.A)).json.rows;
  let n = 0;
  while (sites.length < 4) {
    const made = await post(`${O}/web/sites`, L.U.ravi_catalog, S.A, { name: `Legacy draft ${++n}`, kind: 'business' });
    assert.equal(made.status, 201);
    sites = (await get(`${O}/web/sites`, L.U.ravi_catalog, S.A)).json.rows;
  }
  const [legacy, studio] = await Promise.all([
    post(`${O}/web/sites`, L.U.ravi_catalog, S.A, { name: 'Concurrent legacy', kind: 'business' }),
    post(`${O}/web/studio/drafts`, L.U.ravi_catalog, S.A, { templateId: 'ST-FREE-001', requestKey: 'retry-key-limit-01' }),
  ]);
  assert.deepEqual([legacy.status, studio.status].sort(), [201, 409]);
  const finalSites = (await get(`${O}/web/sites`, L.U.ravi_catalog, S.A)).json.rows;
  assert.equal(finalSites.length, 5);
});
