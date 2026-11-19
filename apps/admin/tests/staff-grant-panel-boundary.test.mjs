import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const { module: { createStaffGrantPanelScope } } = await runnerImport('./src/screens/StaffRoles.jsx', {
  root, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});

function harness() {
  let session = 12;
  return { scope: createStaffGrantPanelScope(() => session), session: (value) => { session = value; } };
}

test('a late permissions read cannot populate a different selection or supersede a fresh read', () => {
  const { scope } = harness();
  const a = scope.select('10');
  const readA = scope.beginRead(a);
  const b = scope.select('20');
  const firstB = scope.beginRead(b);
  const newerB = scope.beginRead(b);
  assert.equal(scope.acceptsRead(a, readA), false);
  assert.equal(scope.acceptsRead(b, firstB), false);
  assert.equal(scope.acceptsRead(b, newerB), true);
});

test('grant/revoke rejects an old selection, mismatched staff and duplicate dispatch', () => {
  const { scope } = harness();
  const a = scope.select('10');
  const b = scope.select('20');
  assert.equal(scope.beginWrite(a, '10'), false);
  assert.equal(scope.beginWrite(b, '10'), false);
  assert.equal(scope.beginWrite(b, '20'), true);
  assert.equal(scope.beginWrite(b, '20'), false);
  assert.equal(scope.finishWrite(b), b);
  assert.equal(scope.beginWrite(b, '20'), true);
});

test('a committed action never reopens a different panel, but refreshes a reselected matching target', () => {
  const { scope } = harness();
  const a = scope.select('10');
  assert.equal(scope.beginWrite(a, '10'), true);
  const b = scope.select('20');
  assert.equal(scope.finishWrite(a), null);
  assert.equal(scope.beginWrite(b, '20'), true);
  scope.select('10');
  const selectedAgain = scope.select('20');
  assert.equal(scope.finishWrite(b), selectedAgain);
});

test('logout, session renewal and unmount fence pending permissions access', () => {
  const h = harness();
  const old = h.scope.select('10');
  const read = h.scope.beginRead(old);
  assert.equal(h.scope.beginWrite(old, '10'), true);
  h.session(null);
  assert.equal(h.scope.select('10'), null);
  assert.equal(h.scope.acceptsRead(old, read), false);
  h.session(13);
  const next = h.scope.select('10');
  assert.equal(h.scope.beginWrite(old, '10'), false);
  assert.equal(h.scope.finishWrite(old), null);
  assert.equal(h.scope.beginWrite(next, '10'), true);
  h.scope.dispose();
  assert.equal(h.scope.finishWrite(next), null);
});
