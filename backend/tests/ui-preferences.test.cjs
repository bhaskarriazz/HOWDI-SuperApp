'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ui = require('../ui-preferences.cjs');

const doc = (patch = {}) => ({ schema: 1, a11y: { bold: true }, ...patch });

function memoryPool() {
  const rows = new Map(), calls = [];
  return {
    rows, calls,
    async query(sql, values = []) {
      calls.push({ sql, values });
      const userId = String(values[0]);
      if (sql.includes('INSERT INTO user_preferences')) {
        const expected = Number(values[2]);
        const current = rows.get(userId);
        if (!current && expected === 0) {
          const row = { ui_preferences: JSON.parse(values[1]), ui_preferences_version: 1 };
          rows.set(userId, row); return { rows: [{ ...row }] };
        }
        if (current && current.ui_preferences_version === expected) {
          const row = { ui_preferences: JSON.parse(values[1]), ui_preferences_version: expected + 1 };
          rows.set(userId, row); return { rows: [{ ...row }] };
        }
        return { rows: [] };
      }
      if (sql.includes('SELECT ui_preferences, ui_preferences_version')) {
        const row = rows.get(userId); return { rows: row ? [{ ...row }] : [] };
      }
      throw new Error('unexpected query in fake pool');
    },
  };
}

test('UI preference validation allowlists schema sections and checks nested types/ranges', () => {
  assert.deepEqual(ui.validateDocument(doc({ appearance: { theme: 'dark' }, data: { saver: true, photoQ: 'standard' }, auto: { photos: [true, false, true] } })),
    doc({ appearance: { theme: 'dark' }, data: { saver: true, photoQ: 'standard' }, auto: { photos: [true, false, true] } }));
  for (const invalid of [
    null, [], { ...doc(), blocked: [] }, { schema: 2 }, doc({ a11y: { bold: 'yes' } }),
    doc({ appearance: { theme: 'sepia' } }), doc({ lang: { read: 'hi' } }),
    doc({ auto: { photos: [true, false] } }), doc({ data: { photoQ: 'ultra' } }),
  ]) assert.throws(() => ui.validateDocument(invalid), { code: 'INVALID_UI_PREFERENCES' });
});

test('UI preference document enforces the 8 KB UTF-8 limit', () => {
  assert.throws(() => ui.validateDocument({ schema: 1, appearance: { theme: 'light' }, padding: 'x'.repeat(8200) }), { code: 'INVALID_UI_PREFERENCES' });
  assert.throws(() => ui.validateDocument({ schema: 1, appearance: { theme: 'light' }, data: { saver: true, lowCalls: true, photoQ: 'standard', videoQ: 'standard', extra: 'x'.repeat(8200) } }), { code: 'INVALID_UI_PREFERENCES' });
});

test('GET view distinguishes an unsaved document (empty object, version zero)', () => {
  assert.deepEqual(ui.uiView(null), { ui_preferences: {}, ui_preferences_version: 0 });
  assert.deepEqual(ui.uiView({ ui_preferences: { schema: 1 }, ui_preferences_version: '4' }), { ui_preferences: { schema: 1 }, ui_preferences_version: 4 });
});

test('first-save races use a single atomic version-0 insert and only one request wins', async () => {
  const pool = memoryPool();
  const results = await Promise.all([
    ui.saveUiPreferences(pool, 101, 0, doc({ appearance: { theme: 'light' } })),
    ui.saveUiPreferences(pool, 101, 0, doc({ appearance: { theme: 'dark' } })),
  ]);
  assert.equal(results.filter((x) => x.saved).length, 1);
  assert.equal(results.filter((x) => !x.saved).length, 1);
  assert.equal(pool.rows.get('101').ui_preferences_version, 1);
  const writes = pool.calls.filter(({ sql }) => sql.includes('INSERT INTO user_preferences'));
  assert.equal(writes.length, 2);
  assert.ok(writes.every(({ sql }) => /UPDATE user_preferences AS p[\s\S]*?p\.ui_preferences_version = \$3/.test(sql)
    && /WHERE \$3 = 0 AND NOT EXISTS \(SELECT 1 FROM updated\)/.test(sql)
    && /ON CONFLICT \(user_id\) DO NOTHING/.test(sql)));
});

test('concurrent device saves compare-and-swap the observed version and return HTTP-ready conflict state', async () => {
  const pool = memoryPool();
  await ui.saveUiPreferences(pool, 101, 0, doc());
  const results = await Promise.all([
    ui.saveUiPreferences(pool, 101, 1, doc({ appearance: { theme: 'dark' } })),
    ui.saveUiPreferences(pool, 101, 1, doc({ appearance: { theme: 'light' } })),
  ]);
  assert.equal(results.filter((x) => x.saved).length, 1);
  const conflict = results.find((x) => !x.saved);
  assert.equal(conflict.ui_preferences_version, 2);
  assert.equal(pool.rows.get('101').ui_preferences_version, 2);
});

test('session-derived account identities remain isolated and body identity cannot select another account', async () => {
  const pool = memoryPool();
  const alice = await ui.saveUiPreferences(pool, 101, 0, doc({ appearance: { theme: 'dark' } }));
  const bob = await ui.saveUiPreferences(pool, 202, 0, doc({ appearance: { theme: 'light' } }));
  assert.equal(alice.saved, true);
  assert.equal(bob.saved, true);
  assert.deepEqual(pool.rows.get('101').ui_preferences.appearance, { theme: 'dark' });
  assert.deepEqual(pool.rows.get('202').ui_preferences.appearance, { theme: 'light' });
  assert.deepEqual(pool.calls.filter(({ sql }) => sql.includes('INSERT INTO')).map(({ values }) => values[0]), ['101', '202']);
  assert.throws(() => ui.validateDocument({ ...doc(), user_id: 202 }), { code: 'INVALID_UI_PREFERENCES' });
});

test('existing preference PUT without ui_preferences leaves the UI document columns untouched', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../server.js'), 'utf8');
  const route = source.slice(source.indexOf('if(req.method==="PUT" && pathname==="/api/preferences/me")'), source.indexOf('// HOWDI CUSTOMER FEEDBACK & RATINGS CENTER — LIVE API', source.indexOf('if(req.method==="PUT" && pathname==="/api/preferences/me")')));
  assert.match(route, /const userId=await k5eRequireSelf\(req,res\)/);
  assert.match(route, /if\(body && Object\.hasOwn\(body,"ui_preferences"\)\)/);
  assert.match(route, /UPDATE user_preferences[\s\S]*?WHERE user_id=\$1/);
  const legacyUpdate = route.slice(route.indexOf('UPDATE user_preferences'));
  assert.doesNotMatch(legacyUpdate, /ui_preferences(?:_version)?\s*=/);
  assert.doesNotMatch(route, /body\.(?:user_id|userId)/);
  assert.match(route, /UI_PREFERENCES_CONFLICT/);
  assert.match(route, /sendJSON\(res,409/);
});

test('unauthorized version inputs fail before any preference SQL', async () => {
  const pool = memoryPool();
  for (const version of [undefined, -1, 0.5, '0', 2147483647]) {
    await assert.rejects(ui.saveUiPreferences(pool, 101, version, doc()), { code: 'INVALID_UI_PREFERENCES' });
  }
  assert.equal(pool.calls.length, 0);
});
