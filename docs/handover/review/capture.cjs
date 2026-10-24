// Captures the eight runtime-verified states at 390/768/1280/1440, light and dark, from the current worktree (824764f).
// Uses the signup-journey steps. Synthetic accounts only; OTP read from the test delivery log, never printed.
const { chromium } = require('playwright-core');
const fs = require('fs'); const path = require('path');
const OUT = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/gallery8/shots';
const OTP_LOG = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int/backend/.dev-otp-log.jsonl';
const PW = 'Vx7!qLm2#Tz9Ro';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const widths = [390, 768, 1280, 1440];
const schemes = ['light', 'dark'];
const results = [];
const codeFor = (phone) => { const l = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map(x => JSON.parse(x)).filter(x => x.phone === phone); return l.length ? l[l.length - 1].code : null; };
const vis = (p, sel, t = 8000) => p.locator(sel).first().waitFor({ state: 'visible', timeout: t }).then(() => true).catch(() => false);
async function shot(p, dir, name) { fs.mkdirSync(dir, { recursive: true }); await p.screenshot({ path: path.join(dir, name + '.png') }); results.push({ file: path.join(dir, name + '.png'), state: name }); }
async function run(b, w, scheme) {
  const phone = '98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const handle = 'gal' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0');
  const dir = path.join(OUT, `${w}-${scheme}`);
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, colorScheme: scheme });
  const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  if (await vis(p, 'text=One identity.', 20000)) await shot(p, dir, 'intro-1-one-identity');
  for (let i = 0; i < 3; i++) { await p.getByRole('button', { name: /^Continue/ }).first().click().catch(() => {}); await sleep(700); if (i === 0) await shot(p, dir, 'intro-2').catch(() => {}); if (i === 1) await shot(p, dir, 'intro-3').catch(() => {}); }
  await vis(p, '#hv2-id');
  await shot(p, dir, 'login');
  await p.getByRole('button', { name: 'Create an account' }).first().click().catch(() => {}); await sleep(500);
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click().catch(() => {}); await sleep(500);
  await p.locator('#hv2-nm').fill('Gallery Test').catch(() => {}); await p.locator('#hv2-ph').fill(phone).catch(() => {}); await p.locator('#hv2-tc').check().catch(() => {});
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click().catch(() => {});
  if (await vis(p, 'input[aria-label="Digit 1"]', 10000)) await shot(p, dir, 'phone-otp-code');
  await sleep(400); const code = codeFor(phone) || '';
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code[i] || '').catch(() => {});
  await p.getByRole('button', { name: 'Verify' }).click().catch(() => {});
  if (await vis(p, 'input[type=password]', 10000)) {
    await p.locator('input[type=password]').nth(0).fill(PW); await p.locator('input[type=password]').nth(1).fill(PW);
    await p.locator('form').filter({ has: p.locator('input[type=password]') }).locator('button[type=submit]').first().click().catch(() => {});
  }
  if (await vis(p, '#onb-h', 15000)) { await shot(p, dir, 'username-handle'); await p.locator('#onb-h').fill(handle); await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click().catch(() => {}); await sleep(1500); }
  for (let i = 0; i < 10; i++) {
    const dlg = p.locator('form[data-howdi-onboarding]').first();
    if (await dlg.isVisible().catch(() => false)) { await dlg.locator('button[type=submit]').first().click().catch(() => {}); await sleep(900); continue; }
    if (await p.getByRole('button', { name: 'Skip', exact: true }).first().isVisible().catch(() => false)) { await p.getByRole('button', { name: 'Skip', exact: true }).first().click().catch(() => {}); await sleep(900); continue; }
    break;
  }
  if (await vis(p, 'text=/Good (morning|afternoon|evening), /', 12000)) await shot(p, dir, 'home-greeting');
  await p.close(); await ctx.close();
  return errs.length;
}
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const pageErrors = {};
  for (const w of widths) for (const s of schemes) { pageErrors[`${w}-${s}`] = await run(b, w, s); console.log('done', w, s); }
  fs.writeFileSync('/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/gallery8/capture-log.json', JSON.stringify({ commit: '824764f', results, pageErrors }, null, 2));
  await b.close();
  console.log('captured', results.length);
})().catch(e => { console.error('FATAL', e.message.slice(0, 200)); process.exit(1); });
