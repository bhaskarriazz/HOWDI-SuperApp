#!/usr/bin/env node
// Works V8 worker journey on a real disposable PostgreSQL in preview mode (DB name ends "_preview").
//   WKME_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/works-worker-me-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.WKME_PG_URL;if(!base0){console.error('WKME_PG_URL required');process.exit(2);}
const baseUrl=new URL(base0);if(!['127.0.0.1','localhost','::1'].includes(baseUrl.hostname)){console.error('WKME_PG_URL must point to an isolated loopback PostgreSQL instance');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_wk_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wkme',HOWDI_WORKS_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-400));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wk'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok};};
  const addApplication=async(user,status,note=null)=>pool.query(
    `INSERT INTO works_worker_applications(application_code,full_name,phone,city,claimed_skill,status,review_note,user_id)
     VALUES($1,'Applicant','9000000000','Test City','cleaning',$2,$3,$4)`,
    ['WAPV8-'+crypto.randomBytes(5).toString('hex').toUpperCase(),status,note,user.id]);
  try{
    // anonymous
    let r=await api('GET','/api/v8/works/worker/me');t('anon me 401',r.status===401,r);
    r=await api('POST','/api/v8/works/worker/status',null,{status:'online'});t('anon status 401',r.status===401,r);
    // member with no application
    const A=await mk('Plain Member');
    r=await api('GET','/api/v8/works/worker/me',A.tok);t('non-worker me 200 (no 500)',r.status===200,r);t('non-worker: worker null, application null',r.json&&r.json.worker===null&&r.json.application===null,r.json);
    r=await api('POST','/api/v8/works/worker/status',A.tok,{status:'online'});t('non-worker status 403',r.status===403&&r.json.code==='NOT_A_WORKER',r);
    r=await api('GET','/api/v8/works/worker/jobs?tab=offers',A.tok);t('non-worker jobs 403',r.status===403,r);
    // applicant (draft) and submitted
    r=await api('GET','/api/v8/works/application',A.tok);t('application GET ok',r.status===200,r);
    const P=await mk('Pending Applicant');await addApplication(P,'pending');
    r=await api('GET','/api/v8/works/worker/me',P.tok);t('pending application profile 200',r.status===200&&r.json.worker===null&&r.json.application.status==='pending',r);
    const R=await mk('Rejected Applicant');await addApplication(R,'rejected','Please provide the missing qualification proof.');
    r=await api('GET','/api/v8/works/worker/me',R.tok);t('rejected application profile 200 with review note',r.status===200&&r.json.worker===null&&r.json.application.status==='rejected'&&r.json.application.note==='Please provide the missing qualification proof.',r);
    // verified worker
    const W=await mk('Verified Worker');
    await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,kyc_status,skill_status,account_status,active) SELECT 'WRK-WKME1',full_name,phone,id,email,'verified','verified','active',TRUE FROM users WHERE id=$1`,[W.id]);
    await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[W.id,'wkme_worker']);
    r=await api('GET','/api/v8/works/worker/me',W.tok);t('worker me 200',r.status===200,{s:r.status,t:r.text.slice(0,300)});
    t('worker me has status+counts',r.json&&r.json.worker&&r.json.worker.status&&r.json.worker.status.kyc==='verified'&&r.json.counts,r.json);
    t('worker me leaks no email/phone/user id',!/@example\.test/.test(r.text)&&!new RegExp('"user_id"').test(r.text),r.text.slice(0,300));
    r=await api('POST','/api/v8/works/worker/status',W.tok,{status:'bogus'});t('bad status 400',r.status===400,r);
    const W2=await mk('Other Verified Worker');
    await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,kyc_status,skill_status,account_status,availability,availability_status,active) SELECT 'WRK-WKME3',full_name,phone,id,email,'verified','verified','active','offline','offline',TRUE FROM users WHERE id=$1`,[W2.id]);
    await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[W2.id,'wkme_other']);
    r=await api('GET','/api/v8/works/worker/status',W.tok);t('status read uses worker/me contract (no GET status route)',r.status===404,r);
    r=await api('POST','/api/v8/works/worker/status',W.tok,{status:'online',workerId:W2.id});t('verified can go online (session-bound)',r.status===200&&r.json.status==='online',r);
    r=await api('POST','/api/v8/works/worker/status',W.tok,{status:'online'});t('repeating same status is idempotent',r.status===200&&r.json.status==='online',r);
    r=await api('GET','/api/v8/works/worker/me',W.tok);t('presence reflects online',/online/.test(JSON.stringify(r.json.worker)),r.json&&r.json.worker);
    r=await api('GET','/api/v8/works/worker/me',W2.tok);t('status write cannot target another worker account',r.status===200&&r.json.worker.presence==='offline',r);
    // unverified worker cannot go online
    const U=await mk('Unverified Worker');
    await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,kyc_status,skill_status,account_status,active) SELECT 'WRK-WKME2',full_name,phone,id,email,'pending','pending','active',FALSE FROM users WHERE id=$1`,[U.id]);
    r=await api('POST','/api/v8/works/worker/status',U.tok,{status:'online'});t('unverified online 409',r.status===409&&r.json.code==='NOT_VERIFIED',r);
    r=await api('GET','/api/v8/works/worker/me',U.tok);t('unverified me 200',r.status===200,{s:r.status,t:r.text.slice(0,300)});
    // separation: worker cannot act on another worker's booking; customer cannot use worker routes
    r=await api('POST','/api/v8/works/bookings/BKG-NOPE/accept',W.tok,{});t('accept unknown booking is 404 not 500',r.status===404||r.status===403,r);
    r=await api('GET','/api/v8/works/worker/earnings',A.tok);t('customer earnings 403',r.status===403,r);
    const dbErrors=log.split("\n").filter(l=>/relation .* does not exist|column .* does not exist|TypeError|ReferenceError/i.test(l));
    if(dbErrors.length)console.log(dbErrors.slice(0,10).join("\n"));
    t('no unhandled 500 in log',!/TypeError|ReferenceError|column .* does not exist|relation .* does not exist/i.test(log),dbErrors.slice(0,3));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`works-worker-me-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
