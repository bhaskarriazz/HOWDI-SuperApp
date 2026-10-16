// MOVE-ADDR-01: the Move saved-places adapter (../src/v8/move/movePlaces.mjs) reads GET /api/addresses/me and keeps only
// the approved fields. Pure functions and a fake api(); no network, no server, no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MOVE_PLACES_PATH, PLACES_ERROR, mapAddressesToPlaces, placeKey, loadMovePlaces } from "../src/v8/move/movePlaces.mjs";
import { savedAddressText } from "../src/v8/move/rideHome.mjs";
let pass = 0; const t = (n, fn) => { fn(); pass += 1; console.log("ok -", n); };
const UUID = "6f1c2a3b-4d5e-4f60-8a9b-0c1d2e3f4a5b";
const legacy = { status: "success", count: 2, addresses: [
  { id: UUID, label: "Home", full_name: "Asha Rao", phone: "9000000001", address_line1: "14 Kiln Lane", address_line2: "Flat 2B", landmark: "Opp. temple tank", city: "Warangal", state: "Telangana", pincode: "506002", country: "India", address_type: "home", is_default: true, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-02T00:00:00Z" },
  { id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d", label: "  Office  ", full_name: "A Rao", phone: "9000000002", address_line1: "Tower 3,   HITEC City", address_line2: null, landmark: "", city: "Hyderabad", state: "Telangana", pincode: "500081", country: "India", address_type: "work", is_default: false },
] };

t("contract: reads the authenticated address book, nothing else", () => {
  assert.equal(MOVE_PLACES_PATH, "/api/addresses/me");
});

t("mapping keeps only the approved fields, in the shape the screen already renders", () => {
  const items = mapAddressesToPlaces(legacy);
  assert.equal(items.length, 2);
  assert.deepEqual(Object.keys(items[0]).sort(), ["city", "key", "landmark", "line1", "line2", "name", "state"]);
  assert.equal(items[0].name, "Home"); assert.equal(items[0].line1, "14 Kiln Lane"); assert.equal(items[0].line2, "Flat 2B");
  assert.equal(items[0].landmark, "Opp. temple tank"); assert.equal(items[0].city, "Warangal"); assert.equal(items[0].state, "Telangana");
  assert.equal(items[1].name, "Office", "label trimmed"); assert.equal(items[1].line1, "Tower 3, HITEC City", "whitespace collapsed"); assert.equal(items[1].line2, "", "null → empty");
  assert.equal(savedAddressText(items[0]), "14 Kiln Lane, Flat 2B, Opp. temple tank, Warangal, Telangana", "display text unchanged for the screen");
});

t("phone numbers, recipient names, pincode, country, flags, timestamps and ids never reach the DTO", () => {
  const dto = JSON.stringify(mapAddressesToPlaces(legacy));
  for (const leak of ["9000000001", "9000000002", "Asha Rao", "A Rao", "506002", "500081", "India", "is_default", "created_at", "address_type", "full_name", "phone", UUID, "7a8b9c0d"]) {
    assert.equal(dto.includes(leak), false, leak);
  }
  assert.doesNotMatch(dto, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, "no UUID anywhere in the DTO");
});

t("key is an opaque, deterministic digest of the id — never the id, and distinct per address", () => {
  const a = placeKey(UUID, 0), b = placeKey(UUID, 5), c = placeKey("7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d", 1);
  assert.match(a, /^ADR-[0-9A-F]{16}$/); assert.equal(a, b, "index does not change the key when an id exists"); assert.notEqual(a, c);
  assert.equal(a.includes(UUID.slice(0, 8).toUpperCase()), false);
  assert.equal(placeKey(null, 3), "ADR-INDEX-3"); assert.equal(placeKey("", 0), "ADR-INDEX-0");
  const keys = mapAddressesToPlaces(legacy).map((p) => p.key); assert.equal(new Set(keys).size, keys.length, "React keys unique");
});

t("empty, missing or malformed payloads map to an empty list (empty state preserved)", () => {
  assert.deepEqual(mapAddressesToPlaces({ status: "success", addresses: [] }), []);
  assert.deepEqual(mapAddressesToPlaces({}), []); assert.deepEqual(mapAddressesToPlaces(null), []); assert.deepEqual(mapAddressesToPlaces({ addresses: "nope" }), []);
  assert.deepEqual(mapAddressesToPlaces({ addresses: [null, 42, "x"] }), []);
  assert.equal(mapAddressesToPlaces({ addresses: [{ id: "z" }] })[0].name, "Saved address", "label missing → neutral name");
});

t("loadMovePlaces: one GET to the address book; ok → items", async () => {
  const calls = [];
  const api = async (method, path, body) => { calls.push([method, path, body]); return { ok: true, status: 200, json: legacy }; };
  const r = await loadMovePlaces(api);
  assert.deepEqual(calls, [["GET", "/api/addresses/me", undefined]], "GET only, no body, no other path");
  assert.equal(r.ok, true); assert.equal(r.items.length, 2); assert.equal(r.error, "");
});

t("loadMovePlaces: expired session keeps the server's sign-in message (401 state preserved)", async () => {
  const api = async () => ({ ok: false, status: 401, json: { status: "error", message: "Please sign in to continue." } });
  const r = await loadMovePlaces(api);
  assert.deepEqual(r, { ok: false, items: [], error: "Please sign in to continue." });
});

t("loadMovePlaces: network or unexpected failure → default error, empty list (error state preserved)", async () => {
  for (const bad of [{ ok: false, status: 0, json: {} }, { ok: false, status: 500, json: null }, undefined]) {
    const r = await loadMovePlaces(async () => bad);
    assert.deepEqual(r, { ok: false, items: [], error: PLACES_ERROR });
  }
});

t("Rides.jsx no longer depends on /api/v8/shop/addresses and renders no key, phone or recipient name", () => {
  const jsx = readFileSync(fileURLToPath(new URL("../src/v8/works/Rides.jsx", import.meta.url)), "utf8");
  assert.doesNotMatch(jsx, /\/api\/v8\/shop/);
  assert.match(jsx, /refreshPlaces\(\{ api, dispatch: dispatchPlaces/, "the screen refreshes through the guarded adapter");
  assert.doesNotMatch(jsx, /place\.(phone|full_name|contact|id)\b/);
  assert.match(jsx, /key=\{place\.key\}/, "key is used as the React list key");
  assert.doesNotMatch(jsx, />\s*\{place\.key\}\s*</, "key is never rendered as text");
  assert.match(jsx, /Loading saved addresses…/); assert.match(jsx, /No saved addresses yet\./); assert.match(jsx, /placesError/);
});

Promise.resolve().then(() => console.log(`move-places-adapter: ${pass} passed`));
