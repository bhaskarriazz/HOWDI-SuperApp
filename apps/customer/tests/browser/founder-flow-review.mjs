import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");

const baseUrl = process.env.HOWDI_REVIEW_URL || "http://127.0.0.1:5173/tests/browser/howdi-founder-flow/";
const repoRoot = path.resolve(process.cwd());
const evidenceDir = path.join(repoRoot, "docs/evidence/cw2-founder-v3");
const screenshotsDir = path.join(evidenceDir, "screenshots");
await fs.mkdir(screenshotsDir, { recursive: true });
await fs.rm(screenshotsDir, { recursive: true, force: true });
await fs.mkdir(screenshotsDir, { recursive: true });

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const consoleErrors = [];
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, recordVideo: { dir: evidenceDir, size: { width: 1440, height: 1000 } } });
const page = await context.newPage();
page.on("pageerror", error => consoleErrors.push(error.message));
page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });

const screenshot = async name => {
  const fixtureChrome = await page.addStyleTag({ content: ".fixture-switcher,.fixture-ribbon{display:none!important}" });
  await page.screenshot({ path: path.join(screenshotsDir, name), fullPage: true, animations: "disabled" });
  await fixtureChrome.evaluate(node => node.remove());
};
const goto = async (view, width = 1440, height = 1000, theme = "light") => {
  await page.setViewportSize({ width, height });
  await page.goto(`${baseUrl}?view=${encodeURIComponent(view)}&theme=${encodeURIComponent(theme)}`, { waitUntil: "networkidle" });
  await page.locator(".fixture-ribbon").waitFor();
};
const dimensions = async selector => page.locator(selector).evaluate(el => { const r = el.getBoundingClientRect(); return { x:r.x,y:r.y,width:r.width,height:r.height,ratio:r.width/r.height }; });

