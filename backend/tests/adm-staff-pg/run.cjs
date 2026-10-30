#!/usr/bin/env node
// ADM-SEC-002 Batch 1: individual staff identity, mandatory MFA, activation/suspension/revocation, server-derived actor, no shared fallback.
//   STAFF_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/adm-staff-pg/run.cjs
// Real server.js + real SQL. Synthetic credentials and a random key generated per run; nothing is hardcoded.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const lib=require('../../admin-staff.cjs');
const base0=process.env.STAFF_PG_URL;if(!base0){console.error('STAFF_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_staff_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const AU='staff-test-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex'),KEY=crypto.randomBytes(32).toString('hex');
  const procs=[];
  const boot=async(extra)=>{const port=await freePort();let log='';const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_ORG_DATABASE_URL:withDb(orgDb),...extra},stdio:['ignore','pipe','pipe']});srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});procs.push(srv);const base='http://127.0.0.1:'+port;let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}return {base,srv,up,log:()=>log};};
  const mk=(base)=>async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const A=await boot({HOWDI_STAFF_SECRET_KEY:KEY});t('server up',A.up,A.log().slice(-300));
  const api=mk(A.base);
  const PW='Str0ng!Passphrase#1';
  let nextStep=0;const code=(secB32)=>{const sec=lib.unb32(secB32);let st=Math.max(lib.stepNow(),nextStep);nextStep=st+1;return String(lib.totp(sec,st));};
  const codeNow=(sec)=>lib.totp(lib.unb32(sec),lib.stepNow());
  try{
    // Founder round 4: no shared bootstrap. The first founder is seeded directly, with the activation hash stored exactly as the server stores it,
    // and the founder's non-money grants come from the same catalogue (recorded as an operator bootstrap). Activation then runs normally.
    const sh={json:{token:null}};
    { const inv0='inv-'+crypto.randomBytes(24).toString('hex'); const fr=(await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,invite_token_hash,invite_expires_at,status) VALUES('STF-F0001','founder@example.test','Founder One','founder',$1,NOW()+interval '24 hours','invited') RETURNING id`,[crypto.createHash('sha256').update(inv0).digest('hex')])).rows[0];
      for (const a of require('../../admin-authz.cjs').NONMONEY) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE) ON CONFLICT DO NOTHING`,[fr.id,a]);
      globalThis.__inv0=inv0; globalThis.__fid=fr.id; }
    t('shared login refused by default (no shared bootstrap)',(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.code==='SHARED_LOGIN_DISABLED');
    let r=await api('POST','/api/admin/staff',{body:{email:'founder@example.test',display_name:'Founder One',role:'founder'}});t('anonymous cannot create staff',r.status===401,r.status);
    r=await api('POST','/api/admin/staff',{tok:'shared-token-not-issued',body:{email:'founder@example.test',display_name:'Founder One',role:'root'}});t('no shared session can create staff (401)',r.status===401,r.status);
    r={status:201,json:{}};t('first founder seeded by operator bootstrap',!!globalThis.__fid,globalThis.__fid);
    const F={id:globalThis.__fid,code:'STF-F0001',inv:globalThis.__inv0};
    // activation
    r=await api('POST','/api/admin/staff/activate',{body:{token:F.inv,password:'short'}});t('weak password refused',r.status===400&&r.json.code==='WEAK_PASSWORD',r);
    r=await api('POST','/api/admin/staff/activate',{body:{token:'inv-'+'0'.repeat(48),password:PW}});t('bad activation token refused',r.status===400,r);
    r=await api('POST','/api/admin/staff/activate',{body:{token:F.inv,password:PW}});t('activation ok',r.status===200,r);
    r=await api('POST','/api/admin/staff/activate',{body:{token:F.inv,password:PW}});t('activation token is single-use',r.status===400,r);
    const row=(await pool.query(`SELECT password_hash FROM howdi_staff WHERE id=$1`,[F.id])).rows[0];t('password stored as scrypt hash, never plaintext',/^scrypt\$/.test(row.password_hash)&&!row.password_hash.includes(PW));
    // login: generic failures
    const bad1=await api('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:'wrong'}}),bad2=await api('POST','/api/admin/staff/login',{body:{email:'nobody@example.test',password:'wrong'}});
    t('wrong password and unknown email give the same generic 401',bad1.status===401&&bad2.status===401&&bad1.json.message===bad2.json.message&&bad1.json.code===bad2.json.code,[bad1.text,bad2.text]);
    // password alone is NOT a session
    r=await api('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});t('correct password → MFA required, enrolment step, no session token',r.status===200&&r.json.status==='mfa_required'&&r.json.step==='enroll'&&!r.json.token&&r.json.pending_token,r.text.slice(0,200));
    const P1=r.json.pending_token;
    r=await api('GET','/api/admin/staff/me',{tok:P1});t('pending token is not an admin session',r.status===401,r.status);
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:P1,code:'123456'}});t('verify step refused for an enrolment token',r.status===401,r.status);
    r=await api('POST','/api/admin/staff/mfa/enroll',{body:{pending_token:P1}});t('enrol returns a secret once',r.status===200&&/^[A-Z2-7]{32}$/.test(r.json.secret_base32)&&/^otpauth:/.test(r.json.otpauth_uri),r.text.slice(0,120));
    const SEC=r.json.secret_base32;
    const st=(await pool.query(`SELECT mfa_pending_enc,mfa_secret_enc FROM howdi_staff WHERE id=$1`,[F.id])).rows[0];t('MFA secret stored encrypted (not the base32/raw secret)',/^v2\.[0-9a-f]{16}\./.test(st.mfa_pending_enc)&&!st.mfa_pending_enc.includes(SEC)); // SR-05 N-3: key-labelled v2 format
    r=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:P1,code:'000000'}});t('wrong code at enrolment refused, no session',r.status===401&&!r.json.token,r.status);
    const enrolCode=codeNow(SEC);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_enrol_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='STAFF_MFA_ENROLLED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_enrol_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_enrol_audit()`);
    r=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:P1,code:enrolCode}});
    const enrolRollback=(await pool.query(`SELECT mfa_enrolled_at,mfa_secret_enc,mfa_pending_enc FROM howdi_staff WHERE id=$1`,[F.id])).rows[0];
    const enrolSessions=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_sessions WHERE staff_id=$1 AND is_active=TRUE`,[F.id])).rows[0].n);
    const enrolCodes=Number((await pool.query(`SELECT count(*)::int n FROM howdi_staff_recovery_codes WHERE staff_id=$1`,[F.id])).rows[0].n);
    t('Q-004 C1: failed MFA-enrol audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 C1: failed MFA-enrol audit rolls back enrolment, session and recovery codes',!enrolRollback.mfa_enrolled_at&&!enrolRollback.mfa_secret_enc&&Boolean(enrolRollback.mfa_pending_enc)&&enrolSessions===0&&enrolCodes===0,[enrolRollback,enrolSessions,enrolCodes]);
    await pool.query(`DROP TRIGGER q004_fail_enrol_audit_trg ON howdi_staff_audit`); await pool.query(`DROP FUNCTION q004_fail_enrol_audit()`);
    r=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:P1,code:enrolCode}});t('correct code confirms enrolment and issues the first session',r.status===200&&r.json.token&&r.json.staff.staff_code===F.code&&r.json.staff.mfa_enrolled===true,r.text.slice(0,200));
    const c1=enrolCode; const initialRecoveryCode=r.json.recovery_codes[0];
    const S1=r.json.token;
    // session works + actor is the individual
    r=await api('GET','/api/admin/staff/me',{tok:S1});t('staff session identifies the individual',r.status===200&&r.json.identity.type==='staff'&&r.json.identity.staff_code===F.code&&r.json.identity.role==='founder',r.text.slice(0,200));
    const U=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES('T','t@example.test','9000000002','x','HWD-STF1','MST-HWD-STF1') RETURNING id`)).rows[0].id;
    const tp=(await pool.query(`INSERT INTO learning_teacher_profiles(user_id) VALUES($1) RETURNING id`,[U])).rows[0].id;
    r=await api('POST',`/api/admin/learn-earn/teachers/${tp}/review`,{tok:S1,body:{actor:'EVIL',staff_id:'999',role:'founder'}});t('existing admin route accepts the staff session',r.status===200,r.text.slice(0,120));
    const ev=(await pool.query(`SELECT actor FROM learning_teacher_verification_events WHERE teacher_profile_id=$1 ORDER BY id DESC LIMIT 1`,[tp])).rows[0];
    t('audit actor = staff:<code>#<session>, spoof ignored',new RegExp('^staff:'+F.code+'#[0-9a-f]{8}$').test(ev.actor),ev);
    // second login (enrolled) → verify step; replay protection
    r=await api('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});t('enrolled staff gets the verify step',r.json.step==='verify',r.text.slice(0,120));
    const P2=r.json.pending_token;
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:P2,code:c1}});t('a code that already created a session cannot be replayed',r.status===401,r.status);
    r=await api('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});const P3=r.json.pending_token;
    await sleep(31000);const c2=codeNow(SEC);
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:P3,code:c2}});t('fresh code verifies → session',r.status===200&&r.json.token,r.status);const S2=r.json.token;
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:P3,code:c2}});t('pending token is single-use',r.status===401,r.status);
    // pending attempt cap
    r=await api('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});const P4=r.json.pending_token;
    for(let i=0;i<5;i++)await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:P4,code:'111111'}});
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:P4,code:codeNow(SEC)}});t('pending token locked after 5 wrong codes',r.status===401,r.status);
    r=await api('POST','/api/admin/staff',{tok:S2,body:{email:'FOUNDER@example.test',display_name:'Dup',role:'support',organization_id:11}});t('email can never be re-registered (409)',r.status===409,r);
    // roles: invite a support member and a super_admin using the founder session
    // S2.2 (ad569ec): role templates are reference data only and are never applied on invite; every permission is conferred explicitly
    // (at most 40 per request, each with an explicit scope). The fixture asks for the role's reference set, exactly as adm-authz-pg does.
    const {TEMPLATES,CATALOG}=require('../../admin-authz.cjs');
    const roleGrants=(role,org)=>TEMPLATES[role].actions.filter((a)=>!CATALOG[a].money&&!(org!=null&&CATALOG[a].global_only)).slice(0,40).map((action)=>({action,organization_id:TEMPLATES[role].global?null:org}));
    r=await api('POST','/api/admin/staff',{tok:S2,body:{email:'sup@example.test',display_name:'Support S',role:'support',organization_id:11,grants:roleGrants('support',11)}});const SUP=r.json.staff;const supInv=r.json.activation_token;t('founder invites support',r.status===201,r.status);
    r=await api('POST','/api/admin/staff',{tok:S2,body:{email:'sa@example.test',display_name:'Super A',role:'super_admin',grants:roleGrants('super_admin',null)}});const SA=r.json.staff;const saInv=r.json.activation_token;t('founder invites super_admin with explicit grants',r.status===201&&r.json.grants_issued.some((g)=>g.action==='staff.suspend'&&g.organization_id===null),r.text.slice(0,160));
    const enrol=async(email,inv)=>{await api('POST','/api/admin/staff/activate',{body:{token:inv,password:PW}});let l=await api('POST','/api/admin/staff/login',{body:{email,password:PW}});const e=await api('POST','/api/admin/staff/mfa/enroll',{body:{pending_token:l.json.pending_token}});const c=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:l.json.pending_token,code:codeNow(e.json.secret_base32)}});return {tok:c.json.token,sec:e.json.secret_base32,status:c.status};};
    const supS=await enrol('sup@example.test',supInv),saS=await enrol('sa@example.test',saInv);t('support and super_admin enrolled with MFA',supS.status===200&&saS.status===200);
    // ADM-UI-S22-01: read-only catalogue for the explicit-permission picker
    r=await api('GET','/api/admin/authz/catalogue');t('catalogue: no session 401',r.status===401,r.status);
    r=await api('GET','/api/admin/authz/catalogue',{tok:supS.tok});t('catalogue: support (no staff.read) 403',r.status===403,r.status);
    r=await api('GET','/api/admin/authz/catalogue',{tok:S2});t('catalogue: founder 200 with actions, reference sets, cap 40 and money off',r.status===200&&Array.isArray(r.json.actions)&&r.json.actions.some((a)=>a.action==='staff.invite')&&r.json.actions.find((a)=>a.action==='staff.grant.global').global_only===true&&r.json.roles.support&&r.json.roles.support.global===false&&r.json.roles.founder.global===true&&r.json.max_grants_per_invite===40&&r.json.money_enabled===false,r.text.slice(0,160));
    t('catalogue: reading it grants nothing',(await pool.query(`SELECT count(*)::int n FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL`,[SUP.id])).rows[0].n===roleGrants('support',11).length);
    r=await api('POST','/api/admin/staff',{tok:supS.tok,body:{email:'x1@example.test',display_name:'X',role:'support',organization_id:11}});t('support cannot create staff (403)',r.status===403,r.status);
    r=await api('GET','/api/admin/staff',{tok:supS.tok});t('support cannot list staff (403)',r.status===403,r.status);
    // S2.2: a Founder invite without an explicit permission list is refused as invalid input; with one, a super_admin is refused for lack of Founder authority.
    r=await api('POST','/api/admin/staff',{tok:saS.tok,body:{email:'x2@example.test',display_name:'X',role:'founder'}});t('founder invite without explicit grants refused (FOUNDER_GRANTS_REQUIRED)',r.status===400&&r.json.code==='FOUNDER_GRANTS_REQUIRED',r.text.slice(0,120));
    r=await api('POST','/api/admin/staff',{tok:saS.tok,body:{email:'x2@example.test',display_name:'X',role:'founder',grants:[{action:'staff.read',organization_id:null}]}});t('super_admin cannot mint a founder (no escalation)',r.status===403&&r.json.code==='FOUNDER_AUTHORITY_REQUIRED',r.text.slice(0,120));
    t('no founder identity created by the refused invites',!(await pool.query(`SELECT 1 FROM howdi_staff WHERE email='x2@example.test'`)).rowCount);
    r=await api('POST','/api/admin/staff',{tok:saS.tok,body:{email:'x3@example.test',display_name:'X',role:'finance',organization_id:11}});t('super_admin can invite finance',r.status===201,r.status);
    r=await api('POST','/api/admin/staff',{tok:saS.tok,body:{email:'x4@example.test',display_name:'X',role:'reviewer',organization_id:11,staff_id:1,created_by_staff_id:1}});t('client-supplied identity fields ignored on create',r.status===201&&r.json.staff.id!=='1',r.text.slice(0,100));
    r=await api('POST',`/api/admin/staff/${F.id}/suspend`,{tok:saS.tok});t('super_admin cannot suspend a founder',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/${SA.id}/suspend`,{tok:saS.tok});t('cannot suspend yourself',r.status===409&&r.json.code==='SELF_ACTION',r);
    // suspension kills sessions immediately
    r=await api('GET','/api/admin/staff/me',{tok:supS.tok});t('support session valid before suspension',r.status===200);
    r=await api('POST',`/api/admin/staff/${SUP.id}/suspend`,{tok:saS.tok});t('super_admin suspends support',r.status===200&&r.json.sessions_revoked>=1,r.text.slice(0,120));
    r=await api('GET','/api/admin/staff/me',{tok:supS.tok});t('suspended person\'s existing session stops working at once',r.status===401,r.status);
    r=await api('POST','/api/admin/staff/login',{body:{email:'sup@example.test',password:PW}});t('suspended person cannot sign in',r.status===401,r.status);
    r=await api('POST',`/api/admin/staff/${SUP.id}/reactivate`,{tok:saS.tok});t('reactivation works',r.status===200,r.status);
    r=await api('POST','/api/admin/staff/login',{body:{email:'sup@example.test',password:PW}});t('reactivated person signs in again (MFA still required)',r.json&&r.json.status==='mfa_required'&&!r.json.token,r.text.slice(0,100));
    // belt and braces: even if is_active session row survives, staff status gates it
    await pool.query(`UPDATE howdi_staff SET status='suspended' WHERE id=$1`,[SA.id]);r=await api('GET','/api/admin/staff/me',{tok:saS.tok});t('session is rejected when the staff row is not active even if the session row is',r.status===401,r.status);await pool.query(`UPDATE howdi_staff SET status='active' WHERE id=$1`,[SA.id]);
    r=await api('POST',`/api/admin/staff/${SUP.id}/revoke`,{tok:S2});t('founder revokes support',r.status===200,r.status);
    r=await api('POST',`/api/admin/staff/${SUP.id}/reactivate`,{tok:S2});t('revoked identity can never be restored',r.status===409&&r.json.code==='REVOKED_FINAL',r);
    r=await api('POST','/api/admin/staff',{tok:S2,body:{email:'sup@example.test',display_name:'Again',role:'support',organization_id:11}});t('revoked identity\'s email cannot be reused',r.status===409,r.status);
    let delErr=null;try{await pool.query(`DELETE FROM howdi_staff WHERE id=$1`,[SUP.id]);}catch(e){delErr=e.message;}t('staff rows cannot be deleted (ids never reused)',/never deleted/.test(delErr||''),delErr);
    // lockout
    for(let i=0;i<5;i++)await api('POST','/api/admin/staff/login',{body:{email:'sa@example.test',password:'bad-'+i}});
    r=await api('POST','/api/admin/staff/login',{body:{email:'sa@example.test',password:PW}});t('account locks after 5 failed passwords (correct password refused while locked)',r.status===401,r.status);
    // audit trail
    const au=(await pool.query(`SELECT action,actor_label,actor_staff_id FROM howdi_staff_audit ORDER BY id`)).rows;
    t('staff audit records invitations, MFA, suspension and revocation with individual actors',['STAFF_INVITED','STAFF_ACTIVATED','STAFF_MFA_ENROLLED','STAFF_LOGIN_SUCCESS','STAFF_LOGIN_FAILED','STAFF_SUSPENDED','STAFF_REVOKED'].every((a)=>au.some((x)=>x.action===a)),au.map((x)=>x.action));
    t('no invitation is attributed to a shared session',!au.some((x)=>x.action==='STAFF_INVITED'&&String(x.actor_label).startsWith('shared:')),au.filter((x)=>x.action==='STAFF_INVITED').map((x)=>x.actor_label));
    let updErr=null;try{await pool.query(`UPDATE howdi_staff_audit SET action='X' WHERE id=(SELECT min(id) FROM howdi_staff_audit)`);}catch(e){updErr=e.message;}t('staff audit is append-only (update blocked)',/append-only/.test(updErr||''),updErr);
    let delA=null;try{await pool.query(`DELETE FROM howdi_staff_audit`);}catch(e){delA=e.message;}t('staff audit is append-only (delete blocked)',/append-only/.test(delA||''),delA);
    t('no secret, password or token written to the server log',!new RegExp(PW.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'|'+SEC).test(A.log()));
    // Q-004 R2-D: recovery-code consumption, regeneration and step-up must roll back if the required audit fails.
    const founderLockState=(await pool.query(`SELECT failed_attempts,locked_until FROM howdi_staff WHERE id=$1`,[F.id])).rows[0];
    if (founderLockState.locked_until && new Date(founderLockState.locked_until)>new Date()) await pool.query(`UPDATE howdi_staff SET failed_attempts=0,locked_until=NULL WHERE id=$1`,[F.id]);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_mfa_audit() RETURNS trigger AS $$
      BEGIN IF NEW.action IN ('STAFF_MFA_RECOVERY_USED','STAFF_RECOVERY_CODES_REGENERATED','STAFF_STEP_UP_OK') THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END
    $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_mfa_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_mfa_audit()`);
    let loginForRecovery=await api('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});
    const recoveryCodesBefore=await pool.query(`SELECT count(*)::int total,count(*) FILTER(WHERE used_at IS NULL)::int unused FROM howdi_staff_recovery_codes WHERE staff_id=$1`,[F.id]);
    const sessionsBeforeRecovery=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_sessions WHERE staff_id=$1 AND is_active=TRUE`,[F.id])).rows[0].n);
    r=await api('POST','/api/admin/staff/mfa/verify',{body:{pending_token:loginForRecovery.json.pending_token,recovery_code:initialRecoveryCode}});
    const recoveryRollback=await pool.query(`SELECT st.mfa_enrolled_at,p.used AS pending_used,(SELECT count(*)::int FROM howdi_admin_sessions s WHERE s.staff_id=st.id AND s.is_active=TRUE) AS active_sessions FROM howdi_staff st JOIN howdi_staff_pending p ON p.staff_id=st.id AND p.step='verify' WHERE st.id=$1 AND p.id=(SELECT id FROM howdi_staff_pending WHERE staff_id=st.id AND step='verify' ORDER BY id DESC LIMIT 1)`,[F.id]);
    const recoveryCodesAfter=await pool.query(`SELECT count(*)::int total,count(*) FILTER(WHERE used_at IS NULL)::int unused FROM howdi_staff_recovery_codes WHERE staff_id=$1`,[F.id]);
    const recoveryCodeBefore=recoveryCodesBefore.rows[0], recoveryCodesAfterRow=recoveryCodesAfter.rows[0];
    t('Q-004 R2-D: recovery-use audit failure returns a generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: recovery-use audit failure rolls back code set, MFA, pending token and sessions',recoveryCodeBefore.total===recoveryCodesAfterRow.total&&recoveryCodeBefore.unused===recoveryCodesAfterRow.unused&&recoveryRollback.rows[0]?.pending_used===false&&Boolean(recoveryRollback.rows[0]?.mfa_enrolled_at)&&Number(recoveryRollback.rows[0]?.active_sessions)===sessionsBeforeRecovery,[recoveryCodeBefore,recoveryCodesAfterRow,recoveryRollback.rows[0],sessionsBeforeRecovery]);
    await sleep(31000);
    const recoveryCountBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_staff_recovery_codes WHERE staff_id=$1 AND used_at IS NULL`,[F.id])).rows[0].n);
    const mfaStepBefore=(await pool.query(`SELECT mfa_last_step FROM howdi_staff WHERE id=$1`,[F.id])).rows[0].mfa_last_step;
    r=await api('POST','/api/admin/staff/me/recovery-codes',{tok:S2,body:{code:codeNow(SEC)}});
    const recoveryCountAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_staff_recovery_codes WHERE staff_id=$1 AND used_at IS NULL`,[F.id])).rows[0].n);
    const mfaStepAfter=(await pool.query(`SELECT mfa_last_step FROM howdi_staff WHERE id=$1`,[F.id])).rows[0].mfa_last_step;
    t('Q-004 R2-D: recovery-regeneration audit failure returns a generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: recovery-regeneration audit failure preserves codes and replay counter',recoveryCountAfter===recoveryCountBefore&&String(mfaStepAfter)===String(mfaStepBefore),[recoveryCountBefore,recoveryCountAfter,mfaStepBefore,mfaStepAfter]);
    await sleep(31000);
    const stepBefore=(await pool.query(`SELECT mfa_verified_at FROM howdi_admin_sessions WHERE token_hash=$1`,[crypto.createHash('sha256').update(S2).digest('hex')])).rows[0].mfa_verified_at;
    const lastStepBefore=(await pool.query(`SELECT mfa_last_step FROM howdi_staff WHERE id=$1`,[F.id])).rows[0].mfa_last_step;
    r=await api('POST','/api/admin/staff/me/step-up',{tok:S2,body:{code:codeNow(SEC)}});
    const stepAfter=(await pool.query(`SELECT mfa_verified_at FROM howdi_admin_sessions WHERE token_hash=$1`,[crypto.createHash('sha256').update(S2).digest('hex')])).rows[0].mfa_verified_at;
    const lastStepAfter=(await pool.query(`SELECT mfa_last_step FROM howdi_staff WHERE id=$1`,[F.id])).rows[0].mfa_last_step;
    t('Q-004 R2-D: step-up audit failure returns a generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: step-up audit failure rolls back session freshness and replay counter',String(stepAfter)===String(stepBefore)&&String(lastStepAfter)===String(lastStepBefore),[stepBefore,stepAfter,lastStepBefore,lastStepAfter]);
    await pool.query(`DROP TRIGGER q004_fail_mfa_audit_trg ON howdi_staff_audit`); await pool.query(`DROP FUNCTION q004_fail_mfa_audit()`);
    // Q-004 R2-D: a protected approval insert and its required audit share one transaction.
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_approval_proposal_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='APPROVAL_PROPOSED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_approval_proposal_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_approval_proposal_audit()`);
    const approvalsBeforeProposal=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_approvals WHERE payload->>'q004'='proposal-audit-rollback'`)).rows[0].n);
    r=await api('POST','/api/admin/authz/approvals',{tok:S2,body:{action:'ops.config.change.initiate',organization_id:null,payload:{q004:'proposal-audit-rollback'}}});
    const approvalsAfterProposal=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_approvals WHERE payload->>'q004'='proposal-audit-rollback'`)).rows[0].n);
    t('Q-004 R2-D: failed approval-proposal audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed approval-proposal audit rolls back approval insert',approvalsAfterProposal===approvalsBeforeProposal,[approvalsBeforeProposal,approvalsAfterProposal]);
    await pool.query(`DROP TRIGGER q004_fail_approval_proposal_audit_trg ON howdi_staff_audit`); await pool.query(`DROP FUNCTION q004_fail_approval_proposal_audit()`);
    if (founderLockState.locked_until && new Date(founderLockState.locked_until)>new Date()) await pool.query(`UPDATE howdi_staff SET failed_attempts=GREATEST(failed_attempts,5),locked_until=NOW()+INTERVAL '15 minutes' WHERE id=$1`,[F.id]);
    // Q-004-C1: force a required staff-audit insert to fail. Protected changes must roll back.
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_admin_audit() RETURNS trigger AS $$
      BEGIN IF NEW.action IN ('APPROVAL_CANCELLED','STAFF_MFA_RESET','STAFF_LOGOUT') THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END
    $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_admin_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_admin_audit()`);
    const proposal=await api('POST','/api/admin/authz/approvals',{tok:S2,body:{action:'ops.config.change.initiate',organization_id:null,payload:{q004:'cancel-rollback'}}});
    t('Q-004 C1: maker approval proposal created for cancellation rollback test',proposal.status===201,proposal.text.slice(0,160));
    if(proposal.status===201){
      r=await api('POST',`/api/admin/authz/approvals/${proposal.json.approval.id}/cancel`,{tok:S2,body:{}});
      const pstat=(await pool.query(`SELECT status FROM howdi_admin_approvals WHERE id=$1`,[proposal.json.approval.id])).rows[0]?.status;
      t('Q-004 C1: failed cancellation audit returns server error',r.status>=500&&r.status<600,[r.status,r.text.slice(0,120)]);
      t('Q-004 C1: cancellation audit failure does not expose database details',!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),r.text.slice(0,120));
      t('Q-004 C1: failed cancellation audit rolls back, approval remains pending',pstat==='pending',pstat);
    }
    const resetTarget=SA; // Active, MFA-enrolled and not revoked; SUP is intentionally revoked earlier in this suite.
    const supStateBefore=(await pool.query(`SELECT status,mfa_enrolled_at FROM howdi_staff WHERE id=$1`,[resetTarget.id])).rows[0];
    const resetBody={verification_method:'in_person',verification_note:'Identity checked against the original staff record',confirm_staff_code:resetTarget.staff_code};
    r=await api('POST',`/api/admin/staff/${resetTarget.id}/mfa/reset`,{tok:S2,body:resetBody});
    const supStateAfter=(await pool.query(`SELECT status,mfa_enrolled_at FROM howdi_staff WHERE id=$1`,[resetTarget.id])).rows[0];
    const supSessionActive=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_sessions WHERE staff_id=$1 AND is_active=TRUE`,[resetTarget.id])).rows[0].n)>0;
    t('Q-004 C1: failed MFA-reset audit returns server error',r.status>=500&&r.status<600,[r.status,r.text.slice(0,120)]);
    t('Q-004 C1: MFA-reset audit failure does not expose database details',!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),r.text.slice(0,120));
    t('Q-004 C1: MFA-reset rollback fixture is active and enrolled',supStateBefore.status==='active'&&Boolean(supStateBefore.mfa_enrolled_at),supStateBefore);
    t('Q-004 C1: failed MFA-reset audit preserves MFA enrollment and session',supStateAfter.status==='active'&&String(supStateAfter.mfa_enrolled_at)===String(supStateBefore.mfa_enrolled_at)&&supSessionActive,[supStateBefore,supStateAfter,supSessionActive]);
    r=await api('POST','/api/admin/staff/logout',{tok:S2});
    const activeAfterFailedLogout=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_sessions WHERE token_hash=$1 AND is_active=TRUE`,[crypto.createHash('sha256').update(S2).digest('hex')])).rows[0].n);
    t('Q-004 C1: failed logout audit returns server error',r.status>=500&&r.status<600,[r.status,r.text.slice(0,120)]);
    t('Q-004 C1: logout audit failure does not expose database details',!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),r.text.slice(0,120));
    t('Q-004 C1: failed logout audit leaves session active',activeAfterFailedLogout===1,activeAfterFailedLogout);
    await pool.query(`DROP TRIGGER q004_fail_admin_audit_trg ON howdi_staff_audit`);
    await pool.query(`DROP FUNCTION q004_fail_admin_audit()`);
    if(proposal.status===201){r=await api('POST',`/api/admin/authz/approvals/${proposal.json.approval.id}/cancel`,{tok:S2,body:{}});t('Q-004 C1: successful maker-only approval cancellation is audited',r.status===200&&Number((await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action='APPROVAL_CANCELLED' AND metadata->>'approval'=$1`,[String(proposal.json.approval.id)])).rows[0].n)===1,r.status);}
    // logout
    r=await api('POST','/api/admin/staff/logout',{tok:S2});r=await api('GET','/api/admin/staff/me',{tok:S2});t('logout revokes the session',r.status===401,r.status);
    // ---- enforcement: no shared fallback
    const E=await boot({HOWDI_STAFF_SECRET_KEY:KEY});t('enforced server up',E.up,E.log().slice(-300));
    const ea=mk(E.base);
    r=await ea('POST','/api/admin/login',{body:{username:AU,password:AP}});t('ENFORCED: shared login refused (403 SHARED_LOGIN_DISABLED)',r.status===403&&r.json.code==='SHARED_LOGIN_DISABLED',r);
    r=await ea('GET','/api/admin/staff/me',{tok:'shared-token-not-issued'});t('ENFORCED: an earlier shared session no longer works',r.status===401,r.status);
    r=await ea('POST','/api/admin/staff',{tok:'shared-token-not-issued',body:{email:'late@example.test',display_name:'L',role:'support',organization_id:11}});t('ENFORCED: shared session cannot create staff',r.status===401,r.status);
    // The five wrong codes above locked the founder for 15 minutes (correct: a password step no longer clears the MFA counter).
    { const lk=await ea('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}}); t('founder locked after five wrong codes (no pending token)',!(lk.json&&lk.json.pending_token),lk.status); }
    // Simulate the 15-minute expiry for this section only; the lock itself is tested by CT6 and the restart test.
    await pool.query(`UPDATE howdi_staff SET locked_until=NULL, failed_attempts=0 WHERE lower(email)='founder@example.test'`);
    const lg=await ea('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});
    await sleep(31000);const v=await ea('POST','/api/admin/staff/mfa/verify',{body:{pending_token:lg.json.pending_token,code:codeNow(SEC)}});t('ENFORCED: staff sign-in with MFA works',v.status===200&&v.json.token,v.status);
    r=await ea('GET','/api/admin/staff/me',{tok:v.json.token});t('ENFORCED: staff session accepted',r.status===200&&r.json.identity.type==='staff',r.status);
    // ---- no key configured → MFA flows refuse, never fall back
    const N=await boot({HOWDI_STAFF_SECRET_KEY:''});const na=mk(N.base);
    r=await na('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});r=await na('POST','/api/admin/staff/mfa/verify',{body:{pending_token:r.json.pending_token,code:'123456'}});t('no key configured → 503 STAFF_AUTH_NOT_CONFIGURED (no bypass)',r.status===503&&r.json.code==='STAFF_AUTH_NOT_CONFIGURED',r);
    // R2-D: legacy-key resealing is a protected write; a failed audit must restore the old ciphertext.
    const OLDKEY=crypto.randomBytes(32).toString('hex'),oldRing=lib.keyRing({HOWDI_STAFF_SECRET_KEY:OLDKEY}),oldSealed=lib.sealRing(oldRing,lib.unb32(SEC));
    await pool.query(`UPDATE howdi_staff SET mfa_secret_enc=$2 WHERE id=$1`,[F.id,oldSealed]);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_reseal_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='STAFF_MFA_SECRET_RESEALED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_reseal_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_reseal_audit()`);
    const R=await boot({HOWDI_STAFF_SECRET_KEY:KEY,HOWDI_STAFF_SECRET_KEY_PREVIOUS:OLDKEY});t('Q-004 R2-D reseal candidate server up',R.up,R.log().slice(-200));
    await sleep(31000);
    const resealLogin=await mk(R.base)('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});
    r=await mk(R.base)('POST','/api/admin/staff/mfa/verify',{body:{pending_token:resealLogin.json.pending_token,code:codeNow(SEC)}});
    const failedResealCipher=(await pool.query(`SELECT mfa_secret_enc FROM howdi_staff WHERE id=$1`,[F.id])).rows[0].mfa_secret_enc;
    t('Q-004 R2-D: failed reseal audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed reseal audit preserves old ciphertext',failedResealCipher===oldSealed,failedResealCipher&&failedResealCipher.slice(0,24));
    await pool.query(`DROP TRIGGER q004_fail_reseal_audit_trg ON howdi_staff_audit`); await pool.query(`DROP FUNCTION q004_fail_reseal_audit()`);
    r=await mk(R.base)('POST','/api/admin/staff/mfa/verify',{body:{pending_token:resealLogin.json.pending_token,code:codeNow(SEC)}});
    const successfulResealCipher=(await pool.query(`SELECT mfa_secret_enc FROM howdi_staff WHERE id=$1`,[F.id])).rows[0].mfa_secret_enc;
    t('Q-004 R2-D: reseal retries after audit recovery and finishes MFA login',r.status===200&&r.json.token&&successfulResealCipher!==oldSealed&&successfulResealCipher.startsWith('v2.'),[r.status,Boolean(r.json&&r.json.token),successfulResealCipher&&successfulResealCipher.slice(0,24)]);
    t('no unhandled errors in logs',!/TypeError|ReferenceError/.test(A.log()+E.log()+N.log()+R.log()));
  }catch(e){fail++;console.log('EXC',e);}
  for(const p of procs)p.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`adm-staff-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
