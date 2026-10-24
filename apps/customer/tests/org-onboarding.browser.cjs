// Organisation entry path from onboarding (real browser, real backend, disposable org database).
// New passwordless account -> Skip for now -> handle -> Organisation -> organisation registration (ORG001) -> apply.
// DB: persona ORGANISATION is saved as a DRAFT and NO role is added; the application exists with a pending representative.
// Env: OUT_DIR, BACKEND_DIR, DATABASE_URL (legacy), ORG_DB_URL (howdi_app on the disposable org DB).
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const OUT = process.env.OUT_DIR || '.';
const BACKEND = process.env.BACKEND_DIR || 'backend';
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const { Client, Pool } = require(path.join(BACKEND, 'node_modules', 'pg'));
const { createOrgDb } = require(path.join(BACKEND, 'org', 'org-db.cjs'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = '97' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const results = []; const rec = (n, ok, note = '') => { results.push({ name: n, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${n}${note ? ' | ' + note : ''}`); };
const rows = () => fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((x) => x.phone === phone) : [];
const has = (p, t, to = 40000) => p.waitForFunction((x) => document.body && document.body.innerText.includes(x), t, { timeout: to }).then(() => true).catch(() => false);

(async () => {
  const legacy = new Client({ connectionString: process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1' }); await legacy.connect();
  const orgPool = new Pool({ connectionString: process.env.ORG_DB_URL, max: 2 }); const orgDb = createOrgDb(orgPool);
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); p.setDefaultTimeout(40000);
  const pageErrors = []; p.on('pageerror', (e) => pageErrors.push(e.message));
  await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
  await p.getByText('Discover everything', { exact: false }).first().waitFor({ timeout: 60000 });
  for (let i = 0; i < 4; i++) { const bt = p.getByRole('button', { name: /^(Continue|Get Started)/ }).first(); if (await bt.isVisible().catch(() => false)) await bt.click().catch(() => {}); await sleep(600); }
  await p.getByRole('button', { name: 'Create an account' }).first().click(); await sleep(400);
  await p.getByRole('button', { name: /Continue with phone number/ }).first().click(); await sleep(400);
  await p.locator('#hv2-nm').fill('Org Founder'); await p.locator('#hv2-ph').fill(phone); await p.locator('#hv2-tc').check();
  await p.locator('form').filter({ has: p.locator('#hv2-nm') }).locator('button[type=submit]').first().click();
  await p.locator('input[aria-label="Digit 1"]').first().waitFor({ state: 'visible' });
  let code = null; for (let i = 0; i < 60 && !code; i++) { const r = rows(); if (r.length) code = r[r.length - 1].code; else await sleep(1000); }
  for (let i = 0; i < 4; i++) await p.locator(`input[aria-label="Digit ${i + 1}"]`).fill(code[i]);
  await p.getByRole('button', { name: 'Verify' }).click();
  await p.getByRole('button', { name: 'Skip for now' }).click();
  await p.locator('#onb-h').waitFor({ state: 'visible' });
  await p.locator('#onb-h').fill('org' + String(Math.floor(Math.random() * 1e6)).padStart(6, '0'));
  await has(p, 'is available', 20000);
  await p.locator('form[data-howdi-onboarding="handle"] button[type=submit]').first().click();
  await p.locator('form[data-howdi-onboarding="role"]').waitFor();
  const orgRadio = p.locator('form[data-howdi-onboarding="role"]').getByRole('radio', { name: /Organisation/ });
  rec('E1 Organisation is selectable in onboarding', !(await orgRadio.isDisabled()));
  await orgRadio.click();
  await p.locator('form[data-howdi-onboarding="role"] button[type=submit]').first().click();
  rec('E2 onboarding ends on organisation registration', await has(p, 'Register an organisation', 60000));
  const u = (await legacy.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0];
  const persona = u ? (await legacy.query(`SELECT persona, status FROM user_personas WHERE user_id = $1`, [u.id])).rows : [];
  const roles = u ? (await legacy.query(`SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 ORDER BY 1`, [u.id])).rows.map((r) => r.code) : [];
  rec('E3 persona ORGANISATION saved as DRAFT', persona.some((x) => x.persona === 'ORGANISATION' && x.status === 'DRAFT'), JSON.stringify(persona));
  rec('E3 no role was added by choosing Organisation (signup CUSTOMER only)', JSON.stringify(roles) === '["CUSTOMER"]', JSON.stringify(roles));
  // Apply from the screen the onboarding opened.
  const form = p.locator('[data-testid="org-register"]').first();
  const nm = 'Founder Works ' + String(Date.now()).slice(-5);
  await form.getByLabel('Organisation name').fill(nm);
  await form.getByLabel(/Your position/).fill('Managing partner');
  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Submit application' }).click();
  rec('E4 application submitted from onboarding', await has(p, 'Application submitted'));
  const t = await orgDb.asAdmin('test.supervisor', async (q) => (await q.query(
    `SELECT t.status, t.created_by_user_id::text AS by, r.verification_status, r.user_id::text AS rep FROM howdi_org.howdi_org_tenants t JOIN howdi_org.howdi_org_tenant_representatives r ON r.tenant_id = t.id WHERE t.display_name = $1`, [nm])).rows[0]);
  rec('E5 DB: application applied, representative pending, applicant = representative = this account', !!t && t.status === 'applied' && t.verification_status === 'pending' && t.by === String(u?.id) && t.rep === String(u?.id), t ? JSON.stringify({ status: t.status, rep: t.verification_status }) : 'none');
  const ownerRows = await orgDb.asAdmin('test.supervisor', async (q) => (await q.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_memberships WHERE user_id = $1`, [String(u?.id)])).rows[0].n);
  rec('E6 no organisation membership exists before approval and handover', ownerRows === 0, `memberships=${ownerRows}`);
  await p.screenshot({ path: path.join(OUT, 'org-onboarding-registration.png') }).catch(() => {});
  rec('no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  fs.writeFileSync(path.join(OUT, 'org-onboarding.json'), JSON.stringify({ phoneTail: phone.slice(-4), results, pageErrors }, null, 2));
  await b.close(); await legacy.end(); await orgPool.end();
  console.log(`SUMMARY ${results.filter((r) => r.ok).length} pass, ${results.filter((r) => !r.ok).length} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
