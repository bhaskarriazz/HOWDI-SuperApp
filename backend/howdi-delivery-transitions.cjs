"use strict";
// SHOP-SEC-02-R3 — explicit order→delivery mapping, shipment state ranks and forward-only transition planning
// for the Admin order-status override on orders with HOWDI Delivery shipments.
//
// Pure functions, no I/O. The server applies the plan inside one transaction; this module only decides.
// Unmapped or unknown states are never treated as success: they return a rejection, which the caller turns into 409 with no writes.

// 1. Admin order label → delivery target. Labels absent here are refused for orders with HOWDI shipments.
const ORDER_TO_DELIVERY = Object.freeze({
  CONFIRMED: "ACCEPTED",
  PACKED: "PACKED",
  SHIPPED: "SHIPPED",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  CANCELLED: "CANCELLED",
  RETURNED: "RETURNED",
});

// 2. Forward fulfilment chain. Ranks increase strictly along it.
const FORWARD_CHAIN = Object.freeze(["ACCEPTED", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"]);
// Branch states: reached from any non-terminal chain state, never progressed further.
const BRANCH_STATES = Object.freeze(["CANCELLED", "RETURNED"]);
// Terminal states: no transition away from them except an identical NOOP.
const TERMINAL_STATES = Object.freeze(["DELIVERED", "CANCELLED", "RETURNED"]);

// 3. Pre-chain shipment states that the existing Shiprocket / warehouse flow writes. Ranks place them on the chain.
//    Equal rank means "same stage": a lateral move is refused (fail closed), never silently accepted.
const PRE_CHAIN_RANK = Object.freeze({
  PENDING_ACCEPTANCE: 0,
  // Initial split-shipment rows may await a delivery choice before the vendor
  // accepts the order. This is still an unfulfilled, pre-chain state.
  DELIVERY_SELECTION_REQUIRED: 0,
  // Vendor delivery-choice writes use these explicit states before acceptance.
  HOWDI_DELIVERY_SELECTED: 0,
  VENDOR_OWN_DELIVERY: 0,
  AWAITING_HOWDI_WAREHOUSE: 0,
  READY_TO_PACK: 1,
  READY_TO_SHIP: 1,
  SHIPROCKET_CREATED: 2,
  AWB_ASSIGNED: 2,
  PICKUP_SCHEDULED: 2,
});

const DELIVERY_TARGETS = new Set([...FORWARD_CHAIN, ...BRANCH_STATES]);
// Vendor order mutations are actions, not arbitrary assignments to an item status.
// NEW is an initial/read state and must never be accepted as a write target.
const VENDOR_ORDER_TARGETS = Object.freeze(["ACCEPTED", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED"]);

function norm(s) {
  return String(s || "").trim().toUpperCase();
}

function rankOf(state) {
  const s = norm(state);
  const i = FORWARD_CHAIN.indexOf(s);
  if (i >= 0) return i + 1; // ACCEPTED=1 … DELIVERED=5
  if (Object.prototype.hasOwnProperty.call(PRE_CHAIN_RANK, s)) return PRE_CHAIN_RANK[s];
  return null;
}

function isKnownShipmentState(state) {
  const s = norm(state);
  return rankOf(s) !== null || BRANCH_STATES.includes(s);
}

function isVendorOrderTarget(state) {
  return VENDOR_ORDER_TARGETS.includes(norm(state));
}

// planTransition(current, target) → { action: "noop" } | { action: "apply", intermediates: [...] } | { action: "reject", status, code, message }
// `intermediates` are chain states strictly between the current and target rank. They are written as explicit
// shipment_events rows inside the same transaction, so no state is skipped silently.
function planTransition(current, target) {
  const cur = norm(current);
  const tgt = norm(target);
  if (!DELIVERY_TARGETS.has(tgt)) {
    return { action: "reject", status: 400, code: "UNMAPPED_DELIVERY_TARGET", message: `No HOWDI delivery state for ${tgt || "(empty)"}.` };
  }
  if (!isKnownShipmentState(cur)) {
    return { action: "reject", status: 409, code: "UNMAPPED_SHIPMENT_STATE", message: `Shipment state ${cur || "(empty)"} has no safe HOWDI transition mapping; reconcile it before overriding.` };
  }
  if (cur === tgt) return { action: "noop" };

  if (BRANCH_STATES.includes(tgt)) {
    if (TERMINAL_STATES.includes(cur)) {
      return { action: "reject", status: 409, code: "SHIPMENT_STATE_CONFLICT", message: `Shipment is ${cur}; ${tgt} contradicts it.` };
    }
    return { action: "apply", intermediates: [] };
  }

  // tgt is a forward chain state
  if (BRANCH_STATES.includes(cur)) {
    return { action: "reject", status: 409, code: "SHIPMENT_STATE_CONFLICT", message: `Shipment is ${cur}; ${tgt} contradicts it.` };
  }
  const rc = rankOf(cur);
  const rt = rankOf(tgt);
  if (rt <= rc) {
    return { action: "reject", status: 409, code: "INVALID_STATUS_TRANSITION", message: `Backward or lateral transition ${cur} → ${tgt} is not allowed.` };
  }
  const intermediates = FORWARD_CHAIN.filter((s) => rankOf(s) > rc && rankOf(s) < rt);
  return { action: "apply", intermediates };
}

// Order status derived from all item states of the order (same rule the delivery helper applies).
// SHOP-FULFILL-SEC-01-R1: RETURNED items are removed before the rest of the rule runs.
//   * every item RETURNED                      → RETURNED (order-level terminal; see server cancellation/eligibility checks)
//   * delivered items, some RETURNED           → DELIVERED (the delivered part of the order is complete; the returned
//                                                 items are visible at item level, and return eligibility is unchanged)
//   * otherwise the R3 rule applies to the non-returned items, so the result matches R3 whenever no item is RETURNED.
function orderStatusFromItemStates(states) {
  const all = (states || []).map((x) => norm(x || "NEW"));
  if (!all.length) return "PROCESSING";
  const s = all.filter((x) => x !== "RETURNED");
  if (!s.length) return "RETURNED";
  if (s.every((x) => x === "DELIVERED")) return "DELIVERED";
  if (s.every((x) => x === "CANCELLED")) return "CANCELLED";
  if (s.some((x) => x === "OUT_FOR_DELIVERY")) return "OUT_FOR_DELIVERY";
  if (s.some((x) => ["SHIPPED", "DELIVERED"].includes(x))) return "SHIPPED";
  if (s.some((x) => x === "PACKED")) return "PACKED";
  if (s.some((x) => x === "ACCEPTED")) return "CONFIRMED";
  return "PROCESSING";
}

// SHOP-FULFILL-SEC-01-R1: decision for an ORDINARY provider (Shiprocket webhook / poll) status against the current shipment.
// The provider is the source of truth for forward movement, so this never rejects a legitimate step. It refuses only what
// would silently overwrite an accepted fact:
//   * the shipment is already terminal (DELIVERED, CANCELLED, RETURNED) and the provider now says something different → review
//   * the provider says an EARLIER forward state than the shipment already holds (stale event)              → review
// Everything else applies exactly as before (no intermediates are written on the ordinary path, so the R3 ordinary-sync
// differential proof remains valid). Unknown current states are applied as before (no basis to judge a regression).
function classifyProviderTransition(current, target) {
  const cur = norm(current);
  const tgt = norm(target);
  if (!DELIVERY_TARGETS.has(tgt)) return { action: "reject", code: "UNMAPPED_DELIVERY_TARGET" };
  if (cur === tgt) return { action: "noop" };
  if (!isKnownShipmentState(cur)) return { action: "apply", intermediates: [] };
  if (TERMINAL_STATES.includes(cur)) return { action: "review", code: "TERMINAL_STATE_CONFLICT" };
  if (BRANCH_STATES.includes(tgt)) return { action: "apply", intermediates: [] };
  if (rankOf(tgt) < rankOf(cur)) return { action: "review", code: "STALE_PROVIDER_STATUS" };
  return { action: "apply", intermediates: [] };
}

module.exports = {
  ORDER_TO_DELIVERY,
  FORWARD_CHAIN,
  VENDOR_ORDER_TARGETS,
  isVendorOrderTarget,
  BRANCH_STATES,
  TERMINAL_STATES,
  PRE_CHAIN_RANK,
  DELIVERY_TARGETS,
  rankOf,
  isKnownShipmentState,
  planTransition,
  orderStatusFromItemStates,
  classifyProviderTransition,
};
