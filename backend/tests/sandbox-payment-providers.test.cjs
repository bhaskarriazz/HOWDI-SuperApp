'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandboxPaymentProviders, API_VERSION, stableUuid } = require('../sandbox-payment-providers.cjs');

const ENV = {
  NODE_ENV: 'test', MONEY_DISABLED: 'true', HOWDI_PREVIEW_SANDBOX: '1', HOWDI_SANDBOX_CHECKOUT: '1',
  HOWDI_SANDBOX_RAZORPAY_TEST: '1', HOWDI_RAZORPAY_TEST_KEY_ID: 'rzp_test_12345678',
  HOWDI_RAZORPAY_TEST_KEY_SECRET: 'test-secret-never-logged',
  HOWDI_RAZORPAY_TEST_WEBHOOK_SECRET: 'test-webhook-never-logged',
  HOWDI_SANDBOX_CASHFREE: '1', HOWDI_CASHFREE_SANDBOX_CLIENT_ID: 'test-cashfree-client',
  HOWDI_CASHFREE_SANDBOX_CLIENT_SECRET: 'test-cashfree-secret-never-logged',
  HOWDI_CASHFREE_SANDBOX_WEBHOOK_SECRET: 'test-cashfree-webhook-never-logged',
  HOWDI_CASHFREE_SANDBOX_TEST_PHONE: '9999999999',
  HOWDI_SANDBOX_DB_ACTOR_HMAC_SECRET: 'a'.repeat(64),
  HOWDI_SANDBOX_DB_ACTOR_KEY_ID: 'sandbox-v1',
};
const catalogue = [{ sku: 'TEST-TOTE', name: 'Synthetic tote', unit_paise: 45000 }];
const request = (key = 'synthetic-order-key-0001', paymentMethod = 'razorpay_test') => ({
  method: 'POST', headers: { 'idempotency-key': key },
  body: { synthetic_preview: true, payment_method: paymentMethod, items: [{ sku: 'TEST-TOTE', quantity: 1 }] },
});

