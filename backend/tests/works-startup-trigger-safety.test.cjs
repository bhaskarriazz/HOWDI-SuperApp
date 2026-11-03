'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

function worksInitializerSource() {
  const start = serverSource.indexOf('async function initializeWorksLiveTables()');
  assert.notEqual(start, -1, 'Works initializer must remain present');
  const tail = serverSource.slice(start);
  const nextFunction = tail.search(/\n\s{4,}async function\s+/);
  return nextFunction === -1 ? tail : tail.slice(0, nextFunction);
}

test('startup no longer invokes broad Works trigger cleanup', () => {
  assert.doesNotMatch(serverSource, /cleanupStaleWorksTriggers/);
  assert.doesNotMatch(serverSource, /Removing stale HOWDI Works trigger/);
});

test('Works initializer does not enumerate or delete triggers and rules', () => {
  const source = worksInitializerSource();
  assert.doesNotMatch(source, /\bpg_trigger\b|\bpg_rewrite\b/i);
  assert.doesNotMatch(source, /\bDROP\s+(?:TRIGGER|RULE)\b/i);
});

test('custom, security and user-defined Works catalog objects have no startup deletion path', () => {
  const source = worksInitializerSource();
  const fixtures = [
    { table: 'works_work_orders', object: 'custom_order_audit_trigger', kind: 'TRIGGER' },
    { table: 'works_workers', object: 'tenant_security_trigger', kind: 'TRIGGER' },
    { table: 'works_work_offers', object: 'custom_offer_rule', kind: 'RULE' },
  ];

  for (const { table, kind } of fixtures) {
    assert.doesNotMatch(source, new RegExp(`\\bDROP\\s+${kind}\\b[\\s\\S]{0,200}\\b${table}\\b`, 'i'));
  }
  assert.doesNotMatch(source, /\bpg_trigger\b|\bpg_rewrite\b/i);
});

test('the explicitly named users session-revocation trigger replacement remains intact', () => {
  assert.match(serverSource, /DROP\s+TRIGGER\s+IF\s+EXISTS\s+howdi_users_revoke_sessions\s+ON\s+users/i);
  assert.match(serverSource, /CREATE\s+TRIGGER\s+howdi_users_revoke_sessions/i);
});
