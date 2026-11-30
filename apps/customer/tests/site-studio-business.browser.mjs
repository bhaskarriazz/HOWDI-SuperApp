// Focused Site Studio integration checks against the real React ZenHost with
// labeled synthetic vendor API responses. No real account or backend is used.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = process.env.SITE_STUDIO_SHOTS || path.resolve(ROOT, '../../work/evidence/site-studio-after');
const WIDTHS = (process.env.SITE_STUDIO_WIDTHS || '390,768,1024,1280,1440').split(',').map(Number).filter(Number.isFinite);
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
await fs.mkdir(OUT, { recursive: true });
// Omit the app's live-backend proxy: every API call must be served by the explicit browser fixture below.
const vite = await createServer({ root: ROOT, configFile: false, plugins: [react()], server: { host: '127.0.0.1', port: 0 }, clearScreen: false });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox'] });
let base = '';
const results = [];
const failures = [];
const calls = [];
const writes = [];
const record = (name, ok, detail = '') => { results.push({ name, status: ok ? 'PASS' : 'FAIL', detail }); if (!ok) failures.push(name); };
const report = period => ({
  status: 'success', version: 'C29-B1-REPORT-1', period,
  orders: { total: 0, cancelled: 0, exceptions: 0, providerConfirmed: 0, fulfilmentCounts: {} },
  inventory: { publishedProducts: 0, lowStockProducts: 0, outOfStockProducts: 0 },
  sales: { currency: 'INR', units: 0, placedLineTotal: 0, recordedPlatformCommission: 0,
    expectedVendorNetBeforeProviderFeesTaxRefunds: null, settlementStatus: 'NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION' },
  sandbox: { moneyOperations: 'disabled', realPayments: false },
});

