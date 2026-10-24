'use strict';
// Canonical account-status vocabulary (founder security direction 25 Oct 2026, item 3).
// Unit part: vocabulary, compatibility mapping, fail-closed rule. Database part (STATUS_PG_URL, default the local legacy test DB):
// the strict SQL fragment, mirror CHECK widening, and mirroring inside a transaction that is rolled back.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const S = require('../account-status.cjs');

test('V1 one vocabulary: eight states, only ACTIVE acts', () => {
  assert.deepEqual([...S.CANONICAL].sort(), ['ACTIVE', 'BLOCKED', 'DEACTIVATED', 'DELETED', 'DELETION_PENDING', 'INACTIVE', 'PENDING', 'SUSPENDED']);
  for (const c of S.CANONICAL) assert.equal(S.statusMayAct(c), c === 'ACTIVE', c);
  assert.equal(Object.keys(S.MEANING).length, S.CANONICAL.length, 'every state is documented');
});

test('V2 fail closed: blank, null, unknown and non-string values never act; is_active must be exactly true', () => {
  for (const bad of [undefined, null, '', '   ', 'unknown', 'ACTIVE ?', 42, {}, [], 'ACTIV', 'NOT_ACTIVE']) assert.equal(S.mayAct({ is_active: true, account_status: bad }), false, JSON.stringify(bad));
  assert.equal(S.mayAct({ is_active: false, account_status: 'ACTIVE' }), false);
  assert.equal(S.mayAct({ is_active: null, account_status: 'ACTIVE' }), false, 'NULL is_active is not active');
  assert.equal(S.mayAct({ is_active: undefined, account_status: 'ACTIVE' }), false);
  assert.equal(S.mayAct(null), false); assert.equal(S.mayAct('ACTIVE'), false);
  assert.equal(S.mayAct({ is_active: true, account_status: ' active ' }), true, 'case and spaces are normalised, nothing else');
});

test('V3 compatibility mapping: legacy aliases translate for comparison, none of them can act', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(S.LEGACY_ALIASES)), { RESTRICTED: 'SUSPENDED', DISABLED: 'INACTIVE', BANNED: 'BLOCKED', CLOSED: 'DELETED', DELETE_PENDING: 'DELETION_PENDING', PENDING_DELETION: 'DELETION_PENDING' });
  for (const [alias, to] of Object.entries(S.LEGACY_ALIASES)) { assert.equal(S.canonicalStatus(alias.toLowerCase()), to); assert.equal(S.mayAct({ is_active: true, account_status: alias }), false, alias); assert.ok(S.CANONICAL.includes(to)); }
  assert.equal(S.canonicalStatus('Deactivated'), 'DEACTIVATED');
});

test('V4 the old deny-lists are gone: DEACTIVATED, DELETION_PENDING and blank were passing them, none passes now', () => {
  const oldCustomerDeny = (u) => !(u.is_active === false || ['SUSPENDED', 'BLOCKED', 'DELETED'].includes(String(u.account_status || '').toUpperCase()));
  const oldRidesDeny = (u) => u.is_active !== false && !['SUSPENDED', 'RESTRICTED', 'DISABLED', 'BANNED'].includes(String(u.account_status || '').toUpperCase());
  for (const s of ['DEACTIVATED', 'DELETION_PENDING', '', null, 'INACTIVE', 'PENDING']) {
    const u = { is_active: true, account_status: s };
    assert.equal(oldCustomerDeny(u) || oldRidesDeny(u), true, `${s}: the old rule let it through`);
    assert.equal(S.mayAct(u), false, `${s}: the allow-list refuses`);
  }
});

test('V5 staff may set the existing six plus DEACTIVATED; DELETION_PENDING is never staff-settable', () => {
  assert.deepEqual([...S.ADMIN_SETTABLE].sort(), ['ACTIVE', 'BLOCKED', 'DEACTIVATED', 'DELETED', 'INACTIVE', 'PENDING', 'SUSPENDED']);
  assert.ok(!S.ADMIN_SETTABLE.includes('DELETION_PENDING'));
});

const URL = process.env.STATUS_PG_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1';
test('V6 database: the strict SQL fragment refuses NULL / blank status and NULL is_active', async () => {
  const c = new Client({ connectionString: URL }); await c.connect();
  try {
    const r = await c.query(`SELECT n, ${S.sqlMayAct('u')} AS ok FROM (VALUES (1, TRUE, 'ACTIVE'), (2, TRUE, 'active'), (3, TRUE, NULL), (4, TRUE, ''), (5, NULL::boolean, 'ACTIVE'), (6, FALSE, 'ACTIVE'), (7, TRUE, 'DEACTIVATED'), (8, TRUE, 'DELETION_PENDING')) u(n, is_active, account_status) ORDER BY n`);
    assert.deepEqual(r.rows.map((x) => x.ok), [true, true, false, false, false, false, false, false]);
  } finally { await c.end(); }
});

test('V7 database: mirror CHECKs accept the whole vocabulary after ensureMirrorChecks (idempotent) and mirrorStatus keeps the copies in step', async () => {
  const c = new Client({ connectionString: URL }); await c.connect();
  try {
    await S.ensureMirrorChecks(c); await S.ensureMirrorChecks(c);
    for (const [t, n] of [['identity_master', 'identity_master_account_status_check'], ['identity_accounts', 'identity_accounts_account_status_check']]) {
      const def = (await c.query(`SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2`, [`public.${t}`, n])).rows[0].d;
      for (const s of S.CANONICAL) assert.ok(def.includes(`'${s}'`), `${t} accepts ${s}`);
    }
    const u = (await c.query(`SELECT u.id FROM users u JOIN identity_accounts a ON a.user_id = u.id JOIN identity_master m ON m.master_id = u.master_id LIMIT 1`)).rows[0];
    if (!u) return; // an empty test database: nothing to mirror
    await c.query('BEGIN');
    try {
      for (const s of ['DEACTIVATED', 'DELETION_PENDING', 'ACTIVE']) {
        assert.equal(await S.mirrorStatus(c, u.id, s), true);
        const m = (await c.query(`SELECT m.account_status ms, a.account_status asx FROM users x JOIN identity_master m ON m.master_id = x.master_id JOIN identity_accounts a ON a.user_id = x.id WHERE x.id = $1`, [u.id])).rows[0];
        assert.deepEqual([m.ms, m.asx], [s, s]);
      }
      assert.equal(await S.mirrorStatus(c, u.id, 'NOT_A_STATUS'), false, 'an unknown value is not written anywhere');
    } finally { await c.query('ROLLBACK'); }
  } finally { await c.end(); }
});
