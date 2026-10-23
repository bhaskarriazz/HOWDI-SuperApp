// B1-01 verification (OTP path): create a synthetic account through the real signup endpoints, sign out
// everywhere through the API, then sign back in with a one-time code in a real browser and require Home
// (not the last Zen screen, and no repeated onboarding). Also asserts the server rejects the revoked token.
// Run: BACKEND_DIR=<backend> CHROME=<chromium> node apps/customer/tests/otp-relogin.browser.cjs
// Requires backend on :5000 (NODE_ENV=test, HOWDI_OTP_DELIVERY=test-file) and Vite on :5173.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const BACKEND = process.env.BACKEND_DIR || path.join(__dirname, '..', '..', '..', 'backend');
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const API = 'http://127.0.0.1:5000';
const PW = 'Vx7!qLm2#Tz9Ro';
const phone = '98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const results = [];
const rec = (step, ok, note = '') => { results.push({ step, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${step}${note ? ' | ' + note : ''}`); };
const codeFor = () => { const l = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map(x => JSON.parse(x)).filter(x => x.phone === phone); return l.length ? l[l.length - 1].code : null; };
const post = async (p, body, token) => { const r = await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };

(async () => {
  const st = await post('/api/auth/signup/start', { phone });
  await new Promise(r => setTimeout(r, 300));
  await post('/api/auth/signup/verify', { signup_token: st.json.signup_token, code: codeFor() });
  const done = await post('/api/auth/signup/complete', { signup_token: st.json.signup_token, name: 'Otp Check', password: PW });
  rec('account created through signup', done.status === 201, 'status ' + done.status);
  const oldToken = done.json.token;

  const out = await post('/api/auth/logout-all-devices', {}, oldToken);
  rec('sign out everywhere accepted (200)', out.status === 200, 'status ' + out.status);
  const rejected = await fetch(API + '/api/shop/wishlist', { headers: { authorization: 'Bearer ' + oldToken } }).then(r => r.status).catch(() => -1);
  rec('revoked session token rejected (401)', rejected === 401, 'status ' + rejected);

  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('howdiIntroSeen', '1'); localStorage.setItem('howdiWelcomeSeen', '1'); } catch (e) {} });
  const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('One identity.', { exact: false }).first().waitFor({ timeout: 25000 }).catch(() => {});
  for (let i = 0; i < 6; i++) { const btn = p.getByRole('button', { name: /^Continue|^Skip/ }).first(); if (await btn.isVisible({ timeout: 3000 }).catch(() => false)) { await btn.click(); await p.waitForTimeout(700); } else break; }
  // A fresh browser with no session opens the Shop guest view; open sign-in from the header account control.
  if (!(await p.locator('#hv2-id').isVisible({ timeout: 2000 }).catch(() => false))) await p.locator('.howdi-global-account').first().click({ force: true }).catch(() => {});
  if (!(await p.locator('#hv2-id').isVisible({ timeout: 2000 }).catch(() => false))) await p.getByRole('button', { name: /^Log in$/ }).first().click().catch(() => {});
  await p.locator('#hv2-id').waitFor({ timeout: 10000 }).catch(() => {});
  rec('login screen visible after sign out', await p.locator('#hv2-id').isVisible().catch(() => false));

  await p.getByRole('button', { name: /Get a one-time code instead/ }).first().click().catch(() => {});
  await p.locator('#hv2-op').fill(phone).catch(() => {});
  await p.getByRole('button', { name: /Send|Get code|Continue/ }).first().click().catch(() => {});
  await p.waitForTimeout(1500);
  const code = codeFor() || '';
  rec('one-time code delivered to test log', code.length === 4, `length ${code.length}`);
  for (let i = 0; i < 4; i++) await p.getByLabel(`Digit ${i + 1}`).first().fill(code[i] || '').catch(() => {});
  await p.getByRole('button', { name: /^Verify$/ }).first().click().catch(() => {});

  const home = await p.getByText(/Good (morning|afternoon|evening), /).first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const h = await p.locator('h1,h2').allInnerTexts().then(a => a.slice(0, 3)).catch(() => []);
  rec('OTP sign-in lands on Home', home, JSON.stringify(h));
  rec('OTP sign-in does not show the last Zen screen', !h.some(t => /Security & recovery/.test(t)));
  rec('no uncaught page errors', errors.length === 0, errors.length ? errors[0].slice(0, 120) : '');
  await b.close();

  const pass = results.filter(r => r.ok).length;
  console.log(`SUMMARY ${pass} pass, ${results.length - pass} fail | phone ${phone}`);
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error('FATAL', e.message.slice(0, 200)); process.exit(1); });
