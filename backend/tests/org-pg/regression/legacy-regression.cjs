#!/usr/bin/env node
'use strict';
// G1/G2 legacy-regression driver (PR #18 remediation batch 2).
//
// Runs the EXISTING backend regression checks against one checkout and writes a machine-readable summary:
//   G1  the steps of .github/workflows/b1-runtime-gate.yml, each with its real exit code (no `| tee` masking)
//   G2  the existing k5a, k5b and k5e real-PostgreSQL runners, unchanged
// It changes no application code and no other workflow. It is run once for the PR base and once for the PR head;
// tests/org-pg/regression/g1g2.test.cjs then compares the two summaries (no new failures; pre-existing ones reported).
//
//   node legacy-regression.cjs --repo <checkout dir> --label base|head --out <summary.json> --logs <dir> [--groups g1,g2]
// Environment:
//   REGRESSION_PG_URL   postgresql://<role>:<pw>@host:port/postgres  — a DISPOSABLE server; the role needs CREATEDB
//                        (the k5a/k5b runners create and drop one scratch database per suite; G1 and k5e get their own).
//   REGRESSION_NODE_PATH  optional; directory added to NODE_PATH for the B1 scripts (scripts/ci/*.cjs require `pg`,
//                        which the root lockfile does not provide). Applied identically to base and head.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');
const ev = require('./legacy-evidence.cjs');

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : dflt; };
const REPO = path.resolve(arg('repo', process.cwd()));
const LABEL = arg('label', 'head');
const OUT = path.resolve(arg('out', `regression-${LABEL}.json`));
const LOGS = path.resolve(arg('logs', `regression-logs-${LABEL}`));
const GROUPS = new Set(String(arg('groups', 'g1,g2')).split(','));
const PG = process.env.REGRESSION_PG_URL;
if (!PG) { console.error('REGRESSION_PG_URL is required (disposable server, CREATEDB role)'); process.exit(2); }
fs.mkdirSync(LOGS, { recursive: true });

