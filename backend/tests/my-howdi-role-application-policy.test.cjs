'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const policy = require('../my-howdi-role-application-policy.cjs');

const config = {
  CUSTOMER: { label: 'Customer', mode: 'BASE' },
  CREATOR: { label: 'Creator', mode: 'INSTANT' },
  LEARNER: { label: 'Learner', mode: 'INSTANT' },
  VENDOR: { label: 'Vendor', mode: 'ONBOARDING' },
  WORKER: { label: 'Worker', mode: 'ONBOARDING' },
  TEACHER: { label: 'Teacher', mode: 'ONBOARDING' },
};

test('unknown and privileged role names are rejected without an application path', () => {
  for (const role of ['SUPER_ADMIN', 'FINANCE', 'PHARMACIST', 'PHARMACY_OWNER', 'NOT_A_ROLE']) {
    const result = policy.resolveApplicationRequest(role, config);
    assert.equal(result.status, 404, role);
    assert.equal(result.body.code, 'UNKNOWN_ROLE', role);
    assert.equal('application_path' in result.body, false, role);
  }
});

test('Customer remains the permanent base role and cannot be reapplied', () => {
  const result = policy.resolveApplicationRequest('customer', config);
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'BASE_ROLE_NOT_APPLICABLE');
});

test('instant roles are directed to activation, not a fabricated pending application', () => {
  for (const role of ['CREATOR', 'LEARNER']) {
    const result = policy.resolveApplicationRequest(role, config);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'ROLE_ACTIVATION_REQUIRED');
    assert.equal(result.body.next, `/api/my-howdi/roles/${role}/activate`);
  }
});

test('verified onboarding roles route to their domain-owned application contracts', () => {
  for (const [role, expectedPath] of Object.entries(policy.APPLICATION_PATHS)) {
    const result = policy.resolveApplicationRequest(role.toLowerCase(), config);
    assert.equal(result.status, 409, role);
    assert.equal(result.body.code, 'ROLE_APPLICATION_FLOW_REQUIRED', role);
    assert.equal(result.body.application_path, expectedPath, role);
  }
});

test('unmapped role modes remain closed instead of being persisted as pending', () => {
  const result = policy.resolveApplicationRequest('INSTITUTE', { INSTITUTE: { label: 'Institute', mode: 'ONBOARDING' } });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'ROLE_FLOW_UNAVAILABLE');
});

test('mounted Role Center apply route returns the policy before reading body or writing role rows', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf("app.post('/api/my-howdi/roles/:role/apply'");
  const end = source.indexOf('// HOWDI V16.5B — UNIFIED CUSTOMER JOURNEY', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const route = source.slice(start, end);
  assert.match(route, /getSessionUserFromRequest\(req\)/);
  assert.match(route, /resolveApplicationRequest\(code,HOWDI_ROLE_CENTER_CONFIG\)/);
  assert.match(route, /return res\.status\(decision\.status\)\.json\(decision\.body\)/);
  assert.doesNotMatch(route, /getBody\(|INSERT INTO roles|INSERT INTO user_roles|UPDATE user_roles/);
});

test('teacher Role Center status requires both an approved profile and an active role grant', () => {
  const status = policy.teacherRoleCenterStatus;
  assert.equal(status('APPROVED', 'ACTIVE'), 'ACTIVE');
  assert.equal(status('APPROVED', 'PENDING'), 'PENDING', 'approved form without an active grant is not active');
  assert.equal(status('SUBMITTED', 'ACTIVE'), 'PENDING', 'an active grant cannot override an unapproved application');
  assert.equal(status('SUSPENDED', 'ACTIVE'), 'SUSPENDED', 'staff suspension is visible and never presented as active');
  assert.equal(status('REJECTED', 'ACTIVE'), 'REJECTED', 'profile rejection wins over an inconsistent active grant');
  assert.equal(status(null, 'ACTIVE'), 'AVAILABLE', 'a missing teacher profile cannot make a role appear active');
  assert.equal(status('DRAFT', 'PENDING'), 'PENDING');
});

test('teacher Role Center consumes the same conjunctive status policy as its backend guard', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8').replace(/\r\n/g, '\n');
  const gate = fs.readFileSync(path.join(__dirname, '..', 'teacher-gate.cjs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(source, /teacherRoleCenterStatus\(profileStatus,row\.role_status\)/);
  assert.match(gate, /p\.application_status='APPROVED'[\s\S]*?ur\.role_status='ACTIVE'/);
});
