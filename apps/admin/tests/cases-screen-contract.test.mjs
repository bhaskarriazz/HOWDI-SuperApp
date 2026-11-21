import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import policy from '../../../backend/admin-route-policy.cjs';
import { holds } from '../src/live.js';

const screen = readFileSync(new URL('../src/screens/Cases.jsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('Cases screen is mounted only behind the support case read grant', () => {
  assert.match(app, /"x\/support":\s*\{\s*label:\s*"Cases & Support",\s*need:\s*"support\.case\.read",\s*C:\s*Cases/);
  assert.equal(holds([{ action: 'support.case.read', scope: 'global' }], 'support.case.read'), true);
  assert.equal(holds([{ action: 'support.case.read', scope: 'org:19' }], 'support.case.read'), false);
  assert.equal(policy.classify('GET', '/api/admin/v165c/support').staffOnly, true);
  assert.equal(policy.classify('PATCH', '/api/admin/v165c/support/44').action, 'support.case.update');
});

test('Cases UI consumes staff-safe DTO fields and does not request customer UUIDs', () => {
  assert.match(screen, /assigned_staff_code/);
  assert.match(screen, /call\("\/api\/admin\/v165c\/support"/);
  assert.doesNotMatch(screen, /assigned_staff_id|user_id|howdi_id|customerId/);
});
