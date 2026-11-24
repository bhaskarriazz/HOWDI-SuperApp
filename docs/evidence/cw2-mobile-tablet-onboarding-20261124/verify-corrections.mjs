import { chromium } from '/workspace/work/runtime/node_modules/playwright/index.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const shots = path.join(root, 'screenshots', 'corrections');
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
const matrix = [[360,800],[390,844],[430,932],[768,1024],[820,1180],[1024,768],[1280,800],[1440,900],[1920,1080]];
const checks = [];
const failures = [];
const screenshots = [];
const record = (ok, message) => { (ok ? checks : failures).push(message); if (!ok) throw new Error(message); };
const capture = async (page, name) => { await page.screenshot({ path: path.join(shots, name) }); screenshots.push(name); };
const makePage = async (viewport, reducedMotion) => {
  const context = await browser.newContext({ viewport, reducedMotion });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  let authRequests = 0;
  page.on('request', request => { if (/\/api\/(auth|session|signup|login)|\/auth\/(login|signup)/i.test(request.url())) authRequests += 1; });
  page.on('pageerror', error => failures.push(`uncaught browser error: ${error.message}`));
  return { context, page, authRequests: () => authRequests };
};

for (const [width, height] of matrix) {
  const { context, page, authRequests } = await makePage({ width, height });
  const size = `${width}x${height}`;
  const createAccountLabel = width <= 1280 ? 'Create Your One Identity →' : 'Create Unified Account';
  const enterLabel = width <= 1280 ? 'Enter World →' : 'Get Started';
  await page.goto('http://127.0.0.1:5174/start', { waitUntil: 'networkidle' });
  record(await page.locator('.hfv-root').count() === 1, `${size}: mounted React welcome loaded`);
  record((await page.locator('.hfv-tagline').innerText()).toLocaleLowerCase().includes('one identity, many opportunities') && await page.getByRole('button', { name: enterLabel }).count() === 1, `${size}: splash retains HOWDI identity and start action`);
  record(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: no horizontal overflow on splash`);
  await capture(page, `splash-${size}-light.png`);
  await page.getByRole('button', { name: enterLabel }).click();
  await page.waitForURL('**/welcome');
  record((await page.locator('.hfv-root').innerText()).includes('HOWDI — One Identity, Many Opportunities'), `${size}: official HOWDI identity is visible`);
  record(await page.locator('.hfv-pillar-tile').count() === 6, `${size}: all six pillars are present`);
  record(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: no horizontal overflow on welcome`);
  await capture(page, `welcome-${size}-light.png`);

  for (const [pillar, reaction] of Object.entries({
    Connect: 'Meet people, join communities, share Stories and stay connected.',
    Shop: 'Discover products, local businesses and creator storefronts.',
    Spark: 'Ask me to help you explore HOWDI and find what you need.',
    Move: 'Explore rides, transport and delivery journeys.',
    Work: 'Find trusted services, workers and work opportunities.',
    Learn: 'Discover courses, schools and ways to build your skills.',
  })) {
    await page.locator('.hfv-pillar-tile').filter({ hasText: pillar }).click();
    record((await page.locator('.hfv-pillar-feedback').innerText()).includes(reaction), `${size}: ${pillar} displays its accurate live announcement`);
    record(await page.locator('.hfv-companion').getAttribute('data-state') === `pillar-${pillar.toLowerCase()}`, `${size}: companion reacts to ${pillar}`);
  }
  await page.locator('.hfv-pillar-tile').filter({ hasText: 'Connect' }).click();
  await page.getByLabel('Ask Spark about HOWDI').fill('Where can I find schools?');
  record(await page.locator('.hfv-companion').getAttribute('data-state') === 'typing', `${size}: Spark typing changes companion state`);
  await page.getByRole('button', { name: 'Send question to HOWDI guide' }).click();
  await page.locator('.hfv-spark-loading').waitFor({ state: 'visible' });
  await page.locator('.hfv-companion[data-state="thinking"]').waitFor({ state: 'visible' });
  record(true, `${size}: Spark loading has an animated thinking reaction`);
  await page.locator('.hfv-spark-reply').waitFor();
  record((await page.locator('.hfv-spark-reply').innerText()).toLocaleLowerCase().includes('no live ai request') && (await page.locator('.hfv-spark-reply').innerText()).includes('Learn'), `${size}: Spark response is explicitly local and offers a relevant pillar`);
  record(await page.getByRole('button', { name: 'Open Learn in HOWDI' }).count() === 1, `${size}: Spark offers the existing Learn route`);
  await capture(page, `spark-guidance-${size}.png`);
  await page.getByRole('button', { name: createAccountLabel }).click();
  await page.waitForURL('**/auth/signup');
  record(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: no horizontal overflow on signup`);
  const submit = page.locator('.hfv-form button[type="submit"]');
  await submit.evaluate(button => button.scrollIntoView({ block: 'center' }));
  record(await submit.evaluate(button => { const r=button.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), `${size}: signup submit action is reachable by scrolling`);
  const targets = await page.locator('.hfv-flow button:visible').evaluateAll(buttons => buttons.map(button => { const r=button.getBoundingClientRect(); return [r.width,r.height]; }));
  record(width > 1280 || targets.every(([w,h]) => w >= 36 && h >= 44), `${size}: mobile/tablet onboarding buttons retain accessible touch targets`);
  await submit.click();
  record(await page.locator('.hfv-form').evaluate(form => !form.checkValidity()) && authRequests() === 0, `${size}: empty signup is blocked before auth submission`);
  await page.locator('#howdi-onboarding-password').focus();
  record(await page.locator('.hfv-companion').first().getAttribute('data-state') === 'privacy', `${size}: password focus activates the privacy reaction without reading its value`);
  record(width > 599 || await page.locator('.hfv-password-companion').isVisible(), `${size}: focused mobile password keeps its privacy reaction visible beside the field`);
  record(await page.locator('#howdi-onboarding-password').evaluate(input => getComputedStyle(input).outlineWidth === '3px'), `${size}: form keyboard focus remains visibly outlined`);
  await capture(page, `signup-${size}-light.png`);
  await page.locator('.hfv-auth-tab button').nth(1).click();
  await page.waitForURL('**/auth/login');
  record(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: no horizontal overflow on login`);
  await capture(page, `login-${size}-light.png`);
  await page.getByRole('button', { name: 'Toggle light and dark mode' }).click();
  await capture(page, `login-${size}-dark.png`);
  await page.goBack();
  await page.waitForURL('**/auth/signup');
  await capture(page, `signup-${size}-dark.png`);
  await page.goBack();
  await page.waitForURL('**/welcome');
  record(await page.locator('.hfv-root').evaluate(root => root.classList.contains('dark')), `${size}: dark theme persists through navigation`);
  await capture(page, `welcome-${size}-dark.png`);
  record(authRequests() === 0 && !(await page.evaluate(() => Boolean(localStorage.getItem('howdiSessionToken')))), `${size}: no auth request or synthetic session was created`);
  await context.close();
}

