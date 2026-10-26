'use strict';
// NFC profile-destination validator: focused tests. No database, no server, no network.
//   node --test backend/tests/nfc-profile-destination.test.cjs
// The origin below is a test fixture only; no production origin is declared anywhere in this module.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const V = require('../nfc-profile-destination.cjs');

const SRC = path.join(__dirname, '..', 'nfc-profile-destination.cjs');
const O = 'https://howdi.example'; // primitive string configuration (an options object is rejected)
const ok = (input, handle, opts = O) => { const r = V.validateProfileDestination(input, opts); assert.deepEqual({ ...r }, { ok: true, handle, path: `/@${handle}`, url: `https://howdi.example/@${handle}` }, String(input)); };
const bad = (input, code, opts = O) => { const r = V.validateProfileDestination(input, opts); assert.equal(r.ok, false, `accepted: ${JSON.stringify(input)}`); if (code) assert.equal(r.code, code, JSON.stringify(input)); };

// ---------------------------------------------------------------------------------------------------------------------------------------
// One table drives both the tests and the mutation checks. [input, options, expected] where expected is a handle (accept) or a code (reject).
const T = [];
const add = (input, expected, opts = O) => T.push([input, opts, expected]);
// 13/14 positives and existing handle formats
for (const [i, h] of [['https://howdi.example/@alice', 'alice'], ['/@alice', 'alice'], ['/@Alice', 'alice'], ['https://howdi.example/@ALICE', 'alice'], ['HTTPS://HOWDI.EXAMPLE/@alice', 'alice'],
  ['https://howdi.example:443/@alice', 'alice'], ['/@a.b', 'a.b'], ['/@a_b', 'a_b'], ['/@abc', 'abc'], ['/@' + 'a'.repeat(30), 'a'.repeat(30)], ['/@a123', 'a123'], ['/@1a1', '1a1'], ['/@_a_', '_a_'], ['/@..a', '..a'],
  ['/@asha.maker', 'asha.maker'], ['/@k5bt_asha', 'k5bt_asha'], ['/@shop', 'shop'], ['/@creator', 'creator'], ['/@api', 'api'], ['/@vibe', 'vibe'], ['/@moderator', 'moderator'], ['/@learn', 'learn'], ['/@works', 'works'], ['/@administrator', 'administrator']]) add(i, h);
// 2 / 15 Unicode and raw-authority
for (const [name, i] of Object.entries({
  'fullwidth dot U+FF0E': 'https://howdi．example/@alice', 'ideographic full stop U+3002': 'https://howdi。example/@alice', 'halfwidth ideographic full stop U+FF61': 'https://howdi｡example/@alice',
  'fullwidth letters': 'https://ｈowdi.example/@alice', 'fullwidth host': 'https://ｈｏｗｄｉ．ｅｘａｍｐｌｅ/@alice', 'cyrillic o': 'https://hоwdi.example/@alice', 'soft hyphen': 'https://how­di.example/@alice',
  'zero width space': 'https://how​di.example/@alice', 'zero width joiner': 'https://howdi‍.example/@alice', 'BOM': 'https://﻿howdi.example/@alice', 'combining mark': 'https://howdí.example/@alice',
  'unicode TLD': 'https://howdi.exämple/@alice', 'emoji': 'https://howdi.example😀/@alice', 'RTL override': 'https://howdi.‮elpmaxe/@alice', 'fullwidth colon': 'https://howdi.example：443/@alice', 'fullwidth slash': 'https://howdi.example／@alice',
  'unicode dot after port': 'https://howdi.example:443．/@alice', 'fullwidth at': 'https://howdi.example＠evil.com/@alice' })) add(i, 'AUTHORITY_NON_ASCII');
