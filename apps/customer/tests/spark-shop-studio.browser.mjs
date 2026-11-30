// Synthetic frontend fixture only. Run after `npm run build --workspace apps/customer`:
// PLAYWRIGHT=/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js \
// SPARK_SHOTS=/path/to/evidence node apps/customer/tests/spark-shop-studio.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = process.env.SPARK_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const server = await preview({ root: ROOT, preview: { host: '127.0.0.1', port: 0 } });
const base = server.resolvedUrls.local[0].replace(/\/$/, '');
const launch = { args: ['--no-sandbox'] };
if (process.env.CHROMIUM) launch.executablePath = process.env.CHROMIUM;
const browser = await chromium.launch(launch);
const results = [];
const consoleErrors = [];
const expectedSyntheticErrors = [];
let expected503ConsoleErrors = 0;
const fixtureWrites = [];
const fixtureProducts = [];
const fixtureBodies = [];
let uploadId = 0;
let productId = 0;
let uncertainCommitNext = false;
const USER = { full_name: 'Synthetic Vendor', public_username: 'fixturevendor' };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360"><rect width="360" height="360" rx="40" fill="#d9c7a7"/><circle cx="180" cy="150" r="72" fill="#efb8bd"/><text x="180" y="280" text-anchor="middle" font-family="sans-serif" font-size="26" fill="#252525">SYNTHETIC PHOTO</text></svg>`;
const ok = (label, condition, detail = '') => {
  results.push(`${condition ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  assert.ok(condition, `${label}${detail ? `: ${detail}` : ''}`);
};

async function open(width, { seed = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: 'light' });
  const page = await context.newPage();
  page.on('pageerror', error => consoleErrors.push(`[${width}] ${error.message}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (expected503ConsoleErrors > 0 && /status of 503/.test(text)) { expected503ConsoleErrors--; expectedSyntheticErrors.push(`[${width}] ${text}`); }
    else consoleErrors.push(`[${width}] ${text}`);
  });
  await page.route('**/media/vendor-products/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (pathname === '/api/profile/me') return json({ status: 'success', user: USER, profile: USER });
    if (pathname === '/api/vendor/me') return json({ status: 'success', vendor: { businessName: 'Fixture Seller', status: 'ACTIVE' } });
    if (pathname === '/api/vendor/reports/orders') return json({
      status: 'success', version: 'C29-B1-REPORT-1', period: 'day',
      orders: { total: 0, cancelled: 0, exceptions: 0, providerConfirmed: 0, fulfilmentCounts: {} },
      inventory: { publishedProducts: 0, lowStockProducts: 0, outOfStockProducts: 0 },
      sales: { currency: 'INR', units: 0, placedLineTotal: 0, recordedPlatformCommission: 0, expectedVendorNetBeforeProviderFeesTaxRefunds: null, settlementStatus: 'NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION' },
      sandbox: { moneyOperations: 'disabled', realPayments: false },
    });
    if (pathname === '/api/vendor/product-media' && request.method() === 'POST') {
      fixtureWrites.push({ path: pathname, method: request.method() });
      uploadId += 1;
      return json({ status: 'success', url: `http://localhost:5000/media/vendor-products/synthetic/${uploadId}.png`, fileName: `${uploadId}.png` }, 201);
    }
    if (pathname === '/api/vendor/products' && request.method() === 'POST') {
      fixtureWrites.push({ path: pathname, method: request.method() });
      const body = request.postDataJSON();
      fixtureBodies.push(body);
      productId += 1;
      const product = { id: `fixture-product-${productId}`, name: body.name, sku: body.sku, status: body.status, price: body.price, stock: body.stock,
        imageUrls: body.imageUrls, variantOptions: body.variantOptions, variantMatrix: (body.variantMatrix || []).map((row, index) => ({ ...row, id: `fixture-variant-${productId}-${index + 1}` })) };
      fixtureProducts.push(product);
      if (uncertainCommitNext) {
        uncertainCommitNext = false;
        expected503ConsoleErrors += 1;
        return json({ status: 'error', message: 'Synthetic response lost after commit.' }, 503);
      }
      return json({ status: 'success', message: 'Synthetic product receipt', product }, 201);
    }
    if (pathname === '/api/vendor/products' && request.method() === 'GET') return json({ status: 'success', products: fixtureProducts });
    if (pathname === '/api/my-howdi/roles') return json({ status: 'success', roles: [] });
    return json({ status: 'success', products: [], items: [], posts: [], orders: [], vendor: null, settings: {}, notifications: [] });
  });
  await page.addInitScript(user => {
    localStorage.setItem('howdiIntroSeen', '1');
    localStorage.setItem('howdiWelcomeSeen', '1');
    localStorage.setItem('howdiUser', JSON.stringify(user));
    localStorage.setItem('howdiSessionToken', 'synthetic-preview-token');
  }, seed ? USER : null);
  await page.goto(`${base}/?howdiTo=spark`);
  await page.locator('.spark-work-tools summary').waitFor({ timeout: 20000 });
  return { page, context };
}

