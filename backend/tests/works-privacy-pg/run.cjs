#!/usr/bin/env node
// Works V8 worker journey on a real disposable PostgreSQL in preview mode (DB name ends "_preview").
//   WPRIV_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/works-privacy-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.WPRIV_PG_URL;if(!base0){console.error('WPRIV_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_wpriv_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wpriv',NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-400));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wk'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok};};
  try{
    const PH='9876501234', ADDR='221B Secret Lane Flat 9', CN='Priya Private';
    const C=await mk('Owner Customer'), C2=await mk('Other Customer'), W1=await mk('Assigned Worker'), W2=await mk('Offered Worker'), W3=await mk('Unrelated Worker');
    const mkw=async(u,code)=>(await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,kyc_status,skill_status,account_status,active) SELECT $2,full_name,phone,id,email,'verified','verified','active',TRUE FROM users WHERE id=$1 RETURNING id`,[u.id,code])).rows[0].id;
    const w1=await mkw(W1,'WRK-PRV1'),w2=await mkw(W2,'WRK-PRV2'),w3=await mkw(W3,'WRK-PRV3');
    const wo=(await pool.query(`INSERT INTO works_work_orders(work_code,title,service_name,status,city,pincode,customer_user_id,customer_name,customer_phone,address_line) VALUES('HOWDI-WORK-9001','Fix tap','Plumbing','open','Pune','411001',$1,$2,$3,$4) RETURNING id`,[C.id,CN,PH,ADDR])).rows[0].id;
    const of1=(await pool.query(`INSERT INTO works_work_offers(offer_code,work_order_id,worker_id,status) VALUES('OFF-PRV-1',$1,$2,'accepted') RETURNING id`,[wo,w1])).rows[0].id;
    await pool.query(`INSERT INTO works_work_offers(offer_code,work_order_id,worker_id,status) VALUES('OFF-PRV-2',$1,$2,'offered')`,[wo,w2]);
    await pool.query(`INSERT INTO works_job_journeys(work_order_id,worker_id,accepted_offer_id,stage,job_pin) VALUES($1,$2,$3,'accepted','4321')`,[wo,w1,of1]);
    const leaks=(s)=>s.includes(PH)||s.includes(ADDR);
    // 1 anonymous: no Works GET route returns private details
    const anonPaths=['/api/works/db-health','/api/works/home','/api/works/matches','/api/works/workers','/api/works/services','/api/works/workers/'+w1,'/api/works/customer/bookings','/api/works/customer/history','/api/worker/works/jobs','/api/worker/works/offers','/api/worker/works/history','/api/worker/works/debug-lifecycle','/api/admin/works/bookings','/api/admin/works/work-orders','/api/admin/works/offers','/api/admin/works/live-operations','/api/admin/works/applications','/api/admin/works/workers','/api/admin/works/whatsapp-assist','/api/works/customer/bookings/HOWDI-WORK-9001','/api/works/bookings/HOWDI-WORK-9001','/api/works/track/HOWDI-WORK-9001','/api/works/customer/bookings?userId='+C.id,'/api/works/customer/history?userId='+C.id];
    for(const p of anonPaths){const r=await api('GET',p);t('anon '+p+' no private data',!leaks(r.text),r.text.slice(0,200));t('anon '+p+' not 200 with rows unless public',r.status!==200||/^\/api\/works\/(db-health|home|matches|workers|services)/.test(p)||/\/api\/works\/workers\/\d+$/.test(p),{s:r.status,b:r.text.slice(0,120)});}
    // 2 unrelated users
    for(const [who,tok] of [['other customer',C2.tok],['unrelated worker',W3.tok],['offered worker (pre-accept) jobs',W2.tok]]){
      for(const p of ['/api/works/customer/bookings','/api/works/customer/history','/api/worker/works/jobs','/api/worker/works/history','/api/worker/works/debug-lifecycle','/api/admin/works/bookings','/api/admin/works/work-orders','/api/works/customer/bookings?userId='+C.id]){const r=await api('GET',p,tok);t(who+' '+p+' no private data',!leaks(r.text),r.text.slice(0,200));}
    }
    // 3 pre-acceptance: offered worker must not receive phone/exact address
    let r=await api('GET','/api/worker/works/offers',W2.tok);t('offered worker sees the offer',r.status===200&&/HOWDI-WORK-9001/.test(r.text),r.text.slice(0,200));
    t('offer BEFORE accept does not expose customer phone',!r.text.includes(PH),r.text.slice(0,300));
    t('offer BEFORE accept does not expose exact address line',!r.text.includes(ADDR),r.text.slice(0,300));
    // 4 assigned worker and owner may see their own
    r=await api('GET','/api/worker/works/jobs',W1.tok);t('assigned worker sees job',r.status===200&&/HOWDI-WORK-9001/.test(r.text),r.text.slice(0,200));
    r=await api('GET','/api/works/customer/bookings',C.tok);t('owner customer sees own booking',r.status===200&&/HOWDI-WORK-9001/.test(r.text),r.text.slice(0,200));
    // 5 ?userId= spoof
    r=await api('GET','/api/works/customer/bookings?userId='+C.id,C2.tok);t('spoofed userId by other customer sees nothing of owner',!/HOWDI-WORK-9001/.test(r.text),r.text.slice(0,200));
    // 5b direct booking lookup: owner / assigned worker only
    for(const [who,tok] of [['anon',null],['other customer',C2.tok],['unrelated worker',W3.tok],['offered worker',W2.tok]]){
      r=await api('GET','/api/works/bookings/HOWDI-WORK-9001',tok);t(who+' GET /api/works/bookings/:code denied',(r.status===401||r.status===403||r.status===404)&&!leaks(r.text),{s:r.status,b:r.text.slice(0,160)});
      r=await api('GET','/api/works/track/HOWDI-WORK-9001',tok);t(who+' GET /api/works/track/:code denied',(r.status===401||r.status===403||r.status===404)&&!/Assigned Worker|latitude/.test(r.text),{s:r.status,b:r.text.slice(0,160)});
    }
    r=await api('GET','/api/works/bookings/HOWDI-WORK-9001',C.tok);t('owner GET /api/works/bookings/:code allowed',r.status===200&&/HOWDI-WORK-9001/.test(r.text),{s:r.status,b:r.text.slice(0,160)});
    r=await api('GET','/api/works/bookings/HOWDI-WORK-9001',W1.tok);t('assigned worker GET /api/works/bookings/:code allowed',r.status===200&&/HOWDI-WORK-9001/.test(r.text),{s:r.status,b:r.text.slice(0,160)});
    r=await api('GET','/api/works/track/HOWDI-WORK-9001',C.tok);t('owner track allowed',r.status===200,{s:r.status,b:r.text.slice(0,160)});
    r=await api('GET','/api/works/track/HOWDI-WORK-9001',W1.tok);t('assigned worker track allowed',r.status===200,{s:r.status,b:r.text.slice(0,160)});
    // 6 anonymous booking creation response does not echo back other people's data
    console.log(log.split("\n").filter(l=>/rror/.test(l)).slice(0,4).join("\n"));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`works-privacy-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
