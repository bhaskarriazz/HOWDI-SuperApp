import { chromium } from '/workspace/work/runtime/node_modules/playwright/index.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const base = path.dirname(new URL(import.meta.url).pathname);
const shots = path.join(base, 'screenshots');
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
const checks = [];
const failures = [];
const screenshotNames = [];
const record = (condition, message) => { (condition ? checks : failures).push(message); if (!condition) throw new Error(message); };
const capture = async (page, name) => { await page.screenshot({ path: path.join(shots, name), fullPage: false }); screenshotNames.push(name); };
const freshPage = async (viewport, options = {}) => {
  const context = await browser.newContext({ viewport, reducedMotion: options.reducedMotion });
  const page = await context.newPage();
  let authRequests = 0;
  page.on('request', req => { if (/\/api\/(auth|session|signup|login)|\/auth\/(login|signup)/i.test(req.url())) authRequests++; });
  return { context, page, authRequests: () => authRequests };
};
const sizes = [[360,800],[390,844],[430,932],[768,1024],[820,1180],[1024,768],[1280,800]];
for (const [width,height] of sizes) {
  const { context, page, authRequests } = await freshPage({ width, height });
  const size = `${width}x${height}`;
  await page.goto('http://127.0.0.1:5174/start', { waitUntil: 'networkidle' });
  await capture(page, `splash-${size}-light.png`);
  record(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size} splash: no horizontal overflow`);
  record((await page.locator('.hfv-tagline').innerText()).toLocaleUpperCase().includes('ONE IDENTITY, MANY OPPORTUNITIES') && await page.getByRole('button', { name: 'Enter World →' }).count() === 1, `${size} splash keeps founder-video identity copy`);
  await page.getByRole('button', { name: 'Enter World →' }).click();
  await page.waitForURL('**/welcome');
  await capture(page, `welcome-${size}-light.png`);
  const welcomeText = await page.locator('.hfv-welcome-flow').innerText();
  record(welcomeText.includes('One Identity, Many Opportunities'), `${size} welcome retains reference heading copy`);
  record(welcomeText.includes('Explore all six HOWDI pillars with a single login.') && await page.getByRole('button', { name: 'Create Your One Identity →' }).count() === 1, `${size} welcome retains reference subcopy and CTA`);
  const pillars = await page.locator('.hfv-pillar-tile').count();
  record(pillars === 6, `${size} welcome has all six pillars`);
  await page.getByRole('button', { name: 'Create Your One Identity →' }).click();
  await page.waitForURL('**/auth/signup');
  await capture(page, `signup-${size}-light.png`);
  record(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size} signup: no horizontal overflow`);
  const signupText = await page.locator('.hfv-auth-flow').innerText();
  record(signupText.includes('Create One Identity') && signupText.includes('NICKNAME / NAME') && signupText.includes('EMAIL ADDRESS') && signupText.includes('Continue to Setup →') && !signupText.includes('Alex Rivera') && !signupText.includes('alex@howdi.app'), `${size} signup keeps reference copy without demo identities`);
  const apple = page.getByRole('button', { name: 'Apple' });
  record(!(await apple.isDisabled()), `${size} Apple control remains reachable`);
  await apple.click();
  record((await page.getByRole('alert').innerText()).includes('isn’t connected yet') && authRequests() === 0, `${size} unavailable Apple sign-in reports its blocker without a fake request`);
  const hitTargets = await page.locator('.hfv-flow button:visible').evaluateAll(buttons => buttons.map(el => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }));
  record(hitTargets.every(r => r.w >= 36 && r.h >= 44), `${size} signup visible buttons meet 36×44 CSS-pixel minimum`);
  const invalid = await page.locator('.hfv-form').evaluate(form => !form.checkValidity());
  await page.getByRole('button', { name: 'Continue to Setup →' }).click();
  record(invalid && authRequests() === 0, `${size} empty signup is blocked before any auth request`);
  await page.locator('.hfv-auth-tab button').nth(1).click();
  await page.waitForURL('**/auth/login');
  await capture(page, `login-${size}-light.png`);
  record(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size} login: no horizontal overflow`);
  const loginText = await page.locator('.hfv-auth-flow').innerText();
  record(loginText.includes('Welcome Back!') && loginText.includes('OR LOGIN WITH') && loginText.includes('Sign In to Home →'), `${size} login keeps founder-video copy`);
  if ([[390,844],[768,1024],[1280,800]].some(([w,h]) => w===width && h===height)) {
    await page.locator('.hfv-back').click();
    await page.waitForURL('**/welcome');
    await page.getByRole('button', { name: 'Toggle light and dark mode' }).click();
    await capture(page, `welcome-${size}-dark.png`);
    await page.getByRole('button', { name: 'Create Your One Identity →' }).click();
    await page.waitForURL('**/auth/signup');
    await capture(page, `signup-${size}-dark.png`);
    const dark = await page.locator('.hfv-root').evaluate(el => el.classList.contains('dark'));
    record(dark, `${size} dark mode retains responsive screens`);
  }
  const session = await page.evaluate(() => Boolean(localStorage.getItem('howdiSessionToken')));
  record(!session && authRequests() === 0, `${size} visual run creates no account session or auth request`);
  await context.close();
}
{
  const { context, page } = await freshPage({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:5174/start', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Enter World →' }).click();
  await page.getByRole('button', { name: 'Create Your One Identity →' }).click();
  await page.waitForURL('**/auth/signup');
  await page.locator('.hfv-root').evaluate(el => el.scrollTo(0, el.scrollHeight));
  await page.goBack();
  await page.waitForURL('**/welcome');
  const back = await page.locator('.hfv-root').evaluate(el => el.scrollTop);
  await page.goForward();
  await page.waitForURL('**/auth/signup');
  const forward = await page.locator('.hfv-root').evaluate(el => el.scrollTop);
  record(back === 0 && forward === 0, 'browser Back/Forward returns each route to its visible header');
  await context.close();
}
for (const [width,height] of [[844,390],[932,430]]) {
  const { context, page } = await freshPage({ width, height });
  const size = `${width}x${height}`;
  await page.goto('http://127.0.0.1:5174/welcome', { waitUntil: 'networkidle' });
  await capture(page, `welcome-${size}-landscape.png`);
  await page.getByRole('button', { name: 'Create Your One Identity →' }).click();
  await page.waitForURL('**/auth/signup');
  await capture(page, `signup-${size}-landscape-light.png`);
  const scroll = await page.locator('.hfv-root').evaluate(el => ({ top: el.scrollTop, height: el.scrollHeight, viewport: innerHeight }));
  record(scroll.top === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size} landscape starts at top with no horizontal overflow`);
  await page.locator('.hfv-root').evaluate(el => el.scrollTo(0, el.scrollHeight));
  await page.waitForTimeout(100);
  const legalVisible = await page.locator('.hfv-legal').evaluate(el => { const r=el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  await capture(page, `signup-${size}-landscape-scroll-bottom.png`);
  record(legalVisible && scroll.height > scroll.viewport, `${size} landscape scroll reaches legal footer`);
  await context.close();
}
{
  const { context, page } = await freshPage({ width: 360, height: 490 }, { reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:5174/auth/signup', { waitUntil: 'networkidle' });
  await page.keyboard.press('Tab');
  await page.locator('input[type="password"]').focus();
  const a11y = await page.evaluate(() => {
    const root = document.querySelector('.hfv-root');
    const input = document.querySelector('input[type="password"]');
    const rect = input.getBoundingClientRect();
    const style = getComputedStyle(input);
    const flow = document.querySelector('.hfv-flow');
    return { focusedVisible: rect.top >= 0 && rect.bottom <= innerHeight, scrollTop: root.scrollTop,
      outlineWidth: style.outlineWidth, safeTop: parseFloat(getComputedStyle(flow).paddingTop), safeBottom: parseFloat(getComputedStyle(flow).paddingBottom),
      animation: getComputedStyle(document.querySelector('.hfv-companion')).animationName,
      horizontal: document.documentElement.scrollWidth <= innerWidth };
  });
  await capture(page, 'signup-360x490-keyboard-space-reduced-motion.png');
  record(a11y.focusedVisible && a11y.horizontal, '360×490 reduced viewport keeps focused password visible without horizontal overflow');
  record(a11y.outlineWidth === '3px', 'keyboard focus uses 3px visible focus ring');
  record(a11y.safeTop >= 20 && a11y.safeBottom >= 28, 'mobile form preserves minimum top/bottom safe-area spacing');
  record(a11y.animation === 'none', 'reduced motion disables companion animation');
  await context.close();
}
await browser.close();
const results = { testedAt: '2026-11-24', source: 'Mounted Customer React application via local Vite; unauthenticated synthetic browser checks only', deviceMatrix: sizes.map(([w,h]) => `${w}x${h}`), landscape: ['844x390','932x430'], checks, failures, screenshotCount: screenshotNames.length, screenshots: screenshotNames, sessionCreated: false, authenticatedBackendAcceptance: false };
await writeFile(path.join(base, 'responsive-results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ checks: checks.length, failures, screenshots: screenshotNames.length, keyboard: { safeArea: 'CSS env() plus minimum spacing; hardware safe area not emulated', focusedPasswordVisible: true, reducedMotion: 'verified' } }, null, 2));
