// Run against the Customer build. SHOTS stores viewport captures and a JSON receipt.
// BASELINE=1 with DIST pointing to the Phase 1 build captures the same inputs before the UI patch.
import assert from "node:assert/strict";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const baseline = process.env.BASELINE === "1";
const output = process.env.SHOTS;
const dimensions = { 390: 844, 768: 1024, 1280: 800, 1440: 900 };
const widths = (process.env.WIDTHS || Object.keys(dimensions).join(",")).split(",").map(Number);
const themes = (process.env.THEMES || "dark,light").split(",");
const primaryLabels = ["Personal", "Business / Seller", "Worker", "Teacher / Student", "Kisan / Farmer", "Organisation"];
const pillars = ["Connect", "Shop", "Spark", "Move", "Work", "Learn"];
const fieldsByRole = {
  Personal: [],
  "Business / Seller": [["Store or Business Name", "e.g. Royal Organics, Sharma Textiles…"], ["Business Category", "e.g. Grocery, Fashion, Electronics, Services…"]],
  Worker: [["Primary Skill or Service", "e.g. Electrician, Carpenter, Driver, Delivery…"], ["Experience & Availability", "e.g. 5+ years, Full-time / Weekends…"]],
  Teacher: [["School or Educational Institution", "e.g. DPS, University of Hyderabad…"], ["Subject or Domain", "e.g. Mathematics, Physics, English…"]],
  Student: [["School, College or Institution", "e.g. Hyderabad Public School, IIT Delhi…"], ["Class, Grade or Field of Study", "e.g. 10th Standard, B.Tech CSE…"]],
  "Kisan / Farmer": [["Farm Type or Crops", "e.g. Rice, Cotton, Horticulture, Dairy…"]],
  Organisation: [["Organisation or Institution Name", "e.g. Kendriya Vidyalaya, ABC Foundation…"], ["Your Official Designation / Title", "e.g. Principal, Administrator, Director…"]],
};
const fixtureAccounts = {
  "ui-v4-a": { id: 8101204, name: "Sam Rivera", public_username: "sample.a", email: "sample-a@example.invalid" },
  "ui-v4-b": { id: 8101259, name: "Jordan Lee", public_username: "sample.b", email: "sample-b@example.invalid" },
};
const optionGroup = page => page.getByRole("radiogroup", { name: "How will you use HOWDI?", exact: true });
const form = page => page.locator('[data-howdi-onboarding="role"]');
const role = (page, name) => form(page).getByRole("radio", { name, exact: true });
const dock = page => page.getByRole("navigation", { name: "HOWDI pillars", exact: true });
const continueRole = page => form(page).getByRole("button", { name: "Continue", exact: true });
const sourcePath = "/?howdiTo=connect&auth=onboarding&step=role";

