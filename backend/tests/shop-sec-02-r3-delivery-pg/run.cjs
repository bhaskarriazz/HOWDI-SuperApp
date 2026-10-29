#!/usr/bin/env node
// SHOP-SEC-02-R3 — PostgreSQL proof for the HOWDI-delivery admin override: explicit mapping, forward-only transitions,
// stale/backward rejection, PACKED false-success prevention, concurrency, multi-shipment stages, forced failures and
// post-write verification. Real server.js, disposable database, synthetic rows only. No provider, MONEY stays disabled.
//   SEC02_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/shop-sec-02-r3-delivery-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const H=require('../../howdi-delivery-transitions.cjs');
const base0=process.env.SEC02_PG_URL;if(!base0){console.error('SEC02_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,600));}};
const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_sec02r3_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db+'_org';const orgPool=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7}]);const pool=new Pool({connectionString:withDb(db)});
  const KEY=crypto.randomBytes(32).toString('hex');
  const boot=async()=>{const port=await freePort();let log='';const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED:'1',ADMIN_USERNAME:'r3shared',ADMIN_PASSWORD:'r3pw-'+KEY.slice(0,8),NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:KEY},stdio:['ignore','pipe','pipe']});
    srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});const base='http://127.0.0.1:'+port;let up=false;
    for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
    return {srv,base,up,log:()=>log};};
  const A=await boot();t('server up',A.up,A.log().slice(-300));
  const api=async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(A.base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const code=(r)=>r.json&&r.json.code;
  const session=async(staffId)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const r=await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW()) RETURNING id`,[sha(raw),staffId]);return {tok:raw,id:r.rows[0].id};};
  try{
    const Fid=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status) VALUES('STF-R3F01','f@example.test','Founder','founder','active') RETURNING id`)).rows[0].id);
    for(const a of TEMPLATES.founder.actions.filter((x)=>!CATALOG[x].money))await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`,[Fid,a]);
    const F=await session(Fid);
    const uid=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('Synthetic','r3@example.test','+910000000004','x') RETURNING id`)).rows[0].id);

    // fixture: order (PENDING payment) with one HOWDI shipment + one item per entry in shipStates; order status derived from items
    let seq=0;
    const build=async(label,shipStates)=>{
      seq++;const itemStates=shipStates;
      const derived=H.orderStatusFromItemStates(itemStates);
      const o=(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES($1,$2,$3,'PENDING',100) RETURNING *`,[`R3-${label}-${seq}`,uid,derived])).rows[0];
      const ships=[];
      for(const st of shipStates){
        const it=(await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,fulfillment_status) VALUES($1,'Synthetic item',1,10,10,$2) RETURNING id`,[o.id,st])).rows[0];
        const sh=(await pool.query(`INSERT INTO order_shipments(order_id,dispatch_owner_type,status,delivery_method) VALUES($1,'HOWDI',$2,'howdi_delivery') RETURNING *`,[o.id,st])).rows[0];
        await pool.query(`INSERT INTO order_shipment_items(shipment_id,order_item_id) VALUES($1,$2)`,[sh.id,it.id]);
        // SHOP-FULFILL-SEC-01-R1 fixture: SHIPPED/DELIVERED now need provider evidence (a processed provider record for the
        // AWB plus a linked provider shipment_events row). Fixtures supply that evidence so these R3 tests keep exercising
        // the planner, atomicity and audit. Evidence-negative cases are covered by the R1 suite.
        const awb=`R3AWB-${seq}-${ships.length}`;
        await pool.query(`UPDATE order_shipments SET awb_code=$1 WHERE id=$2`,[awb,sh.id]);
        for(const ps of ['SHIPPED','DELIVERED']){
          const fixRec=(await pool.query(`INSERT INTO shiprocket_webhook_events(event_key,awb_code,shipment_id,raw_status,mapped_status,payload,processed,processing_note) VALUES($1,$2,$3,'R3 fixture',$4,'{}'::jsonb,TRUE,'R3 fixture provider evidence') RETURNING id`,[`R3-FIX-${awb}-${ps}`,awb,String(sh.id),ps])).rows[0];
          await pool.query(`INSERT INTO shipment_events(shipment_id,status,note,actor_type) VALUES($1,$2,'R3 fixture provider evidence [provider_record:${fixRec.id}]','shiprocket_webhook')`,[sh.id,ps]);
        }
        ships.push({id:sh.id,item:it.id,initial:st});
      }
      return {order:o,ships};
    };
    const SNAP=`SELECT
      (SELECT md5(coalesce(string_agg(t::text,'|' ORDER BY t::text),'')) FROM orders t) o,
      (SELECT md5(coalesce(string_agg(t::text,'|' ORDER BY t::text),'')) FROM order_shipments t) s,
      (SELECT md5(coalesce(string_agg(t::text,'|' ORDER BY t::text),'')) FROM order_items t) i,
      (SELECT count(*) FROM shipment_events) e,(SELECT count(*) FROM user_notifications) n,
      (SELECT count(*) FROM howdi_staff_audit WHERE action LIKE 'ORDER_STATUS_OVERRIDE%') a,
      (SELECT count(*) FROM payment_refunds) pr,(SELECT count(*) FROM payment_transactions) pt`;
    const snap=async()=>JSON.parse(JSON.stringify((await pool.query(SNAP)).rows[0]));
    const same=(x,y)=>['o','s','i','e','n','pr','pt'].every((k)=>String(x[k])===String(y[k]));
    const audits=async(order)=>(await pool.query(`SELECT action,actor_staff_id,session_id,metadata FROM howdi_staff_audit WHERE action LIKE 'ORDER_STATUS_OVERRIDE%' AND metadata->>'order_id'=$1 ORDER BY id`,[String(order.id)])).rows;
    const shipStatus=async(ids)=>(await pool.query(`SELECT id,status FROM order_shipments WHERE id=ANY($1::uuid[]) ORDER BY id`,[ids])).rows;
    const itemStatus=async(ids)=>(await pool.query(`SELECT id,UPPER(fulfillment_status) fs FROM order_items WHERE id=ANY($1::uuid[]) ORDER BY id`,[ids])).rows;
    const orderSt=async(id)=>(await pool.query(`SELECT status,payment_status FROM orders WHERE id=$1`,[id])).rows[0];
    // Fixture provider-evidence rows (note 'R3 fixture provider evidence') are not transitions and are excluded here.
    const events=async(shipId)=>(await pool.query(`SELECT status FROM shipment_events WHERE shipment_id=$1 AND COALESCE(note,'') NOT LIKE 'R3 fixture provider%' ORDER BY created_at,id`,[shipId])).rows.map((x)=>x.status);
    const put=(o,status,tok=F.tok)=>api('PUT',`/api/admin/orders/${o.id}/status`,{tok,body:{status}});
    const failOn=async(name,table,sqlWhen)=>{await pool.query(`CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger AS $$ BEGIN IF ${sqlWhen} THEN RAISE EXCEPTION '${name} forced'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);await pool.query(`CREATE TRIGGER ${name}_trg BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION ${name}()`);};
    const dropFail=async(name,table)=>{await pool.query(`DROP TRIGGER IF EXISTS ${name}_trg ON ${table}`);};
    const expectNoWrite=async(label,before,r,codeWanted)=>{const after=await snap();t(label+' → '+codeWanted,r.status>=400&&code(r)===codeWanted,[r.status,code(r)]);t(label+': zero writes',same(before,after),{before,after});};

    // ===== 1. forward progression ACCEPTED → PACKED → SHIPPED → OUT_FOR_DELIVERY → DELIVERED (single shipment)
    let w=await build('FWD',['ACCEPTED']);let r=await put(w.order,'PACKED');
    t('ACCEPTED → PACKED: 200 changed (no false success)',r.status===200&&r.json.changed===true&&r.json.synchronizedShipments===1,[r.status,r.text.slice(0,200)]);
    t('PACKED persisted on shipment and item and derived order',(await shipStatus([w.ships[0].id]))[0].status==='PACKED'&&(await itemStatus([w.ships[0].item]))[0].fs==='PACKED'&&(await orderSt(w.order.id)).status==='PACKED');
    t('PACKED event recorded',JSON.stringify(await events(w.ships[0].id))==='["PACKED"]',await events(w.ships[0].id));
    for(const s of ['SHIPPED','OUT_FOR_DELIVERY','DELIVERED']){r=await put(w.order,s);t(`forward → ${s} 200 changed`,r.status===200&&r.json.changed===true,[s,r.status,r.text.slice(0,160)]);}
    t('full chain persisted: DELIVERED shipment, DELIVERED items, DELIVERED order',(await shipStatus([w.ships[0].id]))[0].status==='DELIVERED'&&(await itemStatus([w.ships[0].item]))[0].fs==='DELIVERED'&&(await orderSt(w.order.id)).status==='DELIVERED');
    t('full chain events in order',JSON.stringify(await events(w.ships[0].id))==='["PACKED","SHIPPED","OUT_FOR_DELIVERY","DELIVERED"]',await events(w.ships[0].id));
    let a=await audits(w.order);t('four APPLIED rows, each with actual from→to',a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_APPLIED').length===4&&a[0].metadata.changed_shipments[0].from==='ACCEPTED'&&a[0].metadata.changed_shipments[0].to==='PACKED',a.map((x)=>x.action));
    r=await put(w.order,'DELIVERED');t('repeat DELIVERED → idempotent NOOP (200 changed:false, no APPLIED)',r.status===200&&r.json.changed===false&&r.json.idempotent===true&&r.json.synchronizedShipments===0,[r.status,r.text.slice(0,160)]);

    // ===== 2. intermediate states are recorded, never skipped silently
    w=await build('JUMP',['ACCEPTED']);r=await put(w.order,'SHIPPED');
    t('ACCEPTED → SHIPPED jump: 200 changed',r.status===200&&r.json.changed===true,[r.status,r.text.slice(0,160)]);
    t('jump records intermediate PACKED then SHIPPED events',JSON.stringify(await events(w.ships[0].id))==='["PACKED","SHIPPED"]',await events(w.ships[0].id));
    a=await audits(w.order);t('jump APPLIED lists intermediates',a[0].metadata.changed_shipments[0].intermediates.join()==='PACKED',a[0]&&a[0].metadata);

    // ===== 3. unmapped order labels fail closed on HOWDI orders
    w=await build('UNMAP',['ACCEPTED']);let before=await snap();
    r=await put(w.order,'PLACED');await expectNoWrite('PLACED on HOWDI order',before,r,'UNMAPPED_STATUS_FOR_HOWDI_DELIVERY');
    r=await put(w.order,'PROCESSING');await expectNoWrite('PROCESSING on HOWDI order',before,r,'UNMAPPED_STATUS_FOR_HOWDI_DELIVERY');
    r=await put(w.order,'NOT_A_STATUS');t('unknown label → 400 INVALID_ORDER_STATUS, no writes',r.status===400&&code(r)==='INVALID_ORDER_STATUS'&&same(before,await snap()),[r.status,code(r)]);
    t('no APPLIED or NOOP row for refused unmapped labels',(await audits(w.order)).length===0);

    // ===== 4. unknown / unmapped shipment state fails closed (no mapping ⇒ no transition)
    w=await build('WEIRD',['WEIRD_STATE']);before=await snap();
    r=await put(w.order,'PACKED');await expectNoWrite('unmapped shipment state',before,r,'UNMAPPED_SHIPMENT_STATE');

    // ===== 5. backward and lateral transitions are rejected
    w=await build('BACK',['OUT_FOR_DELIVERY']);before=await snap();
    r=await put(w.order,'SHIPPED');await expectNoWrite('OUT_FOR_DELIVERY → SHIPPED',before,r,'INVALID_STATUS_TRANSITION');
    w=await build('LAT',['READY_TO_PACK']);before=await snap();
    r=await put(w.order,'CONFIRMED');await expectNoWrite('READY_TO_PACK → ACCEPTED (lateral)',before,r,'INVALID_STATUS_TRANSITION');
    w=await build('PRE',['PENDING_ACCEPTANCE']);r=await put(w.order,'PACKED');
    t('PENDING_ACCEPTANCE → PACKED (forward from pre-chain) 200, ACCEPTED intermediate recorded',r.status===200&&JSON.stringify(await events(w.ships[0].id))==='["ACCEPTED","PACKED"]',[r.status,await events(w.ships[0].id)]);

    // ===== 6. terminal conflicts and branch states
    w=await build('TERM',['DELIVERED']);before=await snap();
    r=await put(w.order,'CANCELLED');await expectNoWrite('DELIVERED contradicted by CANCELLED',before,r,'SHIPMENT_STATE_CONFLICT');
    r=await put(w.order,'SHIPPED');await expectNoWrite('DELIVERED → SHIPPED (backward from terminal)',before,r,'INVALID_STATUS_TRANSITION');
    w=await build('CANC',['PACKED']);r=await put(w.order,'CANCELLED');
    t('PACKED → CANCELLED (branch) 200 with no intermediates',r.status===200&&JSON.stringify(await events(w.ships[0].id))==='["CANCELLED"]',[r.status,await events(w.ships[0].id)]);
    r=await put(w.order,'PACKED');t('CANCELLED → PACKED rejected (terminal conflict), no change',r.status===409&&code(r)==='SHIPMENT_STATE_CONFLICT'&&(await shipStatus([w.ships[0].id]))[0].status==='CANCELLED',[r.status,code(r)]);

    // ===== 7. multiple shipments at different lifecycle stages
    w=await build('MULTI',['ACCEPTED','PACKED','SHIPPED','OUT_FOR_DELIVERY']);before=await snap();
    r=await put(w.order,'SHIPPED');await expectNoWrite('mixed stages: SHIPPED rejected because one shipment is ahead (OFD)',before,r,'INVALID_STATUS_TRANSITION');
    t('mixed stages rejection lists the offending shipment only',Array.isArray(r.json.shipments)&&r.json.shipments.length===1&&r.json.shipments[0].shipment_id===w.ships[3].id,r.json&&r.json.shipments);
    r=await put(w.order,'DELIVERED');
    t('mixed stages → DELIVERED: 200, synchronizedShipments = 4 (every shipment actually changed)',r.status===200&&r.json.synchronizedShipments===4&&r.json.changedShipments.length===4,[r.status,r.text.slice(0,200)]);
    t('mixed stages: all shipments and items DELIVERED',(await shipStatus(w.ships.map((x)=>x.id))).every((x)=>x.status==='DELIVERED')&&(await itemStatus(w.ships.map((x)=>x.item))).every((x)=>x.fs==='DELIVERED'));
    a=await audits(w.order);const ch=a.find((x)=>x.action==='ORDER_STATUS_OVERRIDE_APPLIED').metadata.changed_shipments;
    const exp={[w.ships[0].id]:'PACKED,SHIPPED,OUT_FOR_DELIVERY',[w.ships[1].id]:'SHIPPED,OUT_FOR_DELIVERY',[w.ships[2].id]:'OUT_FOR_DELIVERY',[w.ships[3].id]:''};
    t('APPLIED: all four shipments changed (OFD→DELIVERED included), intermediates exact per shipment',ch.length===4&&ch.every((x)=>(x.intermediates||[]).join()===exp[x.shipment_id]),ch.map((x)=>[x.from,x.to,x.intermediates]));
    t('APPLIED: unchanged_shipments = 0 when every shipment moved',a.find((x)=>x.action==='ORDER_STATUS_OVERRIDE_APPLIED').metadata.unchanged_shipments===0);
    r=await put(w.order,'DELIVERED');t('mixed stages repeat → NOOP',r.status===200&&r.json.changed===false,[r.status]);

    // ===== 8. twelve identical concurrent requests
    w=await build('CONC12',['ACCEPTED','PACKED']);
    const res12=await Promise.all(Array.from({length:12},()=>put(w.order,'DELIVERED')));
    const ok=res12.filter((x)=>x.status===200&&x.json.changed===true).length,nop=res12.filter((x)=>x.status===200&&x.json.changed===false).length,other=res12.filter((x)=>!(x.status===200)).map((x)=>[x.status,code(x)]);
    t('12 identical concurrent → 1 changed, 11 idempotent, 0 other',ok===1&&nop===11&&other.length===0,{ok,nop,other});
    a=await audits(w.order);
    t('12 concurrent: exactly one APPLIED and 11 NOOP rows',a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_APPLIED').length===1&&a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_NOOP').length===11,a.map((x)=>x.action).join());
    t('12 concurrent: each shipment has exactly its intermediate + final events, no duplicates',JSON.stringify(await events(w.ships[0].id))==='["PACKED","SHIPPED","OUT_FOR_DELIVERY","DELIVERED"]'&&JSON.stringify(await events(w.ships[1].id))==='["SHIPPED","OUT_FOR_DELIVERY","DELIVERED"]',[await events(w.ships[0].id),await events(w.ships[1].id)]);

    // ===== 9. concurrent SHIPPED vs OUT_FOR_DELIVERY (valid forward vs stale)
    w=await build('RACE',['PACKED']);
    const race=await Promise.all([put(w.order,'SHIPPED'),put(w.order,'OUT_FOR_DELIVERY')]);
    const bad=race.filter((x)=>!((x.status===200&&x.json.changed===true)||(x.status===409&&code(x)==='INVALID_STATUS_TRANSITION')));
    t('SHIPPED vs OFD: each reply is an applied forward step or INVALID_STATUS_TRANSITION (no 500, no false success)',bad.length===0,race.map((x)=>[x.status,code(x)]));
    t('SHIPPED vs OFD: final state is OUT_FOR_DELIVERY (never SHIPPED after OFD)',(await shipStatus([w.ships[0].id]))[0].status==='OUT_FOR_DELIVERY'&&(await orderSt(w.order.id)).status==='OUT_FOR_DELIVERY');
    t('SHIPPED vs OFD: event log is exactly the forward sequence, whichever order committed',JSON.stringify(await events(w.ships[0].id))==='["SHIPPED","OUT_FOR_DELIVERY"]',await events(w.ships[0].id));

    // ===== 10. PACKED false-success: changed:true only when the persisted state actually moved
    w=await build('FS',['ACCEPTED','ACCEPTED']);
    r=await put(w.order,'PACKED');
    const persisted=(await shipStatus(w.ships.map((x)=>x.id))).every((x)=>x.status==='PACKED');
    t('PACKED reply true iff persisted (both shipments PACKED, synchronizedShipments 2)',r.status===200&&r.json.changed===true&&r.json.synchronizedShipments===2&&persisted,[r.status,r.json&&r.json.synchronizedShipments]);

    // ===== 11. forced outcome-audit failure → zero committed mutations
    w=await build('OUTAUD',['ACCEPTED','PACKED']);before=await snap();
    await failOn('r3_fail_outcome','howdi_staff_audit',`NEW.action='ORDER_STATUS_OVERRIDE_APPLIED'`);
    r=await put(w.order,'SHIPPED');
    await dropFail('r3_fail_outcome','howdi_staff_audit');
    t('outcome-audit failure → 500, no success reported',r.status===500,[r.status]);
    const afterOut=await snap();
    t('outcome-audit failure: database content identical (zero committed mutations; FAILED row is the only new audit)',afterOut.o===before.o&&afterOut.s===before.s&&afterOut.i===before.i&&afterOut.e===before.e&&afterOut.n===before.n,{before,afterOut});
    a=await audits(w.order);t('outcome-audit failure: only a FAILED record remains',a.length===1&&a[0].action==='ORDER_STATUS_OVERRIDE_FAILED',a.map((x)=>x.action));

    // ===== 12. second-shipment event failure (intermediate event on shipment 2) → zero committed mutations
    w=await build('TWOFAIL',['ACCEPTED','ACCEPTED']);before=await snap();
    await failOn('r3_fail_second','shipment_events',`NEW.shipment_id='${w.ships[1].id}' AND NEW.status='PACKED'`);
    r=await put(w.order,'SHIPPED');
    await dropFail('r3_fail_second','shipment_events');
    t('second-shipment event failure → 500',r.status===500,[r.status]);
    const afterTwo=await snap();
    t('second-shipment failure: zero committed mutations (first shipment rolled back too)',afterTwo.o===before.o&&afterTwo.s===before.s&&afterTwo.i===before.i&&afterTwo.e===before.e,{before,afterTwo});
    t('second-shipment failure: both shipments still ACCEPTED',(await shipStatus(w.ships.map((x)=>x.id))).every((x)=>x.status==='ACCEPTED'));

    // ===== 13. single-shipment success and failure
    w=await build('SOK',['PACKED']);r=await put(w.order,'SHIPPED');
    t('single shipment success: 200, synchronizedShipments 1, APPLIED with real from/to',r.status===200&&r.json.synchronizedShipments===1&&(await audits(w.order))[0].metadata.changed_shipments[0].to==='SHIPPED',[r.status]);
    w=await build('SFAIL',['PACKED']);before=await snap();
    await failOn('r3_fail_one','shipment_events',`NEW.shipment_id='${w.ships[0].id}'`);
    r=await put(w.order,'SHIPPED');await dropFail('r3_fail_one','shipment_events');
    t('single shipment failure: 500 and zero committed mutations',r.status===500&&same(before,await snap()),[r.status]);

    // ===== 14. post-write verification fails closed: derived order corrupted by a trigger ⇒ rollback, no APPLIED
    w=await build('VERIFY',['ACCEPTED']);before=await snap();
    await pool.query(`CREATE OR REPLACE FUNCTION r3_corrupt_order() RETURNS trigger AS $$ BEGIN IF NEW.id='${w.order.id}' AND NEW.status='PACKED' THEN NEW.status:='PROCESSING'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER r3_corrupt_order_trg BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION r3_corrupt_order()`);
    r=await put(w.order,'PACKED');
    await pool.query(`DROP TRIGGER IF EXISTS r3_corrupt_order_trg ON orders`);
    t('verification mismatch → 500, no success reported',r.status===500,[r.status]);
    t('verification mismatch: zero committed mutations',same(before,await snap()));

    // ===== 15. guards, auth and regressions (refund states, paid guard, Step A org scope, R1 shared session)
    w=await build('GUARD',['ACCEPTED']);await pool.query(`UPDATE orders SET payment_status='PAID' WHERE id=$1`,[w.order.id]);before=await snap();
    r=await put(w.order,'CANCELLED');t('paid order CANCELLED → 409 PAID_ORDER_REQUIRES_REFUND_WORKFLOW, no writes',r.status===409&&code(r)==='PAID_ORDER_REQUIRES_REFUND_WORKFLOW'&&same(before,await snap()),[r.status,code(r)]);
    r=await put(w.order,'PACKED');t('paid order PACKED still allowed through the delivery chain',r.status===200,[r.status]);
    w=await build('REFUNDGATE',['ACCEPTED']);before=await snap();
    r=await put(w.order,'REFUNDED');t('refund state → 403 MONEY_DISABLED, no writes',r.status===403&&code(r)==='MONEY_DISABLED'&&same(before,await snap()),[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${w.order.id}/status`,{tok:'not-a-session',body:{status:'PACKED'}});t('invalid token 401',r.status===401,r.status);
    r=await api('PUT',`/api/admin/orders/00000000-0000-0000-0000-000000000000/status`,{tok:F.tok,body:{status:'PACKED'}});t('unknown order 404',r.status===404,r.status);
    const O7=await session(Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,organization_id) VALUES('STF-R3O07','o7@example.test','Ops7','operations','active',7) RETURNING id`)).rows[0].id));
    await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES((SELECT id FROM howdi_staff WHERE staff_code='STF-R3O07'),'orders.manage',7)`);
    r=await api('PUT',`/api/admin/orders/${w.order.id}/status?organization_id=7`,{tok:O7.tok,body:{status:'PACKED'}});t('Step A regression: org-scoped denied FORBIDDEN',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    const sh=(await api('POST','/api/admin/login',{body:{username:'r3shared',password:'r3pw-'+KEY.slice(0,8)}})).json.token;
    r=await api('PUT',`/api/admin/orders/${w.order.id}/status`,{tok:sh,body:{status:'PACKED'}});t('R1 regression: shared session denied',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);
    t('no TypeError/ReferenceError in server log',!/TypeError|ReferenceError/.test(A.log()),A.log().split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e&&e.stack||e);console.log('SERVER_EXIT',A.srv.exitCode);console.log(A.log().slice(-3000));}
  A.srv.kill();await sleep(800);await pool.end();await orgPool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`shop-sec-02-r3-delivery-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
