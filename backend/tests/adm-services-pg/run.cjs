#!/usr/bin/env node
// ADM-SEC-002 Batch 5: Boost / Campaigns / Subscriptions / SmartView admin services + sole-founder recovery.
//   SERVICES_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/adm-authz-pg/run.cjs
// Real server.js + real SQL. MFA itself is covered by adm-staff-pg; here staff sessions are minted directly with mfa_verified_at set.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.SERVICES_PG_URL;if(!base0){console.error('SERVICES_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_services_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const AU='svc-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex');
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
    r=await api('GET','/api/admin/staff',{tok:sh});t('shared session may still list staff while bootstrapping',r.status===200,r.status);
    r=await api('POST','/api/admin/authz/check',{tok:sh,body:{action:'orders.read'}});t('shared session holds no business permission',r.json&&r.json.allowed===false&&r.json.reason==='SHARED_IDENTITY_NOT_AUTHORISED',r.text);
    const invite=async(by,role,org,email)=>{const r=await api('POST','/api/admin/staff',{tok:by.tok,body:{email,display_name:role+org,role,organization_id:org,grants:(TEMPLATES[role].actions||[]).filter((a)=>!CATALOG[a].money&&!(org!=null&&CATALOG[a].global_only)&&(role!=='super_admin'||a!=='safety.manage')).map((action)=>({action,organization_id:TEMPLATES[role].global?null:org}))}});if(r.status!==201)return {r};const id=Number(r.json.staff.id);await pool.query(`UPDATE howdi_staff SET status='active' WHERE id=$1`,[id]);const s=await session(id);return {id,tok:s.tok,sid:s.id,r};};

    const SA=await invite(F,'super_admin',undefined,'sa@example.test'),F2r=await api('POST','/api/admin/staff',{tok:F.tok,body:{email:'f2@example.test',display_name:'Founder Two',role:'founder',grants:[{action:'staff.read',organization_id:null},{action:'staff.invite',organization_id:null},{action:'staff.grant',organization_id:null},{action:'subscriptions.change.approve',organization_id:null}]}});
    const F2id=Number(F2r.json.staff.id);await pool.query(`UPDATE howdi_staff SET status='active' WHERE id=$1`,[F2id]);const F2s=await session(F2id);const F2={tok:F2s.tok,id:F2id,sid:F2s.id};
    const OPS7=await invite(F,'operations',7,'o7@example.test'),RO=await invite(F,'support',7,'ro@example.test');
    // RO: a single GLOBAL read grant per area (to prove read vs write separation)
    for(const a of ['boost.read','subscriptions.read','safety.read'])await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE)`,[RO.id,a]);
    const code=(r)=>r.json&&r.json.code;
    for(const p of ['/api/admin/boosts','/api/admin/subscriptions','/api/admin/smartview']){let r=await api('GET',p);t(p+': no session 401',r.status===401,r.status);r=await api('GET',p,{tok:sh});t(p+': shared session refused (staff only)',r.status===403&&code(r)==='SHARED_IDENTITY_NOT_AUTHORISED',[r.status,code(r)]);r=await api('GET',p,{tok:OPS7.tok});t(p+': org-scoped role has no platform access',r.status===403,r.status);r=await api('GET',p,{tok:F.tok});t(p+': founder reads',r.status===200,[r.status,r.text.slice(0,80)]);r=await api('GET',p,{tok:RO.tok});t(p+': read-only holder reads',r.status===200,r.status);}
    // ================= Boost approvals + campaign lifecycle
    const mk=async(name,flags=[],type='Post')=>(await pool.query(`INSERT INTO howdi_boost_requests(name,owner_label,boost_type,flags,creative) VALUES($1,'Lakshmi',$2,$3,'{"kicker":"SPONSORED"}'::jsonb) RETURNING code`,[name,type,flags])).rows[0].code;
    const B1=await mk('Winter blankets'),B2=await mk('Admissions open',['Minors'],'Profile'),B3=await mk('Hiring designers'),B4=await mk('Teaser',[],'Vibe'),B5=await mk('Tractor on rent',[],'Store');
    r=await api('GET','/api/admin/boosts',{tok:F.tok});t('boost queue lists pending requests with flag counts, no price',r.json.items.length===5&&r.json.counts.pending===5&&r.json.counts.flagged===1&&r.json.items.every((x)=>x.budget==='[PRICE TBD]'),r.text.slice(0,200));
    r=await api('POST',`/api/admin/boosts/${B1}/decide`,{tok:RO.tok,body:{decision:'approve'}});t('read-only holder cannot decide',r.status===403,r.status);
    r=await api('POST',`/api/admin/boosts/${B1}/decide`,{tok:F.tok,body:{decision:'approve',decided_by:'EVIL',actor:'EVIL'}});t('approve unflagged without a reason → approved',r.status===200&&r.json.item.status==='approved',r.text.slice(0,120));
    const row=(await pool.query(`SELECT decided_by FROM howdi_boost_requests WHERE code=$1`,[B1])).rows[0];t('decision attributed to the individual, client actor ignored',new RegExp('^staff:STF-[0-9A-F]{8}#[0-9a-f]{8}$').test(row.decided_by),row);
    r=await api('POST',`/api/admin/boosts/${B2}/decide`,{tok:F.tok,body:{decision:'approve'}});t('flagged (Minors) creative needs a recorded reason to approve',r.status===400&&code(r)==='REASON_REQUIRED',r.text.slice(0,100));
    r=await api('POST',`/api/admin/boosts/${B2}/decide`,{tok:F.tok,body:{decision:'approve',reason:'Checked school registration and wording'}});t('flagged creative approved with reason',r.status===200,r.status);
    r=await api('POST',`/api/admin/boosts/${B3}/decide`,{tok:F.tok,body:{decision:'request_changes'}});t('request changes needs a reason',r.status===400,r.status);
    r=await api('POST',`/api/admin/boosts/${B3}/decide`,{tok:F.tok,body:{decision:'request_changes',reason:'Remove salary claim'}});t('changes requested',r.json.item.status==='changes_requested');
    r=await api('POST',`/api/admin/boosts/${B4}/decide`,{tok:F.tok,body:{decision:'reject',reason:'Copyrighted footage'}});t('rejected with reason',r.json.item.status==='rejected');
    r=await api('POST',`/api/admin/boosts/${B4}/decide`,{tok:F.tok,body:{decision:'approve'}});t('a decided request cannot be decided again (409)',r.status===409,r.status);
    r=await api('POST',`/api/admin/boosts/${B1}/decide`,{tok:F.tok,body:{decision:'maybe'}});t('invalid decision → 400',r.status===400,r.status);
    r=await api('GET','/api/admin/boosts/BST-999999',{tok:F.tok});t('unknown request → 404',r.status===404,r.status);
    r=await api('GET','/api/admin/boosts?view=campaigns',{tok:F.tok});t('campaign view lists the two approved',r.json.items.length===2&&r.json.items.every((x)=>x.status==='approved'),r.text.slice(0,120));
    r=await api('POST',`/api/admin/boosts/${B5}/state`,{tok:F.tok,body:{action:'pause',reason:'testing pause'}});t('cannot pause a request that is not live (409)',r.status===409,r.status);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_boost_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='BOOST_APPROVE' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_boost_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_boost_audit()`);
    const b5EventsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_boost_events WHERE code=$1`,[B5])).rows[0].n);
    r=await api('POST',`/api/admin/boosts/${B5}/decide`,{tok:F.tok,body:{decision:'approve'}});
    const b5After=(await pool.query(`SELECT status FROM howdi_boost_requests WHERE code=$1`,[B5])).rows[0].status;
    const b5EventsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_boost_events WHERE code=$1`,[B5])).rows[0].n);
    t('Q-004 R2-D: failed Boost audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed Boost audit rolls back status and operational event',b5After==='pending'&&b5EventsAfter===b5EventsBefore,[b5After,b5EventsBefore,b5EventsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_boost_audit_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_boost_audit()`);
    r=await api('POST',`/api/admin/boosts/${B1}/state`,{tok:F.tok,body:{action:'pause'}});t('pause needs a reason',r.status===400,r.status);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_boost_pause_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='BOOST_PAUSE' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_boost_pause_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_boost_pause_audit()`);
    const b1EventsBeforePause=Number((await pool.query(`SELECT count(*)::int n FROM howdi_boost_events WHERE code=$1`,[B1])).rows[0].n);
    r=await api('POST',`/api/admin/boosts/${B1}/state`,{tok:F.tok,body:{action:'pause',reason:'Q004 audit rollback pause'}});
    const b1AfterFailedPause=(await pool.query(`SELECT status FROM howdi_boost_requests WHERE code=$1`,[B1])).rows[0].status;
    const b1EventsAfterPause=Number((await pool.query(`SELECT count(*)::int n FROM howdi_boost_events WHERE code=$1`,[B1])).rows[0].n);
    t('Q-004 R2-D: failed Boost pause audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed Boost pause audit rolls back status and operational event',b1AfterFailedPause==='approved'&&b1EventsAfterPause===b1EventsBeforePause,[b1AfterFailedPause,b1EventsBeforePause,b1EventsAfterPause]);
    await pool.query(`DROP TRIGGER q004_fail_boost_pause_audit_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_boost_pause_audit()`);
    r=await api('POST',`/api/admin/boosts/${B1}/state`,{tok:F.tok,body:{action:'pause',reason:'Owner asked to pause'}});t('pause',r.json.item.status==='paused');
    r=await api('POST',`/api/admin/boosts/${B1}/state`,{tok:F.tok,body:{action:'resume'}});t('resume',r.json.item.status==='approved');
    r=await api('POST',`/api/admin/boosts/${B1}/state`,{tok:RO.tok,body:{action:'stop',reason:'nope nope'}});t('read-only cannot change lifecycle',r.status===403,r.status);
    r=await api('POST',`/api/admin/boosts/${B1}/state`,{tok:F.tok,body:{action:'stop',reason:'Listing expired'}});t('stop works and any refund is explicitly NOT processed',r.status===200&&r.json.item.status==='stopped'&&r.json.refund.state==='MONEY_DISABLED',r.text.slice(0,160));
    r=await api('POST',`/api/admin/boosts/${B1}/state`,{tok:F.tok,body:{action:'resume'}});t('stopped is final',r.status===409,r.status);
    r=await api('GET',`/api/admin/boosts/${B1}/events`,{tok:F.tok});t('lifecycle events recorded',r.json.events.map((e)=>e.action).join(',')==='approve,pause,resume,stop',r.text.slice(0,200));
    r=await api('POST',`/api/admin/boosts/${B1}/refund`,{tok:F.tok,body:{}});t('boost refund path is MONEY_DISABLED even for a founder',r.status===403&&code(r)==='MONEY_DISABLED',[r.status,code(r)]);
    // ================= Subscriptions
    r=await api('GET','/api/admin/subscriptions',{tok:F.tok});t('subscriptions: 6 plans, 7 features, labels without invented prices',r.json.plans.length===6&&r.json.matrix.length===7&&!/₹\s?[1-9]/.test(JSON.stringify(r.json.plans))&&r.json.invoices.state==='HOLD'&&r.json.subscribers.tracked===false,r.text.slice(0,160));
    t('Learn & Earn row is locked (2) for every plan',r.json.matrix[0].cells.every((v)=>v===2));
    const prop=(by,b)=>api('POST','/api/admin/subscriptions/changes',{tok:by.tok,body:b});
    r=await prop(RO,{plan:'plus',feature:'ad_free',value:0,reason:'testing change'});t('read-only cannot propose',r.status===403,r.status);
    r=await prop(SA,{plan:'plus',feature:'learn_earn',value:0,reason:'try to unlock'});t('locked feature cannot be changed',r.status===409&&code(r)==='LOCKED',[r.status,code(r)]);
    r=await prop(SA,{plan:'plus',feature:'ad_free',value:1,reason:'already on'});t('no-op change refused',r.status===409,r.status);
    r=await prop(SA,{plan:'plus',feature:'ad_free',value:0,reason:'x'});t('reason required',r.status===400,r.status);
    r=await prop(SA,{plan:'nope',feature:'ad_free',value:0,reason:'testing change'});t('unknown plan 404',r.status===404,r.status);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_subscription_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='SUBSCRIPTION_CHANGE_PROPOSED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_subscription_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_subscription_audit()`);
    const proposalsBefore=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_approvals WHERE action='subscriptions.change.initiate'`)).rows[0].n);
    r=await prop(SA,{plan:'pro',feature:'team_seats',value:1,reason:'Q004 audit rollback proposal'});
    const proposalsAfter=Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_approvals WHERE action='subscriptions.change.initiate'`)).rows[0].n);
    t('Q-004 R2-D: failed subscription-proposal audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed subscription-proposal audit rolls back approval insert',proposalsAfter===proposalsBefore,[proposalsBefore,proposalsAfter]);
    await pool.query(`DROP TRIGGER q004_fail_subscription_audit_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_subscription_audit()`);
    r=await prop(SA,{plan:'plus',feature:'ad_free',value:0,reason:'Move ad-free to Creator only'});t('super_admin proposes a change (201)',r.status===201,r.text.slice(0,120));const A1=r.json.approval_id;
    r=await api('POST',`/api/admin/subscriptions/changes/${A1}/apply`,{tok:SA.tok,body:{}});t('cannot apply before approval',r.status===409&&code(r)==='NOT_APPROVED',[r.status,code(r)]);
    r=await api('POST',`/api/admin/authz/approvals/${A1}/approve`,{tok:SA.tok,body:{}});t('maker cannot approve own change',r.status===403,r.status);
    r=await api('POST',`/api/admin/authz/approvals/${A1}/approve`,{tok:OPS7.tok,body:{}});t('non-founder cannot approve',r.status===403,r.status);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_approval_decision_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='APPROVAL_APPROVED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_approval_decision_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_approval_decision_audit()`);
    r=await api('POST',`/api/admin/authz/approvals/${A1}/approve`,{tok:F.tok,body:{}});
    const a1AfterFailedDecision=(await pool.query(`SELECT status FROM howdi_admin_approvals WHERE id=$1`,[A1])).rows[0].status;
    t('Q-004 R2-D: failed approval-decision audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed approval-decision audit leaves approval pending',a1AfterFailedDecision==='pending',a1AfterFailedDecision);
    await pool.query(`DROP TRIGGER q004_fail_approval_decision_audit_trg ON howdi_staff_audit`); await pool.query(`DROP FUNCTION q004_fail_approval_decision_audit()`);
    r=await api('POST',`/api/admin/authz/approvals/${A1}/approve`,{tok:F.tok,body:{}});t('founder approves',r.status===200,[r.status,r.text.slice(0,100)]);
    r=await api('POST',`/api/admin/subscriptions/changes/${A1}/apply`,{tok:SA.tok,body:{}});t('approved change applies',r.status===200&&r.json.applied.value===0,r.text.slice(0,120));
    r=await api('GET','/api/admin/subscriptions',{tok:F.tok});t('matrix reflects the applied change',r.json.matrix.find((x)=>x.feature==='ad_free').cells[1]===0);
    r=await api('POST',`/api/admin/subscriptions/changes/${A1}/apply`,{tok:SA.tok,body:{}});t('applying twice refused',r.status===409,r.status);
    r=await prop(F,{plan:'creator',feature:'ad_free',value:0,reason:'Founder proposes'});const A2=r.json.approval_id;
    r=await prop(SA,{plan:'creator',feature:'ad_free',value:0,reason:'Same cell, other maker'});const A3=r.json.approval_id;
    await api('POST',`/api/admin/authz/approvals/${A2}/approve`,{tok:F2.tok,body:{}});await api('POST',`/api/admin/authz/approvals/${A3}/approve`,{tok:F2.tok,body:{}});
    r=await api('POST',`/api/admin/subscriptions/changes/${A2}/apply`,{tok:F.tok,body:{}});t('second founder approved the founder\'s proposal, applied',r.status===200,r.status);
    r=await api('POST',`/api/admin/subscriptions/changes/${A3}/apply`,{tok:SA.tok,body:{}});t('stale proposal (cell already changed) refused',r.status===409&&code(r)==='STALE',[r.status,code(r)]);
    r=await prop(SA,{plan:'biz',feature:'team_seats',value:0,reason:'Q004 audit rollback apply'});const A5=r.json.approval_id;
    await api('POST',`/api/admin/authz/approvals/${A5}/approve`,{tok:F.tok,body:{}});
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_subscription_apply_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='SUBSCRIPTION_CHANGE_APPLIED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_subscription_apply_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_subscription_apply_audit()`);
    const bizSeatsBefore=(await pool.query(`SELECT value FROM howdi_sub_matrix WHERE plan='biz' AND feature='team_seats'`)).rows[0].value;
    r=await api('POST',`/api/admin/subscriptions/changes/${A5}/apply`,{tok:SA.tok,body:{}});
    const bizSeatsAfter=(await pool.query(`SELECT value FROM howdi_sub_matrix WHERE plan='biz' AND feature='team_seats'`)).rows[0].value;
    const appliedA5=Number((await pool.query(`SELECT count(*)::int n FROM howdi_sub_applied WHERE approval_id=$1`,[A5])).rows[0].n);
    t('Q-004 R2-D: failed subscription-apply audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed subscription-apply audit rolls back matrix and applied row',bizSeatsAfter===bizSeatsBefore&&appliedA5===0,[bizSeatsBefore,bizSeatsAfter,appliedA5]);
    await pool.query(`DROP TRIGGER q004_fail_subscription_apply_audit_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_subscription_apply_audit()`);
    const ap=(await pool.query(`SELECT applied_by FROM howdi_sub_applied WHERE approval_id=$1`,[A1])).rows[0];t('applied_by is the individual',/^staff:STF-/.test(ap.applied_by),ap);
    r=await prop(SA,{plan:'pro',feature:'team_seats',value:1,reason:'Expiry test change'});const A4=r.json.approval_id;await api('POST',`/api/admin/authz/approvals/${A4}/approve`,{tok:F.tok,body:{}});
    await pool.query(`UPDATE howdi_admin_approvals SET decided_at=NOW()-INTERVAL '25 hours' WHERE id=$1`,[A4]);
    r=await api('POST',`/api/admin/subscriptions/changes/${A4}/apply`,{tok:SA.tok,body:{}});t('an approval older than 24h cannot be applied',r.status===409&&code(r)==='APPROVAL_EXPIRED',[r.status,code(r)]);
    r=await prop(SA,{plan:'biz',feature:'store_domain',value:0,reason:'Q004 expiry audit rollback'});const A6=r.json.approval_id;
    await pool.query(`UPDATE howdi_admin_approvals SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1`,[A6]);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_approval_expiry_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='APPROVAL_EXPIRED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_approval_expiry_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_approval_expiry_audit()`);
    r=await api('POST',`/api/admin/authz/approvals/${A6}/approve`,{tok:F.tok,body:{}});
    const a6AfterFailedExpiry=(await pool.query(`SELECT status FROM howdi_admin_approvals WHERE id=$1`,[A6])).rows[0].status;
    t('Q-004 R2-D: failed expiry-audit insert returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed expiry audit rolls approval status back to pending',a6AfterFailedExpiry==='pending',a6AfterFailedExpiry);
    await pool.query(`DROP TRIGGER q004_fail_approval_expiry_audit_trg ON howdi_staff_audit`); await pool.query(`DROP FUNCTION q004_fail_approval_expiry_audit()`);
    await api('POST',`/api/admin/authz/approvals/${A6}/cancel`,{tok:SA.tok,body:{}});
    r=await api('POST','/api/admin/subscriptions/invoices',{tok:F.tok,body:{}});t('no invoice/charge route exists (not routed or refused)',r.status===403||r.status===404,r.status);
    // ================= SmartView safety
    const test=(url,tok=F.tok)=>api('POST','/api/admin/smartview/test',{tok,body:{url}});
    r=await test('http://192.168.1.5/admin');t('private-network address blocked',r.json.blocked===true&&/private/i.test(r.json.verdict),r.text.slice(0,140));
    r=await test('https://howdii-pay.in/verify');t('lookalike of howdi blocked',r.json.blocked===true&&/lookalike/i.test(r.json.verdict),r.text.slice(0,140));
    r=await test('https://howdi.in/help');t('official domain passes',r.json.blocked===false,r.text.slice(0,100));
    r=await test('https://example.org/');t('unrelated domain passes',r.json.blocked===false);
    r=await test('not a url !!');t('invalid input → 400',r.status===400,r.status);
    r=await test('javascript:alert(1)');t('non-http scheme refused',r.status===400,r.status);
    r=await api('POST','/api/admin/smartview/blocklist',{tok:RO.tok,body:{domain:'bad.example',reason:'phish'}});t('read-only cannot edit block list',r.status===403,r.status);
    r=await api('POST','/api/admin/smartview/blocklist',{tok:F.tok,body:{domain:'howdi.in',reason:'oops'}});t('cannot block an official HOWDI domain',r.status===400,r.status);
    r=await api('POST','/api/admin/smartview/blocklist',{tok:F.tok,body:{domain:'not a domain',reason:'oops'}});t('invalid domain refused',r.status===400,r.status);
    r=await api('POST','/api/admin/smartview/blocklist',{tok:F.tok,body:{domain:'https://free-recharge-offer.xyz/x',kind:'Phishing',reason:'Phishing page'}});t('domain added (normalised)',r.status===201&&r.json.domain==='free-recharge-offer.xyz',r.text.slice(0,100));
    r=await test('https://sub.free-recharge-offer.xyz/pay');t('block list covers subdomains',r.json.blocked===true&&/block list/.test(r.json.verdict),r.text.slice(0,120));
    r=await api('POST','/api/admin/smartview/blocklist/free-recharge-offer.xyz/unblock',{tok:F.tok,body:{}});t('unblock needs a reason',r.status===400,r.status);
    r=await api('POST','/api/admin/smartview/blocklist/free-recharge-offer.xyz/unblock',{tok:F.tok,body:{reason:'False positive, verified'}});t('unblock with reason',r.status===200,r.status);
    r=await test('https://free-recharge-offer.xyz/');t('unblocked domain passes again',r.json.blocked===false);
    r=await api('PUT','/api/admin/smartview/rules/lookalike',{tok:RO.tok,body:{on:false}});t('read-only cannot change rules',r.status===403,r.status);
    r=await api('PUT','/api/admin/smartview/rules/lookalike',{tok:F.tok,body:{on:'no'}});t('rule value must be boolean',r.status===400,r.status);
    r=await api('PUT','/api/admin/smartview/rules/lookalike',{tok:F.tok,body:{on:false}});r=await test('https://howdii-pay.in/verify');t('turning the rule off changes the verdict',r.json.blocked===false);
    await api('PUT','/api/admin/smartview/rules/lookalike',{tok:F.tok,body:{on:true}});
    // Q-004-C1: security-audit failure must roll back SmartView policy mutation.
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_services_audit() RETURNS trigger AS $$
      BEGIN IF NEW.action='SMARTVIEW_RULE_SET' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END
    $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_services_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_services_audit()`);
    const privateBefore=(await pool.query(`SELECT on_ FROM howdi_sv_rules WHERE key='private'`)).rows[0].on_;
    r=await api('PUT','/api/admin/smartview/rules/private',{tok:F.tok,body:{on:false}});
    const privateAfter=(await pool.query(`SELECT on_ FROM howdi_sv_rules WHERE key='private'`)).rows[0].on_;
    t('Q-004 C1: failed SmartView audit returns server error',r.status>=500&&r.status<600,[r.status,r.text.slice(0,120)]);
    t('Q-004 C1: failed SmartView audit rolls back policy change',privateAfter===privateBefore,[privateBefore,privateAfter]);
    await pool.query(`DROP TRIGGER q004_fail_services_audit_trg ON howdi_admin_security_audit`);
    await pool.query(`DROP FUNCTION q004_fail_services_audit()`);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_download_policy_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='SMARTVIEW_DOWNLOAD_POLICY' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_download_policy_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_download_policy_audit()`);
    const downloadPolicyBefore=(await pool.query(`SELECT value FROM howdi_sv_settings WHERE key='downloads'`)).rows[0].value;
    r=await api('PUT','/api/admin/smartview/settings/downloads',{tok:F.tok,body:{value:'Block'}});
    const downloadPolicyAfter=(await pool.query(`SELECT value FROM howdi_sv_settings WHERE key='downloads'`)).rows[0].value;
    t('Q-004 R2-D: failed SmartView setting audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_admin_security_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed SmartView setting audit rolls back policy value',downloadPolicyAfter===downloadPolicyBefore,[downloadPolicyBefore,downloadPolicyAfter]);
    await pool.query(`DROP TRIGGER q004_fail_download_policy_audit_trg ON howdi_admin_security_audit`); await pool.query(`DROP FUNCTION q004_fail_download_policy_audit()`);
    r=await api('PUT','/api/admin/smartview/rules/other',{tok:F.tok,body:{on:true}});t('unknown rule is not routed',r.status===404||r.status===400||r.status===403,r.status);
    r=await api('PUT','/api/admin/smartview/settings/downloads',{tok:F.tok,body:{value:'Run it'}});t('download policy must be one of the options',r.status===400,r.status);
    r=await api('PUT','/api/admin/smartview/settings/downloads',{tok:F.tok,body:{value:'Block'}});t('download policy set',r.status===200,r.status);
    const rp=(await pool.query(`INSERT INTO howdi_sv_reports(domain,quote,reporter_label) VALUES('jobs-warangal-now.site','Asks for fee to apply','Ravi'),('telangana-mandi-rates.in','Page looks broken','Venkatesh') RETURNING code`)).rows.map((x)=>x.code);
    const pr=(await pool.query(`INSERT INTO howdi_sv_prompt_reviews(text) VALUES('Summary prompt v3 may over-promise') RETURNING code`)).rows[0].code;
    r=await api('POST',`/api/admin/smartview/reports/${rp[0]}/resolve`,{tok:F.tok,body:{action:'block'}});t('report resolved by blocking → on the block list',r.status===200&&(await test('https://jobs-warangal-now.site/')).json.blocked===true);
    r=await api('POST',`/api/admin/smartview/reports/${rp[1]}/resolve`,{tok:F.tok,body:{action:'dismiss'}});t('report dismissed',r.status===200);
    r=await api('POST',`/api/admin/smartview/reports/${rp[1]}/resolve`,{tok:F.tok,body:{action:'dismiss'}});t('already-resolved report refused',r.status===409,r.status);
    r=await api('POST',`/api/admin/smartview/prompts/${pr}/review`,{tok:F.tok,body:{note:'Reworded'}});t('prompt review recorded',r.status===200);
    r=await api('GET','/api/admin/smartview',{tok:F.tok});t('overview: live=false, rules, options, blocked, no open reports left',r.json.live===false&&r.json.rules.length===2&&r.json.downloads.options.length===3&&r.json.blocked.length>=1&&r.json.reports.length===0&&r.json.prompts[0].status==='Reviewed',r.text.slice(0,160));
    // ================= sole-founder recovery (infrastructure CLI + time lock)
    const rec=require('../../scripts/founder-recovery.cjs');const Fcode=(await pool.query(`SELECT staff_code FROM howdi_staff WHERE id=$1`,[F.id_staff])).rows[0].staff_code;
    let q=await rec.request(pool,{staffCode:Fcode,kind:'mfa_reset',operator:'Ops Lead',reason:'Lost phone and recovery codes'});t('refused while another founder is active (use the normal reset)',q.ok===false&&q.code==='OTHER_FOUNDER_EXISTS',q);
    await pool.query(`UPDATE howdi_staff SET status='revoked' WHERE id=$1`,[F2id]);
    q=await rec.request(pool,{staffCode:'STF-00000000',kind:'mfa_reset',operator:'Ops Lead',reason:'Lost phone and recovery codes'});t('unknown staff code refused',q.ok===false);
    q=await rec.request(pool,{staffCode:(await pool.query(`SELECT staff_code FROM howdi_staff WHERE id=$1`,[SA.id])).rows[0].staff_code,kind:'mfa_reset',operator:'Ops Lead',reason:'Lost phone and recovery codes'});t('only a founder is recoverable this way',q.ok===false&&q.code==='NOT_A_RECOVERABLE_FOUNDER',q);
    q=await rec.request(pool,{staffCode:Fcode,kind:'mfa_reset',operator:'Ops Lead',reason:'short'});t('a real reason is required',q.ok===false&&q.code==='REASON_REQUIRED',q);
    q=await rec.request(pool,{staffCode:Fcode,kind:'mfa_reset',operator:'',reason:'Lost phone and recovery codes'});t('an operator name is required',q.ok===false,q);
    q=await rec.request(pool,{staffCode:Fcode,kind:'mfa_reset',operator:'Ops Lead',reason:'Lost phone and recovery codes'});t('sole founder: request accepted, 24h lock',q.ok===true&&new Date(q.executes_after).getTime()>Date.now()+23*3600e3,q);const Q1=q.id;
    r=await api('GET','/api/admin/staff/recovery-requests',{tok:F.tok});t('an active founder can see the pending request',r.status===200&&r.json.requests[0].status==='pending'&&r.json.requests[0].operator==='Ops Lead',r.text.slice(0,160));
    r=await api('GET','/api/admin/staff/recovery-requests',{tok:SA.tok});t('super_admin cannot see recovery requests',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/recovery-requests/${Q1}/cancel`,{tok:SA.tok,body:{}});t('super_admin cannot cancel',r.status===403,r.status);
    let x=await rec.execute(pool,{id:Q1,operator:'Ops Lead'});t('execute is refused during the time lock',x.ok===false&&x.code==='TIME_LOCK',x);
    q=await rec.request(pool,{staffCode:Fcode,kind:'reissue_invite',operator:'Ops Lead',reason:'Second try, should be refused'});t('only one pending request at a time',q.ok===false&&q.code==='ALREADY_PENDING',q);
    await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_founder_recovery_cancel_audit() RETURNS trigger AS $$ BEGIN IF NEW.action='FOUNDER_RECOVERY_CANCELLED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await pool.query(`CREATE TRIGGER q004_fail_founder_recovery_cancel_audit_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_founder_recovery_cancel_audit()`);
    r=await api('POST',`/api/admin/staff/recovery-requests/${Q1}/cancel`,{tok:F.tok,body:{}});
    const recoveryRequestAfterFailure=(await pool.query(`SELECT status FROM howdi_staff_recovery_requests WHERE id=$1`,[Q1])).rows[0].status;
    t('Q-004 R2-D: failed founder-recovery cancellation audit returns generic server error',r.status>=500&&r.status<600&&!/forced Q-004|howdi_staff_audit|SQLSTATE/i.test(r.text),[r.status,r.text.slice(0,120)]);
    t('Q-004 R2-D: failed founder-recovery cancellation audit leaves request pending',recoveryRequestAfterFailure==='pending',recoveryRequestAfterFailure);
    await pool.query(`DROP TRIGGER q004_fail_founder_recovery_cancel_audit_trg ON howdi_staff_audit`); await pool.query(`DROP FUNCTION q004_fail_founder_recovery_cancel_audit()`);
    r=await api('POST',`/api/admin/staff/recovery-requests/${Q1}/cancel`,{tok:F.tok,body:{}});t('the founder cancels it',r.status===200,r.status);
    x=await rec.execute(pool,{id:Q1,operator:'Ops Lead'});t('a cancelled request cannot be executed',x.ok===false&&x.code==='NOT_PENDING',x);
    // signing in during the lock voids the request
    q=await rec.request(pool,{staffCode:Fcode,kind:'mfa_reset',operator:'Ops Lead',reason:'Lost phone, will retry'});await pool.query(`UPDATE howdi_staff_recovery_requests SET executes_after=NOW()-INTERVAL '1 minute',requested_at=NOW()-INTERVAL '2 hours' WHERE id=$1`,[q.id]);await session(F.id_staff);
    x=await rec.execute(pool,{id:q.id,operator:'Ops Lead'});t('founder activity during the lock voids the request',x.ok===false&&x.code==='TARGET_ACTIVE',x);
    // real execution (mfa_reset): MFA wiped, sessions revoked, password untouched, no session issued
    await pool.query(`UPDATE howdi_staff SET mfa_secret_enc='x',mfa_enrolled_at=NOW(),password_hash='scrypt$keep' WHERE id=$1`,[F.id_staff]);
    q=await rec.request(pool,{staffCode:Fcode,kind:'mfa_reset',operator:'Ops Lead',reason:'Lost phone and recovery codes'});await pool.query(`UPDATE howdi_staff_recovery_requests SET executes_after=NOW()-INTERVAL '1 minute',requested_at=NOW()-INTERVAL '2 days' WHERE id=$1`,[q.id]);
    await pool.query(`UPDATE howdi_admin_sessions SET created_at=NOW()-INTERVAL '3 days' WHERE staff_id=$1`,[F.id_staff]);
    x=await rec.execute(pool,{id:q.id,operator:'Ops Lead'});t('execution after the lock wipes MFA and revokes sessions',x.ok===true&&x.kind==='mfa_reset'&&x.sessions_revoked>=1&&x.activation_token===null,x);
    const fs2=(await pool.query(`SELECT mfa_enrolled_at,mfa_secret_enc,password_hash,status FROM howdi_staff WHERE id=$1`,[F.id_staff])).rows[0];t('password untouched, MFA gone, still active (no bypass)',fs2.password_hash==='scrypt$keep'&&fs2.mfa_secret_enc===null&&fs2.mfa_enrolled_at===null&&fs2.status==='active',fs2);
    r=await api('GET','/api/admin/staff/me',{tok:F.tok});t('the old session no longer works',r.status===401,r.status);
    // password also lost: reissue invite
    q=await rec.request(pool,{staffCode:Fcode,kind:'reissue_invite',operator:'Ops Lead',reason:'Lost password and phone'});await pool.query(`UPDATE howdi_staff_recovery_requests SET executes_after=NOW()-INTERVAL '1 minute',requested_at=NOW()-INTERVAL '2 days' WHERE id=$1`,[q.id]);
    x=await rec.execute(pool,{id:q.id,operator:'Ops Lead'});t('reissue: one activation token returned',x.ok===true&&/^inv-[0-9a-f]{48}$/.test(x.activation_token),{ok:x.ok,kind:x.kind});
    const st2=(await pool.query(`SELECT status,password_hash,invite_token_hash FROM howdi_staff WHERE id=$1`,[F.id_staff])).rows[0];t('password cleared, invite stored only as a hash',st2.status==='invited'&&st2.password_hash===null&&st2.invite_token_hash.length===64&&st2.invite_token_hash!==x.activation_token);
    r=await api('POST','/api/admin/staff/activate',{body:{token:x.activation_token,password:'Str0ng!Passphrase#9'}});t('the founder re-activates with the new code and a new password',r.status===200,r.status);
    r=await api('POST','/api/admin/staff/login',{body:{email:'founder-x@example.test',password:'x'}});
    const em=(await pool.query(`SELECT email FROM howdi_staff WHERE id=$1`,[F.id_staff])).rows[0].email;r=await api('POST','/api/admin/staff/login',{body:{email:em,password:'Str0ng!Passphrase#9'}});t('login still demands MFA enrolment (no session from password alone)',r.json.status==='mfa_required'&&r.json.step==='enroll'&&!r.json.token,r.text.slice(0,100));
    const aud=(await pool.query(`SELECT action,actor_label FROM howdi_staff_audit WHERE action LIKE 'FOUNDER_RECOVERY_%'`)).rows;t('every step is audited under operator:<name>',aud.some((a)=>a.action==='FOUNDER_RECOVERY_REQUESTED')&&aud.some((a)=>a.action==='FOUNDER_RECOVERY_EXECUTED')&&aud.some((a)=>a.action==='FOUNDER_RECOVERY_CANCELLED')&&aud.filter((a)=>a.action!=='FOUNDER_RECOVERY_CANCELLED').every((a)=>/^operator:/.test(a.actor_label)),aud);
    t('no recovery route exists in the API for requesting or executing',(await api('POST','/api/admin/staff/recovery-requests',{tok:sh,body:{}})).status!==200);
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`adm-services-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
