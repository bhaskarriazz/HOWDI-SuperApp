'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeEmail}=require('../auth/email-normalization.cjs');

test('email normalization trims and case-folds identifiers without provider alias transformations',()=>{
  assert.equal(normalizeEmail('  Founder+Sales@Startup.Example  '),'founder+sales@startup.example');
  assert.equal(normalizeEmail('A.B@gmail.com'),'a.b@gmail.com');
  assert.notEqual(normalizeEmail('a.b@gmail.com'),normalizeEmail('ab@gmail.com'));
  assert.notEqual(normalizeEmail('person+sales@company.example'),normalizeEmail('person@company.example'));
});
test('malformed and overlong email values are rejected',()=>{
  for(const value of ['',null,'missing-at.example','a@@example.test','a b@example.test','x@y','a'.repeat(65)+'@example.test']) assert.equal(normalizeEmail(value),null);
});