// 4 punycode / IDNA (ASCII only: byte-equal to the configured host, never decoded)
add('https://xn--howdi-example.test/@alice', 'ORIGIN_MISMATCH'); add('https://xn--n3h.example/@alice', 'ORIGIN_MISMATCH'); add('https://XN--HOWDI.EXAMPLE/@alice', 'ORIGIN_MISMATCH'); add('https://howdi.xn--example/@alice', 'ORIGIN_MISMATCH');
add('https://xn--mnchen-3ya.example/@alice', 'alice', 'https://xn--mnchen-3ya.example'); // punycode configured -> only that exact ASCII form
add('https://münchen.example/@alice', 'AUTHORITY_NON_ASCII', 'https://xn--mnchen-3ya.example'); // the Unicode form of the same name is not equal and is rejected raw
add('https://xn--mnchen-3ya.example/@alice', 'ORIGIN_MISMATCH', O);
// 5 lookalikes, suffix, prefix, subdomain
for (const i of ['https://howdi.example.evil.com/@alice', 'https://evil-howdi.example/@alice', 'https://howdi.example-evil.com/@alice', 'https://howdi-example.com/@alice', 'https://how-di.example/@alice', 'https://howdii.example/@alice', 'https://howdl.example/@alice',
  'https://hovvdi.example/@alice', 'https://www.howdi.example/@alice', 'https://sub.howdi.example/@alice', 'https://howdi.example.com/@alice', 'https://evil.com/@alice', 'https://howdi.exampl/@alice', 'https://owdi.example/@alice', ]) add(i, 'ORIGIN_MISMATCH');
