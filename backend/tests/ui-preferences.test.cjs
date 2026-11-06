'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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
    doc({ appearance: { textScale: 79 } }), doc({ appearance: { textScale: 201 } }),
    doc({ appearance: { textScale: 100.5 } }), doc({ appearance: { reducedMotion: 1 } }),
    doc({ auto: { photos: [true, false] } }), doc({ data: { photoQ: 'ultra' } }),
  ]) assert.throws(() => ui.validateDocument(invalid), { code: 'INVALID_UI_PREFERENCES' });
});

test('P-02 accepts the document mapped from the actual customer preference defaults', async () => {
  const clientPath = path.resolve(__dirname, '../../apps/customer/src/howdiNewPrefs.js');
  const clientPrefs = await import(pathToFileURL(clientPath).href);
  const v8Source = fs.readFileSync(path.resolve(__dirname, '../../apps/customer/src/v8/V8System.jsx'), 'utf8');
  const match = v8Source.match(/export const V8_DEFAULT_PREFS = (\{[^\n]*\});/);
  assert.ok(match, 'actual V8_DEFAULT_PREFS declaration must remain discoverable');
  const v8Defaults = JSON.parse(match[1].replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)/g, '$1"$2"$3'));
  const actualClientDocument = {
    schema: 1,
    appearance: {
      theme: v8Defaults.theme,
      textScale: v8Defaults.textScale,
      reducedMotion: v8Defaults.reducedMotion,
      highContrast: v8Defaults.highContrast,
      captions: v8Defaults.captions,
    },
    a11y: clientPrefs.DEFAULTS.a11y,
    lang: {
      translateChats: clientPrefs.DEFAULTS.lang.translateChats,
      translateListings: clientPrefs.DEFAULTS.lang.translateListings,
      readAloud: clientPrefs.DEFAULTS.lang.readAloud,
    },
    data: clientPrefs.DEFAULTS.data,
    auto: clientPrefs.DEFAULTS.auto,
  };
  assert.deepEqual(ui.validateDocument(actualClientDocument), actualClientDocument);
  const changedAppearance = {
    ...actualClientDocument,
    appearance: { theme: 'dark', textScale: 115, reducedMotion: true, highContrast: true, captions: false },
  };
  assert.deepEqual(ui.validateDocument(changedAppearance), changedAppearance);
  // Language codes, device-local notification/blocking state, and V8 language stay on
  // their existing contracts; they are not silently folded into this account document.
  assert.equal(Object.hasOwn(actualClientDocument.lang, 'read'), false);
  assert.equal(Object.hasOwn(actualClientDocument, 'notif'), false);
  assert.equal(Object.hasOwn(changedAppearance.appearance, 'language'), false);
});

test('UI preference document enforces the 8 KB UTF-8 limit', () => {
  assert.throws(() => ui.validateDocument({ schema: 1, appearance: { theme: 'light' }, padding: 'x'.repeat(8200) }), { code: 'INVALID_UI_PREFERENCES' });
  assert.throws(() => ui.validateDocument({ schema: 1, appearance: { theme: 'light' }, data: { saver: true, lowCalls: true, photoQ: 'standard', videoQ: 'standard', extra: 'x'.repeat(8200) } }), { code: 'INVALID_UI_PREFERENCES' });
});

test('GET view distinguishes an unsaved document (empty object, version zero)', () => {
  assert.deepEqual(ui.uiView(null), { ui_preferences: {}, ui_preferences_version: 0 });
  assert.deepEqual(ui.uiView({ ui_preferences: { schema: 1 }, ui_preferences_version: '4' }), { ui_preferences: { schema: 1 }, ui_preferences_version: 4 });
});

test('schema readiness is a read-only public catalog check and fails closed when columns are absent', async () => {
  for (const ready of [true, false]) {
    const calls = [];
    const pool = { async query(sql) { calls.push(sql); return { rows: [{ ready }] }; } };
    assert.equal(await ui.schemaReady(pool), ready);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /to_regclass\('public\.user_preferences'\)/);
    assert.match(calls[0], /ui_preferences_version/);
    assert.doesNotMatch(calls[0], /\b(?:ALTER|CREATE|INSERT|UPDATE|DELETE|DROP)\b/i);
  }
  await assert.rejects(ui.schemaReady({ async query() { throw new Error('catalog unavailable'); } }), /catalog unavailable/);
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
  assert.deepEqual(conflict.ui_preferences, pool.rows.get('101').ui_preferences,
    'stale writer receives the current copy belonging to its session-derived account');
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
  assert.match(route, /schemaReady\(pool\)/);
  const p02Start = route.indexOf('if(body && Object.hasOwn(body,"ui_preferences"))');
  const readiness = route.indexOf('uiSchemaReady=await uiPreferences.schemaReady(pool)', p02Start);
  const p02Save = route.indexOf('uiPreferences.saveUiPreferences(pool,userId', p02Start);
  assert.ok(p02Start >= 0 && readiness > p02Start && p02Save > readiness);
  const p02Block = route.slice(p02Start, route.indexOf('const currentResult=', p02Start));
  assert.match(p02Block, /UI_PREFERENCES_UNAVAILABLE/);
  assert.match(p02Block, /sendJSON\(res,503/);
  assert.match(p02Block, /catch\(_\)[\s\S]*?sendJSON\(res,503/);
  assert.match(p02Block, /UI_PREFERENCES_CONFLICT[\s\S]*?preferences:\{ui_preferences:saved\.ui_preferences,ui_preferences_version:saved\.ui_preferences_version\}/);
  const getStart = source.indexOf('if(req.method==="GET" && pathname==="/api/preferences/me")');
  const getRoute = source.slice(getStart, source.indexOf('if(req.method==="PUT" && pathname==="/api/preferences/me")', getStart));
  assert.match(getRoute, /delete responsePreferences\.ui_preferences;[\s\S]*?delete responsePreferences\.ui_preferences_version;/);
  assert.match(getRoute, /if\(await uiPreferences\.schemaReady\(pool\)\) Object\.assign\(responsePreferences,uiPreferences\.uiView/);
});

test('unauthorized version inputs fail before any preference SQL', async () => {
  const pool = memoryPool();
  for (const version of [undefined, -1, 0.5, '0', 2147483647]) {
    await assert.rejects(ui.saveUiPreferences(pool, 101, version, doc()), { code: 'INVALID_UI_PREFERENCES' });
  }
  assert.equal(pool.calls.length, 0);
});
