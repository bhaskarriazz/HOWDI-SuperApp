// Minimal static file server for the local demo frontend (SPA fallback to index.html). Local demo only; binds 127.0.0.1.
const http = require('http'); const fs = require('fs'); const path = require('path');
const dist = process.argv[2]; const port = Number(process.argv[3] || 5173);
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  let p = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (p.endsWith('/')) p += 'index.html';
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`serve-static: http://127.0.0.1:${port} -> ${dist}`));