async function mockApi(context, base, writes, { confirmPersona = true } = {}) {
  const avatarUrl = token => new URL(`/v4-avatar-${token.endsWith("-a") ? "a" : "b"}.svg`, base).href;
  await context.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (/^\/v4-avatar-[ab]\.svg$/.test(url.pathname) && url.origin === base) {
      const color = url.pathname.endsWith("a.svg") ? "#395bb8" : "#6646a9";
      return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="12" fill="${color}"/><circle cx="24" cy="17" r="7" fill="#fff"/><path d="M10 41a14 14 0 0 1 28 0" fill="#fff"/></svg>` });
    }
    if (!url.pathname.startsWith("/api/")) return url.origin === base ? route.continue() : route.abort();
    const headers = {
      "access-control-allow-origin": base,
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    };
    if (req.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
    const send = (json, status = 200) => route.fulfill({ headers, status, json });
    if (url.pathname.startsWith("/api/connect/public-profile/username/")) {
      const handle = decodeURIComponent(url.pathname.split("/").at(-1)).replace(/^@/, "");
      const match = Object.entries(fixtureAccounts).find(([, acct]) => acct.public_username === handle);
      if (!match) return send({ status: "error" }, 404);
      return send({ status: "success", profile: {
        public_username: handle,
        display_name: match[1].name,
        avatar_url: avatarUrl(match[0]),
      } });
    }
    const token = (await req.headerValue("authorization") || "").replace(/^Bearer /i, "");
    const account = fixtureAccounts[token];
    switch (url.pathname) {
      case "/api/profile/me": {
        if (!account) return send({ status: "error" }, 401);
        const avatar = avatarUrl(token);
        return send({ status: "success", user: { ...account, profile_image: avatar, avatar_url: avatar } });
      }
      case "/api/customer/home-preferences":
        return send({ status: "success", preferences: {} });
      case "/api/connect/home": {
        const keys = url.searchParams.get("sections")?.split(",").filter(Boolean) || [];
        return send({ status: "success", sections: Object.fromEntries(keys.map(key => [key, { state: "empty", items: [] }])) });
      }
      case "/api/onboarding/state":
        return send({ status: "success", state: { primary_persona: null, onboarding_state: "IN_PROGRESS" } });
      case "/api/onboarding/persona": {
        if (!account) return send({ status: "error" }, 401);
        const payload = req.postDataJSON();
        writes.push(payload);
        return send({ status: "success", state: { primary_persona: confirmPersona ? payload.persona : "STUDENT" } });
      }
      default:
        return send({ status: "error", code: "FIXTURE_ENDPOINT_UNAVAILABLE" }, 503);
    }
  });
}

async function openRole(page, base, theme, token, width = page.viewportSize()?.width ?? 390) {
  await page.goto(`${base}/welcome`);
  await page.evaluate(({ theme, token, account }) => {
    localStorage.setItem("howdiThemeV3", theme);
    localStorage.setItem("howdiSessionToken", token);
    localStorage.setItem("howdiUser", JSON.stringify(account));
    localStorage.removeItem("howdiOnboardingStep");
    sessionStorage.clear();
  }, { theme, token, account: fixtureAccounts[token] });
  await page.goto(`${base}/?howdiTo=connect`);
  await page.locator(".howdi-founder-shell > .fhv-header").waitFor();
  await page.locator(".howdi-founder-shell > .fhv-dock").waitFor();
  await page.waitForFunction(() => {
    const header = document.querySelector(".howdi-founder-shell > .fhv-header")?.getBoundingClientRect();
    const dock = document.querySelector(".howdi-founder-shell > .fhv-dock")?.getBoundingClientRect();
    return header?.height > 0 && dock?.width > 0 && dock?.height > 0;
  });
  if (token === "ui-v4-a") await capture(page, theme, width, "approved-shell");
  await page.goto(`${base}${sourcePath}`);
  await form(page).waitFor();
  await page.waitForFunction(() => {
    const first = document.querySelector('[data-howdi-onboarding="role"] button[role="radio"]');
    return first && !first.disabled;
  });
  assert.deepEqual(await optionGroup(page).getByRole("radio").allTextContents(), primaryLabels);
  assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
}

async function measureGrid(page) {
  return optionGroup(page).evaluate(grid => {
    const tiles = Array.from(grid.querySelectorAll("[role=radio]"), tile => {
      const rect = tile.getBoundingClientRect();
      const label = tile.querySelector(".rsel-label") || tile.querySelector("span:last-child");
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = Array.from(range.getClientRects());
      const inside = text.every(line => line.x >= rect.x - 1 && line.right <= rect.right + 1
        && line.y >= rect.y - 1 && line.bottom <= rect.bottom + 1);
      return { label: label.textContent, x: rect.x, y: rect.y, width: rect.width, height: rect.height, inside, font: Number.parseFloat(getComputedStyle(label).fontSize) };
    });
    const overlap = tiles.some((a, i) => tiles.slice(i + 1).some(b =>
      Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) + 1
      && Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y) + 1));
    const page = grid.closest("[data-howdi-onboarding-page]");
    return { tiles, columns: tiles.filter(tile => Math.abs(tile.y - tiles[0].y) < 2).length, overlap,
      horizontalOverflow: Math.max(document.documentElement.scrollWidth - innerWidth, (page?.scrollWidth || 0) - (page?.clientWidth || 0), grid.scrollWidth - grid.clientWidth) };
  });
}

function assertGrid(result) {
  assert.equal(result.overlap, false, "primary role tiles should not overlap");
  assert.ok(result.horizontalOverflow <= 1, `horizontal overflow is ${result.horizontalOverflow}px`);
  assert.ok(result.columns >= 2, `compact grid only has ${result.columns} column`);
  for (const tile of result.tiles) {
    assert.ok(tile.width >= 44 && tile.height >= 44, `${tile.label}: below 44×44 target`);
    assert.ok(tile.height <= 66, `${tile.label}: ${tile.height}px height is not compact`);
    assert.ok(tile.font >= 11 && tile.inside, `${tile.label}: clipped or undersized text`);
  }
}

async function checkFields(page, name, { write = true } = {}) {
  const fields = fieldsByRole[name];
  assert.equal(await form(page).getByRole("textbox").count(), fields.length, `${name}: role field count`);
  for (const [label, placeholder] of fields) {
    const input = form(page).getByRole("textbox", { name: label, exact: true });
    assert.equal(await input.inputValue(), "", `${label}: reused another role's value`);
    assert.equal(await input.getAttribute("placeholder"), placeholder);
    const bounds = await input.boundingBox();
    assert.ok(bounds && bounds.x >= -1 && bounds.x + bounds.width <= (page.viewportSize()?.width ?? Infinity) + 1,
      `${label}: offscreen input`);
    if (write) await input.fill("Example draft value");
  }
}

