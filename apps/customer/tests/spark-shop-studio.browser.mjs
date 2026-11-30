// Synthetic frontend fixture only. Run after `npm run build --workspace apps/customer`.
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
const fixtureWrites = [];
const fixtureProducts = [];
const fixtureBodies = [];
let uploadCalls = 0;
let failNextUpload = false;
let expectedSynthetic503 = 0;
const expectedSyntheticErrors = [];
let progressEventsObserved = 0;
let productId = 0;
let uncertainCommitNext = false;
const USER = { full_name: 'Synthetic Vendor', public_username: 'fixturevendor' };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360"><rect width="360" height="360" rx="40" fill="#d9c7a7"/><circle cx="180" cy="150" r="72" fill="#efb8bd"/><text x="180" y="280" text-anchor="middle" font-family="sans-serif" font-size="26" fill="#252525">SYNTHETIC PHOTO</text></svg>`;
const ok = (label, condition, detail = '') => {
  results.push(`${condition ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  assert.ok(condition, `${label}${detail ? `: ${detail}` : ''}`);
};

async function open(width) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: 'light' });
  const page = await context.newPage();
  page.on('pageerror', error => consoleErrors.push(`[${width}] ${error.message}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (expectedSynthetic503 > 0 && /status of 503/.test(text)) { expectedSynthetic503 -= 1; expectedSyntheticErrors.push(`[${width}] ${text}`); }
    else consoleErrors.push(`[${width}] ${text}`);
  });
  page.on('requestfailed', request => consoleErrors.push(`[${width}] request failed ${request.url()}: ${request.failure()?.errorText || ''}`));
  await page.route('**/media/vendor-products/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg }));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type,x-howdi-session,x-session-token', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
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
      uploadCalls += 1; fixtureWrites.push({ path: pathname, method: request.method(), file: request.postDataJSON()?.file?.name || '' });
      await new Promise(resolve => setTimeout(resolve, 220));
      if (failNextUpload) { failNextUpload = false; return json({ status: 'error', message: 'Synthetic media service unavailable.' }, 503); }
      return json({ status: 'success', url: `http://localhost:5000/media/vendor-products/synthetic/${uploadCalls}.png`, fileName: `${uploadCalls}.png` }, 201);
    }
    if (pathname === '/api/vendor/products' && request.method() === 'POST') {
      fixtureWrites.push({ path: pathname, method: request.method() });
      const body = request.postDataJSON(); fixtureBodies.push(body); productId += 1;
      const product = { id: `fixture-product-${productId}`, name: body.name, sku: body.sku, status: body.status, price: body.price, stock: body.stock,
        imageUrls: body.imageUrls, variantOptions: body.variantOptions, variantMatrix: (body.variantMatrix || []).map((row, index) => ({ ...row, id: `fixture-variant-${productId}-${index + 1}` })) };
      fixtureProducts.push(product);
      await new Promise(resolve => setTimeout(resolve, 220));
      if (uncertainCommitNext) { uncertainCommitNext = false; return json({ status: 'error', message: 'Synthetic response lost after commit.' }, 503); }
      return json({ status: 'success', message: 'Synthetic product receipt', product }, 201);
    }
    if (pathname === '/api/vendor/products' && request.method() === 'GET') return json({ status: 'success', products: fixtureProducts });
    if (pathname === '/api/my-howdi/roles') return json({ status: 'success', roles: [] });
    return json({ status: 'success', products: [], items: [], posts: [], orders: [], vendor: null, settings: {}, notifications: [] });
  });
  await page.addInitScript(user => {
    localStorage.setItem('howdiIntroSeen', '1'); localStorage.setItem('howdiWelcomeSeen', '1');
    localStorage.setItem('howdiUser', JSON.stringify(user)); localStorage.setItem('howdiSessionToken', 'synthetic-preview-token');
  }, USER);
  await page.addInitScript(() => {
    window.__sparkFixtureUploadProgress = [];
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (...args) {
      const result = originalOpen.apply(this, args);
      this.upload.addEventListener('progress', event => window.__sparkFixtureUploadProgress.push({ loaded: event.loaded, total: event.total, lengthComputable: event.lengthComputable }));
      return result;
    };
  });
  await page.goto(`${base}/?howdiTo=spark`);
  await page.locator('.spark-work-tools summary').waitFor({ timeout: 20000 });
  return { page, context };
}

