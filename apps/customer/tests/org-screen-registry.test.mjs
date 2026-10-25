import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (name) => fs.readFileSync(new URL(`../src/v8/zen/home/extra/${name}`, import.meta.url), 'utf8');

test('ORG001 resolves to discovery while registration remains an inline feature', () => {
  const index = read('index.js');
  const setup = read('orgSetup.jsx');
  const batch16 = read('orgBatch16.jsx');
  const registration = read('orgRegister.jsx');
  const legacy = read('org.jsx');

  assert.match(index, /\.\.\.ORG, \.\.\.ORGSETUP/);
  assert.match(setup, /Object\.assign\(SCREENS, WORK, STORE_WORK, SALES_WORK, HOSPITALITY_WORK, BATCH15_WORK, BATCH16_WORK/);
  assert.match(batch16, /import \{ RegisterOrganisation \} from "\.\/orgRegister\.jsx"/);
  assert.match(batch16, /const ORG001 = \(p\) => <Discovery id="ORG001" title="Organization discovery"/);
  assert.match(batch16, /<RegisterOrganisation ctx=\{ctx\}/);
  assert.match(registration, /export function RegisterOrganisation\(/);

  // Keep the stale historical definition visible as a tracked collision until its owning UI work removes it.
  assert.match(legacy, /export const ORG001 = \(p\) => <Mine id="ORG001" title="Organization discovery"/);
  assert.match(legacy, /SCREENS = \{[^}]*ORG001/);
});