function fixture(fetchImpl) {
  let order = null;
  const refunds = [];
  let calls = 0;
  let sends = 0;
  let readinessSql = '';
  const query = async (sql, values = []) => {
    if (sql === 'SELECT current_database() AS name') return { rows: [{ name: 'howdi_disposable_preview' }] };
    if (sql.includes("obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_orders'")) { readinessSql = sql; return { rows: [{ ready: true }] }; }
    if (sql.includes('FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2')) {
      return { rows: order && order.code === values[0] && order.user_id === values[1] ? [order] : [] };
    }
    if (sql.includes('FROM public.howdi_sandbox_provider_orders') && sql.includes('provider=$1 AND provider_order_id=$2')) {
      return { rows: order && order.provider === values[0] && order.provider_order_id === values[1] ? [order] : [] };
    }
    if (sql.startsWith('UPDATE public.howdi_sandbox_provider_orders SET state=')) {
      if (order && order.code === values[0] && order.state === 'creating') {
        order = { ...order, state: values[1], provider_order_id: values[2] || order.provider_order_id,
          payment_session_id: values[3] || order.payment_session_id };
      }
      return { rows: [], rowCount: order?.code === values[0] ? 1 : 0 };
    }
    if (sql.startsWith('UPDATE public.howdi_sandbox_provider_orders SET')) {
      if (order && order.code === values[0] && order.user_id === values[3] && order.state === 'creating') {
        order = { ...order, provider_order_id: values[1], payment_session_id: values[2], state: 'pending' };
        return { rows: [order] };
      }
      return { rows: [] };
    }
    throw new Error('Unexpected pool query in isolated test fixture');
  };
  const client = { query: async (sql, values = []) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
    if (sql.includes('howdi_sandbox_payment_authorize_')) return { rows: [{ authorized: true }] };
    if (sql.includes("set_config('howdi.payment_actor_user_id'") || sql.includes("set_config('howdi.payment_webhook_provider'")) return { rows: [] };
    if (sql.includes('FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2')) {
      return { rows: order && order.code === values[0] && order.user_id === values[1] ? [order] : [] };
    }
    if (sql.includes('FROM public.howdi_sandbox_provider_orders') && sql.includes('provider=$1 AND provider_order_id=$2')) {
      return { rows: order && order.provider === values[0] && order.provider_order_id === values[1] ? [order] : [] };
    }
    if (sql.includes('FROM public.howdi_sandbox_provider_refunds') &&
        sql.includes('WHERE code=$1 AND order_code=$2 AND user_id=$3')) {
      return { rows: refunds.filter(x => x.code === values[0] && x.order_code === values[1] && x.user_id === values[2]).slice(0, 1) };
    }
    if (sql.includes('FROM public.howdi_sandbox_provider_refunds') && sql.includes('WHERE order_code=$1 AND user_id=$2')) {
      return { rows: refunds.filter(x => x.order_code === values[0] && x.user_id === values[1]) };
    }
    if (sql.includes('FROM public.howdi_sandbox_provider_orders WHERE user_id=$1 AND request_key=$2')) {
      return { rows: order && order.user_id === values[0] && order.request_key === values[1] ? [order] : [] };
    }
    if (sql.includes('count(*)::int AS count')) return { rows: [{ count: 0 }] };
    if (sql.includes('SELECT id FROM public.users')) return { rows: [{ id: values[0] }] };
    if (sql.includes('FROM public.howdi_sandbox_provider_orders') && sql.includes('FOR UPDATE')) {
      return { rows: order && order.code === values[0] && order.user_id === values[1] ? [order] : [] };
    }
    if (sql.startsWith('INSERT INTO public.howdi_sandbox_provider_events')) return { rows: [{ event_id: values[1] }] };
    if (sql.startsWith('UPDATE public.howdi_sandbox_provider_orders SET\n        state=CASE')) {
      if (order && order.code === values[0]) {
        order = { ...order, state: order.state === 'paid' ? 'paid' : values[1],
          payment_session_id: values[3] || order.payment_session_id,
          provider_payment_id: values[4] || order.provider_payment_id };
        return { rows: [order] };
      }
    }
    if (sql.startsWith('INSERT INTO public.howdi_sandbox_provider_orders')) {
      order = { code: values[0], user_id: values[1], request_key: values[2], request_hash: values[3],
        provider: values[4], items: JSON.parse(values[5]), total_paise: values[6], currency: 'INR',
        state: 'creating', provider_order_id: values[7] || null, payment_session_id: null,
        created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 900000).toISOString() };
      return { rows: [order] };
    }
    if (sql.startsWith('UPDATE public.howdi_sandbox_provider_orders SET\n        provider_order_id=')) {
      if (order && order.code === values[0] && order.user_id === values[3] && order.state === 'creating') {
        order = { ...order, provider_order_id: values[1], payment_session_id: values[2], state: 'pending' };
        return { rows: [order] };
      }
      return { rows: [] };
    }
    if (sql.startsWith('UPDATE public.howdi_sandbox_provider_orders SET state=')) {
      if (order && order.code === values[0] && order.state === 'creating') {
        order = { ...order, state: values[1], provider_order_id: values[2] || order.provider_order_id,
          payment_session_id: values[3] || order.payment_session_id };
      }
      return { rows: [] };
    }
    throw new Error('Unexpected transaction query in isolated test fixture');
  }, release() {} };
  const pool = { query, connect: async () => client };
  const service = createSandboxPaymentProviders({ pool, catalogue, env: { ...ENV }, fetchImpl,
    getSessionUserFromRequest: async () => ({ id: 77, is_active: true, account_status: 'ACTIVE' }),
    getBody: async req => req.body,
    sendJSON: (res, status, payload) => { sends += 1; res.status = status; res.payload = payload; },
  });
  return { service, get order() { return order; }, get calls() { return calls; }, get sends() { return sends; }, get readinessSql() { return readinessSql; }, countCall() { calls += 1; } };
}