async function labelFixture(page) {
  await page.evaluate(() => {
    const label = document.createElement('div'); label.textContent = 'SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE';
    Object.assign(label.style, { position: 'fixed', right: '8px', bottom: '8px', zIndex: '2147483647', padding: '6px 9px', borderRadius: '6px', background: '#111827', color: '#fff', font: '600 10px/1.3 sans-serif', letterSpacing: '.02em', boxShadow: '0 2px 8px #0005' });
    label.dataset.syntheticFixture = 'true'; document.body.append(label);
  });
}

async function enterStudio(page) {
  await page.locator('.spark-work-tools summary').click();
  await page.getByRole('button', { name: 'Product Photo Studio', exact: true }).click();
  await page.locator('[data-zen-screen="SP11"]').waitFor({ state: 'attached', timeout: 12000 });
  await page.getByRole('heading', { name: 'Product photos', exact: true }).waitFor({ timeout: 12000 });
}

async function imageFile(page, suffix = 'fixture') {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 520; canvas.height = 390;
    const ctx = canvas.getContext('2d'); const gradient = ctx.createLinearGradient(0, 0, 520, 390);
    gradient.addColorStop(0, '#f1c87c'); gradient.addColorStop(.55, '#ce7793'); gradient.addColorStop(1, '#48698a');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 520, 390); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(270, 165, 85, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#23334a'; ctx.font = 'bold 32px sans-serif'; ctx.fillText('HOWDI SYNTHETIC', 60, 330);
    return canvas.toDataURL('image/png');
  });
  return { name: `synthetic-${suffix}.png`, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}

