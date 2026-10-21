#!/usr/bin/env node
// Integration-prep checks on a disposable PostgreSQL: (A) howdi_v8_ledger migration on fresh/legacy databases,
// (B) legacy /api/connect/creator-dashboard cross-user authorization (session identity, never a client userId).
//   IP_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/integration-prep-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {ensureLedgerSchema}=require('../../ledger-v8-schema.cjs');
const base0=process.env.IP_PG_URL;if(!base0){console.error('IP_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const dbs=[];
  const mkdb=async(tag)=>{const n=`howdi_ip_${tag}_${process.pid}`;await admin.query(`CREATE DATABASE "${n}"`);dbs.push(n);return new Pool({connectionString:withDb(n)});};
  const cols=async(p)=>(await p.query(`SELECT column_name FROM information_schema.columns WHERE table_name='howdi_v8_ledger'`)).rows.map(r=>r.column_name);
  // ---------- A: ledger migration
  let p=await mkdb('fresh');let r=await ensureLedgerSchema(p);
  t('fresh: created with all columns + unique index',r.created&&r.uniqueIndex==='created',r);
  const fc=await cols(p);t('fresh has every column',['id','txn_code','user_id','direction','amount','kind','counterparty_user_id','reference','note','status','created_at'].every(c=>fc.includes(c)),fc);
  await p.query(`INSERT INTO howdi_v8_ledger(txn_code,user_id,direction,amount,kind) VALUES('T1',1,'CREDIT',5,'WORKS_EARNING')`);
  let dupBlocked=false;try{await p.query(`INSERT INTO howdi_v8_ledger(txn_code,user_id,direction,amount,kind) VALUES('T1',1,'CREDIT',5,'WORKS_EARNING')`);}catch{dupBlocked=true;}t('fresh: duplicate txn_code rejected',dupBlocked);
  r=await ensureLedgerSchema(p);t('re-run is a no-op',r.created===false&&r.addedColumns.length===0&&r.uniqueIndex==='exists',r);
  t('re-run kept data',Number((await p.query(`SELECT COUNT(*) n FROM howdi_v8_ledger`)).rows[0].n)===1);
  await p.end();
  // legacy: older minimal shape with data, no duplicates
  p=await mkdb('legacy');await p.query(`CREATE TABLE howdi_v8_ledger(txn_code TEXT, user_id BIGINT, direction TEXT, amount NUMERIC(14,2), kind TEXT, created_at TIMESTAMPTZ DEFAULT NOW())`);
  await p.query(`INSERT INTO howdi_v8_ledger(txn_code,user_id,direction,amount,kind) VALUES('L1',7,'CREDIT',100,'WORKS_EARNING'),('L2',7,'DEBIT',40,'WORKS_PAYOUT')`);
  r=await ensureLedgerSchema(p);
  t('legacy: missing columns added, existing kept',r.created===false&&['counterparty_user_id','reference','note','status'].every(c=>r.addedColumns.includes(c))&&!r.addedColumns.includes('txn_code'),r);
  const lr=(await p.query(`SELECT txn_code,amount::text a,status,reference FROM howdi_v8_ledger ORDER BY txn_code`)).rows;
  t('legacy: rows intact, status defaulted COMPLETED',lr.length===2&&lr[0].a==='100.00'&&lr[0].status==='COMPLETED'&&lr[0].reference===null,lr);
  t('legacy (clean): unique index created',r.uniqueIndex==='created',r);
  // the exact SQL Works/Learn/Me run now succeeds on the migrated legacy table
  let okSql=true;try{await p.query(`INSERT INTO howdi_v8_ledger(txn_code,user_id,direction,amount,kind,counterparty_user_id,reference,note) VALUES('L3',7,'CREDIT',9,'WORKS_EARNING',8,'BKG-1','n')`);await p.query(`SELECT txn_code,direction,amount,kind,reference,note,status,created_at FROM howdi_v8_ledger WHERE user_id=7 AND kind IN ('WORKS_EARNING','WORKS_PAYOUT') ORDER BY created_at DESC LIMIT 40`);}catch(e){okSql=false;console.log(e.message);}t('legacy: app SQL works after migration',okSql);
  await p.end();
  // legacy with duplicate txn_code: must not block, must not delete
  p=await mkdb('dirty');await p.query(`CREATE TABLE howdi_v8_ledger(txn_code VARCHAR(40), user_id BIGINT, amount NUMERIC(14,2))`);
  await p.query(`INSERT INTO howdi_v8_ledger VALUES('D1',1,1),('D1',1,2)`);
  r=await ensureLedgerSchema(p);t('dirty legacy: startup not blocked, unique skipped, no rows removed',r.uniqueIndex==='skipped-duplicates'&&Number((await p.query(`SELECT COUNT(*) n FROM howdi_v8_ledger`)).rows[0].n)===2,r);
  r=await ensureLedgerSchema(p);t('dirty legacy re-run still safe',r.created===false&&r.addedColumns.length===0,r);
  await p.end();
  // ---------- B: creator-dashboard IDOR on the real server
  const db=`howdi_ip_srv_${process.pid}`;await admin.query(`CREATE DATABASE "${db}"`);dbs.push(db);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const B='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'ip',NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',d=>{log+=d;});srv.stderr.on('data',d=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(B+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}t('server up',up,log.slice(-300));
  const api=async(m,pth,tok)=>{const r=await fetch(B+pth,{method:m,headers:{...(tok?{authorization:'Bearer '+tok}:{})}});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'ip'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok};};
  try{
    const A=await mk('Alice Creator'),Bo=await mk('Bob Other'),C=await mk('Carol Subscriber');
    await pool.query(`INSERT INTO howdi_connect_creator_plans(creator_user_id,plan_name,price) VALUES($1,'Alice Secret Plan',499)`,[A.id]);
    await pool.query(`INSERT INTO howdi_connect_creator_subscriptions(creator_user_id,subscriber_user_id,plan_id,status,amount,current_period_start,current_period_end) SELECT $1,$2,id,'ACTIVE',499,NOW(),NOW()+interval '30 days' FROM howdi_connect_creator_plans WHERE creator_user_id=$1`,[A.id,C.id]);
    const room=(await pool.query(`INSERT INTO howdi_connect_communities(owner_user_id,community_type,name) VALUES($1,'LIVE','Alice Live') RETURNING id`,[A.id])).rows[0].id;
    let r=await api('GET','/api/connect/creator-dashboard');t('anonymous -> 401',r.status===401,r);
    r=await api('GET',`/api/connect/creator-dashboard?userId=${A.id}`);t('anonymous with userId -> 401',r.status===401,r);
    r=await api('GET','/api/connect/creator-dashboard',A.tok);t('owner sees own plan + member',r.status===200&&/Alice Secret Plan/.test(r.text)&&/Carol Subscriber/.test(r.text),r.text.slice(0,200));
    for(const q of [`userId=${A.id}`,`user_id=${A.id}`,`viewerId=${A.id}`,`userId=${A.id}&user_id=${A.id}`]){r=await api('GET','/api/connect/creator-dashboard?'+q,Bo.tok);t(`other user with ?${q} sees nothing of Alice`,r.status===200&&!/Alice Secret Plan|Carol Subscriber|499/.test(r.text),r.text.slice(0,200));}
    r=await api('GET','/api/connect/creator-dashboard',Bo.tok);t('other user gets own (empty) dashboard',r.status===200&&(r.json.plan===null||r.json.plan===undefined)&&!/Carol/.test(r.text),r.json);
    r=await api('GET','/api/connect/creator-dashboard?userId='+A.id,'bogus');t('invalid token -> 401',r.status===401,r);
    r=await api('GET',`/api/connect/live/${room}/creator-dashboard`);t('live dashboard anonymous -> 401',r.status===401,r);
    r=await api('GET',`/api/connect/live/${room}/creator-dashboard?userId=${A.id}`,Bo.tok);t('live dashboard: other user forging userId -> 403',r.status===403,r);
    r=await api('GET',`/api/connect/live/${room}/creator-dashboard`,A.tok);t('live dashboard: host -> 200',r.status===200,r);
    t('no server errors',!/TypeError|ReferenceError|does not exist/.test(log),log.split('\n').filter(l=>/TypeError|ReferenceError|does not exist/.test(l)).slice(0,3));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();for(const d of dbs)await admin.query(`DROP DATABASE IF EXISTS "${d}" WITH (FORCE)`);await admin.end();
  console.log(`integration-prep-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
