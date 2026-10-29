#!/usr/bin/env node
// SHOP-SEC-02-R3 — ordinary delivery-sync compatibility, differential form.
// Posts raw Shiprocket webhook statuses against fresh HOWDI shipments and prints a normalised JSON outcome per case
// (no ids, no timestamps). Run on the base and on the candidate; the outputs must be identical.
//   SEC02_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/shop-sec-02-r3-delivery-pg/ordinary-sync-compat.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const net=require('node:net');const path=require('node:path');
const base0=process.env.SEC02_PG_URL;if(!base0){console.error('SEC02_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_r3compat_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db+'_org';const orgPool=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7}]);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:'compat-'+process.pid+'-'+'x'.repeat(40)},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  const base='http://127.0.0.1:'+port;
  for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);break;}}catch{}}
  const uid=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('Synthetic','compat@example.test','+910000000005','x') RETURNING id`)).rows[0].id);
  const RAW=['In Transit','Picked Up','Out For Delivery','Delivered','Canceled','RTO Delivered','Ready To Ship','Pickup Scheduled','Manifested','Unknown Provider Status'];
  const out=[];
  for(let i=0;i<RAW.length;i++){
    const raw=RAW[i];const awb='COMPAT-AWB-'+i;
    const o=(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES($1,$2,'CONFIRMED','PENDING',100) RETURNING id`,[`COMPAT-${i}`,uid])).rows[0];
    const it=(await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,fulfillment_status) VALUES($1,'Synthetic item',1,10,10,'ACCEPTED') RETURNING id`,[o.id])).rows[0];
    const sh=(await pool.query(`INSERT INTO order_shipments(order_id,dispatch_owner_type,status,delivery_method,awb_code) VALUES($1,'HOWDI','ACCEPTED','howdi_delivery',$2) RETURNING id`,[o.id,awb])).rows[0];
    await pool.query(`INSERT INTO order_shipment_items(shipment_id,order_item_id) VALUES($1,$2)`,[sh.id,it.id]);
    const notifBefore=Number((await pool.query(`SELECT count(*) FROM user_notifications`)).rows[0].count);
    const auditBefore=Number((await pool.query(`SELECT count(*) FROM howdi_staff_audit`)).rows[0].count);
    const r=await fetch(base+'/api/webhooks/shiprocket',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({awb,current_status:raw,event_id:'compat-evt-'+i})});
    const body=await r.json().catch(()=>null);
    const ship=(await pool.query(`SELECT status,tracking_status FROM order_shipments WHERE id=$1`,[sh.id])).rows[0];
    const ord=(await pool.query(`SELECT status FROM orders WHERE id=$1`,[o.id])).rows[0];
    const items=(await pool.query(`SELECT UPPER(fulfillment_status) fs FROM order_items WHERE order_id=$1`,[o.id])).rows.map((x)=>x.fs);
    const evs=(await pool.query(`SELECT status,actor_type FROM shipment_events WHERE shipment_id=$1 ORDER BY created_at,id`,[sh.id])).rows.map((x)=>`${x.status}/${x.actor_type}`);
    const notifDelta=Number((await pool.query(`SELECT count(*) FROM user_notifications`)).rows[0].count)-notifBefore;
    const auditDelta=Number((await pool.query(`SELECT count(*) FROM howdi_staff_audit`)).rows[0].count)-auditBefore;
    const wh=(await pool.query(`SELECT processed,mapped_status FROM shiprocket_webhook_events WHERE event_key LIKE '%compat-evt-${i}%' OR payload->>'event_id'='compat-evt-${i}' ORDER BY id DESC LIMIT 1`)).rows[0]||null;
    out.push({raw,http:r.status,ok:body&&body.ok!==undefined?body.ok:null,reason:body&&body.reason||null,shipment:ship.status,tracking:ship.tracking_status,order:ord.status,items,events:evs,notificationsDelta:notifDelta,auditDelta,webhookProcessed:wh?wh.processed:null,webhookMapped:wh?wh.mapped_status:null});
  }
  console.log(JSON.stringify(out,null,1));
  srv.kill();await sleep(800);await pool.end();await orgPool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  process.exit(0);
})().catch((e)=>{console.error('EXC',e&&e.stack||e);process.exit(1);});
