#!/usr/bin/env node
// X24 Life moments account sync (+ New baby consent) in the built customer app (real browser) against the real server + PostgreSQL, at 390/768/1280.
//   LMU_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres DIST=<abs>/apps/customer/dist PLAYWRIGHT=<playwright index.mjs> node backend/tests/life-moments-ui-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const http=require('node:http'),fs=require('node:fs');
const base0=process.env.LMU_PG_URL,DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!base0||!DIST||!PLAY){console.error('LMU_PG_URL, DIST, PLAYWRIGHT required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_lmu_${process.pid}_preview`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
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
  const deepOld=async(page,h,id='W04')=>{await page.evaluate(()=>{window.location.hash='';});await page.waitForTimeout(200);await page.evaluate((x)=>{window.location.hash=x;},h);await isOn(page,id).waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(800);};
  const txt=(page)=>page.evaluate(()=>document.body.innerText);
  const noScroll=(page)=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
  const toScreen=async(page,id)=>{await page.locator('[data-howdi-bell]').first().click();await page.locator('[data-testid="G04"]').first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(400);await page.evaluate((x)=>{window.location.hash='zen='+x;},id);await page.locator(`[data-testid="${id}"]`).first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(1500);};
  const sw=(page,name)=>page.getByRole('switch',{name});
  const isOn=async(page,name)=>(await sw(page,name).getAttribute('aria-checked'))==='true';
  const acct=async(u)=>(await pool.query(`SELECT moments,hidden_topics,paused FROM howdi_today_prefs WHERE user_id=$1`,[u.id])).rows;
  const toast=(page)=>page.evaluate(()=>[...document.querySelectorAll('.zk-toast')].map((e)=>e.textContent).join(' '));
  const devMoments=(page)=>page.evaluate(()=>{try{return JSON.parse(localStorage.getItem('howdi.prefs.v1')||'{}').moments||{};}catch{return {};}});
  const seedDevice=(obj)=>async(pg)=>{await pg.addInitScript((o)=>{try{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('howdi.prefs.v1',JSON.stringify(o));}}catch{}},obj);};
  const failPut=(pg)=>pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/today-prefs/,(r)=>(r.request().method()!=='PUT'?r.fallback():r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"status":"error","code":"TODAY_PREFS_UNAVAILABLE"}'})));
  try{
    for(const W of [390,768,1280]){const tag='@'+W+' ';
      // ---- the four general moments sync; first change seeds the device state
      const U=await mk('Moment Walker'+W);const p=await open(W,U,seedDevice({moments:{travel:true}}));await toScreen(p.page,'X24');let tt=await txt(p.page);
      t(tag+'approved X24 controls and copy present',/Life moments/.test(tt)&&/Exam week/.test(tt)&&/Festival/.test(tt)&&/New baby/.test(tt)&&/Starting a shop/.test(tt)&&/Travelling/.test(tt)&&/never guess a moment/.test(tt),tt.slice(0,240));
      t(tag+'account signed in: banner says it is saved to the account',/Saved to your account/.test(tt));
      t(tag+'device state shown before any change; opening creates no account row',await isOn(p.page,'Travelling')&&(await acct(U)).length===0);
      await sw(p.page,'Exam week').click();await p.page.waitForTimeout(1500);let rows=await acct(U);
      t(tag+'exam syncs with no consent step; the first change seeded the device state',rows.length===1&&rows[0].moments.join()==='exam,travel',rows);
      t(tag+'no consent sheet for the four general moments',!/Save New baby to your account/.test(await txt(p.page)));
      await sw(p.page,'Festival').click();await sw(p.page,'Starting a shop').click().catch(()=>{});await p.page.waitForTimeout(1500);rows=await acct(U);
      t(tag+'several quick changes all land (festival, shop)',rows[0].moments.join()==='exam,festival,shop,travel',rows);
      await sw(p.page,'Travelling').click();await p.page.waitForTimeout(1200);t(tag+'turning one off removes it from the account',(await acct(U))[0].moments.join()==='exam,festival,shop');
      // ---- today card follows the account moment on another device
      const p2=await open(W,U);await toScreen(p2.page,'X21');tt=await txt(p2.page);
      t(tag+'another device: Today card reflects an account moment',/Exam week|Festival|Starting a shop/.test(tt),tt.slice(0,260));await p2.cx.close();
      // ---- New baby: sheet, close = no change
      await sw(p.page,'New baby').click();await p.page.waitForTimeout(600);tt=await txt(p.page);
      t(tag+'New baby asks first: explains sync across devices and removal',/Save New baby to your account/.test(tt)&&/follow you across your devices/.test(tt)&&/remove it any time/.test(tt)&&/Save to my account/.test(tt)&&/Keep on this device only/.test(tt),tt.slice(0,400));
      t(tag+'nothing is sent while the question is open',!(await acct(U))[0].moments.includes('baby')&&!(await isOn(p.page,'New baby')));
      t(tag+'consent sheet fits the screen',await noScroll(p.page));
      await p.page.keyboard.press('Escape');await p.page.waitForTimeout(500);
      if(/Save New baby to your account/.test(await txt(p.page)))await p.page.locator('.zk-sheet-x,[aria-label="Close"]').first().click().catch(()=>{});
      await p.page.waitForTimeout(400);t(tag+'dismissing the question changes nothing',!(await acct(U))[0].moments.includes('baby')&&!(await isOn(p.page,'New baby'))&&!((await devMoments(p.page)).baby));
      // ---- refusal keeps it on the device only
      await sw(p.page,'New baby').click();await p.page.waitForTimeout(500);await p.page.getByRole('button',{name:'Keep on this device only'}).click();await p.page.waitForTimeout(1200);
      t(tag+'refusal: New baby is on for this device only; the account never got the key',await isOn(p.page,'New baby')&&(await devMoments(p.page)).baby===true&&!(await acct(U))[0].moments.includes('baby'),[await devMoments(p.page),(await acct(U))[0].moments]);
      await sw(p.page,'Exam week').click();await p.page.waitForTimeout(1200);
      t(tag+'later account changes never carry the device-only baby',!(await acct(U))[0].moments.includes('baby')&&(await acct(U))[0].moments.join()==='festival,shop');
      const p3=await open(W,U);await toScreen(p3.page,'X24');t(tag+'another device does not see the device-only New baby',!(await isOn(p3.page,'New baby')));await p3.cx.close();
      // ---- consent: sync across devices, removable from anywhere
      await sw(p.page,'New baby').click();await p.page.waitForTimeout(600);t(tag+'turning a device-only New baby off is local (no question, nothing sent)',!(await isOn(p.page,'New baby'))&&!((await devMoments(p.page)).baby)&&!(await acct(U))[0].moments.includes('baby'));
      await sw(p.page,'New baby').click();await p.page.waitForTimeout(500);await p.page.getByRole('button',{name:'Save to my account'}).click();await p.page.waitForTimeout(1500);
      t(tag+'consent: baby is saved to the account (and not duplicated on the device)',(await acct(U))[0].moments.join()==='baby,festival,shop'&&await isOn(p.page,'New baby')&&!((await devMoments(p.page)).baby),[(await acct(U))[0].moments,await devMoments(p.page)]);
      const p4=await open(W,U);await toScreen(p4.page,'X24');t(tag+'another device shows New baby from the account',await isOn(p4.page,'New baby'));
      await sw(p4.page,'New baby').click();await p4.page.waitForTimeout(1500);
      t(tag+'turning it off on the other device removes it from the account, no question asked',!(await acct(U))[0].moments.includes('baby')&&!(await isOn(p4.page,'New baby'))&&!/Save New baby/.test(await txt(p4.page)));
      await p.page.reload();await p.page.waitForTimeout(1500);await toScreen(p.page,'X24');t(tag+'first device follows the removal',!(await isOn(p.page,'New baby')));
      t(tag+'fits the screen; no page errors',await noScroll(p.page)&&p.errs.length===0&&p4.errs.length===0,[...p.errs,...p4.errs].slice(0,2));await p.cx.close();await p4.cx.close();
      // ---- seeding excludes the device-only baby
      const U2=await mk('Moment Seed'+W);const q=await open(W,U2,seedDevice({moments:{baby:true,exam:true}}));await toScreen(q.page,'X24');
      t(tag+'no row yet: device moments shown (including device-only baby)',await isOn(q.page,'New baby')&&await isOn(q.page,'Exam week')&&(await acct(U2)).length===0);
      await sw(q.page,'Festival').click();await q.page.waitForTimeout(1500);rows=await acct(U2);
      t(tag+'first change seeds exam + festival and NOT the device-only baby',rows.length===1&&rows[0].moments.join()==='exam,festival',rows);
      t(tag+'device-only baby is still on for this device',await isOn(q.page,'New baby'));await q.cx.close();
      // ---- existing account row beats device moments; nothing imported
      const U3=await mk('Moment Authority'+W);await pool.query(`INSERT INTO howdi_today_prefs(user_id,moments) VALUES($1,'{travel}')`,[U3.id]);
      const q3=await open(W,U3,seedDevice({moments:{exam:true,shop:true}}));await toScreen(q3.page,'X24');
      t(tag+'account row is authoritative; device moments are not imported',await isOn(q3.page,'Travelling')&&!(await isOn(q3.page,'Exam week'))&&!(await isOn(q3.page,'Starting a shop'))&&(await acct(U3))[0].moments.join()==='travel');await q3.cx.close();
      // ---- failures
      const U4=await mk('Moment Fail'+W);const q4=await open(W,U4);await toScreen(q4.page,'X24');await failPut(q4.page);
      await sw(q4.page,'Exam week').click();await q4.page.waitForTimeout(1200);
      t(tag+'failed save: error shown, switch not shown as saved, nothing stored',/Couldn.t save that/.test(await toast(q4.page))&&!(await isOn(q4.page,'Exam week'))&&(await acct(U4)).length===0);
      await sw(q4.page,'New baby').click();await q4.page.waitForTimeout(500);await q4.page.getByRole('button',{name:'Save to my account'}).click();await q4.page.waitForTimeout(1200);
      t(tag+'failed consent save: error shown, baby not stored, not shown as on',/Couldn.t save that/.test(await toast(q4.page))&&(await acct(U4)).length===0&&!(await devMoments(q4.page)).baby);await q4.cx.close();
      const U5=await mk('Moment Down'+W);const q5=await open(W,U5,(pg)=>pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/today-prefs/,(r)=>r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'})));await toScreen(q5.page,'X24');
      tt=await txt(q5.page);await sw(q5.page,'Festival').click();await q5.page.waitForTimeout(600);await sw(q5.page,'New baby').click();await q5.page.waitForTimeout(600);
      t(tag+'service unavailable: note shown, banner says this device, changes stay local, no consent question, nothing stored',/couldn.t reach your saved settings/i.test(tt)&&/Saved on this device/.test(tt)&&await isOn(q5.page,'Festival')&&await isOn(q5.page,'New baby')&&!/Save New baby/.test(await txt(q5.page))&&(await acct(U5)).length===0);await q5.cx.close();
      const U6=await mk('Moment Off'+W);const q6=await open(W,U6,(pg)=>pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/today-prefs/,(r)=>r.fulfill({status:404,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"status":"error","code":"TODAY_PREFS_DISABLED"}'})));await toScreen(q6.page,'X24');
      await sw(q6.page,'Exam week').click();await q6.page.waitForTimeout(500);tt=await txt(q6.page);
      t(tag+'feature off: quiet device mode, no note',!/couldn.t reach/i.test(tt)&&/Saved on this device/.test(tt)&&await isOn(q6.page,'Exam week')&&(await acct(U6)).length===0);await q6.cx.close();
    }
    { const cx=await browser.newContext({viewport:{width:390,height:900}});const page=await cx.newPage();let hits=0;page.on('request',(q)=>{if(/today-prefs/.test(q.url()))hits++;});
      await page.addInitScript(()=>{try{localStorage.setItem('howdiIntroSeen','1');}catch{}});await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
      await page.route(/^http:\/\/localhost:5000\//,(route)=>route.fulfill({status:404,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'}));
      await page.goto(WEB+'/');await page.waitForTimeout(2000);await page.evaluate(()=>{window.location.hash='zen=X24';});await page.waitForTimeout(1500);
      await page.getByRole('switch',{name:'New baby'}).click().catch(()=>{});await page.waitForTimeout(500);
      t('signed out: no account call, no consent question, device-only',hits===0&&!/Save New baby/.test(await page.evaluate(()=>document.body.innerText)),hits);await cx.close(); }
    t('no unhandled errors in the server log',!/ReferenceError|TypeError|UnhandledPromise/.test(log),log.slice(-300));
  }catch(e){fail++;console.log('EXC',e);}
  await browser.close();web.close();srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`life-moments-ui-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