async function capture(page, theme, width, suffix) {
  if (output) await page.screenshot({ path: path.join(output, `${theme}-${width}-${suffix}.png`), animations: "disabled" });
}

async function captureIdentityCard(page, theme, width) {
  if (!output) return;
  const card = page.locator('[data-howdi-onboarding="role"] .nr4-identity-card').first();
  await card.screenshot({ path: path.join(output, `${theme}-${width}-approved-identity-card.png`), animations: "disabled" });
}

async function verifyIdentity(card, token, wrongToken = token === "ui-v4-a" ? "ui-v4-b" : "ui-v4-a") {
  await card.waitFor();
  const expected = fixtureAccounts[token];
  const wrong = fixtureAccounts[wrongToken];
  const text = await card.textContent();
  assert.ok(text.includes(`@${expected.public_username}`), "identity card is missing the current public handle");
  assert.ok(!text.includes(wrong.public_username), "another account's handle appears");
  assert.ok(!text.includes(String(expected.id)) && !text.includes(expected.email), "the card discloses private account fields");
  assert.ok(!/\bverified\b|\bqr code\b/i.test(text), "the card presents unconfirmed verification");
  const img = card.locator(`img[src$="/v4-avatar-${token.endsWith("-a") ? "a" : "b"}.svg"]`);
  await img.waitFor();
  assert.equal(await img.evaluate(async node => { await node.decode(); return node.naturalWidth > 0; }), true, "current profile avatar did not render");
}

