import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  configCanManage, configGateFor, configSwitchDraft, CONFIG_CAPABILITY, emptyConfigDraft
} from '../src/v8/zen/home/extra/orgConfigState.mjs';

const read = (name) => fs.readFileSync(new URL(`../src/v8/zen/home/extra/${name}`, import.meta.url), 'utf8');

test('the capability gate fails closed for every denied, error, stale and in-flight answer', () => {
  const ok = { space: 'ORG-A', effective_capabilities: ['structure.view', CONFIG_CAPABILITY] };
  assert.equal(configGateFor({ status: 'ready', data: ok, error: null, spaceCode: 'ORG-A' }).state, 'ready');
  assert.equal(configCanManage(ok.effective_capabilities), true);
  assert.equal(configCanManage(null), false);
  assert.equal(configCanManage(['structure.view']), false);

  assert.equal(configGateFor({ status: 'idle', data: null, error: null, spaceCode: 'ORG-A' }).state, 'loading');
  assert.equal(configGateFor({ status: 'loading', data: null, error: null, spaceCode: 'ORG-A' }).state, 'loading');

  for (const status of [401, 403]) {
    const denied = configGateFor({ status: 'error', data: null, error: { status }, spaceCode: 'ORG-A' });
    assert.equal(denied.state, 'denied');
    assert.equal(denied.denied, true);
    assert.equal(denied.retryable, false);
  }
  for (const status of [429, 500, 503]) {
    const failed = configGateFor({ status: 'error', data: null, error: { status }, spaceCode: 'ORG-A' });
    assert.equal(failed.state, 'error');
    assert.equal(failed.retryable, true);
  }

  const viewOnly = configGateFor({ status: 'ready', data: { space: 'ORG-A', effective_capabilities: ['structure.view'] }, error: null, spaceCode: 'ORG-A' });
  assert.equal(viewOnly.state, 'denied');

  const mismatched = configGateFor({ status: 'ready', data: ok, error: null, spaceCode: 'ORG-B' });
  assert.equal(mismatched.state, 'stale');
  assert.equal(mismatched.retryable, true);
  for (const data of [{ effective_capabilities: [CONFIG_CAPABILITY] }, { space: 'ORG-A' }, { space: 'ORG-A', effective_capabilities: 'structure.manage' }, null]) {
    assert.notEqual(configGateFor({ status: 'ready', data, error: null, spaceCode: 'ORG-A' }).state, 'ready');
  }
});

test('switching organisation clears the preview instead of carrying it across', () => {
  const draft = { ...emptyConfigDraft(), modules: ['School'], template: 'guided' };
  const sameOrg = configSwitchDraft(draft, 'ORG-A', 'ORG-A');
  assert.equal(sameOrg.cleared, false);
  assert.deepEqual(sameOrg.draft.modules, ['School']);

  const switched = configSwitchDraft(draft, 'ORG-A', 'ORG-B');
  assert.equal(switched.cleared, true);
  assert.deepEqual(switched.draft, emptyConfigDraft());

  assert.deepEqual(configSwitchDraft(draft, undefined, 'ORG-B').draft, draft);
  assert.equal(configSwitchDraft(draft, undefined, 'ORG-B').cleared, false);
  for (const code of ['', null, 7, 'org b', 'ORG-B;']) {
    const out = configSwitchDraft(draft, 'ORG-A', code);
    assert.deepEqual(out.draft, emptyConfigDraft());
    assert.equal(out.cleared, true);
  }
  assert.deepEqual(configSwitchDraft(null, 'ORG-A', 'ORG-A').draft, emptyConfigDraft());
});

test('the screen and gate use the shared decision instead of their own rules', () => {
  const config = read('orgConfig.jsx');
  const access = read('orgConfigAccess.jsx');
  assert.match(config, /configSwitchDraft\(d, params\?\.draftSpace, space\.code\)/);
  assert.match(config, /so the preview from another organisation was cleared/);
  assert.match(config, /so the preview built for another organisation was cleared/);
  assert.match(access, /configGateFor\(/);
  for (const state of ['loading', 'denied', 'stale', 'error']) assert.match(access, new RegExp(`state === "${state}"`));
  assert.match(access, /structure\.manage/);
  assert.match(access, /effective_capabilities/);
  assert.doesNotMatch(access, /localStorage|sessionStorage/);
  assert.doesNotMatch(config, /ctx\.api|localStorage|sessionStorage/);
});
