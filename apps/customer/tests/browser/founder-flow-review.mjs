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
  const firstComment = page.locator('.fvc-comment[data-comment-id="synthetic-1"]');
  await firstComment.getByRole("button", { name: "Translate to Telugu" }).click();
  await page.getByText(/Fixture translation for synthetic-1/).waitFor();
  assert.match(await firstComment.locator(".fvc-comment-body > p").innerText(), /synthetic only/);
  await firstComment.getByRole("button", { name: "Show original" }).click();
  assert.equal((await firstComment.locator(".fvc-comment-body > p").innerText()).startsWith("The video remains visible"), true);
  await firstComment.getByRole("button", { name: "More actions for @asha_sample" }).click();
  await page.getByRole("button", { name: "Report comment" }).click();
  await firstComment.getByRole("button", { name: "More actions for @asha_sample" }).click();
  await page.getByRole("button", { name: "Block @asha_sample" }).click();
  assert.deepEqual(await page.evaluate(() => window.__syntheticSafetyActions), ["report:synthetic-1", "block:asha_sample"]);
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

  for (const width of [1024, 1280, 1440, 1920]) {
    for (const theme of ["light", "dark"]) {
      await goto("vibe-wide", width, 1000, theme);
      await page.getByRole("button", { name: /Open 8 comments/ }).click();
      await page.locator(".fvc-panel").waitFor();
      const playerBounds = await dimensions("#fixture-video");
      assert.ok(playerBounds.width > 0 && playerBounds.height > 0, `Vibe player should remain visible at ${width}px (${theme})`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Vibe horizontal overflow at ${width}px (${theme})`);
      await screenshot(`vibe-desktop-${width}-${theme}.png`);
    }
  }

  await goto("story-quick", 1440, 1000);
  await page.getByRole("heading", { name: "Quick Send" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Send to", exact: true }).isDisabled(), false, "Synthetic fixture supplies a session and share controller");
  const storyBox = await dimensions(".fsw-stage");
  assert.ok(Math.abs(storyBox.ratio - 9/16) < .04, `Story stage should be 9:16, got ${storyBox.ratio}`);
  await page.locator("#fsw-audience").selectOption("Named list");
  assert.equal(await page.locator("#fsw-audience").inputValue(), "Named list");
  assert.equal(await page.getByRole("button", { name: "Send to", exact: true }).isDisabled(), true, "Named audience must fail closed until a saved list is selected");
  await page.getByRole("alert").filter({ hasText: "Synthetic saved-audience load failure" }).waitFor();
  await page.getByRole("button", { name: "Retry" }).click();
  await page.getByRole("alert").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Choose private list" }).click();
  await page.getByRole("dialog", { name: "Synthetic audience selector" }).waitFor();
  await screenshot("story-named-audience-picker-1440-light.png");
  await page.getByRole("button", { name: /Use 💚 Close Circle/ }).click();
  await page.getByText("3 saved accounts are selected. HOWDI checks the list version when sharing.").waitFor();
  const audienceCallback = await page.evaluate(() => window.__storyAudienceSelection);
  assert.equal(audienceCallback.audience, "Named list", "The legacy audience callback keeps its string first argument");
  assert.deepEqual(audienceCallback.list, { code: `aud_${"a".repeat(32)}`, name: "Close Circle", emoji: "💚", version: 3, memberCount: 3 });
  assert.match(await page.locator(".fsw-audience-summary").innerText(), /Close Circle/);
  await screenshot("story-named-audience-selected-1440-light.png");
  await page.getByRole("button", { name: "Send to", exact: true }).click();
  await page.getByRole("alert").filter({ hasText: "Synthetic publish interruption" }).waitFor();
  const failedAttempt = await page.evaluate(() => window.__storyPublishPayloads[0]);
  assert.equal(failedAttempt.audience, "Named list");
  assert.match(failedAttempt.audience_list_code, /^aud_[A-Za-z0-9_-]{32}$/);
  assert.equal(failedAttempt.audience_list_version, 3);
  assert.match(failedAttempt.client_request_key, /^[0-9a-f-]{36}$/i);
  await page.getByRole("button", { name: "Send to", exact: true }).click();
  await page.getByText("Shared to 💚 Close Circle · 3 included").waitFor();
  const attempts = await page.evaluate(() => window.__storyPublishPayloads);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].client_request_key, attempts[1].client_request_key, "Retry must retain the private publish idempotency key");
  await screenshot("story-named-audience-published-fixture-only-1440-light.png");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Post", exact: true }).getAttribute("aria-pressed"), "true");
  await screenshot("story-quick-send-post-choice-1440.png");
  await page.getByRole("button", { name: "Person", exact: true }).click();
  await page.getByLabel("Choose a person").selectOption("person:fixture-person-1");
  const recipientConfirmation = page.getByLabel("Confirm sending to @fixture_friend");
  await recipientConfirmation.check();
  assert.equal(await page.getByRole("button", { name: "Send to", exact: true }).isDisabled(), false, "A stable recipient id and explicit confirmation enable the host callback");
  await page.getByRole("button", { name: "Send to", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "HOWDI confirmed the share" }).waitFor();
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

  for (const width of [1024, 1280, 1440, 1920]) {
    for (const theme of ["light", "dark"]) {
      for (const view of ["story-quick", "story-edit"]) {
        await goto(view, width, 1000, theme);
        await page.locator(".fsw-workspace").waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${view} horizontal overflow at ${width}px (${theme})`);
        const stageBounds = await dimensions(".fsw-stage");
        assert.ok(stageBounds.width > 0 && stageBounds.height > 0, `${view} preview should be visible at ${width}px (${theme})`);
        await screenshot(`${view}-${width}-${theme}.png`);
      }
    }
  }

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
  console.log(JSON.stringify({ status: "PASS", screens: screenshotCount, widths: [390, 768, 820, 1024, 1280, 1440, 1920, 3840], interactionChecks: ["splash to welcome", "sign up fails closed", "sign in fails closed", "pillar selection", "preference save fails closed", "welcome pass home review states", "six-pillar order", "HPay inert", "Vibe playback position", "Top/Newest ordering", "service-returned translation toggle", "controller-gated report/block", "comment like/delete/count refresh", "expanded replies", "Ctrl+Enter comment", "pointer+keyboard comments-sheet resize", "keyboard-shrunken viewport composer", "Escape close/focus restore", "portrait ratio", "TV comment panel initial focus", "TV directional focus", "TV Backspace closes and restores focus", "named audience loading failure/retry", "named audience private no-fallback gate", "audience list summary/name/emoji/count/version", "private publish contract + idempotent retry", "recipient stable-ID confirmation", "Story editor unsupported tools disabled", "desktop Vibe and Story 1024/1280/1440/1920 light/dark", "host route callback"], screenshotsDir, recording: outputVideo, consoleErrors }));
} catch (error) {
  await context.close().catch(() => {});
  await browser.close().catch(() => {});
  throw error;
} finally {
  await browser.close().catch(() => {});
}
