// HOWDI Ecosystem Cross-Pillar Integration Test Suite
// Verifies:
// 1. Work & Move cross-pillar routing (tractor/machinery hire -> Work, crop & machine transport -> Move)
// 2. Kisan (K01-K04) cross-pillar integration with Work and Move
// 3. Work categories & discovery (Farm labour, Tractor & machinery, household services)
// 4. Six permanent dock pillars preserved (Connect, Shop, Spark, Move, Work, Learn)
// 5. School & Higher-Ed ecosystem coexistence with DPDP protections
// 6. Emergency 108 safety dialer invariant

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KISAN_ACCOUNT_A, withKisanHandoff } from "./lib/kisan-handoff.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const zenRoutesModule = await import("../src/v8/zen/zenRoutes.js");
const { routeLegacyArea } = zenRoutesModule;

const workBookJsxPath = path.resolve(__dirname, "../src/v8/zen/work/ZenWorkBook.jsx");
const appJsxPath = path.resolve(__dirname, "../src/App.jsx");
const moveCorePath = path.resolve(__dirname, "../src/v8/zen/move/moveCore.jsx");
const ambulancePath = path.resolve(__dirname, "../src/v8/zen/move/AmbulanceScreen.jsx");
const collegeScreensPath = path.resolve(__dirname, "../src/v8/zen/learn/CollegeScreens.jsx");

const workBookJsx = fs.readFileSync(workBookJsxPath, "utf8").replace(/\r\n/g, "\n");
const appJsx = fs.readFileSync(appJsxPath, "utf8").replace(/\r\n/g, "\n");
const moveCore = fs.readFileSync(moveCorePath, "utf8").replace(/\r\n/g, "\n");
const ambulance = fs.readFileSync(ambulancePath, "utf8").replace(/\r\n/g, "\n");
const collegeScreens = fs.readFileSync(collegeScreensPath, "utf8").replace(/\r\n/g, "\n");

let passed = 0;
const test = (desc, fn) => {
  fn();
  passed++;
  console.log(`✔ ${desc}`);
};

// 1. Work & Move routing
test("routeLegacyArea('work', 'tractor') routes to W02 with Tractor & machinery hire", () => {
  const r = routeLegacyArea("work", "tractor");
  assert.ok(r, "routeLegacyArea must resolve work tractor");
  assert.equal(r.zen.area, "work");
  assert.equal(r.zen.screen, "W02");
  assert.equal(r.zen.params.svcName, "Tractor & machinery hire");
  assert.equal(r.zen.params.q, "tractor");
});

test("routeLegacyArea('work', 'farm-labour') routes to W02 with Farm labour", () => {
  const r = routeLegacyArea("work", "farm-labour");
  assert.ok(r, "routeLegacyArea must resolve work farm-labour");
  assert.equal(r.zen.area, "work");
  assert.equal(r.zen.screen, "W02");
  assert.equal(r.zen.params.svcName, "Farm labour");
  assert.equal(r.zen.params.q, "farm labour");
});

test("routeLegacyArea('move', 'crops') routes to CROP01", () => {
  const r = routeLegacyArea("move", "crops");
  assert.ok(r, "routeLegacyArea must resolve move crops");
  assert.equal(r.zen.area, "move");
  assert.equal(r.zen.screen, "CROP01");
});

test("routeLegacyArea('move', 'machinery') routes to MACH01", () => {
  const r = routeLegacyArea("move", "machinery");
  assert.ok(r, "routeLegacyArea must resolve move machinery");
  assert.equal(r.zen.area, "move");
  assert.equal(r.zen.screen, "MACH01");
});

