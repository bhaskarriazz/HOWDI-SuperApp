// Minimal static file server for the local demo frontend (SPA fallback to index.html). LOCAL DEMO ONLY: binds 127.0.0.1.
// Path containment (CW2 findings R3): a request can only read files inside the CANONICAL distribution root. Two layers:
//   1. lexical gate (safeResolve) — rejects malformed percent-encoding, null bytes and encoded-separator traversal with 400;
//   2. canonical gate — the target and the SPA fallback are resolved with fs.realpathSync, so a symlink inside dist pointing to a
//      sibling/parent file resolves outside the real root and is rejected with 403; it is never read or served.
// Read errors answer 500; a path inside the root that does not exist falls back to index.html. Exports the resolver and the server
// so the validator reuses the exact same implementation; still runnable as a script: `node serve-static.cjs <dist> <port>`.
const http = require('http'); const fs = require('fs'); const path = require('path');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

// Lexical gate: map a request URL to a path under `root`, or null if it is malformed or lexically escapes `root`.
function safeResolve(root, reqUrl) {
  const resolvedRoot = path.resolve(root);
  let decoded;
  try { decoded = decodeURIComponent(new URL(reqUrl, 'http://127.0.0.1').pathname); }
  catch { return null; }                                   // malformed percent-encoding (decodeURIComponent throws)
  if (decoded.indexOf('\0') !== -1) return null;           // null byte
  const full = path.resolve(resolvedRoot, '.' + (decoded.startsWith('/') ? decoded : '/' + decoded));
  if (full !== resolvedRoot && !full.startsWith(resolvedRoot + path.sep)) return null; // lexically escapes the root
  return full;
}

function createStaticServer(dist) {
  const realRoot = fs.realpathSync(path.resolve(dist));    // canonical root (symlinks in the root path itself resolved once)
  const withinRoot = (real) => real === realRoot || real.startsWith(realRoot + path.sep);
  const indexReal = (() => { try { const ir = fs.realpathSync(path.join(realRoot, 'index.html')); return withinRoot(ir) ? ir : null; } catch { return null; } })();
  return http.createServer((req, res) => {
    const lexical = safeResolve(realRoot, req.url);
    if (lexical === null) { res.writeHead(400, { 'content-type': 'text/plain' }); res.end('bad request'); return; }
    let real = null; try { real = fs.realpathSync(lexical); } catch { real = null; } // resolves symlinks → catches filesystem escape
    let serve = null;
    if (real === null) serve = indexReal;                               // not found / broken symlink → SPA fallback (canonical index)
    else if (!withinRoot(real)) { res.writeHead(403, { 'content-type': 'text/plain' }); res.end('forbidden'); return; } // escapes real root
    else { let st = null; try { st = fs.statSync(real); } catch { st = null; } serve = (!st || st.isDirectory()) ? indexReal : real; }
    if (serve === null) { res.writeHead(500, { 'content-type': 'text/plain' }); res.end('error'); return; }
    const stream = fs.createReadStream(serve);
    stream.on('error', () => { if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' }); res.end('error'); });
    stream.once('open', () => { res.writeHead(200, { 'content-type': TYPES[path.extname(serve)] || 'application/octet-stream' }); stream.pipe(res); });
  });
}

module.exports = { safeResolve, createStaticServer };

if (require.main === module) {
  const dist = process.argv[2]; const port = Number(process.argv[3] || 5173);
  if (!dist) { console.error('serve-static: usage: node serve-static.cjs <dist-dir> [port]'); process.exit(2); }
  createStaticServer(dist).listen(port, '127.0.0.1', () => console.log(`serve-static: http://127.0.0.1:${port} -> ${fs.realpathSync(path.resolve(dist))}`));
}
