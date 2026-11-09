// node --test apps/customer/src/v8/zen/site-studio/themeSubmissionApi.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './themeSubmissionApi.mjs';

const good = () => ({ name: ' Market Day ', category: 'RETAIL', summary: 'A bright storefront look for weekly markets.', licenseBasis: 'original', rightsHolder: '', sourceReference: '', rightsDeclaration: true });
const row = (o = {}) => ({ code: 'THM-0123456789ABCDEF0123', series: 'THM-0123456789ABCDEF0123', revision: 1, name: 'Market Day', category: 'RETAIL', summary: 'A bright storefront look for weekly markets.',
  rights: { basis: 'original', holder: null, source_reference: null, declared_by_submitter: true, verified_by_howdi: false }, review_state: 'pending_review', price_paise: 0, payment: 'not_available', withdrawn: false, created_at: '2026-11-09T05:00:00.000Z', ...o });

test('a complete original submission has no field errors', () => { assert.deepEqual(T.validateThemeForm(good()), {}); });

test('each backend rule is caught before sending', () => {
  assert.ok(T.validateThemeForm({ ...good(), name: '   ' }).name);
  assert.ok(T.validateThemeForm({ ...good(), name: 'x'.repeat(81) }).name);
  assert.ok(T.validateThemeForm({ ...good(), name: 'a<b' }).name);
  assert.ok(T.validateThemeForm({ ...good(), category: 'GAMES' }).category);
  assert.ok(T.validateThemeForm({ ...good(), summary: 'too short' }).summary);
  assert.ok(T.validateThemeForm({ ...good(), summary: 'x'.repeat(1001) }).summary);
  assert.ok(T.validateThemeForm({ ...good(), summary: 'line one is long enough\nline two' }).summary, 'control characters (new lines) are refused by studioText');
  assert.ok(T.validateThemeForm({ ...good(), licenseBasis: 'mine' }).licenseBasis);
  assert.ok(T.validateThemeForm({ ...good(), licenseBasis: 'constructor' }).licenseBasis, 'prototype names are not a licence choice');
  assert.ok(T.validateThemeForm({ ...good(), rightsDeclaration: 'yes' }).rightsDeclaration, 'only the boolean true counts');
  assert.ok(T.validateThemeForm({ ...good(), rightsHolder: 'x'.repeat(121) }).rightsHolder);
  assert.ok(T.validateThemeForm({ ...good(), sourceReference: 'x'.repeat(301) }).sourceReference);
});

test('a licensed submission needs the holder and an https source', () => {
  const e = T.validateThemeForm({ ...good(), licenseBasis: 'licensed' });
  assert.ok(e.rightsHolder); assert.ok(e.sourceReference);
  assert.deepEqual(T.validateThemeForm({ ...good(), licenseBasis: 'licensed', rightsHolder: 'Studio Nila', sourceReference: 'https://example.org/licence' }), {});
});

test('source reference must be https, with a real host and no credentials', () => {
  for (const bad of ['http://example.org/x', 'ftp://example.org', 'example.org/licence', 'https://localhost/x', 'https://a.localhost/x', 'https://user:pw@example.org/x', 'javascript:alert(1)'])
    assert.equal(T.isHttpsReference(bad), false, bad);
  assert.equal(T.isHttpsReference('https://example.org/licence?id=1'), true);
});

test('the wire body carries only the allowed fields, trimmed, and omits empty optional ones', () => {
  const w = T.toWireSubmission({ ...good(), extra: 'x', userId: 9, tenantId: 3 }, { requestKey: 'studio-abc-12345678' });
  assert.deepEqual(Object.keys(w).sort(), ['category', 'licenseBasis', 'name', 'requestKey', 'rightsDeclaration', 'summary']);
  assert.equal(w.name, 'Market Day');
  const r = T.toWireSubmission({ ...good(), licenseBasis: 'licensed', rightsHolder: ' Studio Nila ', sourceReference: ' https://example.org/l ' }, { requestKey: 'k-12345678', code: 'THM-0123456789ABCDEF0123' });
  assert.equal(r.code, 'THM-0123456789ABCDEF0123'); assert.equal(r.rightsHolder, 'Studio Nila'); assert.equal(r.sourceReference, 'https://example.org/l');
});

