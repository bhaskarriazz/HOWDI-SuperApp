// SR-01 test guard, preloaded into the server under test with NODE_OPTIONS=--require. It refuses every outbound HTTP(S)
// request to a non-loopback host (so a regression can never reach a real payment provider) and records the attempt in
// SR01_EGRESS_LOG so the suite can assert that none happened. Test-only; never loaded by the application itself.
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const LOG = process.env.SR01_EGRESS_LOG;
const loopback = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
function hostOf(args) {
  const a = args[0];
  if (typeof a === 'string' || a instanceof URL) { try { return new URL(String(a)).hostname; } catch { return ''; } }
  if (a && typeof a === 'object') return String(a.hostname || a.host || '').split(':')[0];
  return '';
}
for (const mod of [http, https]) {
  for (const fn of ['request', 'get']) {
    const orig = mod[fn];
    mod[fn] = function guarded(...args) {
      const host = hostOf(args);
      if (host && !loopback.has(host)) {
        if (LOG) { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${fn} ${host}\n`); } catch { /* ignore */ } }
        throw new Error(`SR-01 test guard: outbound request to ${host} refused`);
      }
      return orig.apply(this, args);
    };
  }
}
