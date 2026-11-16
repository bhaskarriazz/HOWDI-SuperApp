// HOWDI — Move Complete Scope Restoration Unit Tests
// Tests the 10 required Move scopes:
// 1. Ride (Auto/Cab/Bike/Women Special)
// 2. Metro Mobility (METRO01 / M13)
// 3. Parcel & Send Items (M07)
// 4. Goods Transportation (GOODS01 / M14)
// 5. Farmer/Kisan Crop Transport (CROP01 / AG08 / M15)
// 6. Tractor & Agricultural Machinery Transportation (MACH01 / AG09 / M16)
// 7. Tractor/Machinery Hire Handoff to Work
// 8. Emergency 108 & Non-Emergency Medical Transport (AMB01 / M17)
// 9. Scheduled Transport (isValidScheduleWindow, 30m to 7d window)
// 10. Active Services Tracking (TRACK01 / M18)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { routeLegacyArea } from "../src/v8/zen/zenRoutes.js";
import { loadModule } from "./lib/load-jsx.mjs";

const { FALLBACK_CONFIG, isValidScheduleWindow } = await loadModule("./src/v8/zen/move/moveCore.jsx");

const here = path.dirname(fileURLToPath(import.meta.url));
const ZEN_MOVE_DIR = path.resolve(here, "../src/v8/zen/move");
const ZEN_ROLES_DIR = path.resolve(here, "../src/v8/zen/roles");

const read = (file) => fs.readFileSync(path.join(ZEN_MOVE_DIR, file), "utf8");
const readRole = (file) => fs.readFileSync(path.join(ZEN_ROLES_DIR, file), "utf8");

let passed = 0;
const test = (desc, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`✔ ${desc}`);
  } catch (e) {
    console.error(`✖ ${desc}: ${e.message}`);
    throw e;
  }
};

// ---------------------------------------------------------------- Scope 1: Passenger Rides
test("Scope 1: Passenger Rides (Auto/Cab/Bike/Women Special) registered in ZenMove", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/M01\b/.test(zenMoveText), "M01 (Home) registered");
  assert.ok(/M02\b/.test(zenMoveText), "M02 (Choose ride) registered");
  assert.ok(/M03\b/.test(zenMoveText), "M03 (Assigned) registered");
  assert.ok(/M04\b/.test(zenMoveText), "M04 (In trip) registered");
  assert.ok(/M05\b/.test(zenMoveText), "M05 (Receipt) registered");
  assert.ok(/M06\b/.test(zenMoveText), "M06 (Cancel) registered");
});

// ---------------------------------------------------------------- Scope 2: Metro Mobility
test("Scope 2: Metro Mobility registered and routes correctly", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/METRO01\b/.test(zenMoveText), "METRO01 registered");
  assert.ok(/M13\b/.test(zenMoveText), "M13 alias registered");

  const routed = routeLegacyArea("move", "metro");
  assert.deepEqual(routed?.zen, { area: "move", screen: "METRO01", params: {} });

  const metroSource = read("MetroMobilityScreen.jsx");
  assert.ok(metroSource.includes("Multimodal First/Last Mile"), "Multimodal first/last mile present");
  assert.ok(metroSource.includes("Purple Line"), "Purple Line present");
  assert.ok(metroSource.includes("Green Line"), "Green Line present");
  assert.ok(metroSource.includes("Auto to Station"), "Auto to station button present");
});

// ---------------------------------------------------------------- Scope 3: Parcel & Send Items
test("Scope 3: Parcel & Send Items registered and routes correctly", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/M07\b/.test(zenMoveText), "M07 registered");

  const routedSend = routeLegacyArea("move", "send");
  assert.deepEqual(routedSend?.zen, { area: "move", screen: "M07", params: {} });

  const routedParcel = routeLegacyArea("move", "parcel");
  assert.deepEqual(routedParcel?.zen, { area: "move", screen: "M07", params: {} });

  const riderSource = read("RiderScreens.jsx");
  assert.ok(riderSource.includes("What are you sending?"), "Parcel types present");
  assert.ok(riderSource.includes("Schedule delivery"), "Schedule delivery toggle present");
});

