'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const { writeGoogleBrowserCallback } = require('../customer-auth-routes.cjs');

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
