// Kisan restore on the SHARED lifecycle: normal, slow, server error, session expired, forbidden, empty state, network failure,
// offline (dropped right after OTP verify, so the restore itself runs offline), and recovery (retry / back online).
// Trigger for every scenario: OTP sign-in of a Kisan account whose onboarding is DONE. The restore read (GET /api/onboarding/state)
// is intercepted per scenario. Real states come from the shared catalog (messages.js), never raw errors.
// Env: OUT_DIR, BACKEND_DIR, DATABASE_URL, CHROME (optional). Backend :5000, Vite :5173, PostgreSQL 54330.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const BACKEND = process.env.BACKEND_DIR || 'backend';
const OUT = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const { Client } = require(path.join(BACKEND, 'node_modules', 'pg'));
const phone = '92' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const handle = 'rst' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const results = [];
const rec = (name, ok, note = '') => { results.push({ name, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const logRows = () => fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((x) => x.phone === phone) : [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForNewCode(before, ms = 60000) {
  const until = Date.now() + ms;
  while (Date.now() < until) { const r = logRows(); if (r.length > before) return r[r.length - 1].code; await sleep(1000); }
  return null;
}
const vis = (p, sel, t = 10000) => p.locator(sel).first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);
const visText = (p, text, t = 12000) => p.getByText(text, { exact: false }).locator('visible=true').first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);
const renderedText = async (p, text, t = 15000) => { const until = Date.now() + t; while (Date.now() < until) { const ok = await p.evaluate((x) => (document.body.innerText || '').includes(x), text).catch(() => false); if (ok) return true; await sleep(200); } return false; };
const hasText = async (p, text) => (await p.getByText(text, { exact: false }).count()) > 0;

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1' });
  await db.connect();
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  await p.addInitScript(() => { window.__lc = []; const rec = () => { const v = [...document.querySelectorAll('[data-lc-state]')].map((e) => e.getAttribute('data-lc-state')).join(','); if (window.__lc[window.__lc.length - 1] !== v) window.__lc.push(v); }; const start = () => { if (document.documentElement) new MutationObserver(rec).observe(document.documentElement, { subtree: true, childList: true, attributes: true }); }; if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start); });
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  p.on('console', (m) => { if (m.text().includes('kr-trace')) console.log('CONSOLE', m.type(), m.text().slice(0, 300)); });
  console.log('PHONE', phone);

  // ---- bootstrap: a passwordless Kisan account with onboarding DONE (signup, Skip, handle, Kisan, Tamil, Warangal)
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 20000 });
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
  await p.getByRole('button', { name: 'Create an account' }).first().click(); await sleep(400);
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await sleep(400);
  await p.locator('#hv2-nm').fill('Restore Tester'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
  await vis(p, 'input[aria-label="Digit 1"]'); await sleep(300);
  const c0 = await waitForNewCode(0);
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(c0[i]);
  await p.getByRole('button', { name: 'Verify' }).click();
  await vis(p, 'button:has-text("Skip for now")');
  await p.getByRole('button', { name: 'Skip for now' }).click();
  await vis(p, '#onb-h', 35000);
  await p.locator('#onb-h').fill(handle);
  await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click();
  await p.locator('form[data-howdi-onboarding="role"]').waitFor({ timeout: 35000 }); await sleep(400);
  await p.locator('form[data-howdi-onboarding="role"]').getByRole('radio', { name: /Kisan/ }).click();
  await p.locator('form[data-howdi-onboarding="role"] button[type=submit]').first().click();
  await vis(p, 'form[data-howdi-onboarding="kisan-language"]', 35000);
  await p.getByRole('radio', { name: 'Tamil' }).check();
  await p.locator('form[data-howdi-onboarding="kisan-language"] button[type=submit]').click();
  await vis(p, 'form[data-howdi-onboarding="area"]', 35000);
  await p.locator('#onb-area').fill('Warangal');
  await p.locator('form[data-howdi-onboarding="area"] button[type=submit]').click();
  rec('bootstrap: Kisan account reaches Kisan Home', await visText(p, 'Namaskaram', 35000));
  const tok = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
  const userJson = await p.evaluate(() => localStorage.getItem('howdiUser'));
  const u = (await db.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0];
  rec('bootstrap: passwordless (password_enabled=false)', (await db.query(`SELECT password_enabled FROM users WHERE id=$1`, [u.id])).rows[0].password_enabled === false);

  // ---- one scenario = log out, then OTP sign-in with the restore read shaped by `mode`
  // Each scenario starts like a fresh device: app storage cleared, the app opened at its root, the sign-in screen showing.
  const logout = async () => {
    await ctx.setOffline(false);
    await p.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} });
    await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 20000 }).catch(() => {});
    for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(500); }
    await vis(p, '#hv2-id', 35000);
  };
  // App launch with the stored session (no new sign-in): the restore runs on mount.
  const launchSession = async () => {
    await p.evaluate(([t, u]) => { try { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('howdiSessionToken', t); localStorage.setItem('howdiUser', u); } catch {} }, [tok, userJson]);
    await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  };
  // The OTP request cooldown is 60 s per phone, so every scenario waits it out before asking for a new code.
  const otpLogin = async (onVerify) => {
    await sleep(75000);
    const before = logRows().length;
    if (!(await p.getByRole('button', { name: 'Log in with a code' }).first().isVisible().catch(() => false))) { await p.screenshot({ path: path.join(OUT, 'debug-restore-login.png') }).catch(() => {}); console.log('DEBUG buttons', (await p.getByRole('button').allInnerTexts()).join(' | ').slice(0, 400)); }
    await p.getByRole('button', { name: 'Log in with a code' }).click();
    await p.locator('#hv2-op').fill(phone);
    await p.getByRole('button', { name: 'Send code' }).click();
    if (!(await vis(p, 'input[aria-label="Digit 1"]', 35000))) { console.log('DEBUG no code screen', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /code|Send|Log in/i.test(b.innerText)).map((b) => ({ t: b.innerText.slice(0, 40), dis: b.disabled, vis: b.getBoundingClientRect().height > 0 }))))); }
    const code = await waitForNewCode(before, 60000);
    if (!code) { await p.screenshot({ path: path.join(OUT, 'debug-otp-null.png') }).catch(() => {}); console.log('DEBUG no code, text:', (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400)); }
    for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code[i]);
    if (onVerify) await onVerify();
    await p.getByRole('button', { name: 'Verify' }).click();
  };
  // Restore read interception. mode: ok | slow | 500 | 401 | 403 | empty | abort
  let mode = 'ok';
  await p.route('**/api/onboarding/state', async (route) => {
    if (mode === 'ok') return route.continue();
    if (mode === 'slow') { await sleep(4000); return route.continue(); }
    if (mode === 'abort') return route.abort('internetdisconnected');
    if (mode === 'offlineAbort') { mode = 'ok'; await ctx.setOffline(true); return route.abort('internetdisconnected'); }
    if (mode === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'success', state: null }) });
    const code = { 500: 500, 401: 401, 403: 403 }[mode];
    return route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify({ status: 'error', message: 'x' }) });
  });
  const leaks = async () => (await p.locator('body').innerText().catch(() => '')).match(/Failed to fetch|TypeError|NetworkError|undefined|\[object/i);

  const only = (process.env.SCEN || '').split(',').filter(Boolean);
  const want = (k) => only.length === 0 || only.includes(k);
  // S1 normal restore
  await logout(); mode = 'ok';
  if (want('S1')) { await otpLogin();
  const s1ok = await renderedText(p, 'Namaskaram', 35000);
  if (!s1ok) { console.log('DEBUG S1 pillar', await p.evaluate(() => document.querySelector('.howdi-app') && document.querySelector('.howdi-app').getAttribute('data-active-pillar')), 'zen-screens', await p.evaluate(() => [...document.querySelectorAll('[data-zen-screen],[data-screen-id],[data-testid^="G"],[data-testid^="K"]')].map((e) => e.getAttribute('data-zen-screen') || e.getAttribute('data-screen-id') || e.getAttribute('data-testid')).slice(0, 8))); }
  if (!s1ok) { console.log('DEBUG S1 fail text', (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400), 'lc', JSON.stringify(await p.evaluate(() => window.__lc))); }
  await sleep(800);
  const s1Left = await p.evaluate(() => [...document.querySelectorAll('[data-lc-state]')].map((e) => e.getAttribute('data-lc-state')).filter((x) => ['slow', 'loading', 'serverError', 'networkError', 'offline', 'sessionExpired', 'notAllowed'].includes(x)));
  rec('S1 normal restore: Kisan Home (Namaskaram), no lingering status or spinner', s1ok && s1Left.length === 0, JSON.stringify(s1Left));
  }

  // S2 slow
  if (want('S2')) {
  await logout(); mode = 'slow';
  await otpLogin();
  await sleep(1500); console.log('DEBUG S2 body', (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)); await p.screenshot({ path: path.join(OUT, 'debug-s2.png') }).catch(() => {});
  await renderedText(p, 'Namaskaram', 35000);
  rec('S2 slow restore shows the shared slow message (recorded during the wait)', await p.evaluate(() => (window.__lc || []).some((x) => x.split(',').includes('slow'))));
  rec('S2 slow restore then completes to Kisan Home', await renderedText(p, 'Namaskaram', 35000));

  }
  // S3 server error, then retry after recovery
  if (want('S3')) {
  await logout(); mode = '500';
  await otpLogin();
  rec('S3 server error shows the shared server-error message', await visText(p, 'Something went wrong on our side', 35000));
  if (!(await hasText(p, 'Something went wrong on our side'))) { console.log('DEBUG S3 pageErrors', JSON.stringify(pageErrors.slice(0, 3))); console.log('DEBUG S3 lc', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('[data-lc-state]')].map((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { st: el.getAttribute('data-lc-state'), cls: el.className, box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], vis: cs.visibility, disp: cs.display, op: cs.opacity, txt: el.textContent.slice(0, 80) }; })))); }
  rec('S3 server error shows no raw error text', !(await leaks()));
  mode = 'ok';
  await p.getByRole('button', { name: 'Try again' }).first().click();
  rec('S3 Try again after recovery reaches Kisan Home', await visText(p, 'Namaskaram', 35000));

  }
  // S4 session expired (401)
  if (want('S4')) {
  await logout(); mode = '401';
  await otpLogin();
  rec('S4 401 shows the shared "session ended" message', await visText(p, 'Your session ended', 35000));
  rec('S4 401 does not show Kisan Home', !(await hasText(p, 'Namaskaram')));

  }
  // S5 forbidden (403)
  if (want('S5')) {
  mode = '403'; await launchSession();
  rec('S5 403 shows the shared "no access" message (not session expired)', await visText(p, "You don't have access to this", 35000));

  }
  // S6 empty onboarding state: nothing to restore, no banner, no error
  if (want('S6')) {
  mode = 'empty'; await launchSession();
  await sleep(2500);
  rec('S6 empty onboarding state: no restore banner, no raw error', !(await hasText(p, 'Something went wrong')) && !(await hasText(p, 'Namaskaram')) && !(await leaks()));

  }
  // S7 network failure (request dropped while online), then recovery by Try again
  if (want('S7')) {
  mode = 'abort'; await launchSession();
  rec('S7 network failure shows the shared "couldn\'t reach" message', await visText(p, "Couldn't reach HOWDI", 35000));
  mode = 'ok';
  const tryAgain = p.getByRole('button', { name: 'Try again' }).first();
  const hasTry = await tryAgain.waitFor({ state: 'visible', timeout: 35000 }).then(() => true).catch(() => false);
  rec('S7 the shared message offers Try again', hasTry);
  if (hasTry) await tryAgain.click().catch(() => {});
  rec('S7 Try again after network recovery reaches Kisan Home', await visText(p, 'Namaskaram', 35000));

  }
  // S8 offline: the restore read is cut off by the network (offline at that moment), then back online -> automatic repeat (no button).
  if (want('S8')) {
  mode = 'offlineAbort';
  await launchSession();
  rec('S8 offline restore shows the shared offline message', await visText(p, "You're offline", 35000));
  await ctx.setOffline(false);
  rec('S8 back online: the restore repeats and reaches Kisan Home without a button press', await renderedText(p, 'Namaskaram', 35000));

  }
  rec('no page errors during restore scenarios', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  fs.writeFileSync(`${OUT}/restore-states.json`, JSON.stringify({ phone, handle, results, pageErrors }, null, 2));
  await b.close(); await db.end();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
