#!/usr/bin/env node
// Works V8 worker journey on a real disposable PostgreSQL in preview mode (DB name ends "_preview").
//   RIDE_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/rides-driver-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.RIDE_PG_URL;if(!base0){console.error('RIDE_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_rd_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'ride',HOWDI_RIDES_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-400));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wk'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[u.id,'rd_'+tag]);return {id:Number(u.id),tok};};
  try{
    const future=new Date(Date.now()+90*86400000).toISOString().slice(0,10);
    const seed=async(u,state,avail)=>{await pool.query(`INSERT INTO howdi_ride_applications(code,user_id,vehicle_class,zone,details,state,available) VALUES($1,$2,'Auto','Bengaluru preview',$3,$4,$5)`,['RA-'+crypto.randomBytes(4).toString('hex').toUpperCase(),u.id,JSON.stringify({plate:'KA01AB1234',licence_until:future,permit_until:future,insurance_until:future,accessibility:'none',age_confirmed:true,declaration:true}),state,avail]);};
    await pool.query(`INSERT INTO howdi_ride_zones(zone,vehicle_class,paused,reason,preview_checks) VALUES('Bengaluru preview','Auto',FALSE,'test',$1) ON CONFLICT(zone,vehicle_class) DO UPDATE SET paused=FALSE, preview_checks=$1`,[JSON.stringify({operating_permission:true,permit:true,insurance:true,safety:true,support:true})]);
    let r=await api('GET','/api/v8/rides');t('anon list 401',r.status===401,r);
    r=await api('POST','/api/v8/rides/HR-AAAA/accept');t('anon accept 401',r.status===401,r);
    const C=await mk('Cust'),D=await mk('Driver'),X=await mk('Other Driver'),N=await mk('Not approved');
    await seed(D,'approved',true);await seed(X,'approved',true);await seed(N,'submitted',false);
    r=await api('GET','/api/v8/rides',D.tok);t('driver list ok',r.status===200&&Array.isArray(r.json.applications)&&r.json.applications[0].state==='approved',r);
    // not-approved driver cannot go available
    const na=(await api('GET','/api/v8/rides',N.tok)).json.applications[0];
    r=await api('POST','/api/v8/rides/applications/'+na.code+'/availability',N.tok,{available:true});t('unapproved cannot go available (409)',r.status===409,r);
    // another user cannot touch someone else's application
    const da=(await api('GET','/api/v8/rides',D.tok)).json.applications[0];
    r=await api('POST','/api/v8/rides/applications/'+da.code+'/availability',C.tok,{available:true});t('other user cannot toggle my availability (404)',r.status===404,r);
    // customer books a scheduled ride
    const at=new Date(Date.now()+40*60000).toISOString();
    r=await api('POST','/api/v8/rides/quote',C.tok,{vehicle_class:'Auto',zone:'Bengaluru preview',mode:'scheduled',scheduled_at:at,pickup:'MG Road metro gate',destination:'Indiranagar 100ft Road',payment:'cash',accessibility:'none'});
    t('quote ok',r.status===200&&r.json.code,r);const qc=r.json.code;
    r=await api('POST','/api/v8/rides/bookings',C.tok,{quote_code:qc,request_key:'k'.repeat(24)});t('booking ok',r.status===200&&r.json.ride&&r.json.ride.state==='requested',r);
    const code=r.json.ride.code;
    // unrelated users cannot read / act
    r=await api('GET','/api/v8/rides/'+code,X.tok);t('non-party cannot read ride (404)',r.status===404,r);
    r=await api('POST','/api/v8/rides/'+code+'/start',X.tok,{pin:'1234'});t('non-party cannot start (404)',r.status===404,r);
    r=await api('POST','/api/v8/rides/'+code+'/accept',C.tok);t('customer cannot accept own ride',r.status===409||r.status===403,r);
    r=await api('POST','/api/v8/rides/'+code+'/accept',N.tok);t('unapproved cannot accept',r.status===403||r.status===409,r);
    // driver accepts
    r=await api('GET','/api/v8/rides',D.tok);t('driver sees offer',Array.isArray(r.json.offers)&&r.json.offers.some(o=>o.code===code),r.json.offers);
    r=await api('POST','/api/v8/rides/'+code+'/accept',D.tok);t('driver accepts',r.status===200&&r.json.ride.state==='accepted'&&r.json.ride.side==='driver',r);
    r=await api('POST','/api/v8/rides/'+code+'/accept',X.tok);t('second driver cannot also accept',r.status===409||r.status===403||r.status===404,r);
    r=await api('GET','/api/v8/rides/'+code,D.tok);t('pickup hidden until both consent',r.json.ride.pickup===undefined&&r.json.ride.pin===undefined,r.json.ride);
    r=await api('POST','/api/v8/rides/'+code+'/start',D.tok,{pin:'1234'});t('start before consent blocked (409)',r.status===409,r);
    const F=r.json&&null;const cfg=(await api('GET','/api/v8/rides/config',D.tok)).json;
    r=await api('GET','/api/v8/rides/'+code,D.tok);const dFields=r.json.ride.consent_fields;r=await api('GET','/api/v8/rides/'+code,C.tok);const cFields=r.json.ride.consent_fields;
    r=await api('POST','/api/v8/rides/'+code+'/consent',D.tok,{fields:['wrong']});t('consent with wrong fields rejected',r.status===400,r);
    r=await api('POST','/api/v8/rides/'+code+'/consent',D.tok,{fields:dFields});t('driver consents',r.status===200,r);
    r=await api('POST','/api/v8/rides/'+code+'/consent',C.tok,{fields:cFields});t('customer consents',r.status===200,r);
    r=await api('GET','/api/v8/rides/'+code,C.tok);const pin=r.json.ride.pin;t('customer gets pin, driver does not',/^\d{4}$/.test(pin||''),r.json.ride);
    r=await api('GET','/api/v8/rides/'+code,D.tok);t('driver response has no pin',r.json.ride.pin===undefined&&r.json.ride.pickup!==undefined,r.json.ride);
    r=await api('POST','/api/v8/rides/'+code+'/start',C.tok,{pin});t('customer cannot start',r.status===409,r);
    r=await api('POST','/api/v8/rides/'+code+'/complete',D.tok);t('cannot complete before start (409)',r.status===409,r);
    // scheduled 40min out: start allowed only within 15min of time
    r=await api('POST','/api/v8/rides/'+code+'/start',D.tok,{pin});t('start too early (409 TOO_EARLY)',r.status===409&&r.json.code==='TOO_EARLY',r);
    await pool.query(`UPDATE howdi_rides SET quote=jsonb_set(quote,'{scheduled_at}',to_jsonb($2::text)) WHERE code=$1`,[code,new Date(Date.now()-60000).toISOString()]);
    r=await api('POST','/api/v8/rides/'+code+'/start',D.tok,{pin:'0000'===pin?'1111':'0000'});t('wrong pin rejected',r.status===400,r);
    r=await api('POST','/api/v8/rides/'+code+'/start',D.tok,{pin});t('driver starts with right pin',r.status===200&&r.json.ride.state==='in_trip',r);
    r=await api('POST','/api/v8/rides/'+code+'/complete',C.tok);t('customer cannot complete',r.status===409,r);
    r=await api('POST','/api/v8/rides/'+code+'/complete',D.tok);t('driver completes',r.status===200&&r.json.ride.state==='completed',r);
    r=await api('POST','/api/v8/rides/'+code+'/cash',C.tok);t('customer cannot record cash',r.status===409,r);
    r=await api('POST','/api/v8/rides/'+code+'/cash',D.tok);t('driver records cash',r.status===200&&r.json.ride.payment_state==='paid',r);
    r=await api('GET','/api/v8/rides',D.tok);const mine=r.json.rides.find(x=>x.code===code);
    t('list shows completed driver ride with ledger',mine&&mine.side==='driver'&&mine.state==='completed'&&mine.ledger.some(l=>l.kind==='collection'&&l.created_at),mine);
    t('driver list leaks no email/phone',!/@example\.test/.test(r.text),r.text.slice(0,200));
    // Batch 18: trip history, completion record, ratings (own trips only)
    r=await api('GET','/api/v8/rides/history');t('anon history 401',r.status===401,r);
    r=await api('GET','/api/v8/rides/history',C.tok);const h=r.json.trips&&r.json.trips.find(x=>x.code===code);
    t('customer history has completed trip with completion time',r.status===200&&h&&h.state==='completed'&&h.side==='customer'&&!!h.completed_at&&h.can_rate===true&&h.my_rating===null,r.json);
    t('history hides addresses',!/MG Road|Indiranagar/.test(r.text),r.text.slice(0,200));
    r=await api('GET','/api/v8/rides/history',X.tok);t('non-party history empty',r.status===200&&r.json.trips.length===0,r.json);
    r=await api('POST','/api/v8/rides/'+code+'/rating',X.tok,{stars:5});t('non-party cannot rate (404)',r.status===404,r);
    r=await api('POST','/api/v8/rides/'+code+'/rating',C.tok,{stars:9});t('bad stars rejected',r.status===400,r);
    r=await api('POST','/api/v8/rides/'+code+'/rating',C.tok,{stars:4});t('customer rates',r.status===200&&r.json.saved===true,r);
    r=await api('POST','/api/v8/rides/'+code+'/rating',D.tok,{stars:5});t('driver rates',r.status===200,r);
    r=await api('GET','/api/v8/rides/ratings',D.tok);t('driver received 4 from customer, gave 5',r.status===200&&r.json.received.count===1&&r.json.received.average===4&&r.json.given.length===1&&r.json.given[0].stars===5,r.json);
    t('ratings do not name the rater',!/Cust|user_id/.test(r.text),r.text.slice(0,200));
    r=await api('GET','/api/v8/rides/ratings',X.tok);t('other user sees no ratings',r.json.received.count===0&&r.json.given.length===0,r.json);
    r=await api('GET','/api/v8/rides/history',C.tok);t('history shows my rating, no longer rateable',r.json.trips.find(x=>x.code===code).my_rating===4&&r.json.trips.find(x=>x.code===code).can_rate===false,r.json);
    r=await api('GET','/api/v8/rides/cases');t('anon cases 401',r.status===401,r);
    r=await api('POST','/api/v8/rides/'+code+'/support',C.tok,{kind:'lost_item',reason:'Left a bag in the auto'});t('customer opens a case',r.status<300,r);
    r=await api('GET','/api/v8/rides/cases',C.tok);t('customer sees own open case',r.status===200&&r.json.cases.length>=1&&r.json.cases[0].ride_code===code&&r.json.cases[0].state==='open'&&r.json.cases[0].resolution===null,r.json);
    r=await api('GET','/api/v8/rides/cases',X.tok);t('non-party sees no cases',r.status===200&&r.json.cases.length===0,r.json);
    t('no unhandled errors in log',!/TypeError|ReferenceError|does not exist/.test(log),log.split('\n').filter(l=>/TypeError|ReferenceError|does not exist/.test(l)).slice(0,3));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`rides-driver-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
