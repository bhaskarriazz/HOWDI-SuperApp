'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const { createCustomerAuthRoutes, writeGoogleBrowserCallback } = require('../customer-auth-routes.cjs');

test('the browser callback uses nonce-scoped script data and preserves the session handoff', () => {
  const response = {
    writeHead(status, headers) { Object.assign(this, { status, headers }); },
    end(html) { this.html = html; },
  };
  const token = 'synthetic-session';
  const user = { full_name: 'A < B\u2028C\u2029D & "E"', public_username: 'member' };
  assert.equal(writeGoogleBrowserCallback(response, { token, user }), true);
  assert.equal(response.status, 200);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.equal(response.headers['Referrer-Policy'], 'no-referrer');
  const script = response.html.match(/<script nonce="([A-Za-z0-9+/=]+)">([\s\S]+)<\/script>/);
  assert.ok(script);
  assert.equal(response.headers['Content-Security-Policy'].includes(`script-src 'nonce-${script[1]}'`), true);
  assert.equal(response.headers['Content-Security-Policy'].includes("'unsafe-inline'"), false);
  assert.doesNotMatch(script[2], /[<\u2028\u2029]/u);

  const storage = new Map();
  let nextPath;
  runInNewContext(script[2], {
    localStorage: { setItem: storage.set.bind(storage) },
    window: { location: { replace: (path) => { nextPath = path; } } },
  });
  assert.equal(storage.get('howdiSessionToken'), token);
  assert.deepEqual(JSON.parse(storage.get('howdiUser')), user);
  assert.equal(nextPath, '/');
});

test('Google callback requires the initiating browser and redacts unexpected provider errors', async (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  let exchanges = 0;
  const handler = createCustomerAuthRoutes({
    config: {
      NODE_ENV: 'test',
      HOWDI_GOOGLE_OAUTH_CLIENT_ID: 'test.apps.googleusercontent.com',
      HOWDI_GOOGLE_OAUTH_CLIENT_SECRET: 'synthetic-credential',
    },
    sendJSON: (res, status, body) => Object.assign(res, { status, body }),
    tokenExchangeAdapter: async () => {
      exchanges++;
      throw new Error('synthetic private provider detail');
    },
  });
  const start = { writeHead(_status, headers) { this.headers = headers; }, end() {} };
  await handler({ method: 'GET', headers: {} }, start, '/api/auth/google/start');
  const state = new URL(start.headers.Location).searchParams.get('state');
  const cookie = start.headers['Set-Cookie'].split(';', 1)[0];
  assert.match(cookie, /^__Host-howdi-oauth=[a-f0-9]{64}$/);
  const callback = '/api/auth/google/callback';
  const request = { method: 'GET', url: `${callback}?state=${state}&code=synthetic-code` };

  const missingBrowser = {};
  await handler({ ...request, headers: { accept: 'application/json' } }, missingBrowser, callback);
  assert.equal(missingBrowser.status, 400);
  assert.equal(exchanges, 0);

  const otherBrowser = {};
  const differentCookie = cookie.slice(0, -1) + (cookie.endsWith('0') ? '1' : '0');
  await handler({ ...request, headers: { accept: 'application/json', cookie: differentCookie } }, otherBrowser, callback);
  assert.equal(otherBrowser.status, 400);
  assert.equal(exchanges, 0);

  const matchingBrowser = {};
  const boundRequest = { ...request, headers: { accept: 'application/json', cookie } };
  await handler(boundRequest, matchingBrowser, callback);
  assert.equal(matchingBrowser.status, 500);
  assert.equal(matchingBrowser.body.code, 'GOOGLE_AUTH_FAILED');
  assert.doesNotMatch(JSON.stringify(matchingBrowser.body), /private provider detail/);
  assert.equal(exchanges, 1);
  assert.deepEqual(errors.mock.calls.map(({ arguments: args }) => args), [['Google callback failed']]);

  const retry = {};
  await handler(boundRequest, retry, callback);
  assert.equal(retry.status, 400);
  assert.equal(exchanges, 1);
});
