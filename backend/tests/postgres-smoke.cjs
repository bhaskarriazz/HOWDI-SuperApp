'use strict';
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL_REQUIRED');
const pool = new Pool({ connectionString: url, max: 4 });
(async () => {
  const c = await pool.connect();
  try {
    await c.query('DROP TABLE IF EXISTS howdi_ci_smoke');
    await c.query('CREATE TABLE howdi_ci_smoke(id BIGSERIAL PRIMARY KEY, value TEXT NOT NULL UNIQUE)');
    await c.query('BEGIN'); await c.query("INSERT INTO howdi_ci_smoke(value) VALUES('commit')"); await c.query('COMMIT');
    await c.query('BEGIN'); await c.query("INSERT INTO howdi_ci_smoke(value) VALUES('rollback')"); await c.query('ROLLBACK');
    const count = (await c.query('SELECT count(*)::int AS n FROM howdi_ci_smoke')).rows[0].n; assert.equal(count, 1);
    await assert.rejects(() => c.query("INSERT INTO howdi_ci_smoke(value) VALUES('commit')"), e => e.code === '23505'); await c.query('ROLLBACK').catch(() => {});
    const results = await Promise.allSettled([1, 2].map(() => pool.query("INSERT INTO howdi_ci_smoke(value) VALUES('concurrent')")));
    assert.equal(results.filter(x => x.status === 'fulfilled').length, 1); assert.equal(results.filter(x => x.status === 'rejected' && x.reason.code === '23505').length, 1);
    console.log(JSON.stringify({ok:true, committed:1, rolledBack:1, unique:true, concurrent:'one_success_one_unique_conflict'}));
    await c.query('DROP TABLE howdi_ci_smoke');
  } finally { c.release(); await pool.end(); }
})().catch(e => { console.error('PG_SMOKE_FAILED', e.message); pool.end().finally(() => process.exit(1)); });