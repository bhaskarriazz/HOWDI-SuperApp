#!/usr/bin/env node
// Batch 6: customer-to-Admin bridge (Boost requests, SmartView reports, plan discovery) end to end.
//   MODQ_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/admin-moderation-pg/run.cjs
// Real server.js + real SQL. MFA itself is covered by adm-staff-pg; here staff sessions are minted directly with mfa_verified_at set.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.MODQ_PG_URL;if(!base0){console.error('MODQ_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_modq_${process.pid}_preview`;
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


    const mod=(who,m,p,b)=>api(m,'/api/admin/moderation'+p,{tok:who.tok,body:b});
    const grant=async(id,action,org)=>pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,$3,TRUE)`,[id,action,org||null]);
    let n=0;const mkU=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;return Number((await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id`,[name,'mq'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0].id);};
    const R1=await mkU('Reporter One'),R2=await mkU('Reporter Two'),T=await mkU('Target Person');
    await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,'target_h')`,[T]);
    const mkR=async(rep,reason,w)=>Number((await pool.query(`INSERT INTO howdi_connect_trust_moderation_queue(reporter_user_id,target_user_id,entity_type,entity_id,reason,details,trust_weight) VALUES($1,$2,'PROFILE','target_h',$3,'secret reporter words',$4) RETURNING id`,[rep,T,reason,w||0])).rows[0].id);
    const q1=await mkR(R1,'SCAM',5),q2=await mkR(R2,'HARASSMENT',1);const c1='MOD-'+q1,c2='MOD-'+q2;
    // staff
    const M1=await invite(F,'super_admin',null,'m1@example.test'),M2=await invite(F,'super_admin',null,'m2@example.test');
    const Ops=await invite(F,'operations',7,'ops@example.test'),Sup=await invite(F,'support',7,'sup@example.test');
    t('moderator staff invitations succeed',[M1,M2].every((x)=>x.id),[M1,M2].map((x)=>x.id?x.r.status:{status:x.r&&x.r.status,text:x.r&&x.r.text}));
    const m1Actions=(await pool.query(`SELECT action FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL`,[M1.id])).rows.map((x)=>x.action);
    t('moderation test identities receive only explicitly selected moderation permissions',['moderation.read','moderation.manage','moderation.assign'].every((a)=>m1Actions.includes(a)),{id:M1.id,issued:M1.r&&M1.r.json&&M1.r.json.grants_issued&&M1.r.json.grants_issued.map((g)=>g.action).filter((a)=>a.startsWith('moderation.')),stored:m1Actions.filter((a)=>a.startsWith('moderation.'))});
    // default deny
    r=await api('GET','/api/admin/moderation/summary',{tok:sh});t('shared session refused',r.status===403||r.status===401,r.status);
    r=await mod(Ops,'GET','/summary');t('org-bound operations role has no moderation',r.status===403,r.status);
    await grant(Ops.id,'moderation.manage',7);await grant(Ops.id,'moderation.read',7);
    r=await mod(Ops,'GET','/reports');t('org-scoped moderation grant never satisfies a global action',r.status===403,r.status);
    r=await mod(Sup,'POST','/reports/'+c1+'/claim');t('unprivileged staff cannot claim',r.status===403,r.status);
    r=await fetch(base+'/api/admin/moderation/summary');t('anonymous refused',r.status===401||r.status===403,r.status);
    // read
    r=await mod(M1,'GET','/summary');t('summary counts',r.status===200&&r.json.counts.OPEN===2,r.text);
    r=await mod(M1,'GET','/reports');t('triage list ordered by trust weight, 2 items',r.status===200&&r.json.items.length===2&&r.json.items[0].code===c1,r.text.slice(0,300));
    t('reporter identity never exposed',!/Reporter One|Reporter Two|mq\d|reporter_user_id/.test(r.text)&&/^R-[0-9a-f]{8}$/.test(r.json.items[0].reporter)&&r.json.items[0].reporter!==r.json.items[1].reporter,r.json.items[0].reporter);
    r=await mod(M1,'GET','/reports?status=BOGUS');t('bad filter 400',r.status===400);
    r=await mod(M1,'GET','/reports/MOD-99999');t('unknown report 404',r.status===404);
    // read-only role can read but not act
    const Ro=await invite(F,'super_admin',null,'ro@example.test');await pool.query(`UPDATE howdi_staff_grants SET revoked_at=NOW() WHERE staff_id=$1 AND action IN('moderation.manage','moderation.assign')`,[Ro.id]);
    r=await mod(Ro,'GET','/reports');t('read-only moderator can list',r.status===200,r.status);
    r=await mod(Ro,'POST','/reports/'+c1+'/claim');t('read-only moderator cannot claim',r.status===403,r.status);
    // Q-004-C1: a failed security-audit insert must roll back both the queue transition and domain event.
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_moderation_audit() RETURNS trigger AS $$
      BEGIN IF NEW.action='MODERATION_CLAIM' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END
    $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_moderation_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_moderation_audit()`);
    r=await mod(M1,'POST','/reports/'+c1+'/claim');
    const claimState=(await pool.query(`SELECT status,assigned_staff_id FROM howdi_connect_trust_moderation_queue WHERE id=$1`,[q1])).rows[0];
    const claimEvents=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q1])).rows[0].n);
    t('Q-004 C1: failed moderation audit returns server error',r.status>=500&&r.status<600,[r.status,r.text.slice(0,120)]);
    t('Q-004 C1: failed moderation audit rolls back queue and domain event',claimState.status==='OPEN'&&claimState.assigned_staff_id===null&&claimEvents===0,[claimState,claimEvents]);
    await pool.query(`DROP TRIGGER q004_fail_moderation_audit_trg ON howdi_admin_security_audit`);
    await pool.query(`DROP FUNCTION q004_fail_moderation_audit()`);
    // claim race: two moderators at once
    const [a,b2]=await Promise.all([mod(M1,'POST','/reports/'+c1+'/claim'),mod(M2,'POST','/reports/'+c1+'/claim')]);
    t('exactly one claim wins',[a.status,b2.status].sort().join()==='200,409',[a.status,b2.status]);
    const winner=a.status===200?M1:M2,loser=a.status===200?M2:M1;
    r=await mod(winner,'GET','/reports/'+c1);t('evidence snapshot captured at claim',r.json.evidence&&r.json.evidence.target&&r.json.evidence.target.handle==='target_h'&&r.json.evidence.reporter_details==='secret reporter words'&&r.json.report.status==='IN_REVIEW',r.text.slice(0,300));
    const ev0=r.json.evidence;
    t('detail never exposes reporter identity',!/Reporter One|reporter_user_id/.test(r.text));
    r=await mod(winner,'POST','/reports/'+c1+'/claim');t('re-claim 409',r.status===409);
    r=await mod(loser,'POST','/reports/'+c1+'/decide',{outcome:'dismiss'});t('non-assignee cannot decide (403)',r.status===403,r.text);
    r=await mod(loser,'POST','/reports/'+c1+'/escalate',{note:'not mine but trying'});t('non-assignee cannot escalate',r.status===403);
    r=await mod(winner,'POST','/reports/'+c1+'/decide',{outcome:'delete-all'});t('bad outcome 400',r.status===400);
    r=await mod(winner,'POST','/reports/'+c1+'/decide',{outcome:'confirmed',note:'short'});t('confirmed needs a real note',r.status===400&&r.json.code==='NOTE_REQUIRED');
    // concurrent decisions
    const [d1,d2]=await Promise.all([mod(winner,'POST','/reports/'+c1+'/decide',{outcome:'confirmed',note:'Verified impersonation of a business.'}),mod(winner,'POST','/reports/'+c1+'/decide',{outcome:'dismiss'})]);
    t('exactly one decision recorded',[d1.status,d2.status].sort().join()==='200,409',[d1.status,d2.status]);
    t('decision applies no enforcement',(d1.status===200?d1:d2).json.enforcement==='none_applied');
    r=await mod(winner,'POST','/reports/'+c1+'/decide',{outcome:'dismiss'});t('repeat decision 409',r.status===409);
    r=await mod(winner,'POST','/reports/'+c1+'/release',{});t('cannot release a resolved report',r.status===409);
    r=await mod(winner,'GET','/reports/'+c1);t('timeline attributed to individual staff',r.json.timeline.length===2&&r.json.timeline.every((e)=>/^staff:/.test(e.by))&&r.json.report.decided_by.staff_code,r.text.slice(0,400));
    t('evidence unchanged after decision',JSON.stringify(r.json.evidence)===JSON.stringify(ev0));
    // database-level immutability
    const upd=async(sql,args)=>{try{await pool.query(sql,args);return 'ok';}catch(e){return e.message;}};
    t('db: event log is append-only (update)',/append-only/.test(await upd(`UPDATE howdi_moderation_events SET note='x' WHERE report_id=$1`,[q1])));
    t('db: event log is append-only (delete)',/append-only/.test(await upd(`DELETE FROM howdi_moderation_events WHERE report_id=$1`,[q1])));
    // Batch 0: which of the two concurrent decisions won is a race. Probe with the OPPOSITE of the stored outcome, so the
    // immutability trigger always has a real change to refuse (setting the same value was a no-op when 'dismiss' won).
    const stored=(await pool.query(`SELECT outcome FROM howdi_connect_trust_moderation_queue WHERE id=$1`,[q1])).rows[0]?.outcome;
    const other=String(stored||'').startsWith('dismiss')?'confirmed':'dismiss';
    t('db: decided report frozen',/frozen/.test(await upd(`UPDATE howdi_connect_trust_moderation_queue SET outcome=$2 WHERE id=$1`,[q1,other])),{stored,other});
    t('db: original report fields protected',/original report/.test(await upd(`UPDATE howdi_connect_trust_moderation_queue SET reason='OTHER' WHERE id=$1`,[q2])));
    t('db: evidence cannot be rewritten',/evidence/.test(await upd(`UPDATE howdi_connect_trust_moderation_queue SET evidence='{}'::jsonb WHERE id=$1`,[q1])));
    t('db: deleting a customer still works for a decided report',(await upd(`DELETE FROM users WHERE id=$1`,[R1]))==='ok');
    // assignment + four-eyes
    r=await mod(M1,'POST','/reports/'+c2+'/assign',{staff_code:'NOPE'});t('assign to unknown staff 404',r.status===404);
    r=await mod(M1,'POST','/reports/'+c2+'/assign',{staff_code:Ops.code||'x'});t('assign needs a valid target',r.status===404||r.status===409);
    const staffCode=async(id)=>(await pool.query(`SELECT staff_code FROM howdi_staff WHERE id=$1`,[id])).rows[0].staff_code;
    r=await mod(M1,'POST','/reports/'+c2+'/assign',{staff_code:await staffCode(Ops.id)});t('cannot assign to someone without a global moderation grant',r.status===409&&r.json.code==='NOT_A_MODERATOR',r.text);
    r=await mod(Ro,'POST','/reports/'+c2+'/assign',{staff_code:await staffCode(M2.id)});t('assign requires the assign permission',r.status===403);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_moderation_assign() RETURNS trigger AS $$ BEGIN IF NEW.action='MODERATION_ASSIGN' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_moderation_assign_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_moderation_assign()`);
    const assignEventsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q2])).rows[0].n);
    r=await mod(M1,'POST','/reports/'+c2+'/assign',{staff_code:await staffCode(M2.id)});
    const assignStateAfter=(await pool.query(`SELECT status,assigned_staff_id FROM howdi_connect_trust_moderation_queue WHERE id=$1`,[q2])).rows[0];
    const assignEventsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q2])).rows[0].n);
    t('Q-004 R2-D: failed moderation-assign audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed moderation-assign audit rolls back assignment and event',assignStateAfter.status==='OPEN'&&assignStateAfter.assigned_staff_id===null&&assignEventsAfter===assignEventsBefore,[assignStateAfter,assignEventsBefore,assignEventsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_moderation_assign_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_moderation_assign()`);
    r=await mod(M1,'POST','/reports/'+c2+'/assign',{staff_code:await staffCode(M2.id)});t('supervisor assigns M2',r.status===200&&r.json.report.assigned_to.staff_code===await staffCode(M2.id),r.text);
    r=await mod(M2,'POST','/reports/'+c2+'/escalate',{note:'x'});t('escalation needs a reason',r.status===400);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_moderation_escalate() RETURNS trigger AS $$ BEGIN IF NEW.action='MODERATION_ESCALATE' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_moderation_escalate_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_moderation_escalate()`);
    const escalateEventsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q2])).rows[0].n);
    r=await mod(M2,'POST','/reports/'+c2+'/escalate',{note:'Needs senior review: possible threat.'});
    const escalateStateAfter=(await pool.query(`SELECT status FROM howdi_connect_trust_moderation_queue WHERE id=$1`,[q2])).rows[0].status;
    const escalateEventsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q2])).rows[0].n);
    t('Q-004 R2-D: failed moderation-escalate audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed moderation-escalate audit rolls back state and event',escalateStateAfter==='IN_REVIEW'&&escalateEventsAfter===escalateEventsBefore,[escalateStateAfter,escalateEventsBefore,escalateEventsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_moderation_escalate_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_moderation_escalate()`);
    r=await mod(M2,'POST','/reports/'+c2+'/escalate',{note:'Needs senior review: possible threat.'});t('assignee escalates',r.status===200&&r.json.report.status==='ESCALATED',r.text);
    r=await mod(M2,'POST','/reports/'+c2+'/claim');t('escalator cannot re-claim (four-eyes)',r.status===403&&r.json.code==='FOUR_EYES',r.text);
    r=await mod(M1,'POST','/reports/'+c2+'/assign',{staff_code:await staffCode(M2.id)});t('escalator cannot be assigned it either',r.status===403,r.text);
    r=await mod(M1,'POST','/reports/'+c2+'/claim');t('different moderator takes the escalation',r.status===200);
    const M4=await invite(F,'super_admin',null,'m4@example.test');await pool.query(`UPDATE howdi_staff_grants SET revoked_at=NOW() WHERE staff_id=$1 AND action='moderation.assign'`,[M4.id]);
    r=await mod(M4,'POST','/reports/'+c2+'/release',{});t('non-assignee non-supervisor cannot release',r.status===403);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_moderation_decide() RETURNS trigger AS $$ BEGIN IF NEW.action='MODERATION_DECIDE' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_moderation_decide_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_moderation_decide()`);
    const decideEventsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q2])).rows[0].n);
    r=await mod(M1,'POST','/reports/'+c2+'/decide',{outcome:'dismiss',note:'No violation found on review.'});
    const decideStateAfter=(await pool.query(`SELECT status,outcome FROM howdi_connect_trust_moderation_queue WHERE id=$1`,[q2])).rows[0];
    const decideEventsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q2])).rows[0].n);
    t('Q-004 R2-D: failed moderation-decision audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed moderation-decision audit rolls back outcome and event',decideStateAfter.status==='IN_REVIEW'&&decideStateAfter.outcome===null&&decideEventsAfter===decideEventsBefore,[decideStateAfter,decideEventsBefore,decideEventsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_moderation_decide_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_moderation_decide()`);
    r=await mod(M1,'POST','/reports/'+c2+'/decide',{outcome:'dismiss',note:'No violation found on review.'});t('second moderator decides',r.status===200&&r.json.report.outcome==='dismiss');
    // revocation takes effect immediately
    const M3=await invite(F,'super_admin',null,'m3@example.test');const q3=await mkR(R2,'UNSAFE',0);
    r=await mod(M3,'POST','/reports/MOD-'+q3+'/claim');t('M3 claims',r.status===200);
    await pool.query(`UPDATE howdi_staff_grants SET revoked_at=NOW() WHERE staff_id=$1 AND action='moderation.manage'`,[M3.id]);
    r=await mod(M3,'POST','/reports/MOD-'+q3+'/decide',{outcome:'dismiss'});t('revoked grant stops decisions immediately',r.status===403,r.status);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_moderation_release() RETURNS trigger AS $$ BEGIN IF NEW.action='MODERATION_RELEASE' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_moderation_release_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_moderation_release()`);
    const releaseEventsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q3])).rows[0].n);
    r=await mod(F,'POST','/reports/MOD-'+q3+'/release',{note:'Audit rollback probe'});
    const releaseStateAfter=(await pool.query(`SELECT status FROM howdi_connect_trust_moderation_queue WHERE id=$1`,[q3])).rows[0].status;
    const releaseEventsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_moderation_events WHERE report_id=$1`,[q3])).rows[0].n);
    t('Q-004 R2-D: failed moderation-release audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed moderation-release audit rolls back state and event',releaseStateAfter==='IN_REVIEW'&&releaseEventsAfter===releaseEventsBefore,[releaseStateAfter,releaseEventsBefore,releaseEventsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_moderation_release_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_moderation_release()`);
    r=await mod(F,'POST','/reports/MOD-'+q3+'/release',{note:'taking back'});t('founder (supervisor) can release',r.status===200&&r.json.report.status==='OPEN',r.text);
    // audit
    const au=(await pool.query(`SELECT action, COUNT(*)::int c FROM howdi_admin_security_audit WHERE action LIKE 'MODERATION_%' GROUP BY action`)).rows;t('security audit rows written',au.length>=4,au);
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`admin-moderation-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
