#!/usr/bin/env node
// Candidate default-posture gates on the real server (no org env, no preview env, mock Spark): Shop S3 closure, HPay, ADM-S0,
// School OS default-disabled, Spark real-AI off, Quick Start opt-in (source), cross-user authorization on Connect/Spark/Move/Work/Learn.
//   IP_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/integration-prep-pg/gates.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const fs=require('node:fs');
const base0=process.env.IP_PG_URL;if(!base0){console.error('IP_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_gates_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const B='http://127.0.0.1:'+port;let log='';
  const env={...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'g',NODE_ENV:'test',OPENAI_API_KEY:''};
  for(const k of ['HOWDI_ORG_ACTIVE_KINDS','HOWDI_ORG_DATABASE_URL','HOWDI_WORKS_PREVIEW','HOWDI_RIDES_PREVIEW','HOWDI_PREVIEW_SANDBOX','HOWDI_V8_CUSTOMER_PREVIEW','SPARK_PROVIDER'])delete env[k];
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env,stdio:['ignore','pipe','pipe']});srv.stdout.on('data',d=>{log+=d;});srv.stderr.on('data',d=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(B+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}t('server up',up,log.slice(-300));
  const api=async(m,p,tok,body,h)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(h||{}),...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'g'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[u.id,'g_'+tag]);return {id:Number(u.id),tok,handle:'g_'+tag};};
  try{
    const A=await mk('Alice'),Bo=await mk('Bob');
    // ---- Shop S3 closure active (default posture)
    let r=await api('POST','/api/orders',A.tok,{});t('S3: POST /api/orders closed',r.status===404&&r.json&&r.json.code==='SHOP_FEATURE_DISABLED',r);
    r=await api('POST','/api/orders/123/cancel',A.tok,{});t('S3: order cancel closed',r.status===404&&r.json&&r.json.code==='SHOP_FEATURE_DISABLED',r);
    r=await api('GET','/api/v8/shop/anything',A.tok);t('S3: /api/v8/shop refused',r.status===404&&r.json.code==='SHOP_FEATURE_DISABLED',r);
    r=await api('POST','/api/v8/vendor/products',A.tok,{});t('S3: /api/v8/vendor refused',r.status===404&&r.json.code==='SHOP_FEATURE_DISABLED',r);
    r=await api('POST','/api/v1/vibes/checkout-journey/start',A.tok,{});t('S3: Vibes checkout-journey/start closed',r.status===404||r.status===503||r.status===403,r);
    r=await api('POST','/api/vendor/orders/1/ship',A.tok,{});t('S3: vendor order write closed',r.status===404&&r.json&&r.json.code==='SHOP_FEATURE_DISABLED',r);
    // ---- HPay
    r=await api('GET','/api/v8/hpay/wallet',A.tok);t('HPay v8 unavailable 503',r.status===503&&r.json.code==='HPAY_UNAVAILABLE',r);
    // ---- ADM-S0
    for(const [m,p] of [['POST','/api/v1/vibes/admin/commerce/cart-abandonment-scan'],['GET','/api/v1/vibes/admin/commerce-integrity/dashboard'],['POST','/api/v1/vibes/admin/commerce-integrity/scan'],['POST','/api/v1/vibes/admin/commerce/reconcile-orders']]){r=await api(m,p,null,m==='POST'?{}:undefined,{'x-howdi-admin-token':'any-non-empty-value'});t(`ADM-S0: ${p} rejects presence-only token`,r.status===401,r);r=await api(m,p,A.tok,m==='POST'?{}:undefined,{'x-howdi-admin-token':'x'});t(`ADM-S0: ${p} rejects customer bearer`,r.status===401,r);}
    r=await api('GET','/api/admin/v1/org/tenants',A.tok);t('Admin org API needs admin session',r.status===401||r.status===403,r);
    // ---- School OS default-disabled
    r=await api('GET','/api/v8/school/overview',A.tok);t('School OS: not ready by default (503)',r.status===503&&r.json.code==='ORG_NOT_READY',r);
    r=await api('GET','/api/v8/school/overview');t('School OS: anonymous refused',[401,503].includes(r.status),r);
    const T_=require('../../org/org-tenants.cjs');t('School OS: not an active kind unless enabled',T_.ACTIVE_KINDS.has('school')===false&&T_.ACTIVE_KINDS.has('store')===true);
    // ---- Spark: mock only, real AI off
    r=await api('GET','/api/v8/spark/status',A.tok);t('Spark: mock provider, real_ai=false by default',r.status===200&&r.json.provider==='mock'&&r.json.real_ai===false,r.json);
    r=await api('GET','/api/v8/spark/status');t('Spark: anonymous 401',r.status===401,r);
    // ---- Work/Move/Learn default gates (preview off): honest refusals, no data
    r=await api('GET','/api/v8/works/worker/me',A.tok);t('Work: preview-gated by default (404)',r.status===404,r);
    r=await api('GET','/api/v8/rides',A.tok);t('Move: preview-gated by default (404)',r.status===404,r);
    r=await api('GET','/api/v8/learn/courses',A.tok);t('Learn: preview-gated by default (404)',r.status===404,r);
    // ---- Connect cross-user: conversations & search
    r=await api('GET','/api/connect/conversations');t('Connect: conversations need sign-in',r.status===401,r);
    r=await api('GET','/api/users/search?q=g_',null);t('Connect: people search needs sign-in',r.status===401,r);
    r=await api('GET','/api/users/search?q='+encodeURIComponent('example.test'),A.tok);t('Connect: people search does not match email',r.status===200&&(r.json.users||r.json.items||r.json.results||[]).length===0,r.text.slice(0,200));
    r=await api('POST','/api/v8/spark/conversations',A.tok,{});const code=r.json&&r.json.conversation&&r.json.conversation.code;t('Spark: create chat',r.status===201&&!!code,r);
    r=await api('GET','/api/v8/spark/conversations/'+code,Bo.tok);t('Spark: other user cannot read my chat',r.status===404,r);
    // ---- Quick Start opt-in: no auto-launch references outside its own module/registry
    const src=(f)=>fs.readFileSync(path.join(__dirname,'../../../apps/customer/src',f),'utf8');
    const refs=[];const walk=(d)=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(/\.(jsx?|mjs)$/.test(e.name)&&!/home\/extra\/(quick\.jsx|index\.js)$/.test(p)&&/["']Q01["']|QS_KEY|howdi\.zen\.quickstart/.test(fs.readFileSync(p,'utf8')))refs.push(p);}};walk(path.join(__dirname,'../../../apps/customer/src'));
    t('Quick Start: nothing outside quick.jsx/registry launches Q01 or reads its state',refs.length===0,refs);
    t('no server errors',!/TypeError|ReferenceError|does not exist/.test(log),log.split('\n').filter(l=>/TypeError|ReferenceError|does not exist/.test(l)).slice(0,3));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`candidate-gates: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
