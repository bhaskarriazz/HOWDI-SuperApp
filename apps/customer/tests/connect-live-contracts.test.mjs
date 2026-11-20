import test from "node:test";
import assert from "node:assert/strict";
import { liveStatusLabel, liveShareMessage } from "../src/v8/connect/liveV2Contracts.mjs";

test("Live status text reflects the room and connection lifecycle", () => {
  assert.equal(liveStatusLabel("CREATED", "connected", true, true), "Camera check");
  assert.equal(liveStatusLabel("SCHEDULED", "connected", false, false), "Scheduled");
  assert.equal(liveStatusLabel("LIVE", "connected", false, false), "Live");
  assert.equal(liveStatusLabel("LIVE", "failed", false, false), "Reconnecting");
  assert.equal(liveStatusLabel("ENDED", "connected", false, false), "Ended");
});

test("Live sharing reports only an explicit delivery result", () => {
  assert.equal(liveShareMessage({ status: "shared" }), "Live link shared.");
  assert.equal(liveShareMessage({ status: "copied" }), "Live link copied.");
  assert.equal(liveShareMessage({ status: "cancelled" }), "");
  assert.equal(liveShareMessage({ status: "failed", message: "No link is available." }), "No link is available.");
  assert.match(liveShareMessage(undefined), /Nothing was recorded/);
});
