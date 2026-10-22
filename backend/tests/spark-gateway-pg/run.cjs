#!/usr/bin/env node
// Spark Gateway Phase 1 on a real disposable PostgreSQL, real backend/server.js, mock provider, synthetic users.
//   SPK_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/spark-gateway-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.SPK_PG_URL;if(!base0){console.error('SPK_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,400));}};
async function boot(db,extra){
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'spk',NODE_ENV:'test',SPARK_DAILY_MESSAGE_QUOTA:'8',SPARK_MOCK_DELAY_MS:'20',OPENAI_API_KEY:'',...extra},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(2500);up=true;break;}}catch{}}
  return {srv,base,up,getLog:()=>log};
}
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_spk_${process.pid}`;
  await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  let S=await boot(db,{});t('server up',S.up,S.getLog().slice(-300));
  const api=async(m,p,tok,body)=>{const r=await fetch(S.base+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  // SSE reader; stopAfterDeltas aborts the request mid-stream (cancellation)
  const stream=async(p,tok,body,stopAfterDeltas)=>{const ac=new AbortController();const r=await fetch(S.base+p,{method:'POST',signal:ac.signal,headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify({...body,stream:true})});
    const ct=r.headers.get('content-type')||'';if(!/event-stream/.test(ct)){return {status:r.status,json:await r.json().catch(()=>null),events:[],ct};}
    const events=[];let buf='';let deltas=0;const rd=r.body.getReader();const dec=new TextDecoder();
    try{for(;;){const {value,done}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;while((i=buf.indexOf('\n\n'))>=0){const blk=buf.slice(0,i);buf=buf.slice(i+2);const name=(blk.match(/^event: (.*)$/m)||[])[1];const data=JSON.parse((blk.match(/^data: (.*)$/m)||[])[1]||'null');events.push({name,data});if(name==='delta')deltas++;if(stopAfterDeltas&&deltas>=stopAfterDeltas){ac.abort();return {status:r.status,events,aborted:true,ct};}}}}catch(e){if(e.name!=='AbortError')throw e;}
    return {status:r.status,events,ct};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'sp'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok};};
  try{
    // ---- authentication
    for(const [m,p] of [['GET','/api/v8/spark/status'],['GET','/api/v8/spark/conversations'],['POST','/api/v8/spark/conversations'],['GET','/api/v8/spark/conversations/SPC-0123456789ABCDEF'],['POST','/api/v8/spark/conversations/SPC-0123456789ABCDEF/messages'],['DELETE','/api/v8/spark/conversations/SPC-0123456789ABCDEF']]){const r=await api(m,p);t(`anon ${m} ${p} -> 401`,r.status===401,r);}
    let r=await api('GET','/api/v8/spark/status','bogus-token');t('invalid token 401',r.status===401,r);
    const A=await mk('Alice'),B=await mk('Bob');
    // ---- status: honest capabilities
    r=await api('GET','/api/v8/spark/status',A.tok);t('status mock / not real AI',r.status===200&&r.json.provider==='mock'&&r.json.real_ai===false&&r.json.features.citations===false&&r.json.features.voice===false&&r.json.features.web_search===false&&r.json.features.howdi_actions===false&&r.json.quota.daily_limit===8,r.json);
    // ---- conversation create/list
    r=await api('POST','/api/v8/spark/conversations',A.tok,{});t('create 201',r.status===201&&/^SPC-[A-F0-9]{16}$/.test(r.json.conversation.code),r);const cA=r.json.conversation.code;
    // ---- non-stream send + history + multi-turn
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'  Plan a birthday  ',stream:false});
    t('send ok, labelled mock',r.status===200&&r.json.message.mock===true&&/not a real AI answer/.test(r.json.message.content)&&/Plan a birthday/.test(r.json.message.content),r);
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'Make it cheaper',stream:false});
    t('multi-turn: reply knows previous message + count',/Make it cheaper/.test(r.json.message.content)&&/Plan a birthday/.test(r.json.message.content)&&/2 messages/.test(r.json.message.content),r.json);
    r=await api('GET',`/api/v8/spark/conversations/${cA}`,A.tok);
    t('history has 4 turns in order',r.json.messages.length===4&&r.json.messages.map(m=>m.role).join()==='user,assistant,user,assistant'&&r.json.messages.every((m,i)=>m.seq===i+1),r.json.messages);
    t('title from first message',r.json.conversation.title==='Plan a birthday',r.json.conversation);
    t('responses expose no numeric ids/user ids/keys',!/"(id|user_id|conversation_id)"/.test(r.text)&&!/sk-|api[_-]?key/i.test(r.text),r.text.slice(0,200));
    // ---- isolation
    r=await api('GET',`/api/v8/spark/conversations/${cA}`,B.tok);t('B cannot read A (404)',r.status===404,r);
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,B.tok,{text:'hi',stream:false});t('B cannot post into A (404)',r.status===404,r);
    r=await api('DELETE',`/api/v8/spark/conversations/${cA}`,B.tok);t('B cannot delete A (404)',r.status===404,r);
    r=await api('GET','/api/v8/spark/conversations',B.tok);t('B list empty',r.status===200&&r.json.conversations.length===0,r.json);
    const aRows=Number((await pool.query(`SELECT COUNT(*) n FROM howdi_spark_messages m JOIN howdi_spark_conversations c ON c.id=m.conversation_id WHERE c.code=$1`,[cA])).rows[0].n);t('B attempts added nothing to A',aRows===4,aRows);
    r=await api('GET','/api/v8/spark/conversations',A.tok);t('A list has the chat',r.json.conversations.length===1&&r.json.conversations[0].code===cA,r.json);
    // ---- validation
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'   ',stream:false});t('empty rejected 400',r.status===400,r);
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'x'.repeat(2001),stream:false});t('too long rejected 400',r.status===400&&r.json.code==='TEXT_TOO_LONG',r);
    r=await api('GET','/api/v8/spark/conversations/SPC-NOTVALID',A.tok);t('malformed code 404',r.status===404,r);
    // ---- streaming
    let s=await stream(`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'Explain this bill'});
    const names=s.events.map(e=>e.name);const joined=s.events.filter(e=>e.name==='delta').map(e=>e.data.text).join('');
    t('SSE content-type',/event-stream/.test(s.ct),s.ct);
    t('stream order meta, deltas, done',names[0]==='meta'&&names[names.length-1]==='done'&&names.filter(x=>x==='delta').length>3,names);
    t('streamed text equals stored final',s.events.at(-1).data.message.content===joined&&/not a real AI answer/.test(joined),joined.slice(0,80));
    r=await api('GET',`/api/v8/spark/conversations/${cA}`,A.tok);t('stored complete',r.json.messages.at(-1).status==='complete'&&r.json.messages.at(-1).content===joined,r.json.messages.at(-1));
    // ---- cancellation
    s=await stream(`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'Cancel me [[slow]]'},2);t('client aborted after 2 deltas',s.aborted===true,s);
    await sleep(900);
    r=await api('GET',`/api/v8/spark/conversations/${cA}`,A.tok);const last=r.json.messages.at(-1);
    t('cancelled message stored as cancelled with partial text',last.role==='assistant'&&last.status==='cancelled'&&last.content.length>0&&last.content.length<60,last);
    const u=(await pool.query(`SELECT cancelled,failed,messages FROM howdi_spark_usage WHERE user_id=$1`,[A.id])).rows[0];t('usage counted cancel',u.cancelled===1,u);
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'After cancel',stream:false});t('can send again after cancel (no stuck lock)',r.status===200,r);
    // ---- failure handling
    s=await stream(`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'Break please [[fail]]'});
    t('failure emits error event, no done',s.events.some(e=>e.name==='error'&&e.data.code==='PROVIDER_FAILED')&&!s.events.some(e=>e.name==='done'),s.events.map(e=>e.name));
    t('error message is plain',!/mock provider failure|stack trace|\\n\\s+at /.test(JSON.stringify(s.events)),s.events);
    r=await api('GET',`/api/v8/spark/conversations/${cA}`,A.tok);t('failed message stored as failed',r.json.messages.at(-1).status==='failed',r.json.messages.at(-1));
    const fu=(await pool.query(`SELECT failed FROM howdi_spark_usage WHERE user_id=$1`,[A.id])).rows[0];t('usage counted failure',fu.failed===1,fu);
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'Failure check',stream:false});t('failed turn excluded from next context',r.status===200&&!/Starting/.test(r.json.message.content),r.json);
    // ---- quota (limit 8; used so far counted below)
    const used=(await api('GET','/api/v8/spark/status',A.tok)).json.quota;
    let rem=used.remaining;t('quota accounting visible',used.used===8-rem&&used.daily_limit===8,used);
    for(let i=0;i<rem;i++){const x=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'fill '+i,stream:false});if(x.status!==200){t('fill ok',false,x);break;}}
    r=await api('POST',`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'over limit',stream:false});
    t('quota exhausted -> 429 QUOTA_EXHAUSTED',r.status===429&&r.json.code==='QUOTA_EXHAUSTED'&&r.json.quota.remaining===0,r);
    s=await stream(`/api/v8/spark/conversations/${cA}/messages`,A.tok,{text:'over limit stream'});t('quota applies to streaming too',s.status===429,s);
    const cnt=Number((await pool.query(`SELECT COUNT(*) n FROM howdi_spark_messages m JOIN howdi_spark_conversations c ON c.id=m.conversation_id WHERE c.code=$1 AND m.content LIKE 'over limit%'`,[cA])).rows[0].n);t('rejected message not stored',cnt===0,cnt);
    const cB=(await api('POST','/api/v8/spark/conversations',B.tok,{})).json.conversation.code;
    r=await api('POST',`/api/v8/spark/conversations/${cB}/messages`,B.tok,{text:'B is unaffected',stream:false});t('other user quota independent',r.status===200&&r.json.quota.used===1,r.json);
    // ---- delete
    r=await api('DELETE',`/api/v8/spark/conversations/${cB}`,B.tok);t('owner delete ok',r.status===200,r);
    r=await api('GET',`/api/v8/spark/conversations/${cB}`,B.tok);t('deleted -> 404',r.status===404,r);
    t('no server errors in log',!/TypeError|ReferenceError|does not exist|\[Spark gateway\]/.test(S.getLog()),S.getLog().split('\n').filter(l=>/TypeError|ReferenceError|does not exist|Spark gateway/.test(l)).slice(0,3));
    // ---- real provider requested but not implemented -> honest 503, nothing stored or charged
    // ---- Batch 18: assistants, routing, explicit cancel, rate limit
    const A2=await mk('Asha');
    r=await api('GET','/api/v8/spark/assistants',A2.tok);t('assistants listed, none live, test mode',r.status===200&&r.json.assistants.length===6&&r.json.assistants.every(a=>a.live===false&&a.mode==='test')&&['business','agriculture','career','events','media'].every(k=>r.json.assistants.some(a=>a.id===k)),r.json);
    r=await api('GET','/api/v8/spark/assistants');t('assistants need sign-in',r.status===401,r);
    r=await api('POST','/api/v8/spark/route',A2.tok,{text:'Help me price my shop stock and send an invoice'});t('routing: business',r.status===200&&r.json.assistant==='business'&&r.json.matched>=2,r.json);
    r=await api('POST','/api/v8/spark/route',A2.tok,{text:'When should I harvest my wheat crop'});t('routing: agriculture',r.json.assistant==='agriculture',r.json);
    r=await api('POST','/api/v8/spark/route',A2.tok,{text:'hello there'});t('routing: no topic -> general, says so',r.json.assistant==='general'&&r.json.matched===0,r.json);
    r=await api('POST','/api/v8/spark/route',A2.tok,{text:' '});t('routing needs text',r.status===400,r);
    r=await api('POST','/api/v8/spark/conversations',A2.tok,{assistant:'astrologer'});t('unknown assistant 400',r.status===400&&r.json.code==='UNKNOWN_ASSISTANT',r);
    r=await api('POST','/api/v8/spark/conversations',A2.tok,{assistant:'career'});t('career chat created',r.status===201&&r.json.conversation.assistant==='career',r);const cCar=r.json.conversation.code;
    r=await api('POST',`/api/v8/spark/conversations/${cCar}/messages`,A2.tok,{text:'Review my CV',stream:false});t('assistant answer is test output, labelled with the assistant',r.status===200&&r.json.message.mock===true&&/Career assistant, test mode/.test(r.json.message.content)&&/not a real AI answer/.test(r.json.message.content),r);
    r=await api('GET','/api/v8/spark/conversations?assistant=career',A2.tok);t('list filtered by assistant',r.json.conversations.length===1&&r.json.conversations[0].code===cCar,r.json);
    r=await api('GET','/api/v8/spark/conversations?assistant=events',A2.tok);t('other assistant filter empty',r.json.conversations.length===0,r.json);
    r=await api('GET','/api/v8/spark/conversations',A2.tok);t('unfiltered list includes the chat',r.json.conversations.length>=1&&r.json.conversations.every(c=>typeof c.assistant==='string'),r.json);
    r=await api('GET','/api/v8/spark/status',A2.tok);t('status advertises routing and cancel',r.json.features.routing===true&&r.json.features.cancel===true&&r.json.real_ai===false,r.json);
    // explicit cancel mid-stream
    { const rr=await api('POST','/api/v8/spark/conversations',A2.tok,{assistant:'media'});const cm=rr.json.conversation.code;
      const resp=await fetch(S.base+`/api/v8/spark/conversations/${cm}/messages`,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+A2.tok},body:JSON.stringify({text:'Write a long song [[slow]]'})});
      const rd=resp.body.getReader();const dec=new TextDecoder();let buf='',gotDelta=false,cancelledEv=false,cancelRes=null;
      for(let i=0;i<400;i++){const {value,done}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});
        if(!gotDelta&&/event: delta/.test(buf)){gotDelta=true;cancelRes=await api('POST',`/api/v8/spark/conversations/${cm}/cancel`,A2.tok,{});}
        if(/event: cancelled/.test(buf)){cancelledEv=true;break;}}
      t('explicit cancel reports cancelled',gotDelta&&cancelRes&&cancelRes.status===200&&cancelRes.json.cancelled===true,cancelRes);t('stream ends with a cancelled event',cancelledEv,buf.slice(-200));
      const h=await api('GET',`/api/v8/spark/conversations/${cm}`,A2.tok);t('partial text kept, marked cancelled',h.json.messages[1].status==='cancelled'&&h.json.messages[1].content.length>0,h.json.messages);
      const u=(await pool.query(`SELECT cancelled FROM howdi_spark_usage WHERE user_id=$1 ORDER BY day DESC LIMIT 1`,[A2.id])).rows[0];t('cancel counted in usage',u&&u.cancelled>=1,u);
      const nb=await api('POST',`/api/v8/spark/conversations/${cm}/cancel`,A2.tok,{});t('nothing to cancel afterwards',nb.status===200&&nb.json.cancelled===false,nb);
      const ob=await api('POST',`/api/v8/spark/conversations/${cm}/cancel`,B.tok,{});t('another user cannot cancel (404)',ob.status===404,ob);
      const again=await api('POST',`/api/v8/spark/conversations/${cm}/messages`,A2.tok,{text:'Again',stream:false});t('chat usable after a cancel',again.status===200,again); }
    S.srv.kill();await sleep(800);
    S=await boot(db,{SPARK_RATE_PER_MINUTE:'2'});t('server up (rate limit 2/min)',S.up);
    { const R=await mk('Rita');const rr=await api('POST','/api/v8/spark/conversations',R.tok,{});const cr=rr.json.conversation.code;
      const a1=await api('POST',`/api/v8/spark/conversations/${cr}/messages`,R.tok,{text:'one',stream:false});const a2=await api('POST',`/api/v8/spark/conversations/${cr}/messages`,R.tok,{text:'two',stream:false});const a3=await api('POST',`/api/v8/spark/conversations/${cr}/messages`,R.tok,{text:'three',stream:false});
      t('rate limit: third message in a minute -> 429 RATE_LIMITED, nothing stored or counted',a1.status===200&&a2.status===200&&a3.status===429&&a3.json.code==='RATE_LIMITED'&&(await pool.query(`SELECT messages FROM howdi_spark_usage WHERE user_id=$1`,[R.id])).rows[0].messages===2,a3); }
    S.srv.kill();await sleep(800);
    S=await boot(db,{SPARK_PROVIDER:'openai',OPENAI_API_KEY:'sk-test-should-never-be-used'});t('server up (provider=openai)',S.up);
    const C=await mk('Carol');r=await api('POST','/api/v8/spark/conversations',C.tok,{});const cC=r.json.conversation.code;
    r=await api('GET','/api/v8/spark/status',C.tok);t('status says unavailable, not real',r.json.available===false&&r.json.real_ai===false&&r.json.provider==='unavailable',r.json);
    r=await api('POST',`/api/v8/spark/conversations/${cC}/messages`,C.tok,{text:'hello',stream:false});t('real provider -> 503 PROVIDER_UNAVAILABLE',r.status===503&&r.json.code==='PROVIDER_UNAVAILABLE',r);
    const cu=(await pool.query(`SELECT COUNT(*) n FROM howdi_spark_usage WHERE user_id=$1`,[C.id])).rows[0].n;const cm=Number((await pool.query(`SELECT COUNT(*) n FROM howdi_spark_messages m JOIN howdi_spark_conversations c ON c.id=m.conversation_id WHERE c.code=$1`,[cC])).rows[0].n);
    t('nothing stored or counted when provider unavailable',Number(cu)===0&&cm===0,{cu,cm});
    t('key never echoed',!/sk-test-should-never-be-used/.test(r.text)&&!/sk-test-should-never-be-used/.test(S.getLog()));
  }catch(e){fail++;console.log('EXC',e);}
  try{S.srv.kill();}catch{}await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`spark-gateway-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
