import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { addConfigLabel, configDraftForTenant, CONFIG_MODULES, emptyConfigDraft, removeConfigItem, setConfigAutomation, setConfigTemplate, toggleConfigChoice } from '../src/v8/zen/home/extra/orgConfigState.mjs';

const read = (name) => fs.readFileSync(new URL(`../src/v8/zen/home/extra/${name}`, import.meta.url), 'utf8');

test('CFG001–CFG010 resolve to the interactive local configuration planner', () => {
  const setup = read('orgSetup.jsx');
  const config = read('orgConfig.jsx');
  assert.match(setup, /for \(const \[id\] of CFG\) SCREENS\[id\] = \(props\) => <CFGScreen \{\.\.\.props\} id=\{id\} \/>/);
  for (const id of Array.from({ length: 10 }, (_, i) => `CFG${String(i + 1).padStart(3, '0')}`)) {
    assert.match(config, new RegExp(`\\["${id}",`));
  }
  for (const step of ['template', 'modules', 'fields', 'form', 'stages', 'automation']) assert.match(config, new RegExp(`${step}`));
  assert.match(config, /go\(id, \{ space: space\.code, draftSpace: space\.code, draft \}\)/);
  assert.match(config, /configDraftForTenant\(params\?\.draft, params\?\.draftSpace, space\.code\)/);
  assert.equal(CONFIG_MODULES.length, 10);
});

test('configuration previews stay local and publishing is explicitly blocked', () => {
  const config = read('orgConfig.jsx');
  assert.doesNotMatch(config, /ctx\.api|localStorage|sessionStorage/);
  assert.match(config, /<ZBtn type="button" disabled>Publish configuration<\/ZBtn>/);
  assert.match(config, /Nothing has been saved, activated, or applied to members/);
  assert.match(config, /current price, entitlement and organisation availability must come from the billing service/);
});

test('planner draft carries only inside its tenant and configuration transitions are bounded', () => {
  const base = emptyConfigDraft();
  const guided = setConfigTemplate(base, 'guided');
  assert.deepEqual(guided.modules, ['Shop', 'Grocery', 'Seller']);
  const scoped = configDraftForTenant({ ...guided, fields: ['Preferred language'] }, 'ORG-A', 'ORG-A');
  assert.deepEqual(scoped.fields, ['Preferred language']);
  const switched = configDraftForTenant(scoped, 'ORG-A', 'ORG-B');
  assert.deepEqual(switched, base);
  assert.deepEqual(setConfigTemplate(guided, 'blank').modules, []);
  assert.deepEqual(toggleConfigChoice(base, 'modules', 'School').modules, ['School']);
  assert.deepEqual(toggleConfigChoice(toggleConfigChoice(base, 'form', 'Email'), 'form', 'Email').form, ['Name', 'Contact']);
  assert.deepEqual(addConfigLabel(addConfigLabel(base, 'fields', '  Priority '), 'fields', 'Priority').fields, ['Priority']);
  const twoStages = removeConfigItem(base, 'stages', 'New');
  const oneStage = removeConfigItem(twoStages, 'stages', 'In progress');
  assert.deepEqual(removeConfigItem(oneStage, 'stages', 'Complete').stages, ['Complete']);
  assert.equal(setConfigAutomation(base, 1).automation, true);
});
