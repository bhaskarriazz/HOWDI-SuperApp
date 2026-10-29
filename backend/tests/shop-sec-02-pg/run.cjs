#!/usr/bin/env node
// SHOP-SEC-02 — PostgreSQL regression: Admin order/return status endpoints can no longer assert refund states, cancel/return settled
// orders, write body-controlled refund_status or unvalidated QC; every accepted change is audited atomically; duplicates are no-ops.
//   SEC02_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/shop-sec-02-pg/run.cjs
// Real server.js + real SQL on a disposable database with synthetic rows. No payment provider, no HPay, MONEY stays disabled.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.SEC02_PG_URL;if(!base0){console.error('SEC02_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_sec02_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db+'_org';const orgPool=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7}]);const pool=new Pool({connectionString:withDb(db)});
  const AU='sec02-shared',AP='pw-'+crypto.randomBytes(6).toString('hex');const KEY=crypto.randomBytes(32).toString('hex');
  const boot=async(extra={})=>{const port=await freePort();let log='';const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED:'1',ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:KEY,...extra},stdio:['ignore','pipe','pipe']});
    srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});const base='http://127.0.0.1:'+port;let up=false;
    for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
    return {srv,base,up,log:()=>log};};
  const A=await boot();t('server up',A.up,A.log().slice(-300));
  const mk=(base)=>async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const api=mk(A.base);const code=(r)=>r.json&&r.json.code;
  const session=async(staffId)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const r=await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW()) RETURNING id`,[sha(raw),staffId]);return {tok:raw,id:r.rows[0].id};};
  let B=null;
  try{
    // ---- fixtures: founder (platform grants), org-7 operations, shared session, synthetic customer/orders/returns/payment
    const Fid=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status) VALUES('STF-SEC02F01','f@example.test','Founder','founder','active') RETURNING id`)).rows[0].id);
    for(const a of TEMPLATES.founder.actions.filter((x)=>!CATALOG[x].money))await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`,[Fid,a]);
    const F=await session(Fid);
    const Oid=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,organization_id) VALUES('STF-SEC02O07','o7@example.test','Ops7','operations','active',7) RETURNING id`)).rows[0].id);
    await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,'orders.manage',7)`,[Oid]);const O7=await session(Oid);
    const sh=(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.token;
    const uid=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('Synthetic','sec02@example.test','+910000000002','x') RETURNING id`)).rows[0].id);
    const mkOrder=async(no,status,pay)=>(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES($1,$2,$3,$4,100) RETURNING *`,[no,uid,status,pay])).rows[0];
    const unpaid=await mkOrder('SEC02-UNPAID','PLACED','PENDING'),paid=await mkOrder('SEC02-PAID','DELIVERED','PAID'),pend=await mkOrder('SEC02-RPEND','DELIVERED','REFUND_PENDING'),conc=await mkOrder('SEC02-CONC','PLACED','PENDING'),afail=await mkOrder('SEC02-AUDITFAIL','PLACED','PENDING');
    const tx=(await pool.query(`INSERT INTO payment_transactions(transaction_code,order_id,customer_user_id,amount,status) VALUES('TX-SEC02',$1,$2,100,'PAID') RETURNING *`,[paid.id,uid])).rows[0];
    const ret=(await pool.query(`INSERT INTO order_returns(order_id,status) VALUES($1,'REQUESTED') RETURNING *`,[paid.id])).rows[0];
    const SNAP=`SELECT (SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM orders t) o,(SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM order_returns t) r,
      (SELECT md5(string_agg(t::text,'|' ORDER BY t::text)) FROM payment_transactions t) p,(SELECT count(*) FROM payment_refunds) pr,(SELECT count(*) FROM payment_refund_events) pre,(SELECT count(*) FROM payment_transaction_events) pte`;
    const snap=async()=>JSON.stringify((await pool.query(SNAP)).rows[0]);
    const audits=async(action)=>(await pool.query(`SELECT actor_staff_id,actor_label,session_id,action,metadata FROM howdi_staff_audit WHERE action=$1 ORDER BY id`,[action])).rows;
    const nAudit=async()=>Number((await pool.query(`SELECT count(*) FROM howdi_staff_audit WHERE action NOT IN ('ROUTE_POLICY_DENIED','ADMIN_LOGIN_SUCCESS')`)).rows[0].count);
    const ord=async(id)=>(await pool.query(`SELECT status,payment_status,cancelled_at,delivered_at FROM orders WHERE id=$1`,[id])).rows[0];

    // ===== 1. refund states can never be asserted through the status endpoints (gate = MONEY_DISABLED, Option 3)
    const s0=await snap();let r;
    for(const [m,p,b] of [['PUT',`/api/admin/orders/${unpaid.id}/status`,{status:'REFUNDED'}],['PATCH',`/api/admin/orders/${unpaid.id}/status`,{status:'refunded'}],['PUT',`/api/admin/orders/${paid.id}/status`,{status:'REFUND_PENDING'}],
      ['PUT',`/api/admin/orders/${paid.id}/status`,{status:'DELIVERED',payment_status:'REFUNDED'}],['PUT',`/api/admin/returns/${ret.id}/status`,{status:'REFUNDED'}],['PUT',`/api/admin/returns/${ret.id}/status`,{status:'REFUND_PENDING'}],
      ['PUT',`/api/admin/returns/${ret.id}/status`,{status:'APPROVED',refundStatus:'processed-by-nobody'}],['PUT',`/api/admin/returns/${ret.id}/status`,{status:'APPROVED',refund_status:'refunded'}]]){
      r=await api(m,p,{tok:F.tok,body:b});t(`refund state refused ${m} ${p.replace(/[0-9a-f-]{36}/,':id')} ${JSON.stringify(b)} → 403 MONEY_DISABLED`,r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);}
    t('refund-state attempts changed nothing (orders/returns/payments/refund tables)',await snap()===s0);
    t('refund-state attempts are audited as MONEY_DISABLED route denials',Number((await pool.query(`SELECT count(*) FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED' AND metadata->>'code'='MONEY_DISABLED' AND metadata->>'reason'='REFUND_STATE_VIA_STATUS_ROUTE'`)).rows[0].count)===8);

    // ===== 2. settled / refund-pending orders cannot be cancelled or returned by label
    r=await api('PUT',`/api/admin/orders/${paid.id}/status`,{tok:F.tok,body:{status:'CANCELLED'}});t('CANCELLED on PAID order → 409 PAID_ORDER_REQUIRES_REFUND_WORKFLOW',r.status===409&&code(r)==='PAID_ORDER_REQUIRES_REFUND_WORKFLOW',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${paid.id}/status`,{tok:F.tok,body:{status:'RETURNED'}});t('RETURNED on PAID order → 409',r.status===409,[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${pend.id}/status`,{tok:F.tok,body:{status:'CANCELLED'}});t('CANCELLED on REFUND_PENDING order → 409',r.status===409,[r.status,code(r)]);
    t('refused label writes changed nothing',await snap()===s0);
    t('no non-denial audit rows so far',await nAudit()===0);
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status`,{tok:F.tok,body:{status:'BANANA'}});t('unknown label → 400 INVALID_ORDER_STATUS',r.status===400&&code(r)==='INVALID_ORDER_STATUS',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/00000000-0000-0000-0000-000000000000/status`,{tok:F.tok,body:{status:'CONFIRMED'}});t('unknown order → 404',r.status===404,r.status);

    // ===== 3. accepted transition: atomic mutation + audit, session-derived actor, idempotent repeat
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status`,{tok:F.tok,body:{status:'CONFIRMED',actor:'attacker',staff_id:999}});t('PLACED→CONFIRMED on unpaid order → 200 changed',r.status===200&&r.json.changed===true,[r.status,r.text.slice(0,120)]);
    let a=await audits('ORDER_STATUS_CHANGED');t('exactly one ORDER_STATUS_CHANGED audit row',a.length===1,a.length);
    t('audit actor is the session staff (not body)',a[0]&&Number(a[0].actor_staff_id)===Fid&&a[0].session_id===F.id&&!/attacker/.test(a[0].actor_label),a[0]);
    t('audit metadata carries from/to/payment_status/order',a[0]&&a[0].metadata.from==='PLACED'&&a[0].metadata.to==='CONFIRMED'&&a[0].metadata.payment_status==='PENDING'&&a[0].metadata.order_number==='SEC02-UNPAID',a[0]&&a[0].metadata);
    t('order status is CONFIRMED, payment untouched',(await ord(unpaid.id)).status==='CONFIRMED'&&(await ord(unpaid.id)).payment_status==='PENDING');
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status`,{tok:F.tok,body:{status:'confirmed'}});t('repeat → 200 idempotent no-op',r.status===200&&r.json.changed===false&&r.json.idempotent===true,[r.status,r.text.slice(0,100)]);
    t('no-op wrote no audit row',(await audits('ORDER_STATUS_CHANGED')).length===1);
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status`,{tok:F.tok,body:{status:'CANCELLED'}});t('CANCELLED allowed on unpaid order → 200',r.status===200&&r.json.changed===true,[r.status,code(r)]);
    t('cancelled_at set, audit now 2 rows',(await ord(unpaid.id)).cancelled_at!==null&&(await audits('ORDER_STATUS_CHANGED')).length===2);

    // ===== 4. audit insertion failure rolls the mutation back
    await pool.query(`CREATE OR REPLACE FUNCTION sec02_audit_fail() RETURNS trigger AS $$ BEGIN IF NEW.metadata->>'order_number'='SEC02-AUDITFAIL' THEN RAISE EXCEPTION 'sec02 forced audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER sec02_audit_fail_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION sec02_audit_fail()`);
    r=await api('PUT',`/api/admin/orders/${afail.id}/status`,{tok:F.tok,body:{status:'CONFIRMED'}});t('audit insert failure → 500 (no success)',r.status===500,[r.status,r.text.slice(0,120)]);
    t('…and the order mutation was rolled back (still PLACED)',(await ord(afail.id)).status==='PLACED',await ord(afail.id));
    await pool.query(`DROP TRIGGER sec02_audit_fail_trg ON howdi_staff_audit`);
    r=await api('PUT',`/api/admin/orders/${afail.id}/status`,{tok:F.tok,body:{status:'CONFIRMED'}});t('after trigger removal the same request succeeds',r.status===200&&r.json.changed===true,r.status);
    t('audit row count matches accepted changes (3)',(await audits('ORDER_STATUS_CHANGED')).length===3);

    // ===== 5. concurrency: 12 parallel identical writes → exactly one mutation, one audit row, rest idempotent
    const cres=await Promise.all(Array.from({length:12},()=>api('PUT',`/api/admin/orders/${conc.id}/status`,{tok:F.tok,body:{status:'PROCESSING'}})));
    const changed=cres.filter((x)=>x.status===200&&x.json&&x.json.changed===true).length,noop=cres.filter((x)=>x.status===200&&x.json&&x.json.changed===false).length,other=cres.filter((x)=>x.status!==200).length;
    t('12 concurrent identical writes → 1 changed, 11 idempotent, 0 errors',changed===1&&noop===11&&other===0,[changed,noop,other,cres.filter((x)=>x.status!==200).map((x)=>[x.status,code(x)]).slice(0,3)]);
    t('…exactly one audit row for that order',(await pool.query(`SELECT count(*) FROM howdi_staff_audit WHERE action='ORDER_STATUS_CHANGED' AND metadata->>'order_number'='SEC02-CONC'`)).rows[0].count==='1');
    const mixed=await Promise.all([['PACKED'],['SHIPPED'],['PACKED'],['SHIPPED']].map(([s])=>api('PUT',`/api/admin/orders/${conc.id}/status`,{tok:F.tok,body:{status:s}})));
    // SHOP-FULFILL-SEC-01-R1: this order has no shipment, so SHIPPED has no delivery evidence and is refused (never applied);
    // PACKED is unaffected. The assertion now states that explicitly instead of accepting any SHIPPED outcome.
    t('concurrent different labels all resolve (200, 409 ORDER_STATUS_CONFLICT, or 409 EVIDENCE_REQUIRED for SHIPPED), none 500',mixed.every((x)=>x.status===200||(x.status===409&&['ORDER_STATUS_CONFLICT','EVIDENCE_REQUIRED'].includes(code(x)))),mixed.map((x)=>[x.status,code(x)]));
    t('SHIPPED on a shipment-less order is never applied (every SHIPPED request → 409 EVIDENCE_REQUIRED)',[1,3].every((i)=>mixed[i].status===409&&code(mixed[i])==='EVIDENCE_REQUIRED'),mixed.map((x)=>[x.status,code(x)]));
    t('audit rows for SEC02-CONC equal its accepted changes',Number((await pool.query(`SELECT count(*) FROM howdi_staff_audit WHERE action='ORDER_STATUS_CHANGED' AND metadata->>'order_number'='SEC02-CONC'`)).rows[0].count)===1+mixed.filter((x)=>x.status===200&&x.json.changed===true).length);

    // ===== 6. returns: QC allowlist, no refund_status write, atomic audit, idempotent
    r=await api('PUT',`/api/admin/returns/${ret.id}/status`,{tok:F.tok,body:{status:'APPROVED',qcStatus:'bogus'}});t('return qcStatus outside allowlist → 400 INVALID_QC_STATUS',r.status===400&&code(r)==='INVALID_QC_STATUS',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/returns/${ret.id}/status`,{tok:F.tok,body:{status:'FLYING'}});t('return unknown label → 400',r.status===400&&code(r)==='INVALID_RETURN_STATUS',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/returns/${ret.id}/status`,{tok:F.tok,body:{status:'APPROVED',qcStatus:'passed'}});t('return REQUESTED→APPROVED + QC PASSED → 200 changed',r.status===200&&r.json.changed===true,[r.status,r.text.slice(0,120)]);
    let rr=(await pool.query(`SELECT status,qc_status,refund_status FROM order_returns WHERE id=$1`,[ret.id])).rows[0];
    t('return row: status APPROVED, qc PASSED, refund_status untouched (pending)',rr.status==='APPROVED'&&rr.qc_status==='PASSED'&&rr.refund_status==='pending',rr);
    a=await audits('RETURN_STATUS_CHANGED');t('one RETURN_STATUS_CHANGED audit row with session actor',a.length===1&&Number(a[0].actor_staff_id)===Fid&&a[0].metadata.to==='APPROVED'&&a[0].metadata.qc_to==='PASSED',a);
    r=await api('PUT',`/api/admin/returns/${ret.id}/status`,{tok:F.tok,body:{status:'APPROVED',qcStatus:'PASSED'}});t('return repeat → idempotent no-op',r.status===200&&r.json.changed===false,[r.status,r.text.slice(0,80)]);
    t('no extra return audit row',(await audits('RETURN_STATUS_CHANGED')).length===1);
    r=await api('PUT',`/api/admin/returns/00000000-0000-0000-0000-000000000000/status`,{tok:F.tok,body:{status:'APPROVED'}});t('unknown return → 404',r.status===404,r.status);

    // ===== 7. money hold intact; R3 unreachable; Step A + R1 regressions
    const s1=await snap();
    r=await api('PUT',`/api/admin/payments/transactions/${tx.id}/status`,{tok:F.tok,body:{status:'REFUNDED',actor:'attacker'}});t('payment status REFUNDED → 403 MONEY_DISABLED',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/payments/transactions/${tx.id}/status`,{tok:F.tok,body:{status:'PAID'}});t('payment status PAID → 403 MONEY_DISABLED (hold is unconditional)',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
    r=await api('POST',`/api/admin/payments/transactions/${tx.id}/refunds`,{tok:F.tok,body:{amount:100,reason:'x'}});t('create refund → 403 MONEY_DISABLED',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status`,{tok:sh,body:{status:'CONFIRMED'}});t('R1 regression: shared session denied',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status`,{tok:sh,body:{status:'REFUNDED'}});t('R1 regression: shared session + refund body still SHARED_IDENTITY_NOT_AUTHORISED (code unchanged)',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status?organization_id=7`,{tok:O7.tok,body:{status:'CONFIRMED'}});t('Step A regression: org-scoped denied FORBIDDEN',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('PUT',`/api/admin/orders/${unpaid.id}/status?organization_id=7`,{tok:O7.tok,body:{status:'REFUNDED'}});t('Step A regression: org-scoped + refund body still FORBIDDEN (code unchanged)',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('GET',`/api/admin/orders`,{tok:F.tok});t('founder order read still passes',r.status===200,r.status);
    r=await api('GET',`/api/admin/orders`);t('no session 401',r.status===401,r.status);
    t('hold / regression attempts changed nothing',await snap()===s1);
    // isolated money-enabled server: the hold is still enforced at the gate, so the payment-status route cannot be reached even then
    B=await boot({HOWDI_ADMIN_MONEY_ENABLED:'1'});t('money-enabled server up (isolated)',B.up,B.log().slice(-200));const apiB=mk(B.base);
    r=await apiB('PUT',`/api/admin/payments/transactions/${tx.id}/status`,{tok:F.tok,body:{status:'REFUNDED'}});t('money-enabled: payment status REFUNDED still 403 MONEY_DISABLED at the gate',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
    r=await apiB('PUT',`/api/admin/orders/${paid.id}/status`,{tok:F.tok,body:{status:'REFUNDED'}});t('money-enabled: order REFUNDED still 403 MONEY_DISABLED',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
    t('payment transaction untouched throughout',(await pool.query(`SELECT status,refunded_at FROM payment_transactions WHERE id=$1`,[tx.id])).rows[0].status==='PAID');
    t('no unhandled errors in server logs',!/TypeError|ReferenceError/.test(A.log()+B.log()),(A.log()+B.log()).split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  A.srv.kill();if(B)B.srv.kill();await sleep(800);await pool.end();await orgPool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`shop-sec-02-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
