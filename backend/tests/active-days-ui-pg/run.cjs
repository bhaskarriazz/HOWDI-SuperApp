#!/usr/bin/env node
// X26 Your week in the built customer app (real browser) against the real server + PostgreSQL, at 390/768/1280.
//   ACTU_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres DIST=<abs>/apps/customer/dist PLAYWRIGHT=<playwright index.mjs> node backend/tests/active-days-ui-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const http=require('node:http'),fs=require('node:fs');
const base0=process.env.ACTU_PG_URL,DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!base0||!DIST||!PLAY){console.error('ACTU_PG_URL, DIST, PLAYWRIGHT required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_actu_${process.pid}_preview`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wkru',HOWDI_ACTIVE_DAYS:'1',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wu'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok,name};};
  const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
  const web=http.createServer((rq,rs)=>{let p=path.join(DIST,decodeURIComponent(new URL(rq.url,'http://x').pathname));if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(DIST,'index.html');rs.writeHead(200,{'content-type':MIME[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(rs);});
  await new Promise((r)=>web.listen(0,'127.0.0.1',r));const WEB='http://127.0.0.1:'+web.address().port;
  const {chromium}=await import(PLAY);const browser=await chromium.launch({args:['--no-sandbox']});
  const REAL=/^\/api\/v8\/me\/active-/;
  async function open(width,U,pre,tz){const cx=await browser.newContext({viewport:{width,height:900},...(tz?{timezoneId:tz}:{})});const page=await cx.newPage();const errs=[];page.on('pageerror',(e)=>errs.push(e.message));
    await page.addInitScript(([u,tok])=>{try{localStorage.setItem('howdiIntroSeen','1');if(!sessionStorage.getItem('s')){localStorage.setItem('howdiUser',JSON.stringify(u));localStorage.setItem('howdiSessionToken',tok);sessionStorage.setItem('s','1');}}catch{}},[{full_name:U.name,public_username:'u'+U.id,id:U.id},U.tok]);
    await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
    await page.route(/^http:\/\/localhost:5000\//,async(route)=>{const rq=route.request();const u=new URL(rq.url());
      if(rq.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
      if(REAL.test(u.pathname)){try{const resp=await route.fetch({url:base+u.pathname+u.search});return await route.fulfill({response:resp,headers:{...resp.headers(),'access-control-allow-origin':'*'}});}catch(e){return;}}
      const h={'access-control-allow-origin':'*','content-type':'application/json'};
      if(u.pathname==='/api/profile/me')return route.fulfill({status:200,headers:h,body:JSON.stringify({status:'success',user:{full_name:U.name,id:U.id},profile:{}})});
      return route.fulfill({status:404,headers:h,body:'{"status":"error","message":"not mocked"}'});});
    if(pre)await pre(page);
    await page.goto(WEB+'/');await page.waitForFunction(()=>document.body&&document.body.innerText.length>20,null,{timeout:30000});return {cx,page,errs};}
  const on=(page,id)=>page.locator(`[data-testid="${id}"]:has(> *:visible)`).first();
  const deepOld=async(page,h,id='W04')=>{await page.evaluate(()=>{window.location.hash='';});await page.waitForTimeout(200);await page.evaluate((x)=>{window.location.hash=x;},h);await on(page,id).waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(800);};
  const txt=(page)=>page.evaluate(()=>document.body.innerText);
  const noScroll=(page)=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
  const deep=async(page)=>{await page.locator('[data-howdi-bell]').first().click();await page.locator('[data-testid="G04"]').first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(500);await page.evaluate(()=>{window.location.hash='zen=X26';});await page.locator('[data-testid="X26"]').first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(1500);};
  try{
    const istDayNow=()=>{const d=new Date(Date.now()+330*60000);return d.toISOString().slice(0,10);};const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];const today=istDayNow();const pretty=`${Number(today.slice(8))} ${MON[Number(today.slice(5,7))-1]}`;
    for(const W of [390,768,1280]){const tag='@'+W+' ';
      const U=await mk('Week Walker'+W);const p=await open(W,U);await deep(p.page);
      let tt=await txt(p.page);
      t(tag+'signed in: server count shown, saved to the account since today',/1 of 7/.test(tt)&&new RegExp(`since ${pretty}, saved to your account`).test(tt),tt.slice(0,300));
      t(tag+'one row recorded for exactly this person, for today (IST)',(await pool.query(`SELECT to_char(day,'YYYY-MM-DD') d FROM howdi_active_days WHERE user_id=$1`,[U.id])).rows.map((r)=>r.d).join()===today);
      t(tag+'approved layout intact: seven bars, Lessons/Things/Earnings rows, no rewards',(await p.page.locator('.zm-week > div').count())===7&&/Lessons finished/.test(tt)&&/Recorded earnings/.test(tt)&&/no streaks to lose/i.test(tt));
      t(tag+'no ids or raw history in the page',!/HWD-|MST-|user_id|uuid/i.test(tt));
      t(tag+'fits the screen',await noScroll(p.page));
      await p.page.reload();await p.page.waitForTimeout(1500);await deep(p.page);tt=await txt(p.page);
      t(tag+'reopening the same day does not add a second day',/1 of 7/.test(tt)&&(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1`,[U.id])).rows[0].c===1);
      t(tag+'no page errors',p.errs.length===0,p.errs.slice(0,2));await p.cx.close();
      // service unavailable → honest on-device fallback
      const U2=await mk('Week Offline'+W);const p2=await open(W,U2,(pg)=>pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/active-/,(r)=>r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"status":"error","code":"ACTIVE_DAYS_UNAVAILABLE"}'})));
      await deep(p2.page);tt=await txt(p2.page);
      t(tag+'unavailable service: falls back to the on-device count and says so',/on this device/.test(tt)&&/1 of 7/.test(tt)&&!/saved to your account/.test(tt),tt.slice(0,200));
      t(tag+'unavailable service: no record created for this person',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1`,[U2.id])).rows[0].c===0);
      t(tag+'fallback fits the screen',await noScroll(p2.page));await p2.cx.close();
    }
    // app start: opening HOWDI (never visiting X26) records today once, silently
    { const U=await mk('Home Only');const p=await open(1280,U);await p.page.waitForTimeout(3000);
      t('app start records today for a signed-in person without opening X26',(await pool.query(`SELECT to_char(day,'YYYY-MM-DD') d FROM howdi_active_days WHERE user_id=$1`,[U.id])).rows.map((r)=>r.d).join()===today);
      await p.page.reload();await p.page.waitForTimeout(2500);t('reloading the same day adds nothing',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_active_days WHERE user_id=$1`,[U.id])).rows[0].c===1);
      t('app start shows no error or banner',p.errs.length===0&&!/active-day|unavailable/i.test(await txt(p.page)),p.errs.slice(0,2));await p.cx.close(); }
    // device outside IST: the once-a-day guard uses the IST day, not the device's date
    for(const tz of ['America/Los_Angeles','Pacific/Auckland']){const U=await mk('Far Away');const p=await open(390,U,null,tz);await p.page.waitForTimeout(2500);
      const keys=await p.page.evaluate(()=>Object.keys(sessionStorage).filter((k)=>k.startsWith('howdiActiveDay:')));
      t(`device in ${tz}: dedupe key is the IST day (${today})`,keys.length===1&&keys[0]==='howdiActiveDay:'+today,keys);
      t(`device in ${tz}: the server recorded the IST day`,(await pool.query(`SELECT to_char(day,'YYYY-MM-DD') d FROM howdi_active_days WHERE user_id=$1`,[U.id])).rows.map((r)=>r.d).join()===today);await p.cx.close();}
    // signed out: no call is made, device copy only
    { const cx=await browser.newContext({viewport:{width:390,height:900}});const page=await cx.newPage();let hits=0;page.on('request',(q)=>{if(/\/api\/v8\/me\/active-/.test(q.url()))hits++;});
      await page.addInitScript(()=>{try{localStorage.setItem('howdiIntroSeen','1');}catch{}});await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
      await page.route(/^http:\/\/localhost:5000\//,(route)=>route.fulfill({status:404,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'}));
      await page.goto(WEB+'/');await page.waitForTimeout(2000);await page.evaluate(()=>{window.location.hash='zen=X26';});await page.waitForTimeout(1500);const tt=await txt(page);
      t('signed out: device-only copy and no server call',hits===0&&(!/saved to your account/.test(tt)),[hits,tt.slice(0,160)]);await cx.close(); }
    t('no unhandled errors in the server log',!/ReferenceError|TypeError|UnhandledPromise/.test(log),log.slice(-300));
  }catch(e){fail++;console.log('EXC',e);}
  await browser.close();web.close();srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`active-days-ui-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
