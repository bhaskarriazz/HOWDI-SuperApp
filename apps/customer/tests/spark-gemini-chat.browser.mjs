// Actual SP02 component; synthetic provider responses. No live AI or real account credentials.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.SPARK_EVIDENCE_DIR;
if (out) await fs.mkdir(out, { recursive: true });
const vite = await createServer({ root, configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
await vite.listen();
const base = `http://127.0.0.1:${vite.httpServer.address().port}`;
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
const rows = [];
const event = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
try {
  for (const width of [390, 768, 1280, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    let real = true, sends = 0;
    await page.route("**/fixture-api/**", async route => {
      const req = route.request(), p = new URL(req.url()).pathname;
      const answer = data => route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "success", ...data }) });
      if (p.endsWith('/status')) return answer({ available: true, real_ai: real, mock: !real, quota: { daily_limit: 10, remaining: 10 } });
      if (p.endsWith('/messages')) {
        sends++;
        const cancelled = req.postDataJSON().text === 'Cancel test';
        return route.fulfill({ contentType: "text/event-stream", body: event('meta', { mock: !real }) + event('delta', { text: 'Synthetic private A answer' }) + event(cancelled ? 'cancelled' : 'done', { message: { content: 'Synthetic private A answer', mock: !real }, quota: { daily_limit: 10, remaining: 9 } }) });
      }
      if (p.endsWith('/conversations') && req.method() === 'POST') return answer({ conversation: { code: 'SPC-AAAAAAAAAAAAAAAA' } });
      return answer({ conversations: [] });
    });
    await page.goto(`${base}/tests/fixtures/spark-chat-provider.html#zen=SP02`);
    const chat = page.locator('[data-testid="SP02"]');
    await chat.getByText('AI-generated answers', { exact: false }).waitFor();
    await chat.getByRole('textbox', { name: 'Ask a follow-up' }).fill('Hello');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await chat.getByText('Synthetic private A answer', { exact: true }).waitFor();
    assert.equal(await chat.getByText('AI-generated', { exact: true }).count(), 1);
    assert.equal(await chat.getByText('Test output', { exact: true }).count(), 0);
    const layout = await page.evaluate(() => ({ viewport: innerWidth, documentWidth: document.documentElement.scrollWidth, overflows: [...document.querySelectorAll('[data-testid="SP02"] button, [data-testid="SP02"] input')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.x < -1 || b.right > innerWidth + 1); }).map(e => e.textContent) }));
    assert.equal(layout.documentWidth, width); assert.deepEqual(layout.overflows, []);
    if (out) await page.screenshot({ path: path.join(out, `spark-chat-gemini-${width}.png`), fullPage: true });
    await chat.getByRole('textbox', { name: 'Ask a follow-up' }).fill('Cancel test');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await chat.getByText('Stopped.', { exact: true }).waitFor();
    await page.evaluate(() => window.sparkChatTest.switch('B'));
    await chat.getByText('Ask Spark anything', { exact: true }).waitFor();
    assert.equal(await chat.getByText('Synthetic private A answer', { exact: true }).count(), 0);
    assert.equal(await chat.locator('[data-testid="SP02-answer"]').count(), 0);
    real = false;
    await page.evaluate(() => window.sparkChatTest.switch('C'));
    await chat.getByText('Test mode — answers come from a mock provider', { exact: false }).waitFor();
    await chat.getByRole('textbox', { name: 'Ask a follow-up' }).fill('Mock mode');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await chat.getByText('Test output', { exact: true }).waitFor();
    if (out) await page.screenshot({ path: path.join(out, `spark-chat-mock-${width}.png`), fullPage: true });
    await page.evaluate(() => window.sparkChatTest.switch(null));
    await chat.getByText('Sign in to ask Spark', { exact: true }).waitFor();
    assert.equal(await chat.locator('[data-testid="SP02-answer"]').count(), 0);
    assert.equal(sends, 3); assert.deepEqual(errors, []);
    rows.push({ width, providerLabels: 'PASS', cancelEvent: 'PASS', accountSwitchAndLogout: 'PASS', layout });
    console.log(`${width}px: provider labels, cancellation, account switch/logout, layout PASS`);
    await page.close();
  }
  if (out) await fs.writeFile(path.join(out, 'browser-results.json'), JSON.stringify(rows, null, 2));
} finally { await browser.close(); await vite.close(); }