{
  const { context, page } = await makePage({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:5174/welcome', { waitUntil: 'networkidle' });
  await page.getByLabel('Ask Spark about HOWDI').fill('');
  await page.getByRole('button', { name: 'Send question to HOWDI guide' }).click();
  record((await page.getByRole('alert').innerText()).includes('Type a question') && await page.locator('#hfv-spark-question').evaluate(el => document.activeElement === el) && await page.locator('.hfv-companion').first().getAttribute('data-state') === 'error', 'empty Spark submission gives an accessible empathetic error and returns focus to input');
  await page.getByLabel('Ask Spark about HOWDI').fill('Can you answer a general question?');
  await page.getByRole('button', { name: 'Send question to HOWDI guide' }).click();
  await page.locator('.hfv-spark-reply.unavailable').waitFor();
  record((await page.locator('.hfv-spark-reply').innerText()).toLocaleLowerCase().includes('have not sent this to a live ai service') && await page.getByRole('button', { name: 'Open Spark in HOWDI' }).count() === 1, 'unmatched Spark question truthfully reports unavailable AI and offers existing Spark route');
  await context.close();
}

{
  const { context, page } = await makePage({ width: 1920, height: 1080 });
  await page.goto('http://127.0.0.1:5174/welcome', { waitUntil: 'networkidle' });
  let tabCount = 0;
  while (tabCount++ < 24 && await page.evaluate(() => document.activeElement?.id !== 'hfv-spark-question')) await page.keyboard.press('Tab');
  record(await page.evaluate(() => document.activeElement?.id === 'hfv-spark-question'), '1920×1080 keyboard/remote focus reaches the Spark text entry');
  await page.keyboard.type('Where can I find jobs?');
  await page.keyboard.press('Enter');
  await page.locator('.hfv-spark-reply').waitFor();
  await page.waitForTimeout(180);
  record(await page.evaluate(() => document.activeElement?.id === 'hfv-spark-question'), '1920×1080 Spark result preserves keyboard focus in its text field');
  await page.keyboard.press('Shift+Tab');
  record((await page.evaluate(() => document.activeElement?.innerText || '')).includes('Open Work in HOWDI'), '1920×1080 remote-style Shift+Tab reaches the suggested destination action');
  await capture(page, 'spark-guide-tv-keyboard-focus-1920x1080.png');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(650);
  record(await page.locator('.hfv-root[data-howdi-flow-version]').count() === 0, '1920×1080 suggested destination activates the existing host route callback');
  await context.close();
}

{
  const { context, page } = await makePage({ width: 390, height: 844 }, 'reduce');
  await page.goto('http://127.0.0.1:5174/auth/signup', { waitUntil: 'networkidle' });
  await page.setViewportSize({ width: 390, height: 520 }); // Browser viewport reduction models an open software keyboard.
  await page.locator('#howdi-onboarding-password').focus();
  const keyboard = await page.locator('#howdi-onboarding-password').evaluate(input => {
    const rect = input.getBoundingClientRect();
    return { visible: rect.top >= 0 && rect.bottom <= innerHeight, focusOutline: getComputedStyle(input).outlineWidth };
  });
  record(keyboard.visible, '390×520 keyboard-reduced viewport scrolls the focused password field into view');
  await page.locator('.hfv-form button[type="submit"]').evaluate(button => button.scrollIntoView({ block: 'center' }));
  record(await page.locator('.hfv-form button[type="submit"]').evaluate(button => { const r=button.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'keyboard-reduced signup keeps submit action reachable by scrolling');
  record(await page.locator('.hfv-companion').first().evaluate(el => getComputedStyle(el).animationName === 'none'), 'reduced-motion preference disables companion animation');
  await capture(page, 'signup-390x520-keyboard-reduced-motion.png');
  await context.close();
}

await browser.close();
const results = { testedAt: '2026-11-24', source: 'Mounted Customer React application on local Vite; unauthenticated visual and interaction checks only', matrix: matrix.map(([width,height]) => `${width}x${height}`), checks, failures, screenshotCount: screenshots.length, screenshots, sessionCreated: false, authenticatedBackendAcceptance: false };
await writeFile(path.join(root, 'correction-results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ checkCount: checks.length, failures, screenshotCount: screenshots.length, matrix: results.matrix }, null, 2));
