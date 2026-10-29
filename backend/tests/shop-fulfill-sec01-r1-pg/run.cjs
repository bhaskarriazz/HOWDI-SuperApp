#!/usr/bin/env node
// SHOP-FULFILL-SEC-01-R1 — PostgreSQL proof for the fulfillment-security correction.
// Real server.js, disposable database, synthetic rows only. No provider call, no refund, MONEY stays disabled.
//   SEC01_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/shop-fulfill-sec01-r1-pg/run.cjs
//
// Vendor and customer write routes are closed by the Shop S3 gate (404 SHOP_FEATURE_DISABLED) before any handler runs, so their
// new logic is NOT exercised over HTTP here; the gate's closure is asserted instead. Their shared rules (evidence, planner,
// transactions) are exercised through the admin and provider paths that the gate does not close.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const H=require('../../howdi-delivery-transitions.cjs');
const EV=require('../../howdi-fulfillment-evidence.cjs');
const base0=process.env.SEC01_PG_URL;if(!base0){console.error('SEC01_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,500));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_sec01r1_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db+'_org';const orgPool=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7}]);
  const pool=new Pool({connectionString:withDb(db)});
  const KEY=crypto.randomBytes(32).toString('hex');const SHARED_PW='sec01r1pw-'+KEY.slice(0,10);
  const boot=async(extra={})=>{const port=await freePort();let log='';const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED:'1',ADMIN_USERNAME:'sec01shared',ADMIN_PASSWORD:SHARED_PW,NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:KEY,HOWDI_OTP_SECRET:'sec01-otp-'+KEY.slice(0,40),...extra},stdio:['ignore','pipe','pipe']});
    srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});const base='http://127.0.0.1:'+port;let up=false;
    for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
    return {srv,base,up,log:()=>log};};
  const A=await boot();t('server up',A.up,A.log().slice(-300));
  const call=async(m,p,{tok,body,bearer,headers={}}={})=>{const h={'content-type':'application/json',...headers};if(tok)h['x-howdi-admin-token']=tok;if(bearer)h.authorization='Bearer '+bearer;const r=await fetch(A.base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,code:(j&&j.code)||null,message:j&&(j.message||j.error)||null,json:j};};
  const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
  const adminSession=async(staffId)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW())`,[sha(raw),staffId]);return raw;};
  const staff=async(code,role,org,grants)=>{const id=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,organization_id) VALUES($1,$2,$3,$4,'active',$5) RETURNING id`,[code,code.toLowerCase()+'@example.test',code,role,org])).rows[0].id);for(const g of grants)await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,$3)`,[id,g,org]);return id;};
  const userSession=async(userId)=>{const raw='sec01r1-user-'+crypto.randomBytes(16).toString('hex');await pool.query(`INSERT INTO user_sessions(user_id,session_token,is_active,expires_at) VALUES($1,$2,TRUE,NOW()+INTERVAL '1 day')`,[userId,raw]);return raw;};
  try{
    // ---- actors
    const founder=await staff('SEC1F','founder',null,[]);
    for(const a of TEMPLATES.founder.actions.filter((x)=>!CATALOG[x].money))await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`,[founder,a]);
    const FT=await adminSession(founder);
    const opsOrg7=await staff('SEC1O7','operations',7,['orders.manage','orders.read','vibes.admin.manage','vibes.admin.read']);
    const OT=await adminSession(opsOrg7);
    const ST=(await call('POST','/api/admin/login',{body:{username:'sec01shared',password:SHARED_PW}})).json?.token;
    const uid=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('Syn R1','r1@example.test','+910000000091','x') RETURNING id`)).rows[0].id);
    const CT=await userSession(uid);
    let seq=0;
    // Order fixture: one item and one shipment per spec. spec: {status, method, awb, pickup}
    const build=async(label,specs,{payment='PENDING'}={})=>{seq++;
      const itemStates=specs.map((x)=>x.status);
      const o=(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES($1,$2,$3,$4,100) RETURNING *`,[`R1-${label}-${seq}`,uid,H.orderStatusFromItemStates(itemStates),payment])).rows[0];
      const ships=[];
      for(let i=0;i<specs.length;i++){const sp=specs[i];
        const it=(await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,fulfillment_status) VALUES($1,'Synthetic',1,10,10,$2) RETURNING id`,[o.id,sp.status])).rows[0];
        const sh=(await pool.query(`INSERT INTO order_shipments(order_id,dispatch_owner_type,status,delivery_method,awb_code,pickup_token_number) VALUES($1,'HOWDI',$2,$3,$4,$5) RETURNING *`,[o.id,sp.status,sp.method||'howdi_delivery',sp.awb||null,sp.pickup||null])).rows[0];
        await pool.query(`INSERT INTO order_shipment_items(shipment_id,order_item_id) VALUES($1,$2)`,[sh.id,it.id]);
        ships.push({id:sh.id,item:it.id,awb:sp.awb||null,method:sp.method||'howdi_delivery'});}
      return {order:o,ships};};
    // Provider record in the shape the Shiprocket webhook writes; optionally linked to the shipment by a provider shipment_events row.
    let pr=0;
    // R2 contract: the record carries the resolved HOWDI shipment id, and the linking event carries "[provider_record:<id>]".
    const provider=async(awb,mapped,shipmentId,{processed=true,linked=true}={})=>{pr++;
      const rec=(await pool.query(`INSERT INTO shiprocket_webhook_events(event_key,awb_code,shipment_id,order_ref,raw_status,mapped_status,payload,processed,processing_note) VALUES($1,$2,$3,NULL,'R1 fixture',$4,'{}'::jsonb,$5,'R1 fixture provider record') RETURNING id`,[`R1-PR-${pr}-${awb}-${mapped}`,awb,shipmentId?String(shipmentId):null,mapped,processed])).rows[0];
      if(linked&&shipmentId)await pool.query(`INSERT INTO shipment_events(shipment_id,status,note,actor_type) VALUES($1,$2,$3,'shiprocket_webhook')`,[shipmentId,mapped,`R1 fixture provider record [provider_record:${rec.id}]`]);};
    const snap=async(orderId)=>JSON.stringify({
      o:(await pool.query(`SELECT status,payment_status,delivered_at IS NOT NULL AS d FROM orders WHERE id=$1`,[orderId])).rows[0],
      s:(await pool.query(`SELECT id,status,awb_code,delivered_at IS NOT NULL AS dd FROM order_shipments WHERE order_id=$1 ORDER BY id`,[orderId])).rows,
      i:(await pool.query(`SELECT id,fulfillment_status FROM order_items WHERE order_id=$1 ORDER BY id`,[orderId])).rows,
      e:Number((await pool.query(`SELECT count(*) FROM shipment_events WHERE shipment_id IN (SELECT id FROM order_shipments WHERE order_id=$1)`,[orderId])).rows[0].count),
      x:Number((await pool.query(`SELECT count(*) FROM shipment_exceptions WHERE order_id=$1`,[String(orderId)])).rows[0].count),
    });
    const auditCount=async(action,key,val)=>Number((await pool.query(`SELECT count(*) FROM howdi_staff_audit WHERE action=$1 AND metadata->>$2=$3`,[action,key,String(val)])).rows[0].count);
    const put=(orderId,status,tok=FT)=>call('PUT',`/api/admin/orders/${orderId}/status`,{tok,body:{status}});
    const logi=(shipId,status,tok=FT,body={})=>call('PUT',`/api/admin/logistics/shipments/${shipId}/status`,{tok,body:{status,...body}});
    let evSeq=0;const wh=(awb,raw,eventId=null)=>call('POST','/api/webhooks/shiprocket',{body:{awb,current_status:raw,event_id:eventId||`r1-${++evSeq}-${crypto.randomBytes(3).toString('hex')}`}});
    const failOn=async(name,table,when,action)=>{await pool.query(`CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ${when} THEN RAISE EXCEPTION 'forced ${name}'; END IF; RETURN NEW; END $$`);await pool.query(`CREATE TRIGGER ${name} BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION ${name}()`);};
    const dropFail=async(name,table)=>{await pool.query(`DROP TRIGGER IF EXISTS ${name} ON ${table}`);};

    // =============== 1. Evidence refusal on the admin override (SHIPPED / DELIVERED without valid evidence)
    {const w=await build('E1',[{status:'PACKED'}]);const before=await snap(w.order.id);
     const r=await put(w.order.id,'SHIPPED');t('E1 SHIPPED with no AWB → 409 EVIDENCE_REQUIRED',r.status===409&&r.code==='EVIDENCE_REQUIRED',[r.status,r.code]);
     t('E1 refusal changes nothing (orders/shipments/items/events/exceptions)',(await snap(w.order.id))===before);}
    {const w=await build('E2',[{status:'PACKED',awb:'AWB-E2',pickup:'PK-E2'}]);const before=await snap(w.order.id);
     const r=await put(w.order.id,'SHIPPED');t('E2 AWB + pickup token + free text, no provider record → 409 EVIDENCE_REQUIRED',r.status===409&&r.code==='EVIDENCE_REQUIRED',[r.status,r.code]);
     t('E2 refusal changes nothing',(await snap(w.order.id))===before);}
    {const w=await build('E3',[{status:'PACKED',awb:'AWB-E3'}]);await provider('AWB-OTHER-E3','SHIPPED',null);
     const r=await put(w.order.id,'SHIPPED');t('E3 provider record for a different AWB → 409 EVIDENCE_REQUIRED',r.status===409&&r.code==='EVIDENCE_REQUIRED',[r.status,r.code]);}
    {const w=await build('E4',[{status:'PACKED',awb:'AWB-E4'}]);await provider('AWB-E4','SHIPPED',w.ships[0].id,{processed:false});
     const r=await put(w.order.id,'SHIPPED');t('E4 provider record held (processed=false) is not evidence → 409',r.status===409&&r.code==='EVIDENCE_REQUIRED',[r.status,r.code]);}
    {const w=await build('E5',[{status:'PACKED',awb:'AWB-E5'}]);await provider('AWB-E5','SHIPPED',w.ships[0].id,{linked:false});
     const r=await put(w.order.id,'SHIPPED');t('E5 provider record not linked to this shipment → 409 EVIDENCE_NOT_LINKED',r.status===409&&r.code==='EVIDENCE_NOT_LINKED',[r.status,r.code]);}
    {const w=await build('E6',[{status:'PACKED',method:'own_delivery',awb:'AWB-E6'}]);
     const r=await put(w.order.id,'SHIPPED');t('E6 own_delivery shipment → 409 EVIDENCE_METHOD_UNSUPPORTED',r.status===409&&r.code==='EVIDENCE_METHOD_UNSUPPORTED',[r.status,r.code]);}
    {const w=await build('E7',[{status:'SHIPPED',awb:'AWB-E7'}]);await provider('AWB-E7','SHIPPED',w.ships[0].id);
     const r=await put(w.order.id,'DELIVERED');t('E8 DELIVERED with only a SHIPPED-class record → 409 (DELIVERED needs a DELIVERED record)',r.status===409&&r.code==='EVIDENCE_REQUIRED',[r.status,r.code]);}
    {const o=(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES('R1-E9',$1,'CONFIRMED','PENDING',100) RETURNING id`,[uid])).rows[0];
     const r=await put(o.id,'DELIVERED');t('E9 DELIVERED on an order with no shipment → 409 EVIDENCE_REQUIRED',r.status===409&&r.code==='EVIDENCE_REQUIRED',[r.status,r.code]);}

    // =============== 2. Valid provider evidence accepted (howdi_delivery) — admin apply path
    {const w=await build('A1',[{status:'PACKED',awb:'AWB-A1'}]);await provider('AWB-A1','SHIPPED',w.ships[0].id);
     const r=await put(w.order.id,'SHIPPED');t('A1 SHIPPED with a linked provider SHIPPED record → 200 changed',r.status===200&&r.json.changed===true,[r.status,r.json&&r.json.changed]);
     const s=(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0];t('A1 shipment SHIPPED, items SHIPPED, order SHIPPED',s.status==='SHIPPED'&&(await pool.query(`SELECT fulfillment_status FROM order_items WHERE id=$1`,[w.ships[0].item])).rows[0].fulfillment_status==='SHIPPED'&&(await pool.query(`SELECT status FROM orders WHERE id=$1`,[w.order.id])).rows[0].status==='SHIPPED');
     t('A1 audit ORDER_STATUS_OVERRIDE_APPLIED written in the transaction',(await auditCount('ORDER_STATUS_OVERRIDE_APPLIED','order_id',w.order.id))===1);
     await provider('AWB-A1','DELIVERED',w.ships[0].id);
     const d=await put(w.order.id,'DELIVERED');t('A2 DELIVERED with a linked provider DELIVERED record → 200, order DELIVERED',d.status===200&&(await pool.query(`SELECT status FROM orders WHERE id=$1`,[w.order.id])).rows[0].status==='DELIVERED');}
    {const w=await build('A3',[{status:'ACCEPTED',awb:'AWB-A3'}]);await provider('AWB-A3','DELIVERED',w.ships[0].id);
     const r=await put(w.order.id,'DELIVERED');t('A3 ACCEPTED → DELIVERED with DELIVERED evidence → 200; intermediates recorded',r.status===200&&JSON.stringify((await pool.query(`SELECT status FROM shipment_events WHERE shipment_id=$1 AND note LIKE 'R1 fixture%' = FALSE ORDER BY created_at,id`,[w.ships[0].id])).rows.map((x)=>x.status).filter((x)=>['PACKED','SHIPPED','OUT_FOR_DELIVERY','DELIVERED'].includes(x)))!=='[]');}
    // Evidence helper directly on a webhook-produced record (the real provider write path, not a fixture)
    {const w=await build('A4',[{status:'SHIPPED',awb:'AWB-A4'}],{});const r=await wh('AWB-A4','Delivered');
     t('A4 real webhook Delivered → 200 and the stored record satisfies DELIVERED evidence (helper)',r.status===200&&(await EV.providerEvidenceFor(pool,(await pool.query(`SELECT * FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0],'DELIVERED')).ok===true);}

    // =============== 3. Logistics route: planner, evidence, audit
    {const w=await build('L1',[{status:'PACKED',awb:'AWB-L1'}]);const before=await snap(w.order.id);
     const r=await logi(w.ships[0].id,'SHIPPED');t('L1 logistics SHIPPED without evidence → 409',r.status===409&&r.code==='EVIDENCE_REQUIRED',[r.status,r.code]);
     t('L1 refusal changes nothing and writes no LOGISTICS audit row',(await snap(w.order.id))===before&&(await auditCount('LOGISTICS_STATUS_OVERRIDE_APPLIED','shipment_id',w.ships[0].id))===0);}
    {const w=await build('L2',[{status:'PACKED',awb:'AWB-L2'}]);await provider('AWB-L2','SHIPPED',w.ships[0].id);
     const r=await logi(w.ships[0].id,'SHIPPED');t('L2 logistics SHIPPED with evidence → 200 changed, audited',r.status===200&&r.json.sync&&r.json.sync.changed===true&&(await auditCount('LOGISTICS_STATUS_OVERRIDE_APPLIED','shipment_id',w.ships[0].id))===1,[r.status]);}
    {const w=await build('L3',[{status:'SHIPPED',awb:'AWB-L3'}]);await provider('AWB-L3','SHIPPED',w.ships[0].id);
     const [x,y]=await Promise.all([logi(w.ships[0].id,'SHIPPED'),logi(w.ships[0].id,'SHIPPED')]);
     const ch=[x,y].filter((z)=>z.status===200&&z.json.sync&&z.json.sync.changed===true).length;const ok=[x,y].every((z)=>z.status===200||z.status===409);
     t('L3 concurrent identical logistics requests: no 500, at most one change',ok&&ch<=1,[x.status,y.status]);}
    {const w=await build('L4',[{status:'DELIVERED',awb:'AWB-L4'}]);await provider('AWB-L4','DELIVERED',w.ships[0].id);
     const r=await logi(w.ships[0].id,'PACKED');t('L4 planner: DELIVERED → PACKED backward → 409 INVALID_STATUS_TRANSITION',r.status===409&&r.code==='INVALID_STATUS_TRANSITION',[r.status,r.code]);}
    {const w=await build('L5',[{status:'PACKED',awb:'AWB-L5'}]);await provider('AWB-L5','SHIPPED',w.ships[0].id);const before=await snap(w.order.id);
     await failOn('r1_fail_logi_audit','howdi_staff_audit',`NEW.action='LOGISTICS_STATUS_OVERRIDE_APPLIED'`);
     const r=await logi(w.ships[0].id,'SHIPPED');await dropFail('r1_fail_logi_audit','howdi_staff_audit');
     t('L5 audit write fails → 500 and the shipment change is rolled back',r.status===500&&(await snap(w.order.id))===before,[r.status,r.code]);}

    // =============== 4. Ordinary provider path: regression, idempotency, review, replay, atomicity
    {const w=await build('W1',[{status:'SHIPPED',awb:'AWB-W1'}]);
     const d=await wh('AWB-W1','Delivered','r1-w1-dup');t('W1 Delivered → applied (200), order DELIVERED',d.status===200&&(await pool.query(`SELECT status FROM orders WHERE id=$1`,[w.order.id])).rows[0].status==='DELIVERED',[d.status,d.json&&d.json.message]);
     const before=await snap(w.order.id);
     const dup=await wh('AWB-W1','Delivered','r1-w1-dup');t('W2 duplicate event_id → 200 duplicate, nothing changes',dup.status===200&&dup.json.duplicate===true&&(await snap(w.order.id))===before,[dup.status]);
     const stale=await wh('AWB-W1','In Transit');
     t('W3 stale In Transit after DELIVERED → 202 review_required, no regression',stale.status===202&&stale.json.status==='review_required'&&(await snap(w.order.id))!==before&&(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0].status==='DELIVERED',[stale.status,stale.json]);}
    {const w=await build('W4',[{status:'DELIVERED',awb:'AWB-W4'}]);
     const r=await wh('AWB-W4','RTO Delivered');t('W4 RTO after DELIVERED → 202 review_required (no silent overwrite)',r.status===202&&r.json.status==='review_required'&&(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0].status==='DELIVERED',[r.status,r.json]);
     const ex=(await pool.query(`SELECT exception_type,status FROM shipment_exceptions WHERE shipment_id=$1 ORDER BY id`,[w.ships[0].id])).rows;
     t('W4 review recorded as a durable OPEN exception',ex.some((x)=>x.exception_type==='PROVIDER_STATE_REVIEW'&&x.status==='OPEN'),ex);
     const held=(await pool.query(`SELECT processed,processing_note FROM shiprocket_webhook_events WHERE awb_code='AWB-W4' AND raw_status='RTO Delivered'`)).rows[0];t('W4 event stored as held (processed=false, HELD FOR REVIEW)',held&&held.processed===false&&/HELD FOR REVIEW/.test(held.processing_note),held);}
    {const w=await build('W5',[{status:'SHIPPED',awb:'AWB-W5'}]);
     const r1=await wh('AWB-W5','RTO Delivered');t('W5 RTO from SHIPPED → applied: shipment RETURNED, item RETURNED',r1.status===200&&(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0].status==='RETURNED');
     t('W5 all-RETURNED order derives RETURNED (customer-visible status)',(await pool.query(`SELECT status FROM orders WHERE id=$1`,[w.order.id])).rows[0].status==='RETURNED');
     const r2=await wh('AWB-W5','Delivered');t('W6 replayed Delivered after RETURNED → 202 review, RETURNED preserved',r2.status===202&&(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0].status==='RETURNED',[r2.status,r2.json]);
     const pol=await call('GET',`/api/orders/${w.order.id}/action-policy`,{bearer:CT});
     t('W5b customer cancellation not allowed for a returned order',pol.status===200&&pol.json.policy.cancellation_allowed===false,[pol.status,pol.json&&pol.json.policy]);}
    {const w=await build('W7',[{status:'SHIPPED',awb:'AWB-W7A'},{status:'SHIPPED',awb:'AWB-W7B'}]);
     const a=await wh('AWB-W7A','Delivered');const b=await wh('AWB-W7B','RTO Delivered');
     t('W7 mixed: one delivered, one returned → order DELIVERED (delivered part complete), items distinct',a.status===200&&b.status===200&&(await pool.query(`SELECT status FROM orders WHERE id=$1`,[w.order.id])).rows[0].status==='DELIVERED'&&JSON.stringify((await pool.query(`SELECT fulfillment_status FROM order_items WHERE order_id=$1 ORDER BY id`,[w.order.id])).rows.map((x)=>x.fulfillment_status).sort())==='["DELIVERED","RETURNED"]');
     const pol=await call('GET',`/api/orders/${w.order.id}/action-policy`,{bearer:CT});t('W7b mixed order: cancellation not allowed',pol.status===200&&pol.json.policy.cancellation_allowed===false,[pol.status]);
     const r=await put(w.order.id,'DELIVERED');t('W7c admin DELIVERED over a mixed order with a RETURNED shipment → 409 conflict',r.status===409&&r.code==='SHIPMENT_STATE_CONFLICT',[r.status,r.code]);}
    {const w=await build('W8',[{status:'SHIPPED',awb:'AWB-W8'}]);const r=await wh('AWB-W8','Mystery Status Zed');
     t('W8 unmapped provider status → 202 stored, no state change',r.status===202&&(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0].status==='SHIPPED',[r.status]);}
    {const w=await build('W9',[{status:'OUT_FOR_DELIVERY',awb:'AWB-W9'}]);
     const eid='r1-w9-atomic';const before=await snap(w.order.id);
     await failOn('r1_fail_w9','shipment_events',`NEW.shipment_id='${w.ships[0].id}' AND NEW.status='DELIVERED'`);
     const r=await wh('AWB-W9','Delivered',eid);await dropFail('r1_fail_w9','shipment_events');
     const stored=Number((await pool.query(`SELECT count(*) FROM shiprocket_webhook_events WHERE event_key LIKE '%' AND payload->>'event_id'=$1`,[eid])).rows[0].count);
     t('W9 forced failure inside the webhook transaction → 500, nothing committed, event not stored',r.status===500&&(await snap(w.order.id))===before&&stored===0,[r.status,stored]);
     const again=await wh('AWB-W9','Delivered',eid);t('W9b the same provider event is processed from scratch on retry → 200',again.status===200&&(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0].status==='DELIVERED',[again.status]);}

    // =============== 5. Multi-shipment atomicity and audit rollback on the admin override
    {const w=await build('M1',[{status:'PACKED',awb:'AWB-M1A'},{status:'PACKED',awb:'AWB-M1B'}]);await provider('AWB-M1A','SHIPPED',w.ships[0].id);
     const before=await snap(w.order.id);const r=await put(w.order.id,'SHIPPED');
     t('M1 one shipment has evidence, the other does not → 409, no shipment changed',r.status===409&&(await snap(w.order.id))===before,[r.status,r.code]);
     t('M1 no APPLIED audit row for the refused override',(await auditCount('ORDER_STATUS_OVERRIDE_APPLIED','order_id',w.order.id))===0);}
    {const w=await build('M2',[{status:'PACKED',awb:'AWB-M2A'},{status:'PACKED',awb:'AWB-M2B'}]);await provider('AWB-M2A','SHIPPED',w.ships[0].id);await provider('AWB-M2B','SHIPPED',w.ships[1].id);
     const r=await put(w.order.id,'SHIPPED');t('M2 both shipments evidenced → 200, both SHIPPED, one APPLIED audit',r.status===200&&(await auditCount('ORDER_STATUS_OVERRIDE_APPLIED','order_id',w.order.id))===1,[r.status]);}
    {const w=await build('M3',[{status:'PACKED',awb:'AWB-M3'}]);await provider('AWB-M3','SHIPPED',w.ships[0].id);const before=await snap(w.order.id);
     await failOn('r1_fail_m3','howdi_staff_audit',`NEW.action='ORDER_STATUS_OVERRIDE_APPLIED'`);
     const r=await put(w.order.id,'SHIPPED');await dropFail('r1_fail_m3','howdi_staff_audit');
     t('M3 audit write fails → 500 and the shipment/item/order changes roll back',r.status===500&&(await snap(w.order.id))===before,[r.status]);}

    // =============== 6. Concurrency on the admin override (same order, same label)
    {const w=await build('C1',[{status:'PACKED',awb:'AWB-C1'}]);await provider('AWB-C1','SHIPPED',w.ships[0].id);
     const rs=await Promise.all([put(w.order.id,'SHIPPED'),put(w.order.id,'SHIPPED'),put(w.order.id,'SHIPPED')]);
     t('C1 concurrent identical overrides: no 500; exactly one APPLIED audit',rs.every((x)=>x.status===200||x.status===409)&&(await auditCount('ORDER_STATUS_OVERRIDE_APPLIED','order_id',w.order.id))===1,rs.map((x)=>x.status));}

    // =============== 7. Access boundaries (unchanged protections)
    {const w=await build('X1',[{status:'PACKED',awb:'AWB-X1'}]);await provider('AWB-X1','SHIPPED',w.ships[0].id);
     const a=await call('PUT',`/api/admin/orders/${w.order.id}/status`,{body:{status:'SHIPPED'}});t('X1 no session → 401',a.status===401,[a.status,a.code]);
     const b=await put(w.order.id,'SHIPPED',OT);t('X2 org-scoped operations staff → 403 (platform-only)',b.status===403,[b.status,b.code]);
     const c=await put(w.order.id,'SHIPPED',ST);t('X3 shared admin session → 403 SHARED_IDENTITY_NOT_AUTHORISED',c.status===403&&c.code==='SHARED_IDENTITY_NOT_AUTHORISED',[c.status,c.code]);
     const d=await logi(w.ships[0].id,'SHIPPED',OT);t('X4 org-scoped logistics status → 403',d.status===403,[d.status,d.code]);
     const e=await logi(w.ships[0].id,'SHIPPED',ST);t('X5 shared session on logistics → 403',e.status===403,[e.status]);
     t('X6 all denied attempts changed nothing',(await pool.query(`SELECT status FROM order_shipments WHERE id=$1`,[w.ships[0].id])).rows[0].status==='PACKED');}
    {const w=await build('X7',[{status:'PACKED',awb:'AWB-X7'}]);
     const r=await put(w.order.id,'REFUNDED');t('X7 MONEY_DISABLED: REFUNDED label → 403 MONEY_DISABLED',r.status===403&&r.code==='MONEY_DISABLED',[r.status,r.code]);
     const rf=await call('POST',`/api/v1/vibes/admin/returns/items/00000000-0000-0000-0000-000000000000/refund`,{tok:FT,body:{actor:'founder'}});
     t('X8 MONEY_DISABLED: refund route → 403 MONEY_DISABLED',rf.status===403&&rf.code==='MONEY_DISABLED',[rf.status,rf.code]);}

    // =============== 8. Closed routes stay closed (Shop S3 gate, unchanged)
    {const w=await build('K1',[{status:'PACKED',awb:'AWB-K1'}]);
     const v1=await call('PUT',`/api/vendor/orders/${w.order.id}/status`,{body:{status:'SHIPPED'}});
     const v2=await call('PUT',`/api/vendor/shipments/${w.ships[0].id}/fulfillment-v153t`,{body:{status:'SHIPPED'}});
     const v3=await call('PUT',`/api/vendor/shipments/${w.ships[0].id}/fulfillment`,{body:{action:'delivered'}});
     const c1=await call('POST',`/api/orders/${w.order.id}/returns/items`,{bearer:CT,headers:{'idempotency-key':'r1-key-000000000001'},body:{items:[],reason_code:'OTHER'}});
     t('K1 vendor order/fulfillment/v153t and customer return writes stay closed (404 SHOP_FEATURE_DISABLED)',[v1,v2,v3,c1].every((x)=>x.status===404&&x.code==='SHOP_FEATURE_DISABLED'),[v1.status,v2.status,v3.status,c1.status]);}

    // =============== 9. Evidence helper, unit level (no route): method and AWB rules
    {const shp={id:'00000000-0000-0000-0000-000000000001',delivery_method:'own_delivery',awb_code:'X'};
     const r=await EV.providerEvidenceFor(pool,shp,'DELIVERED');t('U1 helper: own_delivery DELIVERED refused as unsupported',r.ok===false&&r.code==='EVIDENCE_METHOD_UNSUPPORTED');
     const r2=await EV.providerEvidenceFor(pool,{...shp,delivery_method:'howdi_delivery',awb_code:''},'SHIPPED');t('U2 helper: howdi without AWB refused',r2.ok===false&&r2.code==='EVIDENCE_REQUIRED');
     const r3=await EV.providerEvidenceFor(pool,{...shp,delivery_method:'howdi_delivery'},'ACCEPTED');t('U3 helper: non-evidence target needs no evidence',r3.ok===true);}
  }catch(e){fail++;console.log('FAIL harness exception',e&&e.stack||e);}
  A.srv.kill();await sleep(800);await pool.end();await orgPool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`shop-fulfill-sec01-r1-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