async function verifyDock(page) {
  const nav = page.locator(".howdi-founder-shell > .fhv-dock");
  await nav.waitFor();
  assert.equal(await nav.isVisible(), true, "the mounted production dock should remain visible behind role onboarding");
  const buttons = nav.locator("button");
  assert.deepEqual(await buttons.allTextContents(), pillars);
  const spark = buttons.nth(2);
  assert.match(await spark.getAttribute("class") || "", /\bspark\b/);
  assert.equal(await page.locator(".howdi-founder-shell > .fhv-header .fhv-brand[aria-label='HOWDI Home']").count(), 1);
  assert.equal(await page.locator(".howdi-founder-shell > .fhv-dock").count(), 1);
  assert.equal(await nav.locator(".howdi-icon").count(), 6, "the actual shared dock icons should be used");
  const boxes = await buttons.evaluateAll(items => items.map(item => {
    const { x, y, width, height } = item.getBoundingClientRect();
    return { x, y, width, height, current: item.getAttribute("aria-current") };
  }));
  assert.ok(boxes.every(box => box.width > 0 && box.height > 0), "dock pillars must be rendered");
  assert.ok(boxes.filter(box => box.current === "page").length <= 1);
  return {
    boxes,
    rail: await nav.evaluate(node => {
      const css = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      const spark = node.querySelector("button.spark");
      const active = node.querySelector("button[aria-current='page']");
      const iconNames = Array.from(node.querySelectorAll("button"), button => button.querySelector(".howdi-icon")?.getAttribute("data-icon") || null);
      return {
        x: rect.x, y: rect.y, width: rect.width, height: rect.height,
        position: css.position, background: css.backgroundColor, border: css.borderColor,
        borderRadius: css.borderRadius, shadow: css.boxShadow,
        icons: iconNames,
        activeLabel: active?.textContent?.trim() || null,
        activeBackground: active ? getComputedStyle(active).backgroundImage || getComputedStyle(active).backgroundColor : null,
        activeColor: active ? getComputedStyle(active).color : null,
        sparkClass: spark?.className || null,
        sparkTransform: spark ? getComputedStyle(spark).transform : null,
        sparkBackground: spark ? getComputedStyle(spark).backgroundImage || getComputedStyle(spark).backgroundColor : null,
        sparkIconColor: spark ? getComputedStyle(spark.querySelector(".howdi-icon")).color : null,
        itemColors: Array.from(node.querySelectorAll("button"), item => getComputedStyle(item).color),
      };
    }),
  };
}