async function preparePhoto(page, { screenshotName = '', failUpload = false } = {}) {
  await page.getByLabel('Choose product photo from gallery').setInputFiles(await imageFile(page));
  await page.getByRole('button', { name: 'Edit photo', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit photo' });
  try { await editor.waitFor({ timeout: 5000 }); } catch (error) { console.error('SP11 photo selection state:', (await page.locator('.spark-shop-page').innerText()).slice(0, 1000)); throw error; }
  const rect = await editor.boundingBox().catch(() => null);
  const width = await page.evaluate(() => innerWidth);
  ok(`photo editor dialog has usable width at ${width}px`, Boolean(rect && rect.width >= Math.min(width - 24, 420)), JSON.stringify(rect));
  await editor.getByRole('button', { name: 'Square', exact: true }).click();
  await editor.getByRole('button', { name: 'Rotate right' }).click();
  await editor.getByRole('button', { name: 'Undo', exact: true }).click();
  await editor.getByRole('button', { name: 'Rotate right' }).click();
  await editor.getByRole('button', { name: 'Reset', exact: true }).click();
  ok(`editor reset restores original crop at ${width}px`, await editor.getByRole('button', { name: 'Original', exact: true }).getAttribute('aria-pressed').then(value => value === 'true'));
  await editor.getByRole('button', { name: 'Square', exact: true }).click();
  await editor.getByRole('button', { name: 'Rotate right' }).click();
  await page.keyboard.press('Escape');
  const discard = editor.getByRole('alertdialog', { name: 'Discard photo edits?' }); await discard.waitFor({ timeout: 3000 });
  await discard.getByRole('button', { name: 'Keep editing' }).click();
  await editor.getByRole('button', { name: 'Compare original' }).click();
  ok(`original compare toggles in editor at ${width}px`, await editor.getByRole('button', { name: 'Show edited preview' }).getAttribute('aria-pressed').then(value => value === 'true'));
  await editor.getByRole('button', { name: 'Show edited preview' }).click();
  if (screenshotName && SHOTS) await page.screenshot({ path: path.join(SHOTS, screenshotName), fullPage: true });
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  await editor.waitFor({ state: 'detached', timeout: 8000 });
  ok(`photo editing preserves original and stages edited copy at ${width}px`, await page.getByText('Edited copy ready. Your original remains available to compare.', { exact: true }).isVisible());
  const cropDims = await page.locator('.spark-photo-canvas img').evaluate(img => ({ width: img.naturalWidth, height: img.naturalHeight }));
  ok(`crop is applied to image data at ${width}px`, Math.abs(cropDims.width - cropDims.height) <= 1, JSON.stringify(cropDims));
  const detailsLocked = await page.getByText('Confirm a photo upload first', { exact: true }).isVisible();
  ok(`listing details stay locked until photo receipt at ${width}px`, detailsLocked);
  const callsBefore = uploadCalls; if (failUpload) { failNextUpload = true; expectedSynthetic503 += 1; }
  await page.getByRole('button', { name: 'Confirm upload', exact: true }).click();
  const progressBar = page.getByRole('progressbar', { name: 'Uploading product photo' });
  await progressBar.waitFor({ timeout: 3000 });
  const progressText = await progressBar.getAttribute('aria-valuetext');
  ok(`upload exposes accessible progress state at ${width}px`, Boolean(progressText && progressText.startsWith('Upload started')) || Boolean(progressText && /% uploaded/.test(progressText)), `aria-valuetext=${progressText}`);
  if (failUpload) {
    await page.getByText('Synthetic media service unavailable.', { exact: false }).first().waitFor({ timeout: 5000 });
    await page.waitForTimeout(350);
    ok('failed upload is not automatically repeated', uploadCalls === callsBefore + 1, `calls=${uploadCalls - callsBefore}`);
    await page.getByRole('button', { name: 'Try upload again', exact: true }).click();
  }
  try { await page.locator('.spark-upload-confirmed').waitFor({ timeout: 8000 }); }
  catch (error) { console.error('photo upload outcome:', (await page.locator('.spark-shop-page').innerText()).slice(0, 1400), 'calls', uploadCalls - callsBefore, consoleErrors.slice(-3)); throw error; }
  progressEventsObserved += await page.evaluate(() => window.__sparkFixtureUploadProgress?.length || 0);
  ok(`confirmed server media receipt unlocks listing details at ${width}px`, await page.getByRole('heading', { name: 'Product details', exact: true }).isVisible());
  if (failUpload) ok('retry is an explicit second upload request', uploadCalls === callsBefore + 2);
}

async function fillDetails(page, name) {
  await page.getByPlaceholder('Enter the product name').fill(name);
  await page.getByPlaceholder('Describe what makes this product special').fill('Synthetic handmade item for responsive frontend review.');
  await page.getByPlaceholder('499.00').fill('499.09');
  await page.getByLabel('Available stock').fill('1');
  await page.getByLabel('Telugu product name').fill('కృత్రిమ ఉత్పత్తి');
  await page.getByLabel('Telugu description').fill('తెలుగు పరీక్ష');
  await page.getByLabel('Hindi product name').fill('कृत्रिम उत्पाद');
  await page.getByLabel('Hindi description').fill('हिंदी परीक्षण');
}

async function addConfirmedPhoto(page, suffix) {
  await page.getByLabel('Choose product photo from gallery').setInputFiles(await imageFile(page, suffix));
  await page.getByRole('button', { name: 'Edit photo', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit photo' }); await editor.waitFor({ timeout: 3000 });
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
  await editor.waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: 'Confirm upload', exact: true }).click();
  await page.locator('.spark-upload-confirmed').waitFor({ timeout: 5000 });
}

async function responsiveEvidence() {
  for (const width of (process.env.SPARK_WIDTHS || '390,768,1024,1280,1440').split(',').map(Number)) {
    const { page, context } = await open(width);
    try {
      await enterStudio(page); await labelFixture(page);
      await preparePhoto(page, { screenshotName: width === 390 ? 'after-spark-mobile-photo-editor-fixture.png' : width === 1440 ? 'after-spark-desktop-photo-editor-fixture.png' : '', failUpload: width === 390 });
      if (width === 390) {
        await addConfirmedPhoto(page, 'second');
        await page.getByRole('button', { name: 'Move photo 2 earlier' }).click();
        ok('photo reordering updates the selected product gallery', await page.getByRole('button', { name: 'View confirmed photo 1' }).getAttribute('aria-pressed').then(value => value === 'true'));
        await addConfirmedPhoto(page, 'removable');
        await page.getByRole('button', { name: 'Remove photo 3 from this draft' }).click();
        ok('remove action removes an image from this draft without media delete claims', await page.getByRole('button', { name: 'View confirmed photo 3' }).count() === 0);
      }
      await fillDetails(page, `Fixture ${width} Product`);
      if (width === 390) {
        await page.getByRole('button', { name: 'Add variant' }).click();
        const variant = page.locator('.spark-shop-variant').first();
        await variant.getByLabel('Colour').fill('Blue'); await variant.getByLabel('Size').fill('S'); await variant.getByLabel('Stock').fill('3');
      }
      const rect = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      ok(`SP11 has no horizontal overflow at ${width}px`, rect.scroll <= rect.width + 1, JSON.stringify(rect));
      await page.evaluate(() => { document.activeElement?.blur(); const panel = document.querySelector('.spark-shop-page'); if (panel) panel.scrollTop = 0; });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `after-spark-product-photo-studio-${width}-fixture.png`), fullPage: true });
      const beforeReview = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length;
      await page.getByRole('button', { name: 'Review in Shop', exact: true }).click();
      try { await page.locator('[data-testid="BZ04"]').waitFor({ state: 'attached', timeout: 12000 }); }
      catch (error) { console.error('BZ04 navigation state:', (await page.locator('body').innerText()).slice(0, 1400)); throw error; }
      await page.getByText('Review Spark product draft', { exact: true }).waitFor({ timeout: 5000 });
      const reviewText = await page.locator('[data-testid="BZ04"]').innerText();
      const copyVisible = reviewText.includes('Telugu · review draft only') && reviewText.includes('Hindi · review draft only');
      const nameValue = await page.locator('#bz04-name').inputValue().catch(() => 'MISSING INPUT');
      ok(`BZ04 displays language preview and listing at ${width}px`, copyVisible && nameValue === `Fixture ${width} Product`, JSON.stringify({ copyVisible, nameValue }));
      ok(`opening BZ04 does not create a Shop product at ${width}px`, fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length === beforeReview);
      ok(`Shop draft and publish copy is accurate at ${width}px`, reviewText.includes('Reviewing a Spark draft creates no Shop product.') && reviewText.includes('Save as Shop draft sends an unpublished product') && reviewText.includes('Publish to Shop is a separate seller-confirmed action.'));
      const bzRect = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
      ok(`BZ04 has no horizontal overflow at ${width}px`, bzRect.scroll <= bzRect.width + 1, JSON.stringify(bzRect));
      await page.evaluate(() => { document.activeElement?.blur(); const panel = document.querySelector('.bz04-spark-page'); if (panel) panel.scrollTop = 0; });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `after-bz04-spark-review-${width}-fixture.png`), fullPage: true });
      if (width === 390) {
        const postCount = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length;
        await page.getByRole('button', { name: 'Save as Shop draft', exact: true }).click();
        await page.getByText('Saved as a Shop draft. It is not published.', { exact: true }).waitFor({ timeout: 8000 });
        const draftPosts = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST');
        ok('seller Save as Shop draft creates exactly one unpublished Shop product', draftPosts.length === postCount + 1 && fixtureProducts.at(-1)?.status === 'draft');
        ok('English copy persists while translation preview stays out of Shop payload', fixtureBodies.at(-1)?.name === 'Fixture 390 Product' && !('translations' in fixtureBodies.at(-1)));
        ok('reordered confirmed photos reach the seller review in the selected order', fixtureBodies.at(-1)?.imageUrls?.length === 2 && fixtureBodies.at(-1).imageUrls[0].endsWith('/3.png') && fixtureBodies.at(-1).imageUrls[1].endsWith('/2.png'));
      }
    } finally { await context.close(); }
  }
}

