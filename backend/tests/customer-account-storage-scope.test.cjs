'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');
const { createCustomerAccountStorageScope } = require('../customer-account-storage-scope.cjs');
const { createPrivateSocialHistory } = require('../private-social-history.cjs');
const sr04 = require('../security-sr04.cjs');
const { mayAct } = require('../account-status.cjs');

const server = readFileSync(join(__dirname, '../server.js'), 'utf8');
const PATH = '/api/me/identity/storage-scope';
const ACCOUNT_A = '9007199254740992';
const ACCOUNT_B = '9007199254740993';
const secret = randomBytes(32).toString('base64url');

function sendJSON(res, status, body) {
  Object.assign(res, { status, body });
}

async function request(app, { method = 'GET', token, path = PATH, headers = {} } = {}) {
  const req = { method, headers: { ...headers, ...(token ? { authorization: 'Bearer ' + token } : {}) } };
  const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
  const handled = await app.handle(req, res, new URL(path, 'http://local'));
  return { handled, ...res };
}

function sessionFixture({ mode = 'hash_only' } = {}) {
  const start = server.indexOf('    async function getSessionUserFromRequest(req, { readOnly = false } = {}) {');
  const end = server.indexOf('\n    // ===', start);
  assert.ok(start > 0 && end > start);
  const tokens = new Map();
  const statements = [];
  const pool = {
    async query(sql, params) {
      statements.push({ sql, params });
      if (sql.startsWith('UPDATE ')) return { rows: [] };
      assert.match(sql, /s\.is_active=TRUE\s+AND s\.expires_at > NOW\(\)\s+AND u\.is_active IS TRUE/);
      for (const [token, entry] of tokens) {
        if (!entry.sessionActive || entry.expired || !mayAct(entry.user)) continue;
        const hash = sr04.hashSessionToken(token);
        const matches = sql.includes('s.session_token=$1')
          ? params[0] === token && (!entry.hash || entry.hash === params[1])
          : entry.hash && params[0] === hash && params[0] === entry.hash;
        if (matches) {
          return { rows: [{ ...entry.user, sr04_session_id: entry.sessionId, sr04_needs_hash: !entry.hash }] };
        }
      }
      return { rows: [] };
    },
  };
  const getSessionUserFromRequest = runInNewContext(server.slice(start, end) + '\ngetSessionUserFromRequest', {
    pool, sr04: { ...sr04, sessionTokenMode: () => mode }, sr01: { accountMayAct: mayAct },
  });
  const makeApp = (key = secret) => createCustomerAccountStorageScope({
    sendJSON, secret: key, getSessionUserFromRequest: (req) => getSessionUserFromRequest(req, { readOnly: true }),
  });
  const issue = (id, { legacy = false, expired = false, accountStatus = 'ACTIVE' } = {}) => {
    const token = randomBytes(32).toString('hex');
    tokens.set(token, {
      user: { id, public_username: 'before_rename', is_active: true, account_status: accountStatus },
      sessionActive: true, expired, sessionId: randomBytes(16).toString('hex'),
      hash: legacy ? null : sr04.hashSessionToken(token),
    });
    return token;
  };
  return { makeApp, issue, tokens, statements, getSessionUserFromRequest };
}

test('scope is stable across reauthentication and handle changes; adjacent bigint accounts stay distinct', async () => {
  const fixture = sessionFixture();
  const app = fixture.makeApp();
  const a = fixture.issue(ACCOUNT_A);
  const b = fixture.issue(ACCOUNT_B);
  const first = await request(app, { token: a });
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body).sort(), ['status', 'storage_scope']);
  assert.match(first.body.storage_scope, /^hs1\.[A-Za-z0-9_-]{43}$/);
  assert.equal(first.headers['Cache-Control'], 'private, no-store');
  assert.equal(first.headers.Vary, 'Authorization');
  fixture.tokens.get(a).sessionActive = false;
  const newSession = fixture.issue(ACCOUNT_A);
  fixture.tokens.get(newSession).user.public_username = 'after_rename';
  assert.deepEqual((await request(fixture.makeApp(), { token: newSession })).body, first.body);
  assert.notEqual((await request(app, { token: b })).body.storage_scope, first.body.storage_scope);
  assert.notEqual((await request(fixture.makeApp(randomBytes(32).toString('base64url')), { token: newSession })).body.storage_scope, first.body.storage_scope);
  assert.deepEqual((await request(app, { token: a })).body, { status: 'error', code: 'SIGN_IN_REQUIRED' });
  assert.ok(fixture.statements.every(({ sql }) => !sql.startsWith('UPDATE ')));
});