const withDb = (db) => { const u = new URL(PG); u.pathname = `/${db}`; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = spawnSync('git', ['-C', REPO, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
const dirty = spawnSync('git', ['-C', REPO, 'status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }).stdout.trim() !== '';
const { norm } = ev;

function run(cmd, args, { env = {}, log, timeoutMs = 20 * 60e3, cwd = REPO } = {}) {
  return new Promise((resolve) => {
    const out = fs.openSync(path.join(LOGS, log), 'a');
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', out, out] });
    const t = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', (code, signal) => { clearTimeout(t); fs.closeSync(out); resolve(signal ? 124 : code); });
  });
}
const readLog = (log) => { try { return fs.readFileSync(path.join(LOGS, log), 'utf8'); } catch { return ''; } };
function pgClient(url) {
  const { Client } = require(require.resolve('pg', { paths: [path.join(REPO, 'backend'), path.join(__dirname, '..', '..', '..')] }));
  return new Client({ connectionString: url });
}
async function query(url, sql) { const c = pgClient(url); await c.connect(); try { return await c.query(sql); } finally { await c.end(); } }
const psqlAdmin = (sql) => query(withDb('postgres'), sql);
async function freshDb(name) { await psqlAdmin(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`); await psqlAdmin(`CREATE DATABASE "${name}"`); return withDb(name); }
async function waitHttp(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fetch(url); if (r.status === 200) return true; } catch { /* not up */ } await sleep(500); }
  return false;
}
async function portFree(port) { return new Promise((ok) => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(port, '127.0.0.1', () => s.close(() => ok(true))); }); }
function bg(cmd, args, env, log) {
  const out = fs.openSync(path.join(LOGS, log), 'a');
  const child = spawn(cmd, args, { cwd: REPO, env: { ...process.env, ...env }, stdio: ['ignore', out, out], detached: true });
  return { stop: async () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ } await sleep(1500); try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } fs.closeSync(out); } };
}
const nodeTestCounts = (text) => {
  const g = (k) => { const m = text.match(new RegExp(`^[ℹ#] ${k} (\\d+)`, 'm')); return m ? Number(m[1]) : null; };
  return { tests: g('tests'), pass: g('pass'), fail: g('fail'), skipped: g('skipped'), todo: g('todo') };
};
// Failure evidence (see legacy-evidence.cjs): every failing step records what failed and whether that record is complete.
const errorLine = (log, c) => [norm((readLog(log).match(/Error: .+/) || ['exit ' + c])[0])];

async function g1() {
  const steps = [];
  const add = (id, status, extra = {}) => {
    if (status === 'fail' && !extra.evidence) extra.evidence = ev.exitOnly(extra.failures && extra.failures.length ? 'the first error line' : 'the exit code');
    steps.push({ id, status, ...extra }); console.log(`G1 ${LABEL} ${status.toUpperCase()}  ${id}${extra.exit !== undefined ? ` (exit ${extra.exit})` : ''}`); };
  for (const p of [5000, 5173]) if (!(await portFree(p))) { add('ports-5000-5173-free', 'fail', { failures: [`port ${p} busy`] }); return { steps }; }
  const db = `howdi_b1_gate_${LABEL}`;
  const DATABASE_URL = await freshDb(db);
  const env = { DATABASE_URL, PORT: '5000', HOST: '127.0.0.1', JWT_SECRET: 'b1-runtime-ci-only-not-for-production', B1_GATE_PASSWORD: 'GateOnly2026Pass',
    VITE_API_BASE_URL: 'http://127.0.0.1:5000', VITE_HOWDI_BUILD: `B1-REGRESSION-${sha.slice(0, 12)}`,
    ...(process.env.REGRESSION_NODE_PATH ? { NODE_PATH: process.env.REGRESSION_NODE_PATH } : {}) };
  for (const k of ['HOWDI_ORG_DATABASE_URL', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'HOWDI_ADMIN_TOKEN', 'NODE_ENV']) env[k] = undefined;
  const cleanEnv = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined));
  const art = path.join(REPO, 'artifacts', 'b1-runtime');
  fs.rmSync(path.join(REPO, 'artifacts'), { recursive: true, force: true }); fs.mkdirSync(art, { recursive: true });
  let backend = bg(process.execPath, ['backend/server.js'], cleanEnv, 'g1-backend.log');
  let frontend = null;
  try {
    const up = await waitHttp('http://127.0.0.1:5000/api/health', 900e3);
    const schema = up ? (await query(DATABASE_URL, `SELECT count(*)::int n FROM information_schema.columns WHERE table_name='user_preferences' AND column_name='home_preferences'`)).rows[0].n : 0;
    add('backend-boot-and-schema', up && schema === 1 ? 'pass' : 'fail', { failures: up ? (schema === 1 ? [] : ['home_preferences column missing']) : ['backend did not become ready'] });
    let c = await run(process.execPath, ['scripts/ci/b1-postgres-proof.cjs'], { env: cleanEnv, log: 'g1-postgres-proof.log' });
    add('b1-postgres-proof', c === 0 ? 'pass' : 'fail', { exit: c, failures: c === 0 ? [] : errorLine('g1-postgres-proof.log', c) });
    c = await run(process.execPath, ['backend/tests/k5e-pg/run.cjs'], { env: { ...cleanEnv, K5E_PG_URL: DATABASE_URL, K5E_ONLY: '06', HOWDI_CONNECT_REF_SECRET: 'b1-runtime-ci-connect-reference-key' }, log: 'g1-k5e-06-crawl.log' });
    const crawl = readLog('g1-k5e-06-crawl.log');
    const crawled = /06-route-crawl-leak-scan/.test(crawl);
    const crawlEv = ev.crawlEvidence(crawl);
    add('k5e-06-route-crawl', c === 0 && crawled ? 'pass' : 'fail', c === 0 && crawled ? { exit: c, failures: [] } : { exit: c, failures: crawled ? crawlEv.failures : ['crawl suite did not run'], evidence: crawlEv.evidence });
    await backend.stop();
    backend = bg(process.execPath, ['backend/server.js'], cleanEnv, 'g1-backend.log');
    const up2 = await waitHttp('http://127.0.0.1:5000/api/health', 900e3);
    c = up2 ? await run(process.execPath, ['scripts/ci/b1-postgres-restart-proof.cjs'], { env: cleanEnv, log: 'g1-restart-proof.log' }) : 1;
    add('b1-restart-proof', c === 0 ? 'pass' : 'fail', { exit: c, failures: c === 0 ? [] : errorLine('g1-restart-proof.log', c) });
    c = await run(process.execPath, ['scripts/ci/b1-postgres-browser-prep.cjs'], { env: cleanEnv, log: 'g1-browser-prep.log' });
    add('b1-browser-prep', c === 0 ? 'pass' : 'fail', { exit: c, failures: c === 0 ? [] : errorLine('g1-browser-prep.log', c) });
    c = await run('npm', ['run', 'build', '--workspace', 'apps/customer'], { env: cleanEnv, log: 'g1-frontend-build.log' });
    add('customer-build', c === 0 ? 'pass' : 'fail', { exit: c });
    c = await run(process.execPath, ['--test', 'apps/customer/tests/c1-v8-preference.test.mjs', 'apps/customer/tests/c1-dock-negative.test.mjs', 'apps/customer/tests/spark-actions.test.mjs'], { env: cleanEnv, log: 'g1-dock-tests.log' });
    { const t = ev.nodeTestEvidence(readLog('g1-dock-tests.log')); add('server-owned-dock-tests', c === 0 ? 'pass' : 'fail', { exit: c, counts: nodeTestCounts(readLog('g1-dock-tests.log')), failures: c === 0 ? [] : t.failures, ...(c === 0 ? {} : { evidence: t.evidence }) }); }
    c = await run(process.execPath, ['apps/customer/tests/dock-identity.test.mjs'], { env: cleanEnv, log: 'g1-legacy-dock-quarantined.log' });
    add('legacy-localstorage-dock (continue-on-error in B1)', 'info', { exit: c });
    c = await run('npm', ['run', 'check', '--prefix', 'backend'], { env: cleanEnv, log: 'g1-backend-check.log' });
    add('backend-syntax-check', c === 0 ? 'pass' : 'fail', { exit: c });
    frontend = bg('npm', ['run', 'dev', '--workspace', 'apps/customer', '--', '--host', '127.0.0.1', '--strictPort'], cleanEnv, 'g1-frontend.log');
    const fe = await waitHttp('http://127.0.0.1:5173/', 120e3);
    if (!fe) add('playwright-browser-gates', 'fail', { failures: ['frontend did not become ready'] });
    else {
      c = await run('npx', ['playwright', 'test', '--config=scripts/ci/playwright.config.cjs', '--reporter=list'], { env: cleanEnv, log: 'g1-playwright.log' });
      const pw = ev.playwrightEvidence(readLog('g1-playwright.log'));
      const none = pw.failures[0] === 'No tests found';
      add('playwright-browser-gates', c === 0 && !none ? 'pass' : 'fail', { exit: c, counts: pw.counts, failures: c === 0 && !none ? [] : pw.failures, ...(c === 0 && !none ? {} : { evidence: pw.evidence }) });
    }
    c = await run(process.execPath, ['--test', 'backend/tests/home-preferences-routes.test.cjs', 'backend/tests/connect-k5e-identity.test.cjs', 'backend/tests/connect-k5e-routes.test.cjs'], { env: cleanEnv, log: 'g1-identity-auth.log' });
    { const t = ev.nodeTestEvidence(readLog('g1-identity-auth.log')); add('identity-authorization-tests', c === 0 ? 'pass' : 'fail', { exit: c, counts: nodeTestCounts(readLog('g1-identity-auth.log')), failures: c === 0 ? [] : t.failures, ...(c === 0 ? {} : { evidence: t.evidence }) }); }
    c = await run(process.execPath, ['backend/tests/works-worker-hardening.test.cjs'], { env: cleanEnv, log: 'g1-works-harness.log' });
    add('works-worker-hardening (continue-on-error in B1)', 'info', { exit: c });
  } finally {
    if (frontend) await frontend.stop();
    await backend.stop();
    fs.rmSync(path.join(art, 'accounts.json'), { force: true });
    fs.cpSync(art, path.join(LOGS, 'b1-artifacts'), { recursive: true });
    fs.rmSync(path.join(REPO, 'artifacts'), { recursive: true, force: true });
    for (const d of ['playwright-report', 'test-results', 'scripts/ci/playwright-report', 'scripts/ci/test-results']) fs.rmSync(path.join(REPO, d), { recursive: true, force: true });
    await psqlAdmin(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`).catch(() => {});
  }
  return { steps };
}

const { parseRunner } = ev;

async function g2() {
  const suites = [];
  for (const grp of ['k5a', 'k5b']) {
    const log = `g2-${grp}.log`;
    const c = await run(process.execPath, [`backend/tests/${grp}-pg/run.cjs`], { env: { [`${grp.toUpperCase()}_PG_URL`]: withDb('postgres') }, log, timeoutMs: 45 * 60e3 });
    const parsed = parseRunner(readLog(log), grp);
    if (!parsed.length) parsed.push({ group: grp, file: '(runner)', status: 'fail', summary: `runner exit ${c} with no suite results`, failures: [`runner exit ${c}`], evidence: ev.exitOnly('the runner exit code') });
    suites.push(...parsed); console.log(`G2 ${LABEL} ${grp}: runner exit ${c}, ${parsed.length} suites`);
  }
  const k5eDb = `howdi_k5e_${LABEL}`;
  const url = await freshDb(k5eDb);
  const c = await run(process.execPath, ['backend/tests/k5e-pg/run.cjs'], { env: { K5E_PG_URL: url }, log: 'g2-k5e.log', timeoutMs: 45 * 60e3 });
  const parsed = parseRunner(readLog('g2-k5e.log'), 'k5e');
  if (!parsed.length) parsed.push({ group: 'k5e', file: '(runner)', status: 'fail', summary: `runner exit ${c} with no suite results`, failures: [`runner exit ${c}`], evidence: ev.exitOnly('the runner exit code') });
  suites.push(...parsed); console.log(`G2 ${LABEL} k5e: runner exit ${c}, ${parsed.length} suites`);
  await psqlAdmin(`DROP DATABASE IF EXISTS "${k5eDb}" WITH (FORCE)`).catch(() => {});
  for (const s of suites) console.log(`G2 ${LABEL} ${s.status.toUpperCase()}  ${s.group}/${s.file}  ${s.summary.slice(0, 120)}`);
  return { suites };
}

(async () => {
  const summary = { schema: 2, label: LABEL, sha, dirty_tracked_files: dirty, node: process.version, started_at: new Date().toISOString(),
    deviations: process.env.REGRESSION_NODE_PATH ? ['NODE_PATH set for scripts/ci/*.cjs (root lockfile lacks pg)'] : [] };
  if (GROUPS.has('g1')) summary.g1 = await g1();
  if (GROUPS.has('g2')) summary.g2 = await g2();
  summary.finished_at = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(summary, null, 2));
  console.log(`summary written: ${OUT}`);
  // This driver records results; it does not judge them. g1g2.test.cjs decides (no new failures vs base).
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
