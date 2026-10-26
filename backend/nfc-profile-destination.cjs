'use strict';
// NFC profile-destination validator (fresh implementation, Phase 2C contract, 26 Oct 2026).
// A pure, dependency-free check that decides ONE thing: is this string a safe HOWDI public-profile navigation destination?
// It does not read the environment, the clock, the network or any storage, and it has no side effects. It does not verify identity,
// create accounts, follow anyone, grant consent or permissions, or mint tokens. A valid result is only a destination; the server still
// decides what that profile may show to the viewer. NFC use must stay user-initiated (no hardware or QR code in this module).
//
// Design rule (the Unicode-normalisation finding): every decision is taken on the RAW string, before any URL parser. The WHATWG URL parser
// folds fullwidth/ideographic dots, fullwidth letters and IDNA forms into ASCII, so it is never used as an authorisation source.
// Configuration boundary (Phase 2C medium correction): validateProfileDestination(input, allowedOrigin) takes the origin as a PRIMITIVE STRING.
// Any non-string second argument (object, Proxy, getter bag, array, boxed String) is rejected by `typeof` alone: no property is read, no trap or getter
// runs, nothing is coerced. A caller that holds an options object must read the string itself in trusted code (see the README adapter).
// Guard lines carry a `// G:<name>` marker so the test suite can remove each one and prove it matters.

const MAX_INPUT = 2048;
const HANDLE_RE = /^[a-z0-9._]{3,30}$/; // existing public-username grammar (connect-home-k5a.cjs USERNAME_RE and others)
// Handles that every known registration path already refuses (Connect profile save, Connect social-profile save, Vibe creator).
// The four other Vibe-only names (administrator, shop, works, learn, vibe, creator, moderator, api) are deliberately NOT here:
// Connect allows them, so rejecting them could exclude a valid public profile.
const COMMON_RESERVED_HANDLES = Object.freeze(['admin', 'help', 'hpay', 'howdi', 'official', 'payments', 'root', 'security', 'support', 'system']);

const fail = (code) => Object.freeze({ ok: false, code });
const LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

// Splits "https://authority/rest" on the raw text. No parser, no decoding. Returns null when the scheme is not https.
function splitAbsolute(input) {
  if (input.length < 8 || input.slice(0, 8).toLowerCase() !== 'https://') return null; // G:scheme
  const rest = input.slice(8);
  let end = rest.length;
  for (let i = 0; i < rest.length; i += 1) { const c = rest[i]; if (c === '/' || c === '?' || c === '#' || c === '\\') { end = i; break; } }
  return { authority: rest.slice(0, end), tail: rest.slice(end) };
}

// Strict raw-authority check: ASCII LDH labels, optional :443, no credentials. Returns { host } or { code }.
function parseAuthority(authority) {
  if (/[^\x00-\x7f]/.test(authority)) return { code: 'AUTHORITY_NON_ASCII' }; // G:authority-ascii
  if (authority.includes('@')) return { code: 'CREDENTIALS' }; // G:credentials
  const m = /^([A-Za-z0-9.-]+)(?::([0-9]+))?$/.exec(authority);
  if (m === null) return { code: 'AUTHORITY' }; // G:authority-shape
  if (m[2] !== undefined && m[2] !== '443') return { code: 'PORT' }; // G:port
  const host = m[1];
  if (host.length > 253) return { code: 'AUTHORITY' };
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL_RE.test(l))) return { code: 'AUTHORITY' }; // G:host-labels
  if (/^[0-9]+$/.test(labels[labels.length - 1])) return { code: 'AUTHORITY' }; // G:host-numeric
  return { host: host.toLowerCase() };
}

// allowedOrigin must be exactly https://<ascii-host>[:443][/]. Mandatory: there is no default and no localhost fallback.
function validateAllowedOrigin(origin) {
  try {
    if (typeof origin !== 'string' || origin.length === 0 || origin.length > 300) return fail('ORIGIN_CONFIG'); // G:origin-primitive
    if (/[^\x21-\x7e]/.test(origin)) return fail('ORIGIN_CONFIG'); // G:origin-chars
    const parts = splitAbsolute(origin);
    if (parts === null) return fail('ORIGIN_CONFIG');
    if (parts.tail !== '' && parts.tail !== '/') return fail('ORIGIN_CONFIG'); // G:origin-tail
    const a = parseAuthority(parts.authority);
    if (a.code !== undefined) return fail('ORIGIN_CONFIG');
    return Object.freeze({ ok: true, host: a.host, origin: `https://${a.host}` });
  } catch { return fail('ORIGIN_CONFIG'); }
}

function validateProfileDestination(input, allowedOrigin) {
  try {
    const cfg = validateAllowedOrigin(allowedOrigin); // primitive string only: no property access, no coercion
    if (cfg.ok !== true) return fail('ORIGIN_CONFIG'); // G:origin-required
    if (typeof input !== 'string' || input.length === 0) return fail('INPUT');
    if (input.length > MAX_INPUT) return fail('INPUT'); // G:length
    if (/^\s|\s$/.test(input)) return fail('WHITESPACE'); // G:whitespace
    let path;
    if (input[0] === '/') {
      if (input[1] === '/') return fail('SCHEME'); // protocol-relative //host/...
      path = input;
    } else {
      const parts = splitAbsolute(input);
      if (parts === null) return fail('SCHEME');
      const a = parseAuthority(parts.authority); // G:authority-parse
      if (a.code !== undefined) return fail(a.code);
      if (a.host !== cfg.host) return fail('ORIGIN_MISMATCH'); // G:origin-exact
      path = parts.tail;
    }
    if (/[^\x21-\x7e]/.test(path)) return fail('CHARACTERS'); // G:path-chars
    if (path.includes('?')) return fail('QUERY'); // G:query
    if (path.includes('#')) return fail('FRAGMENT'); // G:fragment
    if (path.includes('%')) return fail('ENCODING'); // G:encoding
    const m = /^\/@([A-Za-z0-9._]+)$/.exec(path);
    if (m === null) return fail('PATH'); // G:path-shape (also rejects trailing slash, extra segments, backslash, dot-segments, other routes)
    const handle = m[1].toLowerCase();
    if (!HANDLE_RE.test(handle)) return fail('HANDLE'); // G:handle-grammar
    if (!/[a-z0-9]/.test(handle)) return fail('HANDLE'); // G:handle-alnum
    if (/^[0-9]+$/.test(handle.replace(/[._]/g, ''))) return fail('HANDLE'); // G:handle-digits
    if (COMMON_RESERVED_HANDLES.includes(handle)) return fail('RESERVED'); // G:reserved
    return Object.freeze({ ok: true, handle, path: `/@${handle}`, url: `${cfg.origin}/@${handle}` });
  } catch { return fail('INPUT'); } // G:backstop
}

module.exports = Object.freeze({ validateProfileDestination, validateAllowedOrigin, COMMON_RESERVED_HANDLES, HANDLE_RE, MAX_INPUT });
