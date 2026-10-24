// B1 signup journey (real browser): intro -> signup -> 4-digit verify -> password -> @username -> onboarding -> Home -> sign out -> re-login.
// Run: BACKEND_DIR and OUT_DIR env, Chromium path via CHROME env. Requires backend on :5000 (NODE_ENV=test, HOWDI_OTP_DELIVERY=test-file) and Vite on :5173.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const S = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(process.env.BACKEND_DIR || 'backend', '.dev-otp-log.jsonl');
const phone = process.env.PHONE || ('98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'));
const handle = 'ashat' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0');
const PW = 'Vx7!qLm2#Tz9Ro';
const results = [];
const rec = (step, ok, note = '') => { results.push({ step, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${step}${note ? ' | ' + note : ''}`); };
const shot = (p, name) => p.screenshot({ path: `${S}/b1-shots/${name}.png` }).catch(() => {});
const codeFor = () => { const l = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map(x => JSON.parse(x)).filter(x => x.phone === phone); return l.length ? l[l.length - 1].code : null; };
const vis = (p, sel, t = 8000) => p.locator(sel).first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);
const step = async (name, fn) => { try { return await fn(); } catch (e) { rec(name, false, 'exception: ' + e.message.split('\n')[0].slice(0, 140)); return false; } };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const pageErrors = []; p.on('pageerror', e => pageErrors.push(e.message));
  const api = []; p.on('response', r => { if (r.url().includes('/api/')) api.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  console.log('PHONE', phone, 'HANDLE', handle);
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });

  await step('1', async () => {
    rec('1a intro screen renders', await vis(p, 'text=Discover everything', 20000));
    for (let i = 0; i < 3; i++) { await p.getByRole('button', { name: /^(Continue|Get Started)/ }).first().click(); await p.waitForTimeout(700); }
    rec('1b intro completes to login screen', await vis(p, '#hv2-id'));
  });
  await step('2', async () => {
    await p.getByRole('button', { name: 'Create an account' }).first().click(); await p.waitForTimeout(500);
    await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await p.waitForTimeout(500);
    await p.locator('#hv2-nm').fill('Asha Test'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
    await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
    rec('2 signup start: 4-digit code screen (4 boxes)', await vis(p, 'input[aria-label="Digit 1"]', 10000) && (await p.locator('input[aria-label^="Digit"]').count()) === 4);
  });
  await step('3', async () => {
    await p.waitForTimeout(300);
    const code = codeFor();
    rec('3a test delivery recorded a 4-digit code (not shown in UI)', /^[0-9]{4}$/.test(code || ''));
    const wrong = code === '0000' ? '1111' : '0000';
    for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(wrong[i]);
    await p.getByRole('button', { name: 'Verify' }).click(); await p.waitForTimeout(800);
    rec('3b wrong code rejected, still on code screen', (await p.locator('.hv2-note').count()) > 0 && (await p.locator('input[aria-label="Digit 1"]').count()) === 1);
    for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code[i]);
    await p.getByRole('button', { name: 'Verify' }).click();
    rec('3c correct code advances to password', await vis(p, 'input[type=password]', 10000));
    await p.locator('input[type=password]').nth(0).fill(PW);
    await p.locator('input[type=password]').nth(1).fill(PW);
    await p.locator('form').filter({ has: p.locator('input[type=password]') }).locator('button[type=submit]').first().click();
  });
  await step('4', async () => {
    rec('4a account created (complete 201) and handle step shown', await vis(p, '#onb-h', 15000), api.filter(a => a.includes('complete')).join(','));
    await shot(p, 'j05-handle');
    await p.locator('#onb-h').fill(handle);
    await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click(); await p.waitForTimeout(1500);
    rec('4b @username saved (social-profile PATCH)', api.some(a => a.includes('social-profile')), api.filter(a => a.includes('social-profile')).join(','));
  });
  await step('5', async () => {
    const steps = [];
    await p.waitForTimeout(800);
    for (let i = 0; i < 10; i++) {
      const dlg = p.locator('form[data-howdi-onboarding]').first();
      if (await dlg.isVisible().catch(() => false)) {
        const kind = await dlg.getAttribute('data-howdi-onboarding'); steps.push(kind);
        if (kind === 'role') { await dlg.getByRole('radio', { name: 'Personal' }).click(); await p.waitForTimeout(200); }
        await dlg.locator('button[type=submit]').first().click().catch(() => {}); await p.waitForTimeout(900); continue;
      }
      if (await p.getByRole('button', { name: 'Skip', exact: true }).first().isVisible().catch(() => false)) { steps.push('skip-welcome'); await p.getByRole('button', { name: 'Skip', exact: true }).first().click(); await p.waitForTimeout(900); continue; }
      break;
    }
    rec('5 optional onboarding (location/role/interests) completes', steps.length > 0 && !(await p.locator('form[data-howdi-onboarding]').first().isVisible().catch(() => false)), 'steps=' + steps.join('>'));
    await shot(p, 'j06-after-onboarding');
  });
  await step('6', async () => {
    rec('6a Home reached after onboarding (greeting shown)', await vis(p, 'text=/Good (morning|afternoon|evening), /', 12000));
    await shot(p, 'j07-home');
    await p.locator('button[aria-label^="My HOWDI"]').first().click(); await p.waitForTimeout(900);
    await shot(p, 'j07b-my-howdi');
    await p.getByText('Account security & recovery').first().click({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1200);
    const signAll = p.getByText('Sign out of all devices').first();
    const rowOk = await signAll.waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false);
    rec('6b Account security (G20) lists sessions and offers sign out', rowOk);
    await shot(p, 'j07c-security');
    await signAll.click().catch(() => {}); await p.waitForTimeout(600);
    await p.getByRole('button', { name: 'Sign out everywhere' }).first().click({ timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(2000);
    rec('6c server accepted logout-all-devices (200)', api.some(a => a.endsWith('/api/auth/logout-all-devices') && a.startsWith('200')));
    rec('6d signed out: login form shown (Welcome back)', await vis(p, '#hv2-id', 8000));
    await shot(p, 'j09-signed-out');
  });
  await step('7', async () => {
    // Session must be dead server side: a stored bearer token should now be rejected.
    const tok = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
    const r = await p.evaluate(async (t) => (await fetch('http://127.0.0.1:5000/api/shop/wishlist', { headers: { authorization: 'Bearer ' + t } })).status, tok).catch(() => -1);
    rec('7 server rejects the pre-logout session token (401)', r === 401, `status ${r}`);
  });
  await step('8', async () => {
    rec('8a login form visible', await vis(p, '#hv2-id'));
    await p.locator('#hv2-id').fill(phone); await p.locator('#hv2-pw').fill(PW);
    await p.locator('form').filter({ has: p.locator('#hv2-id') }).locator('button[type=submit]').first().click();
    await p.waitForTimeout(2000);
    rec('8b login again returns 200 with a new session', api.filter(a => a.endsWith('/api/auth/login')).slice(-1)[0]?.startsWith('200'));
    rec('8c returning user lands on Home (no repeated onboarding)', await vis(p, 'text=/Good (morning|afternoon|evening), /', 10000) && !(await p.locator('form[data-howdi-onboarding]').first().isVisible().catch(() => false)));
    console.log('DBG8c url', await p.evaluate(()=>location.href), 'h=', JSON.stringify(await p.locator('h1,h2').allInnerTexts().then(a=>a.slice(0,3))), 'zenHash=', await p.evaluate(()=>sessionStorage.length));
    await shot(p, 'j08-login-again');
  });
  await step('9', async () => {
    await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3000);
    rec('9 refresh keeps the session (still signed in)', await vis(p, 'button[aria-label^="My HOWDI"]', 10000));
  });
  fs.writeFileSync(`${S}/b1-journey-state.json`, JSON.stringify({ phone, handle, results, api, pageErrors }, null, 2));
  await b.close();
  const fails = results.filter(r => !r.ok).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail | pageErrors=${pageErrors.length}`);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
