// ID-PHONE-01: create-account phone normalisation must store the same national number that sign-in looks up.
// Before the fix, signup kept the FIRST 10 digits, so "+919822465619" was stored as "9198224656" (a different number),
// while sign-in (customer and vendor) matches the LAST 10 digits. Synthetic numbers only.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { nationalMobile } = require('../signup-flow.cjs');

// The sign-in normalisation used by /api/auth/login and /api/vendor/auth/login.
const signInForm = (v) => String(v).replace(/\D/g, '').slice(-10);

test('ID-PHONE-01 1: a bare 10-digit number is kept as is', () => {
  assert.equal(nationalMobile('9822465619'), '9822465619');
  assert.equal(nationalMobile('98224 65619'), '9822465619');
});

test('ID-PHONE-01 2: the India country code is removed, never the last digits', () => {
  for (const v of ['+919822465619', '919822465619', '+91 98224 65619', '+91-98224-65619', '(+91) 9822465619']) {
    assert.equal(nationalMobile(v), '9822465619', v);
  }
  assert.notEqual(nationalMobile('+919822465619'), '9198224656', 'the truncated wrong number must never be produced');
});

test('ID-PHONE-01 3: a leading trunk 0 is removed', () => {
  assert.equal(nationalMobile('09822465619'), '9822465619');
});

test('ID-PHONE-01 4: anything else is refused rather than truncated', () => {
  for (const v of ['', null, undefined, '12345', '982246561', '+1 415 555 0100', '449822465619', '0919822465619', '98224656190000', 'abc']) {
    assert.equal(nationalMobile(v), '', String(v));
  }
});

test('ID-PHONE-01 5: every accepted form resolves to the number sign-in looks up', () => {
  for (const v of ['9822465619', '+919822465619', '919822465619', '09822465619', '+91 98224 65619']) {
    assert.equal(nationalMobile(v), signInForm(v), v);
  }
});

test('ID-PHONE-01 6: the signup start path uses the national-number normaliser', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'signup-flow.cjs'), 'utf8');
  assert.match(src, /const phone = nationalMobile\(body\.phone\);/);
  assert.doesNotMatch(src, /\.slice\(0, 10\)/, 'no first-10-digit truncation remains in the signup flow');
});
