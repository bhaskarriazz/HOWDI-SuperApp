#!/usr/bin/env node
// SHOP-FULFILL-SEC-01-R2 — adversarial regression suite. Real server, disposable PostgreSQL, synthetic rows, fake provider.
//   SEC01_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node tests/shop-fulfill-sec01-r2-pg/run.cjs
// Run from any candidate tree that contains backend/server.js. Designed to FAIL on R1 (4d1dadf) for the defects below and PASS on R2.
// No real provider call (fake-shiprocket.cjs), no refund, MONEY_DISABLED stays in force.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const H=require('../../howdi-delivery-transitions.cjs');
const base0=process.env.SEC01_PG_URL;if(!base0){console.error('SEC01_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const results=[];
const t=(n,c,x)=>{results.push({name:n,ok:!!c});if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
const serverDir=process.env.SEC01_SERVER_DIR?path.resolve(process.env.SEC01_SERVER_DIR):path.resolve(__dirname,'../..');
const STATE_FILE=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'sr-fake-')),'state.json');
const setProvider=(map)=>fs.writeFileSync(STATE_FILE,JSON.stringify(map));
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_sec01r2_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db+'_org';const orgPool=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7}]);
  const pool=new Pool({connectionString:withDb(db)});
  const KEY=crypto.randomBytes(32).toString('hex');const SHARED_PW='sec01r2pw-'+KEY.slice(0,10);
  const boot=async()=>{const port=await freePort();let log='';
    const srv=spawn(process.execPath,['-r',path.join(__dirname,'fake-shiprocket.cjs'),path.join(serverDir,'server.js')],{cwd:serverDir,env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED:'1',ADMIN_USERNAME:'sec01shared',ADMIN_PASSWORD:SHARED_PW,NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:KEY,HOWDI_OTP_SECRET:'sec01-otp-'+KEY.slice(0,40),SHIPROCKET_EMAIL:'fake@example.test',SHIPROCKET_PASSWORD:'fake-password',FAKE_SHIPROCKET_STATE:STATE_FILE},stdio:['ignore','pipe','pipe']});
    srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});const base='http://127.0.0.1:'+port;let up=false;
    for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
    return {srv,base,up,log:()=>log};};
  setProvider({});
  const A=await boot();t('server up',A.up,A.log().slice(-300));
  const call=async(m,p,{tok,body,bearer,headers={}}={})=>{const h={'content-type':'application/json',...headers};if(tok)h['x-howdi-admin-token']=tok;if(bearer)h.authorization='Bearer '+bearer;const r=await fetch(A.base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,code:(j&&j.code)||null,message:j&&(j.message||j.error)||null,json:j,raw:x};};
  const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
  const adminSession=async(staffId)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW())`,[sha(raw),staffId]);return raw;};
  const staff=async(code,role,org,grants)=>{const id=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,organization_id) VALUES($1,$2,$3,$4,'active',$5) RETURNING id`,[code,code.toLowerCase()+'@example.test',code,role,org])).rows[0].id);for(const g of grants)await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,$3)`,[id,g,org]);return id;};
  const userSession=async(userId)=>{const raw='sec01r2-user-'+crypto.randomBytes(16).toString('hex');await pool.query(`INSERT INTO user_sessions(user_id,session_token,is_active,expires_at) VALUES($1,$2,TRUE,NOW()+INTERVAL '1 day')`,[userId,raw]);return raw;};
  try{
    const founder=await staff('SEC2F','founder',null,[]);
    for(const a of TEMPLATES.founder.actions.filter((x)=>!CATALOG[x].money))await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`,[founder,a]);
    const FT=await adminSession(founder);
    const uid=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('Syn R2','r2@example.test','+910000000092','x') RETURNING id`)).rows[0].id);
    const CT=await userSession(uid);
    const vuid=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('Syn R2 Vendor','r2v@example.test','+910000000093','x') RETURNING id`)).rows[0].id);
    const VT=await userSession(vuid);
    const vp=(await pool.query(`INSERT INTO vendor_profiles(user_id,vendor_code,business_name,owner_name,status) VALUES($1,'SR2-V1','Synthetic R2 Vendor','Synthetic Owner','active') RETURNING id`,[vuid])).rows[0];
    let seq=0;
    // Fixture: one order, one shipment per spec. sr = provider shipment id (stored in shiprocket_shipment_id).
    const build=async(label,specs)=>{seq++;
      const o=(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES($1,$2,'PROCESSING','PENDING',100) RETURNING *`,[`R2-${label}-${seq}`,uid])).rows[0];
      const ships=[];
      for(let i=0;i<specs.length;i++){const sp=specs[i];
        const it=(await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,fulfillment_status) VALUES($1,'Synthetic',1,10,10,$2) RETURNING id`,[o.id,sp.status])).rows[0];
        const sh=(await pool.query(`INSERT INTO order_shipments(order_id,dispatch_owner_type,status,delivery_method,awb_code,shiprocket_shipment_id,vendor_profile_id) VALUES($1,'HOWDI',$2,'howdi_delivery',$3,$4,$5) RETURNING *`,[o.id,sp.status,sp.awb||null,sp.sr||null,sp.vendor?vp.id:null])).rows[0];
        await pool.query(`INSERT INTO order_shipment_items(shipment_id,order_item_id) VALUES($1,$2)`,[sh.id,it.id]);
        ships.push({id:sh.id,item:it.id,order:o.id,awb:sp.awb||null,sr:sp.sr||null});}
      await pool.query(`UPDATE orders SET status=$2 WHERE id=$1`,[o.id,H.orderStatusFromItemStates(specs.map((x)=>x.status))]);
      return {order:o,ships};};
    const st=async(shipId)=>(await pool.query(`SELECT status,tracking_status FROM order_shipments WHERE id=$1`,[shipId])).rows[0];
    const ordSt=async(orderId)=>(await pool.query(`SELECT status FROM orders WHERE id=$1`,[orderId])).rows[0].status;
    const exc=async(shipId,type)=>(await pool.query(`SELECT COUNT(*)::int AS n FROM shipment_exceptions WHERE shipment_id=$1 AND exception_type=$2 AND status='OPEN'`,[shipId,type])).rows[0].n;
    let evSeq=0;
    const wh=(body)=>call('POST','/api/webhooks/shiprocket',{body:{event_id:`r2-${++evSeq}-${crypto.randomBytes(3).toString('hex')}`,...body}});
    const put=(orderId,status,tok=FT)=>call('PUT',`/api/admin/orders/${orderId}/status`,{tok,body:{status}});
    // Evidence fixture in the R2 contract: record bound to the shipment, event linked by marker.
    let pr=0;
    const provider=async(awb,mapped,shipmentId,{linked=true,marker=true}={})=>{pr++;
      const rec=(await pool.query(`INSERT INTO shiprocket_webhook_events(event_key,awb_code,shipment_id,raw_status,mapped_status,payload,processed,processing_note) VALUES($1,$2,$3,'R2 fixture',$4,'{}'::jsonb,TRUE,'R2 fixture record') RETURNING id`,[`R2-PR-${pr}-${awb}-${mapped}`,awb,shipmentId?String(shipmentId):null,mapped])).rows[0];
      if(linked&&shipmentId)await pool.query(`INSERT INTO shipment_events(shipment_id,status,note,actor_type) VALUES($1,$2,$3,'shiprocket_webhook')`,[shipmentId,mapped,`R2 fixture ${marker?`[provider_record:${rec.id}]`:''}`]);
      return rec;};

    // ============ A. Correction 1 — every provider poll goes through the single transactional path.
    {const w=await build('A1',[{status:'OUT_FOR_DELIVERY',awb:'AWB-A1',sr:'SRA1'}]);
     setProvider({'AWB-A1':'In Transit'});
     const r=await call('POST','/api/admin/logistics/reconcile-tracking',{tok:FT});
     const s=await st(w.ships[0].id);
     t('A1 reconciler: stale In Transit on OUT_FOR_DELIVERY does NOT regress the shipment',s.status==='OUT_FOR_DELIVERY',[r.status,s.status]);
     t('A1 reconciler: stale poll held as an OPEN PROVIDER_STATE_REVIEW exception',(await exc(w.ships[0].id,'PROVIDER_STATE_REVIEW'))===1);}
    {const w=await build('A2',[{status:'SHIPPED',awb:'AWB-A2',sr:'SRA2'}]);
     setProvider({'AWB-A2':'Delivered'});
     await call('POST','/api/admin/logistics/reconcile-tracking',{tok:FT});
     t('A2 reconciler positive: forward Delivered is applied through the same path',(await st(w.ships[0].id)).status==='DELIVERED');}
    {const w=await build('A3',[{status:'RETURNED',awb:'AWB-A3',sr:'SRA3'}]);
     setProvider({'AWB-A3':'In Transit'});
     const r=await call('GET',`/api/orders/${w.order.id}/shipments/${w.ships[0].id}/tracking`,{bearer:CT});
     t('A3 customer tracking GET (reachable): stale In Transit after RETURNED does NOT regress it',r.status===200&&(await st(w.ships[0].id)).status==='RETURNED',[r.status,(await st(w.ships[0].id)).status]);
     t('A3 customer tracking GET: order stays RETURNED (customer-visible status)',(await ordSt(w.order.id))==='RETURNED');}
    {const w=await build('A4',[{status:'DELIVERED',awb:'AWB-A4',sr:'SRA4'}]);
     setProvider({'AWB-A4':'In Transit'});
     const r=await call('GET',`/api/orders/${w.order.id}/shipments/${w.ships[0].id}/tracking`,{bearer:CT});
     t('A4 customer tracking GET (reachable): stale In Transit after DELIVERED does NOT regress it',r.status===200&&(await st(w.ships[0].id)).status==='DELIVERED',[r.status,(await st(w.ships[0].id)).status]);}
    {const w=await build('A5',[{status:'PACKED',awb:'AWB-A5',sr:'SRA5',vendor:true}]);
     setProvider({'AWB-A5':null});
     const r=await call('GET',`/api/vendor/shipments/${w.ships[0].id}/shiprocket/track`,{bearer:VT});
     t('A5 vendor tracking GET (reachable): a missing provider status is NOT invented as IN_TRANSIT',[200,400].includes(r.status)&&(await st(w.ships[0].id)).status==='PACKED',[r.status,(await st(w.ships[0].id)).status]);}
    {const w=await build('A6',[{status:'DELIVERED',awb:'AWB-A6',sr:'SRA6',vendor:true}]);
     setProvider({'AWB-A6':'In Transit'});
     await call('GET',`/api/vendor/shipments/${w.ships[0].id}/shiprocket/track`,{bearer:VT});
     t('A6 vendor tracking GET (reachable): stale In Transit after DELIVERED does NOT regress it',(await st(w.ships[0].id)).status==='DELIVERED');}
    {const w=await build('A7',[{status:'DELIVERED',awb:'AWB-A7',sr:'SRA7'}]);
     setProvider({'AWB-A7':'In Transit'});
     const r=await call('POST',`/api/admin/logistics/shipments/${w.ships[0].id}/track`,{tok:FT});
     t('A7 admin poll: stale In Transit after DELIVERED held (no regression)',(await st(w.ships[0].id)).status==='DELIVERED',[r.status]);}
    {const w=await build('A9',[{status:'PACKED',awb:'AWB-A9',sr:'SRA9',vendor:true}]);
     setProvider({'AWB-A9':'In Transit'});
     await call('GET',`/api/vendor/shipments/${w.ships[0].id}/shiprocket/track`,{bearer:VT});
     const ev=await call('GET',`/api/vendor/shipments/${w.ships[0].id}/events`,{bearer:VT});
     t('A9 provider-applied change is recorded and visible to the vendor timeline',ev.status===200&&ev.raw.includes('Shiprocket tracking synchronized'),[ev.status]);
     t('A9 the internal provider-record marker is NOT exposed to the vendor',ev.status===200&&!ev.raw.includes('provider_record'),[ev.status]);}
    {const x=await build('A8x',[{status:'SHIPPED',awb:'AWB-A8',sr:'SRA8X'}]);const y=await build('A8y',[{status:'SHIPPED',sr:'SRA8Y'}]);
     await pool.query(`UPDATE order_shipments SET awb_code='AWB-A8' WHERE id=$1`,[y.ships[0].id]);
     setProvider({'AWB-A8':'Delivered'});
     const r=await call('GET',`/api/orders/${x.order.id}/shipments/${x.ships[0].id}/tracking`,{bearer:CT});
     t('A8 duplicate AWB poll: an AWB naming two shipments is refused, neither shipment changes',(await st(x.ships[0].id)).status==='SHIPPED'&&(await st(y.ships[0].id)).status==='SHIPPED',[r.status]);}

    // ============ B. Correction 2 — identifiers must agree on ONE shipment before anything is applied.
    {const a=await build('B1a',[{status:'SHIPPED',awb:'AWB-B1',sr:'SRB1A'}]);const b=await build('B1b',[{status:'SHIPPED',awb:'AWB-B1X',sr:'SRB1B'}]);
     const r=await wh({awb:'AWB-B1',shipment_id:'SRB1B',current_status:'Delivered'});
     t('B1 AWB of A + provider shipment id of B: conflict, A NOT delivered',(await st(a.ships[0].id)).status==='SHIPPED',[r.status,r.json&&r.json.code]);
     t('B1 conflict: B NOT delivered either',(await st(b.ships[0].id)).status==='SHIPPED');
     t('B1 conflict held for review with a generic code',r.status===202&&r.json&&r.json.code==='IDENTIFIER_CONFLICT',[r.status,r.json]);
     t('B1 conflict: no identifier of either shipment is returned to the provider',!r.raw.includes(b.ships[0].id)&&!r.raw.includes(a.ships[0].id)&&!r.raw.includes(b.order.id)&&!r.raw.includes(a.order.id));}
    {const a=await build('B2a',[{status:'SHIPPED',awb:'AWB-B2',sr:'SRB2A'}]);const other=await build('B2b',[{status:'SHIPPED',sr:'SRB2B'}]);
     const r=await wh({awb:'AWB-B2',order_id:other.order.order_number,current_status:'Delivered'});
     t('B2 AWB of A + order reference of a different order: conflict, A unchanged',(await st(a.ships[0].id)).status==='SHIPPED'&&r.status===202,[r.status,r.json&&r.json.code]);}
    {const a=await build('B3a',[{status:'SHIPPED',awb:'AWB-B3A',sr:'SRB3A'}]);const b=await build('B3b',[{status:'SHIPPED',sr:'SRB3B'}]);
     const r=await wh({awb:'AWB-UNKNOWN-B3',shipment_id:'SRB3B',current_status:'Delivered'});
     t('B3 unknown AWB with a known provider shipment id: conflict, B unchanged (no silent fallback)',(await st(b.ships[0].id)).status==='SHIPPED'&&r.status===202,[r.status,r.json&&r.json.code]);}
    {const a=await build('B4',[{status:'SHIPPED',awb:'AWB-B4',sr:'SRB4'}]);
     const r=await wh({awb:'AWB-B4',current_status:'Delivered'});
     t('B4 positive: AWB only (optional identifiers missing) applies normally',r.status===200&&(await st(a.ships[0].id)).status==='DELIVERED',[r.status]);}
    {const a=await build('B5',[{status:'SHIPPED',awb:'AWB-B5',sr:'SRB5'}]);
     const r=await wh({awb:'AWB-B5',shipment_id:'SRB5',order_id:a.order.order_number,current_status:'Delivered'});
     t('B5 positive: every supplied identifier agrees on the shipment, applied',r.status===200&&(await st(a.ships[0].id)).status==='DELIVERED',[r.status,r.json]);}
    {const a=await build('B6',[{status:'SHIPPED',sr:'SRB6'}]);
     const r=await wh({shipment_id:'SRB6',current_status:'Delivered'});
     t('B6 positive: provider shipment id alone (AWB missing) applies normally',r.status===200&&(await st(a.ships[0].id)).status==='DELIVERED',[r.status]);}
    {const a=await build('B7a',[{status:'SHIPPED',awb:'AWB-DUP-B7'}]);const b=await build('B7b',[{status:'SHIPPED',awb:'AWB-DUP-B7'}]);
     const r=await wh({awb:'AWB-DUP-B7',current_status:'Delivered'});
     t('B7 duplicate AWB ownership on webhook: ambiguous, neither shipment changes',(await st(a.ships[0].id)).status==='SHIPPED'&&(await st(b.ships[0].id)).status==='SHIPPED'&&r.status===202,[r.status,r.json&&r.json.code]);}
    {const a=await build('B8',[{status:'SHIPPED',awb:'AWB-B8',sr:'SRB8A'}]);const b=await build('B8b',[{status:'SHIPPED',sr:'SRB8B'}]);
     const eid='r2-b8-same-event';
     const first=await wh({event_id:eid,awb:'AWB-B8',shipment_id:'SRB8B',current_status:'Delivered'});
     const second=await wh({event_id:eid,awb:'AWB-B8',shipment_id:'SRB8B',current_status:'Delivered'});
     t('B8 replayed conflicting event: no state change on the first delivery or the replay',(await st(a.ships[0].id)).status==='SHIPPED'&&(await st(b.ships[0].id)).status==='SHIPPED',[first.status,second.status]);
     t('B8 duplicate provider event id is acknowledged as duplicate',second.status===200&&second.json&&second.json.duplicate===true,[second.status]);}
    {const a=await build('B9',[{status:'SHIPPED',awb:'AWB-B9',sr:'SRB9A'}]);const b=await build('B9b',[{status:'SHIPPED',sr:'SRB9B'}]);
     const eid='r2-b9-held';
     await wh({event_id:eid,awb:'AWB-B9',shipment_id:'SRB9B',current_status:'Delivered'});
     const row=(await pool.query(`SELECT id FROM shiprocket_webhook_events WHERE event_key=$1`,[`event:${eid}`])).rows[0];
     const retry=await call('POST',`/api/admin/logistics/shiprocket-webhooks/${row.id}/retry`,{tok:FT});
     t('B9 admin replay of a held conflicting event cannot apply it by priority',(await st(a.ships[0].id)).status==='SHIPPED'&&(await st(b.ships[0].id)).status==='SHIPPED',[retry.status,retry.json&&retry.json.result&&retry.json.result.reason]);}
    {const a=await build('B10',[{status:'SHIPPED',awb:'AWB-B10',sr:'SRB10A'}]);const b=await build('B10b',[{status:'SHIPPED',sr:'SRB10B'}]);
     await wh({awb:'AWB-B10',shipment_id:'SRB10B',current_status:'Delivered'});
     t('B10 conflict recorded as an internal exception on the AWB owner',(await exc(a.ships[0].id,'PROVIDER_IDENTIFIER_CONFLICT'))===1);
     t('B10 conflict exception is not recorded on the unrelated shipment',(await exc(b.ships[0].id,'PROVIDER_IDENTIFIER_CONFLICT'))===0);}

    // ============ C. Correction 3 — evidence belongs to THIS shipment, THIS AWB, THIS record, and is unambiguous.
    {const a=await build('C1a',[{status:'PACKED',awb:'AWB-C1'}]);const b=await build('C1b',[{status:'PACKED'}]);
     await pool.query(`UPDATE order_shipments SET awb_code='AWB-C1' WHERE id=$1`,[b.ships[0].id]);
     await provider('AWB-C1','SHIPPED',a.ships[0].id);
     const r=await put(a.order.id,'SHIPPED');
     t('C1 duplicate AWB: admin SHIPPED with evidence on an ambiguous AWB is refused',r.status===409&&(r.code==='EVIDENCE_AMBIGUOUS_OWNERSHIP'||r.code==='EVIDENCE_REQUIRED'),[r.status,r.code]);
     t('C1 refusal changes nothing',(await st(a.ships[0].id)).status==='PACKED');}
    {const a=await build('C2',[{status:'PACKED',awb:'AWB-C2'}]);const other=await build('C2o',[{status:'PACKED',awb:'AWB-C2-OTHER'}]);
     // A processed record for this AWB that is bound to a DIFFERENT shipment, plus a loose shipment event on A.
     await pool.query(`INSERT INTO shiprocket_webhook_events(event_key,awb_code,shipment_id,raw_status,mapped_status,payload,processed,processing_note) VALUES('R2-C2-FOREIGN','AWB-C2',$1,'R2 foreign','SHIPPED','{}'::jsonb,TRUE,'R2 foreign record')`,[String(other.ships[0].id)]);
     await pool.query(`INSERT INTO shipment_events(shipment_id,status,note,actor_type) VALUES($1,'SHIPPED','loose link','shiprocket_webhook')`,[a.ships[0].id]);
     const r=await put(a.order.id,'SHIPPED');
     t('C2 record bound to another shipment is not evidence for this shipment',r.status===409&&(await st(a.ships[0].id)).status==='PACKED',[r.status,r.code]);}
    {const a=await build('C3',[{status:'PACKED',awb:'AWB-C3'}]);
     await provider('AWB-C3','SHIPPED',a.ships[0].id,{linked:false});
     await pool.query(`INSERT INTO shipment_events(shipment_id,status,note,actor_type) VALUES($1,'SHIPPED','no provider marker','shiprocket_webhook')`,[a.ships[0].id]);
     const r=await put(a.order.id,'SHIPPED');
     t('C3 an event without the provider-record marker is not a link to that record',r.status===409&&(await st(a.ships[0].id)).status==='PACKED',[r.status,r.code]);}
    {const a=await build('C4',[{status:'PACKED',awb:'AWB-C4',sr:'SRC4'}]);
     await wh({awb:'AWB-C4',current_status:'In Transit'});
     await pool.query(`UPDATE order_shipments SET status='PACKED' WHERE id=$1`,[a.ships[0].id]);
     await pool.query(`UPDATE order_items SET fulfillment_status='PACKED' WHERE id=$1`,[a.ships[0].item]);
     await pool.query(`UPDATE orders SET status='PACKED' WHERE id=$1`,[a.order.id]);
     const r=await put(a.order.id,'SHIPPED');
     t('C4 positive: webhook-recorded evidence (marker and binding written by the apply path) satisfies the admin override',r.status===200&&(await st(a.ships[0].id)).status==='SHIPPED',[r.status,r.code]);}

    // ============ D. Regression — behaviour that must hold on both R1 and R2.
    {const a=await build('D1',[{status:'DELIVERED',awb:'AWB-D1',sr:'SRD1'}]);
     const r=await wh({awb:'AWB-D1',current_status:'In Transit'});
     t('D1 live webhook: stale In Transit after DELIVERED held for review',r.status===202&&(await st(a.ships[0].id)).status==='DELIVERED',[r.status]);}
    {const a=await build('D2',[{status:'SHIPPED',awb:'AWB-D2',sr:'SRD2'}]);
     const r=await wh({awb:'AWB-D2',current_status:'RTO Delivered'});
     t('D2 RTO from SHIPPED applies: shipment RETURNED, order RETURNED, cancellation not allowed',r.status===200&&(await st(a.ships[0].id)).status==='RETURNED'&&(await ordSt(a.order.id))==='RETURNED');
     const pol=await call('GET',`/api/orders/${a.order.id}/action-policy`,{bearer:CT});
     t('D2 cancellation blocked for the returned order',pol.status===200&&pol.json.policy.cancellation_allowed===false,[pol.status]);}
    {const a=await build('D3',[{status:'SHIPPED',awb:'AWB-D3',sr:'SRD3'}]);
     const r=await put(a.order.id,'REFUNDED');
     t('D3 MONEY_DISABLED: REFUNDED label refused (403)',r.status===403&&r.code==='MONEY_DISABLED',[r.status,r.code]);}
    {const r=await call('POST','/api/orders/00000000-0000-0000-0000-000000000000/returns/items',{bearer:CT,headers:{'idempotency-key':'r2-key-000000000001'},body:{items:[],reason_code:'OTHER'}});
     t('D4 Shop S3 closure: customer return write stays closed (404 SHOP_FEATURE_DISABLED)',r.status===404&&r.code==='SHOP_FEATURE_DISABLED',[r.status,r.code]);
     const v=await call('PUT','/api/vendor/orders/00000000-0000-0000-0000-000000000000/status',{body:{status:'SHIPPED'}});
     t('D4 Shop S3 closure: vendor order write stays closed (404)',v.status===404&&v.code==='SHOP_FEATURE_DISABLED',[v.status,v.code]);}
    {const x=await call('PUT','/api/admin/orders/00000000-0000-0000-0000-000000000000/status',{body:{status:'SHIPPED'}});
     t('D5 unauthenticated admin write → 401',x.status===401,[x.status]);}
  }catch(e){fail++;console.log('FAIL harness exception',e&&e.stack||e);}
  A.srv.kill();await sleep(800);await pool.end();await orgPool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`shop-fulfill-sec01-r2-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
