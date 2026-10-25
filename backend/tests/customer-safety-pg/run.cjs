#!/usr/bin/env node
// Safety hardening: Connect report + Space block routes are session-only; /api/v8/safety (blocks, reports) end to end.
//   SAFETY_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/customer-safety-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.SAFETY_PG_URL;if(!base0){console.error('SAFETY_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_safety_${process.pid}`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:'sf-shared',ADMIN_PASSWORD:'sf-pw-'+crypto.randomBytes(6).toString('hex')},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  let n=0;const mkU=async(name,handle)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id`,[name,'sf'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2)`,[u.id,handle]);return {id:Number(u.id),tok,handle};};
  const call=async(m,p,c,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(c&&c.tok?{authorization:'Bearer '+c.tok}:{})},body:body===undefined||m==='GET'||m==='DELETE'?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x);}catch{}return {status:r.status,json:j,text:x};};
  try{
    const A=await mkU('Asha Alpha','asha_a'),B=await mkU('Bala Beta','bala_b'),C=await mkU('Chitra Gamma','chitra_c');
    const OUT=null;
    // ---- signed out: every safety route is 401
    for(const [m,p,b] of [['GET','/api/v8/safety/blocks'],['POST','/api/v8/safety/blocks',{username:'bala_b'}],['DELETE','/api/v8/safety/blocks/bala_b'],['POST','/api/v8/safety/reports',{username:'bala_b',reason:'SCAM'}]]){const r=await call(m,p,OUT,b);t(`signed out ${m} ${p} -> 401`,r.status===401&&r.json.code==='SIGN_IN_REQUIRED',r.status);}
    // ---- blocks
    let r=await call('GET','/api/v8/safety/blocks',A);t('empty block list',r.status===200&&Array.isArray(r.json.blocks)&&r.json.blocks.length===0,r.text);
    await pool.query(`INSERT INTO howdi_connect_follows(follower_user_id,following_user_id) VALUES($1,$2),($2,$1)`,[A.id,B.id]);
    r=await call('POST','/api/v8/safety/blocks',A,{username:'@Bala_B'});t('block by @username (case-insensitive)',r.status===200&&r.json.blocked===true&&r.json.handle==='bala_b',r.text);
    t('follow links removed both ways',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_follows WHERE follower_user_id IN ($1,$2) AND following_user_id IN ($1,$2)`,[A.id,B.id])).rows[0].c===0);
    r=await call('POST','/api/v8/safety/blocks',A,{username:'bala_b'});t('blocking again is idempotent (200, one row)',r.status===200&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1`,[A.id])).rows[0].c===1,r.status);
    r=await call('GET','/api/v8/safety/blocks',A);t('list shows handle + name, no ids or internal fields',r.json.blocks.length===1&&r.json.blocks[0].handle==='bala_b'&&r.json.blocks[0].name==='Bala Beta'&&Object.keys(r.json.blocks[0]).sort().join()==='handle,name,since'&&!/user_id|"id"/.test(r.text),r.text);
    r=await call('GET','/api/v8/safety/blocks',B);t("the blocked person's list is empty (blocks are private)",r.json.blocks.length===0,r.text);
    r=await call('GET','/api/v8/safety/blocks?userId='+B.id,A);t('userId query parameter is ignored',r.json.blocks.length===1&&r.json.blocks[0].handle==='bala_b',r.text);
    r=await call('POST','/api/v8/safety/blocks',A,{username:'asha_a'});t("can't block yourself (400)",r.status===400&&r.json.code==='CANNOT_BLOCK_SELF',r.text);
    r=await call('POST','/api/v8/safety/blocks',A,{username:'nobody_here'});t('unknown username 404',r.status===404&&r.json.code==='NOT_FOUND',r.text);
    r=await call('POST','/api/v8/safety/blocks',A,{username:'a b;drop'});t('malformed username 400',r.status===400&&r.json.code==='INVALID_USERNAME',r.text);
    r=await call('POST','/api/v8/safety/blocks',A,{username:'chitra_c',userId:B.id,blocker_user_id:B.id});t('a body user id cannot make someone else block',r.status===200&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2`,[B.id,C.id])).rows[0].c===0,r.text);
    r=await call('DELETE','/api/v8/safety/blocks/chitra_c',A);t('unblock',r.status===200&&r.json.blocked===false&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2`,[A.id,C.id])).rows[0].c===0,r.text);
    r=await call('DELETE','/api/v8/safety/blocks/chitra_c',A);t('unblocking again is idempotent',r.status===200,r.status);
    r=await call('DELETE','/api/v8/safety/blocks/bala_b',C);t("someone else's unblock does not remove A's block",r.status===200&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2`,[A.id,B.id])).rows[0].c===1,r.text);
    // ---- reports (v8)
    r=await call('POST','/api/v8/safety/reports',A,{username:'chitra_c',reason:'NOPE'});t('unknown reason 400',r.status===400&&r.json.code==='INVALID_REASON',r.text);
    r=await call('POST','/api/v8/safety/reports',A,{username:'asha_a',reason:'SCAM'});t("can't report yourself",r.status===400&&r.json.code==='CANNOT_REPORT_SELF',r.text);
    r=await call('POST','/api/v8/safety/reports',A,{username:'ghost_x',reason:'SCAM'});t('unknown profile 404',r.status===404,r.text);
    r=await call('POST','/api/v8/safety/reports',A,{username:'chitra_c',reason:'scam',details:'Asked me to pay a "fee" first',userId:B.id,reporter_user_id:B.id});
    t('report accepted (201), reporter is the session user even if a body id is sent',r.status===201&&r.json.reported===true&&r.json.blocked===false,r.text);
    const q=(await pool.query(`SELECT reporter_user_id,target_user_id,entity_type,entity_id,reason,status FROM howdi_connect_trust_moderation_queue WHERE entity_id='chitra_c'`)).rows;
    t('queued once: reporter = A, target = C, PROFILE by handle, OPEN',q.length===1&&Number(q[0].reporter_user_id)===A.id&&Number(q[0].target_user_id)===C.id&&q[0].entity_type==='PROFILE'&&q[0].reason==='SCAM'&&q[0].status==='OPEN',q);
    t('response carries no ids',!/reporter|target_user|"id"/.test(r.text),r.text);
    r=await call('POST','/api/v8/safety/reports',A,{username:'chitra_c',reason:'SCAM'});t('repeat report: already reported, not queued twice',r.status===200&&r.json.already_reported===true&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_trust_moderation_queue WHERE entity_id='chitra_c'`)).rows[0].c===1,r.text);
    r=await call('POST','/api/v8/safety/reports',B,{username:'chitra_c',reason:'HARASSMENT',also_block:true});t('report + also_block blocks on the account',r.status===201&&r.json.blocked===true&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2`,[B.id,C.id])).rows[0].c===1,r.text);
    // ---- legacy Connect report route is session-only now
    r=await call('POST','/api/connect/trust-moderation/report',OUT,{userId:A.id,entityType:'POST',entityId:'55',reason:'SPAM'});t('legacy report: signed out with a userId -> 401',r.status===401,r.status);
    r=await call('POST','/api/connect/trust-moderation/report',A,{userId:B.id,entityType:'POST',entityId:'55',reason:'SPAM'});
    const lq=(await pool.query(`SELECT reporter_user_id FROM howdi_connect_trust_moderation_queue WHERE entity_type='POST' AND entity_id='55'`)).rows;
    t('legacy report: a spoofed body userId is ignored (reporter = session user)',r.status===201&&lq.length===1&&Number(lq[0].reporter_user_id)===A.id,{s:r.status,lq});
    r=await call('POST','/api/connect/trust-moderation/report',A,{entityType:'POST',entityId:'55',reason:'SPAM'});t('legacy report: duplicate open report is not queued twice',r.status===200&&r.json.already_reported===true,r.text);
    r=await call('POST','/api/connect/trust-moderation/report',A,{entityType:'drop table',entityId:'1',reason:'SPAM'});t('legacy report: malformed entity type 400',r.status===400&&r.json.code==='INVALID_REPORT',r.text);
    r=await call('POST','/api/connect/trust-moderation/report',A,{entityType:'POST',entityId:'',reason:'SPAM'});t('legacy report: missing entity 400',r.status===400,r.status);
    r=await call('POST','/api/connect/trust-moderation/report',A,{entityType:'POST',entityId:'56',reason:'SPAM',targetUserId:A.id});t("legacy report: can't target yourself (404)",r.status===404,r.status);
    let last;for(let i=100;i<125;i++){last=await call('POST','/api/connect/trust-moderation/report',C,{entityType:'POST',entityId:String(i),reason:'SPAM'});if(last.status===429)break;}
    t('legacy report: daily cap returns 429 DAILY_LIMIT',last.status===429&&last.json.code==='DAILY_LIMIT',last.text);
    t('cap holds the queue at 20 for that person',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_trust_moderation_queue WHERE reporter_user_id=$1`,[C.id])).rows[0].c===20);
    // ---- Space block/unblock: the Connect guard binds identity to the session (claimed ids are overwritten), so a non-host can never act as the host
    const sp=(await pool.query(`INSERT INTO howdi_connect_communities(owner_user_id,name) VALUES($1,'Weavers') RETURNING id`,[A.id])).rows[0].id;
    await pool.query(`INSERT INTO howdi_connect_space_blocks(community_id,blocked_user_id,blocked_by_user_id) VALUES($1,$2,$3)`,[sp,C.id,A.id]);
    r=await call('POST',`/api/connect/spaces/${sp}/block/${C.id}`,OUT,{userId:A.id});t('space block: signed out claiming to be the host -> 401',r.status===401,r.status);
    r=await call('POST',`/api/connect/spaces/${sp}/block/${B.id}`,B,{userId:A.id});t('space block: non-host claiming userId=host -> 403',r.status===403,r.status);
    r=await call('DELETE',`/api/connect/spaces/${sp}/block/${C.id}?userId=${A.id}`,B);t('space unblock: non-host with ?userId=host cannot remove the block',r.status===403&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_space_blocks WHERE community_id=$1`,[sp])).rows[0].c===1,r.status);
    r=await call('DELETE',`/api/connect/spaces/${sp}/block/${C.id}?userId=${A.id}`,OUT);t('space unblock: signed out -> 401',r.status===401,r.status);
    // ---- burst limiter on the new API
    let got429=false;for(let i=0;i<60&&!got429;i++){const x=await call('POST','/api/v8/safety/blocks',B,{username:'zz'});got429=x.status===429;}t('safety API burst limiter returns 429',got429);
  }catch(e){fail++;console.log('EXC',e&&e.stack||e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`customer-safety-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