for (const i of ['https://howdi.example_/@alice', 'https://howdi_.example/@alice']) add(i, 'AUTHORITY');
for (const i of ['https://howdi.example./@alice', 'https://.howdi.example/@alice', 'https://howdi..example/@alice', 'https://-howdi.example/@alice', 'https://howdi-.example/@alice', 'https://howdi/@alice', 'https://localhost/@alice', 'https://127.0.0.1/@alice', 'https://2130706433/@alice', 'https://[::1]/@alice', 'https://0x7f.1/@alice', 'https:///@alice', 'https:///howdi.example/@alice', 'https://' + 'a'.repeat(64) + '.example/@alice', 'https://howdi.example%2eevil.com/@alice', 'https://howdi.example%00.evil.com/@alice']) add(i, 'AUTHORITY');
// 6 http downgrade and schemes
for (const i of ['http://howdi.example/@alice', 'HTTP://howdi.example/@alice', 'ftp://howdi.example/@alice', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///@alice', 'https:/howdi.example/@alice', 'https:howdi.example/@alice', 'https:\\\\howdi.example\\@alice', 'https:\\/howdi.example/@alice', 'wss://howdi.example/@alice', 'howdi.example/@alice', '@alice', 'alice', '//howdi.example/@alice', '//evil.com/@alice', '///@alice', '\\@alice', 'https//howdi.example/@alice', ' https://howdi.example/@alice'.trim().replace('https', 'htps')]) add(i, 'SCHEME');
// 7 credentials
for (const i of ['https://user@howdi.example/@alice', 'https://user:pw@howdi.example/@alice', 'https://howdi.example@evil.com/@alice', 'https://howdi.example:443@evil.com/@alice', 'https://evil.com@howdi.example/@alice', 'https://:@howdi.example/@alice', 'https://@howdi.example/@alice', 'https://howdi.example%40evil.com/@alice']) add(i, i.includes('%') ? 'AUTHORITY' : 'CREDENTIALS');
// 8 / 9 ports
for (const i of ['https://howdi.example:80/@alice', 'https://howdi.example:8443/@alice', 'https://howdi.example:444/@alice', 'https://howdi.example:0443/@alice', 'https://howdi.example:00443/@alice', 'https://howdi.example:0/@alice', 'https://howdi.example:65536/@alice', 'https://howdi.example:44300/@alice', 'https://howdi.example:5173/@alice']) add(i, 'PORT');
for (const i of ['https://howdi.example:/@alice', 'https://howdi.example:443:443/@alice', 'https://howdi.example:abc/@alice', 'https://howdi.example: 443/@alice', 'https://howdi.example:+443/@alice', 'https://howdi.example:4_43/@alice']) add(i, 'AUTHORITY');
// 10 encoding and traversal
for (const i of ['/%40alice', '/@alice%2F..', '/@al%69ce', '/@alice%00', '/@%61lice', '/%2e%2e/@alice', '/@%2e%2e', '/@alice%252F', '/@alice%2e%2e', 'https://howdi.example/%40alice', 'https://howdi.example/@alice%0d%0a', '/@alice%', '/@%']) add(i, 'ENCODING');
for (const i of ['/./@alice', '/../@alice', '/@alice/..', '/@alice/.', '/@alice/../@bob', '/@alice//', '//@alice', '/@/alice', '/@alice/extra', '/.@alice', '/@alice/', 'https://howdi.example/@alice/', 'https://howdi.example/./@alice', 'https://howdi.example//@alice', 'https://howdi.example/../@alice', 'https://howdi.example/x/../@alice', '/@alice\\', '/\\@alice', 'https://howdi.example\\@alice', 'https://howdi.example/\\@alice', '/@alice;x', '/@alice:x', '/@alice,x', '/@al-ice', '/@al ice'.replace(' ', '+'), '/@alice*', '/@alice!', '/@alice@', '/@@alice', '/@alice(x)'])
  add(i, i === '//@alice' ? 'SCHEME' : 'PATH');
for (const i of ['/@ali\nce', '/@ali\tce', '/@ali ce', '/@alice\u0000', '/@ali\rce', '/@alice x', '/@alicé', '/@аlice', '/@alice​', '/@ａlice', 'https://howdi.example/@ali ce', 'https://howdi.example/@aliçe', '/@ali ce']) add(i, 'CHARACTERS');
for (const i of ['https://howdi.example\t/@alice', 'https://howdi.example\n/@alice', 'https://how\ndi.example/@alice', 'https://how di.example/@alice', 'https://howdi.example /@alice', 'https://howdi.example\r/@alice', 'https://howdi.example\u0000/@alice']) add(i, 'AUTHORITY');
// query and fragment
for (const i of ['/@alice?x=1', '/@alice?', '/@alice?next=https://evil.test', 'https://howdi.example/@alice?utm=1', 'https://howdi.example?/@alice']) add(i, i === 'https://howdi.example?/@alice' ? 'QUERY' : 'QUERY');
for (const i of ['/@alice#x', '/@alice#', 'https://howdi.example/@alice#frag', 'https://howdi.example#/@alice']) add(i, 'FRAGMENT');
// 11 protected / non-profile routes
for (const i of ['/', '/admin', '/admin/users', '/api/me', '/api/connect/public-profile/username/alice', '/account', '/settings', '/login', '/shop', '/shop/products/PRD-0123456789AB', '/connect', '/works/workers/WRK-1', '/learn/courses/CRS-0123456789AB',
  '/posts/PST-0123456789AB', '/users/42', '/profile/42', '/profile/alice', '/u/alice', '/.well-known/security.txt', '/hpay/pay', '/@', '/@a', '/@ab', '/@@', 'https://howdi.example', 'https://howdi.example/', 'https://howdi.example/admin', 'https://howdi.example/api/me', 'https://howdi.example/@', 'https://howdi.example/shop', 'https://howdi.example/profile/alice']) add(i, i === '/@' || i === '/@a' || i === '/@ab' || i === '/@@' ? (i === '/@@' ? 'PATH' : i === '/@' ? 'PATH' : 'HANDLE') : 'PATH');
for (const i of ['/@' + 'a'.repeat(31), '/@123', '/@1234567890', '/@1.2_3', '/@0', '/@000', '/@1_2', '/@...', '/@___', '/@._.', '/@.._', '/@-']) add(i, i === '/@-' ? 'PATH' : 'HANDLE');
// reserved handles (only the names every registration path already refuses)
for (const h of V.COMMON_RESERVED_HANDLES) { add(`/@${h}`, 'RESERVED'); add(`/@${h.toUpperCase()}`, 'RESERVED'); add(`https://howdi.example/@${h}`, 'RESERVED'); }
// 12 malformed and empty
for (const i of ['', null, undefined, 0, 1, true, {}, [], ['/@alice'], () => '/@alice', Symbol('x'), 10n, { toString: () => '/@alice' }, new String('/@alice')]) add(i, 'INPUT');
for (const i of [' /@alice', '/@alice ', '\t/@alice', '/@alice\n', '\n/@alice', ' https://howdi.example/@alice', 'https://howdi.example/@alice ', ' /@alice', '/@alice　', '﻿/@alice']) add(i, 'WHITESPACE');
add('/@' + 'a'.repeat(2100), 'INPUT'); add('https://howdi.example/@' + 'a'.repeat(2100), 'INPUT'); add('x'.repeat(5000), 'INPUT');
// allowedOrigin is mandatory and strict
for (const o of [undefined, null, '', 'howdi.example', 'http://howdi.example', 'http://localhost:5173', 'https://localhost', 'https://localhost:5173', 'https://howdi.example:8443', 'https://howdi.example:80', 'https://user@howdi.example', 'https://user:pw@howdi.example', 'https://howdi.example/path',
  'https://howdi.example//', 'https://howdi.example/?x=1', 'https://howdi.example#x', 'https://howdi．example', 'https://ｈowdi.example', 'https://howdi.example\\', 'https://howdi.example ', ' https://howdi.example', 'https://howdi.example\n', 'https://*.howdi.example', 'https://.howdi.example', 'https://howdi.example.',
  'https://127.0.0.1', 'https://[::1]', '//howdi.example', 'https://', 'https://howdi', 'https://howdi.example/@alice', 'HTTP://howdi.example', 'https://howdi.example,https://evil.com', 'https://howdi.example https://evil.com', 'https://howdi.example%2e', 42, {}, [], ['https://howdi.example'], true])
  T.push(['/@alice', o, 'ORIGIN_CONFIG']);
// the former options-object form and every object-shaped configuration are rejected without being inspected
for (const o of [undefined, null, {}, { allowedOrigin: 'https://howdi.example' }, Object.create({ allowedOrigin: 'https://howdi.example' }), { get allowedOrigin() { throw new Error('boom'); } }, new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); }, has() { throw new Error('trap'); }, get() { throw new Error('trap'); } }), new String('https://howdi.example'), ['https://howdi.example'], { toString: () => 'https://howdi.example' }, Object.create(null)]) T.push(['/@alice', o, 'ORIGIN_CONFIG']);
add('https://howdi.example/@alice', 'ORIGIN_CONFIG', 'https://howdi.example/@alice');
for (const o of ['https://howdi.example', 'https://howdi.example/', 'https://howdi.example:443', 'https://howdi.example:443/', 'HTTPS://HOWDI.EXAMPLE', 'https://Howdi.Example']) { add('/@alice', 'alice', o); add('https://howdi.example:443/@alice', 'alice', o); add('https://howdi.example/@alice', 'alice', o); }

