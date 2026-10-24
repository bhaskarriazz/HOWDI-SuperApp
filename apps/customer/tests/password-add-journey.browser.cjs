// Add-password proof (real browser): passwordless account -> Account/Security -> Add a password -> OTP login still works -> password login works.
// DB checks at each stage (password_enabled, password_hash). OTP codes are read from the test log, never printed.
// Env: OUT_DIR, BACKEND_DIR, DATABASE_URL, CHROME (optional). Backend :5000, Vite :5173, PostgreSQL 54330.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const BACKEND = process.env.BACKEND_DIR || 'backend';
const OUT = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const { Client } = require(path.join(BACKEND, 'node_modules', 'pg'));
const API = 'http://127.0.0.1:5000';
const phone = '93' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const NEW_PW = 'Nakshatra-Quill-58!';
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

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1' });
  await db.connect();
  const dbRow = async () => (await db.query(`SELECT id, password_enabled, password_hash IS NULL AS hash_null, password_hash LIKE 'scrypt$%' AS scrypt_shape FROM users WHERE phone = $1`, [phone])).rows[0];

  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  console.log('PHONE', phone);

  // 1. Passwordless account via the normal create-account path, Skip for now
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 20000 });
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
  await p.getByRole('button', { name: 'Create an account' }).first().click(); await sleep(400);
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await sleep(400);
  await p.locator('#hv2-nm').fill('Add Password Test'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
  await vis(p, 'input[aria-label="Digit 1"]');
  await sleep(300);
  const signupCode = (await waitForNewCode(0));
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(signupCode[i]);
  await p.getByRole('button', { name: 'Verify' }).click();
  await vis(p, 'button:has-text("Skip for now")');
  await p.getByRole('button', { name: 'Skip for now' }).click();
  await vis(p, '#onb-h', 15000);
  // Finish onboarding for this (non-Kisan) account so the Account screens are reachable: handle, then a non-Kisan role, then any confirm step.
  for (let i = 0; i < 10; i++) {
    const interests = p.locator('.howdi-onb-root:visible').first();
    if (await interests.isVisible().catch(() => false)) {
      const done = interests.getByRole('button', { name: /^(Continue|Done|Finish|Skip|Not now|Start|Save)/ }).first();
      if (await done.isVisible().catch(() => false)) await done.click().catch(() => {});
      else break;
      await sleep(1200);
      continue;
    }
    const form = p.locator('form[data-howdi-onboarding]:visible').first();
    if (!(await form.isVisible().catch(() => false))) break;
    const kind = await form.getAttribute('data-howdi-onboarding');
    if (kind === 'handle') { await p.locator('#onb-h').fill('apt' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0')); }
    if (kind === 'role') {
      const radios = form.getByRole('radio');
      const n = await radios.count();
      for (let k = 0; k < n; k++) { const t = await radios.nth(k).innerText().catch(() => ''); const lab = await radios.nth(k).getAttribute('aria-label').catch(() => ''); if (!/Kisan/i.test(t + (lab || ''))) { await radios.nth(k).click({ force: true }).catch(() => {}); break; } }
    }
    await form.locator('button[type=submit]').first().click().catch(() => {});
    await sleep(1200);
  }
  const s1 = await dbRow();
  rec('1 passwordless account exists: password_enabled=false, password_hash NULL', s1 && s1.password_enabled === false && s1.hash_null === true, JSON.stringify(s1));

  // 2. Account / Security -> Add a password appears only for a passwordless account
  const sessionOk = await p.evaluate(() => !!localStorage.getItem('howdiSessionToken'));
  rec('2a session stored after the passwordless signup', sessionOk);
  await p.evaluate(() => { location.hash = '#zenmod=home&zen=G20'; });
  const rowShown = await visText(p, 'Not added · you sign in with a code', 15000);
  rec('2b Account / Security shows Password: Not added (passwordless)', rowShown);
  if (!rowShown) { await p.screenshot({ path: `${OUT}/debug-2b.png` }).catch(() => {}); console.log('DEBUG TEXT', (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600)); }

  // 3. Open Add a password: request code on open, then code -> password -> confirm -> add
  const before = logRows().length;
  await p.locator('*:visible', { hasText: 'Not added · you sign in with a code' }).last().click();
  rec('3a Add a password sheet opens', await visText(p, 'Add a password', 8000));
  const addCode = await waitForNewCode(before, 60000);
  rec('3b security code issued to the phone (value not shown)', /^[0-9]{4}$/.test(addCode || ''));
  for (let i = 0; i < 4; i++) await p.locator('input[inputmode="numeric"]').first().type(addCode[i]);
  const sheet = p.locator('[data-testid="G20-add-password"]');
  await sheet.getByRole('button', { name: 'Continue' }).click();
  await vis(p, 'input[type=password]');
  const pwInputs = p.locator('input[type=password]');
  await pwInputs.nth(0).fill(NEW_PW);
  await pwInputs.nth(1).fill(NEW_PW);
  await sheet.getByRole('button', { name: 'Add password' }).click();
  rec('3c success: "Password added" shown', await sheet.getByText('Password added', { exact: false }).waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false));

  // 4. DB after add: enabled, valid hash
  const s2 = await dbRow();
  rec('4 DB after add: password_enabled=true, valid scrypt hash', s2 && s2.password_enabled === true && s2.hash_null === false && s2.scrypt_shape === true, JSON.stringify(s2));

  // 5. Logout (as the app does), then OTP login still works
  const token1 = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
  await p.evaluate(async (t) => { await fetch('http://127.0.0.1:5000/api/auth/logout', { method: 'POST', headers: { authorization: 'Bearer ' + t } }); }, token1);
  await p.evaluate(() => { localStorage.removeItem('howdiSessionToken'); localStorage.removeItem('howdiUser'); try { sessionStorage.setItem('howdiPostLogout', '1'); } catch {} });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await vis(p, '#hv2-id', 20000);
  const beforeOtp = logRows().length;
  await p.getByRole('button', { name: 'Log in with a code' }).click();
  await p.locator('#hv2-op').fill(phone);
  await p.getByRole('button', { name: 'Send code' }).click();
  await vis(p, 'input[aria-label="Digit 1"]', 15000);
  const loginCode = await waitForNewCode(beforeOtp, 60000);
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(loginCode[i]);
  await p.getByRole('button', { name: 'Verify' }).click();
  await sleep(2500);
  const tokenOtp = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
  rec('5a OTP login still works after adding a password', !!tokenOtp);

  // 6. Logout, then password login works
  await p.evaluate(async (t) => { await fetch('http://127.0.0.1:5000/api/auth/logout', { method: 'POST', headers: { authorization: 'Bearer ' + t } }); }, tokenOtp);
  await p.evaluate(() => { localStorage.removeItem('howdiSessionToken'); localStorage.removeItem('howdiUser'); try { sessionStorage.setItem('howdiPostLogout', '1'); } catch {} });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await vis(p, '#hv2-id', 20000);
  await p.locator('#hv2-id').fill(phone);
  await p.locator('#hv2-pw').fill(NEW_PW);
  await p.getByRole('button', { name: /^Log in$/ }).first().click();
  await sleep(2500);
  const tokenPw = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
  rec('6a password login works after adding a password', !!tokenPw);
  const pwOk = await p.evaluate(async (t) => (await fetch('http://127.0.0.1:5000/api/onboarding/state', { headers: { authorization: 'Bearer ' + t } })).status, tokenPw);
  rec('6b password session is accepted by the server (200)', pwOk === 200, 'status ' + pwOk);

  // 7. A second add is refused (the account already has a password)
  const again = await p.evaluate(async (t) => (await fetch('http://127.0.0.1:5000/api/auth/password/add/request', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: '{}' })).status, tokenPw);
  rec('7 a second add is refused (409)', again === 409, 'status ' + again);

  rec('8 no page errors during the journey', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  fs.writeFileSync(`${OUT}/password-add-journey.json`, JSON.stringify({ phone, results, pageErrors }, null, 2));
  await b.close(); await db.end();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
