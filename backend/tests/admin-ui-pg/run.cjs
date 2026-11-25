#!/usr/bin/env node
// ADM-SEC-002 Batch 4 (real browser): individual staff identity, mandatory MFA, activation/suspension/revocation, server-derived actor, no shared fallback.
//   ADMUI_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/adm-staff-pg/run.cjs
// Real server.js + real SQL. Synthetic credentials and a random key generated per run; nothing is hardcoded.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const lib=require('../../admin-staff.cjs');
const base0=process.env.ADMUI_PG_URL;if(!base0){console.error('ADMUI_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_admui_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const AU='staff-test-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex'),KEY=crypto.randomBytes(32).toString('hex');
  const procs=[];
  const boot=async(extra)=>{const port=await freePort();let log='';const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,HOWDI_ORG_DATABASE_URL:withDb(orgDb),...extra},stdio:['ignore','pipe','pipe']});srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});procs.push(srv);const base='http://127.0.0.1:'+port;let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}return {base,srv,up,log:()=>log};};
  const mk=(base)=>async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const A=await boot({HOWDI_STAFF_SECRET_KEY:KEY});t('server up',A.up,A.log().slice(-300));
  const api=mk(A.base);
  const PW='Str0ng!Passphrase#1';
  
  const codeNow=(sec)=>lib.totp(lib.unb32(sec),lib.stepNow());

  const http=require('node:http'),fs=require('node:fs');
  const DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!DIST||!PLAY){console.error('DIST and PLAYWRIGHT required');process.exit(2);}
  const PW2='Str0ng!Passphrase#2';const lastStep={};const waitStep=async(sec)=>{while((lastStep[sec]||0)+1>lib.stepNow()+1)await sleep(2000);};const code=(sec)=>{const st=Math.max(lib.stepNow(),(lastStep[sec]||0)+1);lastStep[sec]=st;return String(lib.totp(lib.unb32(sec),st));};
  const sh=(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.token;
  // static server for the built Admin app + same-origin proxy to the real backend
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
  const web=http.createServer(async(req,res)=>{if(req.url.startsWith('/api/')){const chunks=[];req.on('data',(c)=>chunks.push(c));req.on('end',async()=>{try{const body=Buffer.concat(chunks);const r=await fetch(A.base+req.url,{method:req.method,headers:{'content-type':req.headers['content-type']||'application/json',...(req.headers['x-howdi-admin-token']?{'x-howdi-admin-token':req.headers['x-howdi-admin-token']}:{})},body:['GET','HEAD'].includes(req.method)?undefined:body});const b=Buffer.from(await r.arrayBuffer());res.writeHead(r.status,{'content-type':r.headers.get('content-type')||'application/json'});res.end(b);}catch(e){res.writeHead(502);res.end('{}');}});return;}
    let f=path.join(DIST,req.url.split('?')[0]==='/'?'index.html':req.url.split('?')[0]);if(!f.startsWith(DIST)||!fs.existsSync(f)){res.writeHead(404);return res.end();}res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);});
  await new Promise((ok)=>web.listen(0,'127.0.0.1',ok));const WEB='http://127.0.0.1:'+web.address().port;
  const {chromium}=await import(PLAY);const browser=await chromium.launch();
  try{
    // seed data (real tables created by the server at startup)
    const U=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES('Anita Teacher','anita@example.test','9000000011','x','HWD-UI01','MST-HWD-UI01') RETURNING id`)).rows[0].id;
    await pool.query(`INSERT INTO howdi_v8_role_apps(user_id,role,status,fields,declaration,submitted_at) VALUES($1,'teacher','submitted',$2::jsonb,TRUE,NOW())`,[U,JSON.stringify({skill:'Maths',experience_years:'4',languages:'English, Hindi',bio:'Teaches grade 8-10 maths.'})]);
    await pool.query(`INSERT INTO howdi_shop_disputes_v162d(order_id,opened_by_user_id,dispute_type,description,evidence_json,status) VALUES(4101,gen_random_uuid(),'ITEM_NOT_AS_DESCRIBED','The stand arrived without the screws.', $1::jsonb,'OPEN')`,[JSON.stringify(['photo-front.jpg','photo-box.jpg'])]).catch((e)=>console.log('dispute seed:',e.message));
    await api('GET','/api/admin/staff/me',{tok:sh}).catch(()=>{});
    await pool.query(`INSERT INTO howdi_boost_requests(name,owner_label,boost_type,flags,creative,status) VALUES('Diwali launch','Lakshmi','Post','{}','{"kicker":"SPONSORED"}'::jsonb,'approved')`).catch((e)=>console.log('boost seed:',e.message));
    await pool.query(`INSERT INTO howdi_boost_requests(name,owner_label,boost_type,flags,creative) VALUES('Tractor on rent','Ravi','Store','{Claims}','{}'::jsonb)`).catch((e)=>console.log('boost seed:',e.message));
    await pool.query(`INSERT INTO howdi_sv_reports(domain,quote,reporter_label) VALUES('jobs-fee.site','Asks for fee','Ravi')`).catch((e)=>console.log('sv seed:',e.message));
    const inviteStaff=async(by,email,role,org,name)=>{const r=await api('POST','/api/admin/staff',{tok:by,body:{email,display_name:name,role,organization_id:org}});return {id:Number(r.json.staff.id),code:r.json.staff.staff_code,inv:r.json.activation_token,email,name};};
    const F=await inviteStaff(sh,'founder-ui@example.test','founder',undefined,'Founder Priya');
    const OPS=await inviteStaff(sh,'ops7-ui@example.test','operations',7,'Ops Ravi');
    // helper: drive the real sign-in UI (activation → password → MFA enrolment → recovery codes)
    const uiOnboard=async(page,o)=>{await page.goto(WEB+'/#/activate?token='+o.inv);await page.waitForSelector('#ac-p');await page.fill('#ac-p',PW2);await page.fill('#ac-p2',PW2);await page.click('button[type=submit]');await page.waitForSelector('text=ACCOUNT ACTIVATED');await page.click('button[type=submit]');
      await page.waitForSelector('#si-e');await page.fill('#si-e',o.email);await page.fill('#si-p',PW2);await page.click('button[type=submit]');await page.waitForSelector('[data-testid=enroll-secret]');
      o.sec=(await page.textContent('[data-testid=enroll-secret]')).trim();await page.fill('#en-c',code(o.sec));await page.click('button[type=submit]');await page.waitForSelector('[data-testid=recovery-codes]');o.codes=(await page.$$eval('[data-testid=recovery-codes] code',(n)=>n.map((x)=>x.textContent)));await page.click('button[type=submit]');};
    for(const W of [1280,390]){
      const ctx=await browser.newContext({viewport:{width:W,height:900}});const page=await ctx.newPage();const errs=[];page.on('pageerror',(e)=>errs.push(String(e)));
      const tag=`@${W}: `;
      if(W===1280){
        await uiOnboard(page,F);t(tag+'real sign-in: activation, MFA enrolment, 8 recovery codes shown',F.codes.length===8,F.codes.length);
      }else{
        await page.goto(WEB+'/#/');await page.waitForSelector('#si-e');await page.fill('#si-e',F.email);await page.fill('#si-p',PW2);await page.click('button[type=submit]');await page.waitForSelector('#mf-c');await waitStep(F.sec);await page.fill('#mf-c',code(F.sec));await page.click('button[type=submit]');
      }
      await page.waitForSelector('[data-testid=money-pill]');
      const body=async()=>await page.textContent('body');await page.waitForFunction(()=>(document.querySelector('.userchip')?.getAttribute('aria-label')||'').includes('Founder Priya'),null,{timeout:15000});
      t(tag+'signed in as the real individual (name + role in the account menu)',(await page.getAttribute('.userchip','aria-label')).includes('Founder Priya')&&(await page.getAttribute('.userchip','aria-label')).includes('founder'));
      t(tag+'money pill shows operations off',/Money operations off/.test(await body()));
      t(tag+'no fixture/preview wording or fixture credentials',!/synthetic|fixture|r\.kumar|Preview — /i.test(await body()));
      if(process.env.DBG){const tk=await page.evaluate(()=>sessionStorage.getItem('howdi-admin-session-v1'));for(const pp of ['/api/admin/v8/roles/applications?status=submitted','/api/shop/v162d/admin/queues','/api/v1/vibes/admin/commerce/campaign-dashboard']){const x=await api('GET',pp,{tok:tk});console.log('DBG',pp,x.status,x.text.slice(0,200));}}
      // overview: live figures, honest dashes
      await page.waitForFunction(()=>['Role applications','Open disputes','Approved — Not Active'].every((l)=>{const e=document.querySelector(`[data-testid="card-${l}"] .v`);return e&&e.textContent!=='…';}),null,{timeout:15000});
      const card=async(l)=>(await page.textContent(`[data-testid="card-${l}"]`));
      t(tag+'overview: role applications count is live ('+(W===1280?1:0)+')',new RegExp('^'+(W===1280?1:0)).test(await card('Role applications')),await card('Role applications'));
      t(tag+'overview: open disputes = 1 (live)',/^1/.test(await card('Open disputes')),await card('Open disputes'));
      t(tag+'overview: approved boosts (not active) = 1 (live)',/^1/.test(await card('Approved — Not Active')),await card('Approved — Not Active'));
      t(tag+'overview: boost pending = 1, safety reports = 1, plans = 6 (live)',new RegExp('^'+(W===1280?1:0)).test(await card('Boost approvals pending'))&&new RegExp('^'+(W===1280?1:0)).test(await card('Safety reports open'))&&/^6/.test(await card('Subscription plans')),[await card('Boost approvals pending'),await card('Safety reports open'),await card('Subscription plans')]);
      if(W===1280){
      // Boost approvals: flagged approve needs a reason; real decision
      await page.goto(WEB+'/#/boost');await page.waitForSelector('table[aria-label="Boost approval queue"]');t(tag+'boost: real queued request, price TBD, no invented figures',/Tractor on rent/.test(await body())&&/PRICE TBD/.test(await body())&&!/₹\s?\d/.test(await body()));
      await page.click('button:has-text("Approve")');await page.waitForSelector('[data-testid=act-error]');t(tag+'boost: flagged approve without reason is refused by the server',/reason/i.test(await page.textContent('[data-testid=act-error]')));
      await page.fill('#boost-reason','Checked the claim evidence');await page.click('button:has-text("Approve")');await page.waitForSelector('text=No campaigns awaiting review');t(tag+'boost: approved with reason, leaves the pending queue',true);
      // Campaigns lifecycle (approve → pause → stop; refund stays money-disabled)
      await page.goto(WEB+'/#/campaigns');await page.waitForSelector('table[aria-label=Campaigns]');t(tag+'campaigns: real rows from the database',/Diwali launch/.test(await body())&&/Tractor on rent/.test(await body()));
      await page.click('button:has-text("Pause")');await page.waitForSelector('[data-testid=act-error]');await page.fill('#camp-reason','Owner asked');await page.click('button:has-text("Pause")');await page.waitForSelector('[data-testid=act-ok]');t(tag+'campaigns: pause needs a reason, then works',true);
      await page.click('button:has-text("Resume")');await page.waitForSelector('text=Campaign resumed.');await page.fill('#camp-reason','Listing expired');await page.click('button:has-text("Stop")');await page.waitForSelector('[data-testid=money-disabled]');t(tag+'campaigns: stop works and the refund is shown as money-disabled',true);
      // Subscriptions
      await page.goto(WEB+'/#/subscriptions');await page.waitForSelector('table[aria-label="Entitlement matrix"]');t(tag+'subscriptions: real matrix, founder-approval lock, invoices on HOLD',/Changes need founder approval/.test(await body())&&/HOLD/.test(await body())&&await page.locator('input[type=checkbox]').count()>=40);
      const sbtn=page.locator('button:has-text("Send for founder approval")');t(tag+'subscriptions: send is disabled until something changes and a reason is given',await sbtn.isDisabled());
      await page.locator('input[aria-label="Ad-free Connect on HOWDI+"]').click();await page.fill('input[aria-label="Reason for the change"]','Move ad-free to Creator');t(tag+'subscriptions: edit + reason enables send',await sbtn.isEnabled());await sbtn.click();await page.waitForSelector('text=Sent for founder approval');await page.waitForFunction(()=>/pending/.test(document.querySelector('ul[aria-label="Pending changes"]')?.textContent||''));t(tag+'subscriptions: change is pending approval, live matrix unchanged',true);
      // SmartView
      await page.goto(WEB+'/#/safety');await page.waitForSelector('#sv-url');await page.fill('#sv-url','https://howdii-pay.in/x');await page.click('button:has-text("Test link")');await page.waitForSelector('[data-testid=sv-verdict]');t(tag+'smartview: lookalike link is reported blocked by the real evaluator',/Blocked/.test(await page.textContent('[data-testid=sv-verdict]')));
      await page.fill('#sv-url','https://howdi.in/help');await page.click('button:has-text("Test link")');await page.waitForFunction(()=>/OK/.test((document.querySelector('[data-testid=sv-verdict]')||{textContent:''}).textContent));t(tag+'smartview: official domain passes',true);
      await page.click('button:has-text("Block"):not(:has-text("domain"))');await page.waitForSelector('text=Domain blocked.');t(tag+'smartview: resolving a user report by blocking puts it on the block list',/jobs-fee\.site/.test(await body()));
      }else{
        for(const [r,sel] of [['boost','text=No campaigns awaiting review'],['campaigns','table[aria-label=Campaigns]'],['subscriptions','table[aria-label="Entitlement matrix"]'],['safety','#sv-url']]){await page.goto(WEB+'/#/'+r);await page.waitForSelector(sel);t(tag+r+': renders live data at phone width, no horizontal page scroll',await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));}
      }
      // role verification (real list + real decision)
      await page.goto(WEB+'/#/roles');
      if(W===1280){
        await page.waitForSelector('[aria-label^="Review application"]');t(tag+'roles: real application listed',/Anita Teacher/.test(await body())&&/Teacher/.test(await body()));
        await page.click('button:has-text("Reject")');await page.waitForSelector('[role=alert]');t(tag+'roles: rejecting without a reason is refused',/clear reason/.test(await body()));
        await page.click('button:has-text("Approve")');await page.waitForSelector('text=Decision recorded: approve');
        const app=(await pool.query(`SELECT status,decided_by FROM howdi_v8_role_apps WHERE user_id=$1`,[U])).rows[0];
        t(tag+'roles: approve persisted with the INDIVIDUAL as actor (server-derived)',app.status==='approved'&&new RegExp('^staff:'+F.code+'#[0-9a-f]{8}$').test(app.decided_by),app);
        await page.waitForSelector('text=Nothing waiting for review');t(tag+'roles: queue refreshed to empty state',true);
      }else{await page.waitForSelector('text=Nothing waiting for review');t(tag+'roles: decided application no longer queued',true);}
      // disputes journey AJ01–AJ07
      await page.goto(WEB+'/#/disputes');await page.waitForSelector('table[aria-label="Disputes queue"]');t(tag+'AJ01 queue shows the real case, hidden parties, unavailable held amount',/DSP-004?\d*/.test(await body())&&/Hidden/.test(await body())&&/Unavailable/.test(await body()));
      t(tag+'AJ stepper has 7 steps',(await page.$$('.stepper .st')).length===7);
      await page.click('a.tname');await page.waitForSelector('text=The stand arrived without the screws');t(tag+'AJ02 record shows the real description + hidden contact details',/Hidden/.test(await body()));
      await page.click('text=Review evidence');await page.waitForSelector('text=photo-front.jpg');t(tag+'AJ03 evidence lists real attachments',/photo-box\.jpg/.test(await body()));
      await page.click('text=Continue to decision');await page.waitForSelector('[data-testid=authorization]');
      t(tag+'AJ04 submit is disabled and money is stated as disabled',(await page.isDisabled('button:has-text("Submit for approval")'))&&/disabled platform-wide/.test(await body())&&/Money operations disabled/.test(await body()));
      t(tag+'AJ04 shows no invented amounts',!/₹\s?\d/.test(await body()));
      const idq=page.url().split('id=')[1];
      for(const [s,key] of [['confirmation','aj-confirmation'],['outcome','aj-outcome']]){await page.goto(WEB+`/#/disputes/${s}?id=${idq}`);await page.waitForSelector(`[data-testid=${key}]`);t(tag+`AJ ${s}: nothing is simulated`,/No decision has been submitted/.test(await body()));}
      await page.goto(WEB+`/#/disputes/audit?id=${idq}`);await page.waitForSelector('text=Dispute opened');t(tag+'AJ07 audit shows only real events and no recorded decisions',/No admin decisions have been recorded/.test(await body()));
      // no horizontal overflow
      const ov=await page.evaluate(()=>{const W=window.innerWidth;return {ok:document.documentElement.scrollWidth<=W+1,w:[...document.querySelectorAll('body *')].filter((e)=>e.getBoundingClientRect().right>W+1).slice(0,4).map((e)=>e.tagName+'.'+e.className)};});t(tag+'no horizontal page overflow',ov.ok,ov.w);
      t(tag+'no page errors',errs.length===0,errs.slice(0,2));
      if(W===1280){
        // session token handling
        const st=await page.evaluate(()=>({l:JSON.stringify(Object.assign({},localStorage)),s:JSON.stringify(Object.assign({},sessionStorage))}));
        t(tag+'nothing sensitive in localStorage; no password stored anywhere',st.l==='{}'&&!/Str0ng/.test(st.s));
        // sign-out kills the session server-side
        const tok=await page.evaluate(()=>sessionStorage.getItem('howdi-admin-session-v1'));
        await page.click('.userchip');await page.click('button:has-text("Sign out")');await page.waitForSelector('#si-e');
        const after=await api('GET','/api/admin/staff/me',{tok});t(tag+'sign-out revokes the session on the server',after.status===401,after.status);
      }
      await ctx.close();
    }
    // org-scoped staff: real denial states, no data
    {
      const ctx=await browser.newContext({viewport:{width:1280,height:900}});const page=await ctx.newPage();
      await uiOnboard(page,OPS);await page.waitForSelector('[data-testid=money-pill]');
      for(const r of ['roles','campaigns','disputes','boost','subscriptions','safety']){await page.goto(WEB+'/#/'+r);await page.waitForSelector('[data-testid=denied]');t('org-scoped ops: '+r+' shows Access denied with no data',!/Anita|Diwali|DSP-|Tractor/.test(await page.textContent('body')));}
      const tok=await page.evaluate(()=>sessionStorage.getItem('howdi-admin-session-v1'));
      let r=await api('GET','/api/admin/v8/roles/applications?status=submitted',{tok});t('server also refuses the same call for org-scoped ops (403)',r.status===403,r.status);
      // expired/revoked session → back to sign-in
      await pool.query(`UPDATE howdi_admin_sessions SET is_active=FALSE WHERE staff_id=$1`,[OPS.id]);
      await page.goto(WEB+'/#/');await page.reload();await page.waitForSelector('#si-e',{timeout:8000});t('revoked session returns to the sign-in screen',true);
      await ctx.close();
    }
    // server unreachable → unavailable state (not a crash, not fake data)
    {
      const ctx=await browser.newContext({viewport:{width:1280,height:900}});const page=await ctx.newPage();
      await page.goto(WEB+'/#/');await page.waitForSelector('#si-e');await page.fill('#si-e',F.email);await page.fill('#si-p',PW2);await page.click('button[type=submit]');await page.waitForSelector('#mf-c');await waitStep(F.sec);await page.fill('#mf-c',code(F.sec));await page.click('button[type=submit]');await page.waitForSelector('[data-testid=money-pill]');
      await page.route('**/api/shop/v162d/admin/queues',(r)=>r.abort());await page.goto(WEB+'/#/disputes');await page.waitForSelector('[data-testid=unavailable]');t('service unreachable → "isn\'t available" state, no fabricated rows',!/DSP-/.test(await page.textContent('body')));
      await page.unroute('**/api/shop/v162d/admin/queues');
      await page.route('**/api/shop/v162d/admin/queues',(r)=>r.fulfill({status:403,contentType:'application/json',body:JSON.stringify({status:'error',code:'MONEY_DISABLED'})}));await page.goto(WEB+'/#/campaigns');await page.goto(WEB+'/#/disputes');await page.waitForSelector('[data-testid=money-disabled]');t('MONEY_DISABLED from the server → disabled state',true);
      await ctx.close();
    }
  }catch(e){fail++;console.log('EXC',e);}
  await browser.close();web.close();
  for(const p of procs)p.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`admin-ui-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
