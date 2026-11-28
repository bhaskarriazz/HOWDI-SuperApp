import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  addConfigLabel, automationPreview, configDraftForTenant, configIssues, configNav, CONFIG_MODULES,
  emptyConfigDraft, normalizeConfigDraft, removeConfigItem, setConfigAutomation, toggleConfigChoice
} from '../src/v8/zen/home/extra/orgConfigState.mjs';

const read = (name) => fs.readFileSync(new URL(`../src/v8/zen/home/extra/${name}`, import.meta.url), 'utf8');
const ORDER = ['CFG001', 'CFG002', 'CFG003', 'CFG004', 'CFG005', 'CFG006', 'CFG007', 'CFG008', 'CFG009', 'CFG010'];

test('drafts are rebuilt from a strict whitelist', () => {
  const hostile = {
    template: 'guided', modules: ['Shop', 'Shop', 'Made up', 7, 'Events', 'Events'], fields: ['  Priority  ', '', 'Priority', 'x'.repeat(41)],
    form: ['Name', 'Email', 'Priority', 'Priority', 9], stages: ['New', 'New', ' Done '], automation: 'yes',
    tenant: 'ORG-OTHER', user_id: 42, internal_id: 'abc', __proto__x: 1
  };
  const draft = normalizeConfigDraft(hostile);
  assert.deepEqual(Object.keys(draft).sort(), ['automation', 'fields', 'form', 'modules', 'stages', 'template']);
  assert.deepEqual(draft.modules, CONFIG_MODULES.filter((name) => ['Shop', 'Events'].includes(name)));
  assert.deepEqual(draft.fields, ['Priority']);
  assert.deepEqual(draft.form, ['Name', 'Priority']);
  assert.deepEqual(draft.stages, ['New', 'Done']);
  assert.equal(draft.automation, false);
  assert.deepEqual(normalizeConfigDraft(null), emptyConfigDraft());
  assert.deepEqual(normalizeConfigDraft({ template: 'blank', modules: ['Shop'] }).modules, ['Shop']);
});

test('draft collections stay bounded', () => {
  const many = normalizeConfigDraft({ template: 'guided', modules: Array.from({ length: 30 }, () => 'Shop').concat(['Events']), fields: Array.from({ length: 60 }, (_, i) => `Field ${i + 1}`) });
  assert.equal(many.modules.length, 2);
  assert.equal(many.fields.length, 20);
  assert.equal(new Set(many.fields).size, many.fields.length);
  const long = addConfigLabel(emptyConfigDraft(), 'fields', 'x'.repeat(41));
  assert.deepEqual(long.fields, []);
});

test('a draft is carried only inside its own tenant code', () => {
  const draft = { ...emptyConfigDraft(), modules: ['School'] };
  assert.deepEqual(configDraftForTenant(draft, 'ORG-A', 'ORG-A').modules, ['School']);
  assert.deepEqual(configDraftForTenant(draft, 'ORG-A', 'ORG-B'), emptyConfigDraft());
  assert.deepEqual(configDraftForTenant(draft, undefined, 'ORG-A'), emptyConfigDraft());
  assert.deepEqual(configDraftForTenant(draft, 'ORG-A', ''), emptyConfigDraft());
  assert.deepEqual(configDraftForTenant(draft, 'ORG-AX', 'ORG-A'), emptyConfigDraft());
  assert.deepEqual(configDraftForTenant(draft, 42, 42), emptyConfigDraft());
});

test('step navigation is bounded and never points at itself', () => {
  assert.equal(configNav(ORDER, 'CFG001'), null);
  assert.equal(configNav(ORDER, 'CFG999'), null);
  const first = configNav(ORDER, 'CFG002');
  assert.equal(first.previous, null);
  assert.equal(first.next, 'CFG003');
  assert.equal(first.step, 1);
  assert.equal(first.total, 9);
  const last = configNav(ORDER, 'CFG010');
  assert.equal(last.next, null);
  assert.equal(last.previous, 'CFG009');
  assert.equal(last.step, 9);
  for (const id of ORDER.slice(1)) {
    const nav = configNav(ORDER, id);
    assert.notEqual(nav.next, id);
    assert.notEqual(nav.previous, id);
  }
});

test('a preview reports what is still open and describes automation without running it', () => {
  assert.deepEqual(configIssues(emptyConfigDraft()).map((issue) => issue.code), ['modules']);
  const ready = normalizeConfigDraft({ template: 'guided', modules: ['Shop'], form: ['Name'], stages: ['New'], automation: true });
  assert.deepEqual(configIssues(ready), []);
  assert.deepEqual(automationPreview(emptyConfigDraft()), []);
  const ideas = automationPreview(ready);
  assert.equal(ideas.length, 1);
  assert.equal(ideas[0].key, 'reminder:Shop');
  assert.match(ideas[0].when, /Shop/);
  const capped = automationPreview(normalizeConfigDraft({ template: 'guided', modules: CONFIG_MODULES, automation: true }));
  assert.equal(capped.length, 3);
  assert.equal(automationPreview(setConfigAutomation(ready, false)).length, 0);
});

test('the Studio, gate and steps are wired to real navigation and the capability contract', () => {
  const config = read('orgConfig.jsx');
  const access = read('orgConfigAccess.jsx');
  assert.match(access, /GET \/api\/v8\/org\/capabilities|"\/api\/v8\/org\/capabilities"/);
  assert.match(access, /structure\.manage/);
  assert.match(access, /effective_capabilities/);
  assert.match(config, /<ConfigAccess space=\{space\} ctx=\{ctx\}>/);
  assert.match(config, /configNav\(ORDER, id\)/);
  assert.match(config, /id=\{next\}>Continue</);
  assert.match(config, /automationPreview\(draft\)/);
  assert.match(config, /setConfigAutomation\(d, e\.target\.checked\)/);
  assert.match(config, /Publish configuration<\/ZBtn>/);
  assert.doesNotMatch(config, /ctx\.api|localStorage|sessionStorage/);
  assert.match(read('orgConfigState.mjs'), /configDraftForTenant/);
});
