'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { projectAdminDisputeQueues } = require('../admin-dispute-queue-projection.cjs');

test('dispute queue projection omits account identities and redacts contact details and evidence names', () => {
  const result = projectAdminDisputeQueues([{
    id: 17, order_id: 4101, opened_by_user_id: 'private-user', dispute_type: 'ITEM_NOT_AS_DESCRIBED',
    description: 'Email support@example.test or call +1 (415) 555-0138. My address is 42 Main Street, Sample City. More at https://files.example.test/evidence?token=secret',
    evidence_json: [
      'photo-front.jpg', 'https://files.example.test/evidence?token=secret',
      { name: 'private/path/label.png', type: 'image/png', url: 'https://signed.example.test/?sig=secret', user_id: 'private-user' },
      { url: 'data:image/png;base64,secret' },
    ], status: 'OPEN', created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-21T00:00:00Z',
  }], [{ risk_type: 'REFUND_PATTERN', risk_score: '12.5', status: 'REVIEW', user_id: 'private-user', metadata: { email: 'private@example.test' } }]);
  assert.equal(result.disputes[0].id, '17');
  assert.equal(result.disputes[0].order_id, '4101');
  assert.match(result.disputes[0].description, /\[email redacted\]/);
  assert.match(result.disputes[0].description, /\[phone redacted\]/);
  assert.match(result.disputes[0].description, /\[address redacted\]/);
  assert.match(result.disputes[0].description, /\[link redacted\]/);
  assert.deepEqual(result.disputes[0].evidence_json, ['Attachment', 'Attachment', 'Attachment', 'Attachment']);
  assert.deepEqual(result.risk[0], { risk_type: 'REFUND_PATTERN', risk_score: 12.5, status: 'REVIEW', created_at: null });
  const wire = JSON.stringify(result);
  for (const secret of ['opened_by_user_id', 'private-user', 'signed.example.test', 'private@example.test', 'support@example.test', '415', 'Main Street', 'photo-front.jpg', 'label.png', 'metadata', 'secret']) {
    assert.ok(!wire.includes(secret), `dispute queue leaked ${secret}`);
  }
});

test('shop admin queue selects only reviewed fields and applies safe projection', () => {
  const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  const start = source.indexOf('app.get("/api/shop/v162d/admin/queues"');
  const end = source.indexOf('app.get("/api/shop/v162d/merchandising/:placement"', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.doesNotMatch(route, /SELECT\s+\*/i);
  assert.match(route, /projectAdminDisputeQueues\(d\.rows,risk\.rows\)/);
  assert.match(route, /Cache-Control','no-store/);
  assert.match(route, /evidence_json/);
  assert.match(route, /description/);
});

test('disputes audit screen does not claim to record a view or invent event history', () => {
  const source = fs.readFileSync(require.resolve('../../apps/admin/src/screens/Disputes.jsx'), 'utf8');
  assert.doesNotMatch(source, /You viewed this case/);
  assert.match(source, /does not expose an immutable event history or record staff page views/);
});