async function installFirstPaintSampler(page) {
  await page.addInitScript(() => {
    window.__nr4PaintSamples = [];
    let observer;
    const inspect = () => {
      const root = document.querySelector(".nr4-onboarding-page");
      const form = document.querySelector('[data-howdi-onboarding="role"]');
      const shell = form?.querySelector(".nr4-shell");
      const tile = form?.querySelector(".rsel-card");
      if (!root || !shell || !tile || window.__nr4PaintSamples.length >= 20) return;
      const rootStyle = getComputedStyle(root);
      const shellStyle = getComputedStyle(shell);
      const tileStyle = getComputedStyle(tile);
      const rootBox = root.getBoundingClientRect();
      const tileBox = tile.getBoundingClientRect();
      window.__nr4PaintSamples.push({
        theme: document.documentElement.getAttribute("data-theme"),
        rootBackground: rootStyle.backgroundColor,
        rootColorScheme: rootStyle.colorScheme,
        rootWidth: rootBox.width,
        shellDisplay: shellStyle.display,
        shellPaddingTop: shellStyle.paddingTop,
        tileDisplay: tileStyle.display,
        tileBorderRadius: tileStyle.borderRadius,
        tileBorderStyle: tileStyle.borderTopStyle,
        tileBackground: tileStyle.backgroundColor,
        tileWidth: tileBox.width,
        tileHeight: tileBox.height,
        cssResources: Array.from(document.styleSheets, sheet => sheet.href).filter(Boolean).filter(href => href.includes(".css")),
      });
    };
    const start = () => {
      if (!document.documentElement) { requestAnimationFrame(start); return; }
      observer = new MutationObserver(() => requestAnimationFrame(inspect));
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      const tick = () => { inspect(); if (window.__nr4PaintSamples.length < 20) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    };
    if (document.documentElement) start();
    else document.addEventListener("DOMContentLoaded", start, { once: true });
  });
}

async function verifyStyledFirstPaint(page, theme, width, suffix) {
  const check = async () => {
    await form(page).waitFor();
    await page.waitForFunction(({ theme }) => {
      const root = document.querySelector(".nr4-onboarding-page");
      const tile = document.querySelector(".nr4 .rsel-card");
      const stage = document.querySelector(".nr4-page-stage");
      if (!root || !tile || !stage) return false;
      const rootCss = getComputedStyle(root);
      const tileCss = getComputedStyle(tile);
      return document.documentElement.getAttribute("data-theme") === theme
        && rootCss.colorScheme === theme
        && (theme === "dark" ? rootCss.backgroundColor === "rgb(8, 15, 34)" : rootCss.backgroundColor === "rgb(246, 248, 255)")
        && tileCss.display === "grid" && tileCss.borderTopStyle === "solid" && tileCss.borderRadius === "12px"
        && tile.getBoundingClientRect().width >= 44 && tile.getBoundingClientRect().height >= 44
        && getComputedStyle(stage).colorScheme === theme;
    }, { theme });
    const paint = await page.evaluate(() => window.__nr4PaintSamples || []);
    assert.ok(paint.length > 0, "the first onboarding paint was not observed");
    const initial = paint[0];
    assert.equal(initial.theme, theme, "the first onboarding paint used the wrong theme");
    assert.equal(initial.rootColorScheme, theme, "the first onboarding paint did not apply its color scheme");
    assert.equal(initial.tileDisplay, "grid", "the first onboarding paint lacked role-tile CSS");
    assert.equal(initial.tileBorderRadius, "12px", "the first onboarding paint was an unstyled fallback");
    assert.equal(initial.tileBorderStyle, "solid", "the first onboarding paint lacked the native role control border");
    assert.ok(initial.tileWidth >= 44 && initial.tileHeight >= 44, "the first onboarding paint clipped the primary role target");
    if (output) await page.screenshot({ path: path.join(output, `${theme}-${width}-${suffix}.png`), animations: "disabled" });
    return { firstPaint: initial, sampleCount: paint.length };
  };
  return check();
}

async function verifyOneIdentityCard(page, token, testId = "native-role-identity") {
  const formRoot = form(page);
  assert.equal(await formRoot.locator(".nr4-identity-card").count(), 1, "one Identity Card per role screen");
  assert.equal(await page.locator(".nr4-brand").count(), 0, "role UI must not add a duplicate HOWDI logo");
  await verifyIdentity(page.getByTestId(testId), token);
}

async function verifyPageNavigation(page) {
  const pageRoot = page.locator("[data-howdi-onboarding-page]");
  assert.equal(await pageRoot.isVisible(), true, "onboarding should mount as a full workspace page");
  assert.equal(await pageRoot.getAttribute("aria-modal"), null, "onboarding page must not be a blocking modal");
  assert.equal(await form(page).evaluate(node => node.closest('[role="dialog"]') !== null), false);
  await pageRoot.getByRole("button", { name: "Back", exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  const activeAfterShift = await page.evaluate(() => ({ tag: document.activeElement?.tagName, className: document.activeElement?.className, outerHTML: document.activeElement?.outerHTML?.slice(0, 180) }));
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest(".fhv-header"))), true, `shared header remains in the route tab sequence; focus landed on ${JSON.stringify(activeAfterShift)}`);
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector("[data-howdi-onboarding-page] .nr4-back")), true, "keyboard can enter the onboarding page after the shared header");
}

