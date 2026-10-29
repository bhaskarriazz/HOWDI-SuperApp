// ADM-UI-S22-01: the Admin "Staff admin roles" screen must confer permissions explicitly (S2.2) — never from a role label.
// Source-level checks of apps/admin/src/screens/StaffRoles.jsx and the read-only catalogue route in backend/admin-staff.cjs.
// The database-backed behaviour of the catalogue route is covered by backend/tests/adm-staff-pg; the rendered screen by the browser journey.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'apps', 'admin', 'src', 'screens', 'StaffRoles.jsx'), 'utf8');
const api = fs.readFileSync(path.join(__dirname, '..', 'admin-staff.cjs'), 'utf8');

test('UI 1: the invite sends an explicit grants list, each with an explicit scope', () => {
  assert.match(ui, /grants: picked\.map\(\(a\) => \(\{ action: a, organization_id: isGlobalRole \? null : Number\(f\.organization_id\) \}\)\)/);
  assert.match(ui, /disabled=\{act\.busy \|\| !f\.email\.trim\(\) \|\| !f\.display_name\.trim\(\) \|\| !picked\.length\}/, 'no invite without at least one chosen permission');
});

test('UI 2: only permissions the signed-in person holds in that scope are offered; the role is a reference set, not a grant', () => {
  assert.match(ui, /mine\.some\(\(g\) => g\.action === def\.action && g\.scope === "global"\)/, 'global roles: held globally');
  assert.match(ui, /mine\.some\(\(g\) => g\.action === def\.action && \(g\.scope === "global" \|\| g\.scope === `org:\$\{org\}`\)\)/, 'organisation roles: held for that organisation or globally');
  assert.match(ui, /if \(def\.global_only\) continue;/, 'platform-only actions are never offered at organisation scope');
  assert.match(ui, /if \(def\.money && !catalogue\.money_enabled\) continue;/, 'money actions are not offered while money is disabled');
  assert.match(ui, /export const MAX_GRANTS = 40;/);
  assert.match(ui, /\.slice\(0, MAX_GRANTS\)/, 'the reference selection respects the per-request cap');
  assert.doesNotMatch(ui, /applyTemplate|template_grants|auto_grant/, 'no automatic template application anywhere in the screen');
});

test('UI 2b: nothing is pre-ticked; the reference set is applied only when the person presses its button', () => {
  assert.match(ui, /const \[picked, setPicked\] = useState\(\[\]\);/, 'the chosen list starts empty');
  assert.match(ui, /useEffect\(\(\) => \{ setPicked\(\[\]\); \}, \[f\.role, f\.organization_id\]\);/, 'a role or organisation change empties it again');
  assert.doesNotMatch(ui, /if \(!touched\) setPicked\(referenceSelection/, 'no default reference pre-selection');
  const uses = ui.split('setPicked(referenceSelection(').length - 1;
  assert.equal(uses, 1, 'the reference set is applied in exactly one place');
  const i = ui.indexOf('setPicked(referenceSelection(');
  const before = ui.slice(Math.max(0, i - 400), i);
  assert.ok(before.includes('data-testid="st-tick-reference"') && /onClick=\{\(\) => $/.test(before), 'and that place is the button the person presses');
  assert.match(ui, /A role is a label and a reference set only; nothing is granted by it\./, 'the screen says so in plain words');
});

test('UI 3: an existing person gets permissions one at a time through the grants route, from what the actor holds', () => {
  assert.match(ui, /act\.run\(`\/api\/admin\/staff\/\$\{s\.id\}\/grants`, \{ method: "POST", body \}/);
  assert.match(ui, /candidateGrants\(\{ catalogue, mine, role: person\.role, organizationId: person\.organization_id \}\)/);
});

test('API 1: the catalogue route is read-only, staff-only and needs staff.read; it describes reference sets without granting anything', () => {
  const i = api.indexOf('if (m === "GET" && pathname === "/api/admin/authz/catalogue")'); assert.ok(i > 0, 'route present and GET only');
  const body = api.slice(i, api.indexOf('pathname === "/api/admin/authz/check"', i));
  assert.match(body, /session\.auth_method !== "staff"/, 'shared sessions refused');
  assert.match(body, /need\(req, res, session, "staff\.read", null\)/, 'needs staff.read');
  assert.match(body, /reference_actions: TEMPLATES\[r\]\.actions\.slice\(\)/);
  assert.match(body, /max_grants_per_invite: 40/);
  assert.doesNotMatch(body, /INSERT|UPDATE|DELETE/, 'the route writes nothing');
});
