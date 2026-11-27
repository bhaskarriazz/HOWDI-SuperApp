'use strict';
// Shared suspension check for organisation membership acceptance (including school and shared invitations).
// Rules (founder security direction, 25 Oct 2026):
//  - a suspended person is never reactivated by accepting or claiming anything: suspension is lifted only by an authorised member
//    through setMembershipStatus (explicit, audited, never by the person themselves);
//  - this includes a DIFFERENT role in the same organisation: if any of the person's memberships there is suspended, a new
//    invitation cannot be used to come back in through another role;
//  - an ended membership may be re-opened by a fresh invitation (offboarding is not a ban); an active one is left as it is;
//  - the row is locked so two concurrent claims cannot race past the check.
const { OrgError } = require('./org-db.cjs');

const M = 'howdi_org.howdi_org_memberships';

async function lockJoinableMemberships(q, { tenantId, userId }) {
  const mine = (await q.query(`SELECT id, bundle_id, status FROM ${M} WHERE tenant_id = $1 AND user_id = $2 ORDER BY id FOR UPDATE`, [tenantId, String(userId)])).rows;
  if (mine.some((r) => r.status === 'suspended')) {
    throw new OrgError(403, 'MEMBERSHIP_SUSPENDED', 'Your access to this organisation is suspended. Ask the organisation to lift the suspension; an invitation cannot do that.');
  }
  return mine;
}

async function joinByInvitation(q, { tenantId, userId, bundleId, invitedBy = null }) {
  const mine = await lockJoinableMemberships(q, { tenantId, userId });
  const same = mine.find((r) => String(r.bundle_id) === String(bundleId));
  if (!same) {
    await q.query(`INSERT INTO ${M} (tenant_id, user_id, bundle_id, status, invited_by_user_id) VALUES ($1, $2, $3, 'active', $4)`, [tenantId, String(userId), bundleId, invitedBy]);
    return 'created';
  }
  if (same.status === 'active') return 'unchanged';
  await q.query(`UPDATE ${M} SET status = 'active', ended_at = NULL WHERE id = $1 AND status IN ('invited', 'ended')`, [same.id]);
  return 'activated';
}

module.exports = { joinByInvitation, lockJoinableMemberships };
