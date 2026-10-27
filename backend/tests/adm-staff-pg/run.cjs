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
  const mk=(base)=>async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{}),signal:AbortSignal.timeout(15000)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const A=await boot({HOWDI_STAFF_SECRET_KEY:KEY});t('server up',A.up,A.log().slice(-300));
  const api=mk(A.base);
  const PW='Str0ng!Passphrase#1';
  let nextStep=0;const code=(secB32)=>{const sec=lib.unb32(secB32);let st=Math.max(lib.stepNow(),nextStep);nextStep=st+1;return String(lib.totp(sec,st));};
  const codeNow=(sec)=>lib.totp(lib.unb32(sec),lib.stepNow());
  try{
    // bootstrap: the shared session (still allowed in the transition period) invites the first founder
    const sh=await api('POST','/api/admin/login',{body:{username:AU,password:AP}});t('shared login works while not enforced',sh.status===200&&sh.json.token,sh.status);
    let r=await api('POST','/api/admin/staff',{body:{email:'founder@example.test',display_name:'Founder One',role:'founder'}});t('anonymous cannot create staff',r.status===401,r.status);
    r=await api('POST','/api/admin/staff',{tok:sh.json.token,body:{email:'founder@example.test',display_name:'Founder One',role:'root'}});t('unknown role rejected',r.status===400,r);
    r=await api('POST','/api/admin/staff',{tok:sh.json.token,body:{email:'founder@example.test',display_name:'Founder One',role:'founder'}});t('shared session invites first founder (201)',r.status===201&&r.json.activation_token&&/^STF-[0-9A-F]{8}$/.test(r.json.staff.staff_code),r.text.slice(0,200));
    const F={id:r.json.staff.id,code:r.json.staff.staff_code,inv:r.json.activation_token};
    r=await api('POST','/api/admin/staff',{tok:sh.json.token,body:{email:'FOUNDER@example.test',display_name:'Dup',role:'support',organization_id:11}});t('email can never be re-registered (409)',r.status===409,r);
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
    const st=(await pool.query(`SELECT mfa_pending_enc,mfa_secret_enc FROM howdi_staff WHERE id=$1`,[F.id])).rows[0];t('MFA secret stored encrypted (not the base32/raw secret)',/^v1\./.test(st.mfa_pending_enc)&&!st.mfa_pending_enc.includes(SEC));
    r=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:P1,code:'000000'}});t('wrong code at enrolment refused, no session',r.status===401&&!r.json.token,r.status);
    const c1=codeNow(SEC);r=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:P1,code:c1}});t('correct code confirms enrolment and issues the first session',r.status===200&&r.json.token&&r.json.staff.staff_code===F.code&&r.json.staff.mfa_enrolled===true,r.text.slice(0,200));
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
    // roles: invite a support member and a super_admin using the founder session
    r=await api('POST','/api/admin/staff',{tok:S2,body:{email:'sup@example.test',display_name:'Support S',role:'support',organization_id:11}});const SUP=r.json.staff;const supInv=r.json.activation_token;t('founder invites support',r.status===201,r.status);
    r=await api('POST','/api/admin/staff',{tok:S2,body:{email:'sa@example.test',display_name:'Super A',role:'super_admin'}});const SA=r.json.staff;const saInv=r.json.activation_token;
    const enrol=async(email,inv)=>{await api('POST','/api/admin/staff/activate',{body:{token:inv,password:PW}});let l=await api('POST','/api/admin/staff/login',{body:{email,password:PW}});const e=await api('POST','/api/admin/staff/mfa/enroll',{body:{pending_token:l.json.pending_token}});const c=await api('POST','/api/admin/staff/mfa/confirm',{body:{pending_token:l.json.pending_token,code:codeNow(e.json.secret_base32)}});return {tok:c.json.token,sec:e.json.secret_base32,status:c.status};};
    const supS=await enrol('sup@example.test',supInv),saS=await enrol('sa@example.test',saInv);t('support and super_admin enrolled with MFA',supS.status===200&&saS.status===200);
    const grant=(target,action,organization_id)=>api('POST',`/api/admin/staff/${target}/grants`,{tok:S2,body:{action,organization_id}});
    const grantAuditCount=async(action,target)=>Number((await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action=$1 AND target_staff_id=$2`,[action,target])).rows[0].n);
    const grantRow=(target,action,org)=>pool.query(`SELECT id,revoked_at FROM howdi_staff_grants WHERE staff_id=$1 AND action=$2 AND organization_id=$3`,[target,action,org]);
    // Successful grant + concurrent duplicate: one mutation and one corresponding audit event.
    const raceAdd=await Promise.all([grant(SUP.id,'learn.teacher.review',11),grant(SUP.id,'learn.teacher.review',11)]);
    t('concurrent duplicate grant requests are idempotent',raceAdd.every(x=>x.status===200||x.status===201)&&raceAdd.filter(x=>x.status===201).length===1&&raceAdd.filter(x=>x.status===200).length===1,raceAdd.map(x=>x.status));
    const addedGrant=(await grantRow(SUP.id,'learn.teacher.review',11)).rows[0];
    t('one grant and one audit record after concurrent add',Boolean(addedGrant)&&await grantAuditCount('GRANT_ADDED',SUP.id)===1,{grant:addedGrant,audits:await grantAuditCount('GRANT_ADDED',SUP.id)});
    // A verified staff member with only org-11 grants cannot grant into org 8.
    const supId=Number((await pool.query(`SELECT id FROM howdi_staff WHERE staff_code=$1`,[SUP.staff_code])).rows[0].id);
    await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,'staff.grant',11),($1,'learn.teacher.review',11) ON CONFLICT DO NOTHING`,[supId]);
    const cross=await api('POST',`/api/admin/staff/${SA.id}/grants`,{tok:supS.tok,body:{action:'learn.teacher.review',organization_id:8}});
    t('org-scoped grant cannot cross into another organisation',cross.status===403,cross);
    const badScope=await grant(SUP.id,'learn.teacher.review',0);
    t('invalid organisation scope is denied before mutation',[403,409].includes(badScope.status)&&(await grantRow(SUP.id,'learn.teacher.review',0)).rowCount===0,badScope);
    // Hold the actor row while its grant is being revoked, then start a protected write.
    // The write must wait for revocation to commit and re-check authority inside its transaction.
    const blocker=await pool.connect();let actorRace=null,actorLockObserved=false;
    try{
      await blocker.query('BEGIN');
      await blocker.query(`SELECT id FROM howdi_staff WHERE id=$1 FOR UPDATE`,[supId]);
      await blocker.query(`UPDATE howdi_staff_grants SET revoked_at=NOW() WHERE staff_id=$1 AND action='staff.grant' AND organization_id=11 AND revoked_at IS NULL`,[supId]);
      actorRace=api('POST',`/api/admin/staff/${SA.id}/grants`,{tok:supS.tok,body:{action:'learn.teacher.review',organization_id:11}});
      for(let i=0;i<100;i++){
        const wait=(await pool.query(`SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND state='active' AND wait_event_type='Lock' AND query ILIKE '%ORDER BY id FOR UPDATE%') AS waiting`)).rows[0].waiting;
        if(wait){actorLockObserved=true;break;} await sleep(50);
      }
      await blocker.query('COMMIT');
    }catch(e){await blocker.query('ROLLBACK').catch(()=>{});throw e;}finally{blocker.release();}
    const afterActorRevocation=await actorRace;
    t('grant request waits behind actor grant revocation lock',actorLockObserved,actorLockObserved);
    t('revoked actor authority is rechecked before mutation',afterActorRevocation.status===403&&(await grantRow(SA.id,'learn.teacher.review',11)).rowCount===0&&await grantAuditCount('GRANT_ADDED',SA.id)===0,{status:afterActorRevocation.status,rowCount:(await grantRow(SA.id,'learn.teacher.review',11)).rowCount,audits:await grantAuditCount('GRANT_ADDED',SA.id)});
    const self=await grant(F.id,'staff.read',null);t('self-grant remains denied',self.status===409&&self.json.code==='SELF_ACTION',self);
    // Audit failure during grant addition must roll back the grant and use a generic response.
    await pool.query(`CREATE OR REPLACE FUNCTION adm_test_reject_grant_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action IN ('GRANT_ADDED','GRANT_REVOKED') THEN RAISE EXCEPTION 'forced audit failure'; END IF; RETURN NEW; END $$`);
    await pool.query(`CREATE TRIGGER adm_test_reject_grant_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION adm_test_reject_grant_audit()`);
    const failedAdd=await grant(SUP.id,'content.moderate',11);
    const failedAddRow=await grantRow(SUP.id,'content.moderate',11);
    t('audit insert failure rolls back grant addition with generic error',failedAdd.status===500&&!/forced audit failure|postgres|sql/i.test(failedAdd.text)&&failedAddRow.rowCount===0,{status:failedAdd.status,text:failedAdd.text,rowCount:failedAddRow.rowCount});
    await pool.query(`DROP TRIGGER adm_test_reject_grant_audit_trg ON howdi_staff_audit`);
    const contentGrant=await grant(SUP.id,'content.moderate',11);t('grant can be added after audit failure trigger is removed',contentGrant.status===201,contentGrant);
    const contentRow=(await grantRow(SUP.id,'content.moderate',11)).rows[0];
    await pool.query(`CREATE TRIGGER adm_test_reject_grant_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION adm_test_reject_grant_audit()`);
    const failedRevoke=await api('POST',`/api/admin/staff/${SUP.id}/grants/${contentRow.id}/revoke`,{tok:S2});
    const unchangedGrant=(await grantRow(SUP.id,'content.moderate',11)).rows[0];
    t('audit insert failure rolls back grant revocation with generic error',failedRevoke.status===500&&!/forced audit failure|postgres|sql/i.test(failedRevoke.text)&&unchangedGrant&&unchangedGrant.revoked_at===null,{status:failedRevoke.status,text:failedRevoke.text,grant:unchangedGrant});
    await pool.query(`DROP TRIGGER adm_test_reject_grant_audit_trg ON howdi_staff_audit`);
    const revokeRace=await Promise.all([api('POST',`/api/admin/staff/${SUP.id}/grants/${contentRow.id}/revoke`,{tok:S2}),api('POST',`/api/admin/staff/${SUP.id}/grants/${contentRow.id}/revoke`,{tok:S2})]);
    t('concurrent revocation emits one success and one not-found, not duplicate audit',revokeRace.filter(x=>x.status===200).length===1&&revokeRace.filter(x=>x.status===404).length===1&&await grantAuditCount('GRANT_REVOKED',SUP.id)===1,{statuses:revokeRace.map(x=>x.status),audits:await grantAuditCount('GRANT_REVOKED',SUP.id)});
    const grantActorRows=(await pool.query(`SELECT action,actor_staff_id,actor_label,session_id FROM howdi_staff_audit WHERE target_staff_id=$1 AND action IN ('GRANT_ADDED','GRANT_REVOKED') ORDER BY id`,[SUP.id])).rows;
    t('successful grant and revoke audit the verified staff actor and session',grantActorRows.filter(x=>x.action==='GRANT_ADDED').length===2&&grantActorRows.filter(x=>x.action==='GRANT_REVOKED').length===1&&grantActorRows.every(x=>Number(x.actor_staff_id)===Number(F.id)&&x.session_id!==null),grantActorRows);
    r=await api('POST','/api/admin/staff',{tok:supS.tok,body:{email:'x1@example.test',display_name:'X',role:'support',organization_id:11}});t('support cannot create staff (403)',r.status===403,r.status);
    r=await api('GET','/api/admin/staff',{tok:supS.tok});t('support cannot list staff (403)',r.status===403,r.status);
    r=await api('POST','/api/admin/staff',{tok:saS.tok,body:{email:'x2@example.test',display_name:'X',role:'founder'}});t('super_admin cannot mint a founder (no escalation)',r.status===403,r.status);
    r=await api('POST','/api/admin/staff',{tok:saS.tok,body:{email:'x3@example.test',display_name:'X',role:'finance',organization_id:11}});t('super_admin can invite finance',r.status===201,r.status);
    r=await api('POST','/api/admin/staff',{tok:saS.tok,body:{email:'x4@example.test',display_name:'X',role:'reviewer',organization_id:11,staff_id:1,created_by_staff_id:1}});t('client-supplied identity fields ignored on create',r.status===201&&r.json.staff.id!=='1',r.text.slice(0,100));
    r=await api('POST',`/api/admin/staff/${F.id}/suspend`,{tok:saS.tok});t('super_admin cannot suspend a founder',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/${SA.id}/suspend`,{tok:saS.tok});t('cannot suspend yourself',r.status===409&&r.json.code==='SELF_ACTION',r);
    // suspension kills sessions immediately
    r=await api('GET','/api/admin/staff/me',{tok:supS.tok});t('support session valid before suspension',r.status===200);
    r=await api('POST',`/api/admin/staff/${SUP.id}/suspend`,{tok:saS.tok});t('super_admin suspends support',r.status===200&&r.json.sessions_revoked>=1,r.text.slice(0,120));
    r=await api('GET','/api/admin/staff/me',{tok:supS.tok});t('suspended person\'s existing session stops working at once',r.status===401,r.status);
    r=await api('POST',`/api/admin/staff/${SA.id}/grants`,{tok:supS.tok,body:{action:'learn.teacher.review',organization_id:11}});t('inactive staff session cannot grant permissions',r.status===401,r.status);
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
    t('first invitation is attributed to the shared bootstrap session, later ones to individuals',au.find((x)=>x.action==='STAFF_INVITED').actor_label.startsWith('shared:')&&au.filter((x)=>x.action==='STAFF_SUSPENDED')[0].actor_label.startsWith('staff:STF-'),au.slice(0,3));
    let updErr=null;try{await pool.query(`UPDATE howdi_staff_audit SET action='X' WHERE id=(SELECT min(id) FROM howdi_staff_audit)`);}catch(e){updErr=e.message;}t('staff audit is append-only (update blocked)',/append-only/.test(updErr||''),updErr);
    let delA=null;try{await pool.query(`DELETE FROM howdi_staff_audit`);}catch(e){delA=e.message;}t('staff audit is append-only (delete blocked)',/append-only/.test(delA||''),delA);
    // Race a staff grant revocation against suspension of the same recipient. Either the grant
    // revocation commits first, or suspension wins and the grant route refuses the inactive target.
    const lifecycleGrant=await grant(SA.id,'content.moderate',11);
    const lifecycleRow=(await grantRow(SA.id,'content.moderate',11)).rows[0];
    const lifecycleRace=await Promise.all([
      api('POST',`/api/admin/staff/${SA.id}/suspend`,{tok:S2}),
      api('POST',`/api/admin/staff/${SA.id}/grants/${lifecycleRow.id}/revoke`,{tok:S2}),
    ]);
    const lifecycleState=(await pool.query(`SELECT status FROM howdi_staff WHERE id=$1`,[SA.id])).rows[0].status;
    const lifecycleGrantState=(await grantRow(SA.id,'content.moderate',11)).rows[0];
    const lifecycleAudit=await grantAuditCount('GRANT_REVOKED',SA.id);
    t('suspension and grant revoke complete without deadlock',lifecycleRace[0].status===200&&[200,409].includes(lifecycleRace[1].status),lifecycleRace.map(x=>x.status));
    t('lifecycle race leaves suspended target and consistent grant state',lifecycleState==='suspended'&&((lifecycleRace[1].status===200&&lifecycleGrantState.revoked_at!==null&&lifecycleAudit===1)||(lifecycleRace[1].status===409&&lifecycleGrantState.revoked_at===null&&lifecycleAudit===0)),{staff:lifecycleState,grant:lifecycleGrantState,revokeStatus:lifecycleRace[1].status,audits:lifecycleAudit,grantCreateStatus:lifecycleGrant.status});
    t('no secret, password or token written to the server log',!new RegExp(PW.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'|'+SEC).test(A.log()));
    // logout
    r=await api('POST','/api/admin/staff/logout',{tok:S2});r=await api('GET','/api/admin/staff/me',{tok:S2});t('logout revokes the session',r.status===401,r.status);
    // ---- enforcement: no shared fallback
    const E=await boot({HOWDI_STAFF_SECRET_KEY:KEY,HOWDI_ADMIN_REQUIRE_STAFF:'1'});t('enforced server up',E.up,E.log().slice(-300));
    const ea=mk(E.base);
    r=await ea('POST','/api/admin/login',{body:{username:AU,password:AP}});t('ENFORCED: shared login refused (403 SHARED_LOGIN_DISABLED)',r.status===403&&r.json.code==='SHARED_LOGIN_DISABLED',r);
    r=await ea('GET','/api/admin/staff/me',{tok:sh.json.token});t('ENFORCED: an earlier shared session no longer works',r.status===401,r.status);
    r=await ea('POST','/api/admin/staff',{tok:sh.json.token,body:{email:'late@example.test',display_name:'L',role:'support',organization_id:11}});t('ENFORCED: shared session cannot create staff',r.status===401,r.status);
    const lg=await ea('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});
    await sleep(31000);const v=await ea('POST','/api/admin/staff/mfa/verify',{body:{pending_token:lg.json.pending_token,code:codeNow(SEC)}});t('ENFORCED: staff sign-in with MFA works',v.status===200&&v.json.token,v.status);
    r=await ea('GET','/api/admin/staff/me',{tok:v.json.token});t('ENFORCED: staff session accepted',r.status===200&&r.json.identity.type==='staff',r.status);
    // ---- no key configured → MFA flows refuse, never fall back
    const N=await boot({HOWDI_STAFF_SECRET_KEY:''});const na=mk(N.base);
    r=await na('POST','/api/admin/staff/login',{body:{email:'founder@example.test',password:PW}});r=await na('POST','/api/admin/staff/mfa/verify',{body:{pending_token:r.json.pending_token,code:'123456'}});t('no key configured → 503 STAFF_AUTH_NOT_CONFIGURED (no bypass)',r.status===503&&r.json.code==='STAFF_AUTH_NOT_CONFIGURED',r);
    t('no unhandled errors in logs',!/TypeError|ReferenceError/.test(A.log()+E.log()+N.log()));
  }catch(e){fail++;console.log('EXC',e);}
  for(const p of procs)p.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`adm-staff-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
