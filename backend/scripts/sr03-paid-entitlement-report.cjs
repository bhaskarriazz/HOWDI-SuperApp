#!/usr/bin/env node
'use strict';
// SR-03 F-1/F-2 review report — READ-ONLY. Lists paid entitlements that are ACTIVE although no verified payment path exists yet:
// Connect creator subscriptions on paid plans, HOWDI memberships/subscriptions on paid plans, and the Connect creator-earnings
// ledger rows written for them. Nothing is changed, revoked or deleted: every row is for a business decision.
//   DATABASE_URL=... node backend/scripts/sr03-paid-entitlement-report.cjs [--json]
// Output names internal ids only (no names, emails or phones).
const { Pool } = require('pg');

const QUERIES = {
  connect_paid_active: `SELECT s.id, s.subscriber_user_id, s.creator_user_id, s.plan_id, s.amount, s.currency, s.created_at
    FROM howdi_connect_subscriptions s WHERE s.status IN ('ACTIVE','TRIALING','PAST_DUE') AND s.amount > 0 ORDER BY s.id`,
  connect_unpaid_ledger: `SELECT l.id, l.subscription_id, l.creator_user_id, l.gross_amount, l.creator_amount, l.created_at
    FROM howdi_connect_subscription_ledger l WHERE l.gross_amount > 0 ORDER BY l.id`,
  memberships_paid_active: `SELECT m.id, m.user_id, p.plan_code, p.price, m.started_at
    FROM user_memberships m JOIN membership_plans p ON p.id = m.plan_id WHERE m.status = 'ACTIVE' AND p.price > 0 ORDER BY m.id`,
  subscriptions_paid_active: `SELECT s.id, s.user_id, COALESCE(p.plan_code, to_jsonb(s)->>'plan_code') AS plan_code, s.status, s.created_at
    FROM user_subscriptions s LEFT JOIN membership_plans p ON p.id = s.plan_id
    WHERE s.status = 'ACTIVE' AND (COALESCE(p.price, 0) > 0 OR LOWER(COALESCE(to_jsonb(s)->>'plan_code', '')) IN ('plus', 'pro')) ORDER BY s.id`,
};

async function report(pool) {
  const out = {};
  for (const [k, q] of Object.entries(QUERIES)) {
    try { out[k] = (await pool.query(q)).rows; } catch (e) { out[k] = { unavailable: String(e.message).slice(0, 160) }; }
  }
  return out;
}

if (require.main === module) {
  (async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      await pool.query('SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY');
      const r = await report(pool);
      if (process.argv.includes('--json')) { console.log(JSON.stringify(r, null, 1)); return; }
      for (const [k, v] of Object.entries(r)) console.log(`${k}: ${Array.isArray(v) ? v.length + ' row(s)' : 'unavailable (' + v.unavailable + ')'}`);
      console.log('Read-only report. Review each row; nothing was changed.');
    } finally { await pool.end(); }
  })().catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { report, QUERIES };
