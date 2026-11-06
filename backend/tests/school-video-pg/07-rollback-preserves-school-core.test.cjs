'use strict';
// Rollback safety. Applying and reverting migration 0036 must leave every existing School-core and Organisation row, bundle,
// membership, capability grant and row-level-security setting byte-for-byte unchanged. The check compares content hashes of
// each table before and after, through a superuser connection that bypasses row-level security for counting only.
// It needs a superuser URL for the disposable preview database (SCHOOL_VIDEO_TEST_SUPERUSER_URL or ORG_TEST_SUPERUSER_URL).
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const L = require('./lib.cjs');
const W = require('./world.cjs');
const { run: migrate } = require('../../scripts/migrate.cjs');

const SUPER = process.env.SCHOOL_VIDEO_TEST_SUPERUSER_URL || process.env.ORG_TEST_SUPERUSER_URL || '';
const skip = L.skipReason || (SUPER ? false : 'superuser URL for the disposable preview database not set');

const CORE_TABLES = ['howdi_org_tenants', 'howdi_org_role_bundles', 'howdi_org_memberships', 'howdi_school_years', 'howdi_school_classes',
  'howdi_school_sections', 'howdi_school_subjects', 'howdi_school_section_subjects', 'howdi_school_students',
  'howdi_school_guardian_links', 'howdi_school_consents', 'howdi_school_homework'];
const RLS_TABLES = ['howdi_org_tenants', 'howdi_org_memberships', 'howdi_org_audit_events', 'howdi_school_students',
  'howdi_school_guardian_links', 'howdi_school_consents'];

async function snapshot() {
  const c = new Client({ connectionString: SUPER });
  await c.connect();
  try {
    const out = {};
    for (const t of CORE_TABLES) {
      // Video-capability grants are not core data, so they are excluded from the core bundle and capability hashes.
      const r = (await c.query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h
                                  FROM howdi_org.${t} x`)).rows[0];
      out[t] = `${r.n}:${r.h}`;
    }
    out.bundle_caps_core = (await c.query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(bc::text, '|' ORDER BY bc::text), ''))
                              AS h FROM howdi_org.howdi_org_bundle_capabilities bc
                              WHERE bc.capability NOT LIKE 'school.video.%'`)).rows[0].h;
    out.capabilities_core = (await c.query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(cap::text, '|' ORDER BY cap::text), ''))
                              AS h FROM howdi_org.howdi_org_capabilities cap WHERE cap.code NOT LIKE 'school.video.%'`)).rows[0].h;
    out.rls = (await c.query(`SELECT string_agg(c.relname || ':' || c.relrowsecurity || ':' || c.relforcerowsecurity, ',' ORDER BY c.relname)
                                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                               WHERE n.nspname = 'howdi_org' AND c.relname = ANY($1::text[])`, [RLS_TABLES])).rows[0].string_agg;
    out.policies = (await c.query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(policyname || tablename || cmd, '|' ORDER BY policyname), ''))
                                     AS h FROM pg_policies WHERE schemaname = 'howdi_org' AND tablename = ANY($1::text[])`, [RLS_TABLES])).rows[0].h;
    out.video_tables = (await c.query(`SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'howdi_org' AND tablename LIKE 'howdi_school_video_%'`)).rows[0].n;
    out.video_caps = (await c.query(`SELECT count(*)::int AS n FROM howdi_org.howdi_org_capabilities WHERE code LIKE 'school.video.%'`)).rows[0].n;
    return out;
  } finally { await c.end(); }
}

describe('school video (rev 2): rollback cannot remove School-core data or weaken row-level security', { skip }, () => {
  let h; let pool; let before0; const url = process.env.SCHOOL_VIDEO_TEST_MIGRATOR_URL;
  before(async () => {
    await L.freshMigrated();
    pool = L.pool();
    h = await L.startHarness({ pool });
    const w = await W.seedWorld(h, pool);
    await W.publishedLesson(h, w); // school video data exists while the rollback runs
    before0 = await snapshot();
  });
  after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

  test('the rollback file contains no statement that touches School-core or Organisation rows', () => {
    const text = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', '0036_school_video_mvp.down.sql'), 'utf8')
      .split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    assert.equal(/howdi_org_role_bundles|howdi_org_memberships|howdi_org_tenants|howdi_school_(years|classes|sections|subjects|students|guardian|consents|homework)/.test(
      text.replace(/DROP TABLE IF EXISTS howdi_org\.howdi_school_video_[a-z_]+;?/g, '')
        .replace(/ALTER TABLE IF EXISTS howdi_org\.howdi_school_video_lessons/g, '')
        .replace(/DELETE FROM howdi_org\.howdi_org_bundle_capabilities/g, '')
        .replace(/DELETE FROM howdi_org\.howdi_org_capabilities/g, '')), false);
    assert.equal(/NO FORCE|DISABLE ROW LEVEL|DROP POLICY/i.test(text), false, 'the rollback never weakens row-level security');
  });

  test('revert and re-apply leave every School-core and Organisation row, bundle and RLS setting unchanged', async () => {
    const down = await migrate({ command: 'down', to: '0033', url, confirm: true, log: () => {} });
    assert.deepEqual(down.reverted, ['0036']);
    const afterDown = await snapshot();
    for (const k of Object.keys(before0)) {
      if (k === 'video_tables' || k === 'video_caps') continue;
      assert.equal(afterDown[k], before0[k], `changed by rollback: ${k}`);
    }
    assert.equal(afterDown.video_tables, 0, 'the school video tables are removed');
    assert.equal(afterDown.video_caps, 0, 'only the school.video.* capability rows are removed');

    const up = await migrate({ command: 'up', url, log: () => {} });
    assert.deepEqual(up.applied, ['0036']);
    const afterUp = await snapshot();
    for (const k of Object.keys(before0)) {
      if (k === 'video_tables' || k === 'video_caps') continue;
      assert.equal(afterUp[k], before0[k], `changed by re-apply: ${k}`);
    }
    assert.equal(afterUp.video_tables, 5);
    assert.equal(afterUp.video_caps, 6);
  });
});
