// Keyboard-only Kisan journey (programmatic, real browser). No mouse, no fill(): Tab / Shift+Tab / typing / arrows / Space / Enter.
// Records per screen: focus order (role + accessible name of document.activeElement), visible focus ring, radio semantics,
// and that status messages are live regions. A screen reader was NOT run; that stays a separate, recorded gap.
// Env: OUT_DIR, BACKEND_DIR (OTP log). Backend :5000, Vite :5173.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const OUT = process.env.OUT_DIR || '.';
const OTP_LOG = path.join(process.env.BACKEND_DIR || 'backend', '.dev-otp-log.jsonl');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = '95' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const results = []; const orders = {};
const rec = (n, ok, note = '') => { results.push({ name: n, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${n}${note ? ' | ' + note : ''}`); };
const rows = () => fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((x) => x.phone === phone) : [];
const has = (p, t, to = 35000) => p.waitForFunction((x) => document.body && document.body.innerText.includes(x), t, { timeout: to }).then(() => true).catch(() => false);

// What has focus: role, accessible-ish name, whether a focus ring is visible, whether it is inside the top dialog.
const focusInfo = (p) => p.evaluate(() => {
  const el = document.activeElement; if (!el || el === document.body) return { tag: 'body' };
  const cs = getComputedStyle(el);
  const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
  const lab = el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.innerText || el.value || el.getAttribute('placeholder') || '';
  const dlg = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].pop();
  const r = el.getBoundingClientRect();
  return { tag: el.tagName.toLowerCase(), role: el.getAttribute('role') || el.type || '', name: lab.replace(/\s+/g, ' ').trim().slice(0, 50), checked: el.getAttribute('aria-checked') ?? (el.checked ?? null), ring, inDialog: dlg ? dlg.contains(el) : null, visible: r.width > 0 && r.height > 0 };
});
async function tabUntil(p, test, max = 25, key = 'Tab') {
  const seen = [];
  for (let i = 0; i < max; i++) { await p.keyboard.press(key); await sleep(120); const f = await focusInfo(p); seen.push(f); if (test(f)) return { found: f, seen }; }
  return { found: null, seen };
}
async function waitStep(p, sel, label) {
  const ok = await p.locator(sel).first().waitFor({ state: 'visible', timeout: 35000 }).then(() => true).catch(() => false);
  if (!ok) { console.log('DEBUG ' + label, JSON.stringify(await focusInfo(p)), (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-500)); await p.screenshot({ path: path.join(OUT, 'kb-debug-' + label + '.png') }).catch(() => {}); throw new Error('step not reached: ' + label); }
}
const short = (f) => `${f.tag}${f.role ? '[' + f.role + ']' : ''}:${f.name}${f.checked !== null && f.checked !== undefined ? '(' + f.checked + ')' : ''}${f.ring ? '' : ' NO-RING'}`;

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(35000);
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await has(p, 'Discover everything', 60000);
  // Launch intro (brand video) is a modal on top. Focus must stay inside it; Skip works from the keyboard.
  const introOpen = () => p.evaluate(() => !!document.querySelector('.howdi-intro[aria-modal="true"]'));
  if (await introOpen()) {
    const inside = [];
    for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); await sleep(150); inside.push(await p.evaluate(() => !!document.activeElement?.closest('.howdi-intro'))); }
    rec('K0 launch intro keeps focus inside while open', inside.every(Boolean), JSON.stringify(inside));
    for (let i = 0; i < 6 && (await introOpen()); i++) { const f = await focusInfo(p); if (/^Skip/.test(f.name)) { await p.keyboard.press('Enter'); await sleep(1500); } else { await p.keyboard.press('Tab'); await sleep(150); } }
    rec('K0 launch intro skipped by keyboard', !(await introOpen()));
  }
  // Welcome slides: focus stays inside the welcome dialog.
  const wInside = [];
  for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); await sleep(150); wInside.push(await p.evaluate(() => !!document.activeElement?.closest('[data-howdi-welcome]'))); }
  rec('K0 welcome slides keep focus inside the dialog', wInside.every(Boolean), JSON.stringify(wInside));
  // Intro slides and welcome: keyboard only.
  for (let i = 0; i < 6; i++) {
    const r = await tabUntil(p, (f) => /^(Continue|Get Started|Create an account)/i.test(f.name), 12);
    if (!r.found) break;
    if (/Create an account/i.test(r.found.name)) { await p.keyboard.press('Enter'); break; }
    await p.keyboard.press('Enter'); await sleep(700);
  }
  const ph = await tabUntil(p, (f) => /Continue with phone/i.test(f.name), 15);
  rec('K1 sign-up method reachable by Tab', !!ph.found);
  if (ph.found) await p.keyboard.press('Enter');
  await sleep(500);
  // Sign-up form: Tab order name -> phone -> terms -> submit
  const nm = await tabUntil(p, (f) => f.tag === 'input' && /name/i.test(f.name), 10);
  rec('K2 full name field reachable by Tab', !!nm.found);
  await p.keyboard.type('Key Board');
  const seqForm = [];
  for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); await sleep(120); const f = await focusInfo(p); seqForm.push(f); if (f.tag === 'input' && f.role === 'tel' || /phone/i.test(f.name)) break; }
  await p.keyboard.type(phone.slice(0));
  const tc = await tabUntil(p, (f) => f.role === 'checkbox', 6);
  rec('K2 terms checkbox reachable by Tab', !!tc.found);
  if (tc.found) await p.keyboard.press('Space');
  const sub = await tabUntil(p, (f) => /^Continue/i.test(f.name) && f.tag === 'button', 8);
  orders.signup = [nm.found, ...seqForm, tc.found, sub.found].filter(Boolean).map(short);
  rec('K2 sign-up order: name, phone, terms, Continue', !!(nm.found && tc.found && sub.found), orders.signup.join(' > '));
  if (sub.found) await p.keyboard.press('Enter');
  // OTP: typing fills the boxes
  await p.locator('input[aria-label="Digit 1"]').first().waitFor({ state: 'visible', timeout: 35000 });
  const before = 0; let code = null; for (let i = 0; i < 60 && !code; i++) { const r = rows(); if (r.length > before) code = r[r.length - 1].code; else await sleep(1000); }
  const f0 = await focusInfo(p);
  rec('K3 focus moves to the first code box', /Digit 1/.test(f0.name), short(f0));
  await p.keyboard.type(code || '0000'); await sleep(300);
  const ver = await tabUntil(p, (f) => /^Verify/i.test(f.name), 8);
  if (ver.found) await p.keyboard.press('Enter');
  // Set Password: Skip for now by keyboard
  await has(p, 'Skip for now', 35000);
  const sk = await tabUntil(p, (f) => /Skip for now/i.test(f.name), 15);
  rec('K4 Skip for now reachable by Tab', !!sk.found, sk.found ? short(sk.found) : '');
  rec('K4 focus ring visible on Skip for now', !!sk.found?.ring);
  if (sk.found) await p.keyboard.press('Enter');
  // Handle
  if (!(await p.locator('#onb-h').waitFor({ state: 'visible', timeout: 35000 }).then(() => true).catch(() => false))) { console.log('DEBUG after skip', JSON.stringify(await focusInfo(p)), (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400)); await p.screenshot({ path: path.join(OUT, 'kb-debug-skip.png') }); }
  const hf = await tabUntil(p, (f) => f.tag === 'input', 8);
  if (hf.found) { await p.keyboard.press('Control+A'); await p.keyboard.type('kb' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0')); }
  // Continue is disabled while availability is being checked; Enter during the check does nothing (recorded as a finding).
  rec('K4b handle availability is announced before Continue', await has(p, 'is available', 20000));
  await p.keyboard.press('Enter');
  // Role: radiogroup
  await waitStep(p, 'form[data-howdi-onboarding="role"]', 'role');
  const firstRadio = await tabUntil(p, (f) => f.role === 'radio', 10);
  rec('K5 role options reachable by Tab', !!firstRadio.found);
  // One Tab stop in the group: the next Tab leaves the group.
  await p.keyboard.press('Tab'); await sleep(120);
  const afterGroup = await focusInfo(p);
  rec('K5 the role group is a single Tab stop', afterGroup.role !== 'radio', short(afterGroup));
  const back = await tabUntil(p, (f) => f.role === 'radio', 6, 'Shift+Tab');
  // Arrows move focus and selection; collect each option reached.
  const visited = [back.found].filter(Boolean);
  for (let i = 0; i < 7; i++) { await p.keyboard.press('ArrowDown'); await sleep(150); visited.push(await focusInfo(p)); }
  orders.role = visited.map(short);
  const names = [...new Set(visited.filter((f) => f.role === 'radio').map((f) => f.name))];
  rec('K5 arrow keys move between role options', names.length >= 3, names.join(' | '));
  rec('K5 every role option reached by arrows shows a focus ring', visited.every((f) => f.role !== 'radio' || f.ring));
  // The first stop is entered with Tab (focus only, no selection); every stop reached with an arrow is selected.
  rec('K5 selection follows the arrow keys (aria-checked=true on the focused option)', visited.slice(1).filter((f) => f.role === 'radio').every((f) => String(f.checked) === 'true'));
  rec('K5 arrows reach the Organisation option (registration enabled)', names.some((n) => /Organisation/i.test(n)));
  const org = await p.evaluate(() => { const el = [...document.querySelectorAll('[role="radio"]')].find((x) => /Organisation/i.test(x.innerText)); return el ? { disabled: el.getAttribute('aria-disabled'), text: el.innerText.replace(/\s+/g, ' ').slice(0, 80) } : null; });
  rec('K5 Organisation option is available (no aria-disabled)', !!org && org.disabled !== 'true', org ? JSON.stringify(org) : 'not found');
  // Choose Kisan with the arrows (selection follows focus), then Space to confirm.
  for (let i = 0; i < 8; i++) { const f = await focusInfo(p); if (/Kisan/i.test(f.name)) break; await p.keyboard.press('ArrowDown'); await sleep(150); }
  await p.keyboard.press('Space'); await sleep(200);
  const kSel = await focusInfo(p);
  rec('K5 Kisan selected by keyboard (aria-checked=true)', /Kisan/i.test(kSel.name) && String(kSel.checked) === 'true', short(kSel));
  const cont = await tabUntil(p, (f) => /^Continue/i.test(f.name) && f.tag === 'button', 10);
  if (cont.found) await p.keyboard.press('Enter');
  // Language: native radios, arrows select
  await waitStep(p, 'form[data-howdi-onboarding="kisan-language"]', 'language');
  const lr = await tabUntil(p, (f) => f.role === 'radio', 10);
  rec('K6 language options reachable by Tab', !!lr.found, lr.found ? short(lr.found) : '');
  let tamil = null;
  for (let i = 0; i < 12 && lr.found; i++) { const f = await focusInfo(p); if (/Tamil/i.test(f.name)) { tamil = f; break; } await p.keyboard.press('ArrowDown'); await sleep(120); }
  rec('K6 arrow keys reach and select Tamil', !!tamil && (tamil.checked === true || String(tamil.checked) === 'true'), tamil ? short(tamil) : '');
  const lc = await tabUntil(p, (f) => /^Continue/i.test(f.name) && f.tag === 'button', 10);
  if (lc.found) await p.keyboard.press('Enter');
  // Location
  await waitStep(p, 'form[data-howdi-onboarding="area"]', 'area');
  const ar = await tabUntil(p, (f) => f.tag === 'input', 10);
  rec('K7 area field reachable by Tab', !!ar.found, ar.found ? short(ar.found) : '');
  await p.keyboard.type('Warangal');
  const useMine = await p.evaluate(() => !!document.querySelector('form[data-howdi-onboarding="area"] .use'));
  orders.location = [ar.found].filter(Boolean).map(short);
  const lcont = await tabUntil(p, (f) => /^(Continue|Finish|Done)/i.test(f.name) && f.tag === 'button', 10);
  rec('K7 Continue reachable by Tab', !!lcont.found, `use-my-location present: ${useMine}`);
  if (lcont.found) await p.keyboard.press('Enter');
  // Kisan Home: first focus stops
  rec('K8 Kisan Home opens', await has(p, 'Namaskaram', 60000));
  await sleep(1500);
  const homeOrder = [];
  for (let i = 0; i < 16; i++) { await p.keyboard.press('Tab'); await sleep(100); homeOrder.push(await focusInfo(p)); }
  orders.kisanHome = homeOrder.map(short);
  const noRing = homeOrder.filter((f) => f.tag !== 'body' && !f.ring);
  rec('K8 every focus stop on Kisan Home shows a focus ring', noRing.length === 0, noRing.map(short).join(' | '));
  rec('K8 no focus on invisible elements', homeOrder.every((f) => f.tag === 'body' || f.visible));
  const reachedVoice = homeOrder.some((f) => /^Speak/i.test(f.name));
  rec('K8 voice button reachable by Tab', reachedVoice);
  // Status messages are live regions
  const live = await p.evaluate(() => [...document.querySelectorAll('.lc')].map((e) => e.getAttribute('role')));
  rec('K9 lifecycle status elements carry role status/alert when shown', live.every((r) => r === 'status' || r === 'alert'), JSON.stringify(live));
  rec('no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  fs.writeFileSync(path.join(OUT, 'kisan-keyboard.json'), JSON.stringify({ phoneTail: phone.slice(-4), results, orders, pageErrors }, null, 2));
  console.log('ORDERS', JSON.stringify(orders, null, 1));
  await b.close();
  console.log(`SUMMARY ${results.filter((r) => r.ok).length} pass, ${results.filter((r) => !r.ok).length} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