async function checkUnknownOutcomeReadback() {
  const { page, context } = await open(390);
  try {
    await enterStudio(page); await preparePhoto(page); await fillDetails(page, 'Ambiguous Fixture Product');
    await page.getByRole('button', { name: 'Review in Shop', exact: true }).click();
    await page.locator('[data-testid="BZ04"]').waitFor({ state: 'attached', timeout: 12000 });
    const before = fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length;
    uncertainCommitNext = true; expectedSynthetic503 += 1;
    await page.getByRole('button', { name: 'Publish to Shop', exact: true }).click();
    await page.getByRole('button', { name: 'Check current catalog', exact: true }).waitFor({ timeout: 8000 });
    await page.waitForTimeout(300);
    ok('uncertain product outcome blocks a second write before readback', fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length === before + 1);
    await page.getByRole('button', { name: 'Check current catalog', exact: true }).click();
    await page.getByText("It's in your catalog now.", { exact: true }).waitFor({ timeout: 8000 });
    ok('catalog readback confirms the product without automatic retry', fixtureWrites.filter(item => item.path === '/api/vendor/products' && item.method === 'POST').length === before + 1 && fixtureProducts.at(-1)?.name === 'Ambiguous Fixture Product');
  } finally { await context.close(); }
}

try {
  await responsiveEvidence();
  await checkUnknownOutcomeReadback();
  ok('synthetic browser run has no console or page errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  console.log(results.join('\n'));
  console.log(`\n${results.length}/${results.length} passed`);
  console.log(`Synthetic fixture writes: ${fixtureWrites.length} (photo media + seller-confirmed Shop actions only)`);
  console.log(`Console errors: ${consoleErrors.length}`);
  console.log(`Expected synthetic 503 fixture responses: ${expectedSyntheticErrors.length}`);
  console.log(`Upload progress events exposed by Playwright routes: ${progressEventsObserved}`);
} finally { await browser.close(); await server.close(); }
