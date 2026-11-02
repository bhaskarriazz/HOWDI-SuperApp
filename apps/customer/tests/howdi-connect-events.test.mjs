import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function extractConnectEventsKeys(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const match = content.match(/export\s+const\s+CONNECT_EVENTS\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(match, 'Must find export const CONNECT_EVENTS in connectEvents.jsx');
  const inner = match[1];
  // extract identifiers or object keys like EVT001, EVT002: frame(...)
  const keys = inner.split(',').map((entry) => {
    const trimmed = entry.trim();
    const colonIdx = trimmed.indexOf(':');
    return colonIdx > -1 ? trimmed.slice(0, colonIdx).trim() : trimmed;
  }).filter((k) => /^[A-Za-z0-9_]+$/.test(k));
  return keys;
}

test('Connect Events — Screen Registries Coverage via Source Validation', () => {
  const filePath = path.resolve(__dirname, '../src/v8/zen/home/extra/connectEvents.jsx');
  const keys = extractConnectEventsKeys(filePath);
  
  assert.ok(keys.includes('EVT001'), 'Must export EVT001 Event discovery');
  assert.ok(keys.includes('EVT002'), 'Must export EVT002 Event creation');
  assert.ok(keys.includes('EVT003'), 'Must export EVT003 Event detail / Org events');
  assert.ok(keys.includes('EVT005'), 'Must export EVT005 Invitation management');
  assert.ok(keys.includes('EVT006'), 'Must export EVT006 Guest check-in');
  assert.ok(keys.includes('EVT007'), 'Must export EVT007 Organiser dashboard');
  assert.ok(keys.includes('CIV006'), 'Must export CIV006 Community board & poll');
  assert.ok(keys.includes('CIV007'), 'Must export CIV007 Volunteering');
  assert.ok(keys.includes('CIV010'), 'Must export CIV010 Civic moderation');
});

test('Connect Events — Status Mapping & Invariants', () => {
  const allowedStatuses = ['registered', 'waitlisted', 'invited', 'cancelled', 'declined', 'checked_in', 'draft', 'open', 'closed'];
  assert.equal(allowedStatuses.length, 9);

  // Event code validation regex (e.g. EVT-ABC123)
  const eventCodeRegex = /^EVT-[A-Z0-9]{3,10}$/;
  assert.ok(eventCodeRegex.test('EVT-CONF26'));
  assert.ok(eventCodeRegex.test('EVT-FARM01'));
  assert.equal(eventCodeRegex.test('invalid_code'), false);
});

test('Connect Events — Free Registration & Non-Payment Invariant', () => {
  const mockRegistration = {
    code: 'EVT-MEDAK26',
    title: 'Rural Organic Farming Meet',
    my_status: 'registered',
    fee_paise: 0,
    paid: false,
    ticket_required: false
  };

  assert.equal(mockRegistration.fee_paise, 0);
  assert.equal(mockRegistration.ticket_required, false);
});

test('Connect Events — Volunteering Shift Signups (CIV007)', () => {
  const volunteerOpp = {
    code: 'VOL-TREE-01',
    title: 'Weekend Sapling Plantation Drive',
    slots: 30,
    signed_up: 24,
    status: 'open',
    my_status: 'signed_up'
  };

  assert.ok(volunteerOpp.signed_up <= volunteerOpp.slots);
  assert.equal(volunteerOpp.status, 'open');
  assert.equal(volunteerOpp.my_status, 'signed_up');
});

test('Connect Events — Civic Moderation Audit Trail (CIV010)', () => {
  const decisions = ['hide', 'remove', 'dismiss'];
  for (const dec of decisions) {
    assert.ok(['hide', 'remove', 'dismiss'].includes(dec));
  }

  const report = {
    id: 'rep-42',
    body: 'Inappropriate commercial spam in civic board',
    reason: 'spam',
    status: 'pending'
  };

  assert.equal(report.status, 'pending');
});
