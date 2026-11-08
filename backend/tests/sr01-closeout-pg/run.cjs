#!/usr/bin/env node
// SR-01 closeout — real backend/server.js on a disposable real PostgreSQL database, synthetic people only.
//   SR01X_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/sr01-closeout-pg/run.cjs
// Optional: ORG_TEST_APP_URL / ORG_TEST_MIGRATOR_URL (from /tmp/orgenv.sh) to include real /api/v8/org routes.
// Covers: start-up account state (no promotion, review + audited remediation), durable session revocation on
// suspension/blocking/deletion/deactivation via the admin route and via direct SQL, no revival on restoration, organisation
// switching, generic sign-in errors, and closed financial write paths (dev add-money, HPay webhook) with env switches ON.
// The server runs with a preload that refuses every non-loopback HTTP(S) request (no provider can be reached).
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const fs=require('node:fs');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.SR01X_PG_URL;if(!base0){console.error('SR01X_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c)pass++;else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
const GUARD=path.join(__dirname,'../stage2b-pg/sr01-no-egress.cjs');const EGRESS=path.join(require('node:os').tmpdir(),'sr01x-egress-'+process.pid+'.log');
const AU='sr01x-admin',AP='Sr01x!'+crypto.randomBytes(8).toString('hex');const STAFF_KEY=crypto.randomBytes(32).toString('hex');const HOOK_SECRET='sr01x-dummy-webhook-secret-'+crypto.randomBytes(6).toString('hex');
const db='sr01x_'+crypto.randomBytes(4).toString('hex');
let srv=null,base='',log='';
async function boot(extra){
  const port=await freePort();base='http://127.0.0.1:'+port;log='';
  srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_STAFF_SECRET_KEY:STAFF_KEY,
    HOWDI_ORG_DATABASE_URL:process.env.ORG_TEST_APP_URL||'',NODE_OPTIONS:`--require ${GUARD}`,SR01_EGRESS_LOG:EGRESS,...extra},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(2500);return true;}}catch{}}
  return false;
}
async function stop(){if(srv){srv.kill();await new Promise((r)=>{if(srv.exitCode!==null)return r();srv.once('exit',r);setTimeout(r,5000);});srv=null;}}
const api=async(m,p,{tok,admin,body,headers}={})=>{const h={'content-type':'application/json',...(headers||{})};if(tok)h.authorization='Bearer '+tok;if(admin)h['x-howdi-admin-token']=admin;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:(typeof body==='string'?body:JSON.stringify(body||{}))});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');

