'use strict';
// Founder direction 25 Oct 2026, item 6: V8 Teacher approval yields the profile the existing teaching runtime requires.
// Runs in a rolled-back transaction (TEACHER_PG_URL, default the local legacy test DB).
const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { ensureLegacyTeacherProfile } = require('../teacher-profile-bridge.cjs');
const URL = process.env.TEACHER_PG_URL;
const F = { skill: 'Pottery', experience_years: 4, languages: 'Hindi, English', bio: 'Teaches wheel throwing.' };
const runtimeSees = (c, uid) => c.query(`SELECT id FROM learning_teacher_profiles WHERE user_id=$1 AND application_status='APPROVED' LIMIT 1`, [uid]).then((r) => !!r.rows[0]); // the exact learn-teach-v8 check

test('TB1-TB6 teacher bridge', {skip: URL ? false : 'set TEACHER_PG_URL to a disposable PostgreSQL database to run (port 54330 unavailable)'}, async () => {
  const c = new Client({ connectionString: URL }); await c.connect(); await c.query('BEGIN');
  try {
    const ids = (await c.query(`SELECT id FROM users WHERE id NOT IN (SELECT user_id FROM learning_teacher_profiles) ORDER BY id LIMIT 6`)).rows.map((r) => r.id);
    assert.ok(ids.length >= 6);
    const [fresh, susp, inactive, draft, rej, again] = ids;
    // TB1 approval of a user with no legacy profile: runtime check passes, code issued, least-access defaults
    assert.equal(await runtimeSees(c, fresh), false);
    assert.deepEqual(await ensureLegacyTeacherProfile(c, { userId: fresh, fields: F, adminName: 'admin1' }), { ok: true, created: true });
    assert.equal(await runtimeSees(c, fresh), true);
    const p = (await c.query(`SELECT * FROM learning_teacher_profiles WHERE user_id=$1`, [fresh])).rows[0];
    assert.match(p.teacher_code, /^HOWDI-TCH-[0-9A-F]{8}$/); assert.deepEqual([p.kyc_status, p.payout_status], ['NOT_SUBMITTED', 'NOT_CONNECTED']);
    assert.deepEqual(p.languages, ['Hindi', 'English']);
    // TB2 idempotent
    assert.equal((await ensureLegacyTeacherProfile(c, { userId: fresh, fields: F })).unchanged, true);
    assert.equal((await c.query(`SELECT count(*)::int n FROM learning_teacher_profiles WHERE user_id=$1`, [fresh])).rows[0].n, 1);
    // TB3 a staff-SUSPENDED or REJECTED legacy profile is never reactivated by a V8 approval
    for (const [uid, st] of [[susp, 'SUSPENDED']]) {
      await c.query(`INSERT INTO learning_teacher_profiles (user_id, application_status) VALUES ($1,$2)`, [uid, st]);
      const r = await ensureLegacyTeacherProfile(c, { userId: uid, fields: F });
      assert.equal(r.ok, false); assert.equal(r.reason, 'legacy_profile_' + st.toLowerCase());
      assert.equal(await runtimeSees(c, uid), false);
    }
    // TB3b a REJECTED legacy profile is promoted only by a NEW staff approval of a fresh application (founder round 3)
    await c.query(`INSERT INTO learning_teacher_profiles (user_id, application_status) VALUES ($1,'REJECTED')`, [rej]);
    assert.equal((await ensureLegacyTeacherProfile(c, { userId: rej, fields: F })).promoted, true);
    assert.equal(await runtimeSees(c, rej), true);
    // TB4 a pending legacy application is promoted by the same decision
    await c.query(`INSERT INTO learning_teacher_profiles (user_id, application_status) VALUES ($1,'SUBMITTED')`, [draft]);
    assert.equal((await ensureLegacyTeacherProfile(c, { userId: draft, fields: F })).promoted, true);
    assert.equal(await runtimeSees(c, draft), true);
    // TB5 fail closed on the account
    await c.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`, [inactive]);
    assert.equal((await ensureLegacyTeacherProfile(c, { userId: inactive, fields: F })).reason, 'account_not_active');
    assert.equal(await runtimeSees(c, inactive), false);
    // TB6 hostile field values are bounded
    const long = { skill: 'x'.repeat(5000), bio: 'y'.repeat(9000), languages: 'a,'.repeat(100), experience_years: 'abc' };
    assert.equal((await ensureLegacyTeacherProfile(c, { userId: again, fields: long })).created, true);
    const q = (await c.query(`SELECT headline, bio, languages, experience_years FROM learning_teacher_profiles WHERE user_id=$1`, [again])).rows[0];
    assert.ok(q.headline.length <= 255 && q.bio.length <= 2000 && q.languages.length <= 12); assert.equal(Number(q.experience_years), 0);
  } finally { await c.query('ROLLBACK'); await c.end(); }
});
test('TB7 wiring: approval calls the bridge inside the decision transaction and refuses (rolls back) when the bridge refuses', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../learn-v8.cjs'), 'utf8');
  const i = src.indexOf("ensureLegacyTeacherProfile(client"); assert.ok(i > 0);
  assert.ok(src.indexOf("await client.query('BEGIN')") < i && i < src.indexOf("await client.query('COMMIT')", i));
  assert.match(src, /TEACHER_PROFILE_BLOCKED/); assert.match(src, /ROLLBACK'\); fail\(res, 409, 'TEACHER_PROFILE_BLOCKED'/);
});
