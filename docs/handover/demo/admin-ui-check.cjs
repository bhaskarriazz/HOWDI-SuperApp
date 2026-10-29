#!/usr/bin/env node
// Browser check of the Admin "Staff admin roles" screen (ADM-UI-S22-01) against the running demo backend.
// Serves apps/admin/dist with an /api proxy to the backend, signs in through the real sign-in screen (operator-bootstrapped
// founder: activation, password, authenticator enrolment, recovery codes), then exercises the explicit-permission picker.
'use strict';
const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const S = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad';
const W = S + '/wt-int/backend'; const DIST = S + '/wt-int/apps/admin/dist';
const { Pool } = require(W + '/node_modules/pg'); const lib = require(W + '/admin-staff.cjs'); const { NONMONEY } = require(W + '/admin-authz.cjs');
const { chromium } = require('playwright');
const env = Object.fromEntries(fs.readFileSync(S + '/demo-rt/env.sh', 'utf8').split('\n').filter((l) => l.startsWith('export ')).map((l) => { const [k, ...v] = l.slice(7).split('='); return [k, v.join('=')]; }));
const API = 'http://127.0.0.1:5066'; const OUT = S + '/demo/admin-ui'; fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };
const results = []; const rec = (step, ok, note = '') => { results.push({ step, ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} ${step}${note ? ' — ' + note : ''}`); };
(async () => {
  // static + proxy
  const srv = http.createServer((req, res) => {
    if (req.url.startsWith('/api/')) { const p = http.request(API + req.url, { method: req.method, headers: { ...req.headers, host: '127.0.0.1:5066' } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }); p.on('error', () => { res.writeHead(502); res.end(); }); req.pipe(p); return; }
    let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0].split('#')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  }); await new Promise((r) => srv.listen(5177, '127.0.0.1', r)); const UI = 'http://127.0.0.1:5177';
  // operator bootstrap: a founder invited with the non-money catalogue; activation then runs through the real API/UI path
  const su = new Pool({ connectionString: env.ORG_TEST_SUPERUSER_URL, max: 2 }); const run = Date.now().toString(36).slice(-5);
  const inv = 'inv-' + crypto.randomBytes(24).toString('hex'); const code = 'STF-UI' + run.toUpperCase().slice(0, 6); const email = `ui.founder.${run}@demo.example.test`; const PW = 'Demo-Journey-2026!x';
  const row = (await su.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,invite_token_hash,invite_expires_at,status) VALUES($1,$2,'UI Demo Founder','founder',$3,NOW()+interval '24 hours','invited') RETURNING id`, [code, email, crypto.createHash('sha256').update(inv).digest('hex')])).rows[0];
  for (const a of NONMONEY) await su.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE) ON CONFLICT DO NOTHING`, [row.id, a]);
  const act = await fetch(API + '/api/admin/staff/activate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: inv, password: PW }) }); rec('founder activation (API, one-time token)', act.status === 200, String(act.status));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(UI + '/#/', { waitUntil: 'networkidle' });
  await page.fill('#si-e', email); await page.fill('#si-p', PW); await page.click('button[type=submit]');
  await page.waitForSelector('[data-testid=enroll-secret] code', { timeout: 15000 }); const secret = (await page.textContent('[data-testid=enroll-secret] code')).trim();
  rec('sign-in → authenticator enrolment shows the secret once', /^[A-Z2-7]{32}$/.test(secret));
  await page.screenshot({ path: OUT + '/01-enrol-1280.png' });
  await page.fill('#en-c', String(lib.totp(lib.unb32(secret), lib.stepNow()))); await page.click('button[type=submit]');
  await page.waitForSelector('[data-testid=recovery-codes] code', { timeout: 15000 }); const nCodes = await page.locator('[data-testid=recovery-codes] code').count(); rec('recovery codes shown once (8)', nCodes === 8, String(nCodes));
  await page.screenshot({ path: OUT + '/02-recovery-codes-1280.png' });
  await page.click('button[type=submit]'); await page.waitForTimeout(800);
  await page.goto(UI + '/#/staff-roles', { waitUntil: 'networkidle' }); await page.waitForSelector('[data-testid=st-count]', { timeout: 15000 });
  rec('Staff admin roles screen loads for the founder', /0 of 40/.test(await page.textContent('[data-testid=st-count]')), await page.textContent('[data-testid=st-count]'));
  // default role (support) is organisation-bound: no organisation id yet → the picker explains, nothing ticked
  const hint1 = await page.textContent('body'); rec('organisation-bound role: asks for the organisation id before offering permissions; nothing pre-ticked', /organisation id/i.test(hint1) && /0 of 40/.test(hint1));
  await page.selectOption('#st-r', 'super_admin'); await page.waitForSelector('[data-testid=st-picker] input[type=checkbox]', { timeout: 10000 });
  const boxes = page.locator('[data-testid=st-picker] input[type=checkbox]'); const total = await boxes.count(); const checked = await page.locator('[data-testid=st-picker] input[type=checkbox]:checked').count();
  rec('super_admin: the founder\'s own platform permissions are offered as checkboxes, none pre-ticked', total > 0 && checked === 0, `offered=${total} ticked=${checked}`);
  await page.screenshot({ path: OUT + '/03-picker-empty-1280.png', fullPage: true });
  rec('invite button disabled with no permission chosen', await page.locator('button.btn.primary:has-text("Invite with 0")').isDisabled());
  await boxes.nth(0).check(); await boxes.nth(1).check(); await boxes.nth(2).check();
  rec('ticking three permissions updates the count', /3 of 40/.test(await page.textContent('[data-testid=st-count]')), await page.textContent('[data-testid=st-count]'));
  const refBtn = page.locator('[data-testid=st-tick-reference]'); const refLabel = await refBtn.textContent(); await refBtn.click();
  const afterRef = await page.locator('[data-testid=st-picker] input[type=checkbox]:checked').count(); const m = refLabel.match(/Tick the (\d+)/);
  rec('"Tick the N reference permissions you hold" ticks exactly N (capped at 40), as a deliberate action', m && afterRef === Number(m[1]) && afterRef <= 40, `${refLabel.trim()} → ticked=${afterRef}`);
  await page.screenshot({ path: OUT + '/04-picker-reference-1280.png', fullPage: true });
  await page.click('button:has-text("Clear")'); rec('Clear empties the list again', (await page.locator('[data-testid=st-picker] input[type=checkbox]:checked').count()) === 0);
  await page.selectOption('#st-r', 'founder'); await page.waitForTimeout(300);
  rec('switching role empties the list (no carry-over)', /0 of 40/.test(await page.textContent('[data-testid=st-count]')) && /second Founder can only be invited/.test(await page.textContent('body')));
  // real invite from the screen: super_admin with two explicit permissions → activation token shown once; the server issued exactly those grants
  await page.selectOption('#st-r', 'super_admin'); await page.waitForSelector('[data-testid=st-picker] input[type=checkbox]');
  await page.fill('#st-e', `ui.invitee.${run}@demo.example.test`); await page.fill('#st-n', 'UI Invitee');
  const labels = await page.locator('[data-testid=st-picker] li label').allTextContents(); const want = ['staff.read', 'audit.read'];
  for (const w of want) { const i = labels.findIndex((l) => l.trim().startsWith(w + ' ')); if (i >= 0) await boxes.nth(i).check(); }
  await page.click('button.btn.primary:has-text("Invite with 2")'); await page.waitForSelector('[data-testid=st-token] code', { timeout: 15000 });
  const invitee = (await su.query(`SELECT s.id, s.staff_code, array_agg(g.action ORDER BY g.action) AS actions FROM howdi_staff s LEFT JOIN howdi_staff_grants g ON g.staff_id=s.id AND g.revoked_at IS NULL WHERE s.email=$1 GROUP BY s.id`, [`ui.invitee.${run}@demo.example.test`])).rows[0];
  rec('invite from the screen → activation token shown once; the server holds exactly the two chosen grants', Boolean(invitee) && JSON.stringify(invitee.actions) === JSON.stringify(['audit.read', 'staff.read']), invitee ? `${invitee.staff_code} ${invitee.actions.join(',')}` : 'no row');
  await page.screenshot({ path: OUT + '/05-invited-1280.png', fullPage: true });
  // Permissions panel of the invited person: add one more permission the founder holds
  await page.click(`li:has-text("${invitee.staff_code}") button:has-text("Permissions")`); await page.waitForSelector('[data-testid=st-add-grant] select', { timeout: 10000 });
  await page.selectOption('[data-testid=st-add-grant] select', 'users.read.masked'); await page.click('[data-testid=st-add-grant] button:has-text("Add")'); await page.waitForTimeout(800);
  const after = (await su.query(`SELECT array_agg(g.action ORDER BY g.action) a FROM howdi_staff_grants g WHERE g.staff_id=$1 AND g.revoked_at IS NULL`, [invitee.id])).rows[0].a;
  rec('"Add a permission you hold" grants one more explicit permission (POST /grants)', JSON.stringify(after) === JSON.stringify(['audit.read', 'staff.read', 'users.read.masked']), after.join(','));
  await page.screenshot({ path: OUT + '/06-permissions-panel-1280.png', fullPage: true });
  // the screen loaded fresh at each approved width, with the picker open and the invitee's Permissions panel open
  for (const [w, h] of [[390, 844], [768, 1024], [1280, 900], [1440, 900]]) {
    const p2 = await ctx.newPage(); await p2.setViewportSize({ width: w, height: h });
    const sess = await page.evaluate(() => sessionStorage.getItem('howdi-admin-session-v1')); // sessionStorage is per tab: carry the signed-in session into the fresh tab
    await p2.goto(UI + '/#/staff-roles'); await p2.evaluate((t) => sessionStorage.setItem('howdi-admin-session-v1', t), sess); await p2.reload({ waitUntil: 'networkidle' }); await p2.waitForSelector('[data-testid=st-count]', { timeout: 15000 });
    await p2.selectOption('#st-r', 'super_admin'); await p2.waitForSelector('[data-testid=st-picker] input[type=checkbox]');
    await p2.click(`li:has-text("${invitee.staff_code}") button:has-text("Permissions")`); await p2.waitForSelector('[data-testid=st-add-grant] select', { timeout: 10000 });
    const ov = await p2.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, w: document.documentElement.clientWidth }));
    rec(`${w}px: no horizontal overflow with the picker and a Permissions panel open`, ov.scrollW <= ov.w + 1, `scrollWidth=${ov.scrollW}`);
    await p2.screenshot({ path: OUT + `/07-staff-roles-${w}.png`, fullPage: true }); await p2.close();
  }
  rec('no page errors in the browser console', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close(); srv.close(); await su.end();
  fs.writeFileSync(OUT + '/results.json', JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
  console.log('failures', results.filter((r) => !r.ok).length);
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
})().catch((e) => { console.error('UI CHECK ERROR', e && e.stack || e); process.exit(2); });
