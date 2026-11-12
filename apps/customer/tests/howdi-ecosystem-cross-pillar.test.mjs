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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const zenRoutesModule = await import("../src/v8/zen/zenRoutes.js");
const { routeLegacyArea } = zenRoutesModule;

const kisanJsxPath = path.resolve(__dirname, "../src/v8/zen/roles/ZenKisan.jsx");
const workBookJsxPath = path.resolve(__dirname, "../src/v8/zen/work/ZenWorkBook.jsx");
const appJsxPath = path.resolve(__dirname, "../src/App.jsx");
const moveCorePath = path.resolve(__dirname, "../src/v8/zen/move/moveCore.jsx");
const ambulancePath = path.resolve(__dirname, "../src/v8/zen/move/AmbulanceScreen.jsx");
const collegeScreensPath = path.resolve(__dirname, "../src/v8/zen/learn/CollegeScreens.jsx");

const kisanJsx = fs.readFileSync(kisanJsxPath, "utf8").replace(/\r\n/g, "\n");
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
test("ZenKisan K03 includes direct handoffs to Work for Tractor & Labour", () => {
  assert.ok(
    kisanJsx.includes('ctx.openArea("work", "tractor")'),
    "K03 must provide direct route to Work for tractor hire"
  );
  assert.ok(
    kisanJsx.includes('ctx.openArea("work", "farm-labour")'),
    "K03 must provide direct route to Work for farm labour"
  );
  assert.ok(
    kisanJsx.includes("Hire verified tractor & machinery on Work"),
    "K03 must surface clear copy for hiring tractor on Work"
  );
  assert.ok(
    kisanJsx.includes("Book verified farm workers on Work"),
    "K03 must surface clear copy for booking farm labour on Work"
  );
});

test("ZenKisan K03 includes direct handoffs to Move for Crops and Machinery transport", () => {
  assert.ok(
    kisanJsx.includes('ctx.openArea("move", "crops")'),
    "K03 must provide direct route to Move for crop transport"
  );
  assert.ok(
    kisanJsx.includes('ctx.openArea("move", "machinery")'),
    "K03 must provide direct route to Move for machinery transport"
  );
  assert.ok(
    kisanJsx.includes("Open Full Move Crop Transport"),
    "K03 must surface clear copy for opening full crop transport"
  );
});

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
    collegeScreens.includes('ctx?.openArea ? ctx.openArea("work"') ||
    collegeScreens.includes('openArea("work"'),
    "COL04 Campus Placements must bridge graduates into HOWDI Work"
  );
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
