'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const between = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start) + start.length));

test('referral compatibility migration is transactional and validates contracts', () => {
  const section = between('Referral schema compatibility:', 'console.log("✅ HOWDI Referral & Invite Friends PostgreSQL Foundation ready")');
  assert.match(section, /await referralClient\.query\('BEGIN'\)/);
  assert.match(section, /await referralClient\.query\('COMMIT'\)/);
  assert.match(section, /await referralClient\.query\('ROLLBACK'\)/);
  assert.match(section, /REFERRAL_SCHEMA_PENDING_VALUES_INVALID/);
  assert.match(section, /user_referrals_status_contract_ck/);
  assert.match(section, /total_invites.*successful_referrals.*pending_referrals/s);
  assert.match(section, /REFERRAL_SCHEMA_REWARD_CONTRACT/);
});

test('both referral routes contain pool acquisition in generic failure boundaries', () => {
  for (const [start, end] of [
    ['if(req.method==="POST" && pathname==="/api/referrals/invite")', 'if(req.method==="POST" && /^\\/api\\/referrals\\/\\d+\\/complete'],
    ['if(req.method==="POST" && pathname==="/api/referrals/invites")', '// =====================================================']
  ]) {
    const section = between(start, end);
    assert.match(section, /let client=null;\s*try\{\s*client=await pool\.connect\(\)/s);
    assert.match(section, /finally\{if\(client\) client\.release\(\);?\}/);
    assert.match(section, /temporarily unavailable/);
  }
});

test('first-use referral profile creation is conflict-safe', () => {
  const section = between('if(req.method==="POST" && pathname==="/api/referrals/invites")', '// =====================================================');
  assert.match(section, /ON CONFLICT \(user_id\) DO UPDATE SET user_id=EXCLUDED\.user_id/);
  assert.match(section, /SELECT referral_code FROM user_referral_profiles WHERE user_id=\$1 FOR UPDATE/);
});
