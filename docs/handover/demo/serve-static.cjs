// Minimal static file server for the local demo frontend (SPA fallback to index.html). LOCAL DEMO ONLY: binds 127.0.0.1.
// Path containment (CW2 finding 3): a request can only read files inside the resolved distribution root. Malformed percent
// encoding, null bytes and encoded separators that decode into traversal are rejected with 400; read errors answer 500; a
// path inside the root that does not exist falls back to index.html (SPA). Exports the safe resolver and the server so the
// validator reuses the exact same implementation; still runnable as a script: `node serve-static.cjs <dist> <port>`.
const http = require('http'); const fs = require('fs'); const path = require('path');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

// Resolve a request URL to a real path INSIDE `root`, or null if the path is malformed or escapes `root`.
function safeResolve(root, reqUrl) {
  const resolvedRoot = path.resolve(root);
  let decoded;
  try { decoded = decodeURIComponent(new URL(reqUrl, 'http://127.0.0.1').pathname); }
  catch { return null; }                                   // malformed percent-encoding (decodeURIComponent throws)
  if (decoded.indexOf('\0') !== -1) return null;           // null byte
  const full = path.resolve(resolvedRoot, '.' + (decoded.startsWith('/') ? decoded : '/' + decoded));
  if (full !== resolvedRoot && !full.startsWith(resolvedRoot + path.sep)) return null; // escapes the root
  return full;
}

function createStaticServer(dist) {
  const resolvedRoot = path.resolve(dist);
  const index = path.join(resolvedRoot, 'index.html');
  return http.createServer((req, res) => {
    let p = safeResolve(resolvedRoot, req.url);
    if (p === null) { res.writeHead(400, { 'content-type': 'text/plain' }); res.end('bad request'); return; }
    let st = null; try { st = fs.statSync(p); } catch { st = null; }
    if (!st || st.isDirectory()) p = index;                // SPA fallback, always inside the root
    const stream = fs.createReadStream(p);
    stream.on('error', () => { if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' }); res.end('error'); });
    stream.once('open', () => { res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); stream.pipe(res); });
  });
}

module.exports = { safeResolve, createStaticServer };

if (require.main === module) {
  const dist = process.argv[2]; const port = Number(process.argv[3] || 5173);
  if (!dist) { console.error('serve-static: usage: node serve-static.cjs <dist-dir> [port]'); process.exit(2); }
  createStaticServer(dist).listen(port, '127.0.0.1', () => console.log(`serve-static: http://127.0.0.1:${port} -> ${path.resolve(dist)}`));
}
