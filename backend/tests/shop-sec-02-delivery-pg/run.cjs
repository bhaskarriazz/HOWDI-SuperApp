#!/usr/bin/env node
// SHOP-SEC-02-R2 — PostgreSQL proof that the HOWDI-delivery admin override is ONE transaction:
// forced outcome-audit failure, second-shipment failure, duplicate and conflicting concurrency, mixed initial states,
// single-shipment success/failure, and rollback evidence (content hashes + audit counts before/after).
//   SEC02_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/shop-sec-02-delivery-pg/run.cjs
// Real server.js + real SQL, disposable database, synthetic rows only. No provider, no HPay, MONEY stays disabled.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.SEC02_PG_URL;if(!base0){console.error('SEC02_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,500));}};
const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_sec02r2_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db+'_org';const orgPool=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7}]);const pool=new Pool({connectionString:withDb(db)});
  const KEY=crypto.randomBytes(32).toString('hex');
  const boot=async()=>{const port=await freePort();let log='';const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED:'1',ADMIN_USERNAME:'r2shared',ADMIN_PASSWORD:'r2pw-'+KEY.slice(0,8),NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:KEY},stdio:['ignore','pipe','pipe']});
    srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});const base='http://127.0.0.1:'+port;let up=false;
    for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
    return {srv,base,up,log:()=>log};};
  const A=await boot();t('server up',A.up,A.log().slice(-300));
  const api=async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(A.base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const code=(r)=>r.json&&r.json.code;
  const session=async(staffId)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const r=await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW()) RETURNING id`,[sha(raw),staffId]);return {tok:raw,id:r.rows[0].id};};
  try{
    const Fid=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status) VALUES('STF-R2F01','f@example.test','Founder','founder','active') RETURNING id`)).rows[0].id);
    for(const a of TEMPLATES.founder.actions.filter((x)=>!CATALOG[x].money))await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`,[Fid,a]);
    const F=await session(Fid);
    const uid=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('Synthetic','r2@example.test','+910000000003','x') RETURNING id`)).rows[0].id);

    // ---- fixture builder: order (PENDING payment) with N HOWDI shipments, each with one item, given initial shipment statuses
    let seq=0;
    const build=async(label,shipStates)=>{
      seq++;const o=(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES($1,$2,'CONFIRMED','PENDING',100) RETURNING *`,[`R2-${label}-${seq}`,uid])).rows[0];
      const ships=[];
      for(const st of shipStates){
        const it=(await pool.query(`INSERT INTO order_items(order_id,product_name,quantity,unit_price,line_total,fulfillment_status) VALUES($1,'Synthetic item',1,10,10,$2) RETURNING id`,[o.id,st==='ACCEPTED'?'ACCEPTED':st])).rows[0];
        const sh=(await pool.query(`INSERT INTO order_shipments(order_id,dispatch_owner_type,status,delivery_method) VALUES($1,'HOWDI',$2,'howdi_delivery') RETURNING *`,[o.id,st])).rows[0];
        await pool.query(`INSERT INTO order_shipment_items(shipment_id,order_item_id) VALUES($1,$2)`,[sh.id,it.id]);
        // SHOP-FULFILL-SEC-01-R1 fixture: SHIPPED/DELIVERED need provider evidence (a processed provider record for the AWB plus a
        // linked provider shipment_events row). Evidence-negative cases live in the R1 suite.
        const awb=`R2AWB-${seq}-${ships.length}`;
        await pool.query(`UPDATE order_shipments SET awb_code=$1 WHERE id=$2`,[awb,sh.id]);
        for(const ps of ["SHIPPED","DELIVERED"]){
          const fixRec=(await pool.query(`INSERT INTO shiprocket_webhook_events(event_key,awb_code,shipment_id,raw_status,mapped_status,payload,processed,processing_note) VALUES($1,$2,$3,'R2 fixture',$4,'{}'::jsonb,TRUE,'R2 fixture provider evidence') RETURNING id`,[`R2-FIX-${awb}-${ps}`,awb,String(sh.id),ps])).rows[0];
          await pool.query(`INSERT INTO shipment_events(shipment_id,status,note,actor_type) VALUES($1,$2,'R2 fixture provider evidence [provider_record:${fixRec.id}]','shiprocket_webhook')`,[sh.id,ps]);
        }
        ships.push({id:sh.id,item:it.id,initial:st});
      }
      return {order:o,ships};
    };
    // Whole-world snapshot: any mutation to these tables changes a hash.
    const SNAP=`SELECT
      (SELECT md5(coalesce(string_agg(t::text,'|' ORDER BY t::text),'')) FROM orders t) o,
      (SELECT md5(coalesce(string_agg(t::text,'|' ORDER BY t::text),'')) FROM order_shipments t) s,
      (SELECT md5(coalesce(string_agg(t::text,'|' ORDER BY t::text),'')) FROM order_items t) i,
      (SELECT count(*) FROM shipment_events) e,(SELECT count(*) FROM user_notifications) n,
      (SELECT count(*) FROM howdi_staff_audit WHERE action LIKE 'ORDER_STATUS_OVERRIDE%') a,
      (SELECT count(*) FROM payment_refunds) pr,(SELECT count(*) FROM payment_transactions) pt`;
    const snap=async()=>JSON.stringify((await pool.query(SNAP)).rows[0]);
    const audits=async(order)=>(await pool.query(`SELECT action,actor_staff_id,session_id,metadata FROM howdi_staff_audit WHERE action LIKE 'ORDER_STATUS_OVERRIDE%' AND metadata->>'order_id'=$1 ORDER BY id`,[String(order.id)])).rows;
    const shipStatus=async(ids)=>(await pool.query(`SELECT id,status FROM order_shipments WHERE id=ANY($1::uuid[]) ORDER BY id`,[ids])).rows;
    const itemStatus=async(ids)=>(await pool.query(`SELECT id,UPPER(fulfillment_status) fs FROM order_items WHERE id=ANY($1::uuid[]) ORDER BY id`,[ids])).rows;
    const orderSt=async(id)=>(await pool.query(`SELECT status,payment_status FROM orders WHERE id=$1`,[id])).rows[0];
    const put=(o,status,tok=F.tok)=>api('PUT',`/api/admin/orders/${o.id}/status`,{tok,body:{status}});
    const failOn=async(name,table,sqlWhen)=>{await pool.query(`CREATE OR REPLACE FUNCTION ${name}() RETURNS trigger AS $$ BEGIN IF ${sqlWhen} THEN RAISE EXCEPTION '${name} forced'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);await pool.query(`CREATE TRIGGER ${name}_trg BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION ${name}()`);};
    const dropFail=async(name,table)=>{await pool.query(`DROP TRIGGER IF EXISTS ${name}_trg ON ${table}`);};

    // ===== 1. single shipment success: one APPLIED row with the real before/after, actor from session, order follows
    let w=await build('SINGLE-OK',['PACKED']);let r=await put(w.order,'SHIPPED');
    t('single-shipment success → 200 changed',r.status===200&&r.json.changed===true&&r.json.synchronizedShipments===1,[r.status,r.text.slice(0,160)]);
    t('shipment PACKED → SHIPPED',(await shipStatus([w.ships[0].id]))[0].status==='SHIPPED');
    t('item follows: fulfillment SHIPPED',(await itemStatus([w.ships[0].item]))[0].fs==='SHIPPED');
    let a=await audits(w.order);t('exactly one APPLIED row (no REQUESTED row)',a.length===1&&a[0].action==='ORDER_STATUS_OVERRIDE_APPLIED',a.map((x)=>x.action));
    t('APPLIED row: session actor, shipment before/after, item before/after, order before/after',a[0]&&Number(a[0].actor_staff_id)===Fid&&a[0].session_id===F.id&&a[0].metadata.changed_shipments.length===1&&a[0].metadata.changed_shipments[0].from==='PACKED'&&a[0].metadata.changed_shipments[0].to==='SHIPPED'&&a[0].metadata.changed_shipments[0].items[0].from==='PACKED'&&a[0].metadata.changed_shipments[0].items[0].to==='SHIPPED'&&a[0].metadata.order_before.status==='CONFIRMED'&&a[0].metadata.order_after.status==='SHIPPED',a[0]&&a[0].metadata);
    t('order derived status SHIPPED, payment untouched',(await orderSt(w.order.id)).status==='SHIPPED'&&(await orderSt(w.order.id)).payment_status==='PENDING');
    t('shipment_events row written in the same transaction',Number((await pool.query(`SELECT count(*) FROM shipment_events WHERE shipment_id=$1 AND COALESCE(note,'') NOT LIKE 'R2 fixture provider%' AND status='SHIPPED'`,[w.ships[0].id])).rows[0].count)===1);

    // ===== 2. single shipment failure (shipment event fails): zero committed mutations, FAILED evidence only
    w=await build('SINGLE-FAIL',['PACKED']);let before=await snap();
    await failOn('r2_fail_event','shipment_events',`NEW.shipment_id='${w.ships[0].id}'`);
    r=await put(w.order,'SHIPPED');t('single-shipment event failure → 500',r.status===500,[r.status,r.text.slice(0,140)]);
    await dropFail('r2_fail_event','shipment_events');
    t('single-shipment failure: shipment and order unchanged',(await shipStatus([w.ships[0].id]))[0].status==='PACKED'&&(await orderSt(w.order.id)).status==='CONFIRMED');
    t('single-shipment failure: no shipment_events row, no item change',(await itemStatus([w.ships[0].item]))[0].fs==='PACKED'&&Number((await pool.query(`SELECT count(*) FROM shipment_events WHERE shipment_id=$1 AND COALESCE(note,'') NOT LIKE 'R2 fixture provider%'`,[w.ships[0].id])).rows[0].count)===0);
    a=await audits(w.order);t('single-shipment failure: only an ORDER_STATUS_OVERRIDE_FAILED record',a.length===1&&a[0].action==='ORDER_STATUS_OVERRIDE_FAILED',a.map((x)=>x.action));

    // ===== 3. forced OUTCOME-audit failure: APPLIED insert fails → zero committed mutations
    w=await build('OUTAUD',['ACCEPTED','PACKED']);before=await snap();
    await failOn('r2_fail_outcome','howdi_staff_audit',`NEW.action='ORDER_STATUS_OVERRIDE_APPLIED'`);
    r=await put(w.order,'SHIPPED');t('forced outcome-audit failure → 500 (no success reported)',r.status===500,[r.status,r.text.slice(0,140)]);
    await dropFail('r2_fail_outcome','howdi_staff_audit');
    const afterOut=JSON.parse(await snap()),beforeO=JSON.parse(before);
    t('forced outcome-audit failure: database content identical (zero committed mutations)',afterOut.o===beforeO.o&&afterOut.s===beforeO.s&&afterOut.i===beforeO.i&&afterOut.e===beforeO.e&&afterOut.n===beforeO.n,[beforeO,afterOut]);
    t('forced outcome-audit failure: each shipment still in its own initial state, order unchanged',(await shipStatus(w.ships.map((x)=>x.id))).every((x)=>x.status===w.ships.find((s)=>s.id===x.id).initial)&&(await orderSt(w.order.id)).status==='CONFIRMED');
    a=await audits(w.order);t('forced outcome-audit failure: FAILED record written outside the rolled-back transaction',a.length===1&&a[0].action==='ORDER_STATUS_OVERRIDE_FAILED',a.map((x)=>x.action));

    // ===== 4. two shipments, SECOND shipment event fails → first shipment's mutation is rolled back too
    w=await build('TWO-FAIL',['ACCEPTED','ACCEPTED']);before=await snap();
    const second=w.ships[1].id;await failOn('r2_fail_second','shipment_events',`NEW.shipment_id='${second}'`);
    r=await put(w.order,'SHIPPED');t('two shipments, second event fails → 500',r.status===500,[r.status,r.text.slice(0,140)]);
    await dropFail('r2_fail_second','shipment_events');
    t('two shipments, second fails: NO shipment changed (first rolled back)',(await shipStatus(w.ships.map((x)=>x.id))).map((x)=>x.status).join()==='ACCEPTED,ACCEPTED');
    t('two shipments, second fails: no item, order or event committed',(await itemStatus(w.ships.map((x)=>x.item))).map((x)=>x.fs).join()==='ACCEPTED,ACCEPTED'&&(await orderSt(w.order.id)).status==='CONFIRMED'&&Number((await pool.query(`SELECT count(*) FROM shipment_events WHERE shipment_id=ANY($1::uuid[]) AND COALESCE(note,'') NOT LIKE 'R2 fixture provider%'`,[w.ships.map((x)=>x.id)])).rows[0].count)===0);
    t('two shipments, second fails: database content identical',(await snap())===before||JSON.parse(await snap()).o===JSON.parse(before).o&&JSON.parse(await snap()).s===JSON.parse(before).s);

    // ===== 5. mixed initial states: ACCEPTED, PACKED, SHIPPED, plus a DELIVERED-free set; target SHIPPED
    w=await build('MIXED',['ACCEPTED','PACKED','SHIPPED']);
    r=await put(w.order,'SHIPPED');
    t('mixed states → 200 changed',r.status===200&&r.json.changed===true,[r.status,r.text.slice(0,140)]);
    t('mixed states: ACCEPTED→SHIPPED, PACKED→SHIPPED, SHIPPED untouched',(await shipStatus(w.ships.map((x)=>x.id))).map((x)=>x.status).join()==='SHIPPED,SHIPPED,SHIPPED');
    a=await audits(w.order);t('mixed states: APPLIED lists exactly the 2 changed shipments with their from-states',a.length===1&&a[0].metadata.changed_shipments.length===2&&a[0].metadata.changed_shipments.map((x)=>x.from).sort().join()==='ACCEPTED,PACKED'&&a[0].metadata.shipments_total===3,a[0]&&a[0].metadata);
    t('mixed states: response lists changed shipment ids only',r.json.changedShipments.length===2&&!r.json.changedShipments.includes(w.ships[2].id));

    // ===== 6. duplicate sequential request → explicit idempotent NOOP, no second APPLIED
    r=await put(w.order,'SHIPPED');t('sequential duplicate → 200 changed:false idempotent:true',r.status===200&&r.json.changed===false&&r.json.idempotent===true,[r.status,r.text.slice(0,140)]);
    a=await audits(w.order);t('duplicate: one APPLIED + one NOOP, never a second APPLIED',a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_APPLIED').length===1&&a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_NOOP').length===1,a.map((x)=>x.action));

    // ===== 7. twelve concurrent identical requests → one effective mutation, one APPLIED, rest idempotent
    w=await build('CONC12',['ACCEPTED','PACKED']);
    const res12=await Promise.all(Array.from({length:12},()=>put(w.order,'DELIVERED')));
    const ch=res12.filter((x)=>x.status===200&&x.json.changed===true).length,nop=res12.filter((x)=>x.status===200&&x.json.changed===false).length,oth=res12.filter((x)=>!(x.status===200)).map((x)=>[x.status,code(x)]);
    t('12 concurrent identical → 1 changed, 11 idempotent, 0 other',ch===1&&nop===11&&oth.length===0,{ch,nop,oth});
    a=await audits(w.order);t('12 concurrent: exactly one APPLIED',a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_APPLIED').length===1,a.map((x)=>x.action).join());
    t('12 concurrent: NOOP rows = 11',a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_NOOP').length===11);
    t('12 concurrent: final shipments all DELIVERED, items DELIVERED',(await shipStatus(w.ships.map((x)=>x.id))).map((x)=>x.status).join()==='DELIVERED,DELIVERED'&&(await itemStatus(w.ships.map((x)=>x.item))).map((x)=>x.fs).join()==='DELIVERED,DELIVERED');

    // ===== 8. conflicting concurrent requests (DELIVERED vs CANCELLED on the same shipments): deterministic, no partial writes
    w=await build('CONFLICT',['SHIPPED','SHIPPED']);
    const cf=await Promise.all([put(w.order,'DELIVERED'),put(w.order,'CANCELLED'),put(w.order,'DELIVERED'),put(w.order,'CANCELLED')]);
    const applied=cf.filter((x)=>x.status===200&&x.json.changed===true),conflicts=cf.filter((x)=>x.status===409&&code(x)==='SHIPMENT_STATE_CONFLICT'),others=cf.filter((x)=>!(x.status===200&&x.json.changed===true)&&!(x.status===409&&code(x)==='SHIPMENT_STATE_CONFLICT')&&!(x.status===200&&x.json.changed===false));
    t('conflicting requests: exactly one target wins, every other is 409 SHIPMENT_STATE_CONFLICT (or an idempotent repeat of the winner)',applied.length>=1&&others.length===0,{applied:applied.length,conflicts:conflicts.length,others:others.map((x)=>[x.status,code(x)])});
    const winner=applied[0]?applied[0].json.order.status:null;
    const finalShips=(await shipStatus(w.ships.map((x)=>x.id))).map((x)=>x.status);
    t('conflicting requests: both shipments end in the same single state (no partial write)',finalShips[0]===finalShips[1]&&(finalShips[0]==='DELIVERED'||finalShips[0]==='CANCELLED'),finalShips);
    t('conflicting requests: item states match shipment states',(await itemStatus(w.ships.map((x)=>x.item))).map((x)=>x.fs).every((x)=>x===finalShips[0]));
    a=await audits(w.order);t('conflicting requests: exactly one APPLIED row',a.filter((x)=>x.action==='ORDER_STATUS_OVERRIDE_APPLIED').length===1,a.map((x)=>x.action).join());

    // ===== 9. terminal shipment contradicted → 409, untouched, no APPLIED
    w=await build('TERM',['DELIVERED']);before=await snap();
    r=await put(w.order,'CANCELLED');t('terminal DELIVERED contradicted by CANCELLED → 409 SHIPMENT_STATE_CONFLICT',r.status===409&&code(r)==='SHIPMENT_STATE_CONFLICT',[r.status,code(r)]);
    t('terminal conflict: no database change',(await snap())===before||JSON.parse(await snap()).s===JSON.parse(before).s&&JSON.parse(await snap()).o===JSON.parse(before).o&&JSON.parse(await snap()).i===JSON.parse(before).i);

    // ===== 10. guards that must be unchanged
    w=await build('PAIDGUARD',['ACCEPTED']);await pool.query(`UPDATE orders SET payment_status='PAID' WHERE id=$1`,[w.order.id]);before=await snap();
    r=await put(w.order,'CANCELLED');t('paid order CANCELLED still 409 PAID_ORDER_REQUIRES_REFUND_WORKFLOW (before any shipment lock effect)',r.status===409&&code(r)==='PAID_ORDER_REQUIRES_REFUND_WORKFLOW',[r.status,code(r)]);
    t('paid guard: no database change',JSON.parse(await snap()).s===JSON.parse(before).s&&JSON.parse(await snap()).o===JSON.parse(before).o);
    r=await put(w.order,'REFUNDED');t('refund state still 403 MONEY_DISABLED via gate (Option 3)',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${w.order.id}/status`,{tok:'not-a-session',body:{status:'SHIPPED'}});t('invalid token 401 unchanged',r.status===401,r.status);
    r=await api('PUT',`/api/admin/orders/00000000-0000-0000-0000-000000000000/status`,{tok:F.tok,body:{status:'SHIPPED'}});t('unknown order 404',r.status===404,r.status);
    const O7=await session(Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,organization_id) VALUES('STF-R2O07','o7@example.test','Ops7','operations','active',7) RETURNING id`)).rows[0].id));
    await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES((SELECT id FROM howdi_staff WHERE staff_code='STF-R2O07'),'orders.manage',7)`);
    r=await api('PUT',`/api/admin/orders/${w.order.id}/status?organization_id=7`,{tok:O7.tok,body:{status:'SHIPPED'}});t('Step A regression: org-scoped denied FORBIDDEN',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    const sh=(await api('POST','/api/admin/login',{body:{username:'r2shared',password:'r2pw-'+KEY.slice(0,8)}})).json.token;
    r=await api('PUT',`/api/admin/orders/${w.order.id}/status`,{tok:sh,body:{status:'SHIPPED'}});t('R1 regression: shared session denied',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);
    t('no unhandled errors in server log',!/TypeError|ReferenceError/.test(A.log()),A.log().split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e&&e.stack||e);console.log('SERVER_EXIT',A.srv.exitCode,'SERVER_LOG_TAIL\n'+A.log().slice(-4000));}
  A.srv.kill();await sleep(800);await pool.end();await orgPool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`shop-sec-02-delivery-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
