#!/usr/bin/env node
// X21 Today-card account preferences: /api/v8/me/today-prefs (session only, atomic per-field ops, first-use seeding, isolation, privacy).
//   TDP_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/today-prefs-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.TDP_PG_URL;if(!base0){console.error('TDP_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_tdp_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test',HOWDI_TODAY_PREFS:'1',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:'sf-shared',ADMIN_PASSWORD:'sf-pw-'+crypto.randomBytes(6).toString('hex')},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  let n=0;const mkU=async(name,handle)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id`,[name,'sf'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2)`,[u.id,handle]);return {id:Number(u.id),tok,handle};};
  const call=async(m,p,c,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(c&&c.tok?{authorization:'Bearer '+c.tok}:{})},body:body===undefined||m==='GET'||m==='DELETE'?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x);}catch{}return {status:r.status,json:j,text:x};};
  try{
    const {createTodayPrefs,parseBody}=require('../../today-prefs.cjs');
    const A=await mkU('Asha Alpha','asha_a'),B=await mkU('Bala Beta','bala_b'),OUT=null;
    const put=(c,b)=>call('PUT','/api/v8/me/today-prefs',c,b);const get=(c)=>call('GET','/api/v8/me/today-prefs',c);
    const rows=async(u)=>(await pool.query(`SELECT paused,personalised,hidden_topics,moments FROM howdi_today_prefs WHERE user_id=$1`,[u.id])).rows;
    // ---- auth
    for(const [m,b] of [['GET'],['PUT',{paused:true}]]){const r=await call(m,'/api/v8/me/today-prefs',OUT,b);t(`signed out ${m} -> 401`,r.status===401,r.status);}
    let r=await call('POST','/api/v8/me/today-prefs',A,{});t('wrong method -> 405',r.status===405);
    // ---- defaults, GET is read-only
    r=await get(A);t('defaults: not saved, not paused, personalised, nothing hidden',r.status===200&&r.json.saved===false&&r.json.prefs.paused===false&&r.json.prefs.personalised===true&&r.json.prefs.hidden_topics.length===0,r.text);
    t('GET creates no row',(await rows(A)).length===0);
    // ---- validation (nothing is written on a rejected change)
    const bad=[{},[],'x',{foo:1},{paused:'yes'},{paused:1},{personalised:null},{hide_topic:'nope'},{hide_topic:5},{restore_topic:''},{hide_topic:'earn',restore_topic:'earn'},{seed:{paused:true}},{paused:true,extra:1},{paused:true,seed:{hidden_topics:['bad']}},{paused:true,seed:{hidden_topics:'earn'}},{paused:true,seed:{paused:'x'}},{paused:true,seed:[]},{user_id:B.id,paused:true},{paused:true,userId:B.id}];
    for(const b of bad){const x=await put(A,b);t('rejects '+JSON.stringify(b),x.status===400&&x.json.code==='INVALID_PREFERENCE',x.text);}
    t('rejected changes wrote nothing',(await rows(A)).length===0&&(await rows(B)).length===0);
    t('parseBody is strict about shape',parseBody(null).ok===false&&parseBody({hide_topic:'earn'}).ok===true);
    // ---- first use: seed from this device + the change; an existing row is never overwritten by a seed
    r=await put(A,{hide_topic:'move',seed:{paused:true,personalised:false,hidden_topics:['earn','earn','exam']}});
    t('first explicit change seeds the account with the device state plus the change',r.status===200&&r.json.saved===true&&r.json.prefs.paused===true&&r.json.prefs.personalised===false&&r.json.prefs.hidden_topics.join()==='earn,exam,move',r.text);
    r=await put(A,{hide_topic:'grow',seed:{paused:false,personalised:true,hidden_topics:[]}});
    t('a later seed from another device is ignored (account stays authoritative)',r.json.prefs.paused===true&&r.json.prefs.personalised===false&&r.json.prefs.hidden_topics.join()==='earn,exam,grow,move',r.text);
    r=await get(A);t('GET after saving: saved:true with the account values',r.json.saved===true&&r.json.prefs.hidden_topics.join()==='earn,exam,grow,move'&&r.json.prefs.paused===true);
    // ---- partial updates touch only their own field; restore removes only that topic
    r=await put(A,{paused:false});t('resume changes only paused',r.json.prefs.paused===false&&r.json.prefs.personalised===false&&r.json.prefs.hidden_topics.length===4,r.text);
    r=await put(A,{restore_topic:'exam'});t('restore removes only that topic',r.json.prefs.hidden_topics.join()==='earn,grow,move'&&r.json.prefs.paused===false,r.text);
    r=await put(A,{restore_topic:'exam'});t('restoring something not hidden is a no-op (200)',r.status===200&&r.json.prefs.hidden_topics.join()==='earn,grow,move');
    r=await put(A,{hide_topic:'earn'});t('hiding twice stays de-duplicated',r.json.prefs.hidden_topics.join()==='earn,grow,move');
    r=await put(A,{hide_topic:'travel',restore_topic:'move',personalised:true});t('several explicit operations in one request apply together',r.json.prefs.hidden_topics.join()==='earn,grow,travel'&&r.json.prefs.personalised===true,r.text);
    for(const x of ['earn','grow','travel'])await put(A,{restore_topic:x});r=await get(A);t('all topics restorable -> empty list, row kept',r.json.prefs.hidden_topics.length===0&&r.json.saved===true);
    // ---- cross-device: a second device (same account) sees the first device's saved state
    await put(A,{paused:true,hide_topic:'festival'});r=await call('GET','/api/v8/me/today-prefs',A);t('another device of the same account reads the same settings',r.json.prefs.paused===true&&r.json.prefs.hidden_topics.join()==='festival');
    // ---- isolation: another person is unaffected; nothing selectable by id
    r=await get(B);t('another person still has defaults',r.json.saved===false&&r.json.prefs.paused===false&&r.json.prefs.hidden_topics.length===0);
    r=await call('GET','/api/v8/me/today-prefs?user_id='+A.id+'&userId='+A.id,B);t('user id in the query is ignored',r.json.saved===false);
    // ---- concurrency: independent fields / topics from many devices at once never discard each other
    const C=await mkU('Chitra Gamma','chitra_c');
    await put(C,{paused:false,seed:{paused:false,personalised:true,hidden_topics:[]}});
    const ops=[{hide_topic:'connect'},{hide_topic:'discover'},{hide_topic:'earn'},{hide_topic:'grow'},{hide_topic:'move'},{paused:true},{personalised:false},{hide_topic:'exam'}];
    const out=await Promise.all(ops.map((o)=>put(C,o)));t('8 simultaneous changes all succeed',out.every((x)=>x.status===200),out.map((x)=>x.status));
    r=await get(C);t('every hide and both field changes survived',r.json.prefs.hidden_topics.join()==='connect,discover,earn,exam,grow,move'&&r.json.prefs.paused===true&&r.json.prefs.personalised===false,r.text);
    const out2=await Promise.all([put(C,{restore_topic:'connect'}),put(C,{hide_topic:'baby'}),put(C,{restore_topic:'discover'}),put(C,{hide_topic:'shop'})]);
    r=await get(C);t('simultaneous hide and restore of different topics both apply',out2.every((x)=>x.status===200)&&r.json.prefs.hidden_topics.join()==='baby,earn,exam,grow,move,shop',r.text);
    const D=await mkU('Dev Delta','dev_d');
    const first=await Promise.all([put(D,{hide_topic:'earn',seed:{paused:true,hidden_topics:['exam']}}),put(D,{hide_topic:'move',seed:{paused:false,hidden_topics:['baby']}})]);
    const dr=await rows(D);t('two devices seeding at once: exactly one account row, both changes kept, one seed wins',first.every((x)=>x.status===200)&&dr.length===1&&dr[0].hidden_topics.includes('earn')&&dr[0].hidden_topics.includes('move')&&(dr[0].hidden_topics.includes('exam')!==dr[0].hidden_topics.includes('baby')),dr);
    // ---- privacy / separation
    r=await get(A);const keys=Object.keys(r.json).sort().join()+'|'+Object.keys(r.json.prefs).sort().join();
    t('payload has only status, saved and the settings — no ids',keys==='prefs,saved,status|hidden_topics,moments,paused,personalised'&&!/user_id|"id"|howdi_id|uuid|email|phone/i.test(r.text)&&(await fetch(base+'/api/v8/me/today-prefs',{headers:{authorization:'Bearer '+A.tok}})).headers.get('cache-control')==='no-store',keys);
    t('table stores only user_id, paused, personalised, hidden_topics, moments, updated_at',(await pool.query(`SELECT string_agg(column_name,',' ORDER BY column_name) c FROM information_schema.columns WHERE table_name='howdi_today_prefs'`)).rows[0].c==='hidden_topics,moments,paused,personalised,updated_at,user_id');
    await pool.query(`INSERT INTO user_preferences(user_id,push_notifications,marketing_email,promotional_notifications,personalized_recommendations) VALUES($1,FALSE,FALSE,FALSE,FALSE) ON CONFLICT (user_id) DO UPDATE SET push_notifications=FALSE,marketing_email=FALSE,promotional_notifications=FALSE,personalized_recommendations=FALSE`,[A.id]);
    const before=JSON.stringify((await pool.query(`SELECT * FROM user_preferences WHERE user_id=$1`,[A.id])).rows[0]);
    await put(A,{paused:false,personalised:true,hide_topic:'shop'});await put(A,{restore_topic:'shop'});
    t('user_preferences (notifications, Shop personalisation) is untouched',JSON.stringify((await pool.query(`SELECT * FROM user_preferences WHERE user_id=$1`,[A.id])).rows[0])===before);
    // ---- X24 Life moments (same row): consent for "baby", atomic enable/disable, seeding, isolation
    { const M=await mkU('Mina Moments','mina_m'),N=await mkU('Nila Neighbour','nila_n'),O=await mkU('Om Other','om_o');
      r=await get(M);t('moments default to none',r.json.prefs.moments.length===0&&r.json.saved===false,r.text);
      const badM=[{enable_moment:'wedding'},{enable_moment:5},{disable_moment:'x'},{enable_moment:'exam',disable_moment:'exam'},{enable_moment:'exam',consent_moments:['exam']},{enable_moment:'exam',consent_moments:'baby'},{enable_moment:'exam',seed:{moments:['bad']}},{enable_moment:'exam',seed:{moments:'exam'}},{consent_moments:['baby']},{enable_moment:'exam',dob:'2026-01-01'},{enable_moment:'exam',due_date:'x'}];
      for(const b of badM){const x=await put(M,b);t('moments rejects '+JSON.stringify(b),x.status===400,x.text);}
      t('rejected moment changes wrote nothing',(await rows(M)).length===0);
      // consent for baby
      for(const b of [{enable_moment:'baby'},{enable_moment:'baby',consent_moments:[]},{enable_moment:'exam',seed:{moments:['baby']}},{enable_moment:'exam',seed:{moments:['exam','baby']},consent_moments:[]}]){const x=await put(M,b);t('baby without explicit consent refused: '+JSON.stringify(b),x.status===400&&x.json.code==='CONSENT_REQUIRED',x.text);}
      t('refused baby changes wrote nothing (no row, no baby anywhere)',(await rows(M)).length===0);
      r=await put(M,{enable_moment:'exam',seed:{moments:['travel','exam']}});t('other moments sync without any consent step; first change seeds the device state',r.status===200&&r.json.prefs.moments.join()==='exam,travel',r.text);
      r=await put(M,{enable_moment:'baby',consent_moments:['baby']});t('baby with explicit consent is stored',r.status===200&&r.json.prefs.moments.join()==='baby,exam,travel',r.text);
      r=await put(M,{disable_moment:'baby'});t('turning baby off needs no consent and removes it',r.status===200&&r.json.prefs.moments.join()==='exam,travel',r.text);
      r=await put(M,{enable_moment:'festival',seed:{moments:['baby'],paused:true}});t('later seeds are ignored; an unconsented seed carrying baby is refused even when a row exists',r.status===400&&r.json.code==='CONSENT_REQUIRED');
      r=await put(M,{enable_moment:'festival',seed:{moments:['shop'],paused:true}});t('an existing account row ignores any seed',r.status===200&&r.json.prefs.moments.join()==='exam,festival,travel'&&r.json.prefs.paused===false,r.text);
      r=await put(M,{enable_moment:'exam'});t('enabling twice stays de-duplicated',r.json.prefs.moments.join()==='exam,festival,travel');
      r=await put(M,{disable_moment:'shop'});t('disabling one that is off is a no-op',r.status===200&&r.json.prefs.moments.join()==='exam,festival,travel');
      r=await put(M,{enable_moment:'shop',disable_moment:'exam',paused:true,hide_topic:'earn'});t('moments combine atomically with other operations',r.json.prefs.moments.join()==='festival,shop,travel'&&r.json.prefs.paused===true&&r.json.prefs.hidden_topics.includes('earn'),r.text);
      // cross-device + isolation
      r=await get(M);t('another device reads the same moments',r.json.saved===true&&r.json.prefs.moments.join()==='festival,shop,travel');
      r=await get(N);t('another person has none',r.json.prefs.moments.length===0&&r.json.saved===false);
      r=await call('GET','/api/v8/me/today-prefs?user_id='+M.id,N);t('user id in the query is ignored for moments',r.json.prefs.moments.length===0);
      // concurrency
      await put(O,{paused:false,seed:{moments:[]}});
      const outM=await Promise.all([put(O,{enable_moment:'exam'}),put(O,{enable_moment:'festival'}),put(O,{enable_moment:'baby',consent_moments:['baby']}),put(O,{enable_moment:'shop'}),put(O,{enable_moment:'travel'}),put(O,{hide_topic:'move'}),put(O,{paused:true})]);
      r=await get(O);t('simultaneous enables from several devices all survive (and other fields too)',outM.every((x)=>x.status===200)&&r.json.prefs.moments.join()==='baby,exam,festival,shop,travel'&&r.json.prefs.paused===true&&r.json.prefs.hidden_topics.join()==='move',r.text);
      const outN=await Promise.all([put(O,{disable_moment:'exam'}),put(O,{enable_moment:'exam',consent_moments:[]}).then((x)=>x),put(O,{disable_moment:'baby'}),put(O,{disable_moment:'shop'})]);
      r=await get(O);t('simultaneous disables of different moments all apply',r.json.prefs.moments.every((k)=>['festival','travel','exam'].includes(k))&&!r.json.prefs.moments.includes('baby')&&!r.json.prefs.moments.includes('shop'),r.text);
      // privacy
      t('moments payload: only fixed keys, no ids/dates/names',/^\[("(exam|festival|baby|shop|travel)",?)*\]$/.test(JSON.stringify(r.json.prefs.moments))&&!/user_id|"id"|dob|birth|due|name|email|phone/i.test(r.text),r.text);
      // existing X21 row without the column keeps working (migration is additive)
      await pool.query(`ALTER TABLE howdi_today_prefs DROP COLUMN moments`);await pool.query(`ALTER TABLE howdi_today_prefs ADD COLUMN IF NOT EXISTS moments TEXT[] NOT NULL DEFAULT '{}'`);
      r=await get(N);t('additive column: existing behaviour intact',r.status===200);
      await pool.query(`DELETE FROM users WHERE id=$1`,[M.id]);t('removing the account removes its moments (FK cascade)',(await rows(M)).length===0);
    }
    // ---- in-process: feature off, database failure, unrelated path
    let on=false;const sentR={};const inst=createTodayPrefs({pool,sendJSON:(res,st,b)=>{res._r={st,b};},getBody:async(q)=>q.body,getSessionUserFromRequest:async(q)=>q.u?{id:q.u}:null,enabled:()=>on});
    const hit=async(u,m,p,body)=>{const res={setHeader(){}};const handled=await inst.handle({method:m,u,body},res,{pathname:p});return {handled,...(res._r||{})};};
    let x=await hit(A.id,'PUT','/api/v8/me/today-prefs',{paused:true});t('feature off -> 404 and nothing changes',x.st===404&&x.b.code==='TODAY_PREFS_DISABLED'&&(await rows(A))[0].paused===false);
    x=await hit(0,'GET','/api/v8/me/today-prefs');t('feature off + signed out is still 401',x.st===401);
    on=true;const dead=createTodayPrefs({pool:{query:async()=>{throw new Error('db down');}},sendJSON:(res,st,b)=>{res._r={st,b};},getBody:async()=>({}),getSessionUserFromRequest:async()=>({id:1}),enabled:()=>true});
    { const res={setHeader(){}};await dead.handle({method:'GET'},res,{pathname:'/api/v8/me/today-prefs'});t('database failure -> 503, no internals leaked',res._r.st===503&&res._r.b.code==='TODAY_PREFS_UNAVAILABLE'&&!/db down/.test(JSON.stringify(res._r.b)),res._r); }
    x=await hit(A.id,'GET','/api/v8/me/other');t('unrelated paths are not handled',x.handled===false);
    // ---- regression + account removal
    r=await call('GET','/api/v8/me/active-week',A);t('regression: neighbouring /api/v8/me route unaffected (active-week flag off here → 404/401 as before, not 500)',r.status<500);
    r=await call('GET','/api/health',OUT);t('regression: health ok',r.status===200);
    await pool.query(`DELETE FROM users WHERE id=$1`,[A.id]);t('removing the account removes its Today settings (FK cascade)',(await rows(A)).length===0);
    t('no unhandled errors in the server log',!/ReferenceError|TypeError|UnhandledPromise/.test(log),log.slice(-300));
  }catch(e){fail++;console.log('EXC',e&&e.stack||e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`today-prefs-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
