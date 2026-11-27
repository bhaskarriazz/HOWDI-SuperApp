import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const { module: { createStaffGrantPanelScope, canInviteStaff, canChangeStaffLifecycle, canChangeStaffGrant } } = await runnerImport('./src/screens/StaffRoles.jsx', {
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

const user = { staff_code: 'STF-AAA', role: 'super_admin' };
const member = { staff_code: 'STF-BBB', role: 'support', organization_id: '42', status: 'active' };
const grant = (action, scope = 'global') => ({ action, scope });

test('staff lifecycle controls require the exact action in scope, the correct status, and a different staff identity', () => {
  const grants = [grant('staff.read'), grant('staff.suspend', 'org:42')];
  assert.equal(canChangeStaffLifecycle(grants, user, member, 'suspend'), true);
  assert.equal(canChangeStaffLifecycle(grants, user, { ...member, organization_id: '43' }, 'suspend'), false);
  assert.equal(canChangeStaffLifecycle(grants, user, { ...member, status: 'invited' }, 'suspend'), false);
  assert.equal(canChangeStaffLifecycle(grants, user, member, 'revoke'), false);
  assert.equal(canChangeStaffLifecycle(grants, user, { ...member, staff_code: user.staff_code }, 'suspend'), false);
  assert.equal(canChangeStaffLifecycle([], user, member, 'suspend'), false);
});

test('Founder lifecycle controls also require the global Founder management grant', () => {
  const founder = { ...member, role: 'founder', organization_id: null };
  const grants = [grant('staff.suspend')];
  assert.equal(canChangeStaffLifecycle(grants, user, founder, 'suspend'), false);
  assert.equal(canChangeStaffLifecycle([...grants, grant('staff.manage.founder', 'org:42')], user, founder, 'suspend'), false);
  assert.equal(canChangeStaffLifecycle([...grants, grant('staff.manage.founder')], user, founder, 'suspend'), true);
});

test('grant edits require a target eligible for changes and global grant authority for global permissions', () => {
  const grants = [grant('staff.grant')];
  assert.equal(canChangeStaffGrant(grants, user, member, '42'), true);
  assert.equal(canChangeStaffGrant(grants, user, member, null), false);
  assert.equal(canChangeStaffGrant([...grants, grant('staff.grant.global')], user, member, null), true);
  assert.equal(canChangeStaffGrant([grant('staff.grant', 'org:43')], user, member, '42'), false);
  assert.equal(canChangeStaffGrant(grants, user, { ...member, status: 'suspended' }, '42'), false);
  assert.equal(canChangeStaffGrant(grants, user, { ...member, staff_code: user.staff_code }, '42'), false);
});

test('invitations require scoped invite and grant authority, with the existing Founder peer exception', () => {
  const orgGrants = [grant('staff.invite', 'org:42'), grant('staff.grant', 'org:42')];
  assert.equal(canInviteStaff(orgGrants, user, 'support', 42), true);
  assert.equal(canInviteStaff(orgGrants, user, 'support', 43), false);
  assert.equal(canInviteStaff(orgGrants, user, 'super_admin', null), false);
  const globalGrants = [grant('staff.invite'), grant('staff.grant')];
  assert.equal(canInviteStaff(globalGrants, user, 'support', null), false);
  assert.equal(canInviteStaff(globalGrants, user, 'super_admin', null), false);
  assert.equal(canInviteStaff([...globalGrants, grant('staff.grant.global')], user, 'super_admin', null), true);
  assert.equal(canInviteStaff([...globalGrants, grant('staff.grant.global')], user, 'founder', null), false);
  assert.equal(canInviteStaff(globalGrants, { ...user, role: 'founder' }, 'founder', null), true);
});