// ---------------------------------------------------------------- Scope 4: Goods Transportation
test("Scope 4: Goods & Freight Transportation registered and routes correctly", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/GOODS01\b/.test(zenMoveText), "GOODS01 registered");
  assert.ok(/M14\b/.test(zenMoveText), "M14 alias registered");

  const routedGoods = routeLegacyArea("move", "goods");
  assert.deepEqual(routedGoods?.zen, { area: "move", screen: "GOODS01", params: {} });

  const routedFreight = routeLegacyArea("move", "freight");
  assert.deepEqual(routedFreight?.zen, { area: "move", screen: "GOODS01", params: {} });

  const goodsSource = read("GoodsTransportScreen.jsx");
  assert.ok(goodsSource.includes("Mini Truck (Tata Ace)"), "Mini truck option present");
  assert.ok(goodsSource.includes("Pickup Van (Bolero Maxi)"), "Pickup option present");
  assert.ok(goodsSource.includes("Canter / 407"), "Canter option present");
  assert.ok(goodsSource.includes("Loading & unloading assistance"), "Helper options present");
});

// ---------------------------------------------------------------- Scope 5: Farmer Crop Transport
test("Scope 5: Farmer / Kisan Crop Transport registered and routes correctly", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/CROP01\b/.test(zenMoveText), "CROP01 registered");
  assert.ok(/AG08\b/.test(zenMoveText), "AG08 alias registered");
  assert.ok(/M15\b/.test(zenMoveText), "M15 alias registered");

  const routedCrops = routeLegacyArea("move", "crops");
  assert.deepEqual(routedCrops?.zen, { area: "move", screen: "CROP01", params: {} });

  const cropSource = read("CropTransportScreen.jsx");
  assert.ok(cropSource.includes("Paddy"), "Paddy crop present");
  assert.ok(cropSource.includes("Cotton"), "Cotton crop present");
  assert.ok(cropSource.includes("Quintal"), "Quintal unit present");
  assert.ok(cropSource.includes("Cold chain"), "Cold chain disclaimer present");
});

// ---------------------------------------------------------------- Scope 6: Tractor & Machinery Transportation
test("Scope 6: Tractor & Machinery Transportation registered and routes correctly", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/MACH01\b/.test(zenMoveText), "MACH01 registered");
  assert.ok(/AG09\b/.test(zenMoveText), "AG09 alias registered");
  assert.ok(/M16\b/.test(zenMoveText), "M16 alias registered");

  const routedMach = routeLegacyArea("move", "machinery");
  assert.deepEqual(routedMach?.zen, { area: "move", screen: "MACH01", params: {} });

  const machSource = read("MachineTransportScreen.jsx");
  assert.ok(machSource.includes("Tractor"), "Tractor option present");
  assert.ok(machSource.includes("Combine Harvester"), "Harvester option present");
  assert.ok(machSource.includes("Flatbed heavy carrier") || machSource.includes("Flatbed Heavy Carrier") || machSource.includes("carrier"), "Carrier present");
  assert.ok(machSource.includes("Oversize load"), "Oversize route permit notice present");
});

// ---------------------------------------------------------------- Scope 7: Tractor / Machinery Hire Handoff to Work
test("Scope 7: Tractor / Machinery Hire Handoff to Work cleanly separated", () => {
  const moveHomeSource = read("RiderScreens.jsx");
  assert.ok(moveHomeSource.includes("Need to hire a tractor or field workers?"), "Move Home Work bridge present");
  assert.ok(moveHomeSource.includes('openArea("work")'), "Move Home routes to Work");

  const machSource = read("MachineTransportScreen.jsx");
  assert.ok(machSource.includes("Hiring machinery to plough or harvest your fields is managed under"), "Machinery transport clarifies hire boundary");
  assert.ok(machSource.includes('openArea("work")'), "Machine transport links to Work");

  const kisanSource = readRole("ZenKisan.jsx");
  assert.ok(kisanSource.includes('ctx.openZen("move", screen, { from: area, area })'), "Kisan K03 opens the registered Move screen and preserves the field area");
  assert.ok(kisanSource.includes('ctx.openArea("move", sub, { area })'), "Kisan K03 retains the legacy Move fallback");
});

