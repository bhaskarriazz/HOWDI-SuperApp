'use strict';

// Opt-in against the disposable Global Documents fixture with password input on stdin.
// The Customer and API services must already be running on the approved loopback ports.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require(process.env.HOWDI_PLAYWRIGHT_MODULE || 'playwright');
const backend = 'http://127.0.0.1:55663';
const port = Number(process.env.HOWDI_DOCUMENTS_UI_PORT || 5174);
assert.ok([5173, 5174].includes(port));
const frontend = 'http://127.0.0.1:' + port;
const widths = (process.env.HOWDI_DOCUMENTS_WIDTHS || '390,768,1440').split(',').map(Number);
assert.ok(widths.length && widths.every(width => [390, 768, 1440].includes(width)));
const origins = new Set([frontend, backend]);
const checkResponse = (path, method = 'GET') => r => r.url() === backend + path && r.request().method() === method;
const refs = {
  a: ['DOC-ORDER-A-0001', 'DOC-TEST-INV-A', 'DOC-TEST-TX-A', 'DOC-TEST-CERT-A', 'CRS-000000000001'],
  b: ['DOC-ORDER-B-0001', 'DOC-TEST-INV-B', 'DOC-TEST-TX-B', 'DOC-TEST-CERT-B', 'CRS-000000000002'],
};
const fixtureSpace = { a: 'ORG-DOCA22', b: 'ORG-DOCB22' };
function emit(width, check, status, details = {}) {
  console.log(JSON.stringify({ width, check, status, ...details }));
}