try {
  await goto("splash", 1440, 1300);
  await page.getByRole("button", { name: /Enter World/ }).waitFor();
  await screenshot("splash-1440-light.png");
  await page.getByRole("button", { name: /Enter World/ }).click();
  await page.getByRole("heading", { name: "Welcome to HOWDI" }).waitFor();

  for (const width of [1024, 1280, 1440, 1920, 3840]) {
    await goto("welcome", width, Math.max(1300, Math.min(1500, Math.round(width * .72))));
    await page.locator(".fhv-welcome-grid").waitFor();
    await screenshot(`welcome-${width}-light.png`);
  }
  await goto("welcome", 1440, 1300, "dark");
  await screenshot("welcome-1440-dark.png");

  await goto("signup", 1440, 1000);
  await page.locator(".fhv-auth-form").waitFor();
  assert.equal(await page.getByRole("button", { name: "Continue to verification" }).isDisabled(), true, "Sign up must fail closed without the auth facade");
  await screenshot("signup-no-auth-service-1440.png");

  for (const width of [1024, 1280, 1440, 1920, 3840]) {
    await goto("home", width, Math.max(1300, Math.min(1500, Math.round(width * .72))));
    await page.locator(".fhv-home-grid").waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflow, false, `Home horizontal overflow at ${width}px`);
    await screenshot(`home-${width}-light.png`);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await screenshot(`home-${width}-dark.png`);
    if (width === 1440) {
      const dockOrder = await page.locator(".fhv-dock button span").allTextContents();
      assert.deepEqual(dockOrder, ["Connect", "Shop", "Spark", "Move", "Work", "Learn"]);
      const hpay = page.locator(".fhv-utility.disabled");
      assert.equal(await hpay.getAttribute("aria-disabled"), "true");
    }
  }
  for (const width of [390, 768, 820]) {
    await goto("home", width, 900);
    await page.locator(".fhv-dock").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Home horizontal overflow at ${width}px`);
    await screenshot(`home-${width}-mobile-regression.png`);
  }

  await goto("login", 1440, 1000);
  await page.locator(".fhv-auth-form").waitFor();
  assert.equal(await page.getByRole("button", { name: "Sign in with password" }).isDisabled(), true, "No auth facade should fail closed");
  await screenshot("login-no-auth-service-1440.png");

  await goto("pillars", 1440, 1100);
  await page.getByRole("heading", { name: "Choose your HOWDI worlds" }).waitFor();
  await page.getByRole("button", { name: /Learn/ }).click();
  assert.equal(await page.getByRole("button", { name: /Learn/ }).getAttribute("aria-pressed"), "true");
  await screenshot("pillars-fixture-1440.png");
  await goto("companion", 1440, 1100);
  await page.getByRole("heading", { name: "Meet Ask HOWDI" }).waitFor();
  await page.getByRole("button", { name: "Mint" }).click();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.getByRole("alert").filter({ hasText: "preference storage is unavailable" }).waitFor();
  await screenshot("companion-no-preference-service-1440.png");
  await goto("pass", 1440, 1100);
  await page.getByRole("heading", { name: "Your HOWDI account" }).waitFor();
  await screenshot("pass-fixture-1440.png");
  await page.getByRole("button", { name: "Continue to Home" }).click();
  await page.getByRole("heading", { name: "Open a HOWDI area" }).waitFor();

  await goto("vibe-wide", 1440, 900);
  const video = page.locator("#fixture-video");
  await video.waitFor();
  await video.evaluate(el => { el.currentTime = 2; });
  await page.getByRole("button", { name: /Open 8 comments/ }).click();
  await page.getByRole("region", { name: "Comments panel" }).waitFor();
  const timeWhileOpen = await video.evaluate(el => el.currentTime);
  assert.ok(timeWhileOpen >= 1.5, `Vibe player remounted while opening comments: ${timeWhileOpen}`);
  await page.getByRole("button", { name: "Newest" }).click();
  assert.equal(await page.getByRole("button", { name: "Newest" }).getAttribute("aria-pressed"), "true");
  const syntheticLike = page.locator('.fvc-comment[data-comment-id="synthetic-1"]').getByRole("button", { name: /Like · 4/ });
  await syntheticLike.click();
  assert.equal(await page.locator('.fvc-comment[data-comment-id="synthetic-1"]').getByRole("button", { name: /Liked · 5/ }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "View 3 replies" }).click();
  await page.getByText("Sample reply in an expandable thread.").waitFor();
  const composer = page.getByRole("textbox", { name: "Add a comment" });
  await composer.fill("Keyboard submitted fixture comment");
  await composer.press("Control+Enter");
  await page.getByText("Keyboard submitted fixture comment").waitFor();
  assert.ok((await video.evaluate(el => el.currentTime)) >= timeWhileOpen - .25, "Vibe position changed after comment submission");
  await screenshot("vibe-16-9-comments-1440.png");
  await page.locator('.fvc-comment:has-text("Keyboard submitted fixture comment")').getByRole("button", { name: "Delete" }).click();
  await page.getByText("Keyboard submitted fixture comment").waitFor({ state: "detached" });
  await page.getByRole("heading", { name: "Comments 3" }).waitFor();

  await goto("vibe-wide", 1440, 900, "dark");
  await page.getByRole("button", { name: /Open 8 comments/ }).click();
  assert.equal(await page.locator(".fvc-root").evaluate(el => el.classList.contains("is-dark")), true);
  assert.equal(await page.locator(".fvc-panel").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(16, 29, 44)");
  await screenshot("vibe-16-9-comments-1440-dark.png");

  await goto("vibe-tall", 1440, 900);
  await page.getByRole("button", { name: /Open 8 comments/ }).click();
  await page.locator(".fvc-panel").waitFor();
  const portrait = await dimensions("#fixture-video");
  assert.ok(portrait.ratio < .8, `Expected portrait video stage, got ${portrait.ratio}`);
  await screenshot("vibe-9-16-comments-1440.png");

  await goto("vibe-tall", 1440, 900, "dark");
  await page.getByRole("button", { name: /Open 8 comments/ }).click();
  await screenshot("vibe-9-16-comments-1440-dark.png");

  await goto("vibe-mobile", 390, 844);
  await page.getByRole("button", { name: /Open 8 comments/ }).click();
  await page.locator(".fvc-panel.mobile").waitFor();
  const beforeResize = await dimensions(".fvc-panel.mobile");
  const handle = page.getByRole("separator", { name: "Resize comments panel" });
  const handleBox = await handle.boundingBox();
  await page.mouse.move(handleBox.x + 10, handleBox.y + 8);
  await page.mouse.down(); await page.mouse.move(handleBox.x + 10, handleBox.y - 55, { steps: 4 }); await page.mouse.up();
  const afterResize = await dimensions(".fvc-panel.mobile");
  assert.ok(afterResize.height > beforeResize.height, "Mobile comments drawer did not resize");
  await handle.focus(); await page.keyboard.press("End");
  assert.equal(await handle.getAttribute("aria-valuenow"), "84", "Keyboard resize should expand the comments sheet");
  await page.keyboard.press("Home");
  assert.equal(await handle.getAttribute("aria-valuenow"), "44", "Keyboard resize should collapse the comments sheet");
  await page.keyboard.press("End");
  await screenshot("vibe-mobile-comments-resized-390.png");
  await composer.focus();
  await page.setViewportSize({ width: 390, height: 584 });
  const composerBounds = await dimensions(".fvc-composer");
  assert.ok(composerBounds.y + composerBounds.height <= 584, "Composer should stay visible after the viewport shrinks for a keyboard");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fvc-panel.mobile").count(), 0, "Escape should close the contextual comments sheet");
  await page.waitForFunction(() => document.querySelector(".fvc-open") === document.activeElement);

  await goto("vibe-tv", 1920, 1080);
  await page.getByRole("button", { name: /Open 8 comments/ }).click();
  await page.getByRole("button", { name: "Close comments" }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Close comments", "TV opens on a remote-focusable panel control, not a text keyboard");
  await screenshot("vibe-tv-comments-1920.png");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Newest", "TV down arrow moves focus to the nearest sort control");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Top", "TV left arrow moves focus through adjacent panel controls");
  await page.keyboard.press("Backspace");
  await page.getByRole("button", { name: /Open 8 comments/ }).waitFor();
  await page.waitForFunction(() => document.activeElement.classList.contains("fvc-open"));
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains("fvc-open")), true, "TV back restores focus to the comments opener");

  await goto("story-quick", 1440, 1000);
  await page.getByRole("heading", { name: "Quick Send" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Send to", exact: true }).isDisabled(), true, "Quick Send must remain disabled without auth and share contract");
  const storyBox = await dimensions(".fsw-stage");
  assert.ok(Math.abs(storyBox.ratio - 9/16) < .04, `Story stage should be 9:16, got ${storyBox.ratio}`);
  await page.locator("#fsw-audience").selectOption("Close friends");
  assert.equal(await page.locator("#fsw-audience").inputValue(), "Close friends");
  await screenshot("story-quick-send-close-friends-1440.png");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Post", exact: true }).getAttribute("aria-pressed"), "true");
  await screenshot("story-quick-send-post-choice-1440.png");
  await page.getByRole("button", { name: "Person", exact: true }).click();
  await page.getByLabel("Choose a person").selectOption("person:0");
  const recipientConfirmation = page.getByLabel("Confirm sending to @fixture_friend");
  await recipientConfirmation.check();
  assert.equal(await page.getByRole("button", { name: "Send to", exact: true }).isDisabled(), true, "Recipient confirmation must not bypass absent auth/share services");
  await goto("story-edit", 1440, 1000);
  await page.getByRole("heading", { name: "Optional editing" }).waitFor();
  assert.equal(await page.locator(".fsw-toolrail button").last().isDisabled(), true);
  await screenshot("story-editor-contract-gates-1440.png");

  await goto("story-quick", 1440, 1000, "dark");
  await page.getByRole("heading", { name: "Quick Send" }).waitFor();
  assert.equal(await page.locator(".fsw-root").evaluate(el => el.classList.contains("is-dark")), true);
  await screenshot("story-quick-send-1440-dark.png");
  await goto("story-edit", 1440, 1000, "dark");
  await page.getByRole("heading", { name: "Optional editing" }).waitFor();
  await screenshot("story-editor-contract-gates-1440-dark.png");

  await goto("home", 1440, 900);
  await page.getByRole("button", { name: "Open Connect" }).click();
  await page.getByRole("status").filter({ hasText: "Host route handoff requested: connect" }).waitFor();
  assert.deepEqual(consoleErrors, [], `Browser console errors: ${consoleErrors.join("\n")}`);

  const videoPath = await page.video().path();
  await context.close();
  const outputVideo = path.join(evidenceDir, "cw2-founder-v3-interaction-review.webm");
  await fs.copyFile(videoPath, outputVideo);
  for (const file of await fs.readdir(evidenceDir)) {
    if (file.startsWith("page@") && file.endsWith(".webm")) await fs.rm(path.join(evidenceDir, file), { force: true });
  }
  const screenshotCount = (await fs.readdir(screenshotsDir)).filter(file => file.endsWith(".png")).length;
  console.log(JSON.stringify({ status: "PASS", screens: screenshotCount, widths: [390, 768, 820, 1024, 1280, 1440, 1920, 3840], interactionChecks: ["splash to welcome", "sign up fails closed", "sign in fails closed", "pillar selection", "preference save fails closed", "welcome pass home review states", "six-pillar order", "HPay inert", "Vibe playback position", "Top/Newest ordering", "comment like/delete/count refresh", "expanded replies", "Ctrl+Enter comment", "pointer+keyboard comments-sheet resize", "keyboard-shrunken viewport composer", "Escape close/focus restore", "portrait ratio", "TV comment panel initial focus", "TV directional focus", "TV Backspace closes and restores focus", "Story audience selection", "recipient confirmation", "Quick Send contract gate", "Story editor unsupported tools disabled", "host route callback"], screenshotsDir, recording: outputVideo, consoleErrors }));
} catch (error) {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  throw error;
} finally {
  await browser.close().catch(() => {});
}