async function runCase(browser, base, width, theme) {
  const contextOptions = { viewport: { width, height: dimensions[width] }, colorScheme: theme, serviceWorkers: "block" };
  if (output) contextOptions.recordVideo = { dir: path.join(output, "walkthroughs"), size: { width, height: dimensions[width] } };
  const context = await browser.newContext(contextOptions);
  const writes = [];
  const errors = [];
  await mockApi(context, base, writes);
  const page = await context.newPage();
  await installFirstPaintSampler(page);
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => errors.push(e.message));
  try {
    await openRole(page, base, theme, "ui-v4-a");
    const initialStyle = baseline ? null : await verifyStyledFirstPaint(page, theme, width, "initial-load-styled");
    let refreshStyle = null;
    if (!baseline) {
      await verifyDock(page);
      await verifyOneIdentityCard(page, "ui-v4-a");
      await captureIdentityCard(page, theme, width);
    }
    await role(page, "Teacher / Student").click();
    assert.equal(await role(page, "Teacher / Student").getAttribute("aria-checked"), "true");
    assert.equal(await continueRole(page).isDisabled(), true, "teacher/student subrole is required before continuing");
    await capture(page, theme, width, "step-01-role-selected");
    const geometry = await measureGrid(page);
    if (!baseline) {
      assertGrid(geometry);
      assert.equal(await form(page).evaluate(node => getComputedStyle(node.closest(".nr4-page-stage")).colorScheme), theme);
      assert.equal(await form(page).locator(".nr4-identity-card").count(), 1, "role screen must not nest another Identity Card");
      const dockBox = await page.locator(".howdi-founder-shell > .fhv-dock").boundingBox();
      assert.ok(dockBox && dockBox.width > 0 && dockBox.height > 0, "real dock geometry is visible around the role panel");
      const devtools = await context.newCDPSession(page);
      const { nodes } = await devtools.send("Accessibility.getFullAXTree");
      await devtools.detach();
      assert.ok(nodes.some(node => !node.ignored && node.role?.value === "navigation" && node.name?.value === "HOWDI pillars"),
        "the active production dock remains in Chromium's accessibility tree");
      assert.equal(await page.locator("#root").getAttribute("inert"), null, "shared navigation is not disabled with the app root");
      assert.equal(await page.locator(".howdi-founder-pillar-host > .howdi-app").getAttribute("aria-hidden"), "true", "covered workspace is hidden from assistive navigation");
      assert.equal(await page.locator(".howdi-founder-pillar-host > .howdi-app").evaluate(node => node.inert), true, "covered workspace is inert while onboarding is active");
      assert.equal(await page.locator(".howdi-founder-pillar-host > .howdi-app").evaluate(node => getComputedStyle(node).visibility), "hidden", "no duplicate workspace is visible behind the page");
      assert.equal(await page.locator(".nr4-onboarding-page").evaluate(node => getComputedStyle(node).backdropFilter), "none", "page does not blur a duplicate app behind it");
      await verifyPageNavigation(page);
      assert.equal(await role(page, "Teacher / Student").getAttribute("aria-checked"), "true", "the selected role survives keyboard focus checks");
      for (const name of ["Personal", "Business / Seller", "Worker", "Kisan / Farmer", "Organisation"]) {
        await role(page, name).click();
        await checkFields(page, name);
      }
      await role(page, "Teacher / Student").click();
      await role(page, "Teacher").click();
      await checkFields(page, "Teacher", { write: false });
    }
    if (!baseline) {
      await page.reload();
      await form(page).waitFor();
      refreshStyle = await verifyStyledFirstPaint(page, theme, width, "refresh-styled");
      assert.equal(await form(page).locator(".nr4-identity-card").count(), 1, "refresh retains exactly one approved Identity Card");
      await role(page, "Teacher / Student").click();
      await role(page, "Teacher").click();
      await form(page).getByRole("textbox", { name: "School or Educational Institution", exact: true }).fill("Northwind Academy");
      await form(page).getByRole("textbox", { name: "Subject or Domain", exact: true }).fill("Mathematics");
      refreshStyle.hasCss = refreshStyle.firstPaint.cssResources.some(href => href.includes(".css"));
      assert.equal(refreshStyle.hasCss, true, "refresh must load the application stylesheet before rendering onboarding");
    }
    if (!baseline) {
      assert.equal(await form(page).getByRole("textbox", { name: "School or Educational Institution", exact: true }).inputValue(), "Northwind Academy",
        "the same authenticated account may restore its encrypted role draft after refresh");
      assert.equal(await form(page).getByRole("textbox", { name: "Subject or Domain", exact: true }).inputValue(), "Mathematics");
      await role(page, "Student").click();
      await checkFields(page, "Student");
      await role(page, "Teacher").click();
      const institution = form(page).getByRole("textbox", { name: "School or Educational Institution", exact: true });
      const subject = form(page).getByRole("textbox", { name: "Subject or Domain", exact: true });
      await institution.fill("Northwind Academy");
      await subject.fill("Mathematics");
      await verifyOneIdentityCard(page, "ui-v4-a");
      assert.equal(await role(page, "Teacher").getAttribute("aria-checked"), "true");
      assert.equal(await optionGroup(page).getByRole("radio").count(), 6, "all six primary choices remain visible while role details are shown");
      assert.equal(await role(page, "Teacher / Student").isVisible(), true);
      assert.equal(await form(page).locator('[role="radiogroup"][aria-label="Teacher or student"]').getByRole("radio").count(), 2);
      await role(page, "Personal").click();
      await role(page, "Teacher / Student").click();
      await role(page, "Teacher").click();
      await form(page).getByRole("textbox", { name: "School or Educational Institution", exact: true }).fill("Northwind Academy");
      await form(page).getByRole("textbox", { name: "Subject or Domain", exact: true }).fill("Mathematics");
      assert.equal(await optionGroup(page).getByRole("radio").count(), 6, "all role choices remain available with teacher details on the same page");
    }
    if (width <= 768) {
      await continueRole(page).evaluate(button => button.scrollIntoView({ block: "end", behavior: "instant" }));
      await page.evaluate(() => {
        const root = document.querySelector("[data-howdi-onboarding-page]");
        const action = document.querySelector('[data-howdi-onboarding="role"] button[type="submit"]');
        const dock = document.querySelector(".howdi-founder-shell > .fhv-dock");
        if (!root || !action || !dock) return;
        const clearanceNeeded = action.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 16;
        if (clearanceNeeded > 0) root.scrollTop += clearanceNeeded;
      });
      const actionBox = await continueRole(page).boundingBox();
      const dockBox = await page.locator(".howdi-founder-shell > .fhv-dock").boundingBox();
      assert.ok(actionBox && dockBox && actionBox.y + actionBox.height <= dockBox.y - 8, "role action must remain above the fixed bottom dock after scrolling");
    }
    await capture(page, theme, width, "step-02-teacher-details");
    if (baseline) return { width, theme, geometry, checks: 0 };
    await continueRole(page).click();
    await page.locator('[data-howdi-onboarding="area"]').waitFor();
    assert.deepEqual(writes, [{ persona: "TEACHER", primary: true }]);
    await page.locator('[data-howdi-onboarding="area"]').getByRole("button", { name: "Finish and continue" }).click();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector("[data-howdi-onboarding-page]")
      && document.querySelector('.howdi-founder-pillar-host > .howdi-app[data-active-pillar="howdihome"]'));
    assert.equal(await page.getByTestId("native-role-workspace-ready").count(), 0, "completion must not float a confirmation over unrelated workspace content");
    assert.equal(await page.locator(".nr4-ready").count(), 0, "the floating completion overlay is removed");
    assert.equal(await page.locator(".howdi-founder-pillar-host > .howdi-app").getAttribute("inert"), null, "the actual Home workspace becomes active after onboarding");
    assert.equal(await page.locator(".howdi-founder-pillar-host > .howdi-app").getAttribute("data-active-pillar"), "howdihome", "successful persona save continues to the actual HOWDI Home workspace");
    assert.ok(await page.locator(".howdi-founder-pillar-host .howdi-app").isVisible(), "the actual HOWDI Home workspace is visible after completion");
    assert.doesNotMatch(await page.locator(".howdi-founder-pillar-host .howdi-app").innerText(), /Teacher approved|Role approved|Verified Teacher/i,
      "persona persistence must not be presented as role review or approval");
    const dockGeometry = await verifyDock(page);
    const headerGeometry = await page.locator(".howdi-founder-shell > .fhv-header").boundingBox();
    const identityCount = await page.locator("[data-howdi-onboarding-page] .nr4-identity-card").count();
    assert.equal(identityCount, 0, "the onboarding Identity Card is removed with the onboarding route; it is not duplicated over Home");
    await capture(page, theme, width, "step-03-real-home");
    await page.locator('.howdi-founder-pillar-host .howdi-app[data-active-pillar="howdihome"]').getByRole("main", { name: "HOWDI" }).waitFor();
    await openRole(page, base, theme, "ui-v4-b");
    await verifyIdentity(page.getByTestId("native-role-identity"), "ui-v4-b");
    if (width === 390) await capture(page, theme, width, "account-b");
    assert.deepEqual(errors, []);
    return { width, theme, geometry, headerGeometry, dockGeometry, initialStyle, refreshStyle, personaWrite: writes[0], identityCount, checks: 17 };
  } finally {
    const video = page.video();
    await context.close();
    if (output && video) {
      const source = await video.path();
      const target = path.join(output, "walkthroughs", `${theme}-${width}-same-account-onboarding.webm`);
      await rename(source, target);
    }
  }
}

