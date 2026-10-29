#!/usr/bin/env node
// SHOP-SEC-01 P1 — Vibes Admin commerce scope adversarial suite. Real server, disposable PostgreSQL, synthetic rows only.
//   SEC01_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres [SEC01_SERVER_DIR=<dir with server.js>] [SEC01_EVIDENCE=<file>] node tests/shop-sec01-p1-vibes-pg/run.cjs
// Each row records status and any synthetic order-linked marker found in the response. EXPECT_* assertions describe the intended fail-closed behaviour.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const base0=process.env.SEC01_PG_URL;if(!base0){console.error('SEC01_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
const serverDir=process.env.SEC01_SERVER_DIR?path.resolve(process.env.SEC01_SERVER_DIR):path.resolve(__dirname,'../..');
const PRELOAD=path.resolve(__dirname,'../shop-fulfill-sec01-r2-pg/fake-shiprocket.cjs');
const STATE=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'p1v-')),'state.json');fs.writeFileSync(STATE,'{}');
const rows=[];let pass=0,fail=0;
const expect=(id,ok,detail)=>{rows.push({id,kind:'ASSERT',ok:!!ok,detail});ok?pass++:fail++;console.log(ok?"PASS":"FAIL",id,String(JSON.stringify(detail??null)).slice(0,260));};
const observe=(id,detail)=>{rows.push({id,kind:'OBSERVE',detail});console.log('OBS ',id,JSON.stringify(detail).slice(0,260));};
const MARK=['PRV-O1','PRV-O2','SEC-CASE-1','synth-creator-a','synth-viewer-a','synth-creator-b'];
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`p1v_${process.pid}_${Date.now()}`;await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db+'_org';const orgPool=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8}]);
  const pool=new Pool({connectionString:withDb(db)});
  const KEY=crypto.randomBytes(32).toString('hex');const SHARED_PW='p1v-'+KEY.slice(0,10);
  const port=await freePort();let log='';
  const srv=spawn(process.execPath,['-r',PRELOAD,path.join(serverDir,'server.js')],{cwd:serverDir,env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED:'1',ADMIN_USERNAME:'p1shared',ADMIN_PASSWORD:SHARED_PW,NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:KEY,HOWDI_OTP_SECRET:'p1v-otp-'+KEY.slice(0,40),SHIPROCKET_EMAIL:'f@example.test',SHIPROCKET_PASSWORD:'x',FAKE_SHIPROCKET_STATE:STATE},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  const B='http://127.0.0.1:'+port;let up=false;
  for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(B+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  expect('server up',up,up?undefined:log.slice(-300));
  if(!up){srv.kill();process.exit(1);}
  const call=async(m,p,{tok,body,headers={}}={})=>{const h={'content-type':'application/json',...headers};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(B+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const raw=await r.text();return {status:r.status,raw,leak:MARK.filter((x)=>raw.includes(x))};};
  const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
  const adminSession=async(staffId,method='staff')=>{const raw='p1v-admin-'+crypto.randomBytes(12).toString('hex');await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,$3,NOW())`,[sha(raw),staffId,method]);return raw;};
  const staff=async(code,role,org,grants,status='active')=>{const id=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,organization_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[code,code.toLowerCase()+'@example.test',code,role,status,org])).rows[0].id);for(const g of grants)await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,$3)`,[id,g,org]);return id;};
  // ---- Fixtures: two synthetic order-linked attributions/cases; no organisation column exists on either.
  const cust=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('P1 Cust','p1c@example.test','+919900000201','x') RETURNING id`)).rows[0].id);
  const vu1=Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash) VALUES('P1 V1','p1v1@example.test','+919900000211','x') RETURNING id`)).rows[0].id);
  const vp1=Number((await pool.query(`INSERT INTO vendor_profiles(user_id,vendor_code,business_name,owner_name,status) VALUES($1,'P1V1','P1 V1','O','active') RETURNING id`,[vu1])).rows[0].id);
  const mkOrder=async(num)=>{const o=(await pool.query(`INSERT INTO orders(order_number,user_id,status,payment_status,grand_total) VALUES($1,$2,'PROCESSING','PAID',500) RETURNING id`,[num,cust])).rows[0].id;
    const it=(await pool.query(`INSERT INTO order_items(order_id,vendor_profile_id,product_name,quantity,unit_price,line_total,fulfillment_status) VALUES($1,$2,'P1 item',1,500,500,'PENDING') RETURNING id`,[o,vp1])).rows[0].id;return {o,it};};
  const o1=await mkOrder('PRV-O1'),o2=await mkOrder('PRV-O2');
  const att=async(ord,creator)=>(await pool.query(`INSERT INTO vibe_order_attribution(order_id,order_item_id,customer_user_id,creator_user_id,vendor_profile_id,attributed_line_amount,attribution_status,payment_status,order_status,gross_revenue,net_revenue) VALUES($1,$2,$3,$4,$5,500,'CONVERTED','PAID','PLACED',500,450) RETURNING id`,[ord.o,ord.it,cust,creator,vp1])).rows[0].id;
  const a1=await att(o1,'synth-creator-a'),a2=await att(o2,'synth-creator-b');
  await pool.query(`INSERT INTO vibe_creator_earnings_ledger(attribution_id,order_id,order_item_id,creator_user_id,vendor_profile_id,currency,eligible_revenue,commission_type,commission_value,gross_commission,net_commission,funding_source,status,metadata) VALUES($1,$2,$3,'synth-creator-a',$4,'INR',450,'PERCENT',10,45,45,'HOWDI','APPROVED','{}'::jsonb)`,[a1,o1.o,o1.it,vp1]);
  await pool.query(`INSERT INTO vibe_commerce_integrity_cases(case_code,case_type,severity,status,creator_user_id,viewer_user_id,order_id,order_item_id,attribution_id,title,risk_score) VALUES('SEC-CASE-1','ATTRIBUTION_MISMATCH','HIGH','OPEN','synth-creator-a','synth-viewer-a',$1,$2,$3,'Synthetic case',70)`,[o1.o,o1.it,a1]);
  await pool.query(`INSERT INTO vibe_commerce_integrity_cases(case_code,case_type,severity,status,creator_user_id,viewer_user_id,order_id,order_item_id,attribution_id,title,risk_score) VALUES('SEC-CASE-2','ATTRIBUTION_MISMATCH','HIGH','OPEN','synth-creator-b','synth-viewer-b',$1,$2,$3,'Synthetic case 2',60)`,[o2.o,o2.it,a2]);
  // ---- Principals
  const revOrg7=await staff('P1-REV7','reviewer',7,['vibes.admin.read','orders.read']);
  const opsOrg7=await staff('P1-OPS7','operations',7,['vibes.admin.read','vibes.admin.manage','orders.read','orders.manage']);
  const revOrg8=await staff('P1-REV8','reviewer',8,['vibes.admin.read']);
  const revGlobal=await staff('P1-REVG','reviewer',null,['vibes.admin.read']);
  const opsGlobal=await staff('P1-OPSG','operations',null,['vibes.admin.read','vibes.admin.manage']);
  const mixed=await staff('P1-MIX7','reviewer',7,['vibes.admin.read']);
  await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,'vibes.admin.read',NULL)`,[mixed]);
  const suspOrg7=await staff('P1-SUSP7','reviewer',7,['vibes.admin.read'],'suspended');
  const T={revOrg7:await adminSession(revOrg7),opsOrg7:await adminSession(opsOrg7),revOrg8:await adminSession(revOrg8),revGlobal:await adminSession(revGlobal),opsGlobal:await adminSession(opsGlobal),mixed:await adminSession(mixed),suspOrg7:await adminSession(suspOrg7),shared:await adminSession(revOrg7,'shared')};
  // ---- Read routes: global order-linked (must be platform-only after correction)
  const GLOBAL_READS=[
    ['GET','/api/v1/vibes/admin/commerce-integrity/dashboard'],
    ['GET','/api/v1/vibes/admin/commerce-integrity/health'],
    ['GET','/api/v1/vibes/admin/commerce/creator-earnings'],
  ];
  const SCOPE_PARAMS=['','?organization_id=7','?organization_id=8','?organization_id=7&organization_id=8','?organization_id=%37','?organizationId=7','?org_id=7','?organization_id=abc','?organization_id=-1'];
  for(const [m,p] of GLOBAL_READS){
    for(const q of SCOPE_PARAMS){
      const r=await call(m,p+q,{tok:T.revOrg7});
      expect(`org-scoped reviewer ${p}${q||' (no param)'}`,(r.status===403||(r.status===400&&/abc|-1/.test(q)))&&r.leak.length===0,{status:r.status,leak:r.leak});
    }
    const ops=await call(m,p+'?organization_id=7',{tok:T.opsOrg7});expect(`org-scoped operations ${p}?organization_id=7`,ops.status===403&&ops.leak.length===0,{status:ops.status,leak:ops.leak});
    const o8=await call(m,p+'?organization_id=7',{tok:T.revOrg8});expect(`org-8 reviewer ${p}?organization_id=7`,o8.status===403&&o8.leak.length===0,{status:o8.status,leak:o8.leak});
    const sus=await call(m,p,{tok:T.suspOrg7});expect(`suspended org-7 reviewer ${p}`,(sus.status===403||sus.status===401)&&sus.leak.length===0,{status:sus.status,leak:sus.leak});
    const sh=await call(m,p+'?organization_id=7',{tok:T.shared});expect(`shared session ${p}`,sh.status===403&&sh.leak.length===0,{status:sh.status,leak:sh.leak});
    const hdr=await call(m,p,{tok:T.revOrg7,headers:{'x-organization-id':'7','x-org-id':'7'}});expect(`org-scoped header injection ${p}`,hdr.status===403&&hdr.leak.length===0,{status:hdr.status,leak:hdr.leak});
    const gl=await call(m,p,{tok:T.revGlobal});expect(`platform reviewer (NULL grant) ${p} remains authorised`,gl.status===200,{status:gl.status,leak:gl.leak});
    const mx=await call(m,p+'?organization_id=7',{tok:T.mixed});expect(`combined platform+org grant ${p} remains authorised`,mx.status===200,{status:mx.status});
  }
  // Concurrency across tenants
  const burst=await Promise.all(Array.from({length:12},(_,i)=>call('GET','/api/v1/vibes/admin/commerce-integrity/dashboard?organization_id='+(i%2?7:8),{tok:i%3?T.revOrg7:T.revOrg8})));
  expect('12 concurrent org-scoped integrity dashboard reads all denied',burst.every((x)=>x.status===403&&x.leak.length===0),{statuses:[...new Set(burst.map((x)=>x.status))]});
  // ---- Routes present in source but unreachable on baseline (handlers sit after the /api/v1/vibes/admin 404 fallback at server.js:24505)
  for(const p of ['/api/v1/vibes/admin/commerce/creator-leaderboard','/api/v1/vibes/admin/commerce/payment-conversion/dashboard']){const r=await call('GET',p,{tok:T.revGlobal});observe('unreachable-on-baseline '+p,{status:r.status});}
  // ---- Control: non-order Vibes admin reads must be unchanged for org-scoped readers (no breadth regression on unrelated functionality)
  for(const p of ['/api/v1/vibes/admin/dashboard','/api/v1/vibes/admin/commerce/campaign-dashboard','/api/v1/vibes/admin/commerce/live-dashboard','/api/v1/vibes/admin/moderation-cases']){
    const r=await call('GET',p,{tok:T.revOrg7});observe(`control org-scoped reviewer ${p}`,{status:r.status});}
  // ---- Money-held control (MONEY_DISABLED expected regardless)
  const money=await call('GET','/api/v1/vibes/admin/commerce/settlements',{tok:T.revGlobal});observe('money-held control settlements (platform)',{status:money.status});
  // ---- Write routes acting on global order-linked data
  const WRITES=[
    ['POST','/api/v1/vibes/admin/commerce/reconcile-orders',{days:1}],
    ['POST','/api/v1/vibes/admin/commerce-integrity/scan',{days:1}],
  ];
  for(const [m,p,b] of WRITES){const r=await call(m,p,{tok:T.opsOrg7,body:b});expect(`org-scoped operations ${m} ${p} denied`,r.status===403,{status:r.status});
    const g=await call(m,p,{tok:T.opsGlobal,body:b});expect(`platform operations ${m} ${p} passes authorisation`,g.status!==401&&g.status!==403,{status:g.status,body:g.raw.slice(0,160)});}
  const caseId=(await pool.query(`SELECT id FROM vibe_commerce_integrity_cases WHERE case_code='SEC-CASE-1'`)).rows[0].id;
  const pr=await call('PATCH','/api/v1/vibes/admin/commerce-integrity/cases/'+caseId,{tok:T.opsOrg7,body:{status:'REVIEWING'}});
  expect('org-scoped operations PATCH integrity case denied',pr.status===403,{status:pr.status});
  const st=(await pool.query(`SELECT status FROM vibe_commerce_integrity_cases WHERE id=$1`,[caseId])).rows[0].status;expect('case status unchanged after denied PATCH',st==='OPEN',{st});
  // ---- Evidence of what the reviewer sees (for the report): counts, identifiers, pagination
  const ev={generated:new Date().toISOString(),serverDir,rows};
  const out=process.env.SEC01_EVIDENCE||path.join(os.tmpdir(),'p1v-evidence.json');fs.writeFileSync(out,JSON.stringify(ev,null,2));
  console.log('\nEvidence:',out);console.log(`PASS ${pass}  FAIL ${fail}`);
  srv.kill();process.exit(0);
})().catch((e)=>{console.error('SUITE ERROR',e&&e.stack||e);process.exit(1);});