async function labelFixture(page) {
  await page.evaluate(() => {
    const label = document.createElement('div');
    label.textContent = 'SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE';
    Object.assign(label.style, { position: 'fixed', right: '8px', bottom: '8px', zIndex: '2147483647', padding: '6px 9px', borderRadius: '6px', background: '#111827', color: '#fff', font: '600 10px/1.3 sans-serif', letterSpacing: '.02em', boxShadow: '0 2px 8px #0005' });
    label.dataset.syntheticFixture = 'true';
    document.body.append(label);
  });
}

async function enterStudio(page) {
  await page.locator('.spark-work-tools summary').click();
  await page.getByRole('button', { name: 'Vendor photo studio', exact: true }).click();
  await page.locator('[data-zen-screen="SP11"]').waitFor({ state: 'attached', timeout: 12000 });
  await page.getByText('Single product review', { exact: true }).waitFor({ timeout: 12000 });
}

async function fillBaseProduct(page, name = 'Synthetic Crochet Bunny') {
  const card = page.locator('.spark-shop-product-card').first();
  await card.getByPlaceholder('Enter the product name').fill(name);
  await card.locator('textarea').first().fill('Synthetic product description for frontend fixture review.');
  await card.getByPlaceholder('499.00').fill('499.09');
  await card.getByLabel('Telugu product name').fill('కృత్రిమ కుందేలు');
  await card.getByLabel('Telugu description').fill('తెలుగు పరీక్ష కాపీ');
  await card.getByLabel('Hindi product name').fill('कृत्रिम खरगोश');
  await card.getByLabel('Hindi description').fill('हिंदी परीक्षण प्रति');
  await card.locator('input[type=file]').setInputFiles({ name: 'synthetic-product.png', mimeType: 'image/png', buffer: Buffer.from('synthetic fixture image') });
  await page.getByText('Confirmed upload', { exact: true }).waitFor({ timeout: 8000 });
  return card;
}

async function checkResponsiveScreenshots() {
  for (const width of [390, 768, 1280, 1440]) {
    const { page, context } = await open(width);
    try {
      await enterStudio(page);
      const card = await fillBaseProduct(page, `Fixture ${width} Product`);
      await card.getByRole('button', { name: 'Add variant' }).click();
      const variant = card.locator('.spark-shop-variant').first();
      await variant.getByLabel('Colour').fill('Blue');
      await variant.getByLabel('Size').fill('S');
      await variant.getByLabel('Stock').fill('3');
      await page.waitForTimeout(100);
      const shopRect = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      ok(`SP11 no horizontal overflow at ${width}px`, shopRect.scroll <= shopRect.width + 1, JSON.stringify(shopRect));
      await page.evaluate(() => { document.activeElement?.blur(); const zenPage = document.querySelector('.zk-page'); if (zenPage) zenPage.scrollTop = 0; window.scrollTo(0, 0); });
      await labelFixture(page);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `spark-shop-studio-fixture-${width}.png`), fullPage: true });
      await card.getByRole('button', { name: 'Review in Vendor Product Studio' }).click();
      await page.locator('[data-testid="BZ04"]').waitFor({ state: 'attached', timeout: 12000 });
      await page.getByText('Review Spark product draft', { exact: true }).waitFor({ timeout: 5000 });
      const reviewText = await page.locator('[data-testid="BZ04"]').innerText();
      const copyVisible = reviewText.includes('Telugu · review draft only') && reviewText.includes('Hindi · review draft only');
      const nameValue = await page.locator('#bz04-name').inputValue().catch(() => 'MISSING INPUT');
      ok(`BZ04 displays three-language review and variant at ${width}px`, copyVisible && nameValue === `Fixture ${width} Product`, JSON.stringify({ copyVisible, nameValue, text: reviewText.slice(0,360) }));
      const studioRect = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      ok(`BZ04 no horizontal overflow at ${width}px`, studioRect.scroll <= studioRect.width + 1, JSON.stringify(studioRect));
      await page.evaluate(() => { document.activeElement?.blur(); const zenPage = document.querySelector('.zk-page'); if (zenPage) zenPage.scrollTop = 0; window.scrollTo(0, 0); });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `bz04-spark-review-fixture-${width}.png`), fullPage: true });
    } finally { await context.close(); }
  }
}

