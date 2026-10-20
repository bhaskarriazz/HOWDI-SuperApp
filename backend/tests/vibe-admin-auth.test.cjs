const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// PTO-D11 C1: every /api/v1/vibes/admin/* handler must validate the stored admin session
// (vibeAdminAuthorizedV151 -> getAdminSessionFromRequest -> howdi_admin_sessions). The mere presence
// of an x-howdi-admin-token header is never enough.
const source = fs.readFileSync(require.resolve('../server.js'), 'utf8').replace(/\r\n/g, '\n');
const lines = source.split('\n');

const between = (start, end) => {
  const a = source.indexOf(start);
  assert.notEqual(a, -1, `missing source marker: ${start}`);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(b, -1, `missing source marker: ${end}`);
  return source.slice(a, b + end.length);
};

test('no Vibe admin handler accepts header presence as authentication', () => {
  assert.doesNotMatch(source, /if\(!req\.headers\['x-howdi-admin-token'\]\)/);
  assert.doesNotMatch(source, /const token=req\.headers\['x-howdi-admin-token'\];\s*if\(!token\)/);
});

test('every /api/v1/vibes/admin/* handler calls vibeAdminAuthorizedV151 before doing work', () => {
  const handlers = [];
  lines.forEach((line, i) => {
    if (!/req\.method/.test(line)) return;
    const direct = /pathname\s*===\s*'\/api\/v1\/vibes\/admin\//.test(line);
    const viaMatch = (() => {
      const m = line.match(/&&\s*([A-Za-z0-9_]+Match)\s*\)/) || line.match(/\(\s*([A-Za-z0-9_]+Match)\s*&&/);
      if (!m) return false;
      const decl = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
      return new RegExp(`const ${m[1]}=pathname\\.match\\(/\\^\\\\/api\\\\/v1\\\\/vibes\\\\/admin\\\\/`).test(decl);
    })();
    if (direct || viaMatch) handlers.push(i);
  });
  assert.ok(handlers.length >= 50, `expected the Vibe admin surface, found ${handlers.length} handlers`);
  // Handlers after the V14.0K prefix guard are covered by it (it validates the stored session);
  // every handler before it must carry its own check.
  const guardAt = lines.findIndex((l) => l.includes("if(pathname.startsWith('/api/v1/vibes/admin/')){"));
  assert.notEqual(guardAt, -1, 'V14.0K admin prefix guard is present');
  assert.match(lines.slice(guardAt, guardAt + 3).join('\n'), /const admin=await vibeAdminV140K\(req\);\s*\n\s*if\(!admin\)return sendJSON\(res,401/);
  assert.match(source, /async function vibeAdminV140K\(req\)\{\s*return await getAdminSessionFromRequest\(req\);/);
  const missing = handlers
    .filter((i) => i < guardAt)
    .filter((i) => !/vibeAdminAuthorizedV151\(req\)/.test(lines.slice(i, i + 3).join('\n')));
  assert.deepEqual(missing.map((i) => `server.js:${i + 1}`), []);
});

test('vibeAdminAuthorizedV151 accepts only a live stored admin session', async () => {
  const fnSrc = between('async function getAdminSessionFromRequest(req){', '      return row;\n    }')
    + '\n' + between('async function vibeAdminAuthorizedV151(req){', '    }');
  const sessions = new Map([['hash:valid-session-token', { id: 'sess-1', username: 'ops' }]]);
  const pool = { query: async (sql, params) => {
    if (/FROM howdi_admin_sessions/.test(sql)) return { rows: sessions.has(params[0]) ? [sessions.get(params[0])] : [] };
    return { rows: [] };
  } };
  const ctx = { pool, adminTokenHash: (t) => `hash:${t}` };
  vm.runInNewContext(`${fnSrc}\nthis.check = vibeAdminAuthorizedV151;`, ctx);
  const req = (token) => ({ headers: token === undefined ? {} : { 'x-howdi-admin-token': token } });
  assert.equal(await ctx.check(req('valid-session-token')), true, 'a live admin session is preserved');
  assert.equal(await ctx.check(req('anything')), false, 'an arbitrary header value is refused');
  assert.equal(await ctx.check(req('')), false);
  assert.equal(await ctx.check(req()), false);
});

test('cart-abandonment scan refuses an arbitrary token without touching the database', async () => {
  const block = between("if(req.method==='POST' && pathname==='/api/v1/vibes/admin/commerce/cart-abandonment-scan'){", "abandoned:q.rowCount});\n            }");
  const run = async (authorized) => {
    const calls = [];
    const ctx = {
      req: { method: 'POST', headers: { 'x-howdi-admin-token': 'anything' } },
      res: {}, pathname: '/api/v1/vibes/admin/commerce/cart-abandonment-scan',
      pool: { query: async (sql) => { calls.push(sql); return { rowCount: 3 }; } },
      vibeAdminAuthorizedV151: async () => authorized,
      sendJSON: (_res, status, body) => ({ status, body }),
    };
    const out = await vm.runInNewContext(`(async () => { ${block} return null; })()`, ctx);
    return { out, calls };
  };
  const denied = await run(false);
  assert.equal(denied.out.status, 401);
  assert.equal(denied.calls.length, 0);
  const allowed = await run(true);
  assert.equal(allowed.out.status, 200);
  assert.equal(allowed.out.body.abandoned, 3);
});
