import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const playwrightModule = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = playwrightModule.chromium || playwrightModule.default?.chromium || playwrightModule["module.exports"]?.chromium;
if (!chromium) throw new Error("Playwright Chromium is unavailable. Set PLAYWRIGHT_MODULE to the installed Playwright package.");

const here = path.dirname(fileURLToPath(import.meta.url));
const customerRoot = path.resolve(here, "../..");
const repoRoot = path.resolve(customerRoot, "../..");
const evidenceRoot = path.join(repoRoot, "docs/evidence/universal-comments-20261127");
const screenshotsDir = path.join(evidenceRoot, "screenshots");
await fs.mkdir(screenshotsDir, { recursive: true });

const vite = await createServer({
  root: customerRoot,
  configFile: false,
  plugins: [react()],
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
});
await vite.listen();
const address = vite.httpServer.address();
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const consoleErrors = [];
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  recordVideo: { dir: evidenceRoot, size: { width: 390, height: 844 } },
});
const page = await context.newPage();
page.on("pageerror", error => consoleErrors.push(error.message));
page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });

const goto = async (width, theme = "light", view = "connect-comments") => {
  await page.setViewportSize({ width, height: width <= 820 ? 844 : 900 });
  await page.goto(`http://127.0.0.1:${address.port}/tests/browser/howdi-founder-flow/?view=${view}&theme=${theme}`, { waitUntil: "networkidle" });
  if (view === "connect-comments") await page.getByRole("button", { name: "Open Connect comments" }).waitFor();
};
const snap = async name => page.screenshot({ path: path.join(screenshotsDir, name), fullPage: true, animations: "disabled" });

