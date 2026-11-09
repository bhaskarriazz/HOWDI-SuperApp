'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../rides-v8.cjs'), 'utf8');

test('M09 allow-lists the six document kinds and rejects arbitrary kinds', () => {
  assert.match(source, /\['identity', 'licence', 'registration', 'permit', 'insurance', 'safety'\]\.includes\(b\.kind\)/);
  assert.match(source, /b\.image\.length <= 1500000/);
});

test('M09 submission requires all six kinds plus expiry, age and declaration', () => {
  assert.match(source, /docs\.length === 6/);
  assert.match(source, /a\.details\.age_confirmed && a\.details\.declaration/);
  assert.match(source, /validAt\(\{ \.\.\.a, state: 'approved' \}/);
});

test('M09 keeps permit and safety mandatory for the currently supported classes', () => {
  assert.match(source, /const CLASSES = \['Auto', 'Cab'\]/);
  assert.match(source, /'permit', 'insurance', 'safety'/);
  assert.doesNotMatch(source, /vehicle_class.*permit.*optional|safety.*optional/i);
});

test('M09 application document writes are account-bound and locked after review', () => {
  assert.match(source, /WHERE code=\$1 AND user_id=\$2 FOR UPDATE/);
  assert.match(source, /Documents are locked during review/);
});
