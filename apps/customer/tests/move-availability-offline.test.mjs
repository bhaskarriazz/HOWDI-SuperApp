import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { driverAvailabilityControlState } from "../src/v8/move/driverMove.mjs";

const approved = (available) => ({
  code: "RA-TEST",
  state: "approved",
  eligible_now: true,
  available,
  vehicle_class: "Auto",
  zone: "Pilot Zone",
});

test("offline driver availability remains server-confirmed and cannot be changed", () => {
  for (const available of [true, false]) {
    const state = driverAvailabilityControlState(approved(available), false);
    assert.equal(state.canToggle, true, "server eligibility is unchanged");
    assert.equal(state.disabled, true);
    assert.match(state.detail, /You're offline/);
    assert.match(state.detail, new RegExp(`last confirmed availability remains ${available ? "Online" : "Offline"}`));
  }
});

test("online eligible driver can still change availability", () => {
  const state = driverAvailabilityControlState(approved(true), true);
  assert.equal(state.canToggle, true);
  assert.equal(state.disabled, false);
  assert.equal(state.detail, "Auto · Pilot Zone. The server checks eligibility again for every offer and pickup.");
});

test("unapproved driver remains unable to change availability while online", () => {
  const state = driverAvailabilityControlState({ ...approved(false), state: "submitted" }, true);
  assert.equal(state.canToggle, false);
  assert.equal(state.disabled, true);
});

test("M10 wires connectivity state into its existing note, switch, and mutation guard", () => {
  const source = readFileSync(fileURLToPath(new URL("../src/v8/zen/move/PartnerScreens.jsx", import.meta.url)), "utf8");
  assert.match(source, /const now = useTick\(\); const online = useOnline\(\);/);
  assert.match(source, /if \(!st\?\.canToggle \|\| !online \|\| busy === "tog"\) return/);
  assert.match(source, /disabled=\{st\.disabled \|\| busy === "tog"\}/);
  assert.match(source, /<ZNote kind="info">\{st\.detail\}<\/ZNote>/);
});
