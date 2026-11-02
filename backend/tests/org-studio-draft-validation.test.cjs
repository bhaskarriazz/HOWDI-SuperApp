'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateStudioDraft, validateThemeSubmission, createThemeSubmission, listThemeSubmissions, listThemeSubmissionVersions, reviseThemeSubmission, withdrawThemeSubmission, GET, POST } = require('../org/org-website.cjs');

const valid = () => ({ schemaVersion: 1, templateId: 'ST-FREE-001', title: 'Creator Portfolio', theme: 'zen-blue-light',
  sections: [{ id: 'sec-1', type: 'hero', heading: 'Welcome', visible: true }], nextSectionId: 2 });

test('accepts the versioned structured draft contract and returns only approved fields', () => {
  assert.deepEqual(validateStudioDraft(valid()), valid());
});

test('existing Organisation website dispatcher exposes only the intended Studio draft operations', () => {
  assert.equal(GET['studio/catalogue'], 'studioCatalogue');
  assert.equal(GET['studio/drafts'], 'listStudioDrafts');
  assert.equal(GET['studio/draft'], 'getStudioDraft');
  assert.equal(GET['studio/versions'], 'listStudioVersions');
  assert.equal(POST['studio/drafts'], 'createStudioDraft');
  assert.equal(POST['studio/drafts/save'], 'saveStudioDraft');
  assert.equal(POST['studio/versions'], 'saveStudioVersion');
  assert.equal(POST['studio/versions/restore'], 'restoreStudioVersion');
  assert.equal(POST.publish, undefined);
});

test('rejects non-catalog, inactive-shape and cross-template identifiers', () => {
  assert.throws(() => validateStudioDraft({ ...valid(), templateId: 'ST-FREE-016' }), { code: 'INVALID_TEMPLATE' });
  assert.throws(() => validateStudioDraft(valid(), 'ST-FREE-002'), { code: 'INVALID_TEMPLATE' });
});

test('rejects executable markup and extra document or section fields', () => {
  assert.throws(() => validateStudioDraft({ ...valid(), title: '<script>x</script>' }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), ownerId: 'forged' }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [{ ...valid().sections[0], html: '<b>' }] }), { code: 'INVALID_DRAFT' });
});

test('rejects duplicate IDs, unknown section types, invalid visibility and oversized section arrays', () => {
  const section = valid().sections[0];
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [section, section] }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [{ ...section, type: 'script' }] }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: [{ ...section, visible: 'true' }] }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), sections: Array.from({ length: 25 }, (_, i) => ({ ...section, id: `sec-${i + 1}` })) }), { code: 'INVALID_DRAFT' });
});

test('keeps only approved Zen V2 theme tokens and bounded identifiers', () => {
  assert.throws(() => validateStudioDraft({ ...valid(), theme: 'url(javascript:alert(1))' }), { code: 'INVALID_THEME' });
  assert.throws(() => validateStudioDraft({ ...valid(), nextSectionId: 10001 }), { code: 'INVALID_DRAFT' });
  assert.throws(() => validateStudioDraft({ ...valid(), nextSectionId: 1 }), { code: 'INVALID_DRAFT' });
  assert.equal(validateStudioDraft({ ...valid(), sections: [{ ...valid().sections[0], id: 'sec-7' }], nextSectionId: 8 }).nextSectionId, 8);
});

const validThemeSubmission = () => ({ name: 'Warm Portfolio', category: 'CREATOR', summary: 'A calm, accessible portfolio layout for independent local creators.',
  licenseBasis: 'original', rightsDeclaration: true });

test('Website Studio marketplace exposes metadata-only tenant-scoped submission routes', () => {
  assert.equal(GET['studio/theme-submissions'], 'listThemeSubmissions');
  assert.equal(GET['studio/theme-submission/versions'], 'listThemeSubmissionVersions');
  assert.equal(POST['studio/theme-submissions'], 'createThemeSubmission');
  assert.equal(POST['studio/theme-submissions/revise'], 'reviseThemeSubmission');
  assert.equal(POST['studio/theme-submissions/withdraw'], 'withdrawThemeSubmission');
  assert.equal(POST.publish, undefined);
});

