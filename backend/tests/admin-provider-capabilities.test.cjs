'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAdminServices } = require('../admin-services.cjs');
const { classify } = require('../admin-route-policy.cjs');

const staff = { auth_method: 'staff', username: 'synthetic-ops' };
const rows = [{ provider_key: 'shiprocket', provider_name: 'Shiprocket', provider_type: 'third_party',
  is_enabled: true, is_operational: true, supports_pickup: true, supports_tracking: true,
  supports_cod: true, supports_reverse: false, active_zone_count: 8, total_zone_count: 10,
  configuration: { api_key: 'do-not-return' }, notes: 'private notes' }];

function makeHarness({ available = true, rows: resultRows = rows } = {}) {
  const queries = [];
  const audits = [];
  let response;
  const api = createAdminServices({
    pool: { query: async (sql, values) => {
      queries.push({ sql: String(sql), values });
      if (String(sql).includes("to_regclass('public.logistics_providers')")) return { rows: [{ providers: available, zones: available }] };
      return { rows: resultRows };
    } },
    sendJSON: (_res, status, body) => { response = { status, body }; },
    getBody: async () => ({}), audit: async (_req, _session, action, metadata) => audits.push({ action, metadata }),
    actorOf: () => 'synthetic-ops', authz: {},
  });
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { response = { status: this.code, body }; return this; } };
  return { api, queries, audits, response: () => response, request: (method, pathname) => api.handle({ method, url: pathname }, res, pathname, staff) };
}

test('Admin provider registry exposes only a sanitized capability projection', async () => {
  const h = makeHarness();
  await h.request('GET', '/api/admin/logistics/providers');
  assert.equal(h.response().status, 200);
  assert.deepEqual(h.response().body.providers[0], {
    provider_key: 'shiprocket', provider_name: 'Shiprocket', provider_type: 'third_party',
    enabled_record: true, operational_record: true,
    capabilities: { pickup: true, tracking: true, cash_on_delivery: true, reverse_delivery: false },
    active_service_zone_count: 8, total_service_zone_count: 10, runtime_verified: false,
  });
  assert.doesNotMatch(JSON.stringify(h.response().body), /do-not-return|private notes|configuration|notes/);
  assert.deepEqual(h.audits, [{ action: 'ADMIN_PROVIDER_CAPABILITIES_READ', metadata: { provider_count: 1 } }]);
});

test('missing provider schema fails closed and provider mutations remain disabled without touching the database', async () => {
  const missing = makeHarness({ available: false });
  await missing.request('GET', '/api/admin/logistics/providers');
  assert.equal(missing.response().status, 503);
  assert.equal(missing.response().body.code, 'PROVIDER_REGISTRY_UNAVAILABLE');

  const write = makeHarness();
  await write.request('PATCH', '/api/admin/logistics/providers/shiprocket');
  assert.equal(write.response().status, 503);
  assert.equal(write.response().body.code, 'PLATFORM_CONTROL_CHANGE_UNAVAILABLE');
  assert.equal(write.queries.length, 0);
});

test('provider routes require platform configuration grants and reuse the earlier safe interceptor', () => {
  for (const [method, action] of [['GET', 'platform.config.read'], ['PATCH', 'platform.config.write']]) {
    const route = classify(method, '/api/admin/logistics/providers/shiprocket');
    assert.equal(route.action, action);
    assert.equal(route.staffOnly, true);
    assert.equal(route.platformOnly, true);
  }
  const server = fs.readFileSync(path.resolve(__dirname, '../server.js'), 'utf8');
  const interceptor = server.indexOf('adminServicesInst.handle(req, res, pathname, req.adminSession)');
  const legacy = server.indexOf('if(req.method==="GET" && pathname==="/api/admin/logistics/providers")');
  assert.ok(interceptor >= 0 && legacy > interceptor);
});

test('Provider Capabilities screen is read-only and distinguishes stored records from runtime verification', () => {
  const screen = fs.readFileSync(path.resolve(__dirname, '../../apps/admin/src/screens/ProviderCapabilities.jsx'), 'utf8');
  const more = fs.readFileSync(path.resolve(__dirname, '../../apps/admin/src/screens/MoreAdmin.jsx'), 'utf8');
  assert.match(more, /\["provider-capabilities", "Provider capabilities", "ADM-016"\]/);
  assert.match(screen, /\/api\/admin\/logistics\/providers/);
  assert.match(screen, /runtime_verified !== false/);
  assert.match(screen, /Credentials, configuration JSON and free-text notes are not returned/);
  assert.match(screen, /Not tested/);
  assert.doesNotMatch(screen, /method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
});
