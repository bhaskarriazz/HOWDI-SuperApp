#!/usr/bin/env node
// Creator Studio insights (C15-AN1): boots the REAL backend/server.js on a DISPOSABLE database; synthetic data only.
//   CI_PG_URL=postgresql://postgres@127.0.0.1:54329/ci_test node backend/tests/creator-insights-pg/run.cjs
const {spawn}=require('node:child_process');const net=require('node:net');const path=require('node:path');const crypto=require('node:crypto');
const {Pool}=require('pg');
const PG=process.env.CI_PG_URL;if(!PG){console.error('CI_PG_URL is required (disposable PostgreSQL database).');process.exit(2);}
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ck=(n,c,x)=>{if(c){pass++;console.log('PASS  '+n);}else{fail++;console.log('FAIL  '+n+(x?' | '+x:''));}};
(async()=>{
  const port=await freePort(),base=`http://127.0.0.1:${port}`;
  const env={...process.env,DATABASE_URL:PG,PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test'};delete env.ADMIN_USERNAME;delete env.ADMIN_PASSWORD;
  const server=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env,stdio:['ignore','pipe','pipe']});
  let log='';server.stdout.on('data',d=>{log+=d;});server.stderr.on('data',d=>{log+=d;});
  let up=false;for(let i=0;i<120&&!up;i++){await sleep(1000);if(server.exitCode!==null)break;try{up=(await fetch(base+'/api/health')).ok;}catch{}}
  if(!up){console.error('server did not start:\n'+log.slice(-2000));server.kill();process.exit(2);}
  await sleep(5000);
  const pool=new Pool({connectionString:PG});
  const mk=async(name)=>{const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,name+crypto.randomBytes(3).toString('hex')+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),'CI-'+crypto.randomBytes(4).toString('hex'),'CIM-'+crypto.randomBytes(4).toString('hex')])).rows[0];const token='tok-'+crypto.randomBytes(8).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,token]);return {id:String(u.id),token};};
  const vibe=async(uid,cap,del=false)=>(await pool.query(`INSERT INTO vibes(creator_user_id,caption,status,visibility,published_at,deleted_at) VALUES($1,$2,'published','public',NOW(),$3) RETURNING id`,[uid,cap,del?new Date():null])).rows[0].id;
  const ev=(vid,type,daysAgo)=>pool.query(`INSERT INTO vibe_events(vibe_id,user_id,event_type,created_at) VALUES($1,'viewer-x',$2,NOW()-($3::int*INTERVAL '1 day'))`,[vid,type,daysAgo]);
  const A=await mk('Asha'),B=await mk('Ravi');
  const a1=await vibe(A.id,'Coaster'),a2=await vibe(A.id,'Blanket'),aDel=await vibe(A.id,'Deleted',true),b1=await vibe(B.id,'Ravi pot');
  for(let i=0;i<3;i++)await ev(a1,'play',1); await ev(a2,'play',2); await ev(a1,'play',10); await ev(a1,'impression',1); await ev(a1,'complete',1); await ev(aDel,'play',1);
  for(let i=0;i<9;i++)await ev(b1,'play',1);
  await pool.query(`INSERT INTO vibe_follows(follower_user_id,creator_user_id,created_at) VALUES('f1',$1,NOW()-INTERVAL '2 day'),('f2',$1,NOW()-INTERVAL '20 day'),('f3',$2,NOW())`,[A.id,B.id]);
  const get=async(p,t)=>{const r=await fetch(base+p,{headers:t?{authorization:'Bearer '+t}:{}});let j=null;try{j=await r.json();}catch{}return {s:r.status,j};};
  const snap=async()=>JSON.stringify([(await pool.query('SELECT COUNT(*) FROM vibe_events')).rows,(await pool.query('SELECT COUNT(*) FROM vibe_follows')).rows,(await pool.query('SELECT COUNT(*) FROM vibes')).rows]);
  const before=await snap();
  let r=await get('/api/v1/vibes/mine/insights');ck('signed-out → 401',r.s===401);
  r=await get('/api/v1/vibes/mine/insights','not-a-token');ck('invalid token → 401',r.s===401);
  r=await get('/api/v1/vibes/mine/insights',A.token);
  ck('200 for own session',r.s===200&&r.j?.status==='success',JSON.stringify(r.j));
  ck('views = own plays in 7 days only (3+1; not impression/complete/old/deleted/other creator)',r.j?.views===4,'got '+r.j?.views);
  ck('vibesViewed = 2',r.j?.vibesViewed===2);
  ck('newFollowers = 1 (20-day-old and other creator excluded)',r.j?.newFollowers===1,'got '+r.j?.newFollowers);
  ck('topVibes ranked, own only',Array.isArray(r.j?.topVibes)&&r.j.topVibes[0]?.id===a1&&r.j.topVibes[0].views===3&&r.j.topVibes.every(t=>t.id!==b1&&t.id!==aDel));
  ck('members is null (not counted)',r.j&&r.j.members===null);
  r=await get('/api/v1/vibes/mine/insights',B.token);ck('other creator sees only their own (9 views, 1 follower)',r.j?.views===9&&r.j?.newFollowers===1);
  r=await get(`/api/v1/vibes/mine/insights?days=30&userId=${B.id}`,A.token);ck('client userId param ignored; days=30 widens window',r.j?.views===5&&r.j?.days===30,JSON.stringify(r.j));
  r=await get('/api/v1/vibes/mine/insights?days=9999',A.token);ck('days clamped to 30',r.j?.days===30);
  r=await get('/api/v1/vibes/mine/insights?days=abc',A.token);ck('bad days → default 7',r.j?.days===7);
  const rp=await fetch(base+'/api/v1/vibes/mine/insights',{method:'POST',headers:{authorization:'Bearer '+A.token,'content-type':'application/json'},body:'{}'});ck('POST does not mutate (not routed as insights)',(await snap())===before);
  ck('reads changed no rows',(await snap())===before);
  await pool.end();server.kill();console.log(`Creator insights suite: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
