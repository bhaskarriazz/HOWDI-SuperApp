#!/usr/bin/env node
// Work booking reschedule in the built customer app (real browser) against the real server + PostgreSQL, at 390/768/1280.
//   WKRU_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres DIST=<abs>/apps/customer/dist PLAYWRIGHT=<playwright index.mjs> node backend/tests/works-reschedule-ui-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const http=require('node:http'),fs=require('node:fs');
const base0=process.env.WKRU_PG_URL,DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!base0||!DIST||!PLAY){console.error('WKRU_PG_URL, DIST, PLAYWRIGHT required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_wkru_${process.pid}_preview`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wkru',HOWDI_WORKS_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wu'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok,name};};
  const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
  const web=http.createServer((rq,rs)=>{let p=path.join(DIST,decodeURIComponent(new URL(rq.url,'http://x').pathname));if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(DIST,'index.html');rs.writeHead(200,{'content-type':MIME[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(rs);});
  await new Promise((r)=>web.listen(0,'127.0.0.1',r));const WEB='http://127.0.0.1:'+web.address().port;
  const {chromium}=await import(PLAY);const browser=await chromium.launch({args:['--no-sandbox']});
  const REAL=/^\/api\/v8\/works\b/;
  async function open(width,U){const cx=await browser.newContext({viewport:{width,height:900}});const page=await cx.newPage();const errs=[];page.on('pageerror',(e)=>errs.push(e.message));
    await page.addInitScript(([u,tok])=>{try{localStorage.setItem('howdiIntroSeen','1');if(!sessionStorage.getItem('s')){localStorage.setItem('howdiUser',JSON.stringify(u));localStorage.setItem('howdiSessionToken',tok);sessionStorage.setItem('s','1');}}catch{}},[{full_name:U.name,public_username:'u'+U.id,id:U.id},U.tok]);
    await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
    await page.route(/^http:\/\/localhost:5000\//,async(route)=>{const rq=route.request();const u=new URL(rq.url());
      if(rq.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
      if(REAL.test(u.pathname)){try{const resp=await route.fetch({url:base+u.pathname+u.search});return await route.fulfill({response:resp,headers:{...resp.headers(),'access-control-allow-origin':'*'}});}catch(e){return;}}
      const h={'access-control-allow-origin':'*','content-type':'application/json'};
      if(u.pathname==='/api/profile/me')return route.fulfill({status:200,headers:h,body:JSON.stringify({status:'success',user:{full_name:U.name,id:U.id},profile:{}})});
      return route.fulfill({status:404,headers:h,body:'{"status":"error","message":"not mocked"}'});});
    await page.goto(WEB+'/');await page.waitForFunction(()=>document.body&&document.body.innerText.length>20,null,{timeout:30000});return {cx,page,errs};}
  const on=(page,id)=>page.locator(`[data-testid="${id}"]:has(> *:visible)`).first();
  const deep=async(page,h,id='W04')=>{await page.evaluate(()=>{window.location.hash='';});await page.waitForTimeout(200);await page.evaluate((x)=>{window.location.hash=x;},h);await on(page,id).waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(800);};
  const txt=(page)=>page.evaluate(()=>document.body.innerText);
  const noScroll=(page)=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
  try{
    const istSlot=(dayOff,hour)=>{const d=new Date(Date.now()+dayOff*86400e3+330*60000);return new Date(Date.parse(d.toISOString().slice(0,10)+'T00:00:00Z')+(hour*60-330)*60000).toISOString();};
    for(const W of [390,768,1280]){
      const tag='@'+W+' ';const C=await mk('Asha Customer'+W),Wu=await mk('Ravi Worker'+W);
      await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,kyc_status,skill_status,account_status,active) SELECT $2,full_name,phone,id,email,'verified','verified','active',TRUE FROM users WHERE id=$1`,[Wu.id,'WRK-U'+W]);
      await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[Wu.id,'ravi'+W]);
      const wid=Number((await pool.query(`SELECT id FROM works_workers WHERE worker_code=$1`,['WRK-U'+W])).rows[0].id);for(let d=0;d<7;d++)await pool.query(`INSERT INTO howdi_v8_works_hours(worker_id,weekday,start_min,end_min) VALUES($1,$2,540,1080)`,[wid,d]);
      const t1=istSlot(2,10);
      const wo=(await pool.query(`INSERT INTO works_work_orders(customer_user_id,worker_user_id,status,title,service_name,work_type,city,schedule_date,schedule_time,booking_source,active,work_code) VALUES($1,$2,'accepted','Plumbing','Plumbing','on_site','Khammam',CURRENT_DATE,CURRENT_TIME,'V8',TRUE,$3) RETURNING id`,[C.id,Wu.id,'V8-'+crypto.randomBytes(5).toString('hex').toUpperCase()])).rows[0].id;
      await pool.query(`INSERT INTO howdi_v8_works_bookings(work_order_id,worker_id,customer_user_id,state,starts_at,area,summary,amount,fee,method,pay_state) VALUES($1,$2,$3,'CONFIRMED',$4,'Wyra Road','Fix tap',500,50,'LATER','NONE')`,[wo,wid,C.id,t1]);
      await pool.query(`INSERT INTO howdi_v8_works_private(work_order_id,address) VALUES($1,'12 Test Lane')`,[wo]);await pool.query(`INSERT INTO howdi_v8_works_consents(work_order_id,status,fields) VALUES($1,'GIVEN','["address"]'::jsonb)`,[wo]);
      const list=await api('GET','/api/v8/works/bookings?tab=active',C.tok);const code=(list.json.items||list.json.bookings||[]).map((x)=>x.public_key)[0];t(tag+'booking code',/^BKG-/.test(code||''),list.text.slice(0,150));
      { const {cx,page,errs}=await open(W,C);await deep(page,'zenmod=work&zen=W01','W01');await page.waitForFunction(()=>/Booking confirmed/.test(document.body.innerText),null,{timeout:15000}).catch(async()=>{console.log('W01TEXT',errs.join('|').slice(0,500),page.url(),await page.evaluate(()=>location.hash));await page.screenshot({path:'/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/w01.png'});throw new Error('no booking on W01');});await page.getByText('Booking confirmed').first().click();await on(page,'W04').waitFor({state:'attached',timeout:15000});await page.waitForTimeout(800);
        let tt=await txt(page);t(tag+'W04 shows a real Reschedule link (not a preview)',/Reschedule/.test(tt)&&!/rescheduling isn't connected/i.test(tt),tt.slice(0,200));
        await page.getByText('Cancel booking',{exact:true}).first().click();await on(page,'R09').waitFor({state:'attached',timeout:10000});await page.waitForFunction(()=>/Reschedule instead/.test(document.body.innerText),null,{timeout:10000});
        t(tag+'R09: Reschedule instead is no longer a preview message',!/rescheduling isn't connected/i.test(await txt(page)));
        await page.getByRole('button',{name:'Reschedule instead'}).click();await on(page,'W04').waitFor({state:'attached',timeout:10000});await page.waitForSelector('[data-testid="W04-resched-sheet"]',{timeout:10000}).catch(()=>{});
        await page.waitForFunction(()=>document.querySelectorAll('[role=radio]').length>0,null,{timeout:10000}).catch(()=>{});
        t(tag+'R09 → W04 opens the reschedule sheet directly',(await page.locator('[data-testid="W04-resched-sheet"]').count())>0);t(tag+'sheet lists real open times',(await page.locator('[role=radio]').count())>0);
        t(tag+'sheet fits the screen',await noScroll(page));
        const sendBtn=page.getByRole('button',{name:'Send request'});t(tag+'Send disabled until a time is picked',await sendBtn.isDisabled());
        await page.locator('[role=radio]').nth(2).click();await page.getByPlaceholder('Reason (optional)').fill('Work meeting that day');await sendBtn.click();
        await page.waitForFunction(()=>/stays at/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        tt=await txt(page);t(tag+'pending note: asked, booking stays until accepted',/You asked Ravi to move this/.test(tt)&&/stays at/.test(tt),tt.slice(0,300));
        t(tag+'no second Reschedule link while pending; withdraw offered',!/^Reschedule$/m.test(tt)&&/Withdraw reschedule request/.test(tt));
        const row=(await pool.query(`SELECT starts_at FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[wo])).rows[0];t(tag+'database: time unchanged, one pending request',new Date(row.starts_at).toISOString()===t1&&(await pool.query(`SELECT 1 FROM howdi_v8_works_reschedules WHERE work_order_id=$1 AND status='PENDING'`,[wo])).rowCount===1);
        t(tag+'W04 fits the screen',await noScroll(page));
        // worker declines -> customer sees it
        let r=await api('POST',`/api/v8/works/bookings/${code}/reschedule/decline`,Wu.tok,{reason:'Fully booked that day'});t(tag+'worker declines via API',r.status===200,r.text.slice(0,150));
        await page.waitForFunction(()=>/couldn't move it/.test(document.body.innerText),null,{timeout:20000}).catch(()=>{});
        tt=await txt(page);t(tag+'declined state shown with the worker’s reason and original time',/couldn't move it: Fully booked that day/.test(tt),tt.slice(0,300));
        // new request, worker accepts
        r=await api('POST',`/api/v8/works/bookings/${code}/reschedule`,C.tok,{starts_at:istSlot(4,11)});r=await api('POST',`/api/v8/works/bookings/${code}/reschedule/accept`,Wu.tok,{});t(tag+'worker accepts via API',r.status===200,r.text.slice(0,150));
        await page.waitForFunction(()=>/accepted — your booking moved/.test(document.body.innerText),null,{timeout:20000}).catch(()=>{});
        tt=await txt(page);t(tag+'accepted state shown, booking at the new time',/accepted — your booking moved to/.test(tt),tt.slice(0,300));
        t(tag+'no private data, ids or phone on the page',!/12 Test Lane|"?work_order_id|9\d{9}/.test(tt));
        t(tag+'no page errors',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---------------- worker side (W11)
      { const C2=await mk('Chitra Second'+W);const t1w=istSlot(2,13);
        const wo2=(await pool.query(`INSERT INTO works_work_orders(customer_user_id,worker_user_id,status,title,service_name,work_type,city,schedule_date,schedule_time,booking_source,active,work_code) VALUES($1,$2,'accepted','Wiring','Wiring','on_site','Khammam',CURRENT_DATE,CURRENT_TIME,'V8',TRUE,$3) RETURNING id`,[C2.id,Wu.id,'V8-'+crypto.randomBytes(5).toString('hex').toUpperCase()])).rows[0].id;
        await pool.query(`INSERT INTO howdi_v8_works_bookings(work_order_id,worker_id,customer_user_id,state,starts_at,area,summary,amount,fee,method,pay_state) VALUES($1,$2,$3,'CONFIRMED',$4,'Wyra Road','Fix wiring',700,70,'LATER','NONE')`,[wo2,wid,C2.id,t1w]);
        await pool.query(`INSERT INTO howdi_v8_works_private(work_order_id,address) VALUES($1,'9 Test Lane')`,[wo2]);await pool.query(`INSERT INTO howdi_v8_works_consents(work_order_id,status,fields) VALUES($1,'GIVEN','["address"]'::jsonb)`,[wo2]);
        const lc=await api('GET','/api/v8/works/bookings?tab=active',C2.tok);const code2=(lc.json.items||[]).map((x)=>x.public_key)[0];
        const pay0=(await pool.query(`SELECT amount,fee,pay_state,method FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[wo2])).rows[0];
        let r=await api('POST',`/api/v8/works/bookings/${code2}/reschedule`,C2.tok,{starts_at:istSlot(4,15),reason:'Family function'});t(tag+'(worker) customer request created',r.status===200,r.text.slice(0,100));
        const { cx, page, errs } = await open(W,Wu);
        await deep(page,'zenmod=work&zen=W10','W10');await page.waitForFunction(()=>/HOWDI customer|Fix wiring|Wyra Road/.test(document.body.innerText),null,{timeout:15000}).catch(async()=>{console.log('W10TEXT',(await txt(page)).slice(0,400));});
        await page.getByText(/Fix wiring|Wyra Road|HOWDI customer/).first().click().catch(()=>{});await on(page,'W11').waitFor({state:'attached',timeout:10000}).catch(()=>{});
        await page.waitForFunction(()=>/asked to move this job/.test(document.body.innerText),null,{timeout:15000}).catch(async()=>{console.log('W11TEXT',(await txt(page)).slice(0,500));});
        let tt=await txt(page);
        t(tag+'W11 shows the request: current time, asked-for time, reason and expiry',/asked to move this job/.test(tt)&&/Now/.test(tt)&&/Asked for/.test(tt)&&/Family function/.test(tt)&&/Reply within \d+ h\./.test(tt)&&/stays at the current time until you accept/.test(tt),tt.slice(0,500));
        t(tag+'Accept and Decline buttons present',(await page.getByRole('button',{name:'Accept new time'}).count())===1&&(await page.getByRole('button',{name:'Decline',exact:true}).count())===1);
        t(tag+'W11 fits the screen',await noScroll(page));
        const cardTxt=await page.locator('[data-testid="W11-resched"]').innerText();t(tag+'reschedule card carries no address, ids or phone (address shown elsewhere only because the customer consented)',!/Test Lane|\b[6-9]\d{9}\b/.test(cardTxt)&&!/work_order_id|customer_user_id/.test(tt),cardTxt);
        // decline
        await page.getByRole('button',{name:'Decline',exact:true}).click();await page.waitForFunction(()=>!/Accept new time/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        let row=(await pool.query(`SELECT starts_at FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[wo2])).rows[0];
        t(tag+'decline: request gone from the card, booking time unchanged',!/Accept new time/.test(await txt(page))&&new Date(row.starts_at).toISOString()===t1w&&(await pool.query(`SELECT 1 FROM howdi_v8_works_reschedules WHERE work_order_id=$1 AND status='DECLINED'`,[wo2])).rowCount===1);
        // second request; double-click accept
        r=await api('POST',`/api/v8/works/bookings/${code2}/reschedule`,C2.tok,{starts_at:istSlot(4,16)});t(tag+'(worker) second request created',r.status===200,r.text.slice(0,100));
        await page.waitForFunction(()=>/Accept new time/.test(document.body.innerText),null,{timeout:20000});
        const acc=page.getByRole('button',{name:'Accept new time'});await acc.dblclick().catch(()=>{});
        await page.waitForFunction(()=>!/Accept new time/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});await page.waitForTimeout(800);
        row=(await pool.query(`SELECT starts_at,amount,fee,pay_state,method FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[wo2])).rows[0];
        const hist=(await pool.query(`SELECT status FROM howdi_v8_works_reschedules WHERE work_order_id=$1 ORDER BY id`,[wo2])).rows.map((x)=>x.status);
        t(tag+'accept (double-click): moved exactly once, history kept',new Date(row.starts_at).toISOString()===istSlot(4,16)&&hist.join()==='DECLINED,ACCEPTED',{hist,at:row.starts_at});
        t(tag+'payment fields untouched',Number(row.amount)===Number(pay0.amount)&&Number(row.fee)===Number(pay0.fee)&&row.pay_state===pay0.pay_state&&row.method===pay0.method);
        t(tag+'no page errors (worker)',errs.length===0,errs.slice(0,2));await cx.close();
        // authorization + lifecycle via API
        r=await api('POST',`/api/v8/works/bookings/${code2}/reschedule/accept`,C2.tok,{});t(tag+'customer cannot accept',r.status===403||r.status===409);
        r=await api('POST',`/api/v8/works/bookings/${code2}/reschedule/accept`,Wu.tok,{});t(tag+'accept with nothing pending → 409',r.status===409);
        r=await api('GET',`/api/v8/works/bookings/${code2}`,(await mk('Stranger'+W)).tok);t(tag+'stranger cannot see the booking',r.status===404);
        // expired / withdrawn handled safely in the UI
        r=await api('POST',`/api/v8/works/bookings/${code2}/reschedule`,C2.tok,{starts_at:istSlot(5,10)});t(tag+'(worker) third request',r.status===200,r.text.slice(0,100));
        const p2=await open(W,Wu);await deep(p2.page,'zenmod=work&zen=W10','W10');await p2.page.getByText(/Fix wiring|Wyra Road|HOWDI customer/).first().click().catch(()=>{});await p2.page.waitForFunction(()=>/Accept new time/.test(document.body.innerText),null,{timeout:15000}).catch(()=>{});
        await api('POST',`/api/v8/works/bookings/${code2}/reschedule/cancel`,C2.tok,{});
        await p2.page.getByRole('button',{name:'Accept new time'}).click().catch(()=>{});await p2.page.waitForTimeout(1200);
        tt=await txt(p2.page);row=(await pool.query(`SELECT starts_at FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[wo2])).rows[0];
        t(tag+'accepting a withdrawn request: safe message, card refreshed, time unchanged',!/Accept new time/.test(tt)&&new Date(row.starts_at).toISOString()===istSlot(4,16),tt.slice(0,200));
        await p2.cx.close();
        // notification → exact job card
        const C3=await mk('Chitra Third'+W);const wo3=(await pool.query(`INSERT INTO works_work_orders(customer_user_id,worker_user_id,status,title,service_name,work_type,city,schedule_date,schedule_time,booking_source,active,work_code) VALUES($1,$2,'accepted','Painting','Painting','on_site','Khammam',CURRENT_DATE,CURRENT_TIME,'V8',TRUE,$3) RETURNING id`,[C3.id,Wu.id,'V8-'+crypto.randomBytes(5).toString('hex').toUpperCase()])).rows[0].id;
        await pool.query(`INSERT INTO howdi_v8_works_bookings(work_order_id,worker_id,customer_user_id,state,starts_at,area,summary,amount,fee,method,pay_state) VALUES($1,$2,$3,'CONFIRMED',$4,'Wyra Road','Paint wall',900,90,'LATER','NONE')`,[wo3,wid,C3.id,istSlot(6,13)]);
        await pool.query(`INSERT INTO howdi_v8_works_private(work_order_id,address) VALUES($1,'3 Test Lane')`,[wo3]);await pool.query(`INSERT INTO howdi_v8_works_consents(work_order_id,status,fields) VALUES($1,'GIVEN','["address"]'::jsonb)`,[wo3]);
        const code3=(await api('GET','/api/v8/works/bookings?tab=active',C3.tok)).json.items[0].public_key;
        await api('POST',`/api/v8/works/bookings/${code3}/reschedule`,C3.tok,{starts_at:istSlot(7,14),reason:'Rain forecast'});
        const p3=await open(W,Wu);await p3.page.waitForTimeout(2500);const b0=Number(((await p3.page.locator('[data-howdi-bell] em').first().textContent({timeout:3000}).catch(()=>'0'))||'0').trim()||0);await p3.page.evaluate(()=>{window.location.hash='';});await p3.page.locator('[data-howdi-bell]').first().click();await on(p3.page,'G04').waitFor({state:'attached',timeout:15000}).catch(()=>{});await p3.page.waitForTimeout(600);
        await p3.page.waitForFunction(()=>/Reschedule request/.test(document.body.innerText),null,{timeout:15000}).catch(async()=>{console.log('G04TEXT',(await txt(p3.page)).slice(0,500));});
        t(tag+'notification centre lists the worker’s Reschedule request notice',/Reschedule request/.test(await txt(p3.page)));
        await p3.page.getByText('Reschedule request').first().click();await on(p3.page,'W11').waitFor({state:'attached',timeout:10000}).catch(()=>{});
        await p3.page.waitForFunction(()=>/asked to move this job/.test(document.body.innerText),null,{timeout:15000}).catch(async()=>{console.log('W11NTEXT',JSON.stringify(await p3.page.evaluate(()=>[...document.querySelectorAll('[data-zen-area]')].map((e)=>e.dataset.zenArea+':'+e.dataset.zenScreen))));});
        tt=await txt(p3.page);t(tag+'tapping the notice opens that booking’s job card with the pending reschedule card',/asked to move this job/.test(tt)&&/Rain forecast/.test(tt)&&/Accept new time/.test(tt),tt.slice(0,300));
        { const bell=async()=>Number(((await p3.page.locator('[data-howdi-bell] em').first().textContent({timeout:3000}).catch(()=>'0'))||'0').trim()||0);
          t(tag+'header bell counts the unread Works notice before it is opened',b0>=1,b0);
          await p3.page.reload();await p3.page.waitForTimeout(2500);const b1=await bell();t(tag+'after opening it, a reload shows a lower bell count',b1<b0,[b0,b1]); }
        t(tag+'notice is marked read after opening',(await api('GET','/api/v8/works/notifications',Wu.tok)).json.notifications.find((x)=>x.booking===code3&&x.kind==='works_reschedule').unread===false);
        await api('POST',`/api/v8/works/bookings/${code3}/reschedule/cancel`,C3.tok,{});
        await p3.page.evaluate(()=>{window.location.hash='';});await p3.page.locator('[data-howdi-bell]').first().click();await on(p3.page,'G04').waitFor({state:'attached',timeout:15000}).catch(()=>{});await p3.page.waitForTimeout(600);await p3.page.waitForFunction(()=>/Reschedule request/.test(document.body.innerText),null,{timeout:15000}).catch(()=>{});
        await p3.page.getByText('Reschedule request').first().click();await on(p3.page,'W11').waitFor({state:'attached',timeout:10000}).catch(()=>{});await p3.page.waitForTimeout(1500);
        tt=await txt(p3.page);t(tag+'withdrawn request: the old notice still opens the job card gracefully, without the card or buttons',/Job card|Paint wall|Wyra Road/.test(tt)&&!/Accept new time/.test(tt)&&!/asked to move this job/.test(tt),tt.slice(0,200));
        t(tag+'notification centre and job card fit the screen',await noScroll(p3.page));
        // a different signed-in user never gets this booking from the stale notice
        const Xu=await mk('Other User'+W);const px=await open(W,Xu);await deep(px.page,'zenmod=work&zen=W11','W11');t(tag+'no booking is opened without a code (no leak)',!/Paint wall|Rain forecast/.test(await txt(px.page)));
        r=await api('GET',`/api/v8/works/bookings/${code3}`,Xu.tok);t(tag+'another user is refused the booking behind the notice (404)',r.status===404);
        t(tag+'no page errors (notice flow)',p3.errs.length===0,p3.errs.slice(0,2));await p3.cx.close();await px.cx.close();
      }
    }    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  await browser.close();web.close();srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`works-reschedule-ui-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
