#!/usr/bin/env node
'use strict';
// SR-05 N-3 — staff encryption-key rotation helper. Operator tool; never prints key material, codes or secrets.
//
//   DATABASE_URL=... HOWDI_STAFF_SECRET_KEY=<new> HOWDI_STAFF_SECRET_KEY_PREVIOUS=<old>[,<older>] \
//     node backend/scripts/staff-key-rotate.cjs status             # READ ONLY: what each key still protects
//     node backend/scripts/staff-key-rotate.cjs reseal             # dry run: what would be re-sealed
//     node backend/scripts/staff-key-rotate.cjs reseal --execute   # re-seal every MFA secret under the current key
//
// Rotation procedure (see the SR-05 report): 1) add the new key as HOWDI_STAFF_SECRET_KEY and the old one in
// HOWDI_STAFF_SECRET_KEY_PREVIOUS on every instance; 2) `reseal --execute`; 3) each staff member regenerates recovery codes
// (POST /api/admin/staff/me/recovery-codes, session + current TOTP); 4) `status` until previous_keys_still_needed is empty;
// 5) remove the old key. Unused recovery codes under a key that is removed simply stop working (fail closed).
const { Pool } = require('pg');
const lib = require('../admin-staff.cjs');

async function status(pool, ring) {
  const out = { current_key_id: ring.currentId, previous_key_ids: ring.previous.map((k) => k.id), ignored_previous_entries: ring.ignored,
    sealed_secrets_by_key: {}, pending_secrets_by_key: {}, unreadable_secrets: 0, recovery_codes_by_key: {}, previous_keys_still_needed: [], safe_to_retire: [] };
  const rows = (await pool.query(`SELECT id, mfa_secret_enc, mfa_pending_enc FROM howdi_staff WHERE mfa_secret_enc IS NOT NULL OR mfa_pending_enc IS NOT NULL`)).rows;
  const needed = new Set();
  for (const r of rows) for (const [col, bucket] of [['mfa_secret_enc', 'sealed_secrets_by_key'], ['mfa_pending_enc', 'pending_secrets_by_key']]) {
    if (!r[col]) continue;
    let id; try { id = lib.openRing(ring, r[col]).keyId; } catch { out.unreadable_secrets++; id = 'unreadable:' + lib.sealedKeyId(r[col]); }
    out[bucket][id] = (out[bucket][id] || 0) + 1; if (id !== ring.currentId) needed.add(id);
  }
  for (const r of (await pool.query(`SELECT COALESCE(key_id,'unlabelled') k, count(*)::int n FROM howdi_staff_recovery_codes WHERE used_at IS NULL GROUP BY 1`)).rows) {
    out.recovery_codes_by_key[r.k] = r.n; if (r.k !== ring.currentId) needed.add(r.k);
  }
  out.previous_keys_still_needed = ring.previous.map((k) => k.id).filter((id) => needed.has(id) || needed.has('unlabelled'));
  out.safe_to_retire = ring.previous.map((k) => k.id).filter((id) => !out.previous_keys_still_needed.includes(id));
  if (needed.has('unlabelled')) out.note = 'Recovery codes issued before SR-05 carry no key id; they may need any configured key until regenerated.';
  return out;
}

async function reseal(pool, ring, execute) {
  const rows = (await pool.query(`SELECT id, mfa_secret_enc, mfa_pending_enc FROM howdi_staff WHERE mfa_secret_enc IS NOT NULL OR mfa_pending_enc IS NOT NULL ORDER BY id`)).rows;
  const plan = []; let unreadable = 0;
  for (const r of rows) for (const col of ['mfa_secret_enc', 'mfa_pending_enc']) {
    if (!r[col]) continue; let o; try { o = lib.openRing(ring, r[col]); } catch { unreadable++; continue; }
    if (!o.current) plan.push({ id: r.id, col, from: o.keyId, plain: o.plain, old: r[col] });
  }
  if (!execute) return { mode: 'dry-run', would_reseal: plan.length, unreadable, by_key: plan.reduce((a, p) => ((a[p.from] = (a[p.from] || 0) + 1), a), {}) };
  const c = await pool.connect(); let done = 0;
  try {
    await c.query('BEGIN');
    for (const p of plan) done += (await c.query(`UPDATE howdi_staff SET ${p.col === 'mfa_secret_enc' ? 'mfa_secret_enc' : 'mfa_pending_enc'}=$2, updated_at=NOW() WHERE id=$1 AND ${p.col === 'mfa_secret_enc' ? 'mfa_secret_enc' : 'mfa_pending_enc'}=$3`, [p.id, lib.sealRing(ring, p.plain), p.old])).rowCount;
    if (done) await c.query(`INSERT INTO howdi_staff_audit(actor_staff_id,actor_label,action,target_staff_id,ip_address,metadata) VALUES(NULL,'operator-cli','STAFF_KEY_RESEAL',NULL,'operator-cli',$1::jsonb)`, [JSON.stringify({ resealed: done, to_key: ring.currentId })]);
    await c.query('COMMIT');
  } catch (e) { try { await c.query('ROLLBACK'); } catch { } throw e; } finally { c.release(); }
  return { mode: 'executed', resealed: done, unreadable, to_key: ring.currentId };
}

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2); const ring = lib.keyRing(process.env);
  if (!ring) { console.error('HOWDI_STAFF_SECRET_KEY is missing or invalid (32 bytes as 64 hex or base64).'); process.exit(2); }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  (async () => {
    if (cmd === 'status') { await pool.query('SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY'); console.log(JSON.stringify(await status(pool, ring), null, 1)); }
    else if (cmd === 'reseal') console.log(JSON.stringify(await reseal(pool, ring, rest.includes('--execute')), null, 1));
    else { console.error('usage: staff-key-rotate.cjs status | reseal [--execute]'); process.exitCode = 2; }
  })().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());
}
module.exports = { status, reseal };
