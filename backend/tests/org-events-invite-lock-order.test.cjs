'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Events = require('../org/org-events.cjs');

function mockDb({ accept }) {
  const event = {
    id: 41, tenant_id: 7, public_code: 'EVT-ABC234', title: 'Open day',
    details: '', starts_at: new Date('2026-12-01T10:00:00.000Z'),
    ends_at: new Date('2026-12-01T11:00:00.000Z'), venue: '', capacity: 3,
    visibility: 'code', status: 'open',
  };
  const calls = [];
  const auditActions = [];
  const userQuery = async (sql) => {
    calls.push({ scope: 'user', sql });
    if (sql.includes("set_config('howdi_org.lookup_event'")) return { rows: [] };
    if (sql.includes('FROM howdi_org.howdi_org_events WHERE public_code = $1')) return { rows: [event] };
    throw new Error(`Unexpected user-scope query: ${sql}`);
  };
  const tenantQuery = async (sql, params) => {
    calls.push({ scope: 'tenant', sql });
    if (sql.includes("pg_advisory_xact_lock(hashtextextended('howdi_org_audit:'")) return { rows: [] };
    if (sql.includes('SELECT seq, hash FROM howdi_org.howdi_org_audit_events')) return { rows: [] };
    if (sql.includes('INSERT INTO howdi_org.howdi_org_audit_events')) {
      auditActions.push(params?.[5]);
      return { rowCount: 1, rows: [] };
    }
    if (sql.startsWith('SELECT id FROM howdi_org.howdi_org_events WHERE id = $1 AND tenant_id = $2 FOR UPDATE')) return { rows: [{ id: event.id }] };
    if (sql.includes("FROM howdi_org.howdi_org_event_registrations WHERE event_id = $1 AND user_id = $2 AND status = 'invited' FOR UPDATE")) return { rows: [{ id: 93 }] };
    if (sql.startsWith('SELECT * FROM howdi_org.howdi_org_events WHERE id = $1 AND tenant_id = $2 FOR UPDATE')) return { rows: [event] };
    if (sql.includes('SELECT id, status FROM howdi_org.howdi_org_event_registrations')) return { rows: [{ id: 93, status: 'invited' }] };
    if (sql.includes("SELECT count(*)::int n FROM howdi_org.howdi_org_event_registrations")) return { rows: [{ n: 0 }] };
    if (sql.startsWith("UPDATE howdi_org.howdi_org_event_registrations SET status='declined'")) return { rowCount: 1, rows: [] };
    if (sql.startsWith('UPDATE howdi_org.howdi_org_event_registrations SET status = $2')) return { rowCount: 1, rows: [] };
    throw new Error(`Unexpected tenant-scope query: ${sql}`);
  };
  return {
    calls,
    auditActions,
    db: {
      asUser: (_userId, fn) => fn({ query: userQuery }),
      asTenant: (_ctx, fn) => fn({ query: tenantQuery }),
    },
  };
}

for (const [name, accept] of [['accept', true], ['decline', false]]) {
  test(`event invite ${name} locks event before invitation`, async () => {
    const { db, calls, auditActions } = mockDb({ accept });
    const result = await Events.respondInvite(db, '101', { code: 'EVT-ABC234', accept });
    const tenantCalls = calls.filter((c) => c.scope === 'tenant').map((c) => c.sql);
    const eventLock = tenantCalls.findIndex((sql) => sql.includes('FROM howdi_org.howdi_org_events WHERE id = $1 AND tenant_id = $2 FOR UPDATE'));
    const inviteLock = tenantCalls.findIndex((sql) => sql.includes("FROM howdi_org.howdi_org_event_registrations WHERE event_id = $1 AND user_id = $2 AND status = 'invited' FOR UPDATE"));
    assert.ok(eventLock >= 0, 'event row is locked');
    assert.ok(inviteLock > eventLock, 'invitation row is locked only after the event row');
    assert.equal(result.status, accept ? 'registered' : 'declined');
    assert.deepEqual(auditActions, [accept ? 'event.invitation_accepted' : 'event.invitation_declined']);
  });
}
