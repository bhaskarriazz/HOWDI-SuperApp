#!/usr/bin/env node
// HOWDI School OS — provision one school on a *_preview database (development, tests and tester demos only).
//
//   HOWDI_ORG_DATABASE_URL=postgresql://howdi_app:...@127.0.0.1:54340/<db>_preview \
//   HOWDI_ORG_ACTIVE_KINDS=school \
//     node backend/scripts/school-provision.cjs --name "Sri Vidya Model School (example)" --owner-user-id 42
//
// What it does, exactly as the Admin API would: applies for the organisation as the owner account, then moves it through
// under_verification → approved → provisioned → handed_over → active with controlled reason codes, writing every step to the
// organisation's audit trail. At hand-over the owner account becomes the school's Correspondent.
//
// Why a script: the organisation core has no public "apply" route yet (applications and verification belong to the HOWDI Admin
// application), so until that lands this is how a school comes into existence in a development or demo environment. It refuses to
// run against any database whose name does not end in _preview, and it is not part of any production path.
'use strict';
const { Pool } = require('pg');
const { createOrgDb } = require('../org/org-db.cjs');
const T = require('../org/org-tenants.cjs');

async function provisionSchool({ pool, name, ownerUserId, admin = 'provision.script' }) {
  const db = createOrgDb(pool);
  const sup = { username: admin, roles: ['org_supervisor'] };
  const app = await T.createTenantApplication(db, { userId: String(ownerUserId), kind: 'school', displayName: name });
  let from = 'applied';
  const steps = [['under_verification', 'review_started'], ['approved', 'documents_verified'], ['provisioned', 'workspace_provisioned'],
    ['handed_over', 'handover_completed'], ['active', 'activation_confirmed']];
  for (const [to, reasonCode] of steps) {
    await T.transitionTenant(db, { admin: sup, code: app.code, to, reasonCode, expectedStatus: from,
      idempotencyKey: `provision-${app.code}-${to}-${Date.now()}` });
    from = to;
  }
  return { code: app.code, name, status: 'active' };
}

module.exports = { provisionSchool };

if (require.main === module) {
  const args = process.argv.slice(2);
  const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const url = process.env.HOWDI_ORG_DATABASE_URL || '';
  const dbName = (() => { try { return new URL(url).pathname.slice(1); } catch { return ''; } })();
  if (!/_preview$/.test(dbName)) { console.error('refusing: HOWDI_ORG_DATABASE_URL must name a database ending in _preview'); process.exit(2); }
  if (!(T.activeKinds().has('school'))) { console.error('refusing: set HOWDI_ORG_ACTIVE_KINDS=school for this environment first'); process.exit(2); }
  const name = arg('--name'); const owner = arg('--owner-user-id');
  if (!name || !/^[1-9]\d*$/.test(String(owner || ''))) { console.error('usage: --name "<school name (example)>" --owner-user-id <HOWDI users.id>'); process.exit(2); }
  const pool = new Pool({ connectionString: url, max: 2 });
  provisionSchool({ pool, name, ownerUserId: owner })
    .then((r) => { console.log(JSON.stringify(r)); return pool.end(); })
    .catch((e) => { console.error(e.message); pool.end().finally(() => process.exit(1)); });
}
