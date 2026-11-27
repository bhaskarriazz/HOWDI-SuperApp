// Mounted React check for Founder onboarding preference ownership and save recovery.
// API responses are intercepted synthetic fixtures; this is not authenticated backend acceptance.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const customerRoot = fileURLToPath(new URL('..', import.meta.url));
const evidence = path.resolve(process.env.EVIDENCE_DIR || path.join(customerRoot, '../../evidence/w28-12'));
const playwrightModule = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = await import(playwrightModule.startsWith('/') ? `file://${playwrightModule}` : playwrightModule);
await fs.mkdir(evidence, { recursive: true });

const server = await createServer({ root: customerRoot, configFile: false, plugins: [react()], server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
const requests = [];
const pageErrors = [];
let saveMode = 'fail';
try {
  await server.listen();
  const base = server.resolvedUrls.local[0].replace(/\/$/, '');
  browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('howdiSessionToken', 'SYNTHETIC-A');
    localStorage.setItem('howdiUser', JSON.stringify({ name: 'Fixture Member', public_username: 'fixture_member', created_at: '2026-11-28T00:00:00.000Z' }));
    localStorage.setItem('howdiFounderWelcomeSeen', '1');
  });
  await page.route('**/api/customer/home-preferences', async (route) => {
    const req = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, PUT, OPTIONS',
      'access-control-allow-headers': 'authorization, content-type',
      'content-type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (req.method() === 'GET') {
      requests.push({ method: 'GET' });
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ status: 'success', preferences: { selected_pillars: ['Connect'], aura: 'blue', nickname: 'Ask HOWDI' }, configured: true }) });
    }
    const body = req.postDataJSON();
    requests.push({ method: 'PUT', body });
    if (saveMode === 'fail') return route.fulfill({ status: 503, headers, body: JSON.stringify({ status: 'error', code: 'HOME_PREFERENCES_UNAVAILABLE', message: 'Preference storage is unavailable.' }) });
    return route.fulfill({ status: 200, headers, body: JSON.stringify({ status: 'success', preferences: { selected_pillars: body.selectedPillars, aura: body.aura, nickname: body.nickname }, configured: true }) });
  });

  await page.goto(`${base}/onboarding/pillars`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'What brings you to HOWDI?' }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent.includes('Continue to Ask HOWDI') && !button.disabled));
  await page.getByRole('button', { name: /Shop/ }).click();
  await page.getByRole('button', { name: 'Continue to Ask HOWDI →' }).click();
  await page.getByRole('alert').getByText(/Preference storage is unavailable/).waitFor();
  assert.equal(new URL(page.url()).pathname, '/onboarding/pillars', 'failed save does not continue');
  assert.equal(await page.evaluate(() => localStorage.getItem('howdiOnboardingSelectedPillars')), null, 'selection is not copied into a global localStorage draft');
  await page.screenshot({ path: path.join(evidence, 'preferences-save-failure-390-light.png') });

  saveMode = 'success';
  await page.getByRole('button', { name: 'Continue to Ask HOWDI →' }).click();
  await page.getByRole('heading', { name: 'Choose your Ask HOWDI style' }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/onboarding/companion', 'server-confirmed save permits continuation');
  const puts = requests.filter((request) => request.method === 'PUT');
  assert.equal(puts.length, 2, 'one failed write and one successful retry');
  assert.ok(puts[0].body.selectedPillars.includes('Shop'), 'the selected pillar is sent through the existing contract');
  assert.equal(await page.evaluate(() => localStorage.getItem('howdiOnboardingSelectedPillars')), null, 'no cross-account pillar draft is persisted locally');
  assert.deepEqual(pageErrors, [], 'no uncaught React errors');
  await page.screenshot({ path: path.join(evidence, 'preferences-save-recovered-390-light.png') });
  const result = {
    status: 'PASS', checks: 7, fixtureOnly: true, authenticatedBackendAcceptance: false,
    requestCounts: { get: requests.filter((request) => request.method === 'GET').length, put: puts.length },
    pageErrors,
    screenshots: ['preferences-save-failure-390-light.png', 'preferences-save-recovered-390-light.png'],
  };
  await fs.writeFile(path.join(evidence, 'preferences-save-results.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
