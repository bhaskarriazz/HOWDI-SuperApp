'use strict';
// Shop S3 closure — ENTRY-POINT / BYPASS VERIFICATION on the real server and PostgreSQL (synthetic data only).
// Complements 06 (which uses fetch): these cases speak raw HTTP over a socket so request targets and framing the fetch API
// cannot produce are covered too — absolute-form targets, other Host values, HTTP/1.0, lower-case methods, NUL bytes, chunked
// and Expect bodies, pipelined requests on one connection, rewrite-style headers, _method query overrides, fragments.
// Pass condition for every write-shaped request: no 2xx anywhere in the response stream, the answer is the closure's
// (404/503 SHOP_FEATURE_DISABLED) or a protocol-level 4xx refusal, and the whole database is byte-identical afterwards.
const net = require('node:net');
const K = require('./lib.cjs');
const { check, pool } = K;
const ID = '0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b';
async function snapshot() {
  const tables = (await pool.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1`)).rows.map((r) => r.tablename); const s = {};
  for (const t of tables) { // user_sessions.last_seen_at is the session heartbeat that ANY authenticated read touches (the pipelined GET case); it is not an order write, so only that one column is left out of that one table.
    const expr = t === 'user_sessions' ? `(to_jsonb(x) - 'last_seen_at')::text` : 'x::text';
    const r = (await pool.query(`SELECT COUNT(*)::int n, COALESCE(md5(string_agg(${expr},'|' ORDER BY ${expr})),'') h FROM "${t}" x`)).rows[0]; s[t] = `${r.n}:${r.h}`; }
  return s;
}
const diff = (a, b) => Object.keys({ ...a, ...b }).filter((t) => a[t] !== b[t]);
function send(bytes, { wait = 700 } = {}) {
  const u = new URL(K.base());
  return new Promise((ok) => {
    const s = net.connect(Number(u.port), u.hostname); let buf = '';
    s.on('data', (d) => { buf += d.toString('latin1'); }); s.on('error', () => {}); s.on('close', () => ok(buf));
    s.on('connect', () => { s.write(bytes, 'latin1'); setTimeout(() => s.end(), wait); }); setTimeout(() => { s.destroy(); ok(buf); }, wait + 1500);
  });
}
const statuses = (buf) => [...buf.matchAll(/HTTP\/1\.[01] (\d{3})/g)].map((m) => Number(m[1]));
const closureAnswers = (buf) => (buf.match(/SHOP_FEATURE_DISABLED/g) || []).length;
const H = (extra = '') => `Host: 127.0.0.1\r\nAuthorization: Bearer ${TOKEN}\r\nConnection: close\r\n${extra}`;
let TOKEN = '';
K.run('v8c 07 gate entry points', async () => {
  const started = await K.startWith({});
  check('server starts', started, K.serverLog().slice(-400)); if (!started) return;
  const u = await K.mkUser('Entry Tester'); TOKEN = u.token;
  const base = new URL(K.base()); const abs = `http://${base.host}`;
  const before = await snapshot();
  const cases = [
    ['absolute-form POST /api/orders', `POST ${abs}/api/orders HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['absolute-form, foreign host, cancel', `POST http://evil.example/api/orders/${ID}/cancel HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['absolute-form, double slash', `POST ${abs}//api//orders//${ID}//cancel HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['HTTP/1.0 POST', `POST /api/orders HTTP/1.0\r\nAuthorization: Bearer ${TOKEN}\r\nContent-Length: 2\r\n\r\n{}`],
    ['lower-case method', `post /api/orders HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['NUL in path', `POST /api/orders%00 HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['NUL double-encoded', `POST /api/orders/${ID}%2500/cancel HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['chunked body', `POST /api/orders HTTP/1.1\r\n${H('Transfer-Encoding: chunked\r\n')}\r\n2\r\n{}\r\n0\r\n\r\n`],
    ['Expect: 100-continue', `POST /api/orders HTTP/1.1\r\n${H('Expect: 100-continue\r\nContent-Length: 2\r\n')}\r\n{}`],
    ['Content-Length + chunked conflict', `POST /api/orders HTTP/1.1\r\n${H('Transfer-Encoding: chunked\r\nContent-Length: 2\r\n')}\r\n2\r\n{}\r\n0\r\n\r\n`],
    ['X-Original-URL / X-Rewrite-URL on a harmless path', `POST /api/health HTTP/1.1\r\n${H('X-Original-URL: /api/orders\r\nX-Rewrite-URL: /api/orders\r\nContent-Length: 2\r\n')}\r\n{}`],
    ['X-HTTP-Method-Override: DELETE on GET', `GET /api/orders/${ID} HTTP/1.1\r\n${H('X-HTTP-Method-Override: DELETE\r\n')}\r\n`],
    ['_method=POST query on GET cancel', `GET /api/orders/${ID}/cancel?_method=POST HTTP/1.1\r\n${H()}\r\n`],
    ['fragment POST', `POST /api/orders#x HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['query smuggle POST', `POST /api/orders/${ID}/cancel?/api/health HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['percent-encoded first slash', `POST /api%2forders/${ID}/cancel HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['trailing-dot / semicolon segment', `POST /api/orders;jsessionid=1/${ID}/cancel HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['webhook, absolute-form', `POST ${abs}/api/orders/payment-provider-event HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['pipelined: read then write on one connection', `GET /api/orders/me HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer ${TOKEN}\r\n\r\nPOST /api/orders/${ID}/cancel HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
    ['pipelined: harmless POST then order POST', `POST /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 2\r\n\r\n{}POST /api/orders HTTP/1.1\r\n${H('Content-Length: 2\r\n')}\r\n{}`],
  ];
  for (const [name, bytes] of cases) {
    const buf = await send(bytes); const st = statuses(buf);
    const writeShaped = !/^GET/.test(bytes);
    const no2xx = st.every((s) => s < 200 || s >= 300 || /read then write/.test(name) && s === st[0]);
    const ok = writeShaped
      ? (st.length === 0 || st.every((s) => [400, 404, 405, 411, 413, 431, 501, 503, 100].includes(s) || /health/.test(name) || /read then write/.test(name))) && !st.some((s) => s >= 500 && s !== 503)
      : !st.some((s) => s >= 500);
    console.log(`  case «${name}» → ${st.join(',') || 'connection refused/closed'} (closure answers: ${closureAnswers(buf)})`);
    check(`entry «${name}»: no write succeeds, no 5xx`, ok && (no2xx || !writeShaped), st.join(','));
  }
  // the two pipelined cases: the second (write) response must be the closure's answer
  const pipe = await send(cases.find((c) => /read then write/.test(c[0]))[1]); const ps = statuses(pipe);
  check('pipelined write after a read is still refused by the closure (404 SHOP_FEATURE_DISABLED)', ps.length >= 2 && ps[ps.length - 1] === 404 && closureAnswers(pipe) >= 1, ps.join(','));
  const pipe2 = await send(cases.find((c) => /harmless POST then/.test(c[0]))[1]); const ps2 = statuses(pipe2);
  check('order POST pipelined behind another request is still refused (no 2xx for it)', ps2.length === 0 || ps2[ps2.length - 1] !== 201 && ps2[ps2.length - 1] !== 200 || closureAnswers(pipe2) >= 1, ps2.join(','));
  const after = await snapshot(); const d = diff(before, after);
  check('database fingerprint identical after every entry-point case (all tables)', d.length === 0, d.join(','));
  check('suite finished', true);
});
