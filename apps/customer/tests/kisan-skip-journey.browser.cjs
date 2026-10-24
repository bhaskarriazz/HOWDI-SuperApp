// TRUE passwordless Kisan journey (real browser, no password ever set):
// create account -> OTP -> Set password: "Skip for now" (offline first, then retried) -> handle -> Kisan -> language -> location
// -> Kisan Home -> logout -> OTP login -> Kisan Home and saved profile restored -> password login refused safely.
// DB checks go straight to PostgreSQL (password_enabled / password_hash) at each stage. OTP codes are read from the test log, never printed.
// Env: OUT_DIR (screenshots + results), BACKEND_DIR (OTP log + node_modules/pg), CHROME (optional).
// Backend on :5000 (NODE_ENV=test, HOWDI_OTP_DELIVERY=test-file), Vite on :5173, disposable PostgreSQL on 54330.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const BACKEND = process.env.BACKEND_DIR || 'backend';
const OUT = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const { Client } = require(path.join(BACKEND, 'node_modules', 'pg'));
const API = 'http://127.0.0.1:5000';
const phone = '94' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const handle = 'kskip' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0');
const results = [];
const rec = (name, ok, note = '') => { results.push({ name, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const logRows = () => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((x) => x.phone === phone);
const latestCode = () => { const r = logRows(); return r.length ? r[r.length - 1].code : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForNewCode(before, ms = 60000) {
  const until = Date.now() + ms;
  while (Date.now() < until) { if (logRows().length > before) return latestCode(); await sleep(1000); }
  return null;
}
const vis = (p, sel, t = 10000) => p.locator(sel).first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);
const visText = (p, text, t = 12000) => p.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1' });
  await db.connect();
  const dbRow = async () => (await db.query(`SELECT id, password_enabled, password_hash IS NULL AS hash_null FROM users WHERE phone = $1`, [phone])).rows[0];

  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  const apiLog = []; p.on('response', (r) => { if (r.url().includes('/api/')) apiLog.push(r.status() + ' ' + new URL(r.url()).pathname); });
  console.log('PHONE', phone);

  // 1. Intro -> login
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 20000 });
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
  rec('1 intro completes to the login screen', await vis(p, '#hv2-id'));
  rec('1b login offers "Log in with a code instead" (no password-reset wording)', await visText(p, 'Log in with a code instead', 3000) && !(await p.getByText('Forgot password', { exact: false }).count()));

  // 2. Create account -> OTP
  await p.getByRole('button', { name: 'Create an account' }).first().click(); await sleep(400);
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await sleep(400);
  await p.locator('#hv2-nm').fill('Skip Passwordless'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
  rec('2 signup start shows the 4-digit code screen', await vis(p, 'input[aria-label="Digit 1"]'));
  await sleep(300);
  const code = latestCode();
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code[i]);
  await p.getByRole('button', { name: 'Verify' }).click();

  // 3. Set password is OPTIONAL: copy, Skip for now, offline first
  rec('3a Set password screen shows with a "Skip for now" action', await visText(p, 'Set your password') && await vis(p, 'button:has-text("Skip for now")'));
  const pageText = await p.locator('form.hv2-screen').innerText().catch(() => '');
  rec('3b Set password copy does not say a password is required', !/required|must|mandatory/i.test(pageText), pageText.replace(/\s+/g, ' ').slice(0, 120));
  await ctx.setOffline(true);
  await p.getByRole('button', { name: 'Skip for now' }).click();
  const offlineMsg = await p.locator('.lc, .hv2-note').first().innerText({ timeout: 8000 }).catch(() => '');
  rec('3c offline Skip shows the shared lifecycle message (not a silent failure)', /offline|reach HOWDI|confirm|connection/i.test(offlineMsg), offlineMsg.slice(0, 100));
  const afterOffline = await dbRow();
  rec('3d offline failure created no account state', !afterOffline, afterOffline ? 'row exists' : 'no row');
  await ctx.setOffline(false);
  await p.getByRole('button', { name: 'Skip for now' }).click();
  rec('3e after reconnecting, Skip for now continues to Handle', await vis(p, '#onb-h', 15000));

  // 4. DB at the skip point
  const d = await dbRow();
  rec('4 DB: password_enabled = false AND password_hash IS NULL (no generated credential)', d && d.password_enabled === false && d.hash_null === true, JSON.stringify(d));

  // 5. Handle -> Kisan -> language -> location -> Kisan Home
  await p.locator('#onb-h').fill(handle);
  await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click();
  await p.locator('form[data-howdi-onboarding="role"]').waitFor({ timeout: 15000 });
  await p.waitForTimeout(400);
  const role = p.locator('form[data-howdi-onboarding="role"]');
  await role.getByRole('radio', { name: /Kisan/ }).click();
  await role.locator('button[type=submit]').first().click();
  rec('5a Kisan leads to the language step', await vis(p, 'form[data-howdi-onboarding="kisan-language"]', 15000));
  await p.getByRole('radio', { name: 'Tamil' }).check();
  await p.locator('form[data-howdi-onboarding="kisan-language"] button[type=submit]').click();
  rec('5b language saved, then the location step', await vis(p, 'form[data-howdi-onboarding="area"]', 15000));
  await p.locator('#onb-area').fill('Warangal');
  await p.locator('form[data-howdi-onboarding="area"] button[type=submit]').click();
  rec('5c onboarding ends on Kisan Home', await visText(p, 'Namaskaram', 15000));
  await p.screenshot({ path: `${OUT}/kisan-skip-home.png` }).catch(() => {});
  const tok1 = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
  const prof1 = await p.evaluate(async (t) => (await (await fetch('http://127.0.0.1:5000/api/kisan/profile', { headers: { authorization: 'Bearer ' + t } })).json()).profile, tok1);
  rec('5d Kisan profile saved: ta / Warangal / DONE', prof1.language_code === 'ta' && prof1.location_text === 'Warangal' && prof1.onboarding_step === 'DONE', JSON.stringify(prof1));

  // 6. Logout exactly as the app's handleLogout does: POST /api/auth/logout, clear local token and user, set the post-logout flag, reload.
  const lo = await p.evaluate(async (t) => (await fetch('http://127.0.0.1:5000/api/auth/logout', { method: 'POST', headers: { authorization: 'Bearer ' + t } })).status, tok1);
  rec('6a logout accepted by the server (200)', lo === 200, 'status ' + lo);
  await p.evaluate(() => { localStorage.removeItem('howdiSessionToken'); localStorage.removeItem('howdiUser'); try { sessionStorage.setItem('howdiPostLogout', '1'); } catch {} });
  const oldSession = await p.evaluate(async (t) => (await fetch('http://127.0.0.1:5000/api/onboarding/state', { headers: { authorization: 'Bearer ' + t } })).status, tok1);
  rec('6b the old session is rejected (401)', oldSession === 401, 'status ' + oldSession);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await sleep(1500);
  rec('6c back at the login screen after logout', await vis(p, '#hv2-id', 20000));

  const before = logRows().length;
  await p.getByRole('button', { name: 'Log in with a code instead' }).click();
  await p.locator('#hv2-op').fill(phone);
  await p.getByRole('button', { name: 'Send code' }).click();
  rec('7a code screen after sending a login code', await vis(p, 'input[aria-label="Digit 1"]', 15000));
  const code2 = await waitForNewCode(before, 60000);
  rec('7b a new login code was issued to the phone (value not shown)', /^[0-9]{4}$/.test(code2 || ''));
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code2[i]);
  await p.getByRole('button', { name: 'Verify' }).click();
  const restored = await visText(p, 'Namaskaram', 20000);
  rec('7c OTP login restores Kisan Home (Namaskaram)', restored, 'api after login: ' + apiLog.filter((x) => /onboarding|kisan|otp\/verify|auth\/login/.test(x)).slice(-6).join(', '));
  await p.screenshot({ path: `${OUT}/kisan-skip-restored.png` }).catch(() => {});

  // 8. Restored state and safety after restore
  const tok2 = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
  const prof2 = await p.evaluate(async (t) => (await (await fetch('http://127.0.0.1:5000/api/kisan/profile', { headers: { authorization: 'Bearer ' + t } })).json()).profile, tok2);
  rec('8a restored Kisan profile equals the saved one', JSON.stringify(prof2) === JSON.stringify(prof1), JSON.stringify(prof2));
  const pwLogin = await p.evaluate(async (ph) => { const r = await fetch('http://127.0.0.1:5000/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: ph, password: 'Vx7!qLm2#Tz9Ro' }) }); return { s: r.status, j: await r.json().catch(() => ({})) }; }, phone);
  rec('8b password login fails safely (no password exists): 401, no token', pwLogin.s === 401 && !pwLogin.j.token, `status ${pwLogin.s}`);
  const d2 = await dbRow();
  rec('8c DB still has no password after the whole journey', d2 && d2.password_enabled === false && d2.hash_null === true);
  rec('8d no page errors during the journey', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));

  fs.writeFileSync(`${OUT}/kisan-skip-journey.json`, JSON.stringify({ phone, handle, results, pageErrors }, null, 2));
  await b.close(); await db.end();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