test('guests, expired and suspended accounts, request identity selectors and wrong methods get no scope', async () => {
  const fixture = sessionFixture();
  const app = fixture.makeApp();
  assert.equal((await request(app, { headers: { 'x-howdi-admin-token': 'fixture-only' } })).status, 401);
  assert.equal((await request(app, { token: fixture.issue(ACCOUNT_A, { expired: true }) })).status, 401);
  assert.equal((await request(app, { token: fixture.issue(ACCOUNT_A, { accountStatus: 'SUSPENDED' }) })).status, 401);
  const token = fixture.issue(ACCOUNT_A);
  const reads = fixture.statements.length;
  assert.equal((await request(app, { token, path: PATH + '?user_id=9' })).status, 400);
  assert.equal((await request(app, { token, method: 'POST' })).status, 405);
  assert.equal((await request(app, { token, path: PATH + '/other' })).handled, false);
  assert.equal(fixture.statements.length, reads);
});

test('missing or invalid keys and native lookup failures fail closed without leaking details', async () => {
  const fixture = sessionFixture();
  const token = fixture.issue(ACCOUNT_A);
  for (const key of [null, '', 'a'.repeat(43), randomBytes(31).toString('base64url')]) {
    const response = await request(fixture.makeApp(key), { token });
    assert.deepEqual(response.body, { status: 'error', code: 'ACCOUNT_STORAGE_SCOPE_UNAVAILABLE' });
    assert.equal(response.status, 503);
  }
  const app = createCustomerAccountStorageScope({ secret, sendJSON, async getSessionUserFromRequest() {
    throw Error('protected database detail');
  } });
  const failed = await request(app, { token });
  assert.equal(failed.status, 503);
  assert.doesNotMatch(JSON.stringify(failed.body), /protected database detail/);
});

test('the private-read resolver preserves approved compatibility reads and leaves existing callers unchanged', async () => {
  const fixture = sessionFixture({ mode: 'compat' });
  const token = fixture.issue(ACCOUNT_A, { legacy: true });
  assert.equal((await request(fixture.makeApp(), { token })).status, 200);
  assert.equal(fixture.statements.length, 2);
  assert.ok(fixture.statements.every(({ sql }) => !sql.startsWith('UPDATE ')));
  await fixture.getSessionUserFromRequest({ headers: { authorization: 'Bearer ' + token } });
  assert.equal(fixture.statements.filter(({ sql }) => sql.startsWith('UPDATE ')).length, 2);
});

test('serving dispatch shares the native read-only resolver and holds history before the request URL logger', async () => {
  assert.match(server, /const readCustomerSession = \(req\) => getSessionUserFromRequest\(req, \{ readOnly: true \}\)/);
  assert.match(server, /createCustomerAccountStorageScope\(\{\s*getSessionUserFromRequest: readCustomerSession, sendJSON, secret: process.env.HOWDI_CUSTOMER_STORAGE_SCOPE_KEY/);
  assert.match(server, /createPrivateSocialHistory\(\{\s*pool, getSessionUserFromRequest: readCustomerSession, sendJSON, connectPostVisibleSql,\s*cursorKey: process.env.HOWDI_HOME_CURSOR_KEY,\s*\/\/[^\n]+\n\s*enabled: \(\) => false,/);
  const logger = server.search(/console\.log\([^\n]+req\.url\}/);
  for (const name of ['customerAccountStorageScope', 'privateSocialHistory']) {
    const route = server.indexOf('if (await ' + name + '.handle(req, res, url)) return;');
    assert.ok(route > 0 && logger > route);
  }
  const held = createPrivateSocialHistory({
    sendJSON, cursorKey: 'synthetic-test-key-32-characters-long',
    connectPostVisibleSql: () => 'TRUE',
    getSessionUserFromRequest() { assert.fail('session resolver called while held'); },
  });
  const response = await request(held, { path: '/api/v8/me/social-activity' });
  assert.equal(response.status, 503);
});
