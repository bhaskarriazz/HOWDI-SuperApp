'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('legacy Vendor and Worker queues are bounded, filterable, counted and reference-safe', () => {
  const src = read('server.js');
  assert.match(src, /parseQueueQuery\(url\.searchParams/);
  assert.ok(src.includes('LIMIT $${args.length-1} OFFSET $${args.length}'));
  assert.ok(src.includes('applications:q.rows.map(workerApplicationReferenceRow)'));
  assert.ok(src.includes('applications:q.rows.map(vendorApplicationReferenceRow)'));
  assert.ok(src.includes('review_history:reviews.rows'));
  assert.ok(src.includes('review_note=$4'));
  assert.equal((src.match(/ROLE_CATALOG_UNAVAILABLE/g) || []).length >= 2, true);
});

test('V8 Worker queue returns all matching statuses, applicant-safe reason and bounded pagination', () => {
  const src = read('works-v8-onboarding.cjs');
  assert.match(src, /statusCounts\(counts, STATUS\)/);
  assert.match(src, /pagination\(q, total\)/);
  assert.match(src, /review_reason: d\.note/);
  assert.match(src, /role_grant_status: d\.role_grant_status/);
  assert.match(src, /SELECT COUNT\(\*\)::int AS n/);
  assert.match(src, /a\.application_code,a\.full_name,a\.city,a\.claimed_skill/);
});

test('Rider queue is a separate read-only query path and keeps existing event history', () => {
  const src = read('rides-v8.cjs');
  assert.match(src, /readOnlyAdminQueue = p === '\/api\/admin\/v8\/rides\/applications'/);
  assert.match(src, /if \(!readOnlyAdminQueue\) await reconcile\(db\)/);
  assert.match(src, /howdi_ride_events WHERE ref=\$1 AND action IN/);
  assert.match(src, /statusCounts\(counts, \['draft', 'submitted', 'info_requested'/);
});

test('Organisation and School review queue adds search, kind, counts and cursor-safe sorting using existing records', () => {
  const src = read(path.join('org', 'org-admin-api-v1.cjs'));
  assert.match(src, /howdi_org_tenants t WHERE \$\{filterSql\} GROUP BY t\.status/);
  assert.match(src, /t\.public_code ILIKE \$1 OR t\.display_name ILIKE \$1/);
  assert.match(src, /lower\(t\.kind\)=\$2/);
  assert.match(src, /cursorOrder !== order/);
  assert.match(src, /history: out\.history\.map/);
  assert.match(src, /howdi_org_authority_evidence/);
});

test('global Rides application data requires named staff and platform-scoped grants', () => {
  const { classify } = require('../admin-route-policy.cjs');
  for (const path of ['/api/admin/v8/rides/applications', '/api/admin/v8/rides/applications/RA-ABCDEF123456/documents', '/api/admin/vendors/applications']) {
    const result = classify('GET', path);
    assert.equal(result.kind, 'action');
    assert.equal(result.staffOnly, true);
    assert.equal(result.platformOnly, true);
  }
});
