const { chromium } = require('playwright-core');
const fs = require('fs'); const path = require('path');
const ROOT = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad';
const OTP_LOG = path.join(ROOT, 'wt-int/backend/.dev-otp-log.jsonl');
const phone = '98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const PW = 'Vx7!qLm2#Tz9Ro';
const res = []; const OUTD = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int/docs/handover/review/role-selection'; const log = [];
const ok = (n, c, note = '') => { res.push([n, !!c, note]); console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (note ? ' | ' + note : '')); };
const codeFor = () => { const l = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map(x => JSON.parse(x)).filter(x => x.phone === phone); return l[l.length - 1].code; };
(async () => {
  const SCHEME = process.env.SCHEME || 'light';
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: SCHEME })).newPage(); p.setDefaultTimeout(10000);
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 20000 });
  for (let i = 0; i < 6; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) { await bt.click().catch(() => {}); } await p.waitForTimeout(800); }
  await p.getByRole('button', { name: 'Create an account' }).first().click();
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click();
  await p.locator('#hv2-nm').fill('Asha Kumar'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
  await p.locator('input[aria-label="Digit 1"]').waitFor(); await sleep(300);
  const c = codeFor(); for (let k = 0; k < 4; k++) await p.locator(`input[aria-label="Digit ${k + 1}"]`).fill(c[k]);
  await p.getByRole('button', { name: 'Verify' }).click();
  await p.locator('input[type=password]').nth(0).waitFor();
  await p.locator('input[type=password]').nth(0).fill(PW); await p.locator('input[type=password]').nth(1).fill(PW);
  await p.locator('form').filter({ has: p.locator('input[type=password]') }).locator('button[type=submit]').first().click();
  await p.locator('#onb-h').waitFor(); await p.locator('#onb-h').fill('ashat' + Math.floor(Math.random() * 1e5));
  await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').click();
  await p.getByRole('radiogroup', { name: 'How will you use HOWDI?' }).waitFor();
  await p.screenshot({ path: path.join(ROOT, 'seq', 'role-390-light.png') });
  const cont = p.locator('form[data-howdi-onboarding="role"] button[type=submit]');
  for (const w of [390, 768, 1280, 1440]) {
    await p.setViewportSize({ width: w, height: 900 }); await sleep(400);
    await p.screenshot({ path: path.join(OUTD, `${SCHEME}-${w}-none.png`) }); log.push(`${SCHEME}-${w}-none`);
    await p.getByRole('radio', { name: 'Personal' }).click(); await sleep(250);
    await p.screenshot({ path: path.join(OUTD, `${SCHEME}-${w}-personal-selected.png`) }); log.push(`${SCHEME}-${w}-personal-selected`);
    await p.getByRole('radio', { name: 'Personal' }).click(); await sleep(150);
    await p.getByRole('radio', { name: 'Worker' }).click(); await sleep(250);
    await p.screenshot({ path: path.join(OUTD, `${SCHEME}-${w}-worker-selected.png`) }); log.push(`${SCHEME}-${w}-worker-selected`);
    await p.getByRole('radio', { name: 'Worker' }).click(); await sleep(150);
    await p.getByRole('radio', { name: 'Personal' }).click(); await sleep(150);
  }
  fs.writeFileSync(path.join(OUTD, `capture-log-${SCHEME}.json`), JSON.stringify(log, null, 2));
  await b.close();
})().catch(e => { console.error('FATAL', e.message.slice(0, 300)); process.exit(1); });
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