function expectRow(m, [input, opts, expected]) {
  let r; try { r = m.validateProfileDestination(input, opts); } catch (e) { return `threw ${e && e.message}`; }
  if (r === null || typeof r !== 'object') return 'no result object';
  if (/^[a-z0-9._]+$/.test(String(expected)) && !/^[A-Z_]+$/.test(String(expected))) return r.ok === true && r.handle === expected && r.path === `/@${expected}` && r.url === `https://howdi.example/@${expected}` ? null : `accepted/handle mismatch: ${JSON.stringify(r)}`;
  return r.ok === false && r.code === expected ? null : `expected ${expected}, got ${JSON.stringify(r)}`;
}
// the one place the xn-- test above needs a different canonical host in its URL
const originOf = (o) => (typeof o === 'string' ? o : undefined);
const rowOk = (m, row) => { const [input, opts, expected] = row; const orig = originOf(opts); if (orig !== undefined && orig.includes('xn--') && expected === 'alice') { const r = m.validateProfileDestination(input, opts); return r.ok === true && r.handle === 'alice' && r.url === 'https://xn--mnchen-3ya.example/@alice' ? null : `punycode mismatch ${JSON.stringify(r)}`; } if (orig !== undefined && expected === 'alice' && orig.toLowerCase().includes('howdi.example')) { const r = m.validateProfileDestination(input, opts); return r.ok === true && r.handle === 'alice' && r.path === '/@alice' && r.url === 'https://howdi.example/@alice' ? null : `mismatch ${JSON.stringify(r)}`; } return expectRow(m, row); };
const failures = (m) => T.map((row, i) => [i, rowOk(m, row)]).filter(([, r]) => r !== null).map(([i, r]) => `#${i} ${JSON.stringify(String(T[i][0])).slice(0, 80)}: ${r}`);

