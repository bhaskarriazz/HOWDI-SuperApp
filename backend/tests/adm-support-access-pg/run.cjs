#!/usr/bin/env node
// Batch 18: audited support access (customer-authorised, scoped, expiring, read-only view-as).
//   SACC_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/admin-moderation-pg/run.cjs
// Real server.js + real SQL. MFA itself is covered by adm-staff-pg; here staff sessions are minted directly with mfa_verified_at set.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.SACC_PG_URL;if(!base0){console.error('SACC_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_sacc_${process.pid}_preview`;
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
    const grant=async(id,action,org)=>pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,$3,TRUE)`,[id,action,org||null]);
    let n=0;const mkU=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id`,[name,'sa'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2)`,[u.id,'sa_'+tag]);return {id:Number(u.id),tok,handle:'sa_'+tag};};
    const cu=async(m,p,u,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(u?{authorization:'Bearer '+u.tok}:{})},body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
    const st=(who,m,p,b)=>api(m,'/api/admin/support-access'+p,{tok:who.tok,body:b});
    const C=await mkU('Priya Customer'),C2=await mkU('Other Customer');
    const Sup=await invite(F,'support',7,'sup@example.test'),Ops=await invite(F,'operations',7,'ops@example.test'),Sup2=await invite(F,'support',7,'sup2@example.test');
    r=await st(Sup,'POST','',{handle:C.handle});t('org-scoped template grant does not satisfy platform support access',r.status===403,r.status);
    for(const S of [Sup,Sup2]){await grant(S.id,'support.access.request');await grant(S.id,'support.access.read');}
    const body={handle:C.handle,case_ref:'CASE-1001',reason:'Customer reported a login problem',scopes:['profile','ride_trips'],minutes:30};
    // default deny
    r=await api('POST','/api/admin/support-access',{tok:sh,body});t('shared session refused',r.status===403||r.status===401,r.status);
    r=await st(Ops,'POST','',body);t('staff without support.access.request refused',r.status===403,r.status);
    r=await fetch(base+'/api/admin/support-access');t('anonymous refused',r.status===401||r.status===403,r.status);
    // validation
    r=await st(Sup,'POST','',{...body,reason:'short'});t('reason required',r.status===400,r.text);
    r=await st(Sup,'POST','',{...body,scopes:['messages']});t('unknown scope refused',r.status===400&&r.json.code==='SCOPE_INVALID',r.text);
    r=await st(Sup,'POST','',{...body,minutes:600});t('duration capped at 60',r.status===400&&r.json.code==='DURATION_INVALID',r.text);
    r=await st(Sup,'POST','',{...body,handle:'nobody_here'});t('unknown customer 404',r.status===404,r.text);
    // Q-004-C1: request, append-only event, and security audit are one transaction.
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_support_audit() RETURNS trigger AS $$
      BEGIN IF NEW.action='SUPPORT_ACCESS_REQUESTED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END
    $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_support_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_support_audit()`);
    r=await st(Sup,'POST','',body);
    const failedRequests=Number((await pool.query(`SELECT count(*)::int n FROM howdi_support_access WHERE user_id=$1 AND staff_id=$2`,[C.id,Sup.id])).rows[0].n);
    const failedEvents=Number((await pool.query(`SELECT count(*)::int n FROM howdi_support_access_events WHERE actor LIKE 'staff:%' AND action='requested'`)).rows[0].n);
    t('Q-004 C1: failed support-access audit returns server error',r.status>=500&&r.status<600,[r.status,r.text.slice(0,120)]);
    t('Q-004 C1: failed support-access audit rolls back request and event',failedRequests===0&&failedEvents===0,[failedRequests,failedEvents]);
    await pool.query(`DROP TRIGGER q004_fail_support_audit_trg ON howdi_admin_security_audit`);
    await pool.query(`DROP FUNCTION q004_fail_support_audit()`);
    // request
    r=await st(Sup,'POST','',body);t('support staff creates request (201), nothing visible yet',r.status===201&&r.json.item.state==='requested',r.text);
    const code=r.json.item.code;
    r=await st(Sup,'POST','',body);t('second open request for same customer refused (409)',r.status===409,r.text);
    r=await st(Sup,'GET','/'+code+'/view');t('cannot view before customer approves',r.status===403&&r.json.code==='NOT_AUTHORISED',r.text);
    // customer side
    r=await cu('GET','/api/v8/support-access',null);t('customer list needs sign-in',r.status===401,r.status);
    r=await cu('GET','/api/v8/support-access',C);t('customer sees request, no internal staff id',r.status===200&&r.json.items.length===1&&r.json.items[0].requested_by&&!/staff_id/.test(r.text),r.text);
    r=await cu('POST','/api/v8/support-access/'+code+'/approve',C2,{});t('another customer cannot approve (404)',r.status===404,r.text);
    r=await cu('POST','/api/v8/support-access/'+code+'/approve',C,{scopes:['messages']});t('cannot widen scope',r.status===400,r.text);
    r=await cu('POST','/api/v8/support-access/'+code+'/approve',C,{minutes:45});t('cannot extend duration',r.status===400,r.text);
    r=await cu('POST','/api/v8/support-access/'+code+'/approve',C,{scopes:['profile'],minutes:10});t('customer approves profile only for 10 minutes',r.status===200&&r.json.item.state==='granted'&&r.json.item.granted_scopes.length===1,r.text);
    // staff view: strict scope, read only, masked
    r=await st(Sup2,'GET','/'+code+'/view');t('a different staff member cannot use it (404)',r.status===404,r.text);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_support_view_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='SUPPORT_ACCESS_VIEWED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_support_view_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_support_view_audit()`);
    const viewEventsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_support_access_events WHERE access_code=$1 AND action='viewed'`,[code])).rows[0].n);
    r=await st(Sup,'GET','/'+code+'/view');
    const viewEventsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_support_access_events WHERE access_code=$1 AND action='viewed'`,[code])).rows[0].n);
    t('Q-004 R2-D: failed support-view audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed support-view audit rolls back viewed event',viewEventsAfter===viewEventsBefore,[viewEventsBefore,viewEventsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_support_view_audit_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_support_view_audit()`);
    r=await st(Sup,'GET','/'+code+'/view');t('view shows only approved scope, masked, flagged read-only',r.status===200&&r.json.view_as.read_only===true&&r.json.data.profile&&!r.json.data.ride_trips&&/\*\*\*/.test(r.json.data.profile.email)&&/^••••\d{4}$/.test(r.json.data.profile.phone)&&!/sa\d+[a-f0-9]{6}@example/.test(r.text),r.text);
    r=await st(Sup,'POST','/'+code+'/view',{});t('no write verb on view',r.status>=400,r.status);
    // audit trail
    r=await cu('GET','/api/v8/support-access/'+code+'/activity',C);t('customer can see activity (requested, approved, viewed)',r.status===200&&['requested','approved','viewed'].every(a=>r.json.events.some(e=>e.action===a)),r.text);
    t('activity does not name staff',!/Sup|sup@/.test(r.text),r.text);
    let ec=await pool.query(`SELECT COUNT(*)::int n FROM howdi_support_access_events WHERE access_code=$1`,[code]);t('events recorded',ec.rows[0].n>=3,ec.rows[0]);
    let upd=await pool.query(`UPDATE howdi_support_access_events SET action='x' WHERE access_code=$1`,[code]).then(()=>'ok',e=>e.message);t('event log is append-only',/append-only/.test(upd),upd);
    let sec=await pool.query(`SELECT COUNT(*)::int n FROM howdi_admin_security_audit WHERE action IN ('SUPPORT_ACCESS_REQUESTED','SUPPORT_ACCESS_VIEWED')`);t('admin security audit written',sec.rows[0].n>=2,sec.rows[0]);
    // expiry
    await pool.query(`UPDATE howdi_support_access SET expires_at=NOW()-INTERVAL '1 second' WHERE code=$1`,[code]);
    r=await st(Sup,'GET','/'+code+'/view');t('expired access refused',r.status===403,r.text);
    r=await st(Sup,'GET','/'+code);t('state expired',r.json.item.state==='expired',r.text);
    // decline / revoke / end
    r=await st(Sup,'POST','',body);const c2=r.json.item.code;t('new request after expiry',r.status===201,r.text);
    r=await cu('POST','/api/v8/support-access/'+c2+'/decline',C,{});t('customer declines',r.status===200&&r.json.item.state==='declined',r.text);
    r=await st(Sup,'GET','/'+c2+'/view');t('declined cannot be viewed',r.status===403,r.text);
    r=await st(Sup,'POST','',body);const c3=r.json.item.code;await cu('POST','/api/v8/support-access/'+c3+'/approve',C,{});
    r=await st(Sup,'GET','/'+c3+'/view');t('full approval shows both scopes',r.status===200&&r.json.data.profile&&Array.isArray(r.json.data.ride_trips),r.text.slice(0,200));
    r=await cu('POST','/api/v8/support-access/'+c3+'/revoke',C,{});t('customer revokes at any time',r.status===200&&r.json.item.state==='revoked',r.text);
    r=await st(Sup,'GET','/'+c3+'/view');t('revoked cannot be viewed',r.status===403,r.text);
    r=await st(Sup,'POST','',body);const c4=r.json.item.code;await cu('POST','/api/v8/support-access/'+c4+'/approve',C,{});
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_support_end_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='SUPPORT_ACCESS_ENDED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_support_end_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_support_end_audit()`);
    const endEventsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_support_access_events WHERE access_code=$1 AND action='ended'`,[c4])).rows[0].n);
    r=await st(Sup,'POST','/'+c4+'/end',{});
    const endStateAfter=(await pool.query(`SELECT state FROM howdi_support_access WHERE code=$1`,[c4])).rows[0]?.state;
    const endEventsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_support_access_events WHERE access_code=$1 AND action='ended'`,[c4])).rows[0].n);
    t('Q-004 R2-D: failed support-end audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed support-end audit preserves grant and event history',endStateAfter==='granted'&&endEventsAfter===endEventsBefore,[endStateAfter,endEventsBefore,endEventsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_support_end_audit_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_support_end_audit()`);
    r=await st(Sup,'POST','/'+c4+'/end',{});t('staff can end access',r.status===200&&r.json.item.state==='ended',r.text);
    r=await st(Sup,'POST','/'+c4+'/end',{});t('ending twice refused (409)',r.status===409,r.text);
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`adm-support-access-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
