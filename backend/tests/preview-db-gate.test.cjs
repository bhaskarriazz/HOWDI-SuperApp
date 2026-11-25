'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../preview-db-gate.cjs');

const BASE = { HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' };

test('requires an exact operator allowlist entry and a preview suffix', () => {
  assert.equal(G.isApprovedDisposablePreviewDatabase(BASE, 'howdi_test_preview'), false);
  assert.equal(G.isApprovedDisposablePreviewDatabase({ ...BASE, HOWDI_PREVIEW_DB_ALLOWLIST: 'howdi_test_preview' }, 'howdi_test_preview'), true);
  assert.equal(G.isApprovedDisposablePreviewDatabase({ ...BASE, HOWDI_PREVIEW_DB_ALLOWLIST: 'howdi_other_preview' }, 'howdi_test_preview'), false);
  assert.equal(G.isApprovedDisposablePreviewDatabase({ ...BASE, HOWDI_PREVIEW_DB_ALLOWLIST: 'howdi_test' }, 'howdi_test'), false);
});

test('hard-blocks persistent and preserved Wave 5 preview databases even if listed', () => {
  for (const db of ['howdi_b0_preview', 'howdi_org_q004_preview', 'cw2_q004_wave5_20261115_preview', 'cw2_q004_wave5_org_20261115_preview']) {
    assert.equal(G.isApprovedDisposablePreviewDatabase({ ...BASE, HOWDI_PREVIEW_DB_ALLOWLIST: db }, db), false, db);
  }
});

test('feature opening requires the explicit feature flag, sandbox flag and non-production mode', () => {
  const db = 'howdi_test_preview';
  const env = { ...BASE, HOWDI_PREVIEW_DB_ALLOWLIST: db, HOWDI_WORKS_PREVIEW: '1', HOWDI_V8_CUSTOMER_PREVIEW: '1' };
  assert.equal(G.previewFeatureEnabled(env, db, 'HOWDI_WORKS_PREVIEW'), true);
  assert.equal(G.previewFeatureEnabled(env, db, 'HOWDI_V8_CUSTOMER_PREVIEW'), true);
  assert.equal(G.previewFeatureEnabled({ ...env, NODE_ENV: 'production' }, db, 'HOWDI_WORKS_PREVIEW'), false);
  assert.equal(G.previewFeatureEnabled({ ...env, NODE_ENV: undefined }, db, 'HOWDI_WORKS_PREVIEW'), false);
  assert.equal(G.previewFeatureEnabled({ ...env, NODE_ENV: 'unknown' }, db, 'HOWDI_WORKS_PREVIEW'), false);
  assert.equal(G.previewFeatureEnabled({ ...env, NODE_ENV: 'staging' }, db, 'HOWDI_WORKS_PREVIEW'), true);
  assert.equal(G.previewFeatureEnabled({ ...env, HOWDI_PREVIEW_SANDBOX: '0' }, db, 'HOWDI_WORKS_PREVIEW'), false);
  assert.equal(G.previewFeatureEnabled({ ...env, HOWDI_WORKS_PREVIEW: '0' }, db, 'HOWDI_WORKS_PREVIEW'), false);
  assert.equal(G.previewFeatureEnabled(env, db, 'HOWDI_ADMIN_PREVIEW'), false);
  assert.equal(G.previewFeatureEnabled({ ...env, HOWDI_RIDES_PREVIEW: '1' }, db, 'HOWDI_RIDES_PREVIEW'), true);
});

test('Active Days and Today Preferences require their own flag plus the fully approved Customer preview gate', () => {
  const db = 'howdi_test_preview';
  const base = { ...BASE, HOWDI_PREVIEW_DB_ALLOWLIST: db, HOWDI_V8_CUSTOMER_PREVIEW: '1' };
  for (const flag of ['HOWDI_ACTIVE_DAYS', 'HOWDI_TODAY_PREFS']) {
    assert.equal(G.previewSubfeatureEnabled(base, db, flag), false, `${flag} is not opened by the general V8 preview flag alone`);
    assert.equal(G.previewSubfeatureEnabled({ ...BASE, [flag]: '1' }, db, flag), false, `${flag} alone is insufficient`);
    const on = { ...base, [flag]: '1' };
    assert.equal(G.previewSubfeatureEnabled(on, db, flag), true);
    assert.equal(G.previewSubfeatureEnabled({ ...on, NODE_ENV: 'production' }, db, flag), false);
    assert.equal(G.previewSubfeatureEnabled({ ...on, HOWDI_PREVIEW_DB_ALLOWLIST: 'howdi_other_preview' }, db, flag), false);
  }
  assert.equal(G.previewSubfeatureEnabled({ ...base, HOWDI_ACTIVE_DAYS: '1' }, db, 'HOWDI_TODAY_PREFS'), false);
});

test('Personal Goals requires a distinct opt-in and the disposable customer preview gate', () => {
  const db = 'howdi_goals_unit_preview';
  const config = {
    ...BASE, HOWDI_PREVIEW_DB_ALLOWLIST: db, HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PERSONAL_GOALS: '1',
  };
  const enabled = (env, name = db) => G.previewSubfeatureEnabled(env, name, 'HOWDI_PERSONAL_GOALS');
  assert.equal(enabled(config), true);
  assert.equal(enabled({ ...config, HOWDI_PERSONAL_GOALS: '' }), false);
  assert.equal(enabled({ ...config, HOWDI_V8_CUSTOMER_PREVIEW: '' }), false);
  assert.equal(enabled({ ...config, NODE_ENV: 'production' }), false);
  assert.equal(enabled(config, 'howdi_unlisted_preview'), false);
});

test('the customer preview environment flag alone cannot open account-scoped side routes', async () => {
  const { createActiveDays } = require('../active-days.cjs');
  const { createTodayPrefs } = require('../today-prefs.cjs');
  const oldV8 = process.env.HOWDI_V8_CUSTOMER_PREVIEW;
  const oldActive = process.env.HOWDI_ACTIVE_DAYS;
  const oldToday = process.env.HOWDI_TODAY_PREFS;
  process.env.HOWDI_V8_CUSTOMER_PREVIEW = '1';
  delete process.env.HOWDI_ACTIVE_DAYS;
  delete process.env.HOWDI_TODAY_PREFS;
  const response = () => ({ setHeader() {}, status: 0, body: null });
  const sendJSON = (res, status, body) => { res.status = status; res.body = body; };
  const pool = { query() { throw new Error('disabled route must not touch the database'); } };
  try {
    const active = createActiveDays({ pool, sendJSON, getSessionUserFromRequest: async () => ({ id: 1 }) });
    const activeRes = response();
    await active.handle({ method: 'GET' }, activeRes, { pathname: '/api/v8/me/active-week' });
    assert.equal(activeRes.status, 404);
    assert.equal(activeRes.body.code, 'ACTIVE_DAYS_DISABLED');

    const today = createTodayPrefs({ pool, sendJSON, getBody: async () => ({}), getSessionUserFromRequest: async () => ({ id: 1 }) });
    const todayRes = response();
    await today.handle({ method: 'GET' }, todayRes, { pathname: '/api/v8/me/today-prefs' });
    assert.equal(todayRes.status, 404);
    assert.equal(todayRes.body.code, 'TODAY_PREFS_DISABLED');
  } finally {
    if (oldV8 === undefined) delete process.env.HOWDI_V8_CUSTOMER_PREVIEW; else process.env.HOWDI_V8_CUSTOMER_PREVIEW = oldV8;
    if (oldActive === undefined) delete process.env.HOWDI_ACTIVE_DAYS; else process.env.HOWDI_ACTIVE_DAYS = oldActive;
    if (oldToday === undefined) delete process.env.HOWDI_TODAY_PREFS; else process.env.HOWDI_TODAY_PREFS = oldToday;
  }
});

test('enabled Active Days and Today Preferences still reject signed-out requests before database access', async () => {
  const { createActiveDays } = require('../active-days.cjs');
  const { createTodayPrefs } = require('../today-prefs.cjs');
  const response = () => ({ setHeader() {}, status: 0, body: null });
  const sendJSON = (res, status, body) => { res.status = status; res.body = body; };
  const pool = { query() { throw new Error('signed-out request must not touch the database'); } };

  const active = createActiveDays({ pool, sendJSON, getSessionUserFromRequest: async () => null, enabled: () => true });
  const activeRes = response();
  await active.handle({ method: 'GET' }, activeRes, { pathname: '/api/v8/me/active-week' });
  assert.equal(activeRes.status, 401);
  assert.equal(activeRes.body.code, 'SIGN_IN_REQUIRED');

  const today = createTodayPrefs({ pool, sendJSON, getBody: async () => ({}), getSessionUserFromRequest: async () => null, enabled: () => true });
  const todayRes = response();
  await today.handle({ method: 'GET' }, todayRes, { pathname: '/api/v8/me/today-prefs' });
  assert.equal(todayRes.status, 401);
  assert.equal(todayRes.body.code, 'SIGN_IN_REQUIRED');
});

test('Rides schema setup obeys the caller allowlist gate instead of a database suffix alone', async () => {
  const { createRidesV8 } = require('../rides-v8.cjs');
  const saved = Object.fromEntries(['HOWDI_RIDES_PREVIEW', 'HOWDI_PREVIEW_SANDBOX', 'HOWDI_PREVIEW_DB_ALLOWLIST', 'NODE_ENV'].map((k) => [k, process.env[k]]));
  process.env.HOWDI_RIDES_PREVIEW = '1';
  process.env.HOWDI_PREVIEW_SANDBOX = '1';
  process.env.HOWDI_PREVIEW_DB_ALLOWLIST = 'howdi_unlisted_preview';
  process.env.NODE_ENV = 'development';
  const calls = [];
  const rides = createRidesV8({
    pool: { async query(sql) { calls.push(sql); return { rows: [{ name: 'howdi_unlisted_preview' }] }; } },
    getBody: async () => ({}),
    helpers: { viewer: async () => null, ok() {}, fail() {} },
    sandboxEnabled: () => false,
  });
  try {
    await rides.ensureSchema();
    assert.equal(rides.enabled(), false);
    assert.deepEqual(calls, ['SELECT current_database() AS name']);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
