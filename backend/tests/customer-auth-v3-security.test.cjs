'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createCustomerAuthRoutes } = require('../customer-auth-routes.cjs');
const { base64url } = require('../customer-auth-providers.cjs');

const clientId = 'founder-v3-test.apps.googleusercontent.com';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'founder-v3-kid', alg: 'RS256', use: 'sig' };
function sign(payload) {
  const head = base64url(JSON.stringify({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const input = `${head}.${body}`;
  const signer = crypto.createSign('RSA-SHA256'); signer.update(input);
  return `${input}.${signer.sign(privateKey).toString('base64url')}`;
}

async function callbackFor({ pool, email = 'google.person@example.test', mappedUser = null, existingUser = null,
  cookieMode = 'valid', acceptHeader = 'application/json', startAccept = 'text/html' } = {}) {
  const responses = []; const poolCalls = []; const browserResponses = [];
  let sessionCalls = 0; let nonce = ''; let state = ''; let cookie = '';
  const fakePool = pool || { query: async (sql, params) => {
    poolCalls.push({ sql: String(sql), params });
    if (String(sql).includes('to_regclass')) return { rows: [{ relation: 'customer_auth_identities' }] };
    if (String(sql).includes('FROM customer_auth_identities')) return { rows: mappedUser ? [mappedUser] : [] };
    if (String(sql).includes('FROM users u')) return { rows: existingUser ? [existingUser] : [] };
    if (String(sql).includes('FROM users WHERE LOWER(email)')) return { rows: existingUser ? [existingUser] : [] };
    throw new Error('Unexpected pool query in test');
  } };
  const handler = createCustomerAuthRoutes({
    pool: fakePool,
    sendJSON: (_res, statusCode, body) => responses.push({ statusCode, body }),
    getBody: async () => ({}),
    createUserSession: async id => { sessionCalls++; return { token: `session-${id}` }; },
    logSecurityEvent: async () => {},
    config: { NODE_ENV: 'production', HOWDI_GOOGLE_OAUTH_CLIENT_ID: clientId,
      HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: 'test-secret',
      HOWDI_GOOGLE_OAUTH_REDIRECT_URI: 'https://beta.howdi.in/api/auth/google/callback' },
    jwks: { keys: [jwk] },
    tokenExchangeAdapter: async () => ({ id_token: sign({
      iss: 'https://accounts.google.com', aud: clientId, sub: 'google-subject-verified-17',
      email, name: 'Google Person', email_verified: true, nonce, exp: Math.floor(Date.now() / 1000) + 600,
    }) }),
  });
  await handler({ method: 'GET', url: '/api/auth/google/start', headers: { accept: startAccept } }, {
    writeHead: (_status, headers) => {
      const authUrl = new URL(headers.Location, 'https://beta.howdi.in');
      state = authUrl.searchParams.get('state'); nonce = authUrl.searchParams.get('nonce');
      cookie = String(headers['Set-Cookie'] || '').split(';')[0];
    }, end() {},
  }, '/api/auth/google/start');
  if (!state) return { response: responses.at(-1), browserResponse: browserResponses.at(-1), poolCalls, sessionCalls };
  const presentedCookie = cookieMode === 'missing' ? '' : cookieMode === 'mismatch' ? 'howdi_google_txn=wrong' : cookie;
  await handler({ method: 'GET', url: `/api/auth/google/callback?state=${state}&code=one-time-code`,
    headers: { accept: acceptHeader, ...(presentedCookie ? { cookie: presentedCookie } : {}) } },
  { setHeader() {}, writeHead(status, headers) { browserResponses.push({ status, headers, body: '' }); },
    end(body) { if (browserResponses.length) browserResponses.at(-1).body = String(body || ''); } }, '/api/auth/google/callback');
  return { response: responses.at(-1), browserResponse: browserResponses.at(-1), poolCalls, sessionCalls };
}

test('Google callback requires the same browser-bound HttpOnly transaction cookie', async () => {
  for (const cookieMode of ['missing', 'mismatch']) {
    const result = await callbackFor({ cookieMode });
    assert.equal(result.response.statusCode, 400);
    assert.equal(result.response.body.code, 'GOOGLE_OAUTH_INVALID');
    assert.equal(result.poolCalls.filter((call) => call.sql.includes('FROM customer_auth_identities')).length, 0);
    assert.equal(result.sessionCalls, 0);
  }
});

test('Google login fails closed when provider-subject storage is not installed', async () => {
  const result = await callbackFor({ pool: { query: async sql => {
    if (String(sql).includes('to_regclass')) return { rows: [{ relation: null }] };
    throw new Error('unexpected query after missing schema');
  } }, startAccept: 'application/json' });
  assert.equal(result.response.statusCode, 503);
  assert.equal(result.response.body.code, 'GOOGLE_IDENTITY_STORAGE_UNAVAILABLE');
  assert.equal(result.sessionCalls, 0);
});

test('Google never silently links an existing HOWDI customer by matching email', async () => {
  const result = await callbackFor({ existingUser: {
    id: 77, full_name: 'Existing Customer', email: 'google.person@example.test', is_active: true,
    account_status: 'ACTIVE', account_type_id: 1, account_type_code: 'CUSTOMER', role: 'customer',
  } });
  assert.equal(result.response.statusCode, 409);
  assert.equal(result.response.body.code, 'GOOGLE_ACCOUNT_LINK_REQUIRED');
  assert.equal(result.sessionCalls, 0);
});

test('Google provider identity linked to a non-Customer account is denied', async () => {
  const result = await callbackFor({ mappedUser: {
    id: 9, full_name: 'Staff Account', email: 'staff@example.test', is_active: true,
    account_status: 'ACTIVE', account_type_id: 9, account_type_code: 'ADMIN', role: 'admin',
  } });
  assert.equal(result.response.statusCode, 403);
  assert.equal(result.response.body.code, 'CUSTOMER_ACCOUNT_REQUIRED');
  assert.equal(result.sessionCalls, 0);
});

test('new Google Customer account creation stores verified subject and issues native HOWDI session', async () => {
  const statements = [];
  const fakeClient = { query: async (sql, params = []) => {
    const text = String(sql); statements.push({ text, params });
    if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') return { rows: [] };
    if (text.includes("account_types WHERE code = 'CUSTOMER'")) return { rows: [{ id: 1 }] };
    if (text.includes('SELECT id FROM users WHERE howdi_id')) return { rows: [] };
    if (text.includes('INSERT INTO customer_auth_identities')) return { rows: [{ user_id: 517 }] };
    if (text.includes('INSERT INTO users')) return { rows: [{ id: 517, full_name: 'Google Person', email: 'google.person@example.test', phone: null, howdi_id: 'HOWDI-CUS-TEST', identity_uuid: 'not-public', account_type_id: 1, account_status: 'ACTIVE', role: 'customer', is_active: true }] };
    if (text.includes('INSERT INTO identity_master')) return { rows: [{ id: 77 }] };
    return { rows: [] };
  }, release() {} };
  const fakePool = { query: async sql => {
    if (String(sql).includes('to_regclass')) return { rows: [{ relation: 'customer_auth_identities' }] };
    if (String(sql).includes('FROM customer_auth_identities')) return { rows: [] };
    if (String(sql).includes('FROM users u')) return { rows: [] };
    if (String(sql).includes('FROM users WHERE LOWER(email)')) return { rows: [] };
    throw new Error('Unexpected account creation preflight query');
  }, connect: async () => fakeClient };
  const result = await callbackFor({ pool: fakePool });
  assert.equal(result.response.statusCode, 200);
  assert.equal(result.response.body.status, 'success');
  assert.equal(result.response.body.user.role, 'customer');
  assert.equal(result.response.body.token, 'session-517');
  const link = statements.find(row => row.text.includes('INSERT INTO customer_auth_identities'));
  assert.ok(link);
  assert.deepEqual(link.params, [517, 'google', 'https://accounts.google.com', 'google-subject-verified-17']);
  assert.equal(JSON.stringify(result.response.body.user).includes('identity_uuid'), false);
});

test('new Google Customer browser login continues into the approved Pillar Selection screen', async () => {
  const statements = [];
  const fakeClient = { query: async (sql) => {
    const text = String(sql); statements.push(text);
    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(text)) return { rows: [] };
    if (text.includes("account_types WHERE code = 'CUSTOMER'")) return { rows: [{ id: 1 }] };
    if (text.includes('SELECT id FROM users WHERE howdi_id')) return { rows: [] };
    if (text.includes('INSERT INTO customer_auth_identities')) return { rows: [{ user_id: 517 }] };
    if (text.includes('INSERT INTO users')) return { rows: [{ id: 517, full_name: 'Google Person', email: 'google.person@example.test', phone: null, howdi_id: 'HOWDI-CUS-TEST', identity_uuid: 'private', account_type_id: 1, account_status: 'ACTIVE', role: 'customer', is_active: true }] };
    if (text.includes('INSERT INTO identity_master')) return { rows: [{ id: 77 }] };
    return { rows: [] };
  }, release() {} };
  const fakePool = { query: async sql => {
    if (String(sql).includes('to_regclass')) return { rows: [{ relation: 'customer_auth_identities' }] };
    if (String(sql).includes('FROM customer_auth_identities')) return { rows: [] };
    if (String(sql).includes('FROM users u')) return { rows: [] };
    if (String(sql).includes('FROM users WHERE LOWER(email)')) return { rows: [] };
    throw new Error('Unexpected account creation preflight query');
  }, connect: async () => fakeClient };
  const result = await callbackFor({ pool: fakePool, acceptHeader: 'text/html' });
  assert.equal(result.browserResponse.status, 200);
  assert.ok(result.browserResponse.body.includes('window.location.replace("/onboarding/pillars")'));
  assert.ok(statements.some(sql => sql.includes('INSERT INTO customer_auth_identities')));
  assert.equal(result.sessionCalls, 1);
});

test('new Google account creation fails closed if the active Customer account type is missing', async () => {
  const statements = [];
  const fakeClient = { query: async sql => {
    const text = String(sql); statements.push(text);
    if (['BEGIN', 'ROLLBACK'].includes(text)) return { rows: [] };
    if (text.includes("account_types WHERE code = 'CUSTOMER'")) return { rows: [] };
    throw new Error(`Unexpected query after missing Customer type: ${text}`);
  }, release() {} };
  const fakePool = {
    query: async sql => {
      if (String(sql).includes('to_regclass')) return { rows: [{ relation: 'customer_auth_identities' }] };
      if (String(sql).includes('FROM customer_auth_identities')) return { rows: [] };
      if (String(sql).includes('FROM users u')) return { rows: [] };
      if (String(sql).includes('FROM users WHERE LOWER(email)')) return { rows: [] };
      throw new Error('Unexpected Customer type preflight query');
    },
    connect: async () => fakeClient,
  };
  const result = await callbackFor({ pool: fakePool });
  assert.equal(result.response.statusCode, 503);
  assert.equal(result.response.body.code, 'CUSTOMER_ACCOUNT_TYPE_UNAVAILABLE');
  assert.ok(statements.includes('ROLLBACK'));
  assert.equal(statements.some(sql => sql.includes('INSERT INTO users')), false);
  assert.equal(result.sessionCalls, 0);
});
