// Test fixture: a disposable "Organisation OS" database holding the REAL howdi_org tables (migration 0001), seeded with tenants.
// Used so admin authorization is tested against authoritative organisation records instead of a bypass.
const fs = require("node:fs"); const path = require("node:path"); const { Pool } = require("pg");
async function setupOrgDb(adminPool, urlFor, dbName, tenants /* [{id,status}] */) {
  await adminPool.query(`CREATE DATABASE "${dbName}"`);
  const p = new Pool({ connectionString: urlFor(dbName) });
  await p.query(`CREATE SCHEMA IF NOT EXISTS howdi_org`);
  await p.query(fs.readFileSync(path.join(__dirname, "../migrations/0001_org_core.up.sql"), "utf8"));
  for (const t of tenants) {
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let n = Number(t.id), c = ""; for (let k = 0; k < 6; k++) { c = A[n % 32] + c; n = Math.floor(n / 32); } const code = "ORG-" + c;
    await p.query(`INSERT INTO howdi_org.howdi_org_tenants(id,public_code,kind,display_name,status,created_by_user_id) VALUES($1,$2,'store',$3,$4,1)`, [t.id, code, "Test Org " + t.id, t.status || "active"]);
  }
  return p;
}
module.exports = { setupOrgDb };
