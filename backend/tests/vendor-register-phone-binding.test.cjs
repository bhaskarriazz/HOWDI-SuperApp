const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// PTO-D11 H2 (ported in SR-01 DEP-002 from origin/claude/sec-h2-vendor-register-phone-binding @ feea2ea, plus the SR-01
// account-status case): POST /api/vendor/auth/register is public. It must not create a HOWDI account bound to a
// mobile number nobody has proven they own, because /api/auth/otp/verify signs in whichever account holds
// that phone. Existing account holders who prove their password keep the legacy apply path.
const source = fs.readFileSync(require.resolve('../server.js'), 'utf8').replace(/\r\n/g, '\n');
const between = (start, end) => {
  const a = source.indexOf(start);
  assert.notEqual(a, -1, `missing source marker: ${start}`);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing source marker: ${end}`);
  return source.slice(a, b);
};
const register = between('if(req.method==="POST" && pathname==="/api/vendor/auth/register"){', 'if(req.method==="POST" && pathname==="/api/vendor/auth/login"){');

function harness(existingUser) {
  const queries = [];
  const client = {
    query: async (sql, params) => {
      queries.push(sql);
      if (/FROM users WHERE LOWER\(email\)/.test(sql)) return { rows: existingUser ? [existingUser] : [] };
      if (/FROM vendor_profiles|ur\.role_status FROM user_roles/.test(sql)) return { rows: [] };
      if (/INSERT INTO howdi_vendor_applications/.test(sql)) return { rows: [{ id: 1, application_code: 'HOWDI-VAPP-T', status: 'new' }] };
      if (/SELECT id FROM roles WHERE code='VENDOR'/.test(sql)) return { rows: [{ id: 7 }] };
      return { rows: [] };
    },
    release() {},
  };
  return { queries, client };
}

async function call(body, existingUser) {
  const { queries, client } = harness(existingUser);
  const ctx = {
    req: { method: 'POST' }, res: {}, pathname: '/api/vendor/auth/register',
    getBody: async () => body,
    clean: (v) => (v == null ? '' : String(v).trim()),
    hashPassword: (p) => `h:${p}`,
    pool: { connect: async () => client },
    crypto: { randomBytes: () => Buffer.from('abcd') },
    createUserSession: async () => ({ token: 'session-token' }),
    logSecurityEvent: async () => {},
    sendJSON: (_res, status, payload) => ({ status, payload }),
    sr01: require('../security-sr01.cjs'),sr04: require('../security-sr04.cjs'),sr05: require('../security-sr05.cjs'),
    // SR-02: the handler now verifies through ./security-sr02.cjs and is throttled; the harness keeps its h:<pw> convention.
    sr02: { verifyUserPassword: async (_pool, user, pw) => Boolean(user) && user.password_hash === `h:${pw}` },
    sr02LoginKeys: () => [], sr02ThrottleGate: async () => true, sr02ThrottleSuccess: async () => {}, sr02PasswordLog: () => {},
    console,
  };
  const out = await vm.runInNewContext(`(async () => { ${register} return null; })()`, ctx);
  return { out, queries };
}

const applicant = { ownerName: 'Asha', businessName: 'Asha Crafts', email: 'asha@example.test', phone: '9000000001', password: 'longenough1' };

test('a new email/phone cannot create an account through the public vendor route', async () => {
  const { out, queries } = await call(applicant, null);
  assert.equal(out.status, 403);
  assert.equal(out.payload.code, 'ACCOUNT_REQUIRED');
  assert.equal(out.payload.token, undefined, 'no session is issued');
  assert.ok(!queries.some((q) => /INSERT INTO (users|identity_master|identity_accounts|user_roles|howdi_vendor_applications)/.test(q)), 'nothing is written');
  assert.ok(queries.includes('ROLLBACK'));
});

test('an existing account holder who proves the password can still apply (pending, never active)', async () => {
  const { out, queries } = await call(applicant, { id: 42, email: applicant.email, phone: applicant.phone, password_hash: 'h:longenough1', is_active: true, account_status: 'ACTIVE' });
  assert.equal(out.status, 201);
  assert.equal(out.payload.roleStatus, 'PENDING');
  assert.ok(queries.some((q) => /INSERT INTO howdi_vendor_applications/.test(q)));
  assert.ok(!queries.some((q) => /INSERT INTO users/.test(q)));
});

test('a wrong password for an existing email/phone is refused without writing', async () => {
  const { out, queries } = await call(applicant, { id: 42, email: applicant.email, phone: applicant.phone, password_hash: 'h:other' });
  assert.equal(out.status, 409);
  assert.ok(!queries.some((q) => /INSERT INTO/.test(q)));
});

test('SR-01: a suspended or status-less existing account cannot apply even with the right password (no new session)', async () => {
  for (const u of [{ is_active: false, account_status: 'SUSPENDED' }, { is_active: true, account_status: 'BLOCKED' }, { is_active: true, account_status: null }]) {
    const { out, queries } = await call(applicant, { id: 42, email: applicant.email, phone: applicant.phone, password_hash: 'h:longenough1', ...u });
    assert.equal(out.status, 403, JSON.stringify(u));
    assert.equal(out.payload.code, 'ACCOUNT_NOT_ACTIVE');
    assert.equal(out.payload.token, undefined);
    assert.ok(!queries.some((q) => /INSERT INTO/.test(q)), 'nothing is written');
  }
});

test('SR-01: the account status is not revealed to someone without the password', async () => {
  const { out } = await call(applicant, { id: 42, email: applicant.email, phone: applicant.phone, password_hash: 'h:other', is_active: false, account_status: 'SUSPENDED' });
  assert.equal(out.status, 409, 'wrong password answers the same 409 whatever the account status');
});
