#!/usr/bin/env node
// X26 active days: /api/v8/me/active-day + active-week (session only, IST days, privacy, retention, cascade, boundaries).
//   ACTD_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/active-days-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.ACTD_PG_URL;if(!base0){console.error('ACTD_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_actd_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'test',HOWDI_ACTIVE_DAYS:'1',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:'sf-shared',ADMIN_PASSWORD:'sf-pw-'+crypto.randomBytes(6).toString('hex')},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  let n=0;const mkU=async(name,handle)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id`,[name,'sf'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2)`,[u.id,handle]);return {id:Number(u.id),tok,handle};};
  const call=async(m,p,c,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(c&&c.tok?{authorization:'Bearer '+c.tok}:{})},body:body===undefined||m==='GET'||m==='DELETE'?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x);}catch{}return {status:r.status,json:j,text:x};};
  try{
    const {createActiveDays,istDay,addDays,mondayOf}=require('../../active-days.cjs');
    const A=await mkU('Asha Alpha','asha_a'),B=await mkU('Bala Beta','bala_b');const OUT=null;
    // ---- pure date helpers (IST = UTC+05:30)
    t('IST day: 18:29:59Z is still the same IST day',istDay(new Date('2026-10-21T18:29:59Z'))==='2026-10-21');
    t('IST day: 18:30:00Z is the next IST day',istDay(new Date('2026-10-21T18:30:00Z'))==='2026-10-22');
    t('IST day: year boundary',istDay(new Date('2026-12-31T18:30:00Z'))==='2027-01-01'&&istDay(new Date('2027-01-01T00:00:00Z'))==='2027-01-01');
    t('week starts Monday (2026-10-22 is a Thursday)',JSON.stringify(mondayOf('2026-10-22'))===JSON.stringify({start:'2026-10-19',index:3})&&mondayOf('2026-10-25').index===6&&mondayOf('2026-10-26').start==='2026-10-26');
    t('addDays crosses month/leap boundaries',addDays('2028-02-28',1)==='2028-02-29'&&addDays('2026-10-31',1)==='2026-11-01'&&addDays('2026-01-01',-1)==='2025-12-31');
    // ---- HTTP: auth, shape, privacy
    for(const [m,p] of [['POST','/api/v8/me/active-day'],['GET','/api/v8/me/active-week']]){const r=await call(m,p,OUT,m==='POST'?{}:undefined);t(`signed out ${m} ${p} -> 401`,r.status===401,r.status);}
    let r=await call('GET','/api/v8/me/active-week',A);t('empty state: zero days, since null',r.status===200&&r.json.week.count===0&&r.json.week.since===null&&r.json.week.days.length===7&&r.json.week.days.every((x)=>x===false),r.text);
    t('GET does not record anything',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1`,[A.id])).rows[0].c===0);
    r=await call('GET','/api/v8/me/active-day',A);t('wrong method on active-day -> 405',r.status===405);
    r=await call('POST','/api/v8/me/active-week',A,{});t('wrong method on active-week -> 405',r.status===405);
    const today=istDay(new Date());const idx=mondayOf(today).index;
    r=await call('POST','/api/v8/me/active-day',A,{});t('POST records today (server clock) and returns the week',r.status===200&&r.json.week.count===1&&r.json.week.days[idx]===true&&r.json.week.today_index===idx&&r.json.week.since===today&&r.json.week.week_start===mondayOf(today).start,r.text);
    r=await call('POST','/api/v8/me/active-day',A,{});t('idempotent: second POST same day, still one row',r.json.week.count===1&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1`,[A.id])).rows[0].c===1);
    r=await call('POST','/api/v8/me/active-day?day=2020-01-01&userId='+B.id,A,{day:'2020-01-01',date:'2020-01-02',user_id:B.id,userId:B.id,days:['2020-01-03']});
    t('client cannot name a day or a user (query/body ignored)',r.status===200&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1`,[B.id])).rows[0].c===0&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE day<$1::date`,[today])).rows[0].c===0);
    r=await call('GET','/api/v8/me/active-week?userId='+A.id,B);t('another person sees only their own (empty) week',r.json.week.count===0&&r.json.week.since===null);
    r=await call('GET','/api/v8/me/active-week',A);const keys=Object.keys(r.json).sort().join()+'|'+Object.keys(r.json.week).sort().join();
    t('payload is aggregated only: no ids, no dates list, no raw history',keys==='status,week|count,days,since,today_index,week_start'&&!/user_id|"id"|howdi_id|uuid/i.test(r.text)&&(await fetch(base+'/api/v8/me/active-week',{headers:{authorization:'Bearer '+A.tok}})).headers.get('cache-control')==='no-store',[keys,r.text]);
    t('table holds only (user_id, day) — no device/ip/event columns',(await pool.query(`SELECT string_agg(column_name,',' ORDER BY column_name) c FROM information_schema.columns WHERE table_name='howdi_active_days'`)).rows[0].c==='day,user_id');
    // ---- fake-clock behaviour in-process (same module, same DB)
    let clock=new Date('2026-10-21T18:29:59Z');let on=true;const sent=[];
    const inst=createActiveDays({pool,sendJSON:(res,st,b)=>{res._r={st,b};},getSessionUserFromRequest:async(q)=>q.u?{id:q.u}:null,now:()=>clock,enabled:()=>on});
    const hit=async(u,m,p)=>{const res={setHeader(){}};const handled=await inst.handle({method:m,u},res,{pathname:p});return {handled,...(res._r||{})};};
    const C={id:(await mkU('Chitra Gamma','chitra_c')).id};
    let x=await hit(C.id,'POST','/api/v8/me/active-day');t('23:59:59 IST (Wed 21 Oct 23:59 → clock 18:29:59Z is Wed 23:59:59 IST) counts for Wed 21 Oct',x.st===200&&x.b.week.since==='2026-10-21'&&x.b.week.days[2]===true&&x.b.week.today_index===2,x);
    clock=new Date('2026-10-21T18:30:00Z');x=await hit(C.id,'POST','/api/v8/me/active-day');t('00:00:00 IST counts as the next day (Thu 22 Oct): two distinct days',x.b.week.count===2&&x.b.week.days[3]===true&&x.b.week.today_index===3,x);
    clock=new Date('2026-10-25T18:30:00Z');x=await hit(C.id,'GET','/api/v8/me/active-week');t('new Monday (26 Oct 00:00 IST) starts a fresh week: earlier days not shown',x.b.week.week_start==='2026-10-26'&&x.b.week.count===0&&x.b.week.since==='2026-10-21'&&x.b.week.today_index===0,x);
    clock=new Date('2026-10-23T05:00:00Z');x=await hit(C.id,'GET','/api/v8/me/active-week');t('days after today in the same week never show as active',x.b.week.days.slice(x.b.week.today_index+1).every((d)=>d===false));
    // retention: a stale row is removed at the next record; a 59/60-day-old row is kept
    await pool.query(`INSERT INTO howdi_active_days(user_id,day) VALUES($1,'2026-08-23'),($1,'2026-08-24')`,[C.id]);
    clock=new Date('2026-10-23T05:00:00Z');await hit(C.id,'POST','/api/v8/me/active-day');
    const left=(await pool.query(`SELECT to_char(day,'YYYY-MM-DD') d FROM howdi_active_days WHERE user_id=$1 ORDER BY day`,[C.id])).rows.map((q)=>q.d);
    t('retention 60 days: older rows deleted, boundary day kept',!left.includes('2026-08-23')&&left.includes('2026-08-24'),left);
    on=false;x=await hit(C.id,'POST','/api/v8/me/active-day');t('disabled feature -> 404 and nothing recorded',x.st===404&&x.b.code==='ACTIVE_DAYS_DISABLED'&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1 AND day='2026-10-23'`,[C.id])).rows[0].c===1);
    x=await hit(0,'POST','/api/v8/me/active-day');t('disabled + signed out is still 401 (no probing of the flag)',x.st===401);
    on=true;const bad=createActiveDays({pool:{query:async()=>{throw new Error('db down');}},sendJSON:(res,st,b)=>{res._r={st,b};},getSessionUserFromRequest:async()=>({id:1}),enabled:()=>true});
    { const res={setHeader(){}};await bad.handle({method:'GET'},res,{pathname:'/api/v8/me/active-week'});t('database failure -> 503 ACTIVE_DAYS_UNAVAILABLE, no internals leaked',res._r.st===503&&res._r.b.code==='ACTIVE_DAYS_UNAVAILABLE'&&!/db down/.test(JSON.stringify(res._r.b)),res._r); }
    x=await hit(C.id,'GET','/api/v8/other');t('unrelated paths are not handled',x.handled===false);
    // ---- regression: neighbouring routes unaffected, and account deletion cascades
    r=await call('GET','/api/v8/safety/blocks',A);t('regression: /api/v8/safety/blocks still works',r.status===200);
    r=await call('GET','/api/health',OUT);t('regression: health ok',r.status===200);
    await pool.query(`DELETE FROM users WHERE id=$1`,[C.id]);t('removing the account removes its active days (FK cascade)',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1`,[C.id])).rows[0].c===0);
    t('no unhandled errors in the server log',!/ReferenceError|TypeError|UnhandledPromise/.test(log),log.slice(-300));
  }catch(e){fail++;console.log('EXC',e&&e.stack||e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`active-days-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
