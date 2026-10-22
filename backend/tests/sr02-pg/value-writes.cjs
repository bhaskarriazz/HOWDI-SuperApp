#!/usr/bin/env node
// SR-02 F5 database-level regression: an inventory of every SQL statement in the backend source that writes a value table
// (balances, credit, points, gift cards, referral rewards, payouts, settlements, ledgers, payment records).
//   node backend/tests/sr02-pg/value-writes.cjs          -> check against value-writes.json (exit 1 on a new write site)
//   node backend/tests/sr02-pg/value-writes.cjs --write  -> regenerate value-writes.json after a reviewed change
// A NEW write site (a count that went up) fails: it must be reviewed against the SR-02 money hold before the fixture is
// regenerated. A count that went down is reported only. Pure static analysis; no database, no network.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
const FIXTURE = path.join(__dirname, 'value-writes.json');
// Tables that hold or move value. A table is matched by exact name or by one of the prefixes/patterns.
const VALUE_TABLE = /^(user_wallets|wallet_transactions|user_store_credit(_transactions)?|user_rewards_wallet|user_reward_transactions|reward_point_transactions|user_gift_cards|user_referrals|user_referral_profiles|payment_transactions|payment_refunds?|payment_transaction_events|payment_refund_events|works_payments|learning_course_purchases|howdi_v8_wallets?|howdi_v8_wallet_[a-z_]+|hpay_[a-z0-9_]+|howdi_hpay_[a-z0-9_]+|vendor_settlements?|vendor_payout_[a-z_]+|vendor_platform_charges?|vibe_creator_payout_[a-z_]+|vibe_creator_settlement_[a-z_]+|vibe_creator_earnings_ledger|vibe_payout_reservations|vibe_campaign_budget_ledger|howdi_connect_creator_revenue_ledger|howdi_connect_creator_payouts|howdi_connect_subscription_ledger|howdi_shop_loyalty_ledger_v162d|howdi_shop_payment_intents_v162b|learning_teacher_(payout|settlement)[a-z_]*|works_v8_[a-z_]*(ledger|payout|payment)[a-z_]*|rides_v8_[a-z_]*(ledger|payout|payment|fare)[a-z_]*)$/;

function sources() {
  const out = [path.join(ROOT, 'server.js')];
  for (const f of fs.readdirSync(ROOT)) if (f.endsWith('.cjs')) out.push(path.join(ROOT, f));
  for (const d of ['org', 'scripts']) {
    try { for (const f of fs.readdirSync(path.join(ROOT, d))) if (/\.c?js$/.test(f)) out.push(path.join(ROOT, d, f)); } catch { /* none */ }
  }
  return out;
}

function inventory() {
  const counts = {};
  const re = /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+("?)([a-z_][a-z0-9_]*)\2/gi;
  for (const file of sources()) {
    const text = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = re.exec(text))) {
      const table = m[3].toLowerCase();
      if (!VALUE_TABLE.test(table)) continue;
      if (/\b(ON\s+CONFLICT|DO)\s*$/i.test(text.slice(Math.max(0, m.index - 30), m.index))) continue; // "DO UPDATE SET" belongs to the INSERT
      const op = m[1].toUpperCase().replace(/\s+/g, ' ');
      const k = `${path.relative(ROOT, file)} | ${op} | ${table}`;
      counts[k] = (counts[k] || 0) + 1;
    }
  }
  return Object.fromEntries(Object.entries(counts).sort());
}

function check() {
  const now = inventory();
  const was = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')).sites;
  const added = [], removed = [];
  for (const [k, n] of Object.entries(now)) if (n > (was[k] || 0)) added.push(`${k}: ${was[k] || 0} -> ${n}`);
  for (const [k, n] of Object.entries(was)) if ((now[k] || 0) < n) removed.push(`${k}: ${n} -> ${now[k] || 0}`);
  return { total: Object.values(now).reduce((a, b) => a + b, 0), sites: Object.keys(now).length, added, removed };
}

if (require.main === module) {
  if (process.argv.includes('--write')) {
    const sites = inventory();
    fs.writeFileSync(FIXTURE, JSON.stringify({ note: 'SR-02 reviewed value-table write sites (file | op | table: count). Regenerate only after review.', sites }, null, 1) + '\n');
    console.log(`value-writes.json written: ${Object.keys(sites).length} sites, ${Object.values(sites).reduce((a, b) => a + b, 0)} statements`);
  } else {
    const r = check();
    for (const a of r.added) console.log('  NEW WRITE SITE (review against the SR-02 money hold):', a);
    for (const x of r.removed) console.log('  removed:', x);
    console.log(`sr02-value-writes: ${r.sites} sites, ${r.total} statements, ${r.added.length} new, ${r.removed.length} removed`);
    process.exit(r.added.length ? 1 : 0);
  }
}
module.exports = { inventory, check, VALUE_TABLE };
