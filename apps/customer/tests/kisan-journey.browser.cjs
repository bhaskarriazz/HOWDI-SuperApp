// Kisan onboarding journey (real browser), AFTER an account exists:
// role (Kisan) -> language -> location -> Kisan Home, then the saved backend profile is checked.
// NOTE: this runs on a password-created account because the UI signup has no OTP-only entry point yet (open product decision).
// Run: BACKEND_DIR and OUT_DIR env, Chromium path via CHROME env. Requires backend on :5000 (NODE_ENV=test, HOWDI_OTP_DELIVERY=test-file) and Vite on :5173.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const S = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(process.env.BACKEND_DIR || 'backend', '.dev-otp-log.jsonl');
const phone = process.env.PHONE || ('97' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'));
const handle = 'kisan' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0');
const PW = 'Vx7!qLm2#Tz9Ro';
const results = [];
const rec = (step, ok, note = '') => { results.push({ step, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${step}${note ? ' | ' + note : ''}`); };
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
    await p.locator('#hv2-nm').fill('Kisan Test'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
    await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
    rec('2 signup start: 4-digit code screen', await vis(p, 'input[aria-label="Digit 1"]', 10000));
  });
  await step('3', async () => {
    await p.waitForTimeout(300);
    const code = codeFor();
    for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code[i]);
    await p.getByRole('button', { name: 'Verify' }).click();
    rec('3 correct code advances to password', await vis(p, 'input[type=password]', 10000));
    await p.locator('input[type=password]').nth(0).fill(PW);
    await p.locator('input[type=password]').nth(1).fill(PW);
    await p.locator('form').filter({ has: p.locator('input[type=password]') }).locator('button[type=submit]').first().click();
  });
  await step('4', async () => {
    rec('4a account created and handle step shown', await vis(p, '#onb-h', 15000));
    await p.locator('#onb-h').fill(handle);
    await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click(); await p.waitForTimeout(1500);
  });
  await step('5 kisan path', async () => {
    await p.waitForTimeout(800);
    rec('5a role step shows Kisan / Farmer as selectable', await vis(p, 'form[data-howdi-onboarding="role"]', 12000));
    const role = p.locator('form[data-howdi-onboarding="role"]');
    const kisanRadio = role.getByRole('radio', { name: /Kisan/ });
    rec('5b Kisan option is enabled', !(await kisanRadio.isDisabled()));
    await kisanRadio.click();
    await role.locator('button[type=submit]').first().click();
    rec('5c Kisan leads to the language step', await vis(p, 'form[data-howdi-onboarding="kisan-language"]', 12000));
    await p.getByRole('radio', { name: 'Tamil' }).check();
    await p.locator('form[data-howdi-onboarding="kisan-language"] button[type=submit]').click();
    rec('5d language step leads to location', await vis(p, 'form[data-howdi-onboarding="area"]', 12000));
    await p.locator('#onb-area').fill('Warangal');
    await p.locator('form[data-howdi-onboarding="area"] button[type=submit]').click();
    rec('5e onboarding ends on Kisan Home (Namaskaram)', await vis(p, 'text=/Namaskaram/', 15000));
    await p.screenshot({ path: `${S}/b1-shots/kisan-home.png` }).catch(() => {});
  });
  await step('6 saved profile', async () => {
    const tok = await p.evaluate(() => localStorage.getItem('howdiSessionToken'));
    const r = await p.evaluate(async (t) => { const x = await fetch('http://127.0.0.1:5000/api/kisan/profile', { headers: { authorization: 'Bearer ' + t } }); return { s: x.status, j: await x.json() }; }, tok);
    rec('6a backend profile saved: language ta, location Warangal, step DONE', r.s === 200 && r.j.profile.language_code === 'ta' && r.j.profile.location_text === 'Warangal' && r.j.profile.onboarding_step === 'DONE', JSON.stringify(r.j.profile));
  });

  fs.writeFileSync(`${S}/kisan-journey-state.json`, JSON.stringify({ phone, handle, results, api, pageErrors }, null, 2));
  await b.close();
  const fails = results.filter(r => !r.ok).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail | pageErrors=${pageErrors.length}`);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
