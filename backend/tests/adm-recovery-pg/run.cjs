#!/usr/bin/env node
// ADM-SEC-002 Batch 3b: individual staff identity, mandatory MFA, activation/suspension/revocation, server-derived actor, no shared fallback.
//   RECOV_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/adm-staff-pg/run.cjs
// Real server.js + real SQL. Synthetic credentials and a random key generated per run; nothing is hardcoded.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const lib=require('../../admin-staff.cjs');
const base0=process.env.RECOV_PG_URL;if(!base0){console.error('RECOV_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_recov_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const AU='staff-test-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex'),KEY=crypto.randomBytes(32).toString('hex');
  const procs=[];
  const boot=async(extra)=>{const port=await freePort();let log='';const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),...extra},stdio:['ignore','pipe','pipe']});srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});procs.push(srv);const base='http://127.0.0.1:'+port;let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}return {base,srv,up,log:()=>log};};
  const mk=(base)=>async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const A=await boot({HOWDI_STAFF_SECRET_KEY:KEY});t('server up',A.up,A.log().slice(-300));
  const api=mk(A.base);
  const PW='Str0ng!Passphrase#1';
  
  const codeNow=(sec)=>lib.totp(lib.unb32(sec),lib.stepNow());

  const PW2='Str0ng!Passphrase#2';const lastStep={};const code=(sec)=>{const st=Math.max(lib.stepNow(),(lastStep[sec]||0)+1);lastStep[sec]=st;return String(lib.totp(lib.unb32(sec),st));};
  // Founder round 4: no shared bootstrap. The first founder is created directly in the database (as the operator would), then signs in as a named person.
  const sh=null;
  await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,password_hash) VALUES('STF-F0001','f@example.test','First founder','founder','active',$1)`,[lib.hashPassword(PW2)]);
  // Operator bootstrap: the founder's non-money grants come from the same catalogue the invitation path uses (money stays off), recorded as shared-bootstrap grants.
  { const fid=(await pool.query(`SELECT id FROM howdi_staff WHERE staff_code='STF-F0001'`)).rows[0].id; for (const a of require('../../admin-authz.cjs').NONMONEY) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE) ON CONFLICT DO NOTHING`,[fid,a]); }
  t('shared login refused by default (no shared bootstrap)',(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.code==='SHARED_LOGIN_DISABLED');
  // S2.2 (ad569ec): role templates are reference data only; every permission is conferred explicitly on invite (at most 40, each with an explicit scope),
  // and a second Founder needs an inviting Founder with fresh MFA and global staff.invite + staff.grant. The fixture requests the role's reference set.
  const {TEMPLATES,CATALOG}=require('../../admin-authz.cjs');
  const roleGrants=(role,org)=>TEMPLATES[role].actions.filter((a)=>!CATALOG[a].money&&!(org!=null&&CATALOG[a].global_only)).slice(0,40).map((action)=>({action,organization_id:TEMPLATES[role].global?null:org}));
  const onboard=async(by,email,role,org)=>{let r=await api('POST','/api/admin/staff',{tok:by,body:{email,display_name:role+(org||''),role,organization_id:org,grants:roleGrants(role,org==null?null:org)}});if(r.status!==201)return {fail:r};
    const id=r.json.staff.id,codeS=r.json.staff.staff_code;r=await api('POST','/api/admin/staff/activate',{body:{token:r.json.activation_token,password:PW2}});
    const o={id:Number(id),code:codeS,email};return o;};
  const signIn=async(o)=>{let r=await api('POST','/api/admin/staff/login',{body:{email:o.email,password:PW2}});const pt=r.json.pending_token;
    if(r.json.step==='enroll'){r=await api('POST','/api/admin/staff/mfa/enroll',{body:{pending_token:pt}});o.sec=r.json.secret_base32;r=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:pt,code:code(o.sec)}});o.tok=r.json.token;o.recovery=r.json.recovery_codes;return r;}
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:pt,code:code(o.sec)}});o.tok=r.json.token;return r;};
  try{
    const F={id:Number((await pool.query(`SELECT id FROM howdi_staff WHERE staff_code='STF-F0001'`)).rows[0].id),code:'STF-F0001',email:'f@example.test'};let r=await signIn(F);
    t('founder enrolled; 8 recovery codes shown once',r.status===200&&Array.isArray(F.recovery)&&F.recovery.length===8&&F.recovery.every((c)=>/^[a-z2-7]{4}-[a-z2-7]{4}-[a-z2-7]{4}$/.test(c)),r.text.slice(0,120));
    const stored=(await pool.query(`SELECT code_hash FROM howdi_staff_recovery_codes WHERE staff_id=$1`,[F.id])).rows;
    t('recovery codes stored only as keyed hashes',stored.length===8&&stored.every((x)=>/^[0-9a-f]{64}$/.test(x.code_hash))&&!stored.some((x)=>F.recovery.some((c)=>x.code_hash.includes(c.replace(/-/g,'')))));
    const mk2=async(by,email,role,org)=>{const o=await onboard(by,email,role,org);if(o.fail)return o;await signIn(o);return o;};
    const SA=await mk2(F.tok,'sa@example.test','super_admin'),OPS7=await mk2(F.tok,'o7@example.test','operations',7),SUP7=await mk2(F.tok,'s7@example.test','support',7),REV7=await mk2(F.tok,'r7@example.test','reviewer',7);
    const F2=await mk2(F.tok,'f2@example.test','founder');
    t('staff onboarded',[SA,OPS7,SUP7,REV7,F2].every((x)=>x.tok),[SA,OPS7,SUP7,REV7,F2].map((x)=>[x.code,!!x.tok,x.fail&&x.fail.text.slice(0,150)]));
    // ---- organisation validation (authoritative records)
    const chk=async(w,a,o)=>(await api('POST','/api/admin/authz/check',{tok:w.tok,body:{action:a,organization_id:o}})).json;
    let c=await chk(OPS7,'orders.read',7);t('active org 7 validated → allowed',c.allowed===true,c);
    c=await chk(F,'orders.read',9);t('suspended org denied even for a founder (ORG_NOT_ACTIVE)',c.allowed===false&&c.reason==='ORG_NOT_ACTIVE',c);
    c=await chk(F,'orders.read',99);t('unknown org denied (ORG_NOT_FOUND)',c.allowed===false&&c.reason==='ORG_NOT_FOUND',c);
    c=await chk(F,'orders.read',null);t('platform scope needs no org record',c.allowed===true,c);
    r=await api('POST','/api/admin/staff',{tok:F.tok,body:{email:'x9@example.test',display_name:'X',role:'support',organization_id:9}});t('cannot invite into a suspended org',r.status===403,r.status);
    r=await api('POST','/api/admin/staff',{tok:F.tok,body:{email:'x99@example.test',display_name:'X',role:'support',organization_id:99}});t('cannot invite into a non-existent org',r.status===403,r.status);
    r=await api('POST','/api/admin/staff',{tok:'shared-token-not-issued',body:{email:'x98@example.test',display_name:'X',role:'support',organization_id:98}});t('no shared session accepted for staff invitation',r.status===401||r.status===403,r.status);
    await pool.query(`SELECT 1`);
    // org DB unavailable → fail closed (second server, no org database configured)
    const B=await boot({HOWDI_STAFF_SECRET_KEY:KEY,HOWDI_ORG_DATABASE_URL:''});const apiB=mk(B.base);
    r=await apiB('POST','/api/admin/authz/check',{tok:OPS7.tok,body:{action:'orders.read',organization_id:7}});t('org validation unavailable → denied (fail closed)',r.json&&r.json.allowed===false&&r.json.reason==='ORG_VALIDATION_UNAVAILABLE',r.text);
    r=await apiB('POST','/api/admin/authz/check',{tok:F.tok,body:{action:'orders.read'}});t('…while platform-scope checks still work',r.json&&r.json.allowed===true,r.text);
    r=await apiB('GET','/api/admin/orders?organization_id=7',{tok:OPS7.tok});t('order family is platform-only: org-scoped grant denied 403 even when org validation is unavailable (Q001-04B Step A)',r.status===403&&r.json.code==='FORBIDDEN',[r.status,r.text.slice(0,100)]);
    // ---- body-level tenant isolation
    const post=(w,body,qs='')=>api('POST','/api/admin/orders/1/status'+qs,{tok:w.tok,body});
    r=await post(OPS7,{status:'x',organization_id:7});t('own org in body no longer passes the order-family gate (Q001-04B Step A)',r.status===403,[r.status,r.text.slice(0,80)]);
    r=await post(OPS7,{status:'x',organization_id:8});t('other org in body denied',r.status===403,r.status);
    r=await post(OPS7,{status:'x',data:{items:[{ok:1},{deep:{tenant_id:8}}]}});t('org id nested deep in body denied',r.status===403,r.status);
    r=await post(OPS7,{status:'x',organization_id:7},'?organization_id=8');t('query 8 + body 7: every named org must be authorised',r.status===403,r.status);
    r=await post(OPS7,{status:'x',organization_id:7,tenant_id:8});t('body names a second tenant → denied',r.status===403,r.status);
    r=await post(OPS7,{status:'x',organization_id:{id:7}});t('object-valued org id → 400',r.status===400,r.status);
    r=await post(OPS7,{status:'x',organization_id:'seven'});t('non-numeric org id → 400',r.status===400,r.status);
    r=await post(OPS7,{status:'x'});t('no org anywhere → platform scope denied for org-scoped role',r.status===403,r.status);
    r=await post(F,{status:'x',organization_id:8});t('founder: org 8 in body is valid and active → passes the gate',r.status!==403,r.status);
    // ---- every Vibe admin route is under the same policy
    r=await api('GET','/api/v1/vibes/admin/dashboard');t('vibe admin dashboard: no session 401',r.status===401,r.status);
    r=await api('GET','/api/v1/vibes/admin/dashboard',{tok:SUP7.tok});t('vibe admin dashboard: support@7 denied',r.status===403,r.status);
    r=await api('GET','/api/v1/vibes/admin/dashboard',{tok:F.tok});t('vibe admin dashboard: founder passes',r.status!==403&&r.status!==401,r.status);
    r=await api('GET','/api/v1/vibes/admin/dashboard',{tok:'shared-token-not-issued'});t('vibe admin dashboard: no shared session accepted',r.status===401||r.status===403,r.status);
    for(const [m,p] of [['POST','/api/v1/vibes/admin/commerce/payout-batch'],['POST','/api/v1/vibes/admin/commerce/settlement-adjustment'],['POST','/api/v1/vibes/admin/commerce/credit-note'],['POST','/api/v1/vibes/admin/maintenance/cleanup']]){}
    for(const p of ['/api/v1/vibes/admin/commerce/payout-batch','/api/v1/vibes/admin/commerce/settlement-adjustment','/api/v1/vibes/admin/commerce/credit-note','/api/v1/vibes/admin/commerce/issue-invoices','/api/v1/vibes/admin/commerce/commission-rule']){r=await api('POST',p,{tok:F.tok,body:{}});t('vibe money route blocked even for founder: '+p.split('/').pop(),r.status===403&&r.json.code==='MONEY_DISABLED',[r.status,r.json&&r.json.code]);}
    r=await api('POST','/api/v1/vibes/admin/feed-controls',{tok:REV7.tok,body:{}});t('vibe admin write denied for reviewer',r.status===403,r.status);
    // ---- MFA recovery codes
    const oldTok=OPS7.tok,oldCodes=OPS7.recovery,oldSec=OPS7.sec;
    r=await api('POST','/api/admin/staff/login',{body:{email:OPS7.email,password:PW2}});let pt=r.json.pending_token;
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:pt,recovery_code:'aaaa-bbbb-cccc'}});t('wrong recovery code refused',r.status===401,r.status);
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:pt,recovery_code:oldCodes[0]}});
    t('valid recovery code → forced re-enrolment, NO session',r.status===200&&r.json.status==='mfa_required'&&r.json.step==='enroll'&&!r.json.token,r.text.slice(0,160));
    r=await api('GET','/api/admin/staff/me',{tok:oldTok});t('live sessions were revoked by recovery',r.status===401,r.status);
    r=await api('POST','/api/admin/staff/login',{body:{email:OPS7.email,password:PW2}});t('login now demands enrolment (old authenticator dropped)',r.json.step==='enroll',r.text.slice(0,100));
    pt=r.json.pending_token;r=await api('POST','/api/admin/staff/mfa/enroll',{body:{pending_token:pt}});const sec2=r.json.secret_base32;r=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:pt,code:code(sec2)}});
    t('re-enrolment issues a fresh code set',r.status===200&&r.json.recovery_codes.length===8&&!r.json.recovery_codes.some((x)=>oldCodes.includes(x)),r.text.slice(0,80));OPS7.tok=r.json.token;OPS7.sec=sec2;OPS7.recovery=r.json.recovery_codes;
    r=await api('POST','/api/admin/staff/login',{body:{email:OPS7.email,password:PW2}});pt=r.json.pending_token;
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:pt,recovery_code:oldCodes[1]}});t('a code from the previous set is dead',r.status===401,r.status);
    r=await api('POST','/api/admin/staff/login',{body:{email:OPS7.email,password:PW2}});pt=r.json.pending_token;
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:pt,code:code(oldSec)}});t('old authenticator secret no longer works',r.status===401,r.status);
    // ---- manager-assisted reset
    r=await api('POST',`/api/admin/staff/${OPS7.id}/mfa/reset`,{tok:SUP7.tok,body:{}});t('support cannot reset MFA',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/${SA.id}/mfa/reset`,{tok:SA.tok,body:{}});t('no self-reset',r.status===409,r.status);
    r=await api('POST',`/api/admin/staff/${OPS7.id}/mfa/reset`,{tok:SA.tok,body:{}});t('reset without identity verification refused',r.status===400&&r.json.code==='VERIFICATION_REQUIRED',r.text.slice(0,100));
    r=await api('POST',`/api/admin/staff/${OPS7.id}/mfa/reset`,{tok:SA.tok,body:{verification_method:'phone',verification_note:'called them back on file',confirm_staff_code:OPS7.code}});t('unknown verification method refused',r.status===400,r.status);
    r=await api('POST',`/api/admin/staff/${OPS7.id}/mfa/reset`,{tok:SA.tok,body:{verification_method:'in_person',verification_note:'checked photo ID at desk',confirm_staff_code:'STF-00000000'}});t('wrong staff code refused',r.status===400,r.status);
    r=await api('POST',`/api/admin/staff/${F2.id}/mfa/reset`,{tok:SA.tok,body:{verification_method:'in_person',verification_note:'checked photo ID at desk',confirm_staff_code:F2.code}});t('super_admin cannot reset a founder',r.status===403,r.status);
    const live=OPS7.tok;
    r=await api('POST',`/api/admin/staff/${OPS7.id}/mfa/reset`,{tok:SA.tok,body:{verification_method:'in_person',verification_note:'checked photo ID at desk',confirm_staff_code:OPS7.code}});
    t('verified reset succeeds and revokes sessions',r.status===200&&r.json.sessions_revoked>=1,r.text.slice(0,120));
    r=await api('GET','/api/admin/staff/me',{tok:live});t('target session dead after reset',r.status===401,r.status);
    const row=(await pool.query(`SELECT mfa_enrolled_at,mfa_secret_enc FROM howdi_staff WHERE id=$1`,[OPS7.id])).rows[0];t('authenticator + recovery codes wiped',row.mfa_enrolled_at===null&&row.mfa_secret_enc===null&&(await pool.query(`SELECT 1 FROM howdi_staff_recovery_codes WHERE staff_id=$1 AND used_at IS NULL`,[OPS7.id])).rowCount===0);
    r=await api('POST','/api/admin/staff/login',{body:{email:OPS7.email,password:PW2}});t('after reset the person must re-enrol',r.json.step==='enroll',r.text.slice(0,80));
    const au=(await pool.query(`SELECT metadata,actor_label FROM howdi_staff_audit WHERE action='STAFF_MFA_RESET' AND target_staff_id=$1`,[OPS7.id])).rows[0];
    t('reset audited with verifier, method and note (no secrets)',au&&/^staff:/.test(au.actor_label)&&au.metadata.verification_method==='in_person'&&!JSON.stringify(au.metadata).includes(sec2),au);
    r=await api('POST',`/api/admin/staff/${SA.id}/mfa/reset`,{tok:F.tok,body:{verification_method:'video_id_check',verification_note:'video call, ID matched',confirm_staff_code:SA.code}});t('founder can reset a super_admin',r.status===200,r.status);
    r=await api('POST',`/api/admin/staff/${F2.id}/mfa/reset`,{tok:F.tok,body:{verification_method:'verified_callback',verification_note:'called the number on record',confirm_staff_code:F2.code}});t('a founder can reset another founder',r.status===200,r.status);
    const rec=(await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action IN ('STAFF_MFA_RECOVERY_USED','STAFF_MFA_RESET')`)).rows[0].n;t('recovery + reset events audited',rec>=4,rec);
    t('no unhandled errors in the server logs',!/TypeError|ReferenceError/.test(A.log()+B.log()),(A.log()+B.log()).split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  for(const p of procs)p.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`adm-recovery-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
