// B1-01 regression: every Zen session reset (sign-in, OTP sign-in, signup complete, onboarding close)
// must target the same area name that the Home host uses for its key and props (zenKey("home") and
// zenHostProps("home") compare zenNav.area === "home"). If the reset writes a different name, the Home
// module is never remounted and keeps the previous account's stack (e.g. Security & recovery after re-login).
// Run: node --test apps/customer/tests/zen-nav-area.test.mjs   (set APP_JSX to test another copy of App.jsx)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appPath = process.env.APP_JSX || path.join(here, "..", "src", "App.jsx");
const src = fs.readFileSync(appPath, "utf8");

// Lines that reset the Zen session (they call zenForgetStacks before setZenNav).
const resetLines = src.split("\n").filter((l) => l.includes("zenForgetStacks()") && l.includes("setZenNav("));

test("the Zen reset sites exist (sign-in, OTP sign-in, signup, onboarding close)", () => {
  assert.equal(resetLines.length, 3, `expected 3 reset sites, found ${resetLines.length}`);
});

test("every Zen reset writes the area name the Home host compares against", () => {
  // Home host: zenKey("home") and zenHostProps("home") both compare zenNav.area === "home".
  assert.match(src, /const zenKey=\(area\)=>`\$\{area\}:\$\{zenNav&&zenNav\.area===area\?zenNav\.n:0\}`;/, "zenKey comparison changed; update this test deliberately");
  assert.match(src, /<ZenHost key=\{zenKey\("home"\)\}/, "Home host key changed; update this test deliberately");
  for (const line of resetLines) {
    const m = /setZenNav\(\{ area: "([^"]+)"/.exec(line);
    assert.ok(m, `reset line has no area: ${line.trim().slice(0, 120)}`);
    assert.equal(m[1], "home", `reset writes area "${m[1]}" but the Home host matches "home": ${line.trim().slice(0, 120)}`);
  }
});