test('table: every positive and negative vector gives its documented outcome', () => { assert.deepEqual(failures(V), []); assert.ok(T.length > 350, `vectors: ${T.length}`); });

// ---------------------------------------------------------------------------------------------------------------------------------------
test('1/15 the URL parser folds Unicode dots into the allowed ASCII origin; the validator never lets that decide', () => {
  const vectors = ['https://howdi．example/@alice', 'https://howdi。example/@alice', 'https://howdi｡example/@alice', 'https://ｈｏｗｄｉ．ｅｘａｍｐｌｅ/@alice', 'https://how­di.example/@alice', 'https://how​di.example/@alice', 'https://HOWDI.example/@alice', 'https://howdi.example:443/@alice', 'https://howdi.example./@alice'];
  const folded = vectors.filter((v) => { try { return new URL(v).origin === 'https://howdi.example'; } catch { return false; } });
  // documents why raw validation is needed (Node ships full ICU; if a runtime does not fold, the validator result is still the same)
  assert.ok(folded.length >= 1, 'this runtime folds none of the vectors; the rejection assertions below still hold');
  for (const v of vectors) {
    const r = V.validateProfileDestination(v, O);
    const expectAccept = v === 'https://HOWDI.example/@alice' || v === 'https://howdi.example:443/@alice';
    assert.equal(r.ok, expectAccept, `${JSON.stringify(v)} -> ${JSON.stringify(r)}`);
  }
  assert.equal(V.validateProfileDestination('https://howdi．example/@alice', O).code, 'AUTHORITY_NON_ASCII');
});

test('2 any non-ASCII byte in the authority is rejected before parsing, wherever it sits', () => {
  const host = 'howdi.example';
  for (let cp = 0x80; cp < 0x3000; cp += 61) { const ch = String.fromCodePoint(cp); for (const pos of [0, 5, host.length]) bad(`https://${host.slice(0, pos)}${ch}${host.slice(pos)}/@alice`, 'AUTHORITY_NON_ASCII'); }
  for (const cp of [0xff0e, 0x3002, 0xff61, 0x2024, 0x2027, 0xfe52, 0xff0d, 0x2010, 0x2011, 0x2212, 0xfe63]) bad(`https://howdi${String.fromCodePoint(cp)}example/@alice`, 'AUTHORITY_NON_ASCII');
});

test('3/4 configured origin must itself be strict ASCII https (non-ASCII, punycode forms, port, path, credentials)', () => {
  for (const o of ['https://howdi．example', 'https://howdi.exämple', 'https://hоwdi.example']) { assert.equal(V.validateAllowedOrigin(o).ok, false, o); bad('/@alice', 'ORIGIN_CONFIG', o); bad(`${o}/@alice`, 'ORIGIN_CONFIG', o); }
  assert.deepEqual({ ...V.validateAllowedOrigin('HTTPS://Howdi.Example:443/') }, { ok: true, host: 'howdi.example', origin: 'https://howdi.example' });
  assert.equal(V.validateAllowedOrigin('https://xn--mnchen-3ya.example').ok, true);
  assert.equal(Object.isFrozen(V.validateAllowedOrigin('https://howdi.example')), true);
  // no implicit origin: no options, wrong shape, inherited option, getter that throws
  for (const o of [undefined, null, {}, Object.create({ allowedOrigin: 'https://howdi.example' }), { get allowedOrigin() { throw new Error('boom'); } }, { allowedOrigin: 'https://howdi.example' }]) { const r = V.validateProfileDestination('/@alice', o); assert.equal(r.ok, false); }
});