async function runConfirmationGuard(browser, base) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark", serviceWorkers: "block" });
  const writes = [];
  await mockApi(context, base, writes, { confirmPersona: false });
  const page = await context.newPage();
  try {
    await openRole(page, base, "dark", "ui-v4-a");
    await role(page, "Teacher / Student").click();
    await role(page, "Teacher").click();
    await form(page).getByRole("textbox", { name: "School or Educational Institution", exact: true }).fill("Northwind Academy");
    await form(page).getByRole("textbox", { name: "Subject or Domain", exact: true }).fill("Mathematics");
    const response = page.waitForResponse(r => r.url().includes("/api/onboarding/persona"));
    await continueRole(page).click();
    await response;
    await page.waitForFunction(() => document.querySelector('[data-howdi-onboarding="role"]')?.getAttribute("aria-busy") === "false");
    assert.deepEqual(writes, [{ persona: "TEACHER", primary: true }]);
    assert.equal(await form(page).isVisible(), true, "a mismatched persona response must keep the role page open");
    assert.equal(await page.locator("[data-howdi-onboarding-page]").isVisible(), true);
    assert.equal(await page.locator('[data-howdi-onboarding="area"]').count(), 0, "unconfirmed persona must not advance the flow");
    assert.equal(await page.getByTestId("native-role-workspace-ready").count(), 0, "unconfirmed persona must not show Workspace Ready");
    return { check: "mismatched 2xx persona response stays unconfirmed", pass: true };
  } finally {
    await context.close();
  }
}

