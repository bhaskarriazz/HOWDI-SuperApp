const { chromium } = require('playwright-core');
const fs = require('fs'); const path = require('path');
const ROOT = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad';
const OTP_LOG = path.join(ROOT, 'wt-int/backend/.dev-otp-log.jsonl');
const phone = '98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const PW = 'Vx7!qLm2#Tz9Ro';
const res = [];
const ok = (n, c, note = '') => { res.push([n, !!c, note]); console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (note ? ' | ' + note : '')); };
const codeFor = () => { const l = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map(x => JSON.parse(x)).filter(x => x.phone === phone); return l[l.length - 1].code; };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(10000);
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
  ok('no selection: Continue disabled', await cont.isDisabled());
  const radios = p.getByRole('radio');
  ok('six primary options in order', (await p.locator('.rsel-grid [role=radio]').allInnerTexts()).map(t => t.split('\n').pop()).join('|').startsWith('Personal') && (await p.locator('.rsel-grid [role=radio]').count()) === 6);
  // Kisan is enabled since the Kisan journey work (it was disabled when this test was first written).
  ok('Kisan selectable (enabled)', !(await p.getByRole('radio', { name: /Kisan/ }).isDisabled()));
  // Organisation registration is enabled (applicant declares representation; a HOWDI admin verifies before any Owner role).
  ok('Organisation selectable (enabled)', !(await p.getByRole('radio', { name: /Organisation/ }).isDisabled()));
  await p.getByRole('radio', { name: 'Personal' }).click();
  ok('Personal selected -> aria-checked', (await p.getByRole('radio', { name: 'Personal' }).getAttribute('aria-checked')) === 'true');
  ok('Continue enabled after selection', await cont.isEnabled());
  await p.getByRole('radio', { name: /Worker/ }).click();
  ok('changing selection leaves only one checked', (await p.locator('.rsel-grid [aria-checked=true]').count()) === 1);
  await p.getByRole('radio', { name: /Worker/ }).click();
  ok('re-tapping selected card keeps it selected', (await p.getByRole('radio', { name: /Worker/ }).getAttribute('aria-checked')) === 'true');
  await p.getByRole('radio', { name: /Teacher/ }).click();
  ok('Teacher/Student needs secondary choice', await cont.isDisabled());
  await p.getByRole('radio', { name: 'Student', exact: true }).click();
  ok('secondary chosen -> Continue enabled', await cont.isEnabled());
  await p.getByRole('radio', { name: 'Personal' }).click();
  ok('reselect Personal clears sub-choice', await cont.isEnabled());
  await p.getByRole('radio', { name: 'Personal' }).click();
  await cont.click(); await cont.click().catch(() => {});
  await p.locator('form[data-howdi-onboarding="area"]').waitFor();
  const stored = await p.evaluate(() => localStorage.getItem('howdiOnboardingRole'));
  // The stored choice uses the persona model ({ id, sub, persona }) since the persona architecture change.
  ok('saved role on Continue', !!stored && JSON.parse(stored).persona === 'PERSONAL', stored);
  ok('double-tap produced one navigation', (await p.locator('form[data-howdi-onboarding="area"]').count()) === 1);
  await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(1500);
  const shown = await p.locator('form[data-howdi-onboarding]').first().getAttribute('data-howdi-onboarding').catch(() => null);
  ok('reload during onboarding restores a step', !!shown, 'step=' + shown);
  await b.close();
  const fails = res.filter(r => !r[1]).length; console.log('SUMMARY', res.length - fails, 'pass', fails, 'fail');
})().catch(e => { console.error('FATAL', e.message.slice(0, 300)); process.exit(1); });
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