(async()=>{
  const admin=new Pool({connectionString:base0});await admin.query(`CREATE DATABASE "${db}"`);
  const pool=new Pool({connectionString:withDb(db)});
  try{fs.unlinkSync(EGRESS);}catch{}
  if(process.env.ORG_TEST_APP_URL){try{await require('../org-pg/lib.cjs').freshMigrated();}catch(e){console.log('NOTE org migrate failed:',e.message);}}
  try{
    // ===================== boot 1: environment switches ON (dev payment simulation, test NODE_ENV) =====================
    t('server up (boot 1, dev payment simulation ON)',await boot({HOWDI_DEV_PAYMENT_SIMULATION:'true'}),log.slice(-400));
    const users={};let seq=0;
    const mk=async(name)=>{seq++;const tag=crypto.randomBytes(3).toString('hex')+seq;const phone='9'+String(500000000+crypto.randomInt(0,90000000)).padStart(9,'0').slice(-9);const email=`sr01x.${name}.${tag}@example.test`.toLowerCase();const password='Sr01x!Pass_'+tag;
      const r=await api('POST','/api/auth/register',{body:{full_name:'SR01X '+name,email,phone,password}});if(!(r.status===200||r.status===201))throw new Error('register '+name+' '+r.text.slice(0,200));
      const id=Number((await pool.query('SELECT id FROM users WHERE phone=$1',[phone])).rows[0].id);return users[name]={id,email,phone,password,token:r.json.token};};
    const login=async(u,pw)=>api('POST','/api/auth/login',{body:{email:u.email,password:pw||u.password}});
    for(const n of ['susp','block','del','inact','sqlpath','orgu','orgowner','legacy','legacy2','money']) await mk(n);
    // The approved contract rejects shared sessions centrally. Seed the founder through the
    // disposable operator path, then exercise the real MFA-verified staff session.
    const Fid=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status) VALUES('STF-SR01F001','sr01x.founder@example.test','SR01X Founder','founder','active') RETURNING id`)).rows[0].id);
    for(const action of TEMPLATES.founder.actions.filter((a)=>!CATALOG[a].money)) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL) ON CONFLICT DO NOTHING`,[Fid,action]);
    t('founder staff seeded through disposable operator path',Fid>0,Fid);
    const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW())`,[sha(raw),Fid]);
    const F=raw;
    const setStatus=(u,status,reason)=>api('PUT',`/api/admin/users/${u.id}/status`,{admin:F,body:{account_status:status,reason:reason||'SR-01 closeout test decision'}});
    const live=async(u)=>Number((await pool.query(`SELECT count(*)::int n FROM user_sessions WHERE user_id=$1 AND is_active IS TRUE`,[u.id])).rows[0].n);
    const probe=async(tok)=>(await api('GET','/api/wallet/me',{tok})).status;
    const unknownBody=(await api('GET','/api/wallet/me',{tok:'not-a-session-'+Date.now()})).text;

    // ---- 1. durable revocation through the admin route, for every non-active state; restoration never revives
    for(const [name,state] of [['susp','SUSPENDED'],['block','BLOCKED'],['del','DELETED'],['inact','INACTIVE']]){
      const u=users[name];const second=(await login(u)).json.token;
      t(`${state}: two live sessions before`,await live(u)===2&&await probe(u.token)===200&&await probe(second)===200);
      const r=await setStatus(u,state);t(`${state}: staff status change accepted`,r.status===200,r.text.slice(0,160));
      t(`${state}: every session revoked in the database`,await live(u)===0,await live(u));
      const why=(await pool.query(`SELECT DISTINCT revoked_reason FROM user_sessions WHERE user_id=$1`,[u.id])).rows.map((x)=>x.revoked_reason);
      t(`${state}: revocation reason recorded`,why.length===1&&why[0]==='ACCOUNT_'+state,why);
      const dev=Number((await pool.query(`SELECT count(*)::int n FROM user_device_sessions WHERE user_id=$1 AND is_active IS TRUE`,[u.id])).rows[0].n);
      t(`${state}: no active device-session rows remain`,dev===0,dev);
      const r1=await api('GET','/api/wallet/me',{tok:u.token});t(`${state}: old session refused`,r1.status===401);
      t(`${state}: refusal is byte-identical to an unknown token (no enumeration)`,r1.text===unknownBody,[r1.text,unknownBody]);
      const back=await setStatus(u,'ACTIVE','restored after review');t(`${state}: restored to ACTIVE`,back.status===200);
      t(`${state}: restoration does NOT revive old sessions`,await probe(u.token)===401&&await probe(second)===401&&await live(u)===0);
      const fresh=await login(u);t(`${state}: a new sign-in is required and works`,fresh.status===200&&await probe(fresh.json.token)===200,fresh.status);
    }
    // ---- 2. direct SQL path (no application code) is covered by the database trigger, including is_active alone
    {const u=users.sqlpath;const s2=(await login(u)).json.token;
      await pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`,[u.id]);
      t('direct SQL suspension revokes sessions',await live(u)===0&&await probe(u.token)===401&&await probe(s2)===401);
      await pool.query(`UPDATE users SET account_status='ACTIVE' WHERE id=$1`,[u.id]);
      t('direct SQL restoration does not revive them',await probe(u.token)===401&&await probe(s2)===401);
      const n=(await login(u)).json.token;t('new sign-in works after SQL restoration',await probe(n)===200);
      await pool.query(`UPDATE users SET is_active=FALSE WHERE id=$1`,[u.id]);
      t('is_active=false alone revokes sessions',await live(u)===0&&await probe(n)===401);
      await pool.query(`UPDATE users SET is_active=TRUE WHERE id=$1`,[u.id]);t('re-enabling does not revive',await probe(n)===401);
      await pool.query(`UPDATE users SET account_status=NULL WHERE id=$1`,[u.id]);const nn=await login(u);
      t('status-less account cannot sign in',nn.status!==200);await pool.query(`UPDATE users SET account_status='ACTIVE' WHERE id=$1`,[u.id]);}

    // ---- 3. generic sign-in errors: no state is revealed to someone without the password
    {const u=users.susp;await setStatus(u,'SUSPENDED');
      const nobody=await api('POST','/api/auth/login',{body:{email:'nobody.'+Date.now()+'@example.test',password:'Wrong!Pass_1'}});
      const wrongPw=await login(u,'Wrong!Pass_1');
      t('suspended + wrong password looks exactly like an unknown account',wrongPw.status===nobody.status&&wrongPw.text===nobody.text,[wrongPw.status,wrongPw.text,nobody.text]);
      const rightPw=await login(u);
      t('suspended + right password: refused, generic message, no account_status field, no token',rightPw.status===403&&rightPw.json&&!('account_status' in rightPw.json)&&!rightPw.json.token&&!/SUSPENDED|BLOCKED|DELETED|INACTIVE/i.test(rightPw.text),rightPw.text);
      await setStatus(users.block,'BLOCKED');const b=await login(users.block);t('blocked + right password: the same generic answer as suspended',b.text===rightPw.text,[b.text,rightPw.text]);
      const v=await api('POST','/api/vendor/auth/login',{body:{email:u.email,password:u.password}});
      t('vendor login does not name the account state',!/SUSPENDED|BLOCKED|DELETED|INACTIVE/i.test(v.text)&&!(v.json&&v.json.token),v.text);
      await setStatus(u,'ACTIVE','restored');await setStatus(users.block,'ACTIVE','restored');}

    // ---- 4. organisations: a revoked session is refused in every organisation, also after restoration
    if(process.env.ORG_TEST_APP_URL){
      const L=require('../org-pg/lib.cjs');const opool=L.appPool(3);const {createOrgDb}=require('../../org/org-db.cjs');const odb=createOrgDb(opool);
      const sup={username:'sr01x.supervisor',roles:['org_supervisor']};let k=0;const key=()=>`sr01x-key-${String(++k).padStart(4,'0')}-xxxxxxxx`;
      const act=async(code)=>{let s='applied';for(const to of ['under_verification','approved','provisioned','handed_over','active']){await L.T.transitionTenant(odb,{admin:sup,code,to,reasonCode:L.RC(to),expectedStatus:s,idempotencyKey:key()});s=to;}};
      const u=users.orgu,o=users.orgowner;
      const A=(await L.T.createTenantApplication(odb,{userId:String(u.id),kind:'store',displayName:'SR01X Space A (example)'})).code;
      const B=(await L.T.createTenantApplication(odb,{userId:String(o.id),kind:'store',displayName:'SR01X Space B (example)'})).code;
      await act(A);await act(B);const ctxB=await L.T.resolveSpace(odb,String(o.id),B);
      await L.T.addMembership(odb,ctxB,{userId:String(u.id),role:'manager'});await L.T.setMembershipStatus(odb,ctxB,{userId:String(u.id),role:'manager',to:'active'});
      const read=async(tok,sp)=>(await api('GET','/api/v8/org/members',{tok,headers:{'x-howdi-space':sp}})).status;
      t('org: active member reads both organisations',await read(u.token,A)===200&&await read(u.token,B)===200);
      await setStatus(u,'SUSPENDED');
      t('org: suspended — refused in A and in B (switching does not help)',await read(u.token,A)===401&&await read(u.token,B)===401);
      t('org: suspended — cannot list organisations',(await api('GET','/api/v8/org/spaces',{tok:u.token})).status===401);
      await setStatus(u,'ACTIVE','restored');
      t('org: restored — the old session is still refused in both',await read(u.token,A)===401&&await read(u.token,B)===401);
      const n=(await login(u)).json.token;t('org: a new sign-in restores access to both',await read(n,A)===200&&await read(n,B)===200);
      await opool.end();
    } else console.log('NOTE organisation part skipped: ORG_TEST_APP_URL not set');

    // ---- 5. closed financial write paths with the environment switches ON
    {const u=users.money;const w0=(await pool.query(`SELECT COALESCE(SUM(balance),0)::numeric s FROM user_wallets WHERE user_id=$1`,[u.id])).rows[0].s;
      const tx0=Number((await pool.query(`SELECT count(*)::int n FROM wallet_transactions`)).rows[0].n);
      for(const body of [{amount:500},{amount:'500'},{amount:500,user_id:users.susp.id}]){
        const r=await api('POST','/api/wallet/add-money',{tok:u.token,body});t(`add-money with simulation ON is refused (${JSON.stringify(body)})`,r.status===403&&r.json&&r.json.code==='CLIENT_CREDIT_DISABLED',r.text.slice(0,140));}
      t('add-money anonymous is refused',(await api('POST','/api/wallet/add-money',{body:{amount:500}})).status===403);
      const w1=(await pool.query(`SELECT COALESCE(SUM(balance),0)::numeric s FROM user_wallets WHERE user_id=$1`,[u.id])).rows[0].s;
      t('no balance and no wallet transaction created',String(w1)===String(w0)&&Number((await pool.query(`SELECT count(*)::int n FROM wallet_transactions`)).rows[0].n)===tx0,[w0,w1]);
      const wh=await api('POST','/api/hpay/v164b/webhooks/razorpay',{body:{providerEventId:'evt_sr01x_1',eventType:'payment.captured',payload:{amount:50000,user_id:u.id}}});
      t('HPay webhook without a configured secret answers 503 and stores nothing',wh.status===503&&Number((await pool.query(`SELECT count(*)::int n FROM howdi_hpay_webhook_events_v164b`)).rows[0].n)===0,wh.text.slice(0,120));}

    // ---- 6. start-up account state: put two accounts into the legacy "no status" condition, then RESTART the server
    await pool.query(`UPDATE users SET account_status=NULL WHERE id=$1`,[users.legacy.id]);
    await pool.query(`UPDATE users SET account_status='   ' WHERE id=$1`,[users.legacy2.id]);
    await pool.query(`UPDATE users SET account_status='suspended' WHERE id=$1`,[users.inact.id]);   // lower-case legacy value
    await stop();

    // ===================== boot 2: HPay webhook secret configured (dummy), simulation still ON =====================
    t('server up (boot 2, webhook secret configured)',await boot({HOWDI_DEV_PAYMENT_SIMULATION:'true',HPAY_WEBHOOK_SECRET:HOOK_SECRET}),log.slice(-400));
    const st=async(u)=>(await pool.query('SELECT account_status,is_active FROM users WHERE id=$1',[u.id])).rows[0];
    t('start-up did NOT promote a NULL status to ACTIVE',(await st(users.legacy)).account_status===null,await st(users.legacy));
    t('start-up did NOT promote a blank status to ACTIVE',String((await st(users.legacy2)).account_status).trim()==='',await st(users.legacy2));
    t('start-up normalised case only, without activating',(await st(users.inact)).account_status==='SUSPENDED',await st(users.inact));
    t('start-up left every other account unchanged',(await st(users.money)).account_status==='ACTIVE');
    t('start-up warned with a count and the review route',/SR-01: 2 account\(s\) have no account_status/.test(log),log.split('\n').filter((l)=>/SR-01/.test(l)).slice(0,2));
    const rv=(await pool.query(`SELECT user_id,observed_status,resolved_at FROM howdi_account_status_reviews ORDER BY user_id`)).rows;
    t('both status-less accounts are recorded for review, unresolved',rv.length===2&&rv.every((x)=>x.resolved_at===null)&&rv.map((x)=>Number(x.user_id)).sort().join()===[users.legacy.id,users.legacy2.id].sort().join(),rv);
    t('a status-less account cannot sign in (generic answer)',(await login(users.legacy)).status===403&&!(await login(users.legacy)).json.token);
    // audited remediation by staff
    const list=await api('GET','/api/admin/users/status-review',{admin:F});
    t('staff review list shows the two accounts with masked contact details',list.status===200&&list.json.pending===2&&list.json.reviews.every((r)=>/^•+/.test(r.email||'')&&!String(r.email).includes('@example.test')),list.text.slice(0,240));
    t('review list needs a staff session',(await api('GET','/api/admin/users/status-review')).status===401&&(await api('GET','/api/admin/users/status-review',{tok:users.money.token})).status===401);
    const noReason=await api('PUT',`/api/admin/users/${users.legacy.id}/status`,{admin:F,body:{account_status:'ACTIVE'}});
    t('resolving a status-less account without a reason is refused',noReason.status===400&&noReason.json&&noReason.json.code==='REASON_REQUIRED',noReason.text.slice(0,140));
    t('…and changes nothing',(await st(users.legacy)).account_status===null);
    const okA=await setStatus(users.legacy,'ACTIVE','Verified legacy customer, identity confirmed by support');
    const okS=await setStatus(users.legacy2,'SUSPENDED','Legacy account with no owner contact; suspended pending verification');
    t('staff resolve each account with a reason',okA.status===200&&okS.status===200);
    const res=(await pool.query(`SELECT user_id,resolved_status,resolved_by,resolution_reason,resolved_at FROM howdi_account_status_reviews ORDER BY user_id`)).rows;
    t('review rows record decision, server-derived staff identity and reason',res.every((x)=>x.resolved_at&&x.resolved_by&&x.resolved_by!=='unknown-staff'&&x.resolution_reason),res);
    const hist=(await pool.query(`SELECT previous_status,new_status,change_reason FROM identity_status_history WHERE user_id=$1 ORDER BY id DESC LIMIT 1`,[users.legacy.id])).rows[0];
    t('identity_status_history records the remediation with the staff actor',hist&&hist.previous_status===null&&hist.new_status==='ACTIVE'&&/\[staff:/.test(hist.change_reason||''),hist);
    t('the remediated account can now sign in with a new session',(await login(users.legacy)).status===200);
    t('the suspended-on-review account cannot',(await login(users.legacy2)).status!==200);
    // HPay webhook with a configured secret: refuses unsigned and forged events; a valid signed event is only a log row
    const before={w:Number((await pool.query(`SELECT COALESCE(SUM(balance),0) s FROM user_wallets`)).rows[0].s),tx:Number((await pool.query(`SELECT count(*)::int n FROM wallet_transactions`)).rows[0].n),
      h:Number((await pool.query(`SELECT count(*)::int n FROM hpay_transactions`).catch(()=>({rows:[{n:0}]}))).rows[0].n)};
    const ev={providerEventId:'evt_sr01x_2',eventType:'payment.captured',payload:{amount:999999,user_id:users.money.id,credit_wallet:true}};
    const raw2=JSON.stringify(ev);const sig=crypto.createHmac('sha256',HOOK_SECRET).update(raw2).digest('hex');
    t('webhook: unsigned event refused',(await api('POST','/api/hpay/v164b/webhooks/razorpay',{body:raw2})).status===401);
    t('webhook: forged signature refused',(await api('POST','/api/hpay/v164b/webhooks/razorpay',{body:raw2,headers:{'x-hpay-signature':'00'.repeat(32)}})).status===401);
    t('webhook: signature made with another secret refused',(await api('POST','/api/hpay/v164b/webhooks/razorpay',{body:raw2,headers:{'x-hpay-signature':crypto.createHmac('sha256','other-secret').update(raw2).digest('hex')}})).status===401);
    const good=await api('POST','/api/hpay/v164b/webhooks/razorpay',{body:raw2,headers:{'x-hpay-signature':sig}});
    const replay=await api('POST','/api/hpay/v164b/webhooks/razorpay',{body:raw2,headers:{'x-hpay-signature':sig}});
    t('webhook: a validly signed event is recorded once, unprocessed',good.status===200&&good.json.event&&good.json.event.processed===false&&replay.json&&replay.json.duplicate===true,[good.text.slice(0,160),replay.text.slice(0,120)]);
    const after={w:Number((await pool.query(`SELECT COALESCE(SUM(balance),0) s FROM user_wallets`)).rows[0].s),tx:Number((await pool.query(`SELECT count(*)::int n FROM wallet_transactions`)).rows[0].n),
      h:Number((await pool.query(`SELECT count(*)::int n FROM hpay_transactions`).catch(()=>({rows:[{n:0}]}))).rows[0].n)};
    t('webhook: no balance, wallet transaction or HPay transaction was created by any event',JSON.stringify(before)===JSON.stringify(after),[before,after]);
    t('webhook: exactly one event row exists (replay deduplicated)',Number((await pool.query(`SELECT count(*)::int n FROM howdi_hpay_webhook_events_v164b`)).rows[0].n)===1);
    t('add-money still refused after restart with simulation ON',(await api('POST','/api/wallet/add-money',{tok:users.money.token,body:{amount:5}})).status===403);
    const egress=fs.existsSync(EGRESS)?fs.readFileSync(EGRESS,'utf8').trim():'';t('no outbound request was attempted',!egress,egress);
    t('no unhandled server errors in the log',!/TypeError|ReferenceError|is not defined/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError|is not defined/.test(l)).slice(0,3));
  }catch(e){fail++;console.log('EXC',e&&e.stack||e);}
  await stop();await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();try{fs.unlinkSync(EGRESS);}catch{}
  console.log(`sr01-closeout-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
