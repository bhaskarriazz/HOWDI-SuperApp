#!/usr/bin/env node
// ADM-SEC-002 Batch 3: central fail-closed Admin route policy.
//   ROUTES_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/adm-authz-pg/run.cjs
// Real server.js + real SQL. MFA itself is covered by adm-staff-pg; here staff sessions are minted directly with mfa_verified_at set.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.ROUTES_PG_URL;if(!base0){console.error('ROUTES_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_routes_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const AU='routes-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex');
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:crypto.randomBytes(32).toString('hex')},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const api=async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
  const session=async(staffId)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const r=await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW()) RETURNING id`,[sha(raw),staffId]);return {tok:raw,id:r.rows[0].id};};
  const check=async(who,action,org)=>{const r=await api('POST','/api/admin/authz/check',{tok:who.tok,body:{action,organization_id:org}});return r.json&&r.json.allowed===true;};
  const why=async(who,action,org)=>{const r=await api('POST','/api/admin/authz/check',{tok:who.tok,body:{action,organization_id:org}});return r.json&&r.json.reason;};
  try{
    // Founder fixtures are seeded directly; the shared Admin session cannot bootstrap a Founder.
    const sh=(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.token;
    let r=await api('POST','/api/admin/staff',{tok:sh,body:{email:'f@example.test',display_name:'Founder',role:'founder',grants:[{action:'staff.read',organization_id:null}]}});t('shared session cannot assign Founder role',r.status===403,r.text.slice(0,150));
    const Fid=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status) VALUES('STF-F1A2B3C4','f@example.test','Founder','founder','active') RETURNING id`)).rows[0].id);
    for(const action of TEMPLATES.founder.actions.filter((a)=>!CATALOG[a].money)) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`,[Fid,action]);
    const F=await session(Fid);F.id_staff=Fid;
    // shared session is not an omnipotent admin
    r=await api('POST','/api/admin/staff/1/suspend',{tok:sh});t('shared session cannot suspend staff (default deny)',r.status===403,r.status);
    r=await api('GET','/api/admin/staff/me',{tok:sh});t('shared session keeps self identity read',r.status===200&&r.json.identity.type==='shared',[r.status,r.json&&r.json.identity]);
    r=await api('GET','/api/admin/categories',{tok:sh});t('shared session keeps approved category read',r.status!==401&&r.status!==403,r.status);
    r=await api('GET','/api/admin/staff',{tok:sh});t('shared session cannot read staff directory',r.status===403,r.status);
    r=await api('GET','/api/admin/subcategories',{tok:sh});t('shared session cannot read unapproved subcategory route',r.status===403,r.status);
    const sharedStaffCountBefore=Number((await pool.query('SELECT count(*)::int AS n FROM howdi_staff')).rows[0].n);
    r=await api('POST','/api/admin/staff',{tok:sh,body:{email:'shared-invite@example.test',display_name:'Shared Invite',role:'support',grants:[]}});t('shared session cannot invite staff',r.status===403,r.status);
    const sharedStaffCountAfter=Number((await pool.query('SELECT count(*)::int AS n FROM howdi_staff')).rows[0].n);
    t('shared invite denial leaves staff identities unchanged',sharedStaffCountAfter===sharedStaffCountBefore,[sharedStaffCountBefore,sharedStaffCountAfter]);
    r=await api('POST','/api/admin/authz/check',{tok:sh,body:{action:'orders.read'}});t('shared session cannot call grant-check endpoint',r.status===403,r.status);
    const invite=async(by,role,org,email)=>{const r=await api('POST','/api/admin/staff',{tok:by.tok,body:{email,display_name:role+org,role,organization_id:org,grants:(TEMPLATES[role].actions||[]).filter((a)=>!CATALOG[a].money&&!(org!=null&&CATALOG[a].global_only)&&(role!=='super_admin'||a!=='safety.manage')).map((action)=>({action,organization_id:TEMPLATES[role].global?null:org}))}});if(r.status!==201)return {r};const id=Number(r.json.staff.id);await pool.query(`UPDATE howdi_staff SET status='active' WHERE id=$1`,[id]);const s=await session(id);return {id,tok:s.tok,sid:s.id,r};};
    const SA=await invite(F,'super_admin',undefined,'sa@example.test');
    const OPS7=await invite(F,'operations',7,'o7@example.test'),SUP7=await invite(F,'support',7,'s7@example.test'),FIN7=await invite(F,'finance',7,'f7@example.test'),REV7=await invite(F,'reviewer',7,'r7@example.test');
    t('staff invited',[SA,OPS7,SUP7,FIN7,REV7].every((x)=>x.id));
    const code=(r)=>r.json&&r.json.code;
    // --- no session
    r=await api('GET','/api/admin/orders');t('no session → 401',r.status===401,r.status);
    // --- unclassified routes fail closed for every session type
    for(const [n,w] of [['founder',F],['super_admin',SA],['shared',{tok:sh}]]){r=await api('GET','/api/admin/zz-not-a-route',{tok:w.tok});t('unclassified GET refused for '+n,r.status===403&&code(r)===(n==='shared'?'SHARED_IDENTITY_NOT_AUTHORISED':'UNCLASSIFIED_ROUTE'),[r.status,code(r)]);
      r=await api('POST','/api/admin/zz-not-a-route/1/do',{tok:w.tok,body:{}});t('unclassified POST refused for '+n,r.status===403&&code(r)===(n==='shared'?'SHARED_IDENTITY_NOT_AUTHORISED':'UNCLASSIFIED_ROUTE'),[r.status,code(r)]);}
    // --- money: every V19 MONEY family blocked for every session, including the all-powerful founder and the shared session
    const fs=require('fs');const csv='/home/claude/howdi-review-package/V19-API-CONTRACT-MATRIX.csv';
    let money=[['POST','/api/admin/commercial/platform-charges'],['POST','/api/admin/hpay/adjustments'],['PUT','/api/admin/hpay/settings'],['POST','/api/admin/hpay/payout-batches'],['POST','/api/admin/hpay/reconciliation/run'],['POST','/api/admin/hpay/finance-close'],['POST','/api/admin/hpay/exceptions'],['POST','/api/admin/hpay/payment-integrity'],['POST','/api/admin/hpay/programs/1/generate-settlements'],['POST','/api/admin/hpay/worker-services/generate-settlements'],['POST','/api/admin/hpay/learn-earn/sync'],['POST','/api/admin/hpay/learn-earn/reward-rules'],['POST','/api/admin/learn-earn/teacher-compensation'],['POST','/api/admin/learn-earn/teacher-payouts/batches'],['POST','/api/admin/learn-earn/teacher-payout-reconciliation/run'],['POST','/api/admin/learn-earn/teacher-settlements/create'],['POST','/api/admin/payments/refunds'],['POST','/api/admin/payments/transactions/1/refunds'],['PUT','/api/admin/payments/transactions/1/status'],['POST','/api/admin/payout-batches'],['PATCH','/api/admin/payout-batches/1'],['POST','/api/admin/settlements/generate'],['PUT','/api/admin/settlements/rule'],['PATCH','/api/admin/settlements/1/approve'],
      ['PATCH','/api/hpay/v164a/escrow/1/status'],['POST','/api/hpay/v164b/payouts'],['POST','/api/hpay/v164b/chargebacks'],['POST','/api/admin/learn-earn/teachers/1/payout/ready']];
    if(fs.existsSync(csv)){const rows=fs.readFileSync(csv,'utf8').split('\n').slice(1);for(const l of rows){const c=l.match(/^([^,]+),([A-Z]+),.*?,READ|MONEY/);if(/,MONEY,/.test(l)){const m=l.match(/^([^,]+),([A-Z]+),/);if(m)money.push([m[2],m[1].replace(/:[a-zA-Z_]+/g,'1')]);}}}
    let blocked=0;const holes=[];for(const [m,p] of money)for(const [label,w] of [['F',F],['S',{tok:sh}]]){const x=await api(m,p,{tok:w.tok,body:{}});const expected=label==='S'?'SHARED_IDENTITY_NOT_AUTHORISED':'MONEY_DISABLED';if(x.status===403&&code(x)===expected)blocked++;else holes.push([label,m,p,x.status,code(x)]);}
    t('all '+money.length+' money routes (and alternates) blocked for founder and shared sessions',holes.length===0,holes.slice(0,5));
    for(const [m,p] of [['PATCH','/api/hpay/v164a/escrow/1/status'],['POST','/api/hpay/v164b/payouts']]){r=await api(m,p,{tok:F.tok,body:{}});t('alternate money path '+p+' blocked',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);r=await api(m,p,{body:{}});t('alternate money path '+p+' needs a session (401)',r.status===401,r.status);}
    // money reads need finance.read at platform scope
    r=await api('GET','/api/admin/hpay/overview',{tok:SUP7.tok});t('support cannot read finance data',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('GET','/api/admin/hpay/overview',{tok:FIN7.tok});t('finance@7 cannot read PLATFORM finance data (no org scope)',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('GET','/api/admin/hpay/overview?organization_id=8',{tok:FIN7.tok});t('finance@7 denied for org 8 finance data',r.status===403,r.status);
    r=await api('GET','/api/admin/hpay/overview?organization_id=7',{tok:FIN7.tok});t('finance@7 passes the gate for org 7 finance reads',r.status!==403&&r.status!==401,[r.status,code(r)]);
    r=await api('GET','/api/admin/hpay/overview',{tok:sh});t('shared session cannot read finance data',r.status===403,[r.status,code(r)]);
    // --- domain actions
    r=await api('GET','/api/admin/orders',{tok:F.tok});t('founder passes the gate on orders (global grant)',r.status!==403&&r.status!==401,[r.status,code(r)]);
    r=await api('GET','/api/admin/orders',{tok:SUP7.tok});t('support@7 denied at platform level',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('GET','/api/admin/orders?organization_id=7',{tok:SUP7.tok});t('support@7 NO LONGER passes for own org (Q001-04B Step A: order family is platform-only)',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('GET','/api/admin/orders?organization_id=8',{tok:SUP7.tok});t('support@7 denied for org 8 (cross-tenant)',r.status===403,r.status);
    r=await api('GET','/api/admin/orders?tenant_id=8',{tok:SUP7.tok});t('tenant_id alias is scoped too',r.status===403,r.status);
    r=await api('GET','/api/admin/orders?organization_id=abc',{tok:SUP7.tok});t('malformed organisation id rejected',r.status===400&&code(r)==='BAD_SCOPE',[r.status,code(r)]);
    r=await api('POST','/api/admin/orders/1/status?organization_id=7',{tok:SUP7.tok,body:{status:'x'}});t('support@7 holds orders.read but not orders.manage → write denied',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('POST','/api/admin/orders/1/status?organization_id=7',{tok:OPS7.tok,body:{status:'x'}});t('operations@7 NO LONGER passes the write gate for org 7 (Q001-04B Step A)',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
    r=await api('POST','/api/admin/orders/1/status?organization_id=7',{tok:REV7.tok,body:{status:'x'}});t('reviewer@7 (read-only) denied the write',r.status===403,r.status);
    r=await api('GET','/api/admin/v165c/audit',{tok:REV7.tok});t('reviewer@7 platform audit read denied without scope',r.status===403,r.status);
    r=await api('GET','/api/admin/v165c/audit?organization_id=7',{tok:REV7.tok});t('reviewer@7 org-scoped audit read passes the gate',r.status!==403&&r.status!==401,[r.status,code(r)]);
    r=await api('POST','/api/admin/v165c/feature-flags',{tok:OPS7.tok,body:{}});t('operations cannot change platform config',r.status===403,r.status);
    r=await api('POST','/api/admin/vendors/applications/1/approve',{tok:SUP7.tok,body:{}});t('support cannot review vendor applications',r.status===403,r.status);
    r=await api('GET','/api/admin/orders',{tok:sh});t('shared session is DENIED on the order family (Q001-04B-R1: no compatibility exception)',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);
    r=await api('GET','/api/admin/categories',{tok:sh});t('shared session keeps compatibility on non-order classified reads (catalog family)',r.status!==403&&r.status!==401,[r.status,code(r)]);
    // ===== Q001-04B Step A: the order family is PLATFORM-ONLY. An organisation-scoped grant must never reach it, whatever organisation id the caller names. =====
    {
      const FAM=[['GET','/api/admin/orders'],['GET','/api/admin/orders/'],['GET','/api/admin/orders/1'],['PUT','/api/admin/orders/1/status'],['PATCH','/api/admin/orders/1/status'],
        ['GET','/api/admin/returns'],['PUT','/api/admin/returns/00000000-0000-0000-0000-000000000001/status'],['GET','/api/admin/shipments'],['POST','/api/admin/shipments/00000000-0000-0000-0000-000000000001/shiprocket/create'],
        ['GET','/api/admin/logistics/shipments'],['GET','/api/admin/logistics/exceptions'],['POST','/api/admin/logistics/backfill'],['GET','/api/admin/warehouses'],['POST','/api/admin/warehouses'],['GET','/api/admin/delivery-rates'],['POST','/api/admin/delivery-rates']];
      const SUP8=await invite(F,'support',8,'s8@example.test'),OPS8=await invite(F,'operations',8,'o8@example.test');
      t('StepA: org-8 fixtures invited',Boolean(SUP8.id&&OPS8.id));
      const NAMES=['','?organization_id=7','?organization_id=8','?tenant_id=7','?org_id=7','?organisation_id=7','?organization_id=7&tenant_id=7'];
      const before=Number((await pool.query(`SELECT count(*) n FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED'`)).rows[0].n);
      const leaks=[];let calls=0;
      for(const [who,w] of [['support@7',SUP7],['operations@7',OPS7],['finance@7',FIN7],['reviewer@7',REV7],['support@8',SUP8],['operations@8',OPS8]])
        for(const [m,pth] of FAM)for(const qs of NAMES){const x=await api(m,pth+qs,{tok:w.tok,body:{status:'x'}});calls++;if(!(x.status===403&&code(x)==='FORBIDDEN'))leaks.push([who,m,pth+qs,x.status,code(x)]);}
      t('StepA: org-scoped grants denied (403 FORBIDDEN) on every order-family route with every org-naming variant ('+calls+' calls)',leaks.length===0,leaks.slice(0,5));
      // organisation id in the body (top level, nested, array) cannot rescue an org-scoped grant either
      const bleaks=[];for(const body of [{status:'x',organization_id:7},{status:'x',tenant_id:7},{status:'x',data:{items:[{deep:{org_id:7}}]}},{status:'x',organization_id:8}])
        for(const [m,pth] of [['PUT','/api/admin/orders/1/status'],['PUT','/api/admin/returns/00000000-0000-0000-0000-000000000001/status'],['POST','/api/admin/warehouses']]){const x=await api(m,pth,{tok:OPS7.tok,body});if(!(x.status===403&&code(x)==='FORBIDDEN'))bleaks.push([m,pth,JSON.stringify(body).slice(0,40),x.status,code(x)]);}
      t('StepA: org id in the body cannot rescue an org-scoped grant',bleaks.length===0,bleaks.slice(0,5));
      // malformed scope keeps failing closed (400 BAD_SCOPE) and never reaches a handler
      r=await api('GET','/api/admin/orders?organization_id=abc',{tok:SUP7.tok});t('StepA: malformed org id still 400 BAD_SCOPE',r.status===400&&code(r)==='BAD_SCOPE',[r.status,code(r)]);
      // platform scope preserved
      const pleaks=[];for(const [m,pth] of FAM.filter(([m])=>m==='GET'))for(const qs of ['','?organization_id=7','?organization_id=8']){const x=await api(m,pth+qs,{tok:F.tok});if(x.status===403||x.status===401)pleaks.push([m,pth+qs,x.status,code(x)]);}
      t('StepA: founder (platform grant) still passes the gate on every order-family GET, with or without a named org',pleaks.length===0,pleaks.slice(0,5));
      r=await api('PUT','/api/admin/orders/00000000-0000-0000-0000-000000000000/status',{tok:F.tok,body:{status:'PLACED'}});t('StepA: founder write reaches the handler (not a gate denial)',r.status!==403&&r.status!==401,[r.status,code(r)]);
      // a staff member who holds BOTH an org-scoped and a platform grant keeps platform access
      const DUAL=await invite(F,'support',7,'dual7@example.test');await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,'orders.read',NULL) ON CONFLICT DO NOTHING`,[DUAL.id]);
      r=await api('GET','/api/admin/orders?organization_id=7',{tok:DUAL.tok});t('StepA: platform grant + named org passes the gate',r.status!==403&&r.status!==401,[r.status,code(r)]);
      // existing session restrictions unchanged
      r=await api('GET','/api/admin/orders');t('StepA: no session still 401',r.status===401,r.status);
      r=await api('GET','/api/admin/orders?organization_id=7',{tok:sh});t('StepA: shared (legacy) session now denied on the order family',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);
      r=await api('POST','/api/admin/hpay/adjustments',{tok:F.tok,body:{}});t('StepA: money writes still MONEY_DISABLED for founder',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
      // org scoping on every OTHER family is untouched
      r=await api('GET','/api/admin/v165c/audit?organization_id=7',{tok:REV7.tok});t('StepA: non-order families keep org-scoped access (audit read @7)',r.status!==403&&r.status!==401,[r.status,code(r)]);
      r=await api('GET','/api/admin/hpay/overview?organization_id=7',{tok:FIN7.tok});t('StepA: finance@7 org-scoped finance read gate unchanged',r.status!==403&&r.status!==401,[r.status,code(r)]);
      // every denial is audited, and the gate denial occurred before any handler ran (no order rows touched)
      const after=Number((await pool.query(`SELECT count(*) n FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED'`)).rows[0].n);
      t('StepA: denials audited (ROUTE_POLICY_DENIED +'+(after-before)+')',after-before>=calls,[before,after,calls]);
      t('StepA: orders/returns/shipments tables untouched by denied calls',Number((await pool.query(`SELECT (SELECT count(*) FROM orders)+(SELECT count(*) FROM order_returns)+(SELECT count(*) FROM order_shipments) n`)).rows[0].n)===0);
    }
    // ===== Q001-04B-R1: the LEGACY SHARED session is denied on the whole order family before any handler runs =====
    {
      const UU='00000000-0000-0000-0000-000000000001';
      const FAM=[['GET','/api/admin/orders'],['GET','/api/admin/orders/'],['GET','/api/admin/orders/1'],['PUT','/api/admin/orders/'+UU+'/status'],['PATCH','/api/admin/orders/'+UU+'/status'],['POST','/api/admin/orders/'+UU+'/status'],['DELETE','/api/admin/orders/1'],
        ['GET','/api/admin/returns'],['PUT','/api/admin/returns/'+UU+'/status'],['GET','/api/admin/shipments'],['POST','/api/admin/shipments/'+UU+'/shiprocket/create'],
        ['GET','/api/admin/logistics/shipments'],['GET','/api/admin/logistics/exceptions'],['GET','/api/admin/logistics/health'],['POST','/api/admin/logistics/backfill'],['POST','/api/admin/logistics/reconcile-tracking'],['POST','/api/admin/logistics/fleet-zones'],
        ['GET','/api/admin/warehouses'],['POST','/api/admin/warehouses'],['GET','/api/admin/delivery-rates'],['POST','/api/admin/delivery-rates']];
      const SQL=`SELECT (SELECT count(*) FROM orders) o,(SELECT count(*) FROM order_returns) r,(SELECT count(*) FROM order_shipments) s,(SELECT count(*) FROM howdi_warehouses) w,
        (SELECT coalesce(md5(string_agg(t::text,'|' ORDER BY t::text)),'') FROM orders t) oh,(SELECT coalesce(md5(string_agg(t::text,'|' ORDER BY t::text)),'') FROM order_returns t) rh,(SELECT coalesce(md5(string_agg(t::text,'|' ORDER BY t::text)),'') FROM order_shipments t) sh`;
      const snap=async()=>JSON.stringify((await pool.query(SQL)).rows[0]);
      const s0=await snap();const logLen=log.length;
      const leaks=[];let calls=0;
      for(const [m,pth] of FAM)for(const qs of ['','?organization_id=7','?tenant_id=8']){const x=await api(m,pth+qs,{tok:sh,body:{status:'REFUNDED',organization_id:7}});calls++;
        if(!(x.status===403&&code(x)==='SHARED_IDENTITY_NOT_AUTHORISED'))leaks.push([m,pth+qs,x.status,code(x)]);}
      {const x=await fetch(base+'/api/admin/orders',{method:'HEAD',headers:{'x-howdi-admin-token':sh}});t('R1: shared session HEAD on orders denied',x.status===403,x.status);}
      t('R1: legacy shared session denied (403 SHARED_IDENTITY_NOT_AUTHORISED) on every order-family route, read and write ('+calls+' calls)',leaks.length===0,leaks.slice(0,6));
      t('R1: denied shared-session calls changed no order/return/shipment/warehouse data (row counts + content hashes)',await snap()===s0,[s0,await snap()]);
      t('R1: no handler or outbound (Shiprocket) activity in the server log during denied calls',!/shiprocket|Shipment not found|Invalid order status|syncHowdiDelivery/i.test(log.slice(logLen)),log.slice(logLen).split('\n').filter((l)=>/shiprocket|Shipment not found/i.test(l)).slice(0,2));
      // a shared session also cannot satisfy the gate by claiming a staff identity or role
      r=await api('PUT','/api/admin/orders/'+UU+'/status',{tok:sh,body:{status:'REFUNDED',role:'founder',staff_id:Fid,permissions:['orders.manage']}});t('R1: shared session cannot claim a staff identity/role in the body',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);
      r=await api('GET','/api/admin/orders',{tok:'shared-token-not-issued'});t('R1: an invalid token is still 401',r.status===401,r.status);
      // preserved: platform staff, org-scoped denial, other families, money, step-up
      r=await api('GET','/api/admin/orders',{tok:F.tok});t('R1: platform staff (founder) still passes the order gate',r.status!==403&&r.status!==401,[r.status,code(r)]);
      r=await api('GET','/api/admin/orders?organization_id=7',{tok:SUP7.tok});t('R1: org-scoped staff still denied FORBIDDEN',r.status===403&&code(r)==='FORBIDDEN',[r.status,code(r)]);
      r=await api('GET','/api/admin/categories',{tok:sh});t('R1: shared session unchanged on a non-order family',r.status!==403&&r.status!==401,[r.status,code(r)]);
      r=await api('POST','/api/admin/hpay/adjustments',{tok:sh,body:{}});t('R1: shared session money write still refused',r.status===403,[r.status,code(r)]);
      r=await api('POST','/api/admin/hpay/adjustments',{tok:F.tok,body:{}});t('R1: founder money write still MONEY_DISABLED',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
      const denied=Number((await pool.query(`SELECT count(*) n FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED' AND metadata->>'code'='SHARED_IDENTITY_NOT_AUTHORISED'`)).rows[0].n);
      t('R1: shared-session denials are audited ('+denied+')',denied>=calls,[denied,calls]);
    }
    // client-supplied role/actor/scope cannot widen access
    r=await api('POST','/api/admin/orders/1/status?organization_id=7',{tok:SUP7.tok,body:{status:'x',role:'founder',organization_id:8,permissions:['orders.manage']}});t('client role/permission fields ignored',r.status===403,r.status);
    // --- suspended staff lose access at once
    await pool.query(`UPDATE howdi_staff SET status='suspended' WHERE id=$1`,[OPS7.id]);
    r=await api('GET','/api/admin/orders?organization_id=7',{tok:OPS7.tok});t('suspended staff denied immediately',r.status===401||r.status===403,r.status);
    // --- Vibe admin routes under the same permission system
    r=await api('GET','/api/v1/vibes/admin/commerce-integrity/health');t('vibe admin: no session 401',r.status===401,r.status);
    r=await api('GET','/api/v1/vibes/admin/commerce-integrity/health',{tok:REV7.tok});t('vibe admin: reviewer@7 without platform scope denied',r.status===403,r.status);
    r=await api('GET','/api/v1/vibes/admin/commerce-integrity/health',{tok:F.tok});t('vibe admin: founder allowed',r.status===200,[r.status,r.text.slice(0,100)]);
    r=await api('POST','/api/v1/vibes/admin/commerce-integrity/scan',{tok:REV7.tok,body:{}});t('vibe admin: reviewer cannot run scan',r.status===403,r.status);
    r=await api('POST','/api/v1/vibes/admin/commerce/cart-abandonment-scan',{tok:SUP7.tok,body:{}});t('vibe admin: support cannot run abandonment scan',r.status===403,r.status);
    r=await api('GET','/api/v1/vibes/admin/commerce-integrity/health',{tok:sh});// SHOP-SEC-01 P1: commerce-integrity health is platform-only global order-linked data; a shared session is refused (was a transitional allowance)
    t('vibe admin: shared session refused on platform-only commerce-integrity health',r.status===403,r.status);
    // Q-004-C2: security-audit rows reject UPDATE, DELETE, and TRUNCATE at the database layer.
    const auditProbe=(await pool.query(`INSERT INTO howdi_admin_security_audit(username,action,method,path,metadata) VALUES('q004-test','Q004_APPEND_ONLY_PROBE','POST','/test','{}') RETURNING id`)).rows[0].id;
    let secUpd=null;try{await pool.query(`UPDATE howdi_admin_security_audit SET action='ALTERED' WHERE id=$1`,[auditProbe]);}catch(e){secUpd=e.message;}
    t('Q-004 C2: Admin security audit rejects UPDATE',/append-only/.test(secUpd||''),secUpd);
    let secDel=null;try{await pool.query(`DELETE FROM howdi_admin_security_audit WHERE id=$1`,[auditProbe]);}catch(e){secDel=e.message;}
    t('Q-004 C2: Admin security audit rejects DELETE',/append-only/.test(secDel||''),secDel);
    let secTruncate=null;try{await pool.query(`TRUNCATE howdi_admin_security_audit`);}catch(e){secTruncate=e.message;}
    t('Q-004 C2: Admin security audit rejects TRUNCATE',/append-only/.test(secTruncate||''),secTruncate);
    t('Q-004 C2: probe audit row remains present and unmodified',Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_security_audit WHERE id=$1 AND action='Q004_APPEND_ONLY_PROBE'`,[auditProbe])).rows[0].n)===1);
    const sharedLogoutToken=(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.token;
    r=await api('POST','/api/admin/staff/logout',{tok:sharedLogoutToken});t('shared session may logout its own verified session',r.status===200,r.status);
    r=await api('GET','/api/admin/staff/me',{tok:sharedLogoutToken});t('shared logout revokes that same session',r.status===401,r.status);
    // --- audit trail of denials
    const au=(await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED'`)).rows[0].n;t('route denials are audited',au>10,au);
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`adm-routes-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