test('canonical output is a frozen { handle, path, url } built from the validated origin, never from the input', () => {
  const r = V.validateProfileDestination('HTTPS://HOWDI.EXAMPLE:443/@Alice.Maker_1', O);
  assert.deepEqual({ ...r }, { ok: true, handle: 'alice.maker_1', path: '/@alice.maker_1', url: 'https://howdi.example/@alice.maker_1' });
  assert.equal(Object.isFrozen(r), true); assert.equal(Object.isFrozen(V.validateProfileDestination('x', O)), true); assert.equal(Object.isFrozen(V.COMMON_RESERVED_HANDLES), true);
  assert.equal(V.validateProfileDestination('/@alice', 'https://Howdi.Example:443/').url, 'https://howdi.example/@alice');
});

test('D3: only handles every registration path already refuses are reserved; Vibe-only names stay valid', () => {
  assert.deepEqual([...V.COMMON_RESERVED_HANDLES], ['admin', 'help', 'hpay', 'howdi', 'official', 'payments', 'root', 'security', 'support', 'system']);
  const vibeOnly = ['administrator', 'shop', 'works', 'learn', 'vibe', 'creator', 'moderator', 'api'];
  for (const h of vibeOnly) assert.equal(V.COMMON_RESERVED_HANDLES.includes(h), false, h);
  for (const h of vibeOnly) ok(`/@${h}`, h);
  // prefix/suffix/separator variants of reserved names are ordinary handles
  for (const h of ['admin1', 'admins', 'the_admin', 'ad.min', 'howdi.official', 'support_team', 'root2']) ok(`/@${h}`, h);
});

test('handle rules follow the existing grammar plus the approved alphanumeric rule', () => {
  assert.equal(V.HANDLE_RE.source, '^[a-z0-9._]{3,30}$');
  for (const h of ['abc', 'a.b', 'a_b', 'a1.', '.a1', '__a', 'a'.repeat(30)]) ok(`/@${h}`, h);
  for (const h of ['ab', '12', '123', '1.2.3', '1_2', '___', '...', '._.', 'a'.repeat(31)]) bad(`/@${h}`, 'HANDLE');
  // the analyser agrees with the repo's own isPublicUsername on every accepted handle (compatibility check)
  const K = require('../connect-home-k5a.cjs');
  for (const [, , exp] of T) if (typeof exp === 'string' && /^[a-z0-9._]+$/.test(exp) && exp === exp.toLowerCase() && !/^[A-Z_]+$/.test(exp) && exp.length >= 3) assert.equal(K.isPublicUsername(exp), true, exp);
});

test('security boundary: results carry no identity, session, token, follow or consent fields', () => {
  const r = V.validateProfileDestination('https://howdi.example/@alice', O);
  assert.deepEqual(Object.keys(r).sort(), ['handle', 'ok', 'path', 'url']);
  assert.deepEqual(Object.keys(V).sort(), ['COMMON_RESERVED_HANDLES', 'HANDLE_RE', 'MAX_INPUT', 'validateAllowedOrigin', 'validateProfileDestination']);
  for (const f of ['validateProfileDestination', 'validateAllowedOrigin']) assert.equal(typeof V[f], 'function');
});

