import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (name) => fs.readFileSync(new URL(`../src/v8/zen/home/extra/${name}`, import.meta.url), 'utf8');

test('CFG001–CFG010 resolve to the interactive local configuration planner', () => {
  const setup = read('orgSetup.jsx');
  const config = read('orgConfig.jsx');
  assert.match(setup, /for \(const \[id\] of CFG\) SCREENS\[id\] = \(props\) => <CFGScreen \{\.\.\.props\} id=\{id\} \/>/);
  for (const id of Array.from({ length: 10 }, (_, i) => `CFG${String(i + 1).padStart(3, '0')}`)) {
    assert.match(config, new RegExp(`\\["${id}",`));
  }
  for (const step of ['template', 'modules', 'fields', 'form', 'stages', 'automation']) assert.match(config, new RegExp(`${step}`));
  assert.match(config, /go\(id, \{ space: space\.code, draft \}\)/);
});

test('configuration previews stay local and publishing is explicitly blocked', () => {
  const config = read('orgConfig.jsx');
  assert.doesNotMatch(config, /ctx\.api|localStorage|sessionStorage/);
  assert.match(config, /<ZBtn type="button" disabled>Publish configuration<\/ZBtn>/);
  assert.match(config, /Nothing has been saved, activated, or applied to members/);
  assert.match(config, /current price, entitlement and organisation availability must come from the billing service/);
});
