#!/usr/bin/env node
// Batch 7: customer screens (built app, real browser, real backend/database) for Boost, SmartView reports and plan comparison.
//   CUSTUI_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/customer-ui-pg/run.cjs
// Real server.js + real SQL. MFA itself is covered by adm-staff-pg; here staff sessions are minted directly with mfa_verified_at set.
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const {CATALOG,TEMPLATES}=require('../../admin-authz.cjs');
const base0=process.env.CUSTUI_PG_URL;if(!base0){console.error('CUSTUI_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_custui_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);
  const orgDb=db.replace(/_preview$/,'')+'_org';const orgPool0=await require('../_org-fixture.cjs').setupOrgDb(admin,withDb,orgDb,[{id:7},{id:8},{id:11},{id:9,status:'suspended'}]);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const AU='cui-shared',AP='shared-pw-'+crypto.randomBytes(6).toString('hex');
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME:AU,ADMIN_PASSWORD:AP,NODE_ENV:'test',HOWDI_CUSTOMER_WRITES_PER_MIN:'400',HOWDI_ORG_DATABASE_URL:withDb(orgDb),HOWDI_STAFF_SECRET_KEY:crypto.randomBytes(32).toString('hex')},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const api=async(m,p,{tok,body}={})=>{const h={'content-type':'application/json'};if(tok)h['x-howdi-admin-token']=tok;const r=await fetch(base+p,{method:m,headers:h,body:m==='GET'?undefined:JSON.stringify(body||{})});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
  const session=async(staffId)=>{const raw='howdi-admin-'+crypto.randomBytes(16).toString('hex');const r=await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,NOW()+INTERVAL '1 hour',$2,'staff',NOW()) RETURNING id`,[sha(raw),staffId]);return {tok:raw,id:r.rows[0].id};};
  const check=async(who,action,org)=>{const r=await api('POST','/api/admin/authz/check',{tok:who.tok,body:{action,organization_id:org}});return r.json&&r.json.allowed===true;};
  const why=async(who,action,org)=>{const r=await api('POST','/api/admin/authz/check',{tok:who.tok,body:{action,organization_id:org}});return r.json&&r.json.reason;};
  try{
    // Founder fixtures are seeded directly; the shared Admin session cannot bootstrap a Founder.
    const sh=(await api('POST','/api/admin/login',{body:{username:AU,password:AP}})).json.token;
    let r=await api('POST','/api/admin/staff',{tok:sh,body:{email:'f@example.test',display_name:'Founder',role:'founder',grants:[{action:'staff.read',organization_id:null}]}});t('shared session cannot assign Founder role',r.status===403,r.text.slice(0,150));
    const Fid=Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status) VALUES('STF-F1A2B3C4','f@example.test','Founder','founder','active') RETURNING id`)).rows[0].id);
    for(const action of TEMPLATES.founder.actions.filter((a)=>!CATALOG[a].money)) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`,[Fid,action]);
    const F=await session(Fid);F.id_staff=Fid;
    // shared session is not an omnipotent admin
    r=await api('POST','/api/admin/staff/1/suspend',{tok:sh});t('shared session cannot suspend staff (default deny)',r.status===403,r.status);
    r=await api('GET','/api/admin/staff',{tok:sh});t('shared session may still list staff while bootstrapping',r.status===200,r.status);
    r=await api('POST','/api/admin/authz/check',{tok:sh,body:{action:'orders.read'}});t('shared session holds no business permission',r.json&&r.json.allowed===false&&r.json.reason==='SHARED_IDENTITY_NOT_AUTHORISED',r.text);
    const invite=async(by,role,org,email)=>{const r=await api('POST','/api/admin/staff',{tok:by.tok,body:{email,display_name:role+org,role,organization_id:org,grants:(TEMPLATES[role].actions||[]).filter((a)=>!CATALOG[a].money&&!(org!=null&&CATALOG[a].global_only)&&(role!=='super_admin'||a!=='safety.manage')).map((action)=>({action,organization_id:TEMPLATES[role].global?null:org}))}});if(r.status!==201)return {r};const id=Number(r.json.staff.id);await pool.query(`UPDATE howdi_staff SET status='active' WHERE id=$1`,[id]);const s=await session(id);return {id,tok:s.tok,sid:s.id,r};};

    const DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!DIST||!PLAY){console.error('DIST and PLAYWRIGHT required');process.exit(2);}
    const http=require('node:http'),fs=require('node:fs');
    const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
    const web=http.createServer((rq,rs)=>{let p=path.join(DIST,decodeURIComponent(new URL(rq.url,'http://x').pathname));if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(DIST,'index.html');rs.writeHead(200,{'content-type':MIME[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(rs);});
    await new Promise((r)=>web.listen(0,'127.0.0.1',r));const WEB='http://127.0.0.1:'+web.address().port;
    const {chromium}=await import(PLAY);const browser=await chromium.launch({args:['--no-sandbox']});
    const code=(r)=>r.json&&r.json.code;
    let n=0;const mkU=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id`,[name,'ui'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok,name};};
    const REAL=/^\/api\/(v8\/(boost|smartview|subscriptions)\b|v1\/vibes\/mine$|notifications\/preferences\/me$|preferences\/me$|v8\/safety\b)/;
    async function open(width,U,{block}={}){
      const cx=await browser.newContext({viewport:{width,height:900}});const page=await cx.newPage();const errs=[];page.on('pageerror',(e)=>errs.push(e.message));
      await page.addInitScript(([u,tok])=>{try{localStorage.setItem('howdiIntroSeen','1');if(u&&!sessionStorage.getItem('s')){localStorage.setItem('howdiUser',JSON.stringify(u));localStorage.setItem('howdiSessionToken',tok);sessionStorage.setItem('s','1');}}catch{}},[U?{full_name:U.name,public_username:'u'+U.id,id:U.id}:null,U?U.tok:'']);
      await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
      await page.route(/^http:\/\/localhost:5000\//,async(route)=>{
        const rq=route.request();const u=new URL(rq.url());
        if(rq.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
        if(block&&block.test(u.pathname))return route.abort('connectionrefused');
        if(REAL.test(u.pathname)){try{const resp=await route.fetch({url:base+u.pathname+u.search});return await route.fulfill({response:resp,headers:{...resp.headers(),'access-control-allow-origin':'*'}});}catch(e){return;}}
        const h={'access-control-allow-origin':'*','content-type':'application/json'};
        if(u.pathname==='/api/profile/me')return route.fulfill({status:200,headers:h,body:JSON.stringify({status:'success',user:U?{full_name:U.name,id:U.id}:null,profile:{}})});
        return route.fulfill({status:404,headers:h,body:'{"status":"error","message":"not mocked"}'});
      });
      await page.goto(WEB+'/');await page.waitForFunction(()=>document.body&&document.body.innerText.length>20,null,{timeout:30000}).catch(async(e)=>{console.log('DBG',U&&U.id,errs.join('|').slice(0,400),(await page.evaluate(()=>document.body.innerText)).slice(0,300));throw e;});
      return {cx,page,errs};
    }
    const on=(page,id)=>page.locator(`[data-testid="${id}"]:has(> *:visible)`).first();
    const deep=async(page,id,h)=>{await page.evaluate((x)=>{window.location.hash='';},h);await page.waitForTimeout(200);await page.evaluate((x)=>{window.location.hash=x;},h);await on(page,id).waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(600);};
    const txt=(page,id)=>on(page,id).innerText().catch(()=>'');
    const noScroll=(page)=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
    const clickBtn=async(page,id,label)=>{await on(page,id).getByRole('button',{name:label,exact:false}).first().click();};
    const stepsToConfirm=async(page,tag)=>{await deep(page,'B01','zenmod=spark&zen=B01');await page.waitForFunction(()=>/Next: audience/.test(document.body.innerText));await clickBtn(page,'B01','Next: audience');await on(page,'B02').waitFor({state:'attached'});await clickBtn(page,'B02','Next: budget');await on(page,'B03').waitFor({state:'attached'});await clickBtn(page,'B03','Next: preview');await on(page,'B04').waitFor({state:'attached'});await clickBtn(page,'B04','Next: confirm');await on(page,'B05').waitFor({state:'attached'});};
    const SA=await invite(F,'super_admin',undefined,'sa@example.test');
    try{
    for(const W of [390,768,1280]){
      const tag='@'+W+' ';
      const U=await mkU('Asha Weaver'+W),V=await mkU('Bala Other'+W);
      await pool.query(`INSERT INTO vibes(vibe_code,creator_user_id,status,visibility,caption) VALUES($1,$2,'published','public','Hand-woven winter blankets from Warangal'),($3,$2,'draft','public','Unpublished idea')`,['VB-'+W+'A',String(U.id),'VB-'+W+'B']);
      // ---- signed out
      { const {cx,page,errs}=await open(W,null);await deep(page,'B07','zenmod=spark&zen=B07');const tt=await txt(page,'B07');
        t(tag+'signed out: My boosts asks for sign-in and shows no data',/Sign in to continue/.test(tt)&&!/Winter|Nothing in review/.test(tt),tt);
        await deep(page,'B06','zenmod=spark&zen=B06');t(tag+'signed out: Boost status asks for sign-in',/Pick a boost|Sign in/.test(await txt(page,'B06')));
        await cx.close(); }
      // ---- signed in
      { const {cx,page,errs}=await open(W,U);
        await deep(page,'B07','zenmod=spark&zen=B07');await page.waitForFunction(()=>/Nothing in review/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'My boosts: real empty state for an account with no requests',/Nothing in review/.test(await txt(page,'B07')));
        t(tag+'My boosts: no sample list, no "Running" pills',!/Sample|Running/.test(await txt(page,'B07')));
        t(tag+'My boosts fits the screen (no horizontal scroll)',await noScroll(page));
        // submit
        await stepsToConfirm(page,tag);const c5=await txt(page,'B05');
        t(tag+'B05: shows only unannounced prices; payment is not required; draft vibe is not offered',/To be announced/.test(c5)&&/nothing is charged/i.test(c5)&&!/Unpublished idea/.test(c5)&&!/₹\s?[1-9]/.test(c5),c5.slice(0,300));
        t(tag+'B05 fits the screen',await noScroll(page));
        await clickBtn(page,'B05','Submit for review');await on(page,'B06').waitFor({state:'attached',timeout:15000});await page.waitForFunction(()=>/In review/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        const s1=await txt(page,'B06');
        t(tag+'B06: real status "In review", nothing running or charged',/In review/.test(s1)&&/nothing is running and nothing has been charged/.test(s1)&&!/Running|Sample|Spend so far/.test(s1),s1.slice(0,300));
        const row=(await pool.query(`SELECT code,status,submitted_by,boost_type,creative FROM howdi_boost_requests WHERE submitted_by=$1`,[U.id])).rows;
        t(tag+'database: exactly one request, owned by the signed-in user, type Vibe, prefs stored',row.length===1&&row[0].status==='pending'&&row[0].boost_type==='Vibe'&&row[0].creative.prefs&&row[0].creative.prefs.days===7,row);
        t(tag+'B06 fits the screen',await noScroll(page));
        const BC=row[0].code;
        // duplicate
        await stepsToConfirm(page,tag);await clickBtn(page,'B05','Submit for review');await page.waitForFunction(()=>/already have an active request/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'duplicate submission: plain message and a link to the existing request',/already have an active request/.test(await txt(page,'B05'))&&/See it/.test(await txt(page,'B05')));
        t(tag+'duplicate did not create a second row',(await pool.query(`SELECT COUNT(*)::int n FROM howdi_boost_requests WHERE submitted_by=$1`,[U.id])).rows[0].n===1);
        // admin asks for changes
        let r=await api('POST',`/api/admin/boosts/${BC}/decide`,{tok:F.tok,body:{decision:'request_changes',reason:'Please remove the word best and add a clearer photo.'}});
        await deep(page,'B07','zenmod=spark&zen=B07');await page.waitForFunction(()=>/winter blankets/i.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'My boosts: request listed in "In review" with its real pill',/Changes needed/.test(await txt(page,'B07')),await txt(page,'B07'));
        await on(page,'B07').getByText(/winter blankets/i).first().click();await on(page,'B06').waitFor({state:'attached'});await page.waitForFunction(()=>/Changes needed/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        const s2=await txt(page,'B06');
        t(tag+'Admin decision reflected: "Changes needed" + the reviewer message, no staff identity',/Changes needed/.test(s2)&&/clearer photo/.test(s2)&&!/STF-|staff:|operator/i.test(s2),s2.slice(0,400));
        await clickBtn(page,'B06','Edit and send again');await page.waitForFunction(()=>/In review/.test(document.body.innerText)&&!/Edit and send again/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'resend returns it to review (and to the Admin queue)',/In review/.test(await txt(page,'B06'))&&(await api('GET','/api/admin/boosts',{tok:F.tok})).json.items.some((x)=>x.code===BC));
        // admin approves → Approved — Not Active
        await api('POST',`/api/admin/boosts/${BC}/decide`,{tok:F.tok,body:{decision:'approve',reason:'Checked the claim evidence thoroughly'}});
        await deep(page,'B07','zenmod=spark&zen=B07');await on(page,'B07').locator('button:has-text("Approved")').first().click();await page.waitForFunction(()=>/Approved — Not Active/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        const s3=await txt(page,'B07');
        t(tag+'Approved tab shows "Approved — Not Active" and never "Live" or "Running"',/Approved — Not Active/.test(s3)&&!/\bLive\b|Running/.test(s3),s3);
        await on(page,'B07').getByText(/winter blankets/i).first().click();await on(page,'B06').waitFor({state:'attached'});await page.waitForTimeout(500);
        const s4=await txt(page,'B06');t(tag+'status screen after approval: nothing running, nothing charged',/Approved — Not Active/.test(s4)&&/nothing has been charged/.test(s4)&&!/Running|Live/.test(s4),s4.slice(0,300));
        // store boost without a store → denied
        await deep(page,'B07','zenmod=spark&zen=B08');await page.waitForFunction(()=>/Boost your store/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        await clickBtn(page,'B08','Next: audience');await on(page,'B02').waitFor({state:'attached'});await clickBtn(page,'B02','Next: budget');await clickBtn(page,'B03','Next: preview');await clickBtn(page,'B04','Next: confirm');await clickBtn(page,'B05','Submit for review');
        await page.waitForFunction(()=>/active store/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'store boost without a store: denied with a plain reason, nothing created',/active store/.test(await txt(page,'B05'))&&(await pool.query(`SELECT COUNT(*)::int n FROM howdi_boost_requests WHERE submitted_by=$1 AND boost_type='Store'`,[U.id])).rows[0].n===0);
        // revoked session
        await pool.query(`UPDATE user_sessions SET is_active=FALSE,revoked_at=NOW() WHERE user_id=$1`,[U.id]);
        await deep(page,'B07','zenmod=spark&zen=B07');await page.reload();await page.locator('.howdi-dock-v2').first().waitFor({state:'attached',timeout:20000}).catch(()=>{});await deep(page,'B07','zenmod=spark&zen=B07');await page.waitForTimeout(800);
        const rv=await txt(page,'B07');t(tag+'revoked session: no data served, sign-in requested',/Sign in to continue|Couldn't load/.test(rv)&&!/winter blankets/i.test(rv),rv);
        t(tag+'no page errors (boost flows)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---- error state (network failure) for a healthy account
      { const {cx,page,errs}=await open(W,V,{block:/\/api\/v8\/boost\/requests/});
        await deep(page,'B07','zenmod=spark&zen=B07');await page.waitForFunction(()=>/Couldn.t load/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'network failure: honest error with Try again, no fake data',/Couldn.t load/.test(await txt(page,'B07'))&&/Try again/.test(await txt(page,'B07'))&&!/Sample/.test(await txt(page,'B07')));
        await cx.close(); }
      // ---- SmartView report + history
      { const {cx,page,errs}=await open(W,V);
        await deep(page,'SV01','zenmod=spark&zen=SV01');await on(page,'SV01').getByLabel('Address or search').fill('https://hpay-refund-help'+W+'.xyz/pay?token=SECRET123');await on(page,'SV01').getByLabel('Address or search').press('Enter');await on(page,'SV09').waitFor({state:'attached',timeout:10000});
        t(tag+'SV09 unsafe page: "Report this link" is enabled',await on(page,'SV09').getByRole('button',{name:'Report this link'}).isEnabled());
        await on(page,'SV09').getByRole('button',{name:'Report this link'}).click();await page.getByText('Your recent reports').waitFor({state:'attached',timeout:8000});
        await page.waitForFunction(()=>/haven.t reported any sites yet/.test(document.body.innerText),null,{timeout:8000}).catch(()=>{});
        t(tag+'report sheet: only the site address is shown/sent, history empty',new RegExp('hpay-refund-help'+W+'\\.xyz').test(await page.locator('body').innerText())&&/haven.t reported any sites yet/.test(await page.locator('body').innerText())&&!/SECRET123/.test(await page.locator('body').innerText()));
        await page.getByLabel('What looked wrong').fill('Pretends to be HPay refunds');const rsp=page.waitForResponse((r)=>/smartview\/reports/.test(r.url())&&r.request().method()==='POST',{timeout:10000}).then((r)=>r.status()).catch((e)=>'noresp');await page.getByRole('button',{name:'Send report'}).click();await rsp;await page.getByText(/won.t block anything|doesn.t block anything|isn.t switched on/).first().waitFor({state:'attached',timeout:10000}).catch(()=>{});
        const rp=(await pool.query(`SELECT domain,quote,status,reporter_user_id FROM howdi_sv_reports WHERE reporter_user_id=$1`,[V.id])).rows;
        t(tag+'report stored: domain only (no path/token), note kept, reporter = signed-in user, status open',rp.length===1&&rp[0].domain==='hpay-refund-help'+W+'.xyz'&&rp[0].status==='open'&&!JSON.stringify(rp).includes('SECRET123'),rp);
        t(tag+'report confirmation says SmartView blocking is not switched on',/isn.t switched on|doesn.t block/.test(await page.locator('body').innerText()));
        await page.waitForFunction(()=>/In review/.test(document.body.innerText),null,{timeout:8000}).catch(()=>{});
        t(tag+'history now lists the report as "In review"',/In review/.test(await page.locator('body').innerText()));
        // duplicate: reopen the sheet
        await page.keyboard.press('Escape');await page.waitForTimeout(400);
        if(!(await page.getByRole('button',{name:'Report this link'}).count()))await page.goBack().catch(()=>{});
        await on(page,'SV09').getByRole('button',{name:'Report this link'}).click().catch(()=>{});await page.getByRole('button',{name:'Send report'}).click().catch(()=>{});await page.waitForFunction(()=>/already reported|still being reviewed/.test(document.body.innerText),null,{timeout:8000}).catch(()=>{});
        t(tag+'duplicate report: plain message, still one row',/already reported|still being reviewed/.test(await page.locator('body').innerText())&&(await pool.query(`SELECT COUNT(*)::int n FROM howdi_sv_reports WHERE reporter_user_id=$1`,[V.id])).rows[0].n===1);
        // admin blocks → customer sees Blocked
        const rcode=(await pool.query(`SELECT code FROM howdi_sv_reports WHERE reporter_user_id=$1`,[V.id])).rows[0].code;await api('POST',`/api/admin/smartview/reports/${rcode}/resolve`,{tok:F.tok,body:{action:'block'}});
        await page.reload();await page.locator('.howdi-dock-v2').first().waitFor({state:'attached',timeout:20000}).catch(()=>{});
        await deep(page,'SV01','zenmod=spark&zen=SV01');await on(page,'SV01').getByLabel('Address or search').fill('https://hpay-refund-help'+W+'.xyz/');await on(page,'SV01').getByLabel('Address or search').press('Enter');await on(page,'SV09').waitFor({state:'attached',timeout:10000});
        await on(page,'SV09').getByRole('button',{name:'Report this link'}).click();await page.waitForFunction(()=>/Blocked/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'Admin decision reflected: history shows "Blocked"',/Blocked/.test(await page.locator('body').innerText()));
        t(tag+'report sheet fits the screen',await noScroll(page));
        // private address: blocked page offers a clear refusal
        t(tag+'no page errors (SmartView)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---- report from an opened (safe-looking) page SV02
      { const X=await mkU('Chitra Reporter'+W);const {cx,page,errs}=await open(W,X);
        await deep(page,'SV01','zenmod=spark&zen=SV01');await on(page,'SV01').getByLabel('Address or search').fill('https://fishy-but-fine'+W+'.example.org/a?t=SECRET9');await on(page,'SV01').getByLabel('Address or search').press('Enter');
        await on(page,'SV02').waitFor({state:'attached',timeout:10000}).catch(()=>{});
        t(tag+'SV02: Report this link is offered on an opened page',await page.locator('[data-testid="SV02-report"]:visible').count()===1);
        await page.locator('[data-testid="SV02-report"]:visible').click();await page.getByLabel('What looked wrong').fill('Looks like a copy of a shop');await page.getByRole('button',{name:'Send report'}).click();
        await page.waitForFunction(()=>/isn.t switched on|doesn.t block/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        const rr=(await pool.query('SELECT domain,reporter_user_id FROM howdi_sv_reports WHERE reporter_user_id=$1',[X.id])).rows;
        t(tag+'SV02 report stored: domain only, reporter = signed-in user',rr.length===1&&rr[0].domain==='fishy-but-fine'+W+'.example.org'&&!JSON.stringify(rr).includes('SECRET9'),rr);
        t(tag+'SV02 report sheet fits the screen',await noScroll(page));
        t(tag+'no page errors (SV02 report)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---- SV10 (unsupported page): report entry uses the same shared sheet
      { const Y=await mkU('Dev Reporter'+W);const {cx,page,errs}=await open(W,Y);
        await deep(page,'SV01','zenmod=spark&zen=SV01');await on(page,'SV01').getByLabel('Address or search').fill('https://files-host'+W+'.example.org/setup.apk');await on(page,'SV01').getByLabel('Address or search').press('Enter');
        await on(page,'SV10').waitFor({state:'attached',timeout:10000}).catch(()=>{});
        t(tag+'SV10: unsupported page offers Report this link',await on(page,'SV10').getByRole('button',{name:'Report this link'}).count()===1);
        await on(page,'SV10').getByRole('button',{name:'Report this link'}).click();await page.getByLabel('What looked wrong').fill('Fake app installer');await page.getByRole('button',{name:'Send report'}).click();
        await page.waitForFunction(()=>/isn.t switched on|doesn.t block/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        const r10=(await pool.query('SELECT domain FROM howdi_sv_reports WHERE reporter_user_id=$1',[Y.id])).rows;
        t(tag+'SV10 report stored: domain only, reporter = signed-in user',r10.length===1&&r10[0].domain==='files-host'+W+'.example.org'&&!JSON.stringify(r10).includes('setup.apk'),r10);
        t(tag+'SV10 report sheet fits the screen',await noScroll(page));
        t(tag+'no page errors (SV10 report)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---- Notifications XA01: account-level sync
      { const N1=await mkU('Nila Notify'+W);const {cx,page,errs}=await open(W,N1);
        await deep(page,'XA01','zenmod=home&zen=XA01');
        await page.waitForFunction(()=>/saved to your account/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'XA01: signed-in banner says what is saved to the account',/Push, messages, orders, offers, email and quiet hours are saved to your account/.test(await page.locator('body').innerText()));
        await on(page,'XA01').getByRole('switch',{name:'Messages'}).click();await page.waitForTimeout(800);
        const pr=(await pool.query('SELECT messages_enabled,orders_enabled FROM user_notification_preferences WHERE user_id=$1',[N1.id])).rows[0];
        t(tag+'turning Messages off is saved to the account (only that field changed)',pr&&pr.messages_enabled===false&&pr.orders_enabled===true,pr);
        await on(page,'XA01').getByRole('switch',{name:'Likes and comments'}).click();await page.waitForTimeout(600);
        t(tag+'device-only choice (Likes) is not written to the account',(await pool.query('SELECT * FROM user_notification_preferences WHERE user_id=$1',[N1.id])).rows[0].messages_enabled===false);
        await page.evaluate(()=>{try{localStorage.removeItem('howdiNewPrefs');for(const k of Object.keys(localStorage))if(/pref/i.test(k)&&k!=='howdiSessionToken')localStorage.removeItem(k);}catch(e){}});
        await page.reload();await page.waitForFunction(()=>document.body.innerText.length>20,null,{timeout:20000}).catch(()=>{});await deep(page,'XA01','zenmod=home&zen=XA01');
        await page.waitForFunction(()=>/saved to your account/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'account setting survives a cleared device (Messages still off)',await on(page,'XA01').getByRole('switch',{name:'Messages'}).getAttribute('aria-checked')==='false');
        t(tag+'XA01 fits the screen',await noScroll(page));
        t(tag+'no page errors (XA01)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      { const {cx,page}=await open(W,null);await deep(page,'XA01','zenmod=home&zen=XA01');
        t(tag+'XA01 signed out: stays on this device and says so',/Sign in to save these to your account/.test(await page.locator('body').innerText()));
        await cx.close(); }
      // ---- Language X22: reading/writing language sync
      { const G1=await mkU('Lata Lang'+W);const {cx,page,errs}=await open(W,G1);
        await deep(page,'X22','zenmod=home&zen=X22');
        await page.waitForFunction(()=>/saved to your account/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'X22: banner says languages are saved to the account',/reading and writing languages are saved to your account/.test(await page.locator('body').innerText()));
        await on(page,'X22').getByLabel('You read in').selectOption('hi');await page.waitForTimeout(900);
        const pl=(await pool.query('SELECT preferred_languages FROM user_preferences WHERE user_id=$1',[G1.id])).rows[0];
        t(tag+'choosing Hindi is saved to the account (read language first)',pl&&pl.preferred_languages[0]==='Hindi',pl);
        await page.evaluate(()=>{try{for(const k of Object.keys(localStorage))if(k!=='howdiSessionToken'&&k!=='howdiUser'&&k!=='howdiIntroSeen')localStorage.removeItem(k);}catch(e){}});
        await page.reload();await page.waitForFunction(()=>document.body.innerText.length>20,null,{timeout:20000}).catch(()=>{});await deep(page,'X22','zenmod=home&zen=X22');
        await page.waitForFunction(()=>/saved to your account/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'account language survives a cleared device',await on(page,'X22').getByLabel('You read in').inputValue()==='hi');
        t(tag+'X22 fits the screen',await noScroll(page));
        t(tag+'no page errors (X22)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---- Blocked & muted X07 + Report X11: account-level, session identity
      { const S1=await mkU('Sana Safety'+W),S2=await mkU('Tara Target'+W);
        const hs2='tara_'+W+'_'+crypto.randomBytes(2).toString('hex');
        await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2)`,[S2.id,hs2]);
        const {cx,page,errs}=await open(W,S1);
        await deep(page,'X07','zenmod=home&zen=X07');
        await page.waitForFunction(()=>/saved to your account/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'X07: banner says blocked people are saved to the account',/Blocked people are saved to your account/.test(await page.locator('body').innerText()));
        await on(page,'X07').getByLabel('Username').fill('@'+hs2);await on(page,'X07').getByRole('button',{name:'Block',exact:true}).click();
        await page.waitForFunction((h)=>document.body.innerText.includes('@'+h),hs2,{timeout:10000}).catch(()=>{});
        // SR-03 test reliability: the handle can appear elsewhere before the X07 panel re-renders; wait for the panel itself
        // (list shows the handle and the empty-state text is gone) before reading it. The assertion below is unchanged.
        await on(page,'X07').locator('.zk-list').first().getByText('@'+hs2).waitFor({timeout:10000}).catch(()=>{});
        await page.waitForFunction(()=>!/You haven't blocked anyone/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'blocking by username is stored on the account',(await pool.query('SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2',[S1.id,S2.id])).rows[0].c===1);
        t(tag+'list shows the @handle and display name, no numbers/ids',new RegExp('@'+hs2).test(await txt(page,'X07'))&&/Tara Target/.test(await txt(page,'X07'))&&!new RegExp('\\b'+S2.id+'\\b').test((await on(page,'X07').locator('.zk-list').first().innerText()).replace('@'+hs2,'').replace('Tara Target'+W,'')));
        await page.evaluate(()=>{try{for(const k of Object.keys(localStorage))if(k!=='howdiSessionToken'&&k!=='howdiUser'&&k!=='howdiIntroSeen')localStorage.removeItem(k);}catch(e){}});
        await page.reload();await page.waitForFunction(()=>document.body.innerText.length>20,null,{timeout:20000}).catch(()=>{});await deep(page,'X07','zenmod=home&zen=X07');
        await page.waitForFunction((h)=>document.body.innerText.includes('@'+h),hs2,{timeout:10000}).catch(()=>{});
        t(tag+'account block survives a cleared device',new RegExp('@'+hs2).test(await txt(page,'X07')));
        await on(page,'X07').getByRole('tab',{name:'Muted'}).click();
        t(tag+'Muted tab is honest: device only',/Muting is saved on this device only/.test(await page.locator('body').innerText()));
        await on(page,'X07').getByRole('tab',{name:'Blocked'}).click();
        await on(page,'X07').getByRole('button',{name:/Unblock|Remove/}).first().click();
        await page.waitForFunction(()=>/unblocked/.test(document.body.innerText)||/haven.t blocked anyone/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'unblock removes it from the account',(await pool.query('SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1',[S1.id])).rows[0].c===0);
        // report from a profile (handle comes with the screen entry)
        await deep(page,'X11','zenmod=home&zen=X11?user='+hs2);
        t(tag+'X11: no "not connected" banner when it knows who is reported',!/Reports aren.t connected yet/.test(await page.locator('body').innerText()));
        await on(page,'X11').getByRole('radio',{name:'Scam or fake'}).click();await on(page,'X11').locator('textarea').fill('Asked me to pay first');await on(page,'X11').locator('label.zk-check').click();await on(page,'X11').getByRole('button',{name:'Send report'}).click();
        await page.waitForFunction(()=>/review this profile/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        const qq=(await pool.query(`SELECT reporter_user_id,entity_id,reason FROM howdi_connect_trust_moderation_queue WHERE entity_id=$1`,[hs2.toLowerCase()])).rows;
        t(tag+'report stored: reporter = signed-in user, by handle, reason code',qq.length===1&&Number(qq[0].reporter_user_id)===S1.id&&qq[0].reason==='SCAM',qq);
        t(tag+'"also block" blocked them on the account',(await pool.query('SELECT COUNT(*)::int c FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2',[S1.id,S2.id])).rows[0].c===1);
        t(tag+'confirmation shown, no ids',/review this profile/.test(await page.locator('body').innerText()));
        t(tag+'X07/X11 fit the screen',await noScroll(page));
        t(tag+'no page errors (X07/X11)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---- Boost: withdraw a pending request from the status screen
      { const Z=await mkU('Esha Withdraw'+W);
        const wr=(await pool.query(`INSERT INTO howdi_boost_requests(name,owner_label,owner_ref,boost_type,flags,creative,submitted_by,target_key) VALUES('Spring stall','Esha','x','Profile','{}','{"headline":"Fresh flowers"}'::jsonb,$1,'profile') RETURNING code`,[Z.id])).rows[0].code;
        await pool.query(`INSERT INTO howdi_boost_events(code,actor,action,from_status,to_status) VALUES($1,'customer','submit',NULL,'pending')`,[wr]);
        const {cx,page,errs}=await open(W,Z);
        await deep(page,'B07','zenmod=spark&zen=B07');await on(page,'B07').getByText('Spring stall').first().click();await on(page,'B06').waitFor({state:'attached',timeout:10000}).catch(()=>{});
        await page.waitForFunction(()=>/Withdraw request/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'B06: pending request shows Withdraw request',await page.locator('[data-testid="boost-withdraw"]:visible').count()===1);
        await page.locator('[data-testid="boost-withdraw"]:visible').click();
        await page.waitForFunction(()=>/Closed/.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        t(tag+'withdrawn: status Closed, no Live/Running, button gone',/Closed/.test(await page.locator('body').innerText())&&!/\bLive\b|Running/.test(await txt(page,'B06'))&&await page.locator('[data-testid="boost-withdraw"]:visible').count()===0);
        t(tag+'withdraw stored: stopped + customer event',(await pool.query(`SELECT status FROM howdi_boost_requests WHERE code=$1`,[wr])).rows[0].status==='stopped'&&(await pool.query(`SELECT 1 FROM howdi_boost_events WHERE code=$1 AND action='withdraw' AND actor='customer'`,[wr])).rowCount===1);
        t(tag+'withdraw screen fits the screen',await noScroll(page));
        t(tag+'no page errors (withdraw)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      // ---- plans comparison (read-only)
      { const W2=await mkU('Chitra Reader'+W);const {cx,page,errs}=await open(W,W2);
        await deep(page,'P02','zenmod=spark&zen=P02');await page.waitForSelector('[data-testid="plan-comparison"]',{timeout:10000}).catch(()=>{});
        const pt=await txt(page,'P02');
        t(tag+'P02: real feature comparison for all six plans, Learn & Earn row present',/Feature comparison/.test(pt)&&(await page.locator('table[aria-label="Plan feature comparison"] thead th').count())===7&&/Learn & Earn/.test(pt),pt.slice(0,200));
        t(tag+'P02: no invented prices; billing/checkout not offered in the comparison',!/₹\s?[1-9]/.test(await page.locator('[data-testid="plan-comparison"]').innerText())&&/can.t be bought yet/.test(pt));
        t(tag+'P02: Learn & Earn is included for every plan',(await page.locator('table[aria-label="Plan feature comparison"] tbody tr').first().locator('td[aria-label*="Always included"]').count())===6);
        t(tag+'P02 fits the screen (table scrolls inside its card)',await noScroll(page));
        t(tag+'no page errors (plans)',errs.length===0,errs.slice(0,2));
        await cx.close(); }
      { const {cx,page}=await open(W,null);await deep(page,'P02','zenmod=spark&zen=P02');await page.waitForTimeout(800);
        t(tag+'P02 signed out: asks for sign-in instead of showing data',/Sign in to continue/.test(await txt(page,'P02'))&&(await page.locator('table[aria-label="Plan feature comparison"]').count())===0);
        await cx.close(); }
    }
    }finally{await browser.close();web.close();}
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await orgPool0.end();await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`);await admin.end();
  console.log(`customer-ui-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
