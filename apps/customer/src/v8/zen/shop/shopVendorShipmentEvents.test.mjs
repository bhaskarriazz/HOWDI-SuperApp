import test from "node:test";
import assert from "node:assert/strict";
import { parseVendorShipmentEvents } from "./shopVendorShipmentEvents.mjs";

test("vendor shipment event parser preserves server timeline fields and empty histories", () => {
  assert.deepEqual(parseVendorShipmentEvents({ status: "success", events: [
    { id: "event-a", status: "PACKED", note: "Ready for collection", created_at: "2026-11-30T10:00:00.000Z" },
  ] }), [{ id: "event-a", status: "PACKED", note: "Ready for collection", createdAt: "2026-11-30T10:00:00.000Z" }]);
  assert.deepEqual(parseVendorShipmentEvents({ status: "success", events: [] }), []);
});

test("vendor shipment event parser rejects incomplete envelopes and malformed rows", () => {
  assert.throws(() => parseVendorShipmentEvents({ status: "error", events: [] }), /incomplete shipment event/);
  assert.throws(() => parseVendorShipmentEvents({ status: "success", events: {} }), /incomplete shipment event/);
  assert.throws(() => parseVendorShipmentEvents({ status: "success", events: [{ status: "PACKED", created_at: "bad" }] }), /invalid shipment event/);
});

test("provider record correlation markers are never shown to vendors", () => {
  const [event] = parseVendorShipmentEvents({ status: "success", events: [
    { id: "event-a", status: "SHIPPED", note: "Carrier update [provider_record:912]", created_at: "2026-11-30T10:00:00.000Z" },
  ] });
  assert.equal(event.note, "Carrier update");
});
