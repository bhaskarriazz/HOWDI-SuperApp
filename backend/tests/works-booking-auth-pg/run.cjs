#!/usr/bin/env node
// Works V8 worker journey on a real disposable PostgreSQL in preview mode (DB name ends "_preview").
//   WBA_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/works-booking-auth-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.WBA_PG_URL;if(!base0){console.error('WBA_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_wba_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wba',NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-400));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wk'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok};};
  try{
    const crypto2=require('node:crypto');
    const C=await mk('Booking Customer'),W1=await mk('Booking Worker');
    const w1=(await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,city,starting_price,kyc_status,skill_status,account_status,availability,active) SELECT 'WRK-BA1',full_name,phone,id,email,'Pune',300,'verified','verified','active','online',TRUE FROM users WHERE id=$1 RETURNING id`,[W1.id])).rows[0].id;
    const sv=(await pool.query(`INSERT INTO works_services(service_code,name) VALUES('SVC-BA','Plumbing BA') RETURNING id`)).rows[0].id;
    await pool.query(`INSERT INTO works_worker_services(worker_id,service_id,status,is_primary) VALUES($1,$2,'approved',TRUE)`,[w1,sv]);
    const d=new Date(Date.now()+2*86400000);const date=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const body=(x={})=>({workerId:String(w1),serviceName:'Plumbing BA',customerName:'Pat Customer',customerPhone:'9811122233',city:'Pune',pincode:'411001',addressLine:'12 Test Street',scheduleDate:date,scheduleTime:'11:00',problem:'Leaking tap',budget:400,...x});
    const cnt=async()=>Number((await pool.query(`SELECT count(*) c FROM works_work_orders`)).rows[0].c);
    // NEGATIVE: booking submission
    let before=await cnt();
    let r=await api('POST','/api/works/bookings',null,body());t('anon booking 401 SIGN_IN_REQUIRED',r.status===401&&r.json&&r.json.code==='SIGN_IN_REQUIRED',r);
    r=await api('POST','/api/works/bookings','bogus-token',body());t('invalid token booking 401',r.status===401,r);
    r=await api('POST','/api/works/bookings',null,body({customerUserId:C.id,userId:C.id}));t('anon booking with spoofed customerUserId 401',r.status===401,r);
    r=await api('POST','/api/works/bookings',null,{});t('anon empty body is 401 (auth before validation)',r.status===401,r);
    t('no work order created by anonymous attempts',(await cnt())===before);
    // POSITIVE: signed-in customer
    r=await api('POST','/api/works/bookings',C.tok,body());t('signed-in booking 201',r.status===201&&r.json&&r.json.booking&&r.json.offer,{s:r.status,b:r.text.slice(0,200)});
    const code=r.json&&r.json.booking&&r.json.booking.workCode;
    t('booking linked to session user, not client value',Number((await pool.query(`SELECT customer_user_id FROM works_work_orders WHERE work_code=$1`,[code])).rows[0].customer_user_id)===C.id);
    r=await api('POST','/api/works/bookings',C.tok,{...body({scheduleTime:'10:00'}),customerUserId:999999});
    const spoof=(await pool.query(`SELECT customer_user_id FROM works_work_orders WHERE customer_user_id=999999`)).rows.length;t('client customerUserId ignored',spoof===0);
    // validation still works for signed-in
    r=await api('POST','/api/works/bookings',C.tok,body({problem:''}));t('signed-in validation still 400',r.status===400,r);
    // worker workflow still works
    r=await api('GET','/api/worker/works/offers',W1.tok);t('worker sees offer',r.status===200&&new RegExp(code).test(r.text),r.text.slice(0,200));
    const offerId=(await pool.query(`SELECT o.id FROM works_work_offers o JOIN works_work_orders wo ON wo.id=o.work_order_id WHERE wo.work_code=$1`,[code])).rows[0].id;
    r=await api('PUT','/api/worker/works/offers/'+offerId+'/status',W1.tok,{status:'accepted'});t('worker accepts',r.status===200,{s:r.status,b:r.text.slice(0,200)});
    r=await api('GET','/api/worker/works/jobs',W1.tok);t('assigned worker sees job',r.status===200&&new RegExp(code).test(r.text),r.text.slice(0,200));
    r=await api('GET','/api/works/customer/bookings',C.tok);t('customer sees booking',r.status===200&&new RegExp(code).test(r.text),r.text.slice(0,200));
    // guest browsing intact
    for(const p of ['/api/works/home','/api/works/services','/api/works/matches?service=Plumbing BA','/api/works/workers']){r=await api('GET',encodeURI(p));t('guest browse '+p+' 200',r.status===200,{s:r.status});}
    // db-health
    r=await api('GET','/api/works/db-health');t('db-health anon 401, no structure',r.status===401&&!/trigger|rule_def|works_work/i.test(r.text),r);
    r=await api('GET','/api/works/db-health',C.tok);t('db-health customer bearer 401',r.status===401&&!/trigger_def|rule_def/.test(r.text),r);
    r=await api('GET','/api/works/db-health',W1.tok);t('db-health worker bearer 401',r.status===401,r);
    const raw='howdi-admin-'+crypto2.randomBytes(12).toString('hex'),h=crypto2.createHash('sha256').update(raw).digest('hex');
    await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at) VALUES('wba-test',$1,NOW()+INTERVAL '1 hour')`,[h]);
    const ra=await fetch(base+'/api/works/db-health',{headers:{'x-howdi-admin-token':raw}});const ja=await ra.json().catch(()=>null);t('db-health valid admin session 200',ra.status===200&&ja&&ja.status==='success',{s:ra.status});
    const rf=await fetch(base+'/api/works/db-health',{headers:{'x-howdi-admin-token':'howdi-admin-presence-only'}});t('db-health presence-only admin token 401',rf.status===401,{s:rf.status});
    await pool.query(`UPDATE howdi_admin_sessions SET is_active=FALSE WHERE token_hash=$1`,[h]);
    const rr=await fetch(base+'/api/works/db-health',{headers:{'x-howdi-admin-token':raw}});t('db-health revoked admin session 401',rr.status===401,{s:rr.status});
    console.log(log.split("\n").filter(l=>/rror/.test(l)).slice(0,4).join("\n"));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`works-booking-auth-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
