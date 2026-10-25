'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolveActiveAffiliation } = require('../professional-affiliation.cjs');

function orgPoolWith(rows, { fail = false } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (fail && /SELECT t\.display_name/.test(sql)) throw new Error('synthetic org database failure');
      if (/SELECT t\.display_name/.test(sql)) return { rows };
      return { rows: [] };
    },
    release() {},
  };
  return { pool: { connect: async () => client }, calls };
}

test('unverified organization claims fail closed, while active membership uses the tenant canonical name', async () => {
  assert.deepEqual(await resolveActiveAffiliation(null, 42, 'Example College'), {
    ok: false, status: 503, code: 'ORGANISATION_MEMBERSHIP_UNAVAILABLE',
  });
  assert.deepEqual(await resolveActiveAffiliation(null, 42, ''), { ok: true, organizationName: '' });

  const absent = orgPoolWith([]);
  assert.deepEqual(await resolveActiveAffiliation(absent.pool, 42, 'Forged Institute'), {
    ok: false, status: 403, code: 'ORGANISATION_AFFILIATION_REQUIRES_MEMBERSHIP',
  });
  const membershipQuery = absent.calls.find((c) => /SELECT t\.display_name/.test(c.sql));
  assert.deepEqual(membershipQuery.params, [42, 'Forged Institute']);
  assert.ok(absent.calls.some((c) => /set_config\('howdi_org\.scope'/.test(c.sql)), 'membership is queried within the Organisation OS user scope');
  assert.match(membershipQuery.sql, /m\.status='active'/);
  assert.match(membershipQuery.sql, /t\.status='active'/);

  const active = orgPoolWith([{ display_name: 'Example College Ltd' }]);
  assert.deepEqual(await resolveActiveAffiliation(active.pool, 42, 'example college ltd'), {
    ok: true, organizationName: 'Example College Ltd',
  });
});

test('organization membership lookup failure does not permit an unverifiable claim', async () => {
  const db = orgPoolWith([], { fail: true });
  assert.deepEqual(await resolveActiveAffiliation(db.pool, 42, 'Example College'), {
    ok: false, status: 503, code: 'ORGANISATION_MEMBERSHIP_UNAVAILABLE',
  });
});

test('Connect profile write checks membership before storing the canonical tenant name', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = source.indexOf('if(req.method==="PUT"&&/^\\/api\\/connect\\/profile');
  const end = source.indexOf('if(req.method==="POST"&&pathname==="/api/connect/communities")', start);
  assert.ok(start >= 0 && end > start, 'profile update handler exists');
  const route = source.slice(start, end);
  assert.ok(route.indexOf('resolveActiveAffiliation(orgPool,userId') < route.indexOf('INSERT INTO howdi_connect_profiles'), 'membership gate runs before profile write');
  assert.match(route, /professionalCategory,clean\(body\.professionTitle\|\|""\)\.slice\(0,160\),affiliation\.organizationName/);
});
