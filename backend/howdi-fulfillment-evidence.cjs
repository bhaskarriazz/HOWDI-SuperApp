"use strict";
// SHOP-FULFILL-SEC-01-R1 — method-specific, independently verifiable delivery evidence for SHIPPED and DELIVERED.
//
// Evidence that counts is a provider record that is (a) stored by the token-authenticated Shiprocket webhook or by the
// provider tracking poll, (b) processed, (c) carries the AWB of THIS shipment, and (d) is linked to THIS shipment by a
// shipment_events row written from that provider status. Admin input, vendor input, free-text notes, tracking numbers,
// courier names and pickup tokens are NOT evidence. No admin or vendor route can create a shiprocket_webhook_events row.
//
// Supported delivery methods: howdi_delivery (Shiprocket). Every other method (own_delivery, ask_each_order, manual
// handover) has no verifiable evidence mechanism in this codebase; SHIPPED/DELIVERED are refused for it. This is a
// deliberate fail-closed boundary and a dependency to be decided by the founder (see the R1 report), not a gap to paper over.
//
// Pure policy plus one read-only query helper. Takes any object with `query(sql, params)`: a pg client or pool.

const EVIDENCE_TARGETS = Object.freeze(["SHIPPED", "DELIVERED"]);

// Provider statuses that prove each target. DELIVERED proves only DELIVERED; SHIPPED is also proven by later provider states.
const PROVIDER_PROOF = Object.freeze({
  SHIPPED: Object.freeze(["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"]),
  DELIVERED: Object.freeze(["DELIVERED"]),
});

// Marker written into the shipment event by the single provider-apply path. Evidence is valid only with this exact marker.
function providerRecordMarker(recordId) {
  return `[provider_record:${String(recordId)}]`;
}

function requiresEvidence(target) {
  return EVIDENCE_TARGETS.includes(String(target || "").toUpperCase());
}

// Returns { ok: true, evidence } when the target needs no evidence or the evidence is verified,
// otherwise { ok: false, status, code, message }. Never throws for an absent record; it refuses.
async function providerEvidenceFor(db, shipment, target) {
  const t = String(target || "").toUpperCase();
  if (!requiresEvidence(t)) return { ok: true, evidence: null };
  const method = String(shipment.delivery_method || "").toLowerCase();
  if (method !== "howdi_delivery") {
    return {
      ok: false, status: 409, code: "EVIDENCE_METHOD_UNSUPPORTED",
      message: `${method || "unknown"} shipments have no verifiable ${t} evidence; ${t} was refused and nothing was changed.`,
    };
  }
  const awb = String(shipment.awb_code || "").trim();
  if (!awb) {
    return { ok: false, status: 409, code: "EVIDENCE_REQUIRED", message: `${t} needs a provider AWB for this shipment; nothing was changed.` };
  }
  // SHOP-FULFILL-SEC-01-R2 (Correction 3): the AWB must identify exactly one shipment. Duplicate ownership is ambiguous and
  // is refused, because a provider record for that AWB could belong to another shipment.
  const owners = (await db.query(`SELECT COUNT(*)::int AS n FROM order_shipments WHERE awb_code=$1`, [awb])).rows[0];
  if (!owners || owners.n !== 1) {
    return {
      ok: false, status: 409, code: "EVIDENCE_AMBIGUOUS_OWNERSHIP",
      message: `AWB ${awb} does not identify exactly one shipment; ${t} was refused and nothing was changed.`,
    };
  }
  const proof = PROVIDER_PROOF[t];
  // The record must belong to THIS shipment (shipment_id is the resolved HOWDI shipment id, written at apply time), carry THIS
  // AWB, be processed, and prove the target.
  const record = (await db.query(
    `SELECT id FROM shiprocket_webhook_events
     WHERE awb_code=$1 AND shipment_id=$2 AND processed=TRUE AND mapped_status = ANY($3::text[])
     ORDER BY id DESC LIMIT 1`,
    [awb, String(shipment.id), proof]
  )).rows[0];
  if (!record) {
    return {
      ok: false, status: 409, code: "EVIDENCE_REQUIRED",
      message: `No provider record proves ${t} for AWB ${awb} on this shipment; nothing was changed.`,
    };
  }
  // The shipment event must come from THAT record: the apply path writes "[provider_record:<id>]" into the event note.
  const linked = (await db.query(
    `SELECT id FROM shipment_events
     WHERE shipment_id=$1 AND actor_type IN ('shiprocket_webhook','shiprocket','shiprocket_poll')
       AND status = ANY($2::text[]) AND strpos(COALESCE(note,''), $3) > 0
     LIMIT 1`,
    [shipment.id, proof, providerRecordMarker(record.id)]
  )).rows[0];
  if (!linked) {
    return {
      ok: false, status: 409, code: "EVIDENCE_NOT_LINKED",
      message: `The provider record for AWB ${awb} is not linked to this shipment; nothing was changed.`,
    };
  }
  return { ok: true, evidence: { source: "shiprocket_provider_record", provider_record_id: String(record.id), awb } };
}

module.exports = { EVIDENCE_TARGETS, PROVIDER_PROOF, requiresEvidence, providerEvidenceFor, providerRecordMarker };
