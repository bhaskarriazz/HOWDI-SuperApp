'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PERSONAS, RULES } = require('../onboarding-personas.cjs');
const { PERSONA_CATALOGUE, addPersona } = require('../identity-core.cjs');

test('Professional is an addable profile persona with no automatic role grant', async () => {
  assert.ok(PERSONAS.includes('PROFESSIONAL'));
  assert.deepEqual(RULES.PROFESSIONAL, { status: 'PROFILE_CREATED', grants: null });
  assert.equal(PERSONA_CATALOGUE.PROFESSIONAL.flow, 'professional_profile');
  assert.match(PERSONA_CATALOGUE.PROFESSIONAL.capability, /profile only/i);
  assert.equal(PERSONA_CATALOGUE.PROFESSIONAL.next, '/api/connect/profile/me');

  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/INSERT INTO user_personas/.test(sql)) return { rows: [{ id: 7 }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const result = await addPersona({ connect: async () => client }, 42, 'PROFESSIONAL', 'user:****0042');
  assert.equal(result.added, true);
  assert.equal(result.persona_status, 'PROFILE_CREATED');
  assert.equal(result.next, '/api/connect/profile/me');
  assert.equal(calls.some((c) => /INSERT INTO user_roles/.test(c.sql)), false, 'profile selection must not grant a platform role');
  assert.equal(calls.find((c) => /INSERT INTO user_personas/.test(c.sql)).params[2], 'PROFILE_CREATED');
  const audit = calls.find((c) => /INSERT INTO identity_audit/.test(c.sql));
  assert.equal(audit.params[1], 'PERSONA_ADDED');
  assert.deepEqual(JSON.parse(audit.params[3]), { persona: 'PROFESSIONAL', persona_status: 'PROFILE_CREATED' });
  assert.equal(calls.at(-1).sql, 'COMMIT');
});

test('professional verification submission is session-bound and returns no internal row identifiers', () => {
  const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('if(req.method==="POST"&&pathname==="/api/connect/profile-verification"){');
  assert.notEqual(start, -1);
  const end = source.indexOf('\n            if(req.method===', start + 30);
  assert.notEqual(end, -1);
  const route = source.slice(start, end);
  assert.match(route, /getSessionUserFromRequest\(req\)/);
  assert.match(route, /if\(!sessionUser\).*?401/s);
  assert.match(route, /uid=Number\(sessionUser\.id\)/);
  assert.doesNotMatch(route, /Number\(body\.userId\)/, 'caller-supplied user IDs must not select the target');
  assert.match(route, /RETURNING verification_type,status,created_at/);
  assert.doesNotMatch(route, /RETURNING \*/);
  assert.match(route, /verification:\{type:row\.verification_type,status:row\.status,created_at:row\.created_at\}/);
});
