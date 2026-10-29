"use strict";
// TEST-ONLY preload (node -r). Routes the Shiprocket API host to a controllable fake so the real provider code path runs with
// no network call and no credentials. Loaded only by run.cjs; never part of the production server.
// State file (FAKE_SHIPROCKET_STATE) is JSON: { "<AWB>": "<provider status>" | null }. A missing key or null means no status.
const fs = require("node:fs");
const REAL_FETCH = globalThis.fetch;
const STATE = process.env.FAKE_SHIPROCKET_STATE;
globalThis.fetch = async function fakeShiprocketFetch(url, opts = {}) {
  const u = String(url);
  if (!u.startsWith("https://apiv2.shiprocket.in/v1/external")) return REAL_FETCH(url, opts);
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
  if (u.endsWith("/auth/login")) return json({ token: "fake-token" });
  const m = u.match(/\/courier\/track\/awb\/([^/?]+)$/);
  if (m) {
    const awb = decodeURIComponent(m[1]);
    const map = JSON.parse(fs.readFileSync(STATE, "utf8") || "{}");
    const st = map[awb];
    if (st === undefined || st === null) return json({ tracking_data: { shipment_track_activities: [] } });
    return json({ tracking_data: { shipment_status: st, shipment_track_activities: [] } });
  }
  return json({ message: "unhandled fake route" }, 404);
};
