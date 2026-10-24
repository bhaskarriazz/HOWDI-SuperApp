// Organisation registration in the app (ORG001 section), real browser + real backend + disposable org database.
// O1 apply -> "Submitted · waiting for review" and the representative declaration is pending.
// O2 a 500 after sending -> "could not confirm", the request is NOT sent again automatically, nothing claims success.
// O3 offline before sending -> nothing is created.
// O4 admin approval (service call as a named test supervisor) -> "verified representative"; after handover and activation
//    the organisation appears under "Your organisations" with the Owner role.
// Env: OUT_DIR, KISAN_TOKEN, KISAN_USER (any signed-in HOWDI account), ORG_DB_URL (howdi_app on the disposable org DB),
//      BACKEND_DIR (for the org modules).
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const OUT = process.env.OUT_DIR || '.';
const BACKEND = process.env.BACKEND_DIR || 'backend';
const { Pool } = require(path.join(BACKEND, 'node_modules', 'pg'));
const { createOrgDb } = require(path.join(BACKEND, 'org', 'org-db.cjs'));
const T = require(path.join(BACKEND, 'org', 'org-tenants.cjs'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const rec = (n, ok, note = '') => { results.push({ name: n, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${n}${note ? ' | ' + note : ''}`); };
const has = (p, t, to = 40000) => p.waitForFunction((x) => document.body && document.body.innerText.includes(x), t, { timeout: to }).then(() => true).catch(() => false);

(async () => {
  const pool = new Pool({ connectionString: process.env.ORG_DB_URL, max: 2 });
  const db = createOrgDb(pool);
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(([t, u]) => { try { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('howdiSessionToken', t); localStorage.setItem('howdiUser', u); sessionStorage.setItem('seeded', '1'); } } catch {} }, [process.env.KISAN_TOKEN, process.env.KISAN_USER]);
  const p = await ctx.newPage(); p.setDefaultTimeout(40000);
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  let mode = 'ok'; let posts = 0;
  await p.route('**/api/v8/org/applications', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    posts += 1;
    if (mode === 'e500') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: 'error', message: 'x' }) });
    return route.continue();
  });
  const open = async () => {
    await p.goto('about:blank');
    await p.goto('http://127.0.0.1:5173/#zenmod=home&zen=ORG001', { waitUntil: 'domcontentloaded' });
    return has(p, 'Register an organisation', 60000);
  };
  const form = () => p.locator('[data-testid="org-register"]').first();
  const fill = async (name) => {
    await form().getByLabel('Organisation name').fill(name);
    await form().getByLabel(/Your position/).fill('Proprietor');
    await form().getByRole('checkbox').check();
  };
  rec('setup: ORG001 shows "Register an organisation"', await open());
  const name1 = 'Lakeside Provisions ' + String(Date.now()).slice(-5);
  // O1 apply
  await fill(name1);
  await form().getByRole('button', { name: 'Submit application' }).click();
  rec('O1 submit confirms the application', await has(p, 'Application submitted'));
  rec('O1 the application is listed as submitted', await has(p, 'Submitted · waiting for review'));
  rec('O1 the representative declaration is pending', await has(p, 'waiting for verification'));
  await p.screenshot({ path: path.join(OUT, 'org-register-submitted.png') }).catch(() => {});
  // O2 500 after sending -> unconfirmed, no automatic resend
  mode = 'e500'; posts = 0;
  await fill('Second Shop ' + String(Date.now()).slice(-5));
  await form().getByRole('button', { name: 'Submit application' }).click();
  rec('O2 an unknown result is shown as "could not confirm"', await has(p, "We couldn't confirm this"));
  await sleep(3000);
  rec('O2 the submit was sent once (no automatic replay)', posts === 1, `posts=${posts}`);
  mode = 'ok';
  // O3 offline before sending -> nothing created
  const before = (await T.myApplications(db, JSON.parse(process.env.KISAN_USER).id || 0).catch(() => null));
  await ctx.setOffline(true);
  const offName = 'Offline Shop ' + String(Date.now()).slice(-5);
  await fill(offName);
  posts = 0;
  await form().getByRole('button', { name: 'Submit application' }).click();
  rec('O3 offline: the shared offline/save-failed message is shown', await has(p, "You're offline") || await has(p, "wasn't saved") || await has(p, 'not saved'));
  await ctx.setOffline(false);
  await sleep(1500);
  const offRows = await db.asAdmin('test.supervisor', async (q) => (await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_tenants WHERE display_name = $1`, [offName])).rows[0].n);
  rec('O3 offline: nothing was created in the organisation database', offRows === 0, `rows=${offRows}`);
  // O4 admin approval, handover, activation (named test supervisor; service layer, as the Admin API would)
  const code = await (async () => {
    const r = await pool.query(`SELECT 1`); void r; // pool alive
    // find the application by its name through the user's own scope is not possible without the id, so use the admin scope
    return db.asAdmin('test.supervisor', async (q) => (await q.query(`SELECT public_code FROM howdi_org.howdi_org_tenants WHERE display_name = $1`, [name1])).rows[0]?.public_code);
  })();
  rec('O4 the application exists in the organisation database', !!code, code || '');
  if (code) {
    const sup = { username: 'test.supervisor', roles: ['org_supervisor'] };
    let s = 'applied'; let n = 0;
    for (const to of ['under_verification', 'approved']) { await T.transitionTenant(db, { admin: sup, code, to, reasonCode: T.REASON_CODES[to][0], expectedStatus: s, idempotencyKey: `ui-key-${Date.now()}-${++n}-xxxxxxxx` }); s = to; }
    await open();
    rec('O4 after approval: "You are the verified representative"', await has(p, 'You are the verified representative'));
    for (const to of ['provisioned', 'handed_over', 'active']) { await T.transitionTenant(db, { admin: sup, code, to, reasonCode: T.REASON_CODES[to][0], expectedStatus: s, idempotencyKey: `ui-key-${Date.now()}-${++n}-xxxxxxxx` }); s = to; }
    await open();
    await has(p, 'Your organisations', 40000);
    const mine = await p.evaluate((nm) => { const sec = [...document.querySelectorAll('section, .zk-sec, div')].find((el) => el.firstElementChild && /^Your organisations/.test(el.firstElementChild.innerText || '')); const row = sec ? [...sec.querySelectorAll('button, [role="button"], .zk-row')].find((r) => (r.innerText || '').includes(nm)) : null; return row ? row.innerText.replace(/\s+/g, ' ') : null; }, name1);
    rec('O4 after activation: listed under "Your organisations" as Owner', !!mine && /Owner/.test(mine), mine || 'row not found');
    await p.screenshot({ path: path.join(OUT, 'org-register-active.png') }).catch(() => {});
  }
  rec('no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  fs.writeFileSync(path.join(OUT, 'org-register.json'), JSON.stringify({ results, pageErrors, before: before ? before.length : null }, null, 2));
  await b.close(); await pool.end();
  console.log(`SUMMARY ${results.filter((r) => r.ok).length} pass, ${results.filter((r) => !r.ok).length} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