function refundFixture(fetchImpl, provider='razorpay_test') {
  const order = { code:'SCP-'+'A'.repeat(24), user_id:77, provider,
    provider_order_id:provider === 'cashfree_sandbox' ? 'SCP-'+'A'.repeat(24) : 'order_test123',
    provider_payment_id:provider === 'cashfree_sandbox' ? '12345678' : 'pay_test123',
    state:'paid',total_paise:45000,currency:'INR',items:[],payment_session_id:'sandbox-session-1234567890' };
  const refunds=[];
  const poolQuery=async(sql,values=[])=>{
    if(sql==='SELECT current_database() AS name') return {rows:[{name:'howdi_disposable_preview'}]};
    if(sql.includes("obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_orders'")) return {rows:[{ready:true}]};
    if(sql.includes('FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2'))
      return {rows:order.code===values[0]&&order.user_id===values[1]?[order]:[]};
    if(sql.includes('FROM public.howdi_sandbox_provider_refunds')&&sql.includes('WHERE code=$1 AND order_code=$2 AND user_id=$3'))
      return {rows:refunds.filter(x=>x.code===values[0]&&x.order_code===values[1]&&x.user_id===values[2]).slice(0,1)};
    if(sql.includes('FROM public.howdi_sandbox_provider_refunds')&&sql.includes('WHERE order_code=$1 AND user_id=$2'))
      return {rows:refunds.filter(x=>x.order_code===values[0]&&x.user_id===values[1])};
    throw new Error('Unexpected refund fixture pool query');
  };
  const client={query:async(sql,values=[])=>{
    if(sql==='BEGIN'||sql==='COMMIT'||sql==='ROLLBACK'||sql.startsWith('SELECT pg_advisory_xact_lock')) return {rows:[]};
    if(sql.includes('howdi_sandbox_payment_authorize_')) return {rows:[{authorized:true}]};
    if(sql.includes("set_config('howdi.payment_actor_user_id'") || sql.includes("set_config('howdi.payment_webhook_provider'")) return {rows:[]};
    if(sql.includes('FROM public.howdi_sandbox_provider_orders WHERE code=$1 AND user_id=$2'))
      return {rows:order.code===values[0]&&order.user_id===values[1]?[order]:[]};
    if(sql.includes('FROM public.howdi_sandbox_provider_orders')&&sql.includes('FOR UPDATE'))
      return {rows:order.code===values[0]&&order.user_id===values[1]?[order]:[]};
    if(sql.includes('FROM public.howdi_sandbox_provider_refunds')&&sql.includes('WHERE code=$1 AND user_id=$2'))
      return {rows:refunds.filter(x=>x.code===values[0]&&x.user_id===values[1]).slice(0,1)};
    if(sql.includes('FROM public.howdi_sandbox_provider_refunds')&&sql.includes('WHERE user_id=$1 AND request_key=$2'))
      return {rows:refunds.filter(x=>x.user_id===values[0]&&x.request_key===values[1]).slice(0,1)};
    if(sql.includes('FROM public.howdi_sandbox_provider_refunds')&&sql.includes('WHERE code=$1 AND order_code=$2 AND user_id=$3'))
      return {rows:refunds.filter(x=>x.code===values[0]&&x.order_code===values[1]&&x.user_id===values[2]).slice(0,1)};
    if(sql.includes('sum(amount_paise)')) return {rows:[{amount:refunds.filter(x=>['creating','pending','succeeded','uncertain'].includes(x.state))
      .reduce((n,x)=>n+Number(x.amount_paise),0)}]};
    if(sql.startsWith('INSERT INTO public.howdi_sandbox_provider_refunds')) {
      const row={code:values[0],user_id:values[1],order_code:values[2],request_key:values[3],request_hash:values[4],
        provider:values[5],provider_payment_id:values[6],provider_refund_id:values[7],amount_paise:values[8],
        currency:values[9],state:'creating',created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
      refunds.push(row); return {rows:[row]};
    }
    if(sql.includes('FROM public.howdi_sandbox_provider_refunds')&&sql.includes('WHERE code=$1 AND user_id=$2'))
      return {rows:refunds.filter(x=>x.code===values[0]&&x.user_id===values[1]).slice(0,1)};
    if(sql.startsWith('INSERT INTO public.howdi_sandbox_provider_refund_events')) return {rows:[{event_id:values[1]}]};
    if(sql.startsWith('UPDATE public.howdi_sandbox_provider_refunds SET')) {
      const row=refunds.find(x=>x.code===values[0]&&x.user_id===values[3]);
      if(!row) return {rows:[]};
      if(row.state!=='succeeded') row.state=row.state==='failed'&&values[1]==='pending'?'failed':values[1];
      row.provider_refund_id=values[2]||row.provider_refund_id; row.updated_at=new Date().toISOString();
      return {rows:[row]};
    }
    throw new Error('Unexpected refund fixture transaction query: '+sql);
  },release(){}};
  const pool={query:poolQuery,connect:async()=>client};
  const service=createSandboxPaymentProviders({pool,catalogue,env:{...ENV},fetchImpl,
    getSessionUserFromRequest:async()=>({id:77,is_active:true,account_status:'ACTIVE'}),
    getBody:async req=>req.body,sendJSON:(res,status,payload)=>{res.status=status;res.payload=payload;}});
  return {service,order,refunds};
}

test('Razorpay sandbox creation uses server pricing and omits all customer PII', async () => {
  let sent;
  const f = fixture(async (url, options) => {
    sent = { url, options };
    return Response.json({ id: 'order_test123', amount: 45000, currency: 'INR', receipt: JSON.parse(options.body).receipt });
  });
  assert.equal(await f.service.initialize(), true);
  let headerWrites = 0;
  const res = { setHeader() { headerWrites += 1; } };
  assert.equal(await f.service.handle(request(), res, new URL('http://local/api/v8/sandbox/checkout/provider-orders')), true);
  assert.equal(f.sends, 1, 'matched provider route sends exactly one response');
  assert.equal(headerWrites, 1, 'matched provider route sets cache policy exactly once');
  assert.match(f.readinessSql, /has_column_privilege\(current_user,'public\.howdi_sandbox_provider_orders','state','UPDATE'\)/);
  assert.match(f.readinessSql, /has_column_privilege\(current_user,'public\.howdi_sandbox_provider_orders','updated_at','UPDATE'\)/);
  assert.match(f.readinessSql, /to_regprocedure\('public\.howdi_sandbox_payment_authorize_actor_context\(\)'\)[\s\S]*?has_function_privilege\(current_user,/);
  assert.match(f.readinessSql, /to_regprocedure\('public\.howdi_sandbox_payment_authorize_webhook_context\(\)'\)[\s\S]*?has_function_privilege\(current_user,/);
  assert.doesNotMatch(f.readinessSql, /has_table_privilege\(current_user,'public\.howdi_sandbox_provider_orders','UPDATE'\)/);
  assert.equal(res.status, 201, JSON.stringify(res.payload));
  assert.equal(res.payload.order.total_paise, 45000);
  assert.equal(res.payload.order.sandbox, true);
  assert.equal(res.payload.order.real_money, false);
  assert.match(sent.url, /^https:\/\/api\.razorpay\.com\/v1\/orders$/);
  assert.doesNotMatch(sent.options.body, /email|phone|password|test-secret-never-logged/i);
  assert.match(sent.options.headers.authorization, /^Basic /);
});

test('unmatched provider route is not claimed or answered by the provider adapter', async () => {
  const f = fixture(async () => { throw new Error('should not call provider'); });
  const res = { setHeader() { throw new Error('unmatched route must not set headers'); } };
  assert.equal(await f.service.handle({ method: 'GET' }, res, new URL('http://local/api/other')), false);
  assert.equal(f.sends, 0);
});

test('provider route respects the parent no-store header without setting it a second time', async () => {
  const f = fixture(async (_url, options) => Response.json({ id: 'order_test123', amount: 45000, currency: 'INR', receipt: JSON.parse(options.body).receipt }));
  await f.service.initialize();
  let headerWrites = 0;
  const res = { getHeader: () => 'no-store', setHeader() { headerWrites += 1; } };
  assert.equal(await f.service.handle(request(), res, new URL('http://local/api/v8/sandbox/checkout/provider-orders')), true);
  assert.equal(headerWrites, 0);
  assert.equal(f.sends, 1);
});

test('unknown provider outcome is marked uncertain and blocks a second provider call', async () => {
  const f = fixture(async () => { f.countCall(); throw new Error('simulated timeout'); });
  assert.equal(await f.service.initialize(), true);
  const first = { setHeader() {} };
  await f.service.handle(request(), first, new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(first.status, 503);
  assert.equal(first.payload.code, 'PROVIDER_OUTCOME_UNCERTAIN');
  assert.equal(f.order.state, 'uncertain');
  const second = { setHeader() {} };
  await f.service.handle(request(), second, new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(second.status, 409);
  assert.equal(second.payload.code, 'PROVIDER_RECONCILIATION_REQUIRED');
  assert.equal(f.calls, 1);
  assert.equal(second.payload.order, undefined);
});

test('provider-wrapper HTTP conflict remains uncertain and is never resent automatically', async () => {
  const f = fixture(async () => {
    f.countCall();
    return Response.json({ code: 'order_already_exists' }, { status: 409 });
  });
  await f.service.initialize();
  const first = { setHeader() {} };
  await f.service.handle(request('provider-wrapper-conflict-0001'), first,
    new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(first.status, 503);
  assert.equal(first.payload.code, 'PROVIDER_OUTCOME_UNCERTAIN');
  assert.equal(f.order.state, 'uncertain');
  const retry = { setHeader() {} };
  await f.service.handle(request('provider-wrapper-conflict-0001'), retry,
    new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(retry.status, 409);
  assert.equal(retry.payload.code, 'PROVIDER_RECONCILIATION_REQUIRED');
  assert.equal(f.calls, 1);
});

test('Cashfree uses the current API version, stable UUID idempotency and server expiry', async () => {
  let sent;
  const f = fixture(async (url, options) => {
    sent = { url, options };
    const input = JSON.parse(options.body);
    return Response.json({ order_id: input.order_id, payment_session_id: 'cashfree-session-1234567890' });
  });
  await f.service.initialize();
  const res = { setHeader() {} };
  await f.service.handle(request('synthetic-cashfree-key-0001', 'cashfree_sandbox'), res,
    new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(res.status, 201);
  assert.equal(API_VERSION, '2026-01-01');
  assert.equal(sent.url, 'https://sandbox.cashfree.com/pg/orders');
  assert.equal(sent.options.headers['x-api-version'], '2026-01-01');
  assert.match(sent.options.headers['x-idempotency-key'], /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(stableUuid('same-operation'), stableUuid('same-operation'));
  assert.notEqual(stableUuid('same-operation'), stableUuid('other-operation'));
  const payload = JSON.parse(sent.options.body);
  assert.equal(payload.order_amount, 450);
  assert.equal(payload.customer_details.customer_phone, '9999999999');
  assert.match(payload.order_expiry_time, /^\d{4}-\d\d-\d\dT/);
  assert.equal(f.order.state, 'pending');
  assert.doesNotMatch(sent.options.body, /test-cashfree-secret-never-logged|@/);
});

test('Cashfree uncertain order creation is reconciled by GET and never re-created', async () => {
  let creates = 0;
  const f = fixture(async (url, options) => {
    if (options.method === 'POST') { creates++; throw new Error('simulated network timeout'); }
    if (url.endsWith('/payments')) return Response.json([]);
    return Response.json({ order_id: f.order.code, payment_session_id: 'recovered-session-123456',
      order_amount: 450, order_currency: 'INR', order_status: 'ACTIVE' });
  });
  await f.service.initialize();
  const first = { setHeader() {} };
  await f.service.handle(request('cashfree-uncertain-key-0001', 'cashfree_sandbox'), first,
    new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(first.status, 503);
  assert.equal(f.order.state, 'uncertain');
  const verify = { method:'POST',headers:{},body:{} };
  const second = { setHeader() {} };
  await f.service.handle(verify,second,
    new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/verify`));
  assert.equal(second.status,200,JSON.stringify(second.payload));
  assert.equal(second.payload.order.state,'pending');
  assert.equal(second.payload.order.payment_session_id,'recovered-session-123456');
  assert.equal(creates,1);
});

test('Cashfree does not mark a paid order when successful payment amount differs', async () => {
  const f = fixture(async (url, options) => {
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      return Response.json({ order_id:body.order_id,payment_session_id:'cashfree-session-1234567890' });
    }
    if (url.endsWith('/payments')) return Response.json([{ cf_payment_id:'123',order_id:f.order.code,
      payment_status:'SUCCESS',order_amount:450,order_currency:'INR',payment_amount:449,payment_currency:'INR' }]);
    return Response.json({ order_id:f.order.code,payment_session_id:'cashfree-session-1234567890',
      order_amount:450,order_currency:'INR',order_status:'PAID' });
  });
  await f.service.initialize();
  const created = { setHeader() {} };
  await f.service.handle(request('cashfree-paid-check-key-0001','cashfree_sandbox'),created,
    new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  const verify = { method:'POST',headers:{},body:{} };
  const result = { setHeader() {} };
  await f.service.handle(verify,result,
    new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/verify`));
  assert.equal(result.status,409,JSON.stringify(result.payload));
  assert.equal(result.payload.code,'PAYMENT_ORDER_MISMATCH');
  assert.equal(f.order.state,'pending');
  assert.equal(f.order.provider_payment_id,undefined);
});

test('Cashfree termination request stays uncertain until provider confirms terminal state', async () => {
  let providerStatus='TERMINATION_REQUESTED';
  const f=fixture(async(url,options)=>{
    if(options.method==='POST') {
      const body=JSON.parse(options.body);
      return Response.json({order_id:body.order_id,payment_session_id:'cashfree-session-1234567890'});
    }
    if(url.endsWith('/payments')) return Response.json([]);
    return Response.json({order_id:f.order.code,payment_session_id:'cashfree-session-1234567890',
      order_amount:450,order_currency:'INR',order_status:providerStatus});
  });
  await f.service.initialize();
  const created={setHeader(){}};
  await f.service.handle(request('cashfree-termination-key-0001','cashfree_sandbox'),created,
    new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  const verify={method:'POST',headers:{},body:{}};
  const unresolved={setHeader(){}};
  await f.service.handle(verify,unresolved,
    new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/verify`));
  assert.equal(unresolved.status,200,JSON.stringify(unresolved.payload));
  assert.equal(unresolved.payload.order.state,'uncertain');
  assert.equal(unresolved.payload.order.checkout,undefined);
  providerStatus='TERMINATED';
  const terminal={setHeader(){}};
  await f.service.handle(verify,terminal,
    new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/verify`));
  assert.equal(terminal.status,200,JSON.stringify(terminal.payload));
  assert.equal(terminal.payload.order.state,'cancelled');
});

test('Cashfree webhook signature is checked over timestamp plus original raw bytes', async () => {
  const { Readable } = require('node:stream');
  const crypto = require('node:crypto');
  let raw;
  const f = fixture(async (url,options) => {
    if (url.endsWith('/payments')) return Response.json([]);
    return Response.json({ order_id:f.order.code,payment_session_id:'cashfree-session-1234567890',
      order_amount:450,order_currency:'INR',order_status:'ACTIVE' });
  });
  await f.service.initialize();
  const create = { setHeader() {} };
  await f.service.handle(request('cashfree-webhook-order-key-0001','cashfree_sandbox'),create,
    new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  raw = Buffer.from(`{ "data" : { "order" : { "order_id" : "${f.order.code}" } } }\n`, 'utf8');
  const timestamp = '1795680000';
  const signature = crypto.createHmac('sha256',ENV.HOWDI_CASHFREE_SANDBOX_WEBHOOK_SECRET)
    .update(Buffer.concat([Buffer.from(timestamp,'utf8'),raw])).digest('base64');
  const req = Readable.from([raw]);
  req.method='POST';
  req.headers={'x-webhook-timestamp':timestamp,'x-webhook-signature':signature};
  const res = { setHeader() {} };
  await f.service.handle(req,res,new URL('http://local/api/v8/sandbox/checkout/providers/cashfree/webhook'));
  assert.equal(res.status,200,JSON.stringify(res.payload));
  assert.equal(res.payload.reconciled,true);
});

test('Razorpay sandbox refunds bind to the verified payment and replay idempotently', async () => {
  let posts=0, sent;
  const f=refundFixture(async(url,options)=>{
    sent={url,options};
    if(options.method==='POST') { posts++; return Response.json({id:'rfnd_test123',payment_id:f.order.provider_payment_id,
      amount:10000,currency:'INR',status:'processed'}); }
    throw new Error('unexpected provider GET');
  });
  await f.service.initialize();
  const req={method:'POST',headers:{'idempotency-key':'refund-retry-key-0001'},body:{amount_paise:10000}};
  const first={setHeader(){}};
  await f.service.handle(req,first,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds`));
  assert.equal(first.status,201,JSON.stringify(first.payload));
  assert.equal(first.payload.refund.state,'succeeded');
  assert.equal(first.payload.refund.amount_paise,10000);
  assert.equal(first.payload.refund.user_id,undefined);
  assert.match(sent.url,/\/payments\/pay_test123\/refund$/);
  assert.match(sent.options.headers['x-refund-idempotency'],/^[0-9a-f-]{36}$/);
  assert.equal(JSON.parse(sent.options.body).amount,10000);
  const second={setHeader(){}};
  await f.service.handle(req,second,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds`));
  assert.equal(second.status,200);
  assert.equal(second.payload.duplicate,true);
  assert.equal(posts,1);
});

test('uncertain refund stays reserved and manual reconciliation never resends a create', async () => {
  let posts=0, gets=0;
  const f=refundFixture(async(url,options)=>{
    if(options.method==='POST') { posts++; throw new Error('simulated timeout after provider acceptance'); }
    gets++; return Response.json({entity:'collection',items:[]});
  });
  await f.service.initialize();
  const req={method:'POST',headers:{'idempotency-key':'refund-uncertain-key-0001'},body:{amount_paise:10000}};
  const first={setHeader(){}};
  await f.service.handle(req,first,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds`));
  assert.equal(first.status,503);
  assert.equal(f.refunds[0].state,'uncertain');
  const code=f.refunds[0].code;
  const retry={setHeader(){}};
  await f.service.handle(req,retry,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds`));
  assert.equal(retry.status,409);
  const reconciliation={method:'POST',headers:{},body:{}};
  const result={setHeader(){}};
  await f.service.handle(reconciliation,result,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds/${code}/reconcile`));
  assert.equal(result.status,409,JSON.stringify(result.payload));
  assert.equal(gets,1);
  assert.equal(posts,1);
});

test('Cashfree refund uses sandbox refund API and reconciles an uncertain result by client refund ID', async () => {
  let posts=0, gets=0, last;
  const f=refundFixture(async(url,options)=>{
    last={url,options};
    if(options.method==='POST') { posts++; throw new Error('simulated timeout after acceptance'); }
    gets++;
    return Response.json({refund_id:f.refunds[0].code,order_id:f.order.provider_order_id,refund_amount:50,
      refund_currency:'INR',refund_status:'SUCCESS'});
  },'cashfree_sandbox');
  await f.service.initialize();
  const req={method:'POST',headers:{'idempotency-key':'cashfree-refund-key-0001'},body:{amount_paise:5000}};
  const first={setHeader(){}};
  await f.service.handle(req,first,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds`));
  assert.equal(first.status,503);
  assert.equal(f.refunds[0].provider_refund_id,f.refunds[0].code);
  const code=f.refunds[0].code;
  const check={method:'POST',headers:{},body:{}};
  const result={setHeader(){}};
  await f.service.handle(check,result,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds/${code}/reconcile`));
  assert.equal(result.status,200,JSON.stringify(result.payload));
  assert.equal(result.payload.refund.state,'succeeded');
  assert.match(last.url,/sandbox\.cashfree\.com\/pg\/orders\/SCP-[A-F0-9]{24}\/refunds\/SFR-[A-F0-9]{24}$/);
  assert.equal(posts,1);
  assert.equal(gets,1);
});

test('refund amount above verified capture is rejected before contacting provider', async () => {
  let calls=0;
  const f=refundFixture(async()=>{calls++;throw new Error('must not send');});
  await f.service.initialize();
  const req={method:'POST',headers:{'idempotency-key':'refund-oversized-key-0001'},body:{amount_paise:45001}};
  const result={setHeader(){}};
  await f.service.handle(req,result,new URL(`http://local/api/v8/sandbox/checkout/provider-orders/${f.order.code}/refunds`));
  assert.equal(result.status,409);
  assert.equal(result.payload.code,'REFUND_AMOUNT_EXCEEDS_CAPTURE');
  assert.equal(calls,0);
});
