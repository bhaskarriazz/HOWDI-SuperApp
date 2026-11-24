import { chromium } from '/workspace/work/runtime/node_modules/playwright/index.mjs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const output = path.join(root, 'recordings');
const temp = path.join(output, '.correction-recordings');
await rm(temp, { recursive: true, force: true });
await mkdir(temp, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
const recordings = [];

async function recordFlow(name, viewport, run) {
  const flowDir = path.join(temp, name);
  await mkdir(flowDir, { recursive: true });
  const context = await browser.newContext({ viewport, recordVideo: { dir: flowDir, size: viewport } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto('http://127.0.0.1:5174/welcome', { waitUntil: 'networkidle' });
  await run(page);
  await page.waitForTimeout(450);
  const video = page.video();
  await context.close();
  const source = await video.path();
  const size = (await stat(source)).size;
  if (size < 10000) throw new Error(`${name}: browser recording was unexpectedly empty (${size} bytes).`);
  const destination = path.join(output, `${name}.webm`);
  await rename(source, destination);
  recordings.push({ name, viewport, file: path.relative(root, destination), source: 'Mounted Customer React app; unauthenticated visual interaction recording' });
}

await recordFlow('companion-pillars-spark-phone-390x844', { width: 390, height: 844 }, async page => {
  await page.waitForTimeout(900); // Greeting wave.
  for (const pillar of ['Connect','Shop','Spark','Move','Work','Learn']) {
    await page.locator('.hfv-pillar-tile').filter({ hasText: pillar }).click();
    await page.waitForTimeout(430);
  }
  await page.getByLabel('Ask Spark about HOWDI').fill('Where can I find courses?');
  await page.waitForTimeout(350); // Typing reaction.
  await page.getByRole('button', { name: 'Send question to HOWDI guide' }).click();
  await page.locator('.hfv-spark-reply').waitFor();
  await page.waitForTimeout(800);
});

await recordFlow('companion-pillars-tablet-820x1180', { width: 820, height: 1180 }, async page => {
  for (const pillar of ['Connect','Shop','Spark','Move','Work','Learn']) {
    await page.locator('.hfv-pillar-tile').filter({ hasText: pillar }).click();
    await page.waitForTimeout(300);
  }
  await page.getByLabel('Ask Spark about HOWDI').fill('Tell me about transport');
  await page.getByRole('button', { name: 'Send question to HOWDI guide' }).click();
  await page.locator('.hfv-spark-reply').waitFor();
  await page.waitForTimeout(650);
});

await recordFlow('privacy-keyboard-fit-phone-390x844', { width: 390, height: 844 }, async page => {
  await page.getByRole('button', { name: 'Create Your One Identity →' }).click();
  await page.waitForURL('**/auth/signup');
  await page.locator('input[autocomplete="name"]').focus();
  await page.keyboard.type('Example name');
  await page.locator('input[autocomplete="username"]').focus();
  await page.keyboard.type('example@example.test');
  await page.locator('#howdi-onboarding-password').focus();
  await page.waitForTimeout(900); // Privacy pose; no password characters are read.
  await page.locator('.hfv-form button[type="submit"]').evaluate(button => button.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(450);
});

await recordFlow('spark-remote-focus-tv-1920x1080', { width: 1920, height: 1080 }, async page => {
  let tabs = 0;
  while (tabs++ < 24 && await page.evaluate(() => document.activeElement?.id !== 'hfv-spark-question')) await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => document.activeElement?.id === 'hfv-spark-question');
  if (!focused) throw new Error('TV keyboard focus did not reach the Spark text entry.');
  await page.keyboard.type('Where can I find jobs?');
  await page.keyboard.press('Enter');
  await page.locator('.hfv-spark-reply').waitFor();
  await page.waitForTimeout(500);
  const focusRetained = await page.evaluate(() => document.activeElement?.id === 'hfv-spark-question');
  if (!focusRetained) throw new Error('Spark submission moved keyboard focus away from the text entry.');
  await page.keyboard.press('Shift+Tab');
  const openButtonFocused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.innerText || '');
  if (!String(openButtonFocused).includes('Open Work in HOWDI')) throw new Error(`TV keyboard focus skipped the available route action: ${openButtonFocused}`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(650);
});

await browser.close();
await writeFile(path.join(root, 'correction-recording-results.json'), JSON.stringify({ recordedAt: '2026-11-24', recordings }, null, 2));
console.log(JSON.stringify(recordings, null, 2));