test('purity: never throws, no mutation, no I/O in source, no cross-call state, linear time', () => {
  const opts = 'https://howdi.example'; const snap = JSON.stringify(opts);
  const weird = [Symbol('s'), 1n, () => 1, new Proxy({}, { get() { throw new Error('trap'); } }), { toString() { throw new Error('x'); } }, Object.create(null), NaN, -0, new Date(0), /x/, new Uint8Array(3)];
  for (const w of weird) { assert.doesNotThrow(() => V.validateProfileDestination(w, opts)); assert.doesNotThrow(() => V.validateProfileDestination('/@alice', w)); assert.doesNotThrow(() => V.validateAllowedOrigin(w)); }
  const a = V.validateProfileDestination('/@alice', opts), b = V.validateProfileDestination('/@alice', opts);
  assert.deepEqual({ ...a }, { ...b }); assert.equal(JSON.stringify(opts), snap);
  const code = fs.readFileSync(SRC, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(code, /require\(|\bimport\b|process\.|fetch\(|XMLHttpRequest|WebSocket|localStorage|Date\.|Math\.random|crypto|setTimeout|setInterval|console\.|new URL|URL\(|URLSearchParams|decodeURI|normalize\(|domainTo|punycode|\.env\b|eval\(|Function\(/);
  assert.doesNotMatch(code, /localhost|127\.0\.0\.1|howdi\.in|howdi\.example/, 'no origin or localhost fallback is baked into the module');
  const t0 = process.hrtime.bigint();
  for (const s of ['/@' + 'a.'.repeat(1000), 'https://' + 'a'.repeat(2000), 'https://' + 'a.'.repeat(1000) + 'b/@x', '/@' + '%'.repeat(2000), 'https://howdi.example/' + '@'.repeat(2000)]) V.validateProfileDestination(s, opts);
  assert.ok(Number(process.hrtime.bigint() - t0) / 1e6 < 1000, 'no pathological backtracking');
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// Phase 2C medium correction: caller-controlled code must never run during configuration or input evaluation.
function sideEffectLog(m) {
  const log = [];
  const trap = (name) => () => { log.push(name); return undefined; };
  const handler = new Proxy({}, { get: (_, name) => (...a) => { log.push(`trap:${String(name)}`); return Reflect[name] ? Reflect[name](...a) : undefined; } });
  const shapes = {
    getter: { get allowedOrigin() { log.push('getter'); return 'https://howdi.example'; } },
    throwingGetter: { get allowedOrigin() { log.push('throwing-getter'); throw new Error('boom'); } },
    proxy: new Proxy({ allowedOrigin: 'https://howdi.example' }, handler),
    emptyProxy: new Proxy({}, handler),
    toStringObj: { toString() { log.push('toString'); return 'https://howdi.example'; }, valueOf() { log.push('valueOf'); return 'https://howdi.example'; } },
    toPrimitive: { [Symbol.toPrimitive]() { log.push('toPrimitive'); return 'https://howdi.example'; } },
    boxed: Object.assign(new String('https://howdi.example'), { toString() { log.push('boxed-toString'); return 'https://howdi.example'; } }),
    array: new Proxy(['https://howdi.example'], handler),
  };
  const out = {};
  for (const [name, shape] of Object.entries(shapes)) {
    log.length = 0; let r;
    try { r = m.validateProfileDestination('/@alice', shape); } catch (e) { r = { threw: e.message }; }
    try { m.validateAllowedOrigin(shape); } catch (e) { r = { threw: e.message }; }
    // the same objects as the first argument
    try { m.validateProfileDestination(shape, 'https://howdi.example'); } catch (e) { r = { threw: e.message }; }
    out[name] = { ran: [...log], result: r };
  }
  return out;
}
const sideEffects = (m) => Object.entries(sideEffectLog(m)).filter(([, v]) => v.ran.length > 0 || v.result === undefined || v.result.ok !== false).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
test('medium correction: no getter, Proxy trap, toString/valueOf/toPrimitive runs, and no object-shaped configuration authorises anything', () => {
  assert.deepEqual(sideEffects(V), []);
  for (const [k, v] of Object.entries(sideEffectLog(V))) { assert.deepEqual(v.ran, [], k); assert.equal(v.result.ok, false, k); assert.equal(v.result.code, 'ORIGIN_CONFIG', k); }
  // the former API shape is a deliberate, documented contract change: an options object is not a configuration
  assert.deepEqual({ ...V.validateProfileDestination('/@alice', { allowedOrigin: 'https://howdi.example' }) }, { ok: false, code: 'ORIGIN_CONFIG' });
  assert.equal(V.validateProfileDestination('/@alice', 'https://howdi.example').ok, true);
  // object input is rejected without being touched
  const log = []; const evil = { toString() { log.push('x'); return '/@alice'; } };
  assert.equal(V.validateProfileDestination(evil, 'https://howdi.example').code, 'INPUT'); assert.deepEqual(log, []);
});
test('medium correction: the module source never reads a property of, or coerces, a caller-supplied configuration', () => {
  const code = fs.readFileSync(SRC, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(code, /Object\.hasOwn|getOwnPropertyDescriptor|hasOwnProperty|\bown\(|options\b|Reflect\.|new Proxy/);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// Mutation checks: remove each guard line (or reproduce the Phase 2B flaw) and prove the table above notices.
const src = fs.readFileSync(SRC, 'utf8').split('\n');
const markers = src.map((l) => (l.match(/\/\/ G:([a-z-]+)\s*$/) || [])[1]).filter(Boolean);
const mutate = (names, replace = {}) => src.map((l) => { const n = names.find((x) => l.trimEnd().endsWith(`// G:${x}`)); if (!n) return l; return replace[n] !== undefined ? replace[n] : '/* removed */'; }).join('\n');
function loadMutant(text, tag) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nfcv-')); const file = path.join(dir, `${tag}.cjs`); fs.writeFileSync(file, text); try { return require(file); } finally { delete require.cache[file]; fs.rmSync(dir, { recursive: true, force: true }); } }
const REPL = {
  'authority-parse': "      const a = (() => { try { return { host: new URL(input).hostname }; } catch { return { code: 'AUTHORITY' }; } })();",
  backstop: "  } catch (e) { throw e; }",
};
// guards that are deliberately layered (the next layer would still reject, with a less precise code) are removed together with that layer
const LAYER = {
  'authority-ascii': ['authority-ascii', 'authority-shape'], 'authority-shape': ['authority-shape', 'host-labels', 'host-numeric'], 'host-numeric': ['host-numeric'], credentials: ['credentials', 'authority-shape'],
  'path-chars': ['path-chars', 'path-shape'], query: ['query', 'path-shape'], fragment: ['fragment', 'path-shape'], encoding: ['encoding', 'path-shape'], 'handle-alnum': ['handle-alnum', 'handle-digits'], 'handle-digits': ['handle-digits'],
  'origin-chars': ['origin-chars', 'authority-shape'], 'origin-primitive': ['origin-primitive', 'origin-chars'], 'origin-tail': ['origin-tail'], 'authority-parse': ['authority-parse'],
};
test('mutation: every marked guard is present exactly once', () => { for (const n of new Set(markers)) assert.equal(markers.filter((x) => x === n).length, 1, n); assert.ok(markers.length >= 22, `${markers.length} guards`); assert.deepEqual(failures(V), []); });
for (const name of [...new Set(markers)]) {
  test(`mutation: removing guard '${name}' is detected`, () => {
    const m = loadMutant(mutate(LAYER[name] || [name], REPL), `m-${name}`);
    const bad2 = [...failures(m), ...sideEffects(m)];
    if (name === 'backstop') { // defence in depth: every input is typeof-gated and no operation can throw, so this catch is unreachable. Prove equivalence rather than pretend it is covered.
      assert.deepEqual(bad2, [], 'backstop became reachable: add a vector that exercises it'); return;
    }
    assert.ok(bad2.length > 0, `removing ${name}${LAYER[name] ? ' (with its layer)' : ''} went undetected`);
  });
}
test('mutation: the Phase 2B flaw (authority taken from the URL parser) is detected and reproduces the fullwidth-dot acceptance', () => {
  const m = loadMutant(mutate(['authority-parse'], REPL), 'm-phase2b');
  const r = m.validateProfileDestination('https://howdi．example/@alice', O);
  assert.equal(r.ok, true, 'the flawed variant accepts the fullwidth-dot host (this is the bug)');
  assert.equal(V.validateProfileDestination('https://howdi．example/@alice', O).ok, false, 'the real module rejects it');
  assert.ok(failures(m).length > 0);
});
