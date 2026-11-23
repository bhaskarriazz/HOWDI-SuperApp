// Mounted React fixture with synthetic callbacks. This does not test a live backend or authorize private Story sharing.
// PLAYWRIGHT=<module path> STORY_SHOTS=<evidence directory> node apps/customer/tests/connect-v5-stories.browser.mjs
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "vite";

const playwright = process.env.PLAYWRIGHT ? pathToFileURL(path.resolve(process.env.PLAYWRIGHT)).href : "playwright";
const { chromium } = await import(playwright);
const shots = process.env.STORY_SHOTS ? path.resolve(process.env.STORY_SHOTS) : null;
const fixture = "/tests/fixtures/connect-v5-stories/";
const widths = (process.env.STORY_WIDTHS || "360,390,768,820,1024,1280,1440,1920").split(",").map(Number);
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), server: { host: "127.0.0.1", port: 0, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    args: ["--no-sandbox"],
    ...(process.env.HOWDI_CHROME ? { executablePath: path.resolve(process.env.HOWDI_CHROME) } : {}),
  });
  if (shots) await mkdir(shots, { recursive: true });
  for (const width of widths) {
    for (const theme of ["light", "dark"]) {
      const record = shots && width === 390 && theme === "light";
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: theme,
        ...(record ? { recordVideo: { dir: shots, size: { width, height: 900 } } } : {}),
      });
      try {
        await context.route(/fonts\.googleapis|fonts\.gstatic/, (route) => route.abort());
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(new URL(`${fixture}?theme=${theme}&story=11`, origin).href);
        const stage = page.locator(".hsv-stage");
        const story = page.getByRole("button", { name: /^Story by Mira Rao/ });
        await stage.waitFor({ timeout: 8000 }).catch(async () => {
          if (shots) await page.screenshot({ path: path.join(shots, `story-debug-${width}-${theme}.png`), fullPage: true });
          throw new Error(`Story viewer did not open: ${JSON.stringify({ text: await page.locator("body").innerText(), errors })}`);
        });
        assert.equal(await story.getAttribute("aria-expanded"), "true");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true,
          JSON.stringify(await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
            parents: [...document.querySelectorAll("#root, .howdi-app, .connect-v5, main, .hsv, .hsv-stage, .hsv-viewer")].map(node => { const box = node.getBoundingClientRect(); return { className: node.className, left: box.left, right: box.right, width: box.width, computedWidth: getComputedStyle(node).width, boxSizing: getComputedStyle(node).boxSizing }; }),
            overflowing: [...document.querySelectorAll("body *")].map(node => { const box = node.getBoundingClientRect(); return { tag: node.tagName, className: typeof node.className === "string" ? node.className : "", left: box.left, right: box.right, width: box.width, scrollWidth: node.scrollWidth }; }).filter(item => item.right > innerWidth + 1 || item.left < -1).slice(0, 12) }))));
        assert.equal(await page.locator(".hsv-media").evaluate(node => getComputedStyle(node).objectFit), "contain");
        assert.equal(await page.locator(".hsv").evaluate(node => getComputedStyle(node).backgroundColor), theme === "dark" ? "rgb(17, 26, 51)" : "rgb(255, 255, 255)");
        if (shots) await page.screenshot({ path: path.join(shots, `story-viewer-${width}-${theme}.png`), fullPage: true, animations: "disabled" });

        const reply = page.getByRole("textbox", { name: "Reply to Mira" });
        await reply.fill("Fixture reply");
        await page.getByRole("button", { name: "Send reply" }).click();
        assert.equal(await reply.inputValue(), "Fixture reply");
        await page.getByRole("button", { name: "Send reply" }).click();
        await page.getByText("Story reply sent.", { exact: true }).waitFor();
        assert.equal(await reply.inputValue(), "");
        await page.getByRole("button", { name: "React with a heart" }).click();
        assert.match(await page.getByRole("button", { name: "React with a heart" }).getAttribute("class"), /\bon\b/);
        await page.getByRole("button", { name: "Share", exact: true }).click();
        assert.equal(await page.evaluate(() => window.storyFixtureCalls.filter((call) => call.path.endsWith("/share")).length), 1);
        await page.getByRole("button", { name: /^Story by Anu Shah/ }).click();
        assert.equal(await page.getByRole("button", { name: "Sharing unavailable" }).isDisabled(), true);
        await page.getByRole("button", { name: /^Story by Sam Teja/ }).click();
        await page.getByText("Couldn't load this story's media.").waitFor();
        await page.getByRole("button", { name: "Retry", exact: true }).click();
        await page.getByText("Couldn't load this story's media.").waitFor();
        await page.keyboard.press("Escape");
        await stage.waitFor({ state: "hidden" });

        await page.getByRole("button", { name: "Create Story", exact: true }).click();
        const composer = page.getByRole("region", { name: "New story" });
        await composer.waitFor();
        assert.equal(await composer.evaluate(node => getComputedStyle(node).position), "relative");
        assert.equal(await page.getByRole("dialog").count(), 0);
        await composer.getByRole("button", { name: "Text", exact: true }).click();
        await composer.getByRole("textbox", { name: "Story text" }).fill("A draft for close friends");
        await composer.getByRole("button", { name: "Close friends", exact: true }).click();
        assert.equal(await composer.locator('input[capture="environment"]').count(), 2);
        if (shots) await page.screenshot({ path: path.join(shots, `story-composer-${width}-${theme}.png`), fullPage: true, animations: "disabled" });
        await page.keyboard.press("Escape");
        await composer.waitFor({ state: "hidden" });
        assert.equal(await page.getByRole("button", { name: "Create Story", exact: true }).evaluate(node => document.activeElement === node), true);
        await page.getByRole("button", { name: "Create Story", exact: true }).click();
        await composer.getByText("Draft restored.", { exact: true }).waitFor();
        assert.equal(await composer.getByRole("textbox", { name: "Story text" }).inputValue(), "A draft for close friends");
        await composer.getByRole("button", { name: "Share story", exact: true }).click();
        await page.getByText("Your story is live for 24 hours.", { exact: true }).waitFor();
        const post = await page.evaluate(() => window.storyFixtureCalls.find((call) => call.method === "POST" && call.path === "/api/connect/stories"));
        assert.equal(post.body.audience, "Close friends");
        assert.equal(post.body.content, "A draft for close friends");
        assert.equal("user_id" in post.body, false);
        assert.deepEqual(errors, []);
        if (width === widths[0] && theme === "light") {
          await page.goto(new URL(`${fixture}?theme=${theme}&story=999`, origin).href);
          await page.getByText("This story is unavailable.", { exact: true }).waitFor();
          assert.equal(await stage.count(), 0);
          assert.deepEqual(await page.evaluate(() => window.storyFixtureCalls), []);
          await story.click();
          await stage.waitFor();
        }
        console.log(`PASS ${width}px ${theme}: scoped selection, reply success/failure, sharing, media recovery, inline draft and publish payload`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