test('theme submission requires an explicit rights declaration and bounded licensed-source metadata', () => {
  const value = validThemeSubmission();
  assert.deepEqual(validateThemeSubmission(value), { name: value.name, category: value.category, summary: value.summary,
    licenseBasis: 'original', rightsHolder: '', sourceReference: '' });
  assert.throws(() => validateThemeSubmission({ ...value, rightsDeclaration: false }), { code: 'RIGHTS_DECLARATION_REQUIRED' });
  assert.throws(() => validateThemeSubmission({ ...value, licenseBasis: 'licensed' }), { code: 'RIGHTS_DETAILS_REQUIRED' });
  assert.throws(() => validateThemeSubmission({ ...value, licenseBasis: 'licensed', rightsHolder: 'Studio', sourceReference: 'http://example.com' }), { code: 'INVALID_INPUT' });
  assert.throws(() => validateThemeSubmission({ ...value, sourceReference: 'https://user:pass@example.com/license' }), { code: 'INVALID_INPUT' });
});

test('theme submission accepts only safe metadata and rejects executable or publisher-controlled fields', () => {
  const value = validThemeSubmission();
  assert.throws(() => validateThemeSubmission({ ...value, html: '<script>run()</script>' }), { code: 'INVALID_INPUT' });
  assert.throws(() => validateThemeSubmission({ ...value, price_paise: 100 }), { code: 'INVALID_INPUT' });
  assert.throws(() => validateThemeSubmission({ ...value, status: 'approved' }), { code: 'INVALID_INPUT' });
  assert.throws(() => validateThemeSubmission({ ...value, category: 'UNLISTED' }), { code: 'INVALID_INPUT' });
  assert.throws(() => validateThemeSubmission({ ...value, summary: 'too short' }), { code: 'INVALID_INPUT' });
});