test('rightsDeclaration is sent as a strict boolean, never a truthy string', () => {
  assert.equal(T.toWireSubmission({ ...good(), rightsDeclaration: 'true' }, { requestKey: 'k-12345678' }).rightsDeclaration, false);
});

test('a retry of the same details reuses the request key; changed details get a new one', () => {
  let n = 0; const make = () => `studio-key-${String(++n).padStart(8, '0')}`;
  const fp1 = T.submissionFingerprint(good());
  const first = T.requestKeyFor(null, fp1, make);
  assert.equal(T.requestKeyFor(first, T.submissionFingerprint({ ...good() }), make), first, 'same details, same key');
  const changed = T.requestKeyFor(first, T.submissionFingerprint({ ...good(), name: 'Market Night' }), make);
  assert.notEqual(changed.key, first.key);
  assert.notEqual(T.submissionFingerprint(good()), T.submissionFingerprint(good(), 'THM-0123456789ABCDEF0123'), 'a revision is a different request from a new submission');
  assert.match(first.key, /^[A-Za-z0-9._:-]{8,80}$/);
});

test('request keys made for real match the backend pattern', async () => {
  const { newRequestKey } = await import('./siteStudioApi.mjs');
  for (let i = 0; i < 50; i += 1) assert.match(newRequestKey(), /^[A-Za-z0-9._:-]{8,80}$/);
});

test('a server record is parsed; a malformed one is dropped, not shown', () => {
  const s = T.parseSubmission(row());
  assert.equal(s.code, 'THM-0123456789ABCDEF0123'); assert.equal(s.basis, 'original'); assert.equal(s.verified, false); assert.equal(s.free, true); assert.equal(s.reviewState, 'pending_review');
  assert.equal(T.parseSubmission(row({ code: 'THM-xyz' })), null);
  assert.equal(T.parseSubmission(row({ revision: 0 })), null);
  assert.equal(T.parseSubmission(row({ category: 'GAMES' })), null);
  assert.equal(T.parseSubmission(null), null);
  assert.equal(T.parseSubmission(row({ price_paise: 4900 })).free, false, 'a priced record is never described as free');
});

test('revisions are grouped by series with the latest first and withdrawal carried', () => {
  const a1 = row(), a2 = row({ code: 'THM-AAAAAAAAAAAAAAAAAAAA', revision: 2, name: 'Market Day 2', created_at: '2026-11-09T06:00:00.000Z' });
  const b1 = row({ code: 'THM-BBBBBBBBBBBBBBBBBBBB', series: 'THM-BBBBBBBBBBBBBBBBBBBB', name: 'Farm Gate', category: 'FARM', withdrawn: true, created_at: '2026-11-08T05:00:00.000Z' });
  const g = T.groupSeries([a2, b1, a1, { junk: true }]);
  assert.equal(g.length, 2);
  assert.equal(g[0].latest.name, 'Market Day 2'); assert.equal(g[0].revisions, 2); assert.equal(g[0].withdrawn, false);
  assert.equal(g[1].withdrawn, true); assert.equal(T.stateLabel(g[1]), 'Withdrawn'); assert.equal(T.stateLabel(g[0]), 'Waiting for review');
  assert.deepEqual(T.groupSeries(undefined), []);
});

test('revising pre-fills the details but never the rights declaration', () => {
  const f = T.formFromSubmission(T.parseSubmission(row({ rights: { basis: 'licensed', holder: 'Studio Nila', source_reference: 'https://example.org/l', verified_by_howdi: false } })));
  assert.equal(f.rightsDeclaration, false); assert.equal(f.licenseBasis, 'licensed'); assert.equal(f.rightsHolder, 'Studio Nila');
});

