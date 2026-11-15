"use strict";

const crypto = require("node:crypto");

/**
 * PostgreSQL-backed durable delivery ledger adapter for ADM-SEC-002.
 * Connects to the reviewed and owner-authorized ledger procedures in PostgreSQL.
 */
function createPostgresDeliveryLedger({ pool, actorRef }) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("PostgreSQL pool required");
  }

  return Object.freeze({
    async claim({ requestId, tokenHash, operatorRef, authorizationRef, idempotencyKey }) {
      const actor = operatorRef || actorRef;
      const fingerprint = String(tokenHash).slice(0, 16);
      
      // Look up canonical recipient from staff record to compute recipient hash
      const staffRes = await pool.query(`
        SELECT lower(trim(s.email)) AS email 
        FROM howdi_staff_recovery_requests r
        JOIN howdi_staff s ON s.id = r.staff_id
        WHERE r.id = $1
      `, [requestId]);
      const email = staffRes.rows[0]?.email;
      if (!email) return { status: "rejected", code: "RECIPIENT_NOT_FOUND" };
      const recipientHash = crypto.createHash("sha256").update(email).digest("hex");

      const res = await pool.query(`
        SELECT status, delivery_id 
        FROM howdi_founder_delivery_claim($1, $2, $3, $4, $5, $6)
      `, [requestId, fingerprint, actor, authorizationRef, idempotencyKey, recipientHash]);

      const row = res.rows[0];
      if (!row) return { status: "not_sent", code: "CLAIM_FAILED" };
      return { status: row.status, deliveryId: row.delivery_id ? Number(row.delivery_id) : null };
    },

    async finish({ deliveryId, outcome, code, receiptRef }) {
      if (!deliveryId || !outcome) throw new TypeError("deliveryId and outcome required");
      
      // Get previous event hash
      const prevRes = await pool.query(`
        SELECT event_hash 
        FROM howdi_founder_delivery_events 
        WHERE attempt_id = $1 
        ORDER BY id DESC LIMIT 1
      `, [deliveryId]);
      const prevHash = prevRes.rows[0]?.event_hash || null;

      await pool.query(`
        SELECT howdi_founder_delivery_finish($1, $2, $3, $4, $5, $6)
      `, [deliveryId, outcome, code || null, receiptRef || null, actorRef, prevHash]);

      return { ok: true };
    },

    async verifyChain({ deliveryId }) {
      const res = await pool.query(`
        SELECT howdi_founder_delivery_verify_chain($1) AS valid
      `, [deliveryId]);
      return res.rows[0]?.valid === true;
    },
  });
}

module.exports = { createPostgresDeliveryLedger };