async function revoke(token) {
  if (!token) return;
  await fetch(backend + '/api/auth/logout', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: '{}',
    redirect: 'error', signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

async function checkWidth(browser, width, passwords) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
  const tokens = {};
  let stage = 'setup';
  try {
    await context.route(/^https?:\/\//, route => origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(26000);
    const account = page.locator('.zen-host[data-zen-screen="G06"]');
    const history = page.locator('.zen-host[data-zen-screen="G22"]');
    const documentsPath = '/api/global-documents/me';
    const loginPath = '/api/auth/login';
    const loginPage = '/auth/login';

    async function login(letter) {
      stage = 'sign in ' + letter;
      await page.getByRole('button', { name: 'Use my password', exact: true }).click();
      await page.getByLabel('Email or @username', { exact: true }).fill('documents-' + letter + '@example.test');
      await page.getByLabel('Password', { exact: true }).fill(passwords[letter]);
      const [response] = await Promise.all([
        page.waitForResponse(checkResponse(loginPath, 'POST')),
        page.locator('form.hfa-form').getByRole('button', { name: 'Sign in', exact: true }).click(),
      ]);
      assert.equal(response.status(), 200);
      const session = await response.json();
      tokens[letter] = session.token;
      assert.ok(tokens[letter] && session.user?.public_username === 'docaccept' + letter);
      await page.waitForURL(url => url.pathname === '/home');
      emit(width, stage, 'PASS', { http: 200 });
    }

    async function documents(letter, other) {
      stage = 'open My HOWDI ' + letter;
      const key = 'My HOWDI (@docaccept' + letter + ')';
      await page.getByRole('button', { name: key, exact: true }).first().click();
      await account.getByRole('heading', { name: 'My HOWDI', exact: true }).waitFor({ state: 'visible' });
      // A retained tab hint must not open the legacy auth overlay after V3 restored the session.
      assert.equal(await page.locator('input[type="password"]:visible').count(), 0);
      stage = 'open Activity & receipts ' + letter;
      await account.getByText('Activity & receipts', { exact: true }).click();
      await history.getByRole('heading', { name: 'Activity & receipts', exact: true }).waitFor({ state: 'visible' });
      stage = 'select Documents ' + letter;
      const listing = page.waitForResponse(checkResponse(documentsPath));
      listing.catch(() => {});
      const documents = history.getByRole('radio', { name: 'Documents', exact: true });
      await documents.click();
      emit(width, stage, 'OBSERVED', { selected: await documents.getAttribute('aria-checked') === 'true' });
      stage = 'receive documents ' + letter;
      const response = await listing;
      assert.equal(response.status(), 200);
      const payload = await response.json();
      assert.deepEqual(payload.documents.map(item => item.document_ref).sort(), [...refs[letter]].sort());
      stage = 'render documents ' + letter;
      const personal = history.locator('section').filter({ has: page.getByRole('heading', { name: 'Personal documents', exact: true }) });
      for (const ref of refs[letter]) {
        stage = 'render ' + letter + ' reference ' + ref;
        await personal.getByText(ref, { exact: false }).waitFor({ state: 'visible' });
      }
      stage = 'check document isolation ' + letter;
      for (const ref of refs[other]) assert.equal(await history.getByText(ref, { exact: false }).count(), 0);
      stage = 'check Space reset ' + letter;
      const space = history.getByLabel('Organisation space');
      await space.waitFor({ state: 'visible' });
      assert.equal(await space.inputValue(), '');
      assert.equal(await personal.getByRole('button', { name: 'Download PDF', exact: true }).count(), 4);
      emit(width, 'render documents ' + letter, 'PASS', { http: 200, own: 5, other: 0, downloadActions: 4, selectedSpaceReset: true });
      return space;
    }

    async function pickSpace(space, code, present, absent) {
      stage = 'select Space ' + code;
      const [response] = await Promise.all([
        page.waitForResponse(r => checkResponse('/api/v8/org/documents/me')(r) && r.request().headers()['x-howdi-space'] === code),
        space.selectOption(code),
      ]);
      assert.equal(response.status(), 200);
      await history.getByText(present, { exact: false }).waitFor({ state: 'visible' });
      assert.equal(await history.getByText(absent, { exact: false }).count(), 0);
      emit(width, stage, 'PASS', { http: 200, otherSpace: 0 });
    }

    await page.goto(frontend + loginPage, { waitUntil: 'domcontentloaded' });
    await login('a');
    await pickSpace(await documents('a', 'b'), fixtureSpace.a, 'DC101', 'DC202');

    stage = 'log out A';
    await history.getByRole('button', { name: 'Back', exact: true }).click();
    await account.getByRole('button', { name: /^Sign out of this device/ }).click();
    const [logout] = await Promise.all([
      page.waitForResponse(checkResponse('/api/auth/logout', 'POST')),
      page.getByTestId('G06-signout-confirm').getByRole('button', { name: 'Sign out', exact: true }).click(),
    ]);
    assert.equal(logout.status(), 200);
    await page.waitForURL(url => url.pathname === loginPage);
    await page.waitForFunction(() => !localStorage.getItem('howdiSessionToken') && !localStorage.getItem('howdiUser'));
    const revoked = await fetch(backend + documentsPath, { headers: { Authorization: 'Bearer ' + tokens.a }, redirect: 'error', signal: AbortSignal.timeout(5000) });
    assert.equal(revoked.status, 401);
    emit(width, stage, 'PASS', { http: 200, revokedHttp: 401 });

    await login('b');
    const space = await documents('b', 'a');
    assert.equal(await history.getByText('DC101', { exact: false }).count(), 0);
    await pickSpace(space, fixtureSpace.b, 'DC202', 'DC101');
    emit(width, 'same-tab account switch', 'PASS');
    return true;
  } catch (error) {
    const page = context.pages()[0];
    const state = await page?.evaluate(() => ({
      route: location.pathname,
      mountedScreen: document.querySelector('.zen-host[data-zen-screen]')?.getAttribute('data-zen-screen') || null,
      hasPasswordInput: Boolean(document.querySelector('input[type="password"]')),
      hasLogoutMarker: sessionStorage.getItem('howdiPostLogout') === '1',
      documentsFilterSelected: Array.from(document.querySelectorAll('[role="radio"]')).some(el => el.textContent === 'Documents' && el.getAttribute('aria-checked') === 'true'),
      sessionFenceMessage: document.body.innerText.includes('Sign in again to see your documents.'),
    })).catch(() => null);
    const reason = /strict mode violation/.test(error.message) ? 'ambiguous locator' : undefined;
    emit(width, stage, 'FAIL', { error: error.name, reason, state });
    return false;
  } finally {
    await Promise.all(Object.values(tokens).map(revoke));
    await context.close();
  }
}

async function main() {
  const passwords = JSON.parse(readFileSync(0, 'utf8'));
  assert.ok(typeof passwords.a === 'string' && passwords.a && typeof passwords.b === 'string' && passwords.b);
  const browser = await chromium.launch({ executablePath: process.env.HOWDI_BROWSER_BINARY || undefined, headless: true });
  try {
    for (const width of widths) if (!(await checkWidth(browser, width, passwords))) process.exitCode = 1;
  } finally {
    passwords.a = passwords.b = undefined;
    await browser.close();
  }
}
main().catch(error => { emit(null, 'browser runner', 'FAIL', { error: error.name }); process.exitCode = 1; });
