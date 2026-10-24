'use strict';
// Vendor activation (founder direction 25 Oct 2026, item 5). One HOWDI identity: the seller screens (/api/vendor/*) read vendor_profiles
// keyed by users.id (getVendorForUser). Approving a vendor application used to write only howdi_vendors (no user link), so an approved
// vendor could never reach those screens. This adds the missing profile row, additively and idempotently, inside the approval transaction.
//  - no second identity: the row is keyed by the applicant's existing user id (UNIQUE user_id), nothing new is created for the person;
//  - fail closed: the account must pass the account-status check; a rejected / in-review application never creates anything;
//  - least access: status active (needed to open the seller screens) but kyc pending, payout not_connected, store offline — nothing is
//    public, no payout is possible and no payment is activated until separate verification;
//  - an existing profile is never overwritten (re-approval is a no-op), and nothing already stored is converted or moved.
const { mayAct } = require('./account-status.cjs');

async function ensureVendorProfile(client, application, userRow, vendorCode) {
  if (!application || !application.user_id) return { created: false, reason: 'no_user_link' };
  if (!mayAct(userRow)) return { created: false, reason: 'account_not_active' };
  const have = await client.query(`SELECT id FROM vendor_profiles WHERE user_id = $1`, [application.user_id]);
  if (have.rows[0]) return { created: false, reason: 'exists', id: have.rows[0].id };
  let code = vendorCode || null;
  if (code) { const clash = await client.query(`SELECT 1 FROM vendor_profiles WHERE vendor_code = $1`, [code]); if (clash.rows[0]) code = null; }
  const r = await client.query(
    `INSERT INTO vendor_profiles (user_id, vendor_code, business_name, owner_name, category, city, state, pincode, business_type, gstin, kyc_status, payout_status, store_status, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending','not_connected','offline','active')
     ON CONFLICT (user_id) DO NOTHING RETURNING id`,
    [application.user_id, code, application.business_name, application.owner_name, application.category, application.city || null, application.state || null, application.pincode || null, application.business_type || null, application.gstin || null]);
  return r.rows[0] ? { created: true, id: r.rows[0].id } : { created: false, reason: 'exists' };
}
module.exports = { ensureVendorProfile };
