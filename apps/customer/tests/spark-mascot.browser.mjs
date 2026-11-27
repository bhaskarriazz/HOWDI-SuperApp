// Actual Customer build for the visual matrix. ZenHost fixtures isolate browser speech,
// the auth boundary and the existing Spark API client without credentials or live providers.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, preview } from "vite";
import react from "@vitejs/plugin-react";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.SPARK_EVIDENCE_DIR || "/tmp/howdi-spark-mascot";
await mkdir(out, { recursive: true });
const dev = await createServer({ root, configFile: false, plugins: [react()], server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
await dev.listen();
const built = await preview({ root, configFile: false, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
const base = (server) => `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const rows = [], pageErrors = [], consoleErrors = [], ownerWrites = [];
const mascot = (page) => page.locator("[data-spark-mascot]:visible");
const ask = (page) => page.getByRole("textbox", { name: "Ask Spark or search HOWDI" });
const mic = (page) => page.getByRole("button", { name: "Start voice input", exact: true });
const stop = (page) => page.getByRole("button", { name: "Stop voice input", exact: true });
const sse = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const user = { id: 42001, public_username: "spark_review", full_name: "Spark Review", name: "Spark Review" };
async function state(page, value) {
  await page.locator(`[data-spark-mascot="${value}"]:visible`).waitFor();
}
async function observe(page, label) {
  page.setDefaultTimeout(10000);
  await page.route("**/favicon.ico", route => route.fulfill({ status: 204 }));
  page.on("pageerror", error => pageErrors.push({ label, message: error.message }));
  page.on("console", msg => {
    if (msg.type() === "error") consoleErrors.push({ label, message: msg.text() });
  });
}
async function check(name, fn) {
  try {
    const result = await fn();
    rows.push({ name, pass: true, ...result });
    console.log("PASS", name);
  } catch (error) {
    rows.push({ name, pass: false, error: error.stack });
    console.log("FAIL", name, error.message);
  }
}
async function fakeSpeech(page, mode = "normal") {
  await page.addInitScript((mode) => {
    window.sparkSpeech = { started: 0, stopped: 0, aborted: 0, read: [], muted: 0 };
    class Recognition {
      start() { window.sparkSpeech.started++; window.sparkSpeech.mic = this; }
      stop() { window.sparkSpeech.stopped++; this.onaudioend?.(); }
      abort() { window.sparkSpeech.aborted++; }
    }
    const browserMic = mode === "unsupported" ? undefined : Recognition;
    window.SpeechRecognition = window.webkitSpeechRecognition = browserMic;
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [{ localService: true, lang: "en" }],
      addEventListener() {}, removeEventListener() {},
      speak(utterance) { window.sparkSpeech.read.push(utterance.text); utterance.onstart?.(); },
      cancel() { window.sparkSpeech.muted++; },
    } });
  }, mode);
}
let fixtureRun = 0;
async function fixture(page, screen = "SP01") {
  const name = screen === "SP01" ? "spark-aurora" : "spark-chat-provider";
  await page.goto(`${base(dev)}/tests/fixtures/${name}.html?review=${++fixtureRun}#zen=${screen}`);
  await mascot(page).waitFor();
}
async function submit(page, text) {
  await ask(page).fill(text);
  await ask(page).press("Enter");
}
try {
  for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
    for (const theme of ["light", "dark"]) await check(`Customer build ${width}x${height} ${theme}`, async () => {
      const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme, reducedMotion: "reduce" });
      const filename = `spark-${width}-${theme}.png`;
      await observe(page, filename);
      try {
        await page.addInitScript(({ theme, user }) => {
          localStorage.setItem("howdiIntroSeen", "1");
          localStorage.setItem("howdiWelcomeSeen", "1");
          localStorage.setItem("howdiThemeV3", theme);
          localStorage.setItem("howdiUser", JSON.stringify(user));
          localStorage.setItem("howdiSessionToken", "synthetic-preview-token");
        }, { theme, user });
        await page.route("**/api/**", async (route) => {
          const request = route.request();
          const pathname = new URL(request.url()).pathname;
          if (!["GET", "HEAD", "OPTIONS"].includes(request.method()) && /spark|payments|bookings|orders/.test(pathname)) ownerWrites.push(pathname);
          const body = pathname === "/api/profile/me" ? { status: "success", user, profile: user }
            : { settings: {}, status: "success", success: true, available: false, items: [], notifications: [], products: [], posts: [], features: {} };
          await route.fulfill({ json: body });
        });
        if (width === 390 && theme === "dark") await fakeSpeech(page);
        await page.goto(`${base(built)}/?howdiTo=spark`);
        await state(page, "idle");
        await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme);
        const layout = await page.evaluate(() => {
          const shell = document.querySelector(".howdi-founder-shell");
          const dock = shell.querySelector(":scope > .fhv-dock");
          const header = shell.querySelector(":scope > .fhv-header");
          const workspace = document.querySelector(".zsp-aurora");
          const snow = workspace.querySelector("[data-spark-mascot]");
          const rect = (selector) => workspace.querySelector(selector).getBoundingClientRect().toJSON();
          const cards = [...workspace.querySelectorAll(".action-tile")].map((tile) => {
            const bounds = tile.getBoundingClientRect();
            const label = tile.querySelector("strong").getBoundingClientRect();
            const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
            return { ...bounds.toJSON(), labelFits: label.left >= bounds.left && label.right <= bounds.right, clickable: tile.contains(hit) };
          });
          const parse = (rgb) => rgb.match(/[\d.]+/g)?.slice(0, 3).map(Number);
          const luminance = (channels) => channels.map(value => value / 255).map((v) => v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4))
            .reduce((total, v, idx) => total + v * [.2126, .7152, .0722][idx], 0);
          const tile = workspace.querySelector(".action-tile");
          const ratios = [...tile.querySelectorAll("strong, small")].map((item) => {
            const ranks = [luminance(parse(getComputedStyle(item).color)), luminance(parse(getComputedStyle(tile).backgroundColor))].sort((a,b) => b-a);
            return (ranks[0] + .05) / (ranks[1] + .05);
          });
          return {
            rootWidth: document.documentElement.scrollWidth, width: innerWidth, height: innerHeight,
            navCount: shell.querySelectorAll(":scope > .fhv-dock").length,
            labels: [...dock.querySelectorAll("button")].map(button => button.textContent.trim()),
            selected: dock.querySelector("[aria-current=page]")?.textContent.trim(),
            logo: Boolean(header.querySelector("a[aria-label='HOWDI Home']")),
            curve: [...dock.querySelectorAll(".fhv-wave-svg")].some(svg => svg.getBoundingClientRect().width > 0),
            dock: dock.getBoundingClientRect().toJSON(), header: header.getBoundingClientRect().toJSON(),
            heading: rect(".spark-work-heading"), grid: rect(".spark-work-grid"),
            assistant: rect(".spark-assistant-pane"), conversation: rect(".spark-conversation-pane"),
            snow: snow.getBoundingClientRect().toJSON(), composer: rect(".spark-composer"), field: rect(".spark-composer input"), cards, ratios,
            motion: getComputedStyle(snow.querySelector(".snow-character")).animationName,
          };
        });
        assert.equal(layout.rootWidth, width);
        assert.equal(layout.navCount, 1);
        assert.deepEqual(layout.labels, ["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);
        assert.equal(layout.selected, "Spark");
        assert(layout.logo);
        assert.equal(layout.motion, "none");
        assert(layout.snow.width <= 126 && layout.snow.width >= 95 && layout.snow.right <= width);
        assert(layout.field.width >= 55 && layout.field.right <= width);
        assert(layout.heading.top - layout.header.bottom < 36, "Spark workspace starts directly below the header");
        assert.equal(layout.cards.length, 6);
        assert(layout.cards.every(card => card.labelFits && card.clickable));
        assert(layout.ratios.every(ratio => ratio >= 4.5), "Shortcut labels meet WCAG AA text contrast");
        if (width < 1024) {
          assert(layout.dock.height < 100 && layout.dock.bottom <= height && layout.dock.top >= height - 120);
          assert(layout.dock.top > Math.max(layout.snow.bottom, layout.field.bottom, ...layout.cards.map(card => card.bottom)), "Dock clears mascot, composer and all six shortcuts");
          if (width >= 640) {
            assert(layout.conversation.right < layout.assistant.left, "Tablet displays the task and assistant panes side by side");
            assert.equal(layout.composer.x, layout.assistant.x);
          } else {
            assert(layout.snow.bottom < layout.composer.top && layout.composer.bottom < layout.conversation.top, "Phone orders assistant, composer, then shortcuts");
          }
        } else {
          assert(layout.curve && layout.dock.height >= height - 2 && layout.dock.right <= layout.snow.left);
          assert(layout.assistant.right < layout.conversation.left, "Desktop keeps the assistant beside the active conversation");
          assert(layout.grid.width / (width - layout.dock.right) >= .92, "Workspace fills the area beside the rail");
          assert(layout.composer.top > layout.assistant.bottom && layout.composer.width === layout.grid.width);
        }
        if (width >= 640) {
          await submit(page, "Hey, I want a plaza");
          await page.getByText("Did you mean a shopping plaza, pizza, or another place?", { exact: true }).waitFor();
          await ask(page).blur();
        }
        if (width !== 360) await page.screenshot({ path: path.join(out, filename) });
        if (width === 390 && theme === "light") {
          await submit(page, "I want a plaza " + "with space for the whole family ".repeat(42));
          const lastTile = page.getByRole("button", { name: /Farm & mandi/ });
          await lastTile.evaluate(el => el.scrollIntoView({ block: "end" }));
          const scrollClearance = await lastTile.evaluate(el => {
            const dockTop = document.querySelector(".howdi-founder-shell > .fhv-dock").getBoundingClientRect().top;
            return dockTop - el.getBoundingClientRect().bottom;
          });
          assert(scrollClearance > 0, "The bottom action can scroll clear of the dock after long content");
          layout.longPromptScrollClearance = scrollClearance;
          await page.getByRole("button", { name: "Another place" }).click();
          await submit(page, "Find a product");
          await page.getByRole("button", { name: "Continue to HOWDI Shop" }).click();
          await page.locator('[data-testid="SH02"] .zk-page').waitFor();
          await page.getByRole("navigation", { name: "HOWDI pillars" }).getByRole("button", { name: "Spark" }).click();
          await state(page, "idle");
          await submit(page, "Play music");
          await page.getByRole("button", { name: "Continue to HOWDI Connect" }).click();
          await page.locator(".howdi-founder-shell > .fhv-dock").getByRole("button", { name: "Connect", current: "page" }).waitFor();
        }
        if (width === 390 && theme === "dark") {
          await mic(page).click();
          await state(page, "permission");
          assert.equal(await page.locator(".snow-ear:visible").count(), 0);
          await page.evaluate(() => {
            sparkSpeech.mic.onaudiostart();
            sparkSpeech.mic.onresult({ results: [[{ transcript: "Hey, I want a plaza" }]] });
          });
          await state(page, "listening");
          assert.equal(await page.locator(".snow-ear:visible").count(), 2);
          await page.getByLabel("Transcript preview").waitFor();
          await page.screenshot({ path: path.join(out,"mounted-listening-390-dark.png") });
          await stop(page).click();
          await state(page, "transcribing");
        }
        return { filename: width === 360 ? null : filename, layout, session: "synthetic account, intercepted APIs" };
      } finally { await page.close(); }
    });
  }
  await check("Audio start is required for listening, Stop yields editable transcript, plaza clarifies, user starts/stops reading", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await observe(page, "voice states");
    try {
      await fakeSpeech(page);
      await fixture(page);
      assert.equal(await page.evaluate(() => sparkSpeech.started), 0);
      await mic(page).focus(); await page.keyboard.press("Enter");
      await state(page, "permission");
      assert.equal(await page.locator(".snow-ear:visible").count(), 0);
      await stop(page).click();
      await state(page, "idle");
      assert.equal(await page.evaluate(() => sparkSpeech.aborted), 1);
      await mic(page).click();
      await state(page, "permission");
      await page.evaluate(() => sparkSpeech.mic.onaudiostart());
      await state(page, "listening");
      assert.equal(await page.locator(".snow-ear:visible").count(), 2);
      await page.evaluate(() => sparkSpeech.mic.onresult({ results: [Object.assign([{ transcript: "Hey, I want a plaza" }], { isFinal: true })] }));
      await page.getByLabel("Transcript preview").waitFor();
      await page.screenshot({ path: path.join(out, "fixture-listening-390.png") });
      await stop(page).click();
      await state(page, "transcribing");
      assert.equal(await page.evaluate(() => sparkSpeech.stopped), 1);
      await page.evaluate(() => sparkSpeech.mic.onend());
      assert.equal(await ask(page).inputValue(), "Hey, I want a plaza");
      await state(page, "idle");
      assert.equal(await page.getByRole("region", { name: "Spark response" }).count(), 0);
      await ask(page).press("Enter");
      await page.getByText("Did you mean a shopping plaza, pizza, or another place?", { exact: true }).waitFor();
      await state(page, "responding");
      assert.deepEqual(await page.evaluate(() => sparkSpeech.read), []);
      await page.getByRole("button", { name: "Read aloud" }).click();
      assert.equal((await page.evaluate(() => sparkSpeech.read)).length, 1);
      await page.getByRole("button", { name: "Stop reading" }).click();
      assert.equal(await page.evaluate(() => sparkSpeech.muted), 1);
      await page.screenshot({ path: path.join(out, "fixture-clarification-390.png") });
      await page.getByRole("button", { name: "Shopping plaza" }).click();
      await page.getByText(/no connected source for live places or weather/).waitFor();
      assert.deepEqual(await page.evaluate(() => auroraTest.calls), []);
      await state(page, "idle");
    } finally { await page.close(); }
  });
  await check("Denied and unsupported STT leave keyboard fallback available", async () => {
    for (const mode of ["normal", "unsupported"]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      await observe(page, mode);
      try {
        await fakeSpeech(page, mode);
        await fixture(page);
        await mic(page).click();
        if (mode === "normal") {
          await page.evaluate(() => sparkSpeech.mic.onerror({ error: "not-allowed" }));
          await page.getByText(/Microphone access was blocked/).waitFor();
        } else await page.getByText(/Voice input is unavailable in this browser/).waitFor();
        assert.equal(await page.locator(".snow-ear:visible").count(), 0);
        await submit(page, "I want a plaza");
        await page.getByRole("region", { name: "Spark response" }).waitFor();
      } finally { await page.close(); }
    }
  });
  await check("Account A to B, logout and offline abort capture and ignore late transcript", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await observe(page, "account switch");
    try {
      await fakeSpeech(page); await fixture(page);
      await ask(page).fill("PRIVATE_ACCOUNT_A");
      await mic(page).click();
      await page.evaluate(() => {
        sparkSpeech.mic.onaudiostart();
        sparkSpeech.savedEnd = sparkSpeech.mic.onend;
        sparkSpeech.savedResult = sparkSpeech.mic.onresult;
      });
      await state(page, "listening");
      assert.equal(await mascot(page).locator(".snow-ear").first().evaluate(el => getComputedStyle(el).animationName), "none");
      await page.evaluate(() => {
        auroraTest.switch("B");
        sparkSpeech.savedResult({ results: [Object.assign([{ transcript: "PRIVATE_ACCOUNT_A" }], { isFinal: true })] });
        sparkSpeech.savedEnd();
      });
      await state(page, "idle");
      assert.equal(await ask(page).inputValue(), "");
      assert.equal(await page.evaluate(() => sparkSpeech.aborted), 1);
      await mic(page).click();
      await page.evaluate(() => sparkSpeech.mic.onaudiostart());
      await state(page, "listening");
      await page.context().setOffline(true);
      await page.getByText(/Voice input stopped/).waitFor();
      assert.equal(await page.evaluate(() => sparkSpeech.aborted), 2);
      assert(await mic(page).isDisabled());
      await page.context().setOffline(false);
      await page.evaluate(() => auroraTest.switch("guest"));
      await state(page, "idle");
      await submit(page, "I want a plaza");
      await page.getByRole("region", { name: "Spark response" }).waitFor();
      assert.equal(await ask(page).inputValue(), "I want a plaza");
    } finally { await page.close(); }
  });
  await check("All six owner destinations dispatch only after review and confirmation", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await observe(page, "owner routing");
    try {
      await fixture(page);
      for (const [text, label, expected] of [
        ["Play music", "HOWDI Connect", ["connect", "home"]],
        ["Find a product", "HOWDI Shop", ["shop", "SH02", { q: "Find a product" }]],
        ["Book a ride", "HOWDI Move", ["move", "M01", {}]],
        ["Find a worker", "HOWDI Work", ["work", "W01", {}]],
        ["Find a class", "HOWDI Learn", ["learn", "L01", {}]],
        ["Mandi crop prices", "Kisan", ["roles", "K01", {}]],
      ]) {
        const before = await page.evaluate(() => auroraTest.calls.length);
        await submit(page, text);
        const dialog = page.getByRole("dialog");
        await dialog.waitFor();
        assert.equal(await page.evaluate(() => auroraTest.calls.length), before);
        await dialog.getByRole("button", { name: `Continue to ${label}` }).click();
        await dialog.waitFor({ state: "hidden" });
        assert.deepEqual(await page.evaluate(() => auroraTest.calls.at(-1)), expected);
      }
    } finally { await page.close(); }
  });
  await check("Compact Spark tools reach the existing secondary screens", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await observe(page, "tools navigation");
    try {
      await page.route("**/synthetic-unreachable/api/**", route => route.fulfill({ json: {} }));
      for (const [label, screen] of [
        ["News", "SP07"], ["Learn & research", "SP08"], ["Weather & Kisan", "SP09"],
        ["Utilities", "SP10"], ["Open SmartView", "SV01"], ["Your privacy", "SP06"],
        ["Snap preview", "SP04"], ["Sample plan", "SP05"],
        ["Voice conversation preview", "SP03"],
      ]) {
        await fixture(page);
        await page.locator("summary").filter({ hasText: "Spark tools" }).click();
        await page.getByRole("button", { name: label, exact: true }).click();
        await page.locator(`[data-zen-screen="${screen}"] .zk-page`).waitFor();
      }
    } finally { await page.close(); }
  });
  await check("Draft review retains the keyboard trap, restores focus and rejects stale continuation", async () => {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    await observe(page, "draft keyboard");
    try {
      await fixture(page);
      const tile = page.getByRole("button", { name: /Find a product/ });
      await ask(page).fill("SYNTHETIC_DRAFT");
      await tile.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Find a product" });
      await dialog.waitFor();
      const close = dialog.getByRole("button", { name: "Close action preview" });
      const proceed = dialog.getByRole("button", { name: "Continue to HOWDI Shop" });
      assert(await close.evaluate(el => el === document.activeElement));
      await page.keyboard.press("Shift+Tab");
      assert(await proceed.evaluate(el => el === document.activeElement));
      await page.keyboard.press("Tab");
      assert(await close.evaluate(el => el === document.activeElement));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert(await tile.evaluate(el => el === document.activeElement));
      await tile.click();
      await page.evaluate(() => auroraTest.refresh());
      await dialog.getByText("SYNTHETIC_DRAFT", { exact: true }).waitFor();
      await page.evaluate(() => auroraTest.revoke());
      await proceed.click();
      await dialog.getByRole("alert").waitFor();
      assert.deepEqual(await page.evaluate(() => auroraTest.calls), []);
    } finally { await page.close(); }
  });
  await check("Ask Spark renders actual pending, text response and cancellation from intercepted gateway", async () => {
    const page = await browser.newPage({ viewport: { width: 768, height: 1024 } });
    await observe(page, "gateway fixture");
    let deliver;
    let sendCount = 0, cancelCount = 0;
    try {
      await page.route("**/fixture-api/**", async (route) => {
        const req = route.request(), endpoint = new URL(req.url()).pathname;
        if (endpoint.endsWith("/status")) return route.fulfill({ json: { available: true, real_ai: false, mock: true, quota: { remaining: 10, daily_limit: 10 } } });
        if (endpoint.endsWith("/cancel")) { cancelCount++; return route.fulfill({ json: { cancelled: true } }); }
        if (endpoint.endsWith("/messages")) {
          sendCount++;
          await new Promise(resolve => { deliver = resolve; });
          await route.fulfill({ contentType: "text/event-stream", body: sse("done", { message: { content: "Synthetic gateway answer", mock: true }, quota: { remaining: 9, daily_limit: 10 } }) }).catch(() => {});
          return;
        }
        await route.fulfill({ json: { conversation: { code: "SPC-fixture-snow" } } });
      });
      await fixture(page, "SP02");
      await page.getByText(/Test mode — answers come from a mock provider/).waitFor();
      const input = page.getByRole("textbox", { name: "Ask a follow-up" });
      await input.fill("Please explain photosynthesis"); await input.press("Enter");
      await state(page, "thinking");
      await page.waitForFunction(() => document.querySelector(".spark-chat-progress").textContent === "Thinking…");
      const until = Date.now() + 4000;
      while (!deliver && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 20));
      assert(deliver);
      await page.screenshot({ path: path.join(out, "fixture-thinking-768.png") });
      deliver(); deliver = undefined;
      await page.getByText("Synthetic gateway answer", { exact: true }).waitFor();
      await state(page, "responding");
      await page.screenshot({ path: path.join(out, "fixture-response-768.png") });
      await input.fill("Explain it again"); await input.press("Enter");
      await state(page, "thinking");
      await page.getByRole("button", { name: "Stop response" }).click();
      await page.getByText("Stopped.", { exact: true }).waitFor();
      const cancelDeadline = Date.now() + 4000;
      while (cancelCount === 0 && Date.now() < cancelDeadline) await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(cancelCount, 1);
      deliver?.();
      await page.evaluate(() => sparkChatTest.switch("B"));
      await state(page, "idle");
      assert.equal(await page.getByText("Synthetic gateway answer", { exact: true }).count(), 0);
      assert(sendCount >= 1);
    } finally { deliver?.(); await page.close(); }
  });
} finally {
  await browser.close();
  await dev.close();
  await new Promise((resolve) => built.httpServer.close(resolve));
  await writeFile(path.join(out, "browser-results.json"), JSON.stringify({ rows, pageErrors, consoleErrors, ownerWrites }, null, 2));
}
console.log(JSON.stringify({ passed: rows.filter(row => row.pass).length, failed: rows.filter(row => !row.pass).length, pageErrors, consoleErrors: consoleErrors.length, ownerWrites }));
if (rows.some(row => !row.pass) || pageErrors.length || consoleErrors.length || ownerWrites.length) process.exitCode = 1;
