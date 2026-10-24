// State-driven walk of the approved 01-12 sequence at 390 px. Synthetic account, disposable DB.
// OTP is read from the test delivery log and is never printed or saved.
const { chromium } = require('playwright-core');
const fs = require('fs'); const path = require('path');
const ROOT = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad';
const SCHEME = process.env.SCHEME || 'light';
const OUT = path.join(ROOT, 'seq', 'shots-' + SCHEME);
const OTP_LOG = path.join(ROOT, 'wt-int/backend/.dev-otp-log.jsonl');
const PW = 'Vx7!qLm2#Tz9Ro';
const phone = '98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const codeFor = () => { const l = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map(x => JSON.parse(x)).filter(x => x.phone === phone); return l.length ? l[l.length - 1].code : null; };
async function detect(p) {
  return p.evaluate(() => {
    const vis = (el) => !!el && el.getClientRects().length > 0;
    const t = document.body.innerText || '';
    const q = (s) => document.querySelector(s);
    if (q('input[aria-label="Digit 1"]') && vis(q('input[aria-label="Digit 1"]'))) return 'code';
    if (vis(q('#onb-h'))) return 'handle';
    const ob = q('form[data-howdi-onboarding]');
    if (vis(ob)) return 'onb-' + ob.getAttribute('data-howdi-onboarding');
    if (vis(q('input[type=password]')) && !vis(q('#hv2-id'))) return 'password';
    if (vis(q('#hv2-id'))) return 'signin';
    if (vis(q('#hv2-nm'))) return 'create';
    if (/Continue with phone number/.test(t)) return 'create-entry';
    const d = q('[data-slide]'); if (vis(d)) return 'slide-' + d.getAttribute('data-slide');
    if (/Explore All/.test(t) && /Continue/.test(t)) return 'explore-all';
    if (/Sound on/.test(t)) return 'launch';
    if (/Good (morning|afternoon|evening),/.test(t)) return 'home';
    return 'unknown';
  });
}
const NAMES = { 'explore-all': 'x-unmapped-explore-all', launch: '01-logo-splash', 'slide-2': '02-onboarding-1', 'slide-3': '03-onboarding-2', 'slide-4': '04-onboarding-3', signin: '05-sign-in', create: '06-create-account', code: '07-enter-code', password: '08-set-password', handle: '09-pick-handle', 'onb-location': '10-location-role', 'onb-role': '10-location-role', 'onb-interests': '11-interest-selection', home: '12-home' };
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: SCHEME });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  fs.mkdirSync(OUT, { recursive: true });
  const log = []; const seen = new Set();
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  let same = 0, prev = '';
  for (let i = 0; i < 80; i++) {
    await sleep(1000);
    const st = await detect(p);
    if (st === prev) same++; else same = 0; prev = st;
    if (st==='unknown' && i%5===0) console.log('UNK', JSON.stringify(await p.locator('[role=dialog]').first().innerText().catch(()=>'')).slice(0,300), JSON.stringify(await p.locator('[role=dialog] button').allInnerTexts()));
    const name = NAMES[st];
    if (name && !seen.has(name)) { seen.add(name); await sleep(700); await p.screenshot({ path: path.join(OUT, name + '.png') }); log.push({ shot: name, state: st }); console.log('shot', name); }
    if (st === 'home') { await sleep(1500); const st2 = await detect(p); if (st2 === 'home') break; }
    if (same > 25 || (st==='handle' && same>3 && false)) { console.log('stuck at', st); break; }
    const clickBtn = async (re) => { const bt = p.getByRole('button', { name: re }).last(); if (await bt.isVisible().catch(() => false)) await bt.click({ force: true }).catch(() => {}); };
    if (st === 'launch') await clickBtn(/^Skip$/);
    else if (st === 'explore-all') await clickBtn(/^Continue$/);
    else if (st.startsWith('slide-')) await clickBtn(/^Continue/);
    else if (st === 'signin') await clickBtn(/Create an account/);
    else if (st === 'create-entry') await clickBtn(/Continue with phone number/);
    else if (st === 'create') {
      await p.locator('#hv2-nm').fill('Asha Kumar').catch(() => {}); await p.locator('#hv2-ph').fill(phone).catch(() => {}); await p.locator('#hv2-tc').check().catch(() => {});
      await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click({ force: true }).catch(() => {});
    } else if (st === 'code') {
      await sleep(300); const c = codeFor() || '';
      for (let k = 0; k < 4; k++) await p.locator(`input[aria-label="Digit ${k + 1}"]`).fill(c[k] || '').catch(() => {});
      await clickBtn(/^Verify/);
    } else if (st === 'password') {
      await p.locator('input[type=password]').nth(0).fill(PW).catch(() => {}); await p.locator('input[type=password]').nth(1).fill(PW).catch(() => {});
      await p.locator('form').filter({ has: p.locator('input[type=password]') }).locator('button[type=submit]').first().click({ force: true }).catch(() => {});
    } else if (st === 'handle') {
      await p.locator('#onb-h').fill('ashat' + String(Math.floor(Math.random() * 1e5)).padStart(5, '0')).catch(() => {});
      await sleep(300);
      await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click().catch((e) => console.log('handle click err', e.message.slice(0, 120)));
      await sleep(1500);
    } else if (st.startsWith('onb-')) {
      await p.locator('form[data-howdi-onboarding] button[type=submit]').first().click({ force: true }).catch(() => {});
    }
    await sleep(600);
  }
  fs.writeFileSync(path.join(OUT, '..', 'log-' + SCHEME + '.json'), JSON.stringify({ scheme: SCHEME, shots: log, pageErrors: errs.length }, null, 2));
  console.log('DONE', [...seen].join(','), 'pageErrors', errs.length);
  await b.close();
})().catch(e => { console.error('FATAL', e.message.slice(0, 200)); process.exit(1); });