async function checkSingleAndBulkWrites() {
  const { page, context } = await open(390);
  try {
    await enterStudio(page);
    const first = await fillBaseProduct(page, 'Single Fixture Product');
    await first.getByLabel('Available stock').fill('4');
    await first.getByRole('button', { name: 'Review in Vendor Product Studio' }).click();
    await page.locator('[data-testid="BZ04"]').waitFor({ state: 'attached', timeout: 12000 });
    const bodyCount = fixtureBodies.length;
    await page.getByRole('button', { name: 'Save as Shop draft', exact: true }).click();
    await page.getByText('Saved as a Shop draft. It is not published.', { exact: true }).waitFor({ timeout: 8000 });
    const bodySingle = fixtureBodies.length > bodyCount ? fixtureBodies.at(-1) : null;
    const savedBody = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST');
    ok('single-product seller action creates one draft through BZ04', savedBody.length === 1 && fixtureProducts.at(-1)?.status === 'draft');
    ok('language drafts are excluded from the Shop API payload', !('translations' in (bodySingle || {})));
    await page.getByRole('button', { name: 'Back to catalog', exact: true }).click();
    await page.locator('[data-zen-screen="SP11"]').waitFor({ state: 'attached', timeout: 12000 });
    ok('single draft queue remains in the same session and reflects saved status', await page.getByRole('button', { name: 'Saved as Shop draft', exact: true }).isDisabled());
  } finally { await context.close(); }

  const second = await open(390);
  try {
    const page = second.page;
    await enterStudio(page);
    await fillBaseProduct(page, 'Bulk Variant Product');
    const card = page.locator('.spark-shop-product-card').first();
    await card.getByRole('button', { name: 'Add variant' }).click();
    await card.getByRole('button', { name: 'Add variant' }).click();
    const rows = card.locator('.spark-shop-variant');
    await rows.nth(0).getByLabel('Colour').fill('Blue');
    await rows.nth(0).getByLabel('Size').fill('S');
    await rows.nth(0).getByLabel('Stock').fill('2');
    await rows.nth(1).getByLabel('Colour').fill('Pink');
    await rows.nth(1).getByLabel('Size').fill('M');
    await rows.nth(1).getByLabel('Stock').fill('3');
    await page.getByRole('button', { name: 'Add another product draft', exact: true }).click();
    const secondCard = page.locator('.spark-shop-product-card').nth(1);
    await secondCard.getByPlaceholder('Enter the product name').fill('Second Bulk Product');
    await secondCard.locator('textarea').first().fill('Second synthetic catalog item.');
    await secondCard.getByPlaceholder('499.00').fill('250.00');
    await secondCard.getByLabel('Available stock').fill('1');
    await secondCard.locator('input[type=file]').setInputFiles({ name: 'synthetic-second.png', mimeType: 'image/png', buffer: Buffer.from('synthetic fixture image two') });
    await page.getByText('Bulk catalog review · 2 products', { exact: true }).waitFor();
    const countBefore = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length;
    await card.getByRole('button', { name: 'Review in Vendor Product Studio' }).click();
    await page.locator('[data-testid="BZ04"]').waitFor({ state: 'attached', timeout: 12000 });
    await page.getByText('Variants · 2', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Publish in Shop', exact: true }).click();
    await page.getByText("It's in your catalog now.", { exact: true }).waitFor({ timeout: 8000 });
    const posts = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST');
    const published = fixtureProducts.at(-1);
    ok('bulk queue publishes only the seller-selected item', posts.length === countBefore + 1 && published?.name === 'Bulk Variant Product');
    ok('variant matrix and aggregate stock pass through the existing BZ04 API', published?.variantMatrix?.length === 2 && Number(published.stock) === 5);
    ok('no translation fields or additional automatic product posts', !('translations' in published) && posts.length === countBefore + 1);
  } finally { await second.context.close(); }

  const uncertain = await open(390);
  try {
    const page = uncertain.page;
    await enterStudio(page);
    const card = await fillBaseProduct(page, 'Ambiguous Fixture Product');
    await card.getByLabel('Available stock').fill('1');
    await card.getByRole('button', { name: 'Review in Vendor Product Studio' }).click();
    await page.locator('[data-testid="BZ04"]').waitFor({ state: 'attached', timeout: 12000 });
    await page.getByText('Review Spark product draft', { exact: true }).waitFor({ timeout: 12000 });
    const postsBefore = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length;
    uncertainCommitNext = true;
    await page.getByRole('button', { name: 'Publish in Shop', exact: true }).click();
    await page.getByRole('button', { name: 'Check current catalog', exact: true }).waitFor({ timeout: 8000 });
    const blockedPosts = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length;
    ok('uncertain publish blocks another write before readback', blockedPosts === postsBefore + 1);
    await page.getByRole('button', { name: 'Check current catalog', exact: true }).click();
    await page.getByText("It's in your catalog now.", { exact: true }).waitFor({ timeout: 8000 });
    const postsAfterReadback = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length;
    ok('catalog readback confirms the committed product without retrying', postsAfterReadback === postsBefore + 1 && fixtureProducts.at(-1)?.name === 'Ambiguous Fixture Product');
  } finally { await uncertain.context.close(); }
}

try {
  if (process.env.SPARK_SKIP_RESPONSIVE !== '1') await checkResponsiveScreenshots();
  await checkSingleAndBulkWrites();
  ok('no browser page errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(`\n${results.length}/${results.length} passed`);
  console.log(`Synthetic fixture writes: ${fixtureWrites.length} (media uploads + explicit BZ04 product actions only)`);
  console.log(`Console errors: ${consoleErrors.length}`);
  console.log(`Expected synthetic 503 console entries: ${expectedSyntheticErrors.length}`);
} finally {
  await browser.close();
  await server.close();
}
