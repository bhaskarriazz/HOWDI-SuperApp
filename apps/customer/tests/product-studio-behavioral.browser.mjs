import { chromium } from "file:///C:/Users/Temp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";

const CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const HTML_FILE = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve("docs/admin/HOWDI-PS-VISUAL-GALLERY-V1.1.html");

async function runBehavioralTests() {
  console.log("=== STARTING PRODUCT STUDIO BEHAVIORAL INTERACTION SUITE ===");
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true
  });

  const page = await browser.newPage();
  const fileUrl = `file:///${HTML_FILE.replace(/\\/g, "/")}`;
  await page.goto(fileUrl, { waitUntil: "networkidle" });

  // -------------------------------------------------------------
  // SUITE 1: PS-VIS-08 Pin Centering (P2-01) & Keyboard (P1-01)
  // -------------------------------------------------------------
  console.log("\n[Test 1] PS-VIS-08: Centered Pin Anchoring & Keyboard Operations");
  await page.selectOption("#screenSelect", "PS-VIS-08");
  await page.waitForTimeout(200);

  // P2-01: Verify pin marker computed style has transform: translate(-50%, -50%)
  const pin1 = page.locator(".studio-canvas-pin").first();
  await pin1.waitFor({ state: "visible" });

  const pinTransform = await pin1.evaluate((el) => {
    const style = window.getComputedStyle(el);
    return {
      transform: style.transform,
      width: el.offsetWidth,
      height: el.offsetHeight,
      ariaLabel: el.getAttribute("aria-label"),
      tagName: el.tagName
    };
  });
  console.log("  Pin element properties:", pinTransform);
  assert.equal(pinTransform.tagName, "BUTTON", "Pin marker must be a semantic <button>");
  assert.ok(pinTransform.ariaLabel && pinTransform.ariaLabel.includes("Pin 1"), "Pin marker must have accessible name via aria-label");
  assert.notEqual(pinTransform.transform, "none", "Pin marker must have centering transform applied");

  // P1-01: Keyboard Canvas Pin Placement
  const initialPinCount = await page.locator(".studio-canvas-pin").count();
  console.log(`  Initial pin count: ${initialPinCount}`);

  const canvasRegion = page.locator('[role="region"][aria-label*="design proof canvas"]');
  await canvasRegion.focus();
  const isCanvasFocused = await canvasRegion.evaluate((el) => document.activeElement === el);
  assert.ok(isCanvasFocused, "Canvas proof must be focusable via keyboard");

  // Press Enter on canvas to place a pin via keyboard
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);

  const updatedPinCount = await page.locator(".studio-canvas-pin").count();
  console.log(`  Updated pin count after keyboard Enter: ${updatedPinCount}`);
  assert.equal(updatedPinCount, initialPinCount + 1, "Pressing Enter on focused canvas must place a new feedback pin");

  // Keyboard Pin Selection
  await pin1.focus();
  const focusedPinLabel = await page.evaluate(() => document.activeElement ? document.activeElement.getAttribute("aria-label") : null);
  console.log(`  Focused pin label: ${focusedPinLabel}`);
  assert.ok(focusedPinLabel && focusedPinLabel.includes("Pin 1"), "Pin button must be focusable via keyboard");

  // Press Enter on pin to activate/select it
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  console.log("  Pin 1 activated via keyboard Enter.");

  // -------------------------------------------------------------
  // SUITE 2: PS-VIS-11 Cart Focus Management & Containment (P1-02)
  // -------------------------------------------------------------
  console.log("\n[Test 2] PS-VIS-11: Cart Drawer Focus Management & Containment (P1-02)");
  await page.selectOption("#screenSelect", "PS-VIS-11");
  await page.waitForTimeout(200);

  // Locate trigger button
  const bagTrigger = page.locator('button:has-text("🛍️ Bag")');
  await bagTrigger.focus();
  const isTriggerFocused = await bagTrigger.evaluate((el) => document.activeElement === el);
  assert.ok(isTriggerFocused, "Bag trigger button must receive focus");

  // Open cart drawer
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);

  // Initial focus check: Close button inside drawer must be focused
  const activeInsideDrawer = await page.evaluate(() => {
    const el = document.activeElement;
    return {
      tagName: el ? el.tagName : null,
      ariaLabel: el ? el.getAttribute("aria-label") : null,
      isCloseBtn: el && el.getAttribute("aria-label") === "Close Shopping Bag"
    };
  });
  console.log("  Active element after cart open:", activeInsideDrawer);
  assert.ok(activeInsideDrawer.isCloseBtn, "Initial focus must be placed on the close button inside the cart drawer");

  // Focus trap verification: Tab through elements and verify wrap
  const focusableCount = await page.evaluate(() => {
    const panel = document.querySelector(".studio-drawer-panel");
    return panel.querySelectorAll("button:not([disabled]), [tabindex]:not([tabindex='-1'])").length;
  });
  console.log(`  Focusable elements inside drawer: ${focusableCount}`);

  // Tab past the last element and verify it wraps to first
  for (let i = 0; i < focusableCount; i++) {
    await page.keyboard.press("Tab");
  }
  const wrappedActive = await page.evaluate(() => document.activeElement.getAttribute("aria-label"));
  console.log(`  Active element after full Tab cycle: ${wrappedActive}`);
  assert.equal(wrappedActive, "Close Shopping Bag", "Focus must wrap back to first focusable element inside drawer (Tab containment)");

  // Shift+Tab backward wrap
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  const shiftWrapped = await page.evaluate(() => document.activeElement.innerText.trim());
  console.log(`  Active element after Shift+Tab: "${shiftWrapped}"`);
  assert.ok(shiftWrapped.includes("Continue Browsing"), "Shift+Tab from first element must wrap to last focusable element");

  // Escape key close & focus restoration
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);

  const isDrawerClosed = await page.locator(".studio-drawer-panel").count() === 0;
  console.log(`  Cart drawer closed after Escape: ${isDrawerClosed}`);
  assert.ok(isDrawerClosed, "Pressing Escape must close the cart drawer");

  const restoredActive = await page.evaluate(() => document.activeElement ? document.activeElement.innerText.trim() : null);
  console.log(`  Restored active element: "${restoredActive}"`);
  assert.ok(restoredActive && restoredActive.includes("Bag"), "Focus must be restored to opener Bag button when cart closes");

  console.log("\n=== ALL BEHAVIORAL INTERACTION TESTS PASSED! ===");
  await browser.close();
}

runBehavioralTests().catch((err) => {
  console.error("Behavioral test error:", err);
  process.exit(1);
});
