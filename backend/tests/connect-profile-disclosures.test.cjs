'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeDisclosurePatch } = require('../connect-profile-disclosures.cjs');

test('contact fields require explicit boolean choices and default privacy is private', () => {
  assert.deepEqual(normalizeDisclosurePatch({ email_public: false, phone_public: false, birthday: null, birthday_visibility: 'PRIVATE' }), {
    ok: true, emailPublic: false, phonePublic: false, birthday: null, birthdayVisibility: 'PRIVATE',
  });
  assert.equal(normalizeDisclosurePatch({ email_public: true, birthday: null, birthday_visibility: 'PRIVATE' }).code, 'DISCLOSURE_CHOICE_REQUIRED');
});

test('trusted K5E actor context is tolerated but cannot relax disclosure field validation', () => {
  assert.equal(normalizeDisclosurePatch({ email_public: false, phone_public: false, userId: 9, user_id: 9 }).ok, true);
  assert.equal(normalizeDisclosurePatch({ email_public: false, phone_public: false, role: 'admin' }).code, 'INVALID_DISCLOSURE_FIELDS');
});

test('birthday validation rejects invalid, future and public-full-date settings', () => {
  const base = { email_public: false, phone_public: false };
  assert.equal(normalizeDisclosurePatch({ ...base, birthday: '2026-02-30', birthday_visibility: 'PRIVATE' }).code, 'INVALID_BIRTHDAY');
  assert.equal(normalizeDisclosurePatch({ ...base, birthday: '2999-01-01', birthday_visibility: 'PRIVATE' }).code, 'INVALID_BIRTHDAY');
  assert.equal(normalizeDisclosurePatch({ ...base, birthday: '1990-02-03', birthday_visibility: 'FULL_DATE' }).code, 'INVALID_BIRTHDAY_VISIBILITY');
  assert.equal(normalizeDisclosurePatch({ ...base, birthday: null, birthday_visibility: 'MONTH_DAY' }).code, 'INVALID_BIRTHDAY_VISIBILITY');
});

test('profile disclosure writes are session-bound and full birth dates stay owner-only', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /pathname==="\/api\/connect\/profile\/disclosures"\)\{\s*const sessionUser=await getSessionUserFromRequest\(req\)/);
  assert.match(source, /CASE WHEN \$1=\$2 OR COALESCE\(pd\.email_public,FALSE\) THEN u\.email ELSE NULL END email/);
  assert.match(source, /CASE WHEN \$1=\$2 THEN TO_CHAR\(pd\.birthday,'YYYY-MM-DD'\) WHEN pd\.birthday_visibility='MONTH_DAY' THEN TO_CHAR\(pd\.birthday,'Mon DD'\) ELSE NULL END birthday/);
  assert.match(source, /u\.created_at joined_at/);
  assert.match(source, /rows\.map\(\(\{user_id:_userId,collaborator_user_id:_collaboratorId,\.\.\.post\}\)=>post\)/);
  assert.match(source, /attachTypedPublicKeys\(recentPostRows,connectHomeK5A\._internal\.issueRefs\)/);
  assert.match(source, /attachTypedPublicKeys\(articleRows,connectHomeK5A\._internal\.issueRefs,\(\)=>"ARTICLE"\)/);
});
