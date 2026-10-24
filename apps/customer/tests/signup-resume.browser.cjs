// Signup resume read (signup/status) on the shared lifecycle, in a real browser.
// R1: a 500 on the resume read shows the shared server-error status with Try again (token kept).
// R2: Try again after recovery returns to the code screen.
// R3: a 404 (pending signup gone) clears the stored token quietly (no status line).
// Env: OUT_DIR, BACKEND_DIR (for the OTP log). Backend :5000, Vite :5173.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const BACKEND = process.env.BACKEND_DIR || 'backend'; const OUT = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = '94' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const results = []; const rec = (n, ok, note = '') => { results.push({ name: n, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${n}${note ? ' | ' + note : ''}`); };
const rows = () => fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((x) => x.phone === phone) : [];
const visText = (p, t, to = 35000) => p.getByText(t, { exact: false }).locator('visible=true').first().waitFor({ state: 'visible', timeout: to }).then(() => true).catch(() => false);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(35000);
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  let mode = 'ok';
  await p.route('**/api/auth/signup/status', (route) => {
    if (mode === 'ok') return route.continue();
    if (mode === 'e500') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: 'error', message: 'x' }) });
    if (mode === 'e404') return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: 'error', message: 'gone' }) });
  });
  // Start a signup so a pending signup token is stored.
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 35000 });
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
  await p.getByRole('button', { name: 'Create an account' }).first().click(); await sleep(400);
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await sleep(400);
  await p.locator('#hv2-nm').fill('Resume Test'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
  await p.locator('input[aria-label="Digit 1"]').first().waitFor({ state: 'visible', timeout: 35000 });
  const before = rows().length;
  for (let i = 0; i < 60 && rows().length <= before; i++) await sleep(1000);
  const code = rows().slice(-1)[0]?.code;
  rec('setup: pending signup token stored', await p.evaluate(() => !!sessionStorage.getItem('howdiSignupToken')));
  // Reload: the app reopens sign-up by itself when a pending signup token is stored, and the resume read runs.
  mode = 'e500';
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 3000 }).catch(() => {});
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
  const r1 = await visText(p, 'Something went wrong on our side');
  if (!r1) { console.log('DEBUG R1', (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500)); await p.screenshot({ path: path.join(OUT, 'debug-r1.png') }); }
  rec('R1 a 500 on resume shows the shared server-error status', r1);
  rec('R1 the pending signup token is kept for a retry', await p.evaluate(() => !!sessionStorage.getItem('howdiSignupToken')));
  mode = 'ok';
  const tryBtn = p.getByRole('button', { name: 'Try again' }).first();
  const hasTry = await tryBtn.waitFor({ state: 'visible', timeout: 35000 }).then(() => true).catch(() => false);
  rec('R2 Try again is offered', hasTry);
  if (hasTry) await tryBtn.click().catch(() => {});
  rec('R2 Try again returns to the code screen', await p.locator('input[aria-label="Digit 1"]').first().waitFor({ state: 'visible', timeout: 35000 }).then(() => true).catch(() => false));
  // R3: a 404 clears the token quietly
  mode = 'e404';
  await p.evaluate(() => sessionStorage.setItem('howdiSignupToken', sessionStorage.getItem('howdiSignupToken') || 'stale-token'));
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 3000 }).catch(() => {});
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
  await sleep(6000);
  rec('R3 a 404 clears the pending signup token', await p.evaluate(() => !sessionStorage.getItem('howdiSignupToken')));
  rec('R3 a 404 shows no status line (no server text, no retry)', !(await visText(p, 'Something went wrong on our side', 1500)) && !(await visText(p, "Couldn't reach HOWDI", 500)) && !(await p.getByText('gone', { exact: true }).locator('visible=true').count()) && !(await p.getByRole('button', { name: 'Try again' }).locator('visible=true').count()));
  rec('no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  fs.writeFileSync(path.join(OUT, 'signup-resume.json'), JSON.stringify({ phone, results, pageErrors }, null, 2));
  await b.close();
  console.log(`SUMMARY ${results.filter((r) => r.ok).length} pass, ${results.filter((r) => !r.ok).length} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