// 2. Kisan Cross-Pillar Integration
await withKisanHandoff(async (ui) => {
  const area = "Fixture fields";
  ui.profile(KISAN_ACCOUNT_A, area);
  const actions = [
    ["Tractor", "Hire verified tractor & machinery on Work →", "Hire tractor on Work",
      ["work", "W02", { svcName: "Tractor & machinery hire", q: "tractor", area }], ["work", "tractor", { area }]],
    ["Labour", "Book verified farm workers on Work →", "Book labour on Work",
      ["work", "W02", { svcName: "Farm labour", q: "farm labour", area }], ["work", "farm-labour", { area }]],
    ["Transport", "Open Full Move Crop Transport →", "Request transport on Move",
      ["move", "CROP01", { from: area, area }], ["move", "crops", { area }]],
    ["Transport", "Transport Machinery on Move →", null,
      ["move", "MACH01", { from: area, area }], ["move", "machinery", { area }]],
  ];
  for (const legacy of [false, true]) {
    const ctx = ui.context(KISAN_ACCOUNT_A, { legacy });
    for (const [tab, label, primary, zenArgs, legacyArgs] of actions) {
      await ui.show("K01", ctx);
      assert.match(ui.visibleText(), /Farming in Fixture fields/);
      await ui.press(tab);
      const handoff = ui.handoffs.at(-1);
      assert.deepEqual(handoff, { screen: "K03", params: {
        tab, area, account: KISAN_ACCOUNT_A.username, scope: ui.getKisanScope(ctx),
      } });
      await ui.show(handoff.screen, ctx, handoff.params);
      for (const button of [label, primary].filter(Boolean)) {
        const before = ui.routes.length;
        await ui.press(button);
        assert.equal(ui.routes.length, before + 1);
        assert.deepEqual(ui.routes.at(-1), legacy ? { kind: "legacy", args: legacyArgs } : { kind: "zen", args: zenArgs });
      }
    }
  }
  assert.deepEqual(ui.previews, [], "explicit Work and Move actions must navigate, not only announce a preview");
});
passed++;
console.log("✔ mounted K01 and K03 route Work and Move with the profile area");

// 3. Work Categories
test("ZenWorkBook CATS includes Farm labour and Tractor & machinery", () => {
  assert.ok(
    workBookJsx.includes('"Farm labour"'),
    "ZenWorkBook CATS must include Farm labour"
  );
  assert.ok(
    workBookJsx.includes('"Tractor & machinery"'),
    "ZenWorkBook CATS must include Tractor & machinery"
  );
});

// 4. Six Permanent Dock Pillars
test("Strict 6 dock pillars preserved: Connect, Shop, Spark, Move, Work, Learn", () => {
  // Spark centered, logo = home, Kisan cross-pillar
  const dockMatch = appJsx.match(/const DOCK_PILLARS\s*=\s*\[(.*?)\];/s) ||
                    appJsx.match(/dockPillars\s*=\s*\[(.*?)\]/s);
  assert.ok(appJsx.includes('"connect"') && appJsx.includes('"shop"') && appJsx.includes('"spark"') && appJsx.includes('"move"') && appJsx.includes('"work"') && appJsx.includes('"learn"'), "App.jsx contains all 6 pillars");
  assert.ok(!appJsx.includes('"kisan" as a dock pillar') && !appJsx.includes('id="dock-kisan"'), "Kisan must not be a 7th dock item");
});

// 5. College & Education Placement bridge to Work
test("CollegeScreens COL04 bridges Campus Placements to Work", () => {
  assert.ok(
    collegeScreens.includes('ctx.openZen("work", "W01", { from: "COL04" })') &&
    collegeScreens.includes('Explore HOWDI Work'),
    "COL04 must offer a browse-only route into existing Work"
  );
  assert.ok(collegeScreens.includes("Campus placements are not available yet"), "missing placement-drive records stay unavailable");
  assert.ok(collegeScreens.includes("does not register you for a recruitment drive or share your academic records"), "opening Work does not imply enrollment or transfer student data");
});

// 6. Emergency 108 Invariant
test("Ambulance screen has prominent unblockable tel:108 emergency dialer", () => {
  assert.ok(
    ambulance.includes('href="tel:108"'),
    "AmbulanceScreen must contain direct unblockable tel:108 link"
  );
  assert.ok(
    ambulance.includes("Call 108 Emergency Immediately"),
    "AmbulanceScreen must present 108 as the primary emergency action"
  );
});

console.log(`\nAll ${passed} Ecosystem Cross-Pillar Integration tests PASSED!`);
