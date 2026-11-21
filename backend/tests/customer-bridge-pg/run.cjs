#!/usr/bin/env node
// Batch 6: customer-to-Admin bridge (Boost requests, SmartView reports, plan discovery) end to end.
//   CUSTB_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/customer-bridge-pg/run.cjs
// Real server.js + real SQL. MFA itself is covered by adm-staff-pg; here staff sessions are minted directly with mfa_verified_at set.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.CUSTB_PG_URL;if(!base0){console.error('CUSTB_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_custb_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const AU='cb-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex');
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_CUSTOMER_WRITES_PER_MIN:'40',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:crypto.randomBytes(32).toString('hex')},stdio:['ignore','pipe','pipe']});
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
    r=await api('GET','/api/admin/staff',{tok:sh});t('shared session may still list staff while bootstrapping',r.status===200,r.status);
    r=await api('POST','/api/admin/authz/check',{tok:sh,body:{action:'orders.read'}});t('shared session holds no business permission',r.json&&r.json.allowed===false&&r.json.reason==='SHARED_IDENTITY_NOT_AUTHORISED',r.text);
    const invite=async(by,role,org,email)=>{const r=await api('POST','/api/admin/staff',{tok:by.tok,body:{email,display_name:role+org,role,organization_id:org,grants:(TEMPLATES[role].actions||[]).filter((a)=>!CATALOG[a].money&&!(org!=null&&CATALOG[a].global_only)&&(role!=='super_admin'||a!=='safety.manage')).map((action)=>({action,organization_id:TEMPLATES[role].global?null:org}))}});if(r.status!==201)return {r};const id=Number(r.json.staff.id);await pool.query(`UPDATE howdi_staff SET status='active' WHERE id=$1`,[id]);const s=await session(id);return {id,tok:s.tok,sid:s.id,r};};

    const code=(r)=>r.json&&r.json.code;
    // ---- customers (real users + real sessions)
    let n=0;const mkU=async(name,opts={})=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id,identity_uuid`,[name,'cb'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),uuid:u.identity_uuid,tok};};
    const cust=async(m,p,c,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(c&&c.tok?{authorization:'Bearer '+c.tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x);}catch{}return {status:r.status,json:j,text:x};};
    const A=await mkU('Asha Creator'),B=await mkU('Bala Seller'),C=await mkU('Chitra Plain');
    await pool.query(`INSERT INTO howdi_connect_profiles(user_id) VALUES($1),($2)`,[A.id,B.id]);
    const post=(await pool.query(`INSERT INTO howdi_community_posts(user_id,content) VALUES($1,'Hello village') RETURNING id`,[A.id])).rows[0].id;
    const postB=(await pool.query(`INSERT INTO howdi_community_posts(user_id,content) VALUES($1,'Bala post') RETURNING id`,[B.id])).rows[0].id;
    await pool.query(`INSERT INTO vibes(vibe_code,creator_user_id,status,visibility) VALUES('VB-A1',$1,'published','public'),('VB-A2',$1,'draft','public')`,[String(A.id)]);
    await pool.query(`INSERT INTO howdi_shop_seller_profiles_v162c(seller_user_id,storefront_name,business_status) VALUES($1,'Bala Mart','ACTIVE')`,[B.uuid]);
    // ---- authentication
    for(const [m,p] of [['GET','/api/v8/boost/eligibility'],['POST','/api/v8/boost/requests'],['GET','/api/v8/boost/requests'],['POST','/api/v8/smartview/reports'],['GET','/api/v8/smartview/reports'],['GET','/api/v8/subscriptions/plans']]){let r=await cust(m,p,null,m==='POST'?{}:undefined);t(m+' '+p+': no session → 401',r.status===401,r.status);r=await cust(m,p,{tok:'bogus-token'},m==='POST'?{}:undefined);t(m+' '+p+': bad token → 401',r.status===401,r.status);}
    // ================= Boost: eligibility
    r=await cust('GET','/api/v8/boost/eligibility',A);const el=Object.fromEntries(r.json.types.map((x)=>[x.type,x.eligible]));t('eligibility reflects the real account (A: profile+post+vibe, no store)',el.Profile&&el.Post&&el.Vibe&&!el.Store&&r.json.payments.available===false,r.text.slice(0,200));
    r=await cust('GET','/api/v8/boost/eligibility',C);t('plain user is eligible for nothing',r.json.types.every((x)=>!x.eligible));
    // validation
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Rocket',name:'Hello there'});t('bad type 400',r.status===400&&code(r)==='INVALID_TYPE',r.text.slice(0,100));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'ab'});t('short name 400',r.status===400,r.status);
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Visit now',headline:'see https://evil.example'});t('links in copy refused',r.status===400&&code(r)==='LINKS_NOT_ALLOWED',r.text.slice(0,100));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Post',name:'Boost my post'});t('post boost needs a target',r.status===400&&code(r)==='TARGET_REQUIRED',r.text.slice(0,100));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Post',name:'Boost my post',target:String(postB)});t("cannot boost someone else's post (404, indistinguishable)",r.status===404,r.status);
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Audience test',preferences:{interests:['Hindu festivals']}});t('targeting by religion refused',r.status===400&&code(r)==='PROHIBITED_TARGETING',r.text.slice(0,100));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Audience test',preferences:{age_min:50,age_max:20}});t('inverted age range refused',r.status===400&&code(r)==='INVALID_PREFERENCES',r.text.slice(0,100));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Audience test',preferences:'everyone'});t('non-object preferences refused',r.status===400&&code(r)==='INVALID_PREFERENCES',r.text.slice(0,100));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Vibe',name:'Boost my vibe',target:'VB-A2'});t('draft vibe not eligible',r.status===403||r.status===400,r.status);
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Store',name:'Boost my store'});t('no store → not eligible (403)',r.status===403&&code(r)==='NOT_ELIGIBLE',r.text.slice(0,100));
    r=await cust('POST','/api/v8/boost/requests',C,{type:'Profile',name:'Boost profile'});t('no Connect profile → not eligible',r.status===403,r.status);
    // submit
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Post',name:'Winter blankets',headline:'Warm and guaranteed to last',sub:'Hand-woven in Warangal',target:String(post),declares:['Minors'],user_id:B.id,organization_id:7,owner:'EVIL',status:'approved',price:999});
    t('post boost submitted (201), pending, no price, promotion not active',r.status===201&&r.json.request.status==='pending'&&r.json.request.price===null&&r.json.request.promotion_active===false&&r.json.request.paid_promotion==='not_available',r.text.slice(0,300));
    const R1=r.json.request.code;
    const dbrow=(await pool.query(`SELECT submitted_by,owner_ref,status,flags,creative FROM howdi_boost_requests WHERE code=$1`,[R1])).rows[0];
    t('owner comes from the session, client fields ignored; status forced pending',Number(dbrow.submitted_by)===A.id&&dbrow.owner_ref==='user:'+A.id&&dbrow.status==='pending',dbrow);
    t('flags = declared + server-detected (Minors declared, Claims from "guaranteed")',dbrow.flags.includes('Minors')&&dbrow.flags.includes('Claims'),dbrow.flags);
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Post',name:'Winter blankets again',target:String(post)});t('duplicate for the same target → 409 with the existing code',r.status===409&&code(r)==='DUPLICATE_REQUEST'&&r.json.existing===R1,r.text.slice(0,200));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Promote my profile',headline:'Teacher and artist'});t('profile boost submitted',r.status===201,r.text.slice(0,150));const R2=r.json.request.code;
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Vibe',name:'Festival vibe',target:'VB-A1'});t('published public vibe submitted',r.status===201,r.text.slice(0,150));const R3=r.json.request.code;
    r=await cust('POST','/api/v8/boost/requests',B,{type:'Store',name:'Bala Mart sale',headline:'Open daily'});t('store boost (active seller) submitted',r.status===201,r.text.slice(0,150));const RB=r.json.request.code;
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Vibe',name:'Another vibe',target:'VB-A1'});t('open-request cap (3) enforced',r.status===429&&code(r)==='TOO_MANY_OPEN'||r.status===409,r.text.slice(0,120));
    // cross-user isolation
    r=await cust('GET','/api/v8/boost/requests',B);t("B's list contains only B's request",r.json.requests.length===1&&r.json.requests[0].code===RB,r.text.slice(0,200));
    r=await cust('GET','/api/v8/boost/requests/'+R1,B);t("B cannot read A's request (404)",r.status===404,r.status);
    r=await cust('POST','/api/v8/boost/requests/'+R1+'/resubmit',B,{name:'Hijack copy'});t("B cannot resubmit A's request (404)",r.status===404,r.status);
    r=await cust('GET','/api/v8/boost/requests/BST-999999',A);t('unknown code 404',r.status===404);
    // ================= Admin sees them
    r=await api('GET','/api/admin/boosts',{tok:F.tok});const codes=r.json.items.map((x)=>x.code);t('Admin queue shows the three customer requests with owner label and flags',[R1,R2,R3,RB].every((c)=>codes.includes(c))&&r.json.items.find((x)=>x.code===R1).flags.includes('Claims')&&r.json.items.find((x)=>x.code===R1).owner==='Asha Creator',r.text.slice(0,300));
    // ================= Admin review → customer status
    r=await api('POST',`/api/admin/boosts/${R1}/decide`,{tok:F.tok,body:{decision:'request_changes',reason:'Remove the word guaranteed and the child claim.'}});
    r=await cust('GET','/api/v8/boost/requests/'+R1,A);t('customer sees Admin\'s request for changes with the reviewer message, no staff identity',r.json.request.status==='changes_requested'&&r.json.request.can_resubmit===true&&/guaranteed/.test(r.json.request.message_from_review)&&!/staff|STF-|operator/i.test(r.text),r.text.slice(0,300));
    r=await cust('POST','/api/v8/boost/requests/'+R2+'/resubmit',A,{name:'x'});t('cannot resubmit a request that is not waiting for changes (409)',(r.status===400||r.status===409),r.status);
    r=await cust('POST','/api/v8/boost/requests/'+R1+'/resubmit',A,{name:'Winter blankets',headline:'Warm hand-woven blankets',sub:'Made in Warangal'});t('resubmit returns it to the Admin queue',r.status===200&&r.json.request.status==='pending',r.text.slice(0,200));
    r=await api('GET','/api/admin/boosts',{tok:F.tok});t('Admin queue shows the resubmitted copy',r.json.items.find((x)=>x.code===R1).creative.headline==='Warm hand-woven blankets');
    r=await api('POST',`/api/admin/boosts/${R1}/decide`,{tok:F.tok,body:{decision:'approve',reason:'Copy fixed, checked the claim evidence'}});
    r=await cust('GET','/api/v8/boost/requests/'+R1,A);t('approved: customer sees Approved but NOTHING is running or charged; internal reason not shown',r.json.request.status==='approved'&&r.json.request.promotion_active===false&&r.json.request.price===null&&r.json.request.message_from_review===null&&/nothing was charged/.test(r.json.request.note),r.text.slice(0,300));
    t('timeline is customer-safe and ordered',r.json.request.timeline.map((e)=>e.event).join('>')==='Submitted>Changes requested>Resubmitted>Approved',r.json.request.timeline);
    await api('POST',`/api/admin/boosts/${R2}/decide`,{tok:F.tok,body:{decision:'reject',reason:'Profile boost not available for this account'}});
    r=await cust('GET','/api/v8/boost/requests/'+R2,A);t('rejected: customer sees the reviewer message',r.json.request.status==='rejected'&&/not available/.test(r.json.request.message_from_review));
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Promote my profile again'});t('after a rejection a new request is allowed',r.status===201,r.text.slice(0,120));
    await api('POST',`/api/admin/boosts/${R1}/state`,{tok:F.tok,body:{action:'pause',reason:'Owner asked'}});
    r=await cust('GET','/api/v8/boost/requests/'+R1,A);t('pause is reflected',r.json.request.status==='paused');
    r=await cust('POST','/api/v8/boost/requests/'+R1+'/withdraw',A,{});t('paused request cannot be withdrawn here (409)',r.status===409,r.status);
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Withdraw me',headline:'Teaching weaving'});const W1=(r.json&&r.json.request&&r.json.request.code)||(r.json&&r.json.existing);t('an active request exists to withdraw',/^BST-\d+$/.test(W1||''),r.text.slice(0,120));
    r=await cust('POST','/api/v8/boost/requests/'+W1+'/withdraw',B,{});t("B cannot withdraw A's request (404)",r.status===404,r.status);
    r=await cust('POST','/api/v8/boost/requests/'+W1+'/withdraw',A,{});t('owner withdraws: Closed, not withdrawable, timeline says Withdrawn by you',r.status===200&&r.json.request.status==='stopped'&&r.json.request.status_label==='Closed'&&r.json.request.can_withdraw===false&&r.json.request.timeline.some((e)=>e.event==='Withdrawn by you')&&r.json.request.promotion_active===false,r.text.slice(0,200));
    r=await cust('POST','/api/v8/boost/requests/'+W1+'/withdraw',A,{});t('second withdraw is 409',r.status===409,r.status);
    r=await api('GET','/api/admin/boosts?view=campaigns',{tok:F.tok});t('Admin sees the withdrawn request as stopped, not pending',!(r.json.items||[]).some((x)=>x.code===W1&&x.status==='pending'),r.status);
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Profile',name:'Withdraw me again',headline:'Teaching weaving'});const W2=r.json&&r.json.request&&r.json.request.code;t('withdrawing freed the target: a new request is accepted',r.status===201,r.text.slice(0,120));
    await cust('POST','/api/v8/boost/requests/'+W2+'/withdraw',A,{});
    r=await cust('POST','/api/v8/boost/requests',A,{type:'Post',name:'Winter blankets 3',target:String(post)});t('a paused request still blocks duplicates',r.status===409);
    // nothing for payments was touched
    t('no payment/ledger rows created by any boost flow',(await pool.query(`SELECT COUNT(*)::int n FROM information_schema.tables WHERE table_name IN ('howdi_boost_payments','howdi_boost_invoices')`)).rows[0].n===0);
    // ================= SmartView reports
    const rep=(c,b)=>cust('POST','/api/v8/smartview/reports',c,b);
    r=await rep(A,{url:'not a url'});t('invalid URL 400',r.status===400&&code(r)==='INVALID_URL',r.text.slice(0,100));
    r=await rep(A,{url:'javascript:alert(1)'});t('non-http scheme refused',r.status===400);
    r=await rep(A,{url:'http://192.168.1.4/'});t('private address refused',r.status===400);
    r=await rep(A,{url:'http://localhost:3000/x'});t('localhost refused',r.status===400);
    r=await rep(A,{url:'https://howdi.in/help'});t('official HOWDI domain refused',r.status===400&&code(r)==='OFFICIAL_DOMAIN');
    r=await rep(A,{url:'https://jobs-fee-now.site/apply?token=SECRET123&phone=9999999999',note:'Asks for ₹500 fee',user_id:B.id,reporter_label:'EVIL',status:'blocked'});
    t('report accepted (201), open, enforcement off',r.status===201&&r.json.report.status==='open'&&r.json.enforcement===false,r.text.slice(0,250));const P1=r.json.report.code;
    const srow=(await pool.query(`SELECT domain,quote,reporter_label,reporter_user_id,status FROM howdi_sv_reports WHERE code=$1`,[P1])).rows[0];
    t('only the domain is stored (query string with token/phone dropped); reporter from session; client fields ignored',srow.domain==='jobs-fee-now.site'&&Number(srow.reporter_user_id)===A.id&&srow.reporter_label==='Member'&&srow.status==='open'&&!/SECRET123|9999999999/.test(JSON.stringify(srow)),srow);
    r=await rep(A,{url:'https://JOBS-FEE-NOW.site/other'});t('duplicate open report for the same site → 409',r.status===409&&code(r)==='DUPLICATE_REPORT'&&r.json.existing===P1,r.text.slice(0,150));
    r=await rep(B,{url:'https://jobs-fee-now.site/'});t('a different user may report the same site',r.status===201);const P1b=r.json.report.code;
    r=await cust('GET','/api/v8/smartview/reports',A);t("A's list shows only A's report; B's code is hidden",r.json.reports.length===1&&r.json.reports[0].code===P1&&r.json.enforcement.active===false,r.text.slice(0,200));
    r=await cust('GET','/api/v8/smartview/reports/'+P1b,A);t("A cannot read B's report (404)",r.status===404);
    r=await api('GET','/api/admin/smartview',{tok:F.tok});t('Admin SmartView queue lists both reports',r.json.reports.filter((x)=>x.domain==='jobs-fee-now.site').length===2,r.text.slice(0,200));
    r=await api('POST',`/api/admin/smartview/reports/${P1}/resolve`,{tok:F.tok,body:{action:'block'}});
    r=await cust('GET','/api/v8/smartview/reports/'+P1,A);t('customer sees Blocked, no staff identity',r.json.report.status==='blocked'&&r.json.report.status_label==='Blocked'&&!/STF-|staff/i.test(r.text),r.text.slice(0,200));
    r=await rep(C,{url:'https://sub.jobs-fee-now.site/'});t('reporting an already-blocked site: acknowledged, no new queue item',r.status===200&&r.json.already_blocked===true&&(await pool.query(`SELECT COUNT(*)::int n FROM howdi_sv_reports WHERE reporter_user_id=$1`,[C.id])).rows[0].n===0,r.text.slice(0,150));
    await api('POST',`/api/admin/smartview/reports/${P1b}/resolve`,{tok:F.tok,body:{action:'dismiss'}});
    r=await cust('GET','/api/v8/smartview/reports/'+P1b,B);t('dismissed shows as reviewed, no action',r.json.report.status==='dismissed'&&/no action/.test(r.json.report.status_label));
    // daily limit + open cap
    let lim=null;for(let i=0;i<8;i++){const x=await rep(C,{url:`https://scam-site-${i}.example.org/`});if(x.status===429){lim=x;break;}}
    t('daily report limit enforced (429)',lim&&lim.status===429&&['DAILY_LIMIT','TOO_MANY_REQUESTS'].includes(code(lim)),lim&&lim.text.slice(0,120));
    // enforcement stays off: reporting never changes the block list by itself
    t('a report alone never blocks anything',(await pool.query(`SELECT COUNT(*)::int n FROM howdi_sv_blocklist WHERE domain LIKE 'scam-site-%'`)).rows[0].n===0);
    // ================= canonical membership catalog (read-only; no entitlement grant)
    r=await cust('GET','/api/v8/subscriptions/plans',C);const pl=r.json;const canonical=['HOWDI_MEMBER','HOWDI_PLUS','HOWDI_PREMIUM'];
    t('plans: canonical identifiers only; billing and organisation access disabled',r.status===200&&pl.plans.map(x=>x.plan_code).join(',')===canonical.join(',')&&pl.billing_available===false&&pl.organisation_access===false,r.text.slice(0,200));
    t('unapproved paid tiers have no price or purchase activation',pl.plans[0].price===0&&pl.plans[0].catalog_status==='AVAILABLE'&&pl.plans.slice(1).every(x=>x.price===null&&x.catalog_status==='PRICING_NOT_FINAL'&&x.purchase_enabled===false));
    t('catalog response contains no identity, subscriber or legacy matrix data',!/user_id|subscriber|howdi_sub_|"slug":"(free|plus|pro|org)"/i.test(r.text));
    r=await cust('POST','/api/v8/subscriptions/plans',C,{plan_code:'HOWDI_PLUS'});t('plans endpoint is read-only (405)',r.status===405);
    const SA=await invite(F,'super_admin',undefined,'sa@example.test');
    const beforeBenefits=JSON.stringify(pl.plans.map(x=>[x.plan_code,x.benefits]));
    const approvalsBefore=Number((await pool.query(`SELECT COUNT(*)::int n FROM howdi_admin_approvals WHERE action='subscriptions.change.initiate'`)).rows[0].n);
    let legacyWrite=await api('POST','/api/admin/subscriptions/changes',{tok:SA.tok,body:{plan:'plus',feature:'ad_free',value:0,reason:'retired catalog test'}});
    t('legacy Admin subscription mutation is disabled',legacyWrite.status===503&&code(legacyWrite)==='CANONICAL_MEMBERSHIP_READ_ONLY',[legacyWrite.status,code(legacyWrite)]);
    legacyWrite=await api('POST','/api/admin/subscriptions/changes/987654321/apply',{tok:SA.tok,body:{}});
    t('legacy Admin apply endpoint is disabled without touching approval state',legacyWrite.status===503&&code(legacyWrite)==='CANONICAL_MEMBERSHIP_READ_ONLY',[legacyWrite.status,code(legacyWrite)]);
    t('retired proposal attempts create no founder approvals',Number((await pool.query(`SELECT COUNT(*)::int n FROM howdi_admin_approvals WHERE action='subscriptions.change.initiate'`)).rows[0].n)===approvalsBefore);
    r=await cust('GET','/api/v8/subscriptions/plans',C);t('legacy writes cannot alter canonical Customer catalog',JSON.stringify(r.json.plans.map(x=>[x.plan_code,x.benefits]))===beforeBenefits);
    // burst limiter (counts every write attempt, including invalid ones)
    const D=await mkU('Dev Spammer');let got429=false;for(let i=0;i<60&&!got429;i++){const x=await rep(D,{url:'bad'});if(x.status===429&&code(x)==='TOO_MANY_REQUESTS')got429=true;}
    t('burst limiter returns 429 after rapid writes',got429);
    // ================= revoked / suspended sessions
    await pool.query(`UPDATE user_sessions SET is_active=FALSE,revoked_at=NOW() WHERE user_id=$1`,[B.id]);
    r=await cust('GET','/api/v8/boost/requests',B);t('revoked session → 401, own data not served',r.status===401);
    r=await cust('POST','/api/v8/boost/requests',B,{type:'Store',name:'Sneaky request'});t('revoked session cannot submit',r.status===401);
    await pool.query(`UPDATE user_sessions SET expires_at=NOW()-INTERVAL '1 minute' WHERE user_id=$1`,[C.id]);
    r=await cust('GET','/api/v8/subscriptions/plans',C);t('expired session → 401',r.status===401);
    await pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`,[A.id]);
    r=await cust('GET','/api/v8/boost/requests',A);t('suspended account → 401',r.status===401);r=await rep(A,{url:'https://another-bad.example.org/'});t('suspended account cannot report',r.status===401);
    await pool.query(`UPDATE users SET account_status='ACTIVE' WHERE id=$1`,[A.id]);
    // a customer token is not an admin token and vice versa
    r=await fetch(base+'/api/admin/boosts',{headers:{authorization:'Bearer '+A.tok,'x-howdi-admin-token':A.tok}});t('customer token cannot open Admin queues',r.status===401||r.status===403,r.status);
    r=await fetch(base+'/api/v8/boost/requests',{headers:{authorization:'Bearer '+F.tok}});t('admin token is not a customer session',r.status===401,r.status);
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`customer-bridge-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
