#!/usr/bin/env node
// ADM-SEC-002 Batch 2: default-deny RBAC, organisation isolation, escalation limits, suspended staff, permission changes, maker/checker.
// Legacy one-role database create/drop path is blocked pending migration-backed restricted runtime setup.
// AUTHZ_SETUP_PG_URL must be the approved C4 loopback maintenance URL; this entrypoint validates it then exits fail-closed.
// Real server.js + real SQL. MFA itself is covered by adm-staff-pg; here staff sessions are minted directly with mfa_verified_at set.
require('../c4-pg/legacy-db-runner-gate.cjs').rejectUntilMigrated('AUTHZ', process.env);
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.AUTHZ_PG_URL;if(!base0){console.error('AUTHZ_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_authz_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const AU='authz-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex');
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
    r=await api('GET','/api/admin/staff/me',{tok:sh});t('shared session keeps self identity read',r.status===200&&r.json.identity.type==='shared',[r.status,r.json&&r.json.identity]);
    r=await api('GET','/api/admin/categories',{tok:sh});t('shared session keeps approved category read',r.status!==401&&r.status!==403,r.status);
    r=await api('GET','/api/admin/staff',{tok:sh});t('shared session cannot read staff directory',r.status===403,r.status);
    r=await api('GET','/api/admin/subcategories',{tok:sh});t('shared session cannot read unapproved subcategory route',r.status===403,r.status);
    const sharedStaffCountBefore=Number((await pool.query('SELECT count(*)::int AS n FROM howdi_staff')).rows[0].n);
    r=await api('POST','/api/admin/staff',{tok:sh,body:{email:'shared-invite@example.test',display_name:'Shared Invite',role:'support',grants:[]}});t('shared session cannot invite staff',r.status===403,r.status);
    const sharedStaffCountAfter=Number((await pool.query('SELECT count(*)::int AS n FROM howdi_staff')).rows[0].n);
    t('shared invite denial leaves staff identities unchanged',sharedStaffCountAfter===sharedStaffCountBefore,[sharedStaffCountBefore,sharedStaffCountAfter]);
    r=await api('POST','/api/admin/authz/check',{tok:sh,body:{action:'orders.read'}});t('shared session cannot exercise authorization endpoint',r.status===403,r.status);
    const invite=async(by,role,org,email)=>{const r=await api('POST','/api/admin/staff',{tok:by.tok,body:{email,display_name:role+org,role,organization_id:org,grants:(TEMPLATES[role].actions||[]).filter((a)=>!CATALOG[a].money&&!(org!=null&&CATALOG[a].global_only)).slice(0,40).map((action)=>({action,organization_id:TEMPLATES[role].global?null:org}))}});if(r.status!==201)return {r};const id=Number(r.json.staff.id);await pool.query(`UPDATE howdi_staff SET status='active' WHERE id=$1`,[id]);const s=await session(id);return {id,tok:s.tok,sid:s.id,r};};
    const SA=await invite(F,'super_admin',undefined,'sa@example.test');
    const OPS7=await invite(F,'operations',7,'o7@example.test'),SUP7=await invite(F,'support',7,'s7@example.test'),SUP8=await invite(F,'support',8,'s8@example.test'),FIN7=await invite(F,'finance',7,'f7@example.test'),REV7=await invite(F,'reviewer',7,'r7@example.test'),OPS8=await invite(F,'operations',8,'o8@example.test');
    t('all roles invited by the founder',[SA,OPS7,SUP7,SUP8,FIN7,REV7,OPS8].every((x)=>x.id),[SA,OPS7,SUP7,SUP8,FIN7,REV7,OPS8].map((x)=>x.id?x.r.status:{status:x.r&&x.r.status,text:x.r&&x.r.text}));
    // --- default deny: a brand-new person with no grants can do nothing, whatever the label
    const BLANK=await invite(F,'support',7,'blank@example.test');await pool.query(`UPDATE howdi_staff_grants SET revoked_at=NOW() WHERE staff_id=$1`,[BLANK.id]);
    let denied=0;for(const a of Object.keys(CATALOG))if(!(await check(BLANK,a,7)))denied++;t('role label alone grants nothing: all '+Object.keys(CATALOG).length+' actions denied once grants are gone',denied===Object.keys(CATALOG).length,denied);
    t('unknown action is denied',(await why(F,'made.up.action'))==='UNKNOWN_ACTION');
    r=await api('GET','/api/admin/staff',{tok:BLANK.tok});t('no-grant staff cannot list staff (403)',r.status===403,r.status);
    r=await api('GET','/api/admin/staff');t('no session → 401',r.status===401,r.status);
    // --- templates match the provisional matrix (and money never granted)
    const grantsOf=async(id)=>(await pool.query(`SELECT action,organization_id FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL`,[id])).rows;
    const sg=await grantsOf(SUP7.id);t('support@7 holds exactly its template, all scoped to org 7',sg.length===TEMPLATES.support.actions.length&&sg.every((g)=>Number(g.organization_id)===7),sg);
    const fg=await grantsOf(FIN7.id);t('finance@7 got finance.read but no money action (MONEY_DISABLED)',fg.some((g)=>g.action==='finance.read')&&!fg.some((g)=>CATALOG[g.action].money),fg.map((g)=>g.action));
    t('founder grants are global',(await grantsOf(Fid)).every((g)=>g.organization_id==null));
    // --- organisation isolation
    t('support@7 allowed in org 7',await check(SUP7,'support.case.read',7));
    t('support@7 DENIED in org 8 (cross-tenant)',!(await check(SUP7,'support.case.read',8)));
    t('support@7 DENIED at platform level (null scope)',!(await check(SUP7,'support.case.read',null)));
    t('support@8 allowed in 8, denied in 7',(await check(SUP8,'support.case.read',8))&&!(await check(SUP8,'support.case.read',7)));
    t('super_admin has an explicit global grant: allowed in org 7 and 8',(await check(SA,'orders.read',7))&&(await check(SA,'orders.read',8)));
    t('bad scope values are denied',(await why(SUP7,'orders.read','abc'))==='BAD_SCOPE'||(await why(SUP7,'orders.read',-5))==='BAD_SCOPE');
    t('global-only action cannot be exercised for an organisation',(await why(F,'staff.invite.founder',7))==='GLOBAL_ONLY');
    r=await api('GET','/api/admin/staff',{tok:REV7.tok});t('reviewer@7 sees only org 7 staff',r.status===200&&r.json.staff.length>0&&r.json.staff.every((x)=>x.organization_id==='7'),r.json&&r.json.staff&&r.json.staff.map((x)=>x.organization_id));
    r=await api('GET',`/api/admin/staff/${SUP8.id}/grants`,{tok:REV7.tok});t('reviewer@7 cannot read org-8 staff grants',r.status===403,r.status);
    r=await api('GET',`/api/admin/staff/${SUP7.id}/grants`,{tok:REV7.tok});t('reviewer@7 can read org-7 staff grants',r.status===200,r.status);
    r=await api('POST',`/api/admin/staff/${SUP8.id}/suspend`,{tok:SUP7.tok});t('support@7 cannot suspend anyone',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/${SUP8.id}/suspend`,{tok:OPS7.tok});t('operations@7 cannot suspend org-8 staff (and lacks the action)',r.status===403,r.status);
    // --- privilege escalation
    r=await api('POST','/api/admin/staff',{tok:SA.tok,body:{email:'x@example.test',display_name:'X',role:'founder',grants:[{action:'staff.read',organization_id:null}]}});t('super_admin cannot invite a founder',r.status===403&&r.json.code==='FOUNDER_AUTHORITY_REQUIRED',r.status);
    r=await api('POST','/api/admin/staff',{tok:SUP7.tok,body:{email:'y@example.test',display_name:'Y',role:'support',organization_id:7}});t('support cannot invite',r.status===403,r.status);
    r=await api('POST','/api/admin/staff',{tok:SA.tok,body:{email:'fin2@example.test',display_name:'Fin',role:'finance',organization_id:7,grants:[{action:'finance.read',organization_id:7}],role_override:'founder'}});
    const FIN2=r.json&&r.json.staff?Number(r.json.staff.id):0;
    t('super_admin cannot explicitly confer a permission it does not hold',r.status===403&&r.json.code==='GRANT_ESCALATION_DENIED'&&!FIN2,r.text.slice(0,200));
    t('unauthorized explicit grants do not create a staff identity',!(await pool.query(`SELECT 1 FROM howdi_staff WHERE email='fin2@example.test'`)).rowCount);
    r=await api('POST','/api/admin/staff',{tok:SA.tok,body:{email:'sa2@example.test',display_name:'SA2',role:'super_admin',organization_id:7}});t('platform-level role cannot be tied to an org / org role needs one',r.status===400&&r.json.code==='ORG_NOT_ALLOWED',r.text);
    r=await api('POST','/api/admin/staff',{tok:SA.tok,body:{email:'o@example.test',display_name:'O',role:'operations'}});t('org-scoped role requires an organisation',r.status===400&&r.json.code==='ORG_REQUIRED',r.text);
    r=await api('POST',`/api/admin/staff/${SUP7.id}/grants`,{tok:SA.tok,body:{action:'finance.read',organization_id:7}});t('super_admin cannot grant an action it does not hold',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/${SUP7.id}/grants`,{tok:SA.tok,body:{action:'orders.read',organization_id:null}});t('super_admin cannot issue a GLOBAL grant (needs staff.grant.global)',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/${SA.id}/grants`,{tok:SA.tok,body:{action:'orders.read',organization_id:7}});t('nobody can grant themselves permissions',r.status===409&&r.json.code==='SELF_ACTION',r.text);
    r=await api('POST',`/api/admin/staff/${SUP7.id}/grants`,{tok:F.tok,body:{action:'orders.read',organization_id:null}});t('global grant to an org-scoped role is refused even for a founder',r.status===409&&r.json.code==='GLOBAL_NOT_FOR_ROLE',r.text);
    r=await api('POST',`/api/admin/staff/${SUP7.id}/grants`,{tok:F.tok,body:{action:'orders.read',organization_id:8}});t('grant for a different organisation than the person belongs to is refused',r.status===409&&r.json.code==='ORG_MISMATCH',r.text);
    r=await api('POST',`/api/admin/staff/${Fid}/suspend`,{tok:SA.tok});t('super_admin cannot suspend a founder',r.status===403,r.status);
    r=await api('POST',`/api/admin/staff/${Fid}/suspend`,{tok:F.tok});t('founder cannot suspend self',r.status===409,r.status);
    // --- permission changes take effect on the next request
    t('support@7 lacks users.read.pii',!(await check(SUP7,'users.read.pii',7)));
    r=await api('POST',`/api/admin/staff/${SUP7.id}/grants`,{tok:F.tok,body:{action:'users.read.pii',organization_id:7}});t('founder grants users.read.pii@7',r.status===201,r.text);
    t('…effective immediately',await check(SUP7,'users.read.pii',7));
    const gid=(await pool.query(`SELECT id FROM howdi_staff_grants WHERE staff_id=$1 AND action='users.read.pii' AND revoked_at IS NULL`,[SUP7.id])).rows[0].id;
    r=await api('POST',`/api/admin/staff/${SUP7.id}/grants/${gid}/revoke`,{tok:F.tok});t('grant revoked',r.status===200,r.status);
    t('…and gone immediately',!(await check(SUP7,'users.read.pii',7)));
    // --- suspended staff
    t('ops@8 allowed before suspension',await check(OPS8,'orders.read',8));
    r=await api('POST',`/api/admin/staff/${OPS8.id}/suspend`,{tok:F.tok});t('founder suspends ops@8',r.status===200,r.status);
    r=await api('POST','/api/admin/authz/check',{tok:OPS8.tok,body:{action:'orders.read',organization_id:8}});t('suspended person\'s session is dead',r.status===401,r.status);
    const OPS8b=await session(OPS8.id);r=await api('POST','/api/admin/authz/check',{tok:OPS8b.tok,body:{action:'orders.read',organization_id:8}});t('even a freshly minted session for a suspended person is refused',r.status===401,r.status);
    r=await api('POST',`/api/admin/staff/${OPS8.id}/reactivate`,{tok:F.tok});const OPS8c=await session(OPS8.id);t('after reactivation grants work again (new session)',r.status===200&&(await check(OPS8c,'orders.read',8)));
    r=await api('POST',`/api/admin/staff/${SUP8.id}/revoke`,{tok:F.tok});t('revocation also revokes the person\'s grants',r.status===200&&(await grantsOf(SUP8.id)).length===0,r.status);
    // --- money stays off
    t('finance@7 money action denied MONEY_DISABLED',(await why(FIN7,'finance.refund.initiate',7))==='MONEY_DISABLED');
    t('even the founder is denied money actions',(await why(F,'finance.payout.approve',null))==='MONEY_DISABLED');
    r=await api('POST',`/api/admin/staff/${FIN7.id}/grants`,{tok:F.tok,body:{action:'finance.refund.initiate',organization_id:7}});t('money permissions cannot be granted',r.status===409&&r.json.code==='MONEY_DISABLED',r.text);
    r=await api('POST','/api/admin/authz/approvals',{tok:FIN7.tok,body:{action:'finance.refund.initiate',organization_id:7,payload:{amount:1}}});t('a money proposal is refused (403)',r.status===403,r.text);
    t('no money grant exists anywhere',(await pool.query(`SELECT count(*)::int c FROM howdi_staff_grants WHERE action = ANY($1)`,[Object.keys(CATALOG).filter((a)=>CATALOG[a].money)])).rows[0].c===0);
    // --- maker / checker
    r=await api('POST','/api/admin/authz/approvals',{tok:OPS7.tok,body:{action:'ops.config.change',organization_id:7,payload:{key:'banner',value:'x'}}});t('ops@7 proposes a config change (201, pending)',r.status===201&&r.json.approval.status==='pending',r.text.slice(0,200));
    const AID=Number(r.json.approval.id);
    r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:OPS7.tok});t('maker cannot approve (also lacks the approve permission)',r.status===403,r.text);
    await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,'ops.config.change.approve',7)`,[OPS7.id]);
    r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:OPS7.tok});t('even WITH the approve permission the maker cannot self-approve',r.status===403&&r.json.code==='SELF_APPROVAL_FORBIDDEN',r.text);
    const OPS7b=await session(OPS7.id);r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:OPS7b.tok});t('a second session of the maker cannot approve either (same identity)',r.status===403&&r.json.code==='SELF_APPROVAL_FORBIDDEN',r.text);
    let ddl=null;try{await pool.query(`UPDATE howdi_admin_approvals SET checker_staff_id=maker_staff_id WHERE id=$1`,[AID]);}catch(e){ddl=e.message;}t('database itself refuses checker = maker',/distinct_chk/.test(ddl||''),ddl);
    await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,'ops.config.change.approve',8)`,[OPS8.id]);const O8=await session(OPS8.id);
    r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:O8.tok});t('checker with approve rights in ANOTHER org cannot decide an org-7 request',r.status===403,r.text);
    r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:SA.tok});t('super_admin (no approve permission) cannot approve',r.status===403,r.text);
    r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:sh});t('shared session cannot approve',r.status===403||r.status===401,r.status);
    r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:F.tok,body:{note:'ok'}});t('founder (global approve, different identity) approves',r.status===200&&r.json.approval.status==='approved'&&r.json.approval.checker_staff_id===String(Fid)&&r.json.approval.maker_staff_id===String(OPS7.id),r.text.slice(0,200));
    r=await api('POST',`/api/admin/authz/approvals/${AID}/approve`,{tok:F.tok});t('decision is single-use (ALREADY_APPROVED)',r.status===409&&r.json.code==='ALREADY_APPROVED',r.text);
    r=await api('POST','/api/admin/authz/approvals',{tok:F.tok,body:{action:'ops.config.change',organization_id:7,payload:{k:1}}});const A2=Number(r.json.approval.id);
    r=await api('POST',`/api/admin/authz/approvals/${A2}/approve`,{tok:F.tok});t('founder cannot approve their own proposal',r.status===403&&r.json.code==='SELF_APPROVAL_FORBIDDEN',r.text);
    r=await api('POST','/api/admin/authz/approvals',{tok:OPS7.tok,body:{action:'ops.config.change',organization_id:7,payload:{k:2}}});const A3=Number(r.json.approval.id);
    await pool.query(`UPDATE howdi_admin_approvals SET payload='{"k":999}' WHERE id=$1`,[A3]);r=await api('POST',`/api/admin/authz/approvals/${A3}/approve`,{tok:F.tok});t('a payload changed after proposal is refused (PAYLOAD_ALTERED)',r.status===409&&r.json.code==='PAYLOAD_ALTERED',r.text);
    r=await api('POST','/api/admin/authz/approvals',{tok:OPS7.tok,body:{action:'ops.config.change',organization_id:7,payload:{k:3}}});const A4=Number(r.json.approval.id);await pool.query(`UPDATE howdi_admin_approvals SET expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1`,[A4]);
    r=await api('POST',`/api/admin/authz/approvals/${A4}/approve`,{tok:F.tok});t('expired request cannot be approved',r.status===409&&r.json.code==='EXPIRED',r.text);
    r=await api('POST','/api/admin/authz/approvals',{tok:OPS7.tok,body:{action:'ops.config.change',organization_id:7,payload:{k:4}}});const A5=Number(r.json.approval.id);
    r=await api('POST',`/api/admin/authz/approvals/${A5}/reject`,{tok:F.tok,body:{note:'no'}});t('checker can reject',r.status===200&&r.json.approval.status==='rejected',r.text);
    r=await api('POST',`/api/admin/authz/approvals/${A5}/approve`,{tok:F.tok});t('a rejected request cannot then be approved',r.status===409,r.text);
    r=await api('POST','/api/admin/authz/approvals',{tok:OPS7.tok,body:{action:'ops.config.change',organization_id:7,payload:{k:5}}});const A6=Number(r.json.approval.id);
    r=await api('POST',`/api/admin/authz/approvals/${A6}/cancel`,{tok:F.tok});t('only the maker can cancel',r.status===404,r.status);r=await api('POST',`/api/admin/authz/approvals/${A6}/cancel`,{tok:OPS7.tok});t('maker cancels',r.status===200);
    r=await api('POST','/api/admin/authz/approvals',{tok:SUP7.tok,body:{action:'ops.config.change',organization_id:7,payload:{}}});t('proposing needs the initiate permission',r.status===403,r.status);
    r=await api('POST','/api/admin/authz/approvals',{tok:OPS7.tok,body:{action:'ops.config.change',organization_id:8,payload:{}}});t('cannot propose into another organisation',r.status===403,r.status);
    r=await api('POST','/api/admin/authz/approvals',{tok:OPS7.tok,body:{action:'orders.read',organization_id:7,payload:{}}});t('only maker/checker actions can be proposed',r.status===400||r.status===403,r.status);
    // --- audit
    const au=(await pool.query(`SELECT action,metadata,actor_label FROM howdi_staff_audit`)).rows;
    t('denials are audited with reasons and individual actors',au.some((x)=>x.action==='AUTHZ_DENIED'&&x.metadata.reason)&&au.some((x)=>x.action==='APPROVAL_DECISION_DENIED'&&x.metadata.reason==='SELF_APPROVAL_FORBIDDEN')&&au.some((x)=>x.action==='APPROVAL_APPROVED')&&au.some((x)=>x.action==='GRANT_ADDED')&&au.some((x)=>x.action==='GRANT_REVOKED'),[...new Set(au.map((x)=>x.action))]);
    t('shared-session audit rows contain only denials or its own logout; staff mutations retain individual actors',au.every((x)=>/^staff:STF-/.test(x.actor_label)||(x.actor_label.startsWith('shared:')&&['ROUTE_POLICY_DENIED','STAFF_LOGOUT'].includes(x.action))),au.filter((x)=>!/^staff:STF-/.test(x.actor_label)).map((x)=>x.action+':'+x.actor_label));
    const sharedLogoutToken=(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.token;
    r=await api('POST','/api/admin/staff/logout',{tok:sharedLogoutToken});t('shared session may logout its own verified session',r.status===200,r.status);
    r=await api('GET','/api/admin/staff/me',{tok:sharedLogoutToken});t('shared logout revokes that same session',r.status===401,r.status);
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`adm-authz-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
