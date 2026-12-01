'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAdminNotificationSummary, PATH, PREFLIGHT_SQL } = require('../admin-notification-summary.cjs');
const { classify } = require('../admin-route-policy.cjs');

const session = { id: 'session-1', auth_method: 'staff', staff_id: 7, mfa_verified_at: new Date().toISOString() };
const ready = { relation_exists: true, columns_exist: true, select_allowed: true, role_restricted: true,
  schema_create_denied: true, runtime_not_owner: true };

function harness({ permission = true, schema = ready } = {}) {
  const queries = [];
  const audits = [];
  const responses = [];
  const pool = { async query(sql, values = []) {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    queries.push({ text, values });
    if (text === PREFLIGHT_SQL.replace(/\s+/g, ' ').trim()) return { rows: [schema] };
    if (text.includes('COUNT(*) FILTER (WHERE is_read=FALSE)')) return { rows: [{ total: '12', unread: '3', read: '9' }] };
    if (text.includes('GROUP BY module,type,is_read')) return { rows: [
      { module: 'CONNECT', type: 'MESSAGE', is_read: false, count: '2' },
      { module: 'SHOP123456', type: 'ORDER', is_read: true, count: '10' },
    ] };
    throw new Error(`Unexpected query: ${text}`);
  } };
  const api = createAdminNotificationSummary({ pool,
    authz: { can: async (...args) => { queries.push({ authz: args }); return permission ? { allowed: true } : { allowed: false, reason: 'NO_GRANT' }; } },
    sendJSON: (_res, status, body) => responses.push({ status, body }),
    audit: async (...args) => { audits.push(args); },
  });
  const req = (extra = {}) => ({ adminSession: session, query: {}, ...extra });
  return { api, queries, audits, responses, req, res: {} };
}

test('notification summary endpoint is protected by a platform-scoped read grant', () => {
  assert.equal(PATH, '/api/admin/notifications/summary');
  assert.deepEqual(classify('GET', PATH), {
    kind: 'action', action: 'platform.config.read', staffOnly: true, platformOnly: true,
    family: String(/^\/api\/admin\/notifications\/summary$/),
  });
});

test('non-staff and ungranted sessions cannot read notification activity', async () => {
  const nonStaff = harness();
  await nonStaff.api.list(nonStaff.req({ adminSession: { ...session, auth_method: 'shared' } }), nonStaff.res);
  assert.equal(nonStaff.responses[0].status, 403);
  assert.equal(nonStaff.queries.length, 0);

  const noGrant = harness({ permission: false });
  await noGrant.api.list(noGrant.req(), noGrant.res);
  assert.equal(noGrant.responses[0].body.code, 'FORBIDDEN');
  assert.equal(noGrant.queries.filter((x) => x.text).length, 0);
  assert.deepEqual(noGrant.queries[0].authz, [session, 'platform.config.read', { organizationId: null }]);
});

test('missing least-privilege notification storage fails closed before audit or data reads', async () => {
  const h = harness({ schema: { ...ready, runtime_not_owner: false } });
  await h.api.list(h.req(), h.res);
  assert.equal(h.responses[0].status, 503);
  assert.equal(h.responses[0].body.code, 'NOTIFICATIONS_UNAVAILABLE');
  assert.equal(h.queries.filter((x) => x.text).length, 1);
  assert.equal(h.audits.length, 0);
});

test('authorized summary returns only bounded aggregate counts and records the audited read', async () => {
  const h = harness();
  await h.api.list(h.req({ query: { days: '7' } }), h.res);
  assert.equal(h.responses[0].status, 200);
  assert.deepEqual(h.responses[0].body.summary, { total: 12, unread: 3, read: 9 });
  assert.deepEqual(h.responses[0].body.groups, [
    { module: 'CONNECT', type: 'MESSAGE', is_read: false, count: 2 },
    { module: 'OTHER', type: 'ORDER', is_read: true, count: 10 },
  ]);
  assert.equal(h.audits.length, 1);
  assert.equal(h.audits[0][2], 'ADMIN_NOTIFICATION_ACTIVITY_VIEW');
  assert.equal(h.audits[0][4].required, true);
  const dataReads = h.queries.filter((x) => x.text && !x.text.includes('information_schema.columns'));
  assert.equal(dataReads.length, 2);
  assert.ok(dataReads.every((x) => !/SELECT\s+\*|user_id|title|body/i.test(x.text)));
});

test('invalid notification windows are rejected before storage queries', async () => {
  const h = harness();
  await h.api.list(h.req({ query: { days: '0' } }), h.res);
  assert.equal(h.responses[0].status, 400);
  assert.equal(h.responses[0].body.code, 'INVALID_WINDOW');
  assert.equal(h.queries.filter((x) => x.text).length, 0);
});
