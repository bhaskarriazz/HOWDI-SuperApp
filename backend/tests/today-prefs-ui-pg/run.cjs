#!/usr/bin/env node
// X21 Today-card hide/pause in the built customer app (real browser) against the real server + PostgreSQL, at 390/768/1280.
//   TDU_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres DIST=<abs>/apps/customer/dist PLAYWRIGHT=<playwright index.mjs> node backend/tests/today-prefs-ui-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const http=require('node:http'),fs=require('node:fs');
const base0=process.env.TDU_PG_URL,DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!base0||!DIST||!PLAY){console.error('TDU_PG_URL, DIST, PLAYWRIGHT required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_tdu_${process.pid}_preview`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wkru',HOWDI_TODAY_PREFS:'1',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wu'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok,name};};
  const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
  const web=http.createServer((rq,rs)=>{let p=path.join(DIST,decodeURIComponent(new URL(rq.url,'http://x').pathname));if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(DIST,'index.html');rs.writeHead(200,{'content-type':MIME[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(rs);});
  await new Promise((r)=>web.listen(0,'127.0.0.1',r));const WEB='http://127.0.0.1:'+web.address().port;
  const {chromium}=await import(PLAY);const browser=await chromium.launch({args:['--no-sandbox']});
  const REAL=/^\/api\/v8\/me\/today-prefs/;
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
  const toX21=async(page)=>{await page.locator('[data-howdi-bell]').first().click();await page.locator('[data-testid="G04"]').first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(400);await page.evaluate(()=>{window.location.hash='zen=X21';});await page.locator('[data-testid="X21"]').first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(1500);};
  const sw=(page,name)=>page.getByRole('switch',{name});
  const acct=async(u)=>(await pool.query(`SELECT paused,personalised,hidden_topics FROM howdi_today_prefs WHERE user_id=$1`,[u.id])).rows;
  const fail503=(pg,method)=>pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/today-prefs/,(r)=>(method&&r.request().method()!==method?r.fallback():r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"status":"error","code":"TODAY_PREFS_UNAVAILABLE"}'})));
  try{
    for(const W of [390,768,1280]){const tag='@'+W+' ';
      const U=await mk('Today Walker'+W);const p=await open(W,U);await toX21(p.page);let tt=await txt(p.page);
      t(tag+'approved X21 controls present',/Today for you/.test(tt)&&/Personalised cards/.test(tt)&&/Pause today cards/.test(tt)&&/Show less like this/.test(tt),tt.slice(0,200));
      t(tag+'opening X21 creates no account row',(await acct(U)).length===0);
      // hide (first explicit change seeds the account)
      await p.page.getByText('Show less like this').first().click();await p.page.waitForTimeout(1500);tt=await txt(p.page);
      let rows=await acct(U);t(tag+'hide saves to the account (first change seeds it)',rows.length===1&&rows[0].hidden_topics.length===1&&rows[0].paused===false&&rows[0].personalised===true,rows);
      const topic=rows[0]?.hidden_topics[0];t(tag+'hidden topic chip appears with restore',new RegExp(topic+' · Show again').test(tt)&&/Hidden topics/.test(tt),tt.slice(0,260));
      // pause / resume
      await sw(p.page,'Pause today cards').click();await p.page.waitForTimeout(1500);tt=await txt(p.page);rows=await acct(U);
      t(tag+'pause saves and shows the paused card',rows[0].paused===true&&/Today cards are paused/.test(tt)&&rows[0].hidden_topics.length===1,[rows,tt.slice(0,160)]);
      t(tag+'fits the screen',await noScroll(p.page));
      // another device (fresh browser, no local data) sees the account state
      const p2=await open(W,U);await toX21(p2.page);tt=await txt(p2.page);
      t(tag+'another device shows the account state (paused, topic hidden) with no local data',/Today cards are paused/.test(tt)&&new RegExp(topic+' · Show again').test(tt),tt.slice(0,260));
      await sw(p2.page,'Personalised cards').click();await p2.page.waitForTimeout(1500);
      // first device acts again: the other device's change must survive
      await p.page.getByRole('button',{name:/Resume today cards/}).click();await p.page.waitForTimeout(1500);rows=await acct(U);
      t(tag+'resume on device 1 keeps device 2\'s personalised change (no overwrite)',rows[0].paused===false&&rows[0].personalised===false&&rows[0].hidden_topics.length===1,rows);
      await p.page.getByRole('button',{name:new RegExp(topic+' · Show again')}).click();await p.page.waitForTimeout(1500);rows=await acct(U);tt=await txt(p.page);
      t(tag+'restore via the existing chip removes the topic',rows[0].hidden_topics.length===0&&!/Hidden topics/.test(tt),[rows,tt.slice(0,100)]);
      t(tag+'no page errors',p.errs.length===0&&p2.errs.length===0,[...p.errs,...p2.errs].slice(0,2));await p.cx.close();await p2.cx.close();
      // existing account is never overwritten by another device's local prefs; the first action from it adds only its change
      const U2=await mk('Today Local'+W);await pool.query(`INSERT INTO howdi_today_prefs(user_id,paused,personalised,hidden_topics) VALUES($1,FALSE,TRUE,'{earn}')`,[U2.id]);
      const p3=await open(W,U2,async(pg)=>{await pg.addInitScript(()=>{try{localStorage.setItem('howdi.prefs.v1',JSON.stringify({neverTopics:['grow'],todayPaused:true,personalised:false}));}catch{}});});
      await toX21(p3.page);tt=await txt(p3.page);
      t(tag+'device prefs do not override an existing account row',/earn · Show again/.test(tt)&&!/grow · Show again/.test(tt)&&!/Today cards are paused/.test(tt),tt.slice(0,260));
      t(tag+'signing in/opening imported nothing',JSON.stringify((await acct(U2))[0].hidden_topics)==='["earn"]'||(await acct(U2))[0].hidden_topics.join()==='earn');
      await sw(p3.page,'Pause today cards').click();await p3.page.waitForTimeout(1500);rows=await acct(U2);
      t(tag+'first action adds only its change (local grow/personalised not imported)',rows[0].paused===true&&rows[0].personalised===true&&rows[0].hidden_topics.join()==='earn',rows);await p3.cx.close();
      // account without a row: first change seeds from the device
      const U3=await mk('Today Seed'+W);const p4=await open(W,U3,async(pg)=>{await pg.addInitScript(()=>{try{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('howdi.prefs.v1',JSON.stringify({neverTopics:['grow'],personalised:false}));}}catch{}});});
      await toX21(p4.page);t(tag+'no row yet: the device state is what is shown',/grow · Show again/.test(await txt(p4.page))&&(await acct(U3)).length===0);
      await sw(p4.page,'Pause today cards').click();await p4.page.waitForTimeout(1500);rows=await acct(U3);
      t(tag+'first explicit change seeds the account with the device state plus that change',rows.length===1&&rows[0].paused===true&&rows[0].personalised===false&&rows[0].hidden_topics.join()==='grow',rows);await p4.cx.close();
      // failed save is not shown as saved
      const U4=await mk('Today Fail'+W);const p5=await open(W,U4);await toX21(p5.page);await fail503(p5.page,'PUT');
      await sw(p5.page,'Pause today cards').click();await p5.page.waitForTimeout(1500);tt=await txt(p5.page);
      t(tag+'failed save: clear error message',/Couldn.t save that/.test(await p5.page.evaluate(()=>[...document.querySelectorAll('.zk-toast')].map((e)=>e.textContent).join(' '))));
      t(tag+'failed save: change not shown as saved, nothing stored',!/Today cards are paused/.test(tt)&&(await sw(p5.page,'Pause today cards').getAttribute('aria-checked'))==='false'&&(await acct(U4)).length===0,[(await sw(p5.page,'Pause today cards').getAttribute('aria-checked')),(await acct(U4)).length]);
      t(tag+'failed save fits the screen',await noScroll(p5.page));await p5.cx.close();
      // service unavailable on load → honest device fallback with a note
      const U5=await mk('Today Down'+W);const p6=await open(W,U5,(pg)=>fail503(pg));await toX21(p6.page);tt=await txt(p6.page);
      t(tag+'unavailable service: note shown, device fallback works, nothing stored',/couldn.t reach your saved settings/i.test(tt),tt.slice(0,200));
      await sw(p6.page,'Pause today cards').click();await p6.page.waitForTimeout(800);t(tag+'unavailable service: change stays on this device',/Today cards are paused/.test(await txt(p6.page))&&(await acct(U5)).length===0);await p6.cx.close();
      // feature off (404) → quiet device mode, no note
      const U6=await mk('Today Off'+W);const p7=await open(W,U6,(pg)=>pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/today-prefs/,(r)=>r.fulfill({status:404,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"status":"error","code":"TODAY_PREFS_DISABLED"}'})));
      await toX21(p7.page);tt=await txt(p7.page);await sw(p7.page,'Pause today cards').click();await p7.page.waitForTimeout(800);
      t(tag+'feature off: no error note, device pause works, nothing stored',!/couldn.t reach/i.test(tt)&&/Today cards are paused/.test(await txt(p7.page))&&(await acct(U6)).length===0);await p7.cx.close();
    }
    { const cx=await browser.newContext({viewport:{width:390,height:900}});const page=await cx.newPage();let hits=0;page.on('request',(q)=>{if(/today-prefs/.test(q.url()))hits++;});
      await page.addInitScript(()=>{try{localStorage.setItem('howdiIntroSeen','1');}catch{}});await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
      await page.route(/^http:\/\/localhost:5000\//,(route)=>route.fulfill({status:404,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'}));
      await page.goto(WEB+'/');await page.waitForTimeout(2000);await page.evaluate(()=>{window.location.hash='zen=X21';});await page.waitForTimeout(1500);
      t('signed out: no account call is made',hits===0,hits);await cx.close(); }
    t('no unhandled errors in the server log',!/ReferenceError|TypeError|UnhandledPromise/.test(log),log.slice(-300));
  }catch(e){fail++;console.log('EXC',e);}
  await browser.close();web.close();srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`today-prefs-ui-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