function submissionDb() {
  const submissions = [], withdrawals = [], queries = [], audits = [];
  const q = { async query(sql, params = []) {
    const s = String(sql).replace(/\s+/g, ' ').trim(); queries.push({ sql: s, params });
    if (s.includes('pg_advisory_xact_lock')) return { rows: [] };
    if (s.includes('FROM howdi_org.howdi_org_web_theme_submissions WHERE tenant_id = $1 AND created_by_user_id = $2 AND request_key = $3 AND payload_hash = $4')) {
      const x = submissions.find((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1] && r.request_key === params[2] && r.payload_hash === params[3]);
      return { rows: x ? [{ ...x, withdrawn_at: false }] : [] };
    }
    if (s.includes('SELECT 1 FROM howdi_org.howdi_org_web_theme_submissions WHERE tenant_id = $1 AND created_by_user_id = $2 AND request_key = $3')) {
      return { rows: submissions.some((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1] && r.request_key === params[2]) ? [{}] : [] };
    }
    if (s.startsWith('INSERT INTO howdi_org.howdi_org_web_theme_submissions')) {
      const revised = s.includes('supersedes_code');
      const row = revised
        ? { tenant_id: params[0], code: params[1], series_code: params[2], revision: params[3], created_by_user_id: params[4], request_key: params[5], payload_hash: params[6],
            name: params[7], category: params[8], summary: params[9], license_basis: params[10], rights_holder: params[11], source_reference: params[12], review_state: 'pending_review', created_at: new Date(), withdrawn_at: false, supersedes_code: params[13] }
        : { tenant_id: params[0], code: params[1], series_code: params[1], revision: 1, created_by_user_id: params[2], request_key: params[3], payload_hash: params[4],
            name: params[5], category: params[6], summary: params[7], license_basis: params[8], rights_holder: params[9], source_reference: params[10], review_state: 'pending_review', created_at: new Date(), withdrawn_at: false };
      submissions.push(row); return { rows: [{ ...row }] };
    }
    if (s.includes('SELECT code, series_code, revision FROM howdi_org.howdi_org_web_theme_submissions')) {
      const row = submissions.find((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1] && r.code === params[2]); return { rows: row ? [{ ...row }] : [] };
    }
    if (s.includes('SELECT code, series_code FROM howdi_org.howdi_org_web_theme_submissions')) {
      const row = submissions.find((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1] && r.code === params[2]); return { rows: row ? [{ code: row.code, series_code: row.series_code }] : [] };
    }
    if (s.includes('SELECT code, revision FROM howdi_org.howdi_org_web_theme_submissions')) {
      const rows = submissions.filter((r) => r.tenant_id === params[0] && r.series_code === params[1]).sort((a, b) => b.revision - a.revision); return { rows: rows.length ? [{ code: rows[0].code, revision: rows[0].revision }] : [] };
    }
    if (s.includes('SELECT code, series_code, revision, name, category, summary, license_basis, rights_holder, source_reference, review_state, created_at, FALSE AS withdrawn_at, payload_hash')) {
      const row = submissions.find((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1] && r.request_key === params[2]); return { rows: row ? [{ ...row }] : [] };
    }
    if (s.startsWith('INSERT INTO howdi_org.howdi_org_web_theme_withdrawals')) {
      if (withdrawals.some((r) => r.tenant_id === params[0] && r.series_code === params[1])) return { rows: [] };
      withdrawals.push({ tenant_id: params[0], series_code: params[1], submission_code: params[2], actor_user_id: params[3] }); return { rows: [{ series_code: params[1] }] };
    }
    if (s.includes('SELECT 1 FROM howdi_org.howdi_org_web_theme_withdrawals')) return { rows: withdrawals.some((r) => r.tenant_id === params[0] && r.series_code === params[1]) ? [{}] : [] };
    if (s.includes('SELECT series_code FROM howdi_org.howdi_org_web_theme_submissions')) {
      const row = submissions.find((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1] && r.code === params[2]); return { rows: row ? [{ series_code: row.series_code }] : [] };
    }
    if (s.startsWith('SELECT code, series_code, revision, name, category, summary, license_basis, rights_holder, source_reference, review_state, created_at FROM howdi_org.howdi_org_web_theme_submissions')) {
      return { rows: submissions.filter((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1] && r.series_code === params[2]).sort((a, b) => b.revision - a.revision).map((r) => ({ ...r })) };
    }
    if (s.includes('SELECT s.code, s.series_code, s.revision')) return { rows: submissions.filter((r) => r.tenant_id === params[0] && r.created_by_user_id === params[1]).map((r) => ({ ...r, withdrawn_at: withdrawals.some((w) => w.tenant_id === r.tenant_id && w.series_code === r.series_code) })) };
    if (s.includes('SELECT seq, hash FROM howdi_org.howdi_org_audit_events')) return { rows: [] };
    if (s.startsWith('INSERT INTO howdi_org.howdi_org_audit_events')) { audits.push(params); return { rows: [] }; }
    throw new Error(`Unexpected query: ${s}`);
  } };
  return { submissions, withdrawals, queries, audits, db: { async asTenant(ctx, fn) { return fn(q); } } };
}

test('theme submission retries are idempotent and changed payloads cannot reuse a request key', async () => {
  const f = submissionDb(), ctx = { tenantId: 17, userId: 31, can: (cap) => cap === 'web.edit' || cap === 'web.view' };
  const input = { ...validThemeSubmission(), requestKey: 'theme-submit-0001' };
  const first = await createThemeSubmission(f.db, ctx, input);
  const replay = await createThemeSubmission(f.db, ctx, input);
  assert.equal(first.submission.code, replay.submission.code);
  assert.equal(first.idempotent, false);
  assert.equal(replay.idempotent, true);
  assert.equal(first.submission.review_state, 'pending_review');
  assert.equal(first.submission.price_paise, 0);
  assert.equal(first.submission.payment, 'not_available');
  assert.equal(f.submissions.length, 1);
  assert.equal(f.audits.length, 1);
  await assert.rejects(createThemeSubmission(f.db, ctx, { ...input, name: 'Different theme' }), { code: 'IDEMPOTENCY_KEY_REUSED' });
  assert.equal(f.submissions.length, 1);
});

