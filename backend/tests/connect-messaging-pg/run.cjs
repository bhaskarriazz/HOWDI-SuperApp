#!/usr/bin/env node
// Connect messaging (C11/C12) authorization + privacy suite. Boots the REAL backend/server.js on a DISPOSABLE database; synthetic data only.
//   MSG_PG_URL=postgresql://postgres@127.0.0.1:54330/msg_test node backend/tests/connect-messaging-pg/run.cjs
const {spawn}=require('node:child_process');const net=require('node:net');const path=require('node:path');const crypto=require('node:crypto');
const {Pool}=require('pg');
const PG=process.env.MSG_PG_URL;if(!PG){console.error('MSG_PG_URL is required (disposable PostgreSQL database).');process.exit(2);}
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
  const mk=async(name,handle)=>{const email=handle+'@example.test',phone='9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0');
    const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id,howdi_id,master_id`,[name,email,phone,'M-'+crypto.randomBytes(4).toString('hex'),'MM-'+crypto.randomBytes(4).toString('hex')])).rows[0];
    await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[u.id,handle]);
    const token='tok-'+crypto.randomBytes(8).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,token]);
    return {id:Number(u.id),token,email,phone,handle,howdiId:u.howdi_id,masterId:u.master_id};};
  const call=async(method,p,t,body)=>{const r=await fetch(base+p,{method,headers:{'content-type':'application/json',...(t?{authorization:'Bearer '+t}:{})},body:body===undefined?undefined:JSON.stringify(body)});const text=await r.text();let j=null;try{j=JSON.parse(text);}catch{}return {s:r.status,j,text};};
  const A=await mk('Asha Rao','asha_m1'),B=await mk('Ravi Kumar','ravi_m1'),C=await mk('Chitra Nair','chitra_m1');
  // --- conversation A<->B
  let r=await call('POST','/api/connect/conversations/username/ravi_m1/start',A.token,{});ck('A starts a direct chat with B (by @handle)',r.s===200,r.text.slice(0,200));
  const convId=Number(r.j?.conversation_id);ck('conversation id returned',Number.isFinite(convId)&&convId>0,r.text.slice(0,200));
  const cid=convId;
  // --- unauthenticated
  for(const [m,p] of [['GET','/api/connect/conversations'],['GET',`/api/connect/conversations/${cid}/messages`],['POST',`/api/connect/conversations/${cid}/messages`],['PATCH','/api/connect/messages/1'],['DELETE','/api/connect/messages/1'],['POST','/api/connect/messages/1/reaction']]){
    r=await call(m,p,null,m==='GET'?undefined:{messageText:'x',emoji:'👍'});ck(`signed-out ${m} ${p.replace(/\d+/g,'N')} → 401`,r.s===401,'got '+r.s);}
  // --- send + history
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{messageText:'Hello Ravi'});ck('A sends a message (201)',r.s===201,r.text.slice(0,200));
  const m1=r.j?.message?.id;
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{messageText:'Second one'});const m2=r.j?.message?.id;
  r=await call('GET','/api/connect/conversations',B.token);const row=(r.j?.conversations||[]).find(c=>Number(c.id)===cid);
  ck('B sees the conversation with unread_count 2',row&&row.unread_count===2,JSON.stringify(row));
  ck('list shows A as the other party, no email/phone/ids of A',row&&!JSON.stringify(row).includes(A.email)&&!JSON.stringify(row).includes(A.phone)&&row.public_username==='asha_m1');
  r=await call('GET','/api/connect/conversations',C.token);ck('stranger C sees no conversations',Array.isArray(r.j?.conversations)&&r.j.conversations.length===0);
  r=await call('GET',`/api/connect/conversations/${cid}/messages`,C.token);ck('stranger C cannot read thread → 403',r.s===403);
  ck('403 body leaks no message text',!/Hello Ravi|Second one/.test(r.text));
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,C.token,{messageText:'intrusion'});ck('stranger C cannot post → 403',r.s===403);
  r=await call('GET',`/api/connect/conversations/${cid}/messages`,A.token);
  ck('A reads history in order',r.s===200&&r.j.messages.map(m=>m.message_text||m.text||m.messageText).join('|')==='Hello Ravi|Second one',JSON.stringify(r.j?.messages?.map(m=>m.message_text||m.text)));
  ck('A: own messages not yet seen (no fabricated read receipt)',r.j.messages.every(m=>m.seen===false));
  ck('thread payload carries no email/phone',!r.text.includes(A.email)&&!r.text.includes(B.email)&&!r.text.includes(A.phone)&&!r.text.includes(B.phone));
  r=await call('GET','/api/connect/conversations',B.token);const afterOpen=(await call('GET','/api/connect/conversations',B.token)).j.conversations.find(c=>Number(c.id)===cid);
  r=await call('GET',`/api/connect/conversations/${cid}/messages`,B.token);ck('B opens thread (200)',r.s===200);
  const after=(await call('GET','/api/connect/conversations',B.token)).j.conversations.find(c=>Number(c.id)===cid);ck('opening the thread clears B unread to 0',after.unread_count===0);
  r=await call('GET',`/api/connect/conversations/${cid}/messages`,A.token);ck('after B read, A sees seen=true',r.j.messages.every(m=>m.seen===true));
  // --- edit / delete / react authorization
  r=await call('PATCH',`/api/connect/messages/${m1}`,B.token,{messageText:'tamper'});ck("B cannot edit A's message → 404",r.s===404);
  r=await call('PATCH',`/api/connect/messages/${m1}`,C.token,{messageText:'tamper'});ck("stranger cannot edit → 404",r.s===404);
  r=await call('DELETE',`/api/connect/messages/${m1}`,C.token);ck("stranger cannot delete → 404",r.s===404);
  r=await call('POST',`/api/connect/messages/${m1}/reaction`,C.token,{emoji:'👍'});ck('stranger cannot react → 403',r.s===403);
  r=await call('POST',`/api/connect/messages/${m1}/reaction`,B.token,{emoji:'👍'});ck('member B can react',r.s===200);
  r=await call('PATCH',`/api/connect/messages/${m1}`,A.token,{messageText:'Hello Ravi (edited)'});ck('A can edit own message',r.s===200&&r.j.message.edited_at!=null||r.s===200);
  // --- deleted / expired previews and unread
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{messageText:'secret text'});const m3=r.j?.message?.id;
  let l=(await call('GET','/api/connect/conversations',B.token)).j.conversations.find(c=>Number(c.id)===cid);ck('B: new message shows as unread 1 with preview text',l.unread_count===1&&l.last_message==='secret text');
  r=await call('DELETE',`/api/connect/messages/${m3}`,A.token);ck('A deletes own message',r.s===200);
  l=(await call('GET','/api/connect/conversations',B.token)).j.conversations.find(c=>Number(c.id)===cid);
  ck('deleted last message: preview blank + last_message_gone=true',l.last_message===''&&l.last_message_gone===true,JSON.stringify(l));
  ck('deleted message no longer counts as unread',l.unread_count===0,'unread '+l.unread_count);
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{messageText:'expiring',expireMode:'24 hours'});const m4=r.j?.message?.id;
  await pool.query(`UPDATE howdi_connect_messages SET expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1`,[m4]);
  l=(await call('GET','/api/connect/conversations',B.token)).j.conversations.find(c=>Number(c.id)===cid);
  ck('expired last message text is NOT returned by the list',!JSON.stringify(l).includes('expiring')&&l.last_message_gone===true,JSON.stringify(l));
  ck('expired message does not count as unread',l.unread_count===0);
  // --- attachment-only preview kind
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{attachmentType:'LINK',linkUrl:'https://example.com/a'});
  l=(await call('GET','/api/connect/conversations',B.token)).j.conversations.find(c=>Number(c.id)===cid);
  ck('link-only message → last_attachment_type LINK',r.s===201&&l.last_attachment_type==='LINK',r.text.slice(0,160)+' | '+JSON.stringify(l));
  // --- block enforcement
  await pool.query(`INSERT INTO howdi_connect_profile_blocks(blocker_user_id,blocked_user_id) VALUES($1,$2)`,[B.id,A.id]);
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{messageText:'after block'});ck('blocked sender cannot post → 403',r.s===403);
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,B.token,{messageText:'blocker posts'});ck('blocker cannot post either → 403',r.s===403);
  // --- voice notes / unsupported attachment stay rejected
  await pool.query(`DELETE FROM howdi_connect_profile_blocks`);
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{attachmentType:'AUDIO',attachmentMime:'audio/webm',attachmentData:'data:audio/webm;base64,AAAA'});ck('AUDIO (voice note) attachment rejected by server (400)',r.s===400,'got '+r.s+' '+r.text.slice(0,120));
  r=await call('POST',`/api/connect/conversations/${cid}/messages`,A.token,{attachmentType:'LINK',linkUrl:'javascript:alert(1)'});ck('javascript: link rejected (400)',r.s===400);
  // --- P1 correction: /api/users/search + /api/users/mention-search (auth required, no email/phone matching, public handles only)
  for(const ep of ['/api/users/search','/api/users/mention-search']){
    r=await call('GET',`${ep}?q=chitra`,null);ck(`${ep} signed-out → 401`,r.s===401,'got '+r.s);
    ck(`${ep} signed-out body leaks nothing`,!/chitra|example\.test|Chitra/i.test(r.text));
    r=await call('GET',`${ep}?q=chitra`,'bad-token');ck(`${ep} invalid token → 401`,r.s===401);
    r=await call('GET',`${ep}?q=${encodeURIComponent(C.email)}`,A.token);ck(`${ep}: full email finds nobody (no enumeration)`,r.s===200&&r.j.users.length===0,r.text.slice(0,160));
    r=await call('GET',`${ep}?q=${encodeURIComponent('example.te')}`,A.token);ck(`${ep}: email fragment finds nobody`,r.j.users.length===0);
    r=await call('GET',`${ep}?q=${encodeURIComponent(C.phone)}`,A.token);ck(`${ep}: full phone finds nobody`,r.j.users.length===0);
    r=await call('GET',`${ep}?q=${encodeURIComponent(C.phone.slice(0,6))}`,A.token);ck(`${ep}: phone fragment finds nobody`,r.j.users.length===0);
    r=await call('GET',`${ep}?q=`,A.token);ck(`${ep}: empty query lists nobody`,r.s===200&&r.j.users.length===0);
    r=await call('GET',`${ep}?q=c`,A.token);ck(`${ep}: 1-char query lists nobody`,r.j.users.length===0);
    r=await call('GET',`${ep}?q=%25`,A.token);ck(`${ep}: wildcard % does not match everyone`,r.j.users.length===0);
    r=await call('GET',`${ep}?q=chitra_m`,A.token);
    ck(`${ep}: legitimate @handle prefix search works`,r.s===200&&r.j.users.length===1&&r.j.users[0].public_username==='chitra_m1'&&r.j.users[0].handle==='@chitra_m1',r.text.slice(0,200));
    r=await call('GET',`${ep}?q=${encodeURIComponent('@chitra_m1')}`,A.token);ck(`${ep}: leading @ accepted`,r.j.users.length===1);
    r=await call('GET',`${ep}?q=chitra%20nair`,A.token);ck(`${ep}: display-name search works`,r.j.users.length===1&&r.j.users[0].full_name==='Chitra Nair');
    const row=r.j.users[0]||{};
    ck(`${ep}: only public fields returned`,JSON.stringify(Object.keys(row).sort())==='["full_name","handle","howdi_id","public_username"]',JSON.stringify(Object.keys(row)));
    ck(`${ep}: no email, phone, internal id or HOWDI identity id`,!r.text.includes(C.email)&&!r.text.includes(C.phone)&&!r.text.includes('"id"')&&!r.text.includes(C.howdiId)&&!r.text.includes(C.masterId)&&!/role/.test(r.text),r.text.slice(0,200));
  }
  r=await call('GET','/api/users/search?q=asha_m',A.token);ck('searcher never sees themselves',r.j.users.length===0);
  await pool.query(`INSERT INTO howdi_connect_profile_blocks(blocker_user_id,blocked_user_id) VALUES($1,$2)`,[C.id,A.id]);
  r=await call('GET','/api/users/search?q=chitra_m',A.token);ck('blocked-by-target users are not returned',r.j.users.length===0);
  r=await call('GET','/api/users/search?q=asha_m',C.token);ck('blocker does not see the blocked user either',r.j.users.length===0);
  await pool.query(`DELETE FROM howdi_connect_profile_blocks`);
  await pool.query(`UPDATE howdi_connect_profiles SET mention_permission='NO_ONE' WHERE user_id=$1`,[C.id]);
  r=await call('GET','/api/users/mention-search?q=chitra_m',A.token);ck('mention_permission NO_ONE is honoured',r.j.users.length===0);
  await pool.query(`UPDATE howdi_connect_profiles SET mention_permission='EVERYONE' WHERE user_id=$1`,[C.id]);
  r=await call('GET',`/api/search?q=chitra&type=people&limit=5`,A.token);
  ck('messaging people search (/api/search?type=people) exposes no email/phone',r.s===200&&!r.text.includes(C.email)&&!r.text.includes(C.phone),r.text.slice(0,200));
  await pool.end();server.kill();console.log(`Connect messaging suite: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
