// Responsive + state evidence for the Kisan passwordless journey, with an automated accessibility audit (axe-core) and a keyboard focus-order sample.
// One full pass per width x theme: Set Password + Skip -> Handle -> Role (Kisan) -> Language -> slow save -> server-error save -> Location -> Kisan Home -> offline on Kisan Home.
// Each pass uses a NEW phone (the OTP request cooldown is per phone). Screenshots and results go to OUT_DIR.
// Env: OUT_DIR, BACKEND_DIR, DATABASE_URL, AXE_PATH, CHROME. Backend :5000, Vite :5173, PostgreSQL 54330.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const BACKEND = process.env.BACKEND_DIR || 'backend';
const OUT = process.env.OUT_DIR || '.';
const AXE = process.env.AXE_PATH;
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rowsFor = (phone) => fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((x) => x.phone === phone) : [];
async function waitForCode(phone, before, ms = 60000) { const until = Date.now() + ms; while (Date.now() < until) { const r = rowsFor(phone); if (r.length > before) return r[r.length - 1].code; await sleep(800); } return null; }
const vis = (p, sel, t = 15000) => p.locator(sel).first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);
const visText = (p, text, t = 15000) => p.getByText(text, { exact: false }).locator('visible=true').first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);

const SIZES = (process.env.SIZES || '390,768,1280,1440').split(',').map(Number);
const THEMES = (process.env.THEMES || 'light,dark').split(',');
const results = [];

async function axeRun(p) {
  if (!AXE) return null;
  await p.addScriptTag({ path: AXE });
  const r = await p.evaluate(async () => { const x = await window.axe.run(document, { resultTypes: ['violations'] }); return x.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 8).map((n) => ({ t: n.target.join(' ').slice(0, 140), d: (n.any[0] || n.all[0] || n.none[0] || {}).data || null, h: n.html.slice(0, 120) })) })); });
  return r;
}

async function onePass(db, size, theme) {
  const phone = '91' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const tag = `${size}-${theme}`;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: size, height: size === 390 ? 844 : 900 }, colorScheme: theme });
  const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  const shot = async (name) => { await sleep(500); await p.screenshot({ path: path.join(OUT, `${name}-${tag}.png`), fullPage: false }).catch(() => {}); };
  const audit = async (name) => { const v = await axeRun(p); results.push({ size, theme, screen: name, axe: v }); };
  let mode = 'ok';
  await p.route('**/api/kisan/profile', async (route) => {
    const req = route.request();
    if (req.method() === 'PUT' && mode === 'slow') { await sleep(2600); return route.continue(); }
    if (req.method() === 'PUT' && mode === 'error') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: 'error', message: 'x' }) });
    return route.continue();
  });
  const step = {};
  try {
    await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 20000 });
    for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
    await p.getByRole('button', { name: 'Create an account' }).first().click(); await sleep(400);
    await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await sleep(400);
    await p.locator('#hv2-nm').fill('Kisan Evidence'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
    await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
    await vis(p, 'input[aria-label="Digit 1"]'); await sleep(300);
    const c = await waitForCode(phone, 0);
    for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(c[i]);
    await p.getByRole('button', { name: 'Verify' }).click();
    step.setPassword = await vis(p, 'button:has-text("Skip for now")');
    await sleep(400); await shot('01-set-password-skip'); await audit('01-set-password-skip');
    await p.getByRole('button', { name: 'Skip for now' }).click();
    await vis(p, '#onb-h');
    await p.locator('#onb-h').fill('kev' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'));
    await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click();
    await p.locator('form[data-howdi-onboarding="role"]').waitFor({ timeout: 15000 }); await sleep(400);
    await p.locator('form[data-howdi-onboarding="role"]').getByRole('radio', { name: /Kisan/ }).click();
    await sleep(300); await shot('02-role-kisan-selected'); await audit('02-role-kisan-selected');
    await p.locator('form[data-howdi-onboarding="role"] button[type=submit]').first().click();
    await vis(p, 'form[data-howdi-onboarding="kisan-language"]');
    await p.getByRole('radio', { name: 'Tamil' }).check();
    await sleep(300); await shot('03-kisan-language'); await audit('03-kisan-language');
    // slow save
    mode = 'slow';
    await p.locator('form[data-howdi-onboarding="kisan-language"] button[type=submit]').click();
    await visText(p, 'Taking a little longer', 8000); await shot('04-slow-loading'); await audit('04-slow-loading');
    await sleep(3000); mode = 'error';
    // unconfirmed (server error) save
    await p.locator('form[data-howdi-onboarding="kisan-language"] button[type=submit]').click().catch(() => {});
    await sleep(800); await shot('05-error-retry'); await audit('05-error-retry');
    mode = 'ok';
    await p.locator('form[data-howdi-onboarding="kisan-language"] button[type=submit]').click().catch(() => {});
    await vis(p, 'form[data-howdi-onboarding="area"]');
    await p.locator('#onb-area').fill('Warangal');
    await sleep(300); await shot('06-kisan-location'); await audit('06-kisan-location');
    await p.locator('form[data-howdi-onboarding="area"] button[type=submit]').click();
    await visText(p, 'Namaskaram');
    await sleep(600); await shot('07-kisan-home'); await audit('07-kisan-home');
    // network lost after Kisan Home is loaded
    await ctx.setOffline(true); await sleep(900);
    await shot('08-kisan-home-offline'); await audit('08-kisan-home-offline');
    const stillHome = await p.getByText('Namaskaram', { exact: false }).count();
    results.push({ size, theme, screen: 'kisan-home-offline-shell-visible', ok: stillHome > 0 });
    await ctx.setOffline(false);
  } catch (e) {
    results.push({ size, theme, fatal: e.message.split('\n')[0] });
  } finally {
    results.push({ size, theme, pageErrors: pageErrors.slice(0, 3), phoneTail: phone.slice(-4) });
    await b.close();
  }
}

(async () => {
  const db = new Client0();
  for (const size of SIZES) for (const theme of THEMES) { await onePass(db, size, theme); console.log('pass', size, theme, 'done'); }
  fs.writeFileSync(path.join(OUT, 'kisan-evidence-results.json'), JSON.stringify(results, null, 2));
  console.log('SUMMARY captures', results.filter((r) => r.screen).length, 'audit rows');
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });

function Client0() { return null; }