// ---------------------------------------------------------------- Scope 8: Emergency 108 & Non-Emergency Medical
test("Scope 8: Emergency 108 Callout & Medical Patient Transfer safety invariant", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/AMB01\b/.test(zenMoveText), "AMB01 registered");
  assert.ok(/M17\b/.test(zenMoveText), "M17 alias registered");

  const routedAmb = routeLegacyArea("move", "ambulance");
  assert.deepEqual(routedAmb?.zen, { area: "move", screen: "AMB01", params: {} });

  const ambSource = read("AmbulanceScreen.jsx");
  assert.ok(ambSource.includes("tel:108"), "Direct 108 emergency dialer link present");
  assert.ok(ambSource.includes("Non-Emergency Patient Transfer"), "Non-emergency patient transfer clearly labelled");
  assert.ok(ambSource.includes("Patient Transfer Vehicle (BLS)"), "BLS transfer category present");
  assert.ok(ambSource.includes("Oxygen-Supported"), "Oxygen-supported category present");
  assert.ok(ambSource.includes("medicallyStable"), "Medical stability confirmation present");
});

// ---------------------------------------------------------------- Scope 9: Scheduled Transport
test("Scope 9: Scheduled Transport (30 min to 7 days validation)", () => {
  const now = Date.now();
  // Too soon (< 25 mins) -> invalid
  const tooSoon = new Date(now + 10 * 60 * 1000).toISOString();
  assert.equal(isValidScheduleWindow(tooSoon), false, "Too soon rejected");

  // Valid advance time (1 day) -> valid
  const tomorrow = new Date(now + 24 * 3600 * 1000).toISOString();
  assert.equal(isValidScheduleWindow(tomorrow), true, "Tomorrow accepted");

  // Valid advance time (5 days) -> valid
  const fiveDays = new Date(now + 5 * 24 * 3600 * 1000).toISOString();
  assert.equal(isValidScheduleWindow(fiveDays), true, "Five days accepted");

  // Too late (> 8 days) -> invalid
  const tooLate = new Date(now + 9 * 24 * 3600 * 1000).toISOString();
  assert.equal(isValidScheduleWindow(tooLate), false, "Nine days rejected");

  // RiderScreens has scheduled_at integration
  const riderSource = read("RiderScreens.jsx");
  assert.ok(riderSource.includes("scheduled_at"), "scheduled_at integrated in RiderScreens");
});

// ---------------------------------------------------------------- Scope 10: Active Services Tracking
test("Scope 10: Active Services Tracking (TRACK01 / M18) registered and routes correctly", () => {
  const zenMoveText = read("ZenMove.jsx");
  assert.ok(/TRACK01\b/.test(zenMoveText), "TRACK01 registered");
  assert.ok(/M18\b/.test(zenMoveText), "M18 alias registered");

  const routedTrack = routeLegacyArea("move", "track");
  assert.deepEqual(routedTrack?.zen, { area: "move", screen: "TRACK01", params: {} });

  const trackSource = read("ActiveTrackingScreen.jsx");
  assert.ok(trackSource.includes("ZSteps"), "Multi-step progress indicator present");
  assert.ok(trackSource.includes("PinBoxes"), "Verification PIN display present");
  assert.ok(trackSource.includes("Emergency SOS"), "Emergency SOS button present");
  assert.ok(trackSource.includes("Share Status"), "Share tracking status button present");
});

// ---------------------------------------------------------------- Fallback Config
test("Fallback config includes complete transport classes and truthful preview gates", () => {
  assert.ok(FALLBACK_CONFIG.classes.includes("Auto"), "Auto included");
  assert.ok(FALLBACK_CONFIG.classes.includes("Cab"), "Cab included");
  assert.ok(FALLBACK_CONFIG.classes.includes("Mini Truck"), "Mini Truck included");
  assert.ok(FALLBACK_CONFIG.classes.includes("Pickup Van"), "Pickup Van included");
  assert.ok(FALLBACK_CONFIG.classes.includes("Crop Transport"), "Crop Transport included");
  assert.ok(FALLBACK_CONFIG.classes.includes("Machinery Carrier"), "Machinery Carrier included");
  assert.ok(FALLBACK_CONFIG.classes.includes("Patient Transfer"), "Patient Transfer included");
  assert.equal(FALLBACK_CONFIG.production_gate, "CLOSED", "Production gate closed");
});

console.log(`\nAll ${passed} complete Move scope restoration tests PASSED!`);