try {
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    const errors = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (new URL(response.url()).pathname.startsWith('/api/') && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    page.on('requestfailed', request => { if (new URL(request.url()).pathname.startsWith('/api/')) errors.push(`${request.url()} ${request.failure()?.errorText || 'request failed'}`); });
    await page.route('**/api/**', async route => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      const account = request.headers()['authorization']?.endsWith('-B') ? 'b' : 'a';
      let body = null;
      try { body = request.postDataJSON(); } catch { /* GET / non-JSON */ }
      const call = { method: request.method(), path: pathname, account, body };
      calls.push(call);
      if (request.method() !== 'GET') writes.push(call);
      let response = { status: 'success' };
      if (pathname === '/api/vendor/me') response.vendor = { businessName: `Synthetic Store ${account.toUpperCase()}`, status: 'active' };
      else if (pathname === '/api/vendor/reports/orders') response = { report: report(new URL(request.url()).searchParams.get('period') || 'day') };
      else if (pathname === '/api/vendor/orders') response.orders = [];
      else if (pathname === '/api/vendor/products') response.products = [];
      else if (pathname === '/api/v1/vibes/storefront/settings') response.settings = {
        enabled: false, headline: 'Synthetic maker', bio: 'Fixture profile only', cover_url: '',
        featured_vibe_id: null, show_seen_in_vibes: true, show_best_sellers: true,
        show_recent_vibes: true, show_learning: true, show_services: true, product_limit: 24,
      };
      else if (pathname.endsWith('/cart/validate')) response.lines = [];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
    });

    await page.goto(`${base}/tests/browser/site-studio/`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: `body::after{content:"SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE";position:fixed;z-index:99999;right:8px;bottom:8px;background:#101827;color:#fff;padding:6px 9px;border-radius:6px;font:700 10px/1.2 system-ui;letter-spacing:.02em;pointer-events:none}` });
    await page.waitForFunction(() => Boolean(window.fixture));
    await page.locator('[data-testid="BZ02"]').waitFor();
    await page.getByText('My Store', { exact: true }).click();
    await page.locator('[data-testid="BZ06"]').waitFor();
    await page.getByRole('button', { name: 'Choose a website template', exact: true }).waitFor();
    await page.screenshot({ path: path.join(OUT, `my-store-${width}-fixture.png`), fullPage: true });
    record(`Business OS → My Store entry mounts at ${width}px`, true);

    await page.getByRole('button', { name: 'Choose a website template', exact: true }).click();
    await page.locator('[data-testid="WEB003"]').first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Use template', exact: true }).count(), 15);
    await page.screenshot({ path: path.join(OUT, `template-gallery-${width}-fixture.png`), fullPage: true });
    record(`15-template gallery fits ${width}px`, true);

    const localShop = page.locator('.zk-row').filter({ hasText: 'Local Shop' }).first();
    await localShop.getByRole('button', { name: 'Use template', exact: true }).click();
    await page.locator('[data-testid="WEB008"]').first().waitFor();
    await page.getByLabel('Page title').fill(`Synthetic A Website ${width}`);
    const darkTheme = page.getByRole('radio', { name: 'Dark (Zen blue)', exact: true });
    await darkTheme.click();
    assert.equal(await darkTheme.getAttribute('aria-checked'), 'true', 'dark appearance option should be selected');
    assert.equal(await page.locator('.site-studio-workflow [role="radiogroup"] button').first().getAttribute('aria-checked'), 'false');
    await page.waitForFunction(() => {
      const selected = [...document.querySelectorAll('.site-studio-workflow [role="radiogroup"] button')].find(button => button.getAttribute('aria-checked') === 'true');
      return selected && getComputedStyle(selected).backgroundColor === 'rgb(31, 90, 246)';
    }, { timeout: 3000 });
    assert.equal(await page.locator('.site-studio-generic-preview').getAttribute('data-theme'), 'zen-blue-dark');
    await page.getByRole('heading', { name: 'Website preview · visible sections only' }).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `horizontal overflow at ${width}px`);
    if (width >= 1280) assert((await page.locator('.site-studio-workflow').evaluate(el => el.getBoundingClientRect().width)) > 900, 'wide editor should use the available desktop space');
    await page.screenshot({ path: path.join(OUT, `website-editor-${width}-fixture.png`), fullPage: true });
    await page.getByRole('button', { name: 'Save draft on this device', exact: true }).click();
    await page.getByText('Draft saved on this device under your signed-in account. It is not synced or public.', { exact: true }).waitFor();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('howdi.siteStudio.draft.v1.account-synthetic-account-001') || 'null'));
    assert.equal(saved?.title, `Synthetic A Website ${width}`);
    assert.equal(writes.length, 0, 'the website draft path must not make a backend write');
    record(`editor preview, dark theme, device-only save, and no overflow at ${width}px`, true);
    assert.deepEqual(errors, [], `browser errors at ${width}px: ${errors.join(' | ')}`);
    record(`zero browser errors at ${width}px`, true);
    await page.close();
  }

  // Same public handle, different authenticated IDs: Account B cannot see A's draft.
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  page.setDefaultTimeout(15000);
  const isolationErrors = [];
  page.on('pageerror', error => isolationErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') isolationErrors.push(message.text()); });
  page.on('response', response => { if (new URL(response.url()).pathname.startsWith('/api/') && response.status() >= 400) isolationErrors.push(`${response.status()} ${response.url()}`); });
  page.on('requestfailed', request => { if (new URL(request.url()).pathname.startsWith('/api/')) isolationErrors.push(`${request.url()} ${request.failure()?.errorText || 'request failed'}`); });
  await page.route('**/api/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const account = request.headers()['authorization']?.endsWith('-B') ? 'b' : 'a';
    const call = { method: request.method(), path: pathname, account, body: null };
    try { call.body = request.postDataJSON(); } catch { /* GET / non-JSON */ }
    calls.push(call);
    if (request.method() !== 'GET') writes.push(call);
    let response = { status: 'success' };
    if (pathname === '/api/vendor/me') response.vendor = { businessName: 'Synthetic Shared Store', status: 'active' };
    else if (pathname === '/api/vendor/reports/orders') response = { report: report(new URL(request.url()).searchParams.get('period') || 'day') };
    else if (pathname === '/api/vendor/orders') response.orders = [];
    else if (pathname === '/api/vendor/products') response.products = [];
    else if (pathname === '/api/v1/vibes/storefront/settings') response.settings = { enabled: false, headline: '', bio: '', cover_url: '', product_limit: 24 };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
  });
  await page.goto(`${base}/tests/browser/site-studio/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.fixture));
  await page.evaluate(() => fixture.show('shop', 'WEB008'));
  await page.locator('[data-testid="WEB008"]').first().waitFor();
  const titleField = page.getByLabel('Page title');
  await titleField.waitFor();
  await titleField.fill('Account A private draft');
  await page.getByRole('button', { name: 'Save draft on this device', exact: true }).click();
  await page.getByText('Draft saved on this device under your signed-in account. It is not synced or public.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('howdi.siteStudio.draft.v1.account-synthetic-account-001') || 'null')?.title), 'Account A private draft');
  await page.evaluate(() => fixture.switch('b'));
  // SessionModule intentionally drops the prior user's route and private form state at the account boundary.
  await page.getByText('Handmade, nearby', { exact: true }).waitFor();
  assert.equal(await page.locator('[aria-label="Page title"]:visible').count(), 0);
  assert.equal(await page.getByText('Account A private draft', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Draft saved on this device under your signed-in account. It is not synced or public.', { exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('howdi.siteStudio.draft.v1.account-synthetic-account-001') || 'null')?.title), 'Account A private draft');
  assert.equal(await page.evaluate(() => localStorage.getItem('howdi.siteStudio.draft.v1.account-synthetic-account-002')), null);
  await page.getByText('Seller workspace', { exact: true }).click();
  await page.locator('[data-testid="BZ02"]').waitFor();
  await page.getByText('My Store', { exact: true }).click();
  await page.locator('[data-testid="BZ06"]').waitFor();
  await page.getByRole('button', { name: 'Choose a website template', exact: true }).click();
  await page.locator('[data-testid="WEB003"]').first().waitFor();
  assert.equal(await page.getByText('Continue saved draft', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Account A private draft', { exact: true }).count(), 0);
  await page.locator('.zk-row').filter({ hasText: 'Local Shop' }).first().getByRole('button', { name: 'Use template', exact: true }).click();
  await page.locator('[data-testid="WEB008"]').first().waitFor();
  assert.notEqual(await page.getByLabel('Page title').inputValue(), 'Account A private draft');
  await page.getByLabel('Page title').fill('Account B private draft');
  await page.getByRole('button', { name: 'Save draft on this device', exact: true }).click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('howdi.siteStudio.draft.v1.account-synthetic-account-002') || 'null')?.title), 'Account B private draft');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('howdi.siteStudio.draft.v1.account-synthetic-account-001') || 'null')?.title), 'Account A private draft');
  await page.evaluate(() => fixture.show('shop', 'BZ02'));
  await page.locator('[data-testid="BZ02"]').waitFor();
  await page.getByText('My Store', { exact: true }).click();
  await page.locator('[data-testid="BZ06"]').waitFor();
  await page.getByRole('button', { name: 'Choose a website template', exact: true }).click();
  await page.locator('[data-testid="WEB003"]').first().waitFor();
  assert.equal(await page.getByText('Continue saved draft', { exact: true }).count(), 1);
  assert.equal(await page.getByText('Account A private draft', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Account B private draft', { exact: true }).count(), 1);
  assert.deepEqual(isolationErrors, [], `browser errors during same-handle account switch: ${isolationErrors.join(' | ')}`);
  record('same-handle A→B session fence clears mounted editor and isolates saved draft with identical store name', true);
  await page.close();

  // The new Business OS entry opens the existing Spark screen through the host's cross-pillar handoff.
  const sparkPage = await browser.newPage({ viewport: { width: 390, height: 900 } });
  sparkPage.setDefaultTimeout(15000);
  const sparkErrors = [];
  sparkPage.on('pageerror', error => sparkErrors.push(error.message));
  sparkPage.on('console', message => { if (message.type() === 'error') sparkErrors.push(message.text()); });
  sparkPage.on('response', response => { if (new URL(response.url()).pathname.startsWith('/api/') && response.status() >= 400) sparkErrors.push(`${response.status()} ${response.url()}`); });
  sparkPage.on('requestfailed', request => { if (new URL(request.url()).pathname.startsWith('/api/')) sparkErrors.push(`${request.url()} ${request.failure()?.errorText || 'request failed'}`); });
  await sparkPage.route('**/api/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const account = request.headers()['authorization']?.endsWith('-B') ? 'b' : 'a';
    const call = { method: request.method(), path: pathname, account, body: null };
    try { call.body = request.postDataJSON(); } catch { /* GET / non-JSON */ }
    calls.push(call);
    if (request.method() !== 'GET') writes.push(call);
    let response = { status: 'success' };
    if (pathname === '/api/vendor/me') response.vendor = { businessName: `Synthetic Store ${account.toUpperCase()}`, status: 'active' };
    else if (pathname === '/api/vendor/reports/orders') response = { report: report(new URL(request.url()).searchParams.get('period') || 'day') };
    else if (pathname === '/api/vendor/orders') response.orders = [];
    else if (pathname === '/api/vendor/products') response.products = [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
  });
  await sparkPage.goto(`${base}/tests/browser/site-studio/`, { waitUntil: 'domcontentloaded' });
  await sparkPage.waitForFunction(() => Boolean(window.fixture));
  await sparkPage.locator('[data-testid="BZ02"]').waitFor();
  await sparkPage.getByText('Prepare product photos in Spark', { exact: true }).click();
  await sparkPage.locator('.spark-shop-page').waitFor();
  const nav = await sparkPage.evaluate(() => fixture.getNavigation());
  assert.equal(nav.at(-1)?.to?.area, 'spark');
  assert.equal(nav.at(-1)?.to?.entry, 'SP11');
  await sparkPage.screenshot({ path: path.join(OUT, 'spark-entry-390-fixture.png'), fullPage: true });
  record('Business OS opens existing SP11 under the same live test session', true);
  await sparkPage.getByRole('button', { name: 'Back' }).click();
  await sparkPage.locator('[data-testid="BZ02"]').waitFor();
  assert.deepEqual(sparkErrors, [], `browser errors in Spark handoff: ${sparkErrors.join(' | ')}`);
  record('back from SP11 returns to Business OS', true);
  await sparkPage.close();

  const orgCalls = calls.filter(call => call.path.startsWith('/api/v8/org/'));
  assert.equal(orgCalls.length, 0, 'vendor Site Studio must not guess an Organisation tenant ID');
  record('website edits stay device-local; no Organization API or publication request was sent', true);
} finally {
  await browser.close();
  await vite.close();
  await fs.writeFile(path.join(OUT, 'results.json'), JSON.stringify({ results, calls, writes }, null, 2));
}

console.log(JSON.stringify({ passed: results.filter(row => row.status === 'PASS').length, failed: failures.length, results }, null, 2));
if (failures.length) process.exitCode = 1;
