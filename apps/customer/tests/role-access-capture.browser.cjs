// Role selection: keyboard, focus, semantics, error announcement and responsive light/dark captures.
// Programmatic checks in a real browser. A screen reader was NOT run; that stays a separate, recorded gate.
// Env: OUT_DIR (writes shots + results json), BACKEND_DIR (OTP log). Backend :5000, Vite :5173 must be running.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const OUT = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(process.env.BACKEND_DIR || 'backend', '.dev-otp-log.jsonl');
const WIDTHS = [390, 768, 1280, 1440];
const SCHEMES = ['light', 'dark'];
const results = [];
const rec = (name, ok, note = '') => { results.push({ name, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const rnd = () => '96' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const PW = 'Vx7!qLm2#Tz9Ro';

async function reachRoleStep(p, phone, handle) {
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 20000 });
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await p.waitForTimeout(700); }
  await p.getByRole('button', { name: 'Create an account' }).first().click(); await p.waitForTimeout(400);
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await p.waitForTimeout(400);
  await p.locator('#hv2-nm').fill('Role Access'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
  await p.locator('input[aria-label="Digit 1"]').waitFor({ timeout: 12000 });
  await p.waitForTimeout(500);
  const logs = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map((x) => JSON.parse(x)).filter((x) => x.phone === phone);
  const code = logs[logs.length - 1].code;
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code[i]);
  await p.getByRole('button', { name: 'Verify' }).click();
  await p.locator('input[type=password]').first().waitFor({ timeout: 12000 });
  await p.locator('input[type=password]').nth(0).fill(PW); await p.locator('input[type=password]').nth(1).fill(PW);
  await p.locator('form').filter({ has: p.locator('input[type=password]') }).locator('button[type=submit]').first().click();
  await p.locator('#onb-h').waitFor({ timeout: 15000 });
  await p.locator('#onb-h').fill(handle);
  await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click();
  await p.locator('form[data-howdi-onboarding="role"]').waitFor({ timeout: 15000 });
  await p.waitForTimeout(400);
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  fs.mkdirSync(OUT, { recursive: true });

  // ---- Accessibility (one reachable session, light scheme) ----
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
    const p = await ctx.newPage(); p.setDefaultTimeout(10000);
    await reachRoleStep(p, rnd(), 'roleaccess' + Math.floor(Math.random() * 1e5));
    const grid = p.locator('form[data-howdi-onboarding="role"] [role="radiogroup"]');
    rec('A1 radiogroup has an accessible name', (await grid.getAttribute('aria-label')) === 'How will you use HOWDI?');
    const radios = p.locator('form[data-howdi-onboarding="role"] [role="radio"]');
    const names = await radios.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.textContent.trim()));
    rec('A2 all six options expose role=radio with a name', (await radios.count()) === 6, names.join(' | '));
    rec('A3 nothing selected at start (aria-checked=false on all)', (await radios.evaluateAll((els) => els.every((e) => e.getAttribute('aria-checked') === 'false'))));

    // Keyboard: Tab into the group, then Enter selects the focused option.
    let reached = false;
    await p.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
    for (let i = 0; i < 40 && !reached; i++) {
      await p.keyboard.press('Tab');
      reached = await p.evaluate(() => !!document.activeElement?.getAttribute('role') && document.activeElement.getAttribute('role') === 'radio');
    }
    rec('A4 keyboard: Tab reaches a role option', reached);
    const focusedName = await p.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent.trim());
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    const afterEnter = await p.evaluate(() => [...document.querySelectorAll('[role="radio"]')].filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.getAttribute('aria-label') || e.textContent.trim()));
    rec('A5 keyboard: Enter selects the focused option (exactly one checked)', afterEnter.length === 1 && afterEnter[0] === focusedName, `focused=${focusedName}; checked=${afterEnter.join(',')}`);
    const ring = await p.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return { style: s.outlineStyle, width: s.outlineWidth, focusVisible: e.matches(':focus-visible') }; });
    rec('A6 visible keyboard focus: focused option has a non-none outline', ring.style !== 'none' && parseFloat(ring.width) > 0, JSON.stringify(ring));
    const orgDisabled = await p.locator('[role="radio"]', { hasText: 'Organisation' }).first().evaluate((e) => e.getAttribute('aria-disabled') === 'true' || e.hasAttribute('disabled'));
    // Organisation registration is enabled: the option is selectable and leads to the registration screen.
    rec('A7 Organisation is selectable (not aria-disabled)', !orgDisabled);
    const tick = await p.locator('[role="radio"][aria-checked="true"] .rsel-tick').count();
    rec('A8 selected option has a visible tick in addition to colour', tick === 1);

    // Error path: the save fails, the selection is kept, and the error is announced as an alert.
    await p.route('**/api/onboarding/persona', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":"error"}' }));
    await p.locator('form[data-howdi-onboarding="role"] button[type=submit]').click();
    const alert = p.locator('form[data-howdi-onboarding="role"] [role="alert"]');
    await alert.waitFor({ timeout: 8000 }).catch(() => {});
    const alertText = (await alert.count()) ? (await alert.first().textContent()) : '';
    const kept = await p.evaluate(() => [...document.querySelectorAll('[role="radio"]')].some((e) => e.getAttribute('aria-checked') === 'true'));
    // Shared lifecycle: a server error after the request was sent is an unknown result, so it is announced as "could not confirm" (never as a failure), with no automatic replay.
    rec('A9 failed save is announced (role=alert) as unconfirmed and the selection is kept', /We couldn't confirm this/.test(alertText) && kept, alertText.slice(0, 80));
    await p.unroute('**/api/onboarding/persona');
    await ctx.close();
  }

  // ---- Responsive captures: none / Personal / Kisan / Organisation(disabled) at each width and scheme ----
  for (const scheme of SCHEMES) {
    for (const w of WIDTHS) {
      const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme });
      const p = await ctx.newPage(); p.setDefaultTimeout(10000);
      await reachRoleStep(p, rnd(), 'rolecap' + Math.floor(Math.random() * 1e5));
      const dlg = p.locator('form[data-howdi-onboarding="role"]');
      await p.screenshot({ path: `${OUT}/role-${w}-${scheme}-none.png`, fullPage: true }).catch(() => {});
      for (const [label, name] of [['personal', 'Personal'], ['kisan', 'Kisan'], ['organisation', 'Organisation']]) {
        if (label === 'organisation') { await p.screenshot({ path: `${OUT}/role-${w}-${scheme}-organisation-disabled.png`, fullPage: true }).catch(() => {}); continue; }
        await dlg.getByRole('radio', { name: new RegExp(name) }).click();
        await p.waitForTimeout(250);
        await p.screenshot({ path: `${OUT}/role-${w}-${scheme}-${label}.png`, fullPage: true }).catch(() => {});
      }
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      rec(`C ${scheme} ${w}px captured; no horizontal overflow`, !overflow);
      await ctx.close();
    }
  }
  fs.writeFileSync(`${OUT}/role-access-results.json`, JSON.stringify(results, null, 2));
  await b.close();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
})().catch(async (e) => { console.error('FATAL', e.message); process.exit(1); });