let recordingPath;
try {
  await goto(390, "light");
  await page.getByRole("button", { name: "Open Connect comments" }).click();
  const panel = page.getByRole("region", { name: "Comments panel" });
  await panel.waitFor();
  assert.equal(await panel.getByRole("textbox", { name: "Add a comment" }).evaluate(el => document.activeElement === el), true, "keyboard focus enters the comments composer");
  await panel.getByRole("separator", { name: "Resize comments panel" }).focus();
  await page.keyboard.press("Shift+Tab");
  assert.equal(await panel.getByRole("textbox", { name: "Add a comment" }).evaluate(el => document.activeElement === el), true, "the modal focus loop keeps Shift+Tab inside");
  assert.equal(await page.locator(".fixture-ribbon").isVisible(), false, "review capture must not show fixture controls over the comments UI");
  assert.equal(await panel.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");
  assert.equal(await page.locator(".howdi-connect-comment-dialog").getAttribute("aria-modal"), "true");
  assert.equal(await panel.getByRole("button", { name: "Top" }).count(), 0, "Connect API exposes no comment sort contract");
  assert.equal(await panel.getByRole("button", { name: "Report comment" }).count(), 0, "Comment reports remain unavailable without an accepted moderation snapshot contract");
  assert.equal(await panel.getByRole("textbox", { name: "Add a comment" }).getAttribute("maxlength"), "1000");
  await snap("connect-comments-390-light.png");

  await panel.getByRole("button", { name: "View 1 reply" }).click();
  await panel.getByText("A threaded reply fixture.").waitFor();
  const rootComment = panel.locator('[data-comment-id="synthetic-connect-1"]');
  await rootComment.getByRole("button", { name: "Like · 2" }).click();
  await rootComment.getByRole("button", { name: "Liked · 3" }).waitFor();
  await rootComment.getByRole("button", { name: "Reply" }).click();
  const replyComposer = panel.getByRole("textbox", { name: "Reply to @asha_sample" });
  await replyComposer.fill("Synthetic reply through the existing thread contract");
  await replyComposer.press("Control+Enter");
  await panel.getByText("Synthetic reply through the existing thread contract").waitFor();

  const composer = panel.getByRole("textbox", { name: "Add a comment" });
  await composer.fill("Synthetic top-level comment for component acceptance");
  await composer.press("Control+Enter");
  await panel.getByText("Synthetic top-level comment for component acceptance").waitFor();
  const createdComment = page.locator('.fvc-comment:has-text("Synthetic top-level comment for component acceptance")');
  await createdComment.getByRole("button", { name: /More actions for comment by @fixture_viewer/ }).click();
  await page.getByRole("menuitem", { name: "Edit comment" }).click();
  const editBox = panel.getByRole("textbox", { name: "Edit your comment" });
  await editBox.fill("Edited synthetic comment");
  await panel.getByRole("button", { name: "Save" }).click();
  const editedComment = page.locator('.fvc-comment:has-text("Edited synthetic comment")');
  await editedComment.locator(".fvc-edited").waitFor();
  await snap("connect-comments-390-light-interactions.png");

  page.once("dialog", dialog => dialog.accept());
  await editedComment.getByRole("button", { name: /More actions for comment by @fixture_viewer/ }).click();
  await page.getByRole("menuitem", { name: "Delete comment" }).click();
  await panel.getByText("This comment was deleted.").waitFor();

  await panel.getByRole("textbox", { name: "Add a comment" }).fill("Account A draft stays scoped");
  await panel.getByRole("button", { name: "Close comments" }).click();
  await page.getByRole("button", { name: "Switch synthetic account" }).click();
  await page.getByRole("button", { name: "Open Connect comments" }).click();
  const accountBComposer = page.getByRole("textbox", { name: "Add a comment" });
  await accountBComposer.waitFor();
  assert.equal(await accountBComposer.inputValue(), "", "Switching the account scope must not reveal the previous account's draft");
  await snap("connect-comments-390-account-b-light.png");
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  await page.waitForFunction(() => document.activeElement === document.querySelector("[data-connect-comments-opener]"));
  assert.equal(await page.getByRole("button", { name: "Open Connect comments" }).evaluate(el => document.activeElement === el), true, "closing restores focus to the opener");

  await goto(1024, "light", "connect-story");
  await page.getByRole("heading", { name: "Stories" }).waitFor();
  assert.equal(await page.locator(".hsv-stats span").count(), 0, "missing fixture engagement values must not render fabricated zero counts");
  await snap("connect-story-1024-light.png");
  await page.getByRole("button", { name: "React with a heart" }).click();
  await page.getByRole("button", { name: "More reactions" }).click();
  await page.getByRole("button", { name: "👏" }).click();
  const storyInteractions = await page.evaluate(() => window.__syntheticStoryInteractions || []);
  assert.deepEqual(storyInteractions.slice(0, 2).map(action => [action.kind, action.reaction]), [["reaction", "❤️"], ["reaction", "👏"]]);
  const storyReply = "Synthetic Story reply callback only";
  const storyReplyBox = page.getByRole("textbox", { name: "Reply to Story" });
  await storyReplyBox.fill("Synthetic Story reply failure fixture");
  await page.getByRole("button", { name: "Send reply" }).click();
  assert.equal(await storyReplyBox.inputValue(), "Synthetic Story reply failure fixture", "a failed Story reply callback keeps the typed draft");
  await storyReplyBox.fill(storyReply);
  await page.getByRole("button", { name: "Send reply" }).click();
  assert.deepEqual(await page.evaluate(() => window.__syntheticStoryInteractions.at(-1)), { kind: "reply", storyId: "synthetic-story-810", reply: storyReply });
  assert.equal(await storyReplyBox.inputValue(), "", "the composer clears only after a confirmed callback");

  await goto(1440, "dark");
  await page.getByRole("button", { name: "Open Connect comments" }).click();
  const darkPanel = page.getByRole("region", { name: "Comments panel" });
  await darkPanel.waitFor();
  assert.equal(await darkPanel.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(16, 29, 44)", "dark theme must reach the standalone Connect panel");
  await snap("connect-comments-1440-dark.png");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "Desktop discussion should not create horizontal overflow");
  assert.equal(consoleErrors.length, 0, `Browser console errors: ${consoleErrors.join(" | ")}`);
  recordingPath = await page.video().path();
} finally {
  await context.close();
  await browser.close();
  await vite.close();
}
if (recordingPath) await fs.copyFile(recordingPath, path.join(evidenceRoot, "connect-comments-walkthrough.webm"));
console.log(JSON.stringify({ status: "PASS", environment: "synthetic React fixture; no authenticated backend", checks: 32, screenshotsDir, recording: path.join(evidenceRoot, "connect-comments-walkthrough.webm"), consoleErrors }));
