'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { databaseAllowed, environmentAllowed } = require('../phase3-preview-gate.cjs');

test('sandbox provider remains limited to development/test, disabled-money and disposable databases', () => {
  const env = { NODE_ENV: 'test', MONEY_DISABLED: 'true', HOWDI_PREVIEW_SANDBOX: '1', HOWDI_SANDBOX_CHECKOUT: '1' };
  assert.equal(environmentAllowed(env, 'HOWDI_SANDBOX_CHECKOUT'), true);
  assert.equal(environmentAllowed({ ...env, NODE_ENV: 'production' }, 'HOWDI_SANDBOX_CHECKOUT'), false);
  assert.equal(environmentAllowed({ ...env, MONEY_DISABLED: 'false' }, 'HOWDI_SANDBOX_CHECKOUT'), false);
  assert.equal(databaseAllowed('howdi_disposable_preview'), true);
  assert.equal(databaseAllowed('howdi_b0_preview'), false);
  assert.equal(databaseAllowed('howdi_b0_runtime'), false);
});

test('server wires only the existing guarded provider adapter and leaves HPay gate separate', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /createSandboxPaymentProviders\(/);
  assert.match(source, /HOWDI-SYNTHETIC-TEST-ITEM/);
  const dispatch = source.indexOf('if (/^\\/api\\/v8\\/sandbox\\/checkout');
  const gate = source.indexOf('const v8c = v8CustomerGate.route');
  assert.ok(dispatch > 0 && gate > dispatch, 'sandbox route must be dispatched before the closed v8 gate');
  const sandboxEnd = source.indexOf('// Shop reviews:', dispatch);
  const sandboxDispatch = source.slice(dispatch, sandboxEnd);
  assert.match(sandboxDispatch, /await sandboxPaymentProvidersInst\.initialize\(\)/);
  assert.match(sandboxDispatch, /sandboxPaymentProvidersInst\.handle\(req, res, url\)/);
  assert.match(sandboxDispatch, /sandboxPaymentProvidersInst\.capabilities\(\)/);
  assert.doesNotMatch(sandboxDispatch, /process\.env\.[A-Z0-9_]+\s*=/);
});

test('provider SQL is an unapplied disposable-only proposal with restricted order and refund grants', () => {
  const sql=fs.readFileSync(path.join(__dirname,'..','sql','phase3-sandbox-payment-providers.sql'),'utf8');
  assert.match(sql,/current_database\(\) IN \('howdi_b0_preview','howdi_b0_runtime'\)/);
  assert.match(sql,/current_user IS DISTINCT FROM 'howdi_b0_dba'/);
  assert.match(sql,/has_column_privilege\(current_user,'public\.users','is_active','SELECT'\)/);
  assert.match(sql,/howdi-sandbox-provider-orders-v3-rls/);
  assert.match(sql,/howdi-sandbox-provider-refunds-v2-rls/);
  assert.match(sql,/provider_payment_id VARCHAR\(100\)/);
  assert.match(sql,/GRANT UPDATE \(state,provider_order_id,payment_session_id,provider_payment_id,last_verified_at,updated_at\)/);
  assert.match(sql,/GRANT UPDATE \(state,provider_refund_id,last_verified_at,updated_at\)/);
  assert.doesNotMatch(sql,/GRANT\s+DELETE|GRANT\s+ALL/i);
  assert.match(sql,/REVOKE ALL ON[\s\S]*FROM PUBLIC, howdi_b0_runtime/);
  for(const table of ['howdi_sandbox_provider_orders','howdi_sandbox_provider_events',
    'howdi_sandbox_provider_refunds','howdi_sandbox_provider_refund_events']) {
    assert.match(sql,new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`));
    assert.match(sql,new RegExp(`ALTER TABLE public\\.${table} FORCE ROW LEVEL SECURITY`));
  }
  assert.match(sql,/howdi_sandbox_payment_authorize_actor_context\(\)/);
  assert.match(sql,/howdi_sandbox_payment_authorize_webhook_context\(\)/);
  assert.match(sql,/howdi-sandbox-payment-context-nonces-v1/);
  assert.match(sql,/pg_has_role\('howdi_b0_runtime',current_user,'MEMBER'\)/);
  assert.match(sql,/transaction_id=txid_current\(\) AND n\.backend_pid=pg_backend_pid\(\)/);
  assert.match(sql,/user_id BIGINT NOT NULL REFERENCES public\.users\(id\)[\s\S]*FOREIGN KEY\(order_code,user_id\)/);
  assert.match(sql,/FOREIGN KEY\(refund_code,user_id\) REFERENCES public\.howdi_sandbox_provider_refunds\(code,user_id\)/);
  assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.howdi_sandbox_payment_authorize_actor_context\(\) TO howdi_b0_runtime/);
  assert.match(sql,/REVOKE ALL ON FUNCTION public\.howdi_sandbox_payment_cleanup_context_nonces\(\) FROM PUBLIC, howdi_b0_runtime/);
  assert.doesNotMatch(sql,/GRANT\s+SELECT[^;]*actor_keys|GRANT\s+SELECT[^;]*context_nonces/i);
});