test('theme submission authorization is capability-checked before database access', async () => {
  const f = submissionDb(), ctx = { tenantId: 17, userId: 31, can: () => false };
  await assert.rejects(createThemeSubmission(f.db, ctx, { ...validThemeSubmission(), requestKey: 'theme-submit-0002' }), { code: 'NOT_ALLOWED' });
  await assert.rejects(listThemeSubmissions(f.db, ctx), { code: 'NOT_ALLOWED' });
  assert.equal(f.queries.length, 0);
});

test('theme submission revisions are append-only, serialized by series and retryable by request key', async () => {
  const f = submissionDb(), ctx = { tenantId: 17, userId: 31, can: (cap) => cap === 'web.edit' || cap === 'web.view' };
  const first = await createThemeSubmission(f.db, ctx, { ...validThemeSubmission(), requestKey: 'theme-submit-0003' });
  const input = { ...validThemeSubmission(), name: 'Warm Portfolio Two', requestKey: 'theme-revise-0001', code: first.submission.code };
  const second = await reviseThemeSubmission(f.db, ctx, input);
  assert.equal(second.submission.revision, 2);
  assert.equal(second.submission.series, first.submission.series);
  assert.equal(second.submission.review_state, 'pending_review');
  const replay = await reviseThemeSubmission(f.db, ctx, input);
  assert.equal(replay.idempotent, true);
  assert.equal(replay.submission.code, second.submission.code);
  await assert.rejects(reviseThemeSubmission(f.db, ctx, { ...validThemeSubmission(), requestKey: 'theme-revise-0002', code: first.submission.code }), { code: 'REVISION_CONFLICT' });
  const versions = await listThemeSubmissionVersions(f.db, ctx, { code: first.submission.code });
  assert.deepEqual(versions.map((v) => v.revision), [2, 1]);
  assert.equal(f.submissions.length, 2);
});

test('theme submission withdrawal is an immutable one-time record and does not delete versions', async () => {
  const f = submissionDb(), ctx = { tenantId: 17, userId: 31, can: (cap) => cap === 'web.edit' || cap === 'web.view' };
  const created = await createThemeSubmission(f.db, ctx, { ...validThemeSubmission(), requestKey: 'theme-submit-0004' });
  assert.deepEqual(await withdrawThemeSubmission(f.db, ctx, { code: created.submission.code }), { code: created.submission.code, status: 'withdrawn' });
  await assert.rejects(withdrawThemeSubmission(f.db, ctx, { code: created.submission.code }), { code: 'ALREADY_WITHDRAWN' });
  const rows = await listThemeSubmissions(f.db, ctx);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].withdrawn, true);
  assert.equal(f.submissions.length, 1);
  assert.equal(f.withdrawals.length, 1);
});

test('theme-submission migration scopes rows by tenant and grants runtime insert/read only', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../migrations/0035_org_web_theme_submissions.up.sql'), 'utf8');
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /howdi_org\.ctx_scope\(\) = 'tenant' AND tenant_id = howdi_org\.ctx_tenant\(\)/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE howdi_org\.howdi_org_web_theme_submissions, howdi_org\.howdi_org_web_theme_withdrawals TO howdi_app/);
  assert.match(sql, /REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE .* FROM howdi_app/);
  assert.match(sql, /FOREIGN KEY \(tenant_id, series_code, supersedes_code\)/);
  assert.match(sql, /FOREIGN KEY \(tenant_id, series_code, submission_code\)/);
});
