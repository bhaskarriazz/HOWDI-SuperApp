#!/usr/bin/env node
// ADM-ACTOR-001: the audit actor of an Admin action comes from the verified admin session, never from the request body.
//   ACTOR_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/adm-actor-pg/run.cjs
// Real server.js, real SQL, synthetic credentials. Representative routes: learn-earn teacher KYC verify/fail and review (non-money;
// staff-only since Q-010-REV1-R1 C / Q-010-REV2-R1 C, so attribution is proven with individual staff sessions).
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.ACTOR_PG_URL;if(!base0){console.error('ACTOR_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_actor_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const AU='actor-synthetic-admin',AP='actor-pw-'+crypto.randomBytes(6).toString('hex');
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-400));
  const call=async(m,p,{admin:tok,bearer,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;if(bearer)h.authorization='Bearer '+bearer;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
  const mkSession=async(state)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const row=(await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active) VALUES($1,$2,$3,$4) RETURNING id`,[AU,sha(raw),state==='expired'?new Date(Date.now()-3600e3):new Date(Date.now()+3600e3),state!=='revoked'])).rows[0];return {raw,id:row.id,actor:`admin:${AU}#${String(row.id).replace(/-/g,'').slice(0,8)}`};};
  // Q-010-REV2-R1 C: teacher KYC is staff-only, so attribution on these routes is proven with individual staff sessions.
  let sn=0;const mkStaff=async()=>{sn++;const code=`STF-ACT${sn}`;const sid0=(await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES($1,$2,$3,'operations','active',NOW()) RETURNING id`,[code,`act-${sn}@example.test`,`ACT ${sn}`])).rows[0].id;
    await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,'learn.teacher.kyc',NULL,TRUE)`,[sid0]);
    const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const row=(await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active,staff_id,auth_method,mfa_verified_at) VALUES($1,$2,NOW()+INTERVAL '1 hour',TRUE,$3,'staff',NOW()) RETURNING id`,[`staff:${code}`,sha(raw),sid0])).rows[0];
    return {raw,id:row.id,actor:`staff:${code}#${String(row.id).replace(/-/g,'').slice(0,8)}`};};
  try{
    const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES('Teacher T','tt@example.test','9000000001','x','HWD-ACT1','MST-HWD-ACT1') RETURNING id`)).rows[0].id;
    const tp=(await pool.query(`INSERT INTO learning_teacher_profiles(user_id) VALUES($1) RETURNING id`,[u])).rows[0].id;
    const ev=async()=>(await pool.query(`SELECT event_type,actor FROM learning_teacher_verification_events WHERE teacher_profile_id=$1 ORDER BY id`,[tp])).rows;
    const kyc=async()=>(await pool.query(`SELECT kyc_status FROM learning_teacher_profiles WHERE id=$1`,[tp])).rows[0].kyc_status;
    const SPOOF={actor:'EVIL-IMPERSONATED',actorId:'1',actor_id:'1',adminId:'9',admin_id:'9',admin_username:'root',performedBy:'ceo',performed_by:'ceo',note:'n'};
    const A=await mkSession('ok'),B=await mkSession('ok'),R=await mkSession('revoked'),X=await mkSession('expired');
    const K=`/api/admin/learn-earn/teachers/${tp}/kyc/verify`,V=`/api/admin/learn-earn/teachers/${tp}/review`;
    // unauthorized: nothing mutates
    const k0=await kyc(),e0=(await ev()).length;
    for(const [who,opt] of [['no session',{body:SPOOF}],['unknown token',{admin:'howdi-admin-'+'0'.repeat(32),body:SPOOF}],['revoked session',{admin:R.raw,body:SPOOF}],['expired session',{admin:X.raw,body:SPOOF}],['customer bearer only',{bearer:'customer-synthetic-token',body:SPOOF}],['presence-only token',{admin:'x',body:SPOOF}]]){
      for(const p of [K,V]){const r=await call('POST',p,opt);t(who+' '+p.split('/').slice(-1)[0]+' → 401 ADMIN_SESSION_REQUIRED',r.status===401&&r.json&&r.json.code==='ADMIN_SESSION_REQUIRED',{s:r.status,b:r.text.slice(0,120)});}
    }
    t('rejected requests mutated nothing (no event rows, KYC unchanged)',(await kyc())===k0&&(await ev()).length===e0);
    // authorized + spoof attempt: actor is the server-derived session actor
    const S1=await mkStaff(),S2=await mkStaff();
    let r=await call('POST',K,{admin:A.raw,body:SPOOF});t('shared session KYC verify → 403 SHARED_IDENTITY_NOT_AUTHORISED, no event, KYC unchanged',r.status===403&&r.json&&r.json.code==='SHARED_IDENTITY_NOT_AUTHORISED'&&(await ev()).length===e0&&(await kyc())===k0,{s:r.status,b:r.text.slice(0,160)});
    r=await call('POST',K,{admin:S1.raw,body:SPOOF});t('staff session KYC verify 200',r.status===200,{s:r.status,b:r.text.slice(0,160)});
    let rows=await ev();t('audit event recorded',rows.length===e0+1);
    t('audit actor is the verified session actor, not the spoofed value',rows[rows.length-1]&&rows[rows.length-1].actor===S1.actor,rows[rows.length-1]);
    t('no spoofed identity appears anywhere in the audit rows',!JSON.stringify(rows).match(/EVIL|ceo|root/),rows);
    // Q-010-REV1-R1 C: teacher review decisions are staff-only; a legacy shared session is refused and records nothing.
    const eR=(await ev()).length;r=await call('POST',V,{admin:B.raw,body:SPOOF});t('shared session review → 403 SHARED_IDENTITY_NOT_AUTHORISED, no event',r.status===403&&r.json&&r.json.code==='SHARED_IDENTITY_NOT_AUTHORISED'&&(await ev()).length===eR,{s:r.status,b:r.text.slice(0,160)});
    const eF=(await ev()).length;r=await call('POST',K.replace('/verify','/fail'),{admin:B.raw,body:SPOOF});t('shared session KYC fail → 403, no event',r.status===403&&(await ev()).length===eF,{s:r.status});
    r=await call('POST',K.replace('/verify','/fail'),{admin:S2.raw,body:SPOOF});t('staff session KYC fail 200',r.status===200,{s:r.status,b:r.text.slice(0,160)});
    rows=await ev();t('second session is attributed to ITS OWN session actor',rows[rows.length-1].actor===S2.actor&&S2.actor!==S1.actor,rows[rows.length-1]);
    // no actor sent at all → still the session actor (never the old shared default)
    r=await call('POST',K,{admin:S1.raw,body:{note:'x'}});rows=await ev();t('omitted actor → session actor, not "HOWDI Admin"',r.status===200&&rows[rows.length-1].actor===S1.actor,rows[rows.length-1]);
    // revoking the session after use closes it
    await pool.query(`UPDATE howdi_admin_sessions SET is_active=FALSE WHERE id=$1`,[A.id]);const e1=(await ev()).length;
    r=await call('POST',V,{admin:A.raw,body:SPOOF});t('session revoked mid-use → 401 and no new event',r.status===401&&(await ev()).length===e1,{s:r.status});
    // real login produces a session whose actor is attributed the same way
    const lg=await call('POST','/api/admin/login',{body:{username:AU,password:AP}});t('real admin login works',lg.status===200&&lg.json&&lg.json.token,{s:lg.status});
    if(lg.json&&lg.json.token){const eL=(await ev()).length;r=await call('POST',K,{admin:lg.json.token,body:{actor:'EVIL2'}});t('real-login shared session: teacher KYC refused (403), no event',r.status===403&&(await ev()).length===eL,{s:r.status});
      r=await call('GET','/api/admin/staff/me',{admin:lg.json.token});t('real-login shared session: actor-free allowlisted staff/me still answers',r.status===200,{s:r.status});}
    // customer routes are untouched: a body.actor field sent to a non-admin path is not rewritten (boundary only applies to verified admin sessions)
    t('no unhandled 500 in server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`adm-actor-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