if (output) {
  await mkdir(output, { recursive: true });
  await mkdir(path.join(output, "walkthroughs"), { recursive: true });
}
const server = !process.env.BASE_URL && await preview({
  root: fileURLToPath(new URL("..", import.meta.url)),
  ...(process.env.DIST ? { build: { outDir: path.resolve(process.env.DIST) } } : {}),
  preview: { host: "127.0.0.1", port: 0 },
});
const base = (process.env.BASE_URL || server.resolvedUrls.local[0]).replace(/\/$/, "");
const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), args: ["--no-sandbox"] });
const results = [];
const failures = [];
  let confirmationGuard = null;
try {
  for (const theme of themes) {
    for (const width of widths) {
      try {
        results.push(await runCase(browser, base, width, theme));
        console.log(`${baseline ? "CAPTURED" : "PASS"} ${width} ${theme}`);
      } catch (error) {
        failures.push({ width, theme, error: error.message });
        console.error(`FAIL ${width} ${theme}: ${error.stack || error.message}`);
        if (process.env.FAIL_FAST === "1") throw error;
      }
    }
  }
  if (!baseline) {
    confirmationGuard = await runConfirmationGuard(browser, base);
    console.log("PASS 390 dark backend confirmation guard");
  }
  assert.equal(failures.length, 0, "one or more viewport and theme cases failed");
} finally {
  await browser.close();
  if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  if (output) await writeFile(path.join(output, "browser-results.json"), `${JSON.stringify({ baseline, mode: "Mounted Customer React with intercepted synthetic HTTP fixtures", results, confirmationGuard, failures }, null, 2)}\n`);
}
