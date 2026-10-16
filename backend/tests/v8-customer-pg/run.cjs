#!/usr/bin/env node
// V8 customer preview — real-PostgreSQL runner (focused: Learn + role applications + HPay refusal).
//
//   V8C_PG_URL=postgresql://user:pass@host:5432/any_db node backend/tests/v8-customer-pg/run.cjs
//
// V8C_PG_URL only supplies the server + credentials (the role needs CREATEDB). For each NN-*.cjs suite the runner creates a
// brand-new EMPTY scratch database whose name ends in "_preview" (the preview gate requires it), runs the suite against it
// (each suite boots the real backend/server.js, which creates every table itself) and drops it again.
// V8C_LOG_DIR=<dir> additionally writes each suite's complete stdout+stderr and its exit code to <dir>/<suite>.log (raw
// evidence; the console keeps the one-line summary per suite). V8C_ONLY=NN runs one suite; V8C_FORCE_CRASH=early|after-first-pass
// is the negative control (see lib.cjs) and must make the runner report FAIL with exit code 1.
const { Pool } = require('pg');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.V8C_PG_URL;
if (!base) { console.error('V8C_PG_URL is required (a disposable PostgreSQL server; the role needs CREATEDB).'); process.exit(2); }
const withDb = (name) => { const u = new URL(base); u.pathname = '/' + name; return u.toString(); };
(async () => {
  const admin = new Pool({ connectionString: withDb('postgres') });
  const only = process.env.V8C_ONLY;
  const logDir = process.env.V8C_LOG_DIR ? path.resolve(process.env.V8C_LOG_DIR) : null;
  if (logDir) fs.mkdirSync(logDir, { recursive: true });
  const suites = fs.readdirSync(__dirname).filter((f) => /^\d\d-.*\.cjs$/.test(f)).sort().filter((f) => !only || f.startsWith(only));
  let failed = 0;
  for (const f of suites) {
    const db = `howdi_v8c_${f.slice(0, 2)}_${process.pid}_${Date.now().toString(36)}_preview`;
    await admin.query(`CREATE DATABASE "${db}"`);
    try {
      const child = spawn(process.execPath, [path.join(__dirname, f)], { env: { ...process.env, WORKER_PG_URL: withDb(db) }, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
      const code = await new Promise((ok) => child.on('close', ok));
      if (logDir) fs.writeFileSync(path.join(logDir, f.replace(/\.cjs$/, '.log')), `# suite ${f}\n# scratch database ${db}\n# finished ${new Date().toISOString()}\n${out}\n# exit code: ${code}\n`);
      const summary = out.trim().split('\n').slice(-1)[0] || '(no output)';
      if (code !== 0) { failed++; console.log(`FAIL  ${f}  (exit code ${code})\n${out.trim().split('\n').slice(-40).join('\n')}`); }
      else console.log(`PASS  ${f}  ${summary}`);
    } finally {
      // the stopped server may still be closing its connections; retry the drop briefly before giving up
      for (let attempt = 1; ; attempt++) {
        try { await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`); break; }
        catch (e) { if (attempt >= 5) { console.log('could not drop ' + db + ': ' + e.message); break; } await new Promise((r) => setTimeout(r, 1000)); }
      }
    }
  }
  await admin.end();
  console.log(`runner: ${suites.length - failed} suite(s) passed, ${failed} failed; exit code ${failed ? 1 : 0}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
