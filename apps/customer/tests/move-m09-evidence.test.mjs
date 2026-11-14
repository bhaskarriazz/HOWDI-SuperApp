import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOVE_DIR = path.resolve(__dirname, "../src/v8/zen/move");

test("M09 Partner onboarding defines all 6 backend required evidence categories", () => {
  const partnerSrc = fs.readFileSync(path.join(MOVE_DIR, "PartnerScreens.jsx"), "utf8");
  const requiredCategories = ["licence", "registration", "permit", "insurance", "safety", "identity"];

  for (const cat of requiredCategories) {
    assert.ok(
      partnerSrc.includes(`"${cat}"`),
      `M09 Partner onboarding must include category "${cat}" in DOCS`
    );
  }
  assert.ok(
    partnerSrc.includes("${done} of 6 done"),
    "M09 must display progress out of 6 required documents"
  );
});

test("Move Ambulance strictly enforces direct tel:108 dialer and zero simulated dispatch", () => {
  const ambSrc = fs.readFileSync(path.join(MOVE_DIR, "AmbulanceScreen.jsx"), "utf8");
  assert.ok(
    ambSrc.includes('href="tel:108"'),
    "AmbulanceScreen must provide direct href='tel:108' link for emergency callout"
  );
  assert.ok(
    ambSrc.includes("Medical transfer is unavailable in this preview"),
    "AmbulanceScreen must strictly gate simulated dispatch and warn users to call 108"
  );
  assert.ok(
    !ambSrc.includes("dispatchCreated") && !ambSrc.includes("simulatedAmbulanceArrival"),
    "AmbulanceScreen must have zero simulated dispatch"
  );
});

test("Move Rider preserves G05 inline @username return-to-Ride flow", () => {
  const riderSrc = fs.readFileSync(path.join(MOVE_DIR, "RiderScreens.jsx"), "utf8");
  assert.ok(
    riderSrc.includes("Choose your public @username"),
    "RiderScreens must display the inline handle setup prompt when public_username is missing"
  );
  assert.ok(
    riderSrc.includes('returnTo: "move"'),
    "RiderScreens must route to profile with returnTo: 'move'"
  );
});
