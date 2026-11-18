'use strict';
// Real Node HTTP + PostgreSQL; synthetic bearer resolver and injected route provider.
// Requires an explicitly disposable loopback database howdi_disposable_cw2_*. Never uses existing preview data.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { createCustomerBridge } = require('../customer-bridge.cjs');
const sr02 = require('../security-sr02.cjs');
const gates = require('../v8-customer-gate.cjs');

test('Phase 3 mounted services with restricted PostgreSQL runtime', { skip: !process.env.PHASE3_PG_URL }, async t => {
  const url = new URL(process.env.PHASE3_PG_URL);
  assert.match(url.pathname,/^\/howdi_disposable_cw2_[a-z0-9_]+$/); assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
  const owner = new Pool({ connectionString:url.toString() });
  const provisionSql=fs.readFileSync(path.join(__dirname,'../sql/phase3-sandbox-checkout.sql'),'utf8');
  await t.test('SQL provisioning predicate agrees with runtime allowlist, including protected names', async()=>{
    const {databaseAllowed}=require('../phase3-preview-gate.cjs');
    const predicate=provisionSql.match(/IF ([\s\S]*?) THEN/)[1].replaceAll('current_database()','$1::text');
    for(const name of ['howdi_b0_preview','howdi_b0_runtime','postgres','howdi_cw2_phase3_preview','howdi_disposable','howdi_disposable_','howdi_disposable_test;DROP','howdi_disposable_test\n','howdi_disposable_preview','howdi_sandbox_preview','howdi_disposable_cw2_gate_20261118']) {
      const {rows}=await owner.query(`SELECT (${predicate}) AS rejected`,[name]);
      assert.equal(rows[0].rejected,!databaseAllowed(name),name);
    }
  });
  await owner.query(provisionSql);
  // Dedicated container fixture only: prove the runtime cannot access any other commerce data or execute DDL.
  await owner.query("CREATE TABLE phase3_legacy_sentinel (stock int, real_balance int); INSERT INTO phase3_legacy_sentinel VALUES(17,12345)");
  await owner.query("CREATE ROLE howdi_cw2_runtime LOGIN PASSWORD 'synthetic-local-only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT");
  await owner.query('GRANT USAGE ON SCHEMA public TO howdi_cw2_runtime');
  await owner.query('GRANT SELECT,INSERT,UPDATE ON howdi_sandbox_checkout_accounts TO howdi_cw2_runtime');
  await owner.query('GRANT SELECT,INSERT ON howdi_sandbox_checkout_orders TO howdi_cw2_runtime');
  const runtimeUrl=new URL(url); runtimeUrl.username='howdi_cw2_runtime';runtimeUrl.password='synthetic-local-only';
  const pool=new Pool({connectionString:runtimeUrl.toString()});
  const env={NODE_ENV:'test',MONEY_DISABLED:'true',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_SANDBOX_CHECKOUT:'1',HOWDI_MOVE_MAPS:'1',HOWDI_MOVE_OSRM:'1'};
  let routeCalls=0, routeMode='good', lastRouteUrl='';
  const bridge=createCustomerBridge({pool,env,
    getBody:async req=>{let text='';for await(const c of req)text+=c;return JSON.parse(text||'{}');},
    getSessionUserFromRequest:async req=>{
      const token=req.headers.authorization;
      return token==='Bearer A'?{id:101,is_active:true,account_status:'ACTIVE'}:token==='Bearer B'?{id:202,is_active:true,account_status:'ACTIVE'}:token==='Bearer suspended'?{id:303,is_active:true,account_status:'SUSPENDED'}:null;
    },
    sendJSON:(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));},
    fetchImpl:async (target,init)=>{
      routeCalls++;lastRouteUrl=target;assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,undefined);
      if(routeMode==='error')throw Error('PRIVATE_PROVIDER_DETAIL');
      if(routeMode==='oversize')return new Response('x'.repeat(1048577));
      const points=target.match(/driving\/([^?]+)/)[1].split(';').map(s=>s.split(',').map(Number));
      return Response.json({code:'Ok',routes:[{distance:3500,duration:600,geometry:{type:'LineString',coordinates:points},legs:[{steps:[
        {name:'Synthetic Main Road',distance:3500,duration:600,maneuver:{type:'depart',location:points[0]}},
        {distance:0,duration:0,maneuver:{type:'arrive',location:points[1]}},
      ]}]}]});
    },
  });
  await bridge.initializePreviews();
  const server=http.createServer(async(req,res)=>{
    try {
      const u=new URL(req.url,'http://local');
      const held=gates.legacyOrderWrite(req.method,u.pathname,req.headers)||gates.commerceWrite(req.method,u.pathname,req.headers);
      const financial=sr02.financialWriteDecision(req.method,u.pathname,req.headers);
      if(held||financial){res.writeHead(held?.refuse[0]||financial.status,{'Content-Type':'application/json'});return res.end(JSON.stringify({code:held?.refuse[1]||financial.body.code}));}
      if(await bridge.handle(req,res,u))return;
      res.writeHead(404);res.end('{}');
    }catch{res.writeHead(500);res.end('{}');}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const api=async(method,p,token='A',body,key)=>{const r=await fetch(base+p,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(key?{'Idempotency-Key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
  const body={synthetic_preview:true,payment_method:'test_wallet',test_outcome:'success',items:[{sku:'TEST-TOTE',quantity:1}]};
  const orders='/api/v8/sandbox/checkout/orders', config='/api/v8/sandbox/checkout/config';
  const balance=async uid=>Number((await owner.query('SELECT balance_paise FROM howdi_sandbox_checkout_accounts WHERE user_id=$1',[uid])).rows[0]?.balance_paise);
  let code;
  try{
    await t.test('restricted role cannot create tables, read legacy sentinel or update orders',async()=>{
      await assert.rejects(pool.query('CREATE TABLE illegal_test(x int)'),e=>e.code==='42501');
      await assert.rejects(pool.query('SELECT * FROM phase3_legacy_sentinel'),e=>e.code==='42501');
      await assert.rejects(pool.query("UPDATE howdi_sandbox_checkout_orders SET state='simulated_paid'"),e=>e.code==='42501');
    });
    await t.test('guest/suspended denial and read-only configuration do not seed balances',async()=>{
      for(const tok of ['', 'suspended'])assert.equal((await api('GET',config,tok)).status,401);
      const c=await api('GET',config);assert.equal(c.body.balance_paise,200000);assert.equal(c.body.real_money,false);
      assert.equal(Number((await owner.query('SELECT count(*) n FROM howdi_sandbox_checkout_accounts')).rows[0].n),0);
    });
    await t.test('missing intent, real method and real SKU are refused with no writes',async()=>{
      for(const patch of [{synthetic_preview:false},{payment_method:'upi'},{items:[{sku:'999',quantity:1}]}])assert.equal((await api('POST',orders,'A',{...body,...patch},'invalid-order-00001')).status,400);
      assert.equal((await api('POST',orders,'A',body)).body.code,'KEY_REQUIRED');
      assert.equal(Number((await owner.query('SELECT count(*) n FROM howdi_sandbox_checkout_orders')).rows[0].n),0);
    });
    await t.test('server prices persist a synthetic order and debit only the test wallet',async()=>{
      const r=await api('POST',orders,'A',{...body,total_paise:1,user_id:202},'first-order-key-00001');
      assert.equal(r.status,201);code=r.body.order.code;assert.equal(r.body.order.total_paise,45000);
      assert.equal(r.body.order.balance_after,155000);assert.equal(r.body.order.state,'simulated_paid');
      assert.doesNotMatch(JSON.stringify(r),/user_id|request_hash|request_key/);assert.equal(await balance(101),155000);
    });
    await t.test('same key replays, changed payload conflicts and cross-account reads return 404',async()=>{
      const replay=await api('POST',orders,'A',body,'first-order-key-00001');assert.equal(replay.status,200);assert.equal(replay.body.duplicate,true);assert.equal(replay.body.order.code,code);
      assert.equal((await api('POST',orders,'A',{...body,test_outcome:'decline'},'first-order-key-00001')).status,409);
      assert.equal(await balance(101),155000);assert.equal((await api('GET',orders+'/'+code,'B')).status,404);
      assert.equal((await api('GET',orders,'B')).body.orders.length,0);
    });
    await t.test('10 concurrent copies create one order and one debit across real database transactions',async()=>{
      const runs=await Promise.all(Array.from({length:10},()=>api('POST',orders,'B',body,'concurrent-order-key-01')));
      assert.equal(runs.filter(r=>r.status===201).length,1);assert.equal(runs.filter(r=>r.status===200).length,9);
      assert.equal(new Set(runs.map(r=>r.body.order.code)).size,1);assert.equal(await balance(202),155000);
    });
    await t.test('simulated decline and insufficient balance record no debit; no automatic top-up',async()=>{
      const declined=await api('POST',orders,'A',{...body,test_outcome:'decline'},'decline-order-key-00001');assert.equal(declined.body.order.state,'simulated_declined');assert.equal(await balance(101),155000);
      const expensive=await api('POST',orders,'A',{...body,items:[{sku:'TEST-TOTE',quantity:10}]},'insufficient-order-key01');assert.equal(expensive.body.order.state,'simulated_declined');assert.equal(await balance(101),155000);
    });
    await t.test('order persistence failure rolls back debit and the same key can safely retry',async()=>{
      await owner.query("CREATE FUNCTION phase3_reject_order() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.request_key='rollback-order-key-0001' THEN RAISE EXCEPTION 'test rejection'; END IF; RETURN NEW; END $$; CREATE TRIGGER phase3_test_reject BEFORE INSERT ON howdi_sandbox_checkout_orders FOR EACH ROW EXECUTE FUNCTION phase3_reject_order()");
      const r=await api('POST',orders,'A',body,'rollback-order-key-0001');assert.equal(r.status,503);assert.equal(await balance(101),155000);
      await owner.query('DROP TRIGGER phase3_test_reject ON howdi_sandbox_checkout_orders');
      assert.equal((await api('POST',orders,'A',body,'rollback-order-key-0001')).status,201);assert.equal(await balance(101),110000);
    });
    await t.test('live order/payment paths remain held and legacy balances/stock are untouched',async()=>{
      assert.equal((await api('POST','/api/orders','A',body)).body.code,'SHOP_FEATURE_DISABLED');
      assert.equal((await api('POST','/api/v8/sandbox/checkout/refund','A',{})).body.code,'MONEY_WRITES_HELD');
      assert.deepEqual((await owner.query('SELECT * FROM phase3_legacy_sentinel')).rows,[{stock:17,real_balance:12345}]);
    });
    await t.test('map configuration is authenticated and makes no provider call',async()=>{
      assert.equal((await api('GET','/api/v8/move/maps/config','')).status,401);
      assert.equal((await api('GET','/api/v8/move/maps/config')).body.enabled,true);assert.equal(routeCalls,0);
    });
    const endpoints={from:[80.15,17.24],to:[80.17,17.26],share_coordinates:true};
    await t.test('routing requires consent, sanitizes provider output and uses only the fixed service',async()=>{
      assert.equal((await api('POST','/api/v8/move/maps/route','A',{...endpoints,share_coordinates:false})).status,400);assert.equal(routeCalls,0);
      const r=await api('POST','/api/v8/move/maps/route','A',endpoints);assert.equal(r.status,200);assert.equal(r.body.route.steps.length,2);assert.equal(r.body.route.live_gps,false);
      assert.match(lastRouteUrl,/^https:\/\/router\.project-osrm\.org\/route\/v1\/driving\/80\.15,17\.24;80\.17,17\.26\?/);
    });
    await t.test('network/provider/oversized failures are honest errors and repeated calls are limited',async()=>{
      routeMode='error';const e=await api('POST','/api/v8/move/maps/route','A',endpoints);assert.equal(e.status,502);assert.doesNotMatch(JSON.stringify(e),/PRIVATE_PROVIDER_DETAIL/);
      routeMode='oversize';assert.equal((await api('POST','/api/v8/move/maps/route','A',endpoints)).status,502);
      routeMode='good';for(let i=0;i<2;i++)assert.equal((await api('POST','/api/v8/move/maps/route','A',endpoints)).status,200);
      const before=routeCalls;assert.equal((await api('POST','/api/v8/move/maps/route','A',endpoints)).status,429);assert.equal(routeCalls,before);
    });
    await t.test('switching production or money flags closes both services immediately',async()=>{
      env.NODE_ENV='production';assert.equal((await api('GET',config)).status,404);assert.equal((await api('GET','/api/v8/move/maps/config')).status,404);
      env.NODE_ENV='test';env.MONEY_DISABLED='false';assert.equal((await api('GET',config)).status,404);assert.equal((await api('GET','/api/v8/move/maps/config')).status,404);
    });
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await pool.end();await owner.end();}
});