test('errors are told in plain words; a missing route is an honest unavailable, not a success', () => {
  assert.match(T.themeMessageFor({ status: 403, code: 'NOT_ALLOWED' }), /cannot submit or change themes/);
  assert.match(T.themeMessageFor({ status: 403, code: 'NOT_A_MEMBER' }), /not a member/);
  assert.match(T.themeMessageFor({ status: 409, code: 'REVISION_CONFLICT' }), /newer revision/);
  assert.match(T.themeMessageFor({ status: 409, code: 'SUBMISSION_WITHDRAWN' }), /withdrawn/);
  assert.match(T.themeMessageFor({ status: 409, code: 'ALREADY_WITHDRAWN' }), /already been withdrawn/);
  assert.match(T.themeMessageFor({ status: 400, code: 'RIGHTS_DETAILS_REQUIRED' }), /rights holder/);
  assert.match(T.themeMessageFor({ status: 404 }), /not available on this server yet\. Nothing was sent or saved/);
  assert.match(T.themeMessageFor({ status: 401 }), /Sign in again/);
  assert.match(T.themeMessageFor({ offlineBeforeSend: true }), /nothing was sent/);
  assert.match(T.themeMessageFor({ sent: true }), /cannot confirm it/);
  assert.match(T.themeMessageFor({ status: 503 }), /isn't responding/);
  assert.equal(T.notInstalled({ status: 404 }), true); assert.equal(T.notInstalled({ status: 404, code: 'NOT_FOUND' }), false); assert.equal(T.notInstalled({ status: 403 }), false);
  for (const m of [T.themeMessageFor({ status: 500, message: 'pg: relation "howdi_org.web_theme_submissions" does not exist' })]) assert.doesNotMatch(m, /pg:|relation|howdi_org/);
});

test('transport sends the Space header, the documented paths and bodies, and nothing identifying the user', async () => {
  const calls = []; const api = async (path, opts = {}) => { calls.push({ path, opts }); if (opts.method === 'POST' && path.endsWith('/withdraw')) return { space: 'S-A', item: { code: opts.body.code, status: 'withdrawn' } };
    if (opts.method === 'POST') return { space: 'S-A', item: { submission: row(), idempotent: false } }; return { space: 'S-A', rows: [row()] }; };
  assert.equal((await T.apiListSubmissions(api, 'S-A')).length, 1);
  const c = await T.apiCreateSubmission(api, 'S-A', good(), 'studio-key-00000001'); assert.equal(c.submission.name, 'Market Day'); assert.equal(c.idempotent, false);
  await T.apiReviseSubmission(api, 'S-A', 'THM-0123456789ABCDEF0123', good(), 'studio-key-00000002');
  await T.apiWithdrawSubmission(api, 'S-A', 'THM-0123456789ABCDEF0123');
  await T.apiListSubmissionVersions(api, 'S-A', 'THM-0123456789ABCDEF0123');
  assert.deepEqual(calls.map((x) => `${x.opts.method || 'GET'} ${x.path}`), [
    'GET /api/v8/org/web/studio/theme-submissions', 'POST /api/v8/org/web/studio/theme-submissions', 'POST /api/v8/org/web/studio/theme-submissions/revise',
    'POST /api/v8/org/web/studio/theme-submissions/withdraw', 'GET /api/v8/org/web/studio/theme-submission/versions?code=THM-0123456789ABCDEF0123']);
  assert.ok(calls.every((x) => x.opts.headers['X-HOWDI-Space'] === 'S-A'));
  assert.deepEqual(calls[3].opts.body, { code: 'THM-0123456789ABCDEF0123' });
  assert.equal(calls[2].opts.body.code, 'THM-0123456789ABCDEF0123');
  assert.ok(calls.every((x) => !x.opts.body || !('userId' in x.opts.body || 'tenantId' in x.opts.body || 'author' in x.opts.body)));
});
