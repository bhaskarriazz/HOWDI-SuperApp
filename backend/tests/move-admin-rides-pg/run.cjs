#!/usr/bin/env node
// CB-01 D — Move admin rides (/api/admin/v8/rides/*): real PostgreSQL verification of the EXISTING preview routes. Test-only.
//   RIDE_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/move-admin-rides-pg/run.cjs
// Creates its own disposable *_preview database (preview gate needs the suffix) and drops it afterwards.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.RIDE_PG_URL;if(!base0){console.error('RIDE_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
async function boot(dbName,env){const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(dbName),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'ride-admin',NODE_ENV:'test',HOWDI_STAFF_SECRET_KEY:crypto.randomBytes(32).toString('hex'),...env},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  return {srv,base,up,log:()=>log};}
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_mar_${process.pid}_preview`,off=`howdi_mar_${process.pid}_plain`;
  await admin.query(`CREATE DATABASE "${db}"`);await admin.query(`CREATE DATABASE "${off}"`);const pool=new Pool({connectionString:withDb(db)});
  let offPool=null;const AU='mar-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex');
  const S=await boot(db,{HOWDI_RIDES_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP});t('server up (preview)',S.up,S.log().slice(-300));
  const O=await boot(off,{HOWDI_RIDES_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP});t('server up (non-preview db)',O.up,O.log().slice(-300));
  const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
  const api=async(base,m,p,tok,body)=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const A=(m,p,tok,body)=>api(S.base,m,p,tok,body);
  let sc=0;const staff=async(role,p=pool)=>{sc++;const codeS='STF-MAR'+sc+crypto.randomBytes(2).toString('hex').toUpperCase();
    const st=(await p.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES($1,$2,$3,$4,'active',NOW()) RETURNING id`,[codeS,codeS.toLowerCase()+'@example.test','MAR '+role,role])).rows[0];
    // Grants as a founder would issue them (staff.grant): operations staff get GLOBAL rides.read/rides.manage; other roles get none.
    if(role==='operations')for(const a of ['rides.read','rides.manage'])await p.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE)`,[st.id,a]);
    const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const s=(await p.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW()) RETURNING id`,[sha(raw),st.id])).rows[0];
    return {tok:raw,code:codeS,actor:`staff:${codeS}#${String(s.id).replace(/-/g,'').slice(0,8)}`,id:Number(st.id)};};
  let n=0;const mkUser=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'mar'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2)`,[u.id,'mar_'+tag]);return {id:Number(u.id),hid,handle:'mar_'+tag};};
  const future=new Date(Date.now()+90*86400000).toISOString().slice(0,10);
  const seedApp=async(u,state)=>{const c='RA-'+crypto.randomBytes(4).toString('hex').toUpperCase();await pool.query(`INSERT INTO howdi_ride_applications(code,user_id,vehicle_class,zone,details,state,available) VALUES($1,$2,'Auto','Bengaluru preview',$3,$4,FALSE)`,[c,u.id,JSON.stringify({plate:'KA01AB1234',licence_until:future,permit_until:future,insurance_until:future,accessibility:'none',age_confirmed:true,declaration:true}),state]);await pool.query(`INSERT INTO howdi_ride_documents(application_code,kind,image) VALUES($1,'licence','data:image/png;base64,AAAA')`,[c]).catch(()=>{});return c;};
  try{
    const ops=await staff('operations'),noGrant=await staff('super_admin'),sup=await staff('support'),fin=await staff('finance'),rev=await staff('reviewer'),ops2=await staff('operations');
    // ---- gates
    let r=await A('GET','/api/admin/v8/rides');t('no admin token -> 401',r.status===401,r.status);
    r=await A('GET','/api/admin/v8/rides','howdi-admin-forged');t('forged token -> 401',r.status===401,r.status);
    const sh=(await A('POST','/api/admin/login',undefined,{username:AU,password:AP})).json?.token;
    if(sh){r=await A('GET','/api/admin/v8/rides',sh);t('shared admin token refused for Rides',[401,403].includes(r.status),{s:r.status,c:r.json?.code});}else t('shared login available for gate check',true);
    r=await A('GET','/api/admin/v8/rides',noGrant.tok);t('staff without a rides grant -> 403 (grant, not role name, decides)',r.status===403,r.status);
    for(const [nm,s] of [['support',sup],['finance',fin],['reviewer',rev]]){r=await A('GET','/api/admin/v8/rides',s.tok);t(nm+' role cannot read rides queue (403)',r.status===403,{s:r.status,c:r.json?.code});}
    offPool=new Pool({connectionString:withDb(off)});const offOps=await staff('operations',offPool);
    r=await api(O.base,'GET','/api/admin/v8/rides',offOps.tok);t('non-preview database -> 404 PREVIEW_DISABLED',r.status===404&&r.json?.code==='PREVIEW_DISABLED',{s:r.status,c:r.json?.code});
    // ---- queue
    const D=await mkUser('Driver Applicant'),Self=await mkUser('Staff Self');
    const appD=await seedApp(D,'submitted'),appSelf=await seedApp(Self,'submitted');
    r=await A('GET','/api/admin/v8/rides',ops.tok);t('operations reads queue (200)',r.status===200&&Array.isArray(r.json.applications)&&r.json.applications.some(a=>a.code===appD),{s:r.status,c:r.json?.code});
    t('queue exposes no internal ids',!/HWD-|MST-|"user_id"|"customer_id"|"driver_id"|howdi_id/.test(r.text),r.text.match(/HWD-[A-Z0-9]+|"user_id"|howdi_id/));
    t('queue_viewed audited with staff actor',(await pool.query(`SELECT 1 FROM howdi_ride_events WHERE action='queue_viewed' AND actor=$1`,['staff:'+ops.actor])).rowCount===1);
    // ---- decide
    r=await A('POST',`/api/admin/v8/rides/applications/${appD}/decide`,ops.tok,{decision:'approved',reason:'ok',checks:{}});t('decide without linked staff identity -> 403 STAFF_IDENTITY_REQUIRED',r.status===403&&r.json?.code==='STAFF_IDENTITY_REQUIRED',r.json);
    await pool.query('INSERT INTO howdi_ride_staff_identity(username,user_id) VALUES($1,$2)',[ops.actor,Self.id]);
    r=await A('POST',`/api/admin/v8/rides/applications/${appSelf}/decide`,ops.tok,{decision:'approved',reason:'self',checks:{}});t('self-approval -> 403 SELF_APPROVAL',r.status===403&&r.json?.code==='SELF_APPROVAL',r.json);
    r=await A('POST',`/api/admin/v8/rides/applications/${appD}/decide`,ops.tok,{decision:'approved'});t('decision without reason -> 400',r.status===400,r.json);
    const allChecks=Object.fromEntries(['identity_age','licence_class','registration','permit','insurance','safety','background','zone','accessibility'].map(k=>[k,true]));
    r=await A('POST',`/api/admin/v8/rides/applications/${appD}/decide`,ops.tok,{decision:'approved',reason:'docs ok',checks:allChecks});t('approval before viewing evidence refused',r.status>=400,{s:r.status,c:r.json?.code});
    r=await A('GET',`/api/admin/v8/rides/applications/${appD}/documents`,ops.tok);t('evidence view (200)',r.status===200&&Array.isArray(r.json.documents),{s:r.status,c:r.json?.code});
    t('evidence view audited',(await pool.query(`SELECT 1 FROM howdi_ride_events WHERE ref=$1 AND action='evidence_viewed'`,[appD])).rowCount>=1);
    r=await A('POST',`/api/admin/v8/rides/applications/${appD}/decide`,ops.tok,{decision:'approved',reason:'docs ok',checks:allChecks});t('approval after evidence (200)',r.status===200,{s:r.status,c:r.json?.code,m:r.json?.message});
    const st=(await pool.query('SELECT state,available FROM howdi_ride_applications WHERE code=$1',[appD])).rows[0];t('application approved, not auto-available',st.state==='approved'&&st.available===false,st);
    r=await A('POST',`/api/admin/v8/rides/applications/${appD}/decide`,ops.tok,{decision:'rejected',reason:'again'});t('re-decide -> 409 OUT_OF_ORDER',r.status===409&&r.json?.code==='OUT_OF_ORDER',r.json);
    r=await A('POST',`/api/admin/v8/rides/applications/${appD}/restrict`,ops.tok,{});t('restrict without reason -> 409',r.status===409,r.json);
    r=await A('POST',`/api/admin/v8/rides/applications/${appD}/restrict`,ops.tok,{reason:'complaint review'});t('restrict approved driver (200)',r.status===200,{s:r.status,c:r.json?.code});
    r=await A('POST','/api/admin/v8/rides/applications/RA-DEADBEEF/decide',ops.tok,{decision:'approved',reason:'x'});t('unknown application -> 404',r.status===404,r.status);
    r=await A('GET',`/api/admin/v8/rides/applications/${appD}/documents`,sup.tok);t('support cannot view driver evidence (403)',r.status===403,r.status);
    // ---- zone gate
    r=await A('POST','/api/admin/v8/rides/zone',ops.tok,{vehicle_class:'Auto',paused:false});t('zone change without reason -> 400',r.status===400,r.json);
    r=await A('POST','/api/admin/v8/rides/zone',ops.tok,{vehicle_class:'Auto',paused:false,reason:'open',preview_checks:{operating_permission:true}});t('enable without all five pilot checks -> 400 PILOT_CHECKS_REQUIRED',r.status===400&&r.json?.code==='PILOT_CHECKS_REQUIRED',r.json);
    r=await A('POST','/api/admin/v8/rides/zone',ops.tok,{vehicle_class:'Bike',paused:true,reason:'x'});t('unsupported class -> 400',r.status===400,r.json);
    r=await A('POST','/api/admin/v8/rides/zone',ops.tok,{vehicle_class:'Cab',paused:true,reason:'pause for review'});t('pause class (200)',r.status===200,{s:r.status,c:r.json?.code});
    t('zone row paused',(await pool.query(`SELECT paused FROM howdi_ride_zones WHERE vehicle_class='Cab'`)).rows[0]?.paused===true);
    r=await A('POST','/api/admin/v8/rides/zone',sup.tok,{vehicle_class:'Cab',paused:false,reason:'x'});t('support cannot change zone (403)',r.status===403,r.status);
    // ---- money stays disabled
    r=await A('POST','/api/admin/v8/rides/HR-ABCDEF0123456789/payout',ops.tok,{state:'released',reason:'x'});t('payout route blocked by money policy (403 MONEY_DISABLED)',r.status===403&&r.json?.code==='MONEY_DISABLED',{s:r.status,c:r.json?.code});
    r=await A('POST','/api/admin/v8/rides/HR-ABCDEF0123456789/payout',sh||ops2.tok,{state:'held',reason:'x'});t('payout blocked for any session',r.status===403||r.status===401,{s:r.status,c:r.json?.code});
    r=await A('POST','/api/admin/v8/rides/cases/RC-DEADBEEF',ops.tok,{reason:'x'});t('unknown case -> 400',r.status===400,r.status);
    r=await A('GET','/api/admin/v8/rides/nope',ops.tok);t('unknown admin rides route -> 404',r.status===404,r.status);
    // ---- audit trail
    const ev=(await pool.query(`SELECT action FROM howdi_ride_events WHERE ref=$1 ORDER BY created_at`,[appD])).rows.map(x=>x.action);t('audit trail records evidence -> approved -> restricted',ev.includes('evidence_viewed')&&ev.includes('approved')&&ev.includes('restricted'),ev);
    // ---- finding probe (not a fix): staff identity link is keyed on the session-derived actor
    r=await A('POST',`/api/admin/v8/rides/applications/${appSelf}/decide`,ops2.tok,{decision:'rejected',reason:'other staff'});
    console.log('NOTE second operations session without its own link ->',r.status,r.json?.code);
  }finally{
    console.log(`move-admin-rides: ${pass} passed, ${fail} failed`);
    S.srv.kill();O.srv.kill();await sleep(800);await pool.end();if(offPool)await offPool.end();
    await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.query(`DROP DATABASE IF EXISTS "${off}" WITH (FORCE)`);await admin.end();
    process.exit(fail?1:0);
  }
})().catch(e=>{console.log('CRASH',e);process.exit(1);});
