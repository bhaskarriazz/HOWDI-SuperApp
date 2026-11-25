#!/usr/bin/env node
// Learn Skill Passport (genuine certificates) in the built customer app (real browser) against the real server + PostgreSQL, at 390/768/1280.
//   LPSP_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres DIST=<abs>/apps/customer/dist PLAYWRIGHT=<playwright index.mjs> node backend/tests/learn-passport-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const http=require('node:http'),fs=require('node:fs');
const base0=process.env.LPSP_PG_URL,DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!base0||!DIST||!PLAY){console.error('LPSP_PG_URL, DIST, PLAYWRIGHT required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_lpsp_${process.pid}_preview`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'lpsp',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wu'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok,name};};
  const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
  const web=http.createServer((rq,rs)=>{let p=path.join(DIST,decodeURIComponent(new URL(rq.url,'http://x').pathname));if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(DIST,'index.html');rs.writeHead(200,{'content-type':MIME[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(rs);});
  await new Promise((r)=>web.listen(0,'127.0.0.1',r));const WEB='http://127.0.0.1:'+web.address().port;
  const {chromium}=await import(PLAY);const browser=await chromium.launch({args:['--no-sandbox']});
  const REAL=/^\/api\/v8\/learn\b/;
  async function open(width,U,{block}={}){const cx=await browser.newContext({viewport:{width,height:900}});const page=await cx.newPage();const errs=[];page.on('pageerror',(e)=>errs.push(e.message));
    await page.addInitScript(([u,tok])=>{try{localStorage.setItem('howdiIntroSeen','1');if(!sessionStorage.getItem('s')){localStorage.setItem('howdiUser',JSON.stringify(u));localStorage.setItem('howdiSessionToken',tok);sessionStorage.setItem('s','1');}}catch{}},[{full_name:U.name,public_username:'u'+U.id,id:U.id},U.tok]);
    await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
    await page.route(/^http:\/\/localhost:5000\//,async(route)=>{const rq=route.request();const u=new URL(rq.url());
      if(rq.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
      if(block&&block.test(u.pathname))return route.abort('connectionrefused');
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
    const mkCourse=async(title,active=true)=>(await pool.query(`INSERT INTO learning_courses(title,description,category,level,duration_minutes,is_active,publish_status) VALUES($1,'d','Cooking','beginner',30,$2,'PUBLISHED') RETURNING id`,[title,active])).rows[0].id;
    const cert=async(uid,cid,code,status='ACTIVE')=>pool.query(`INSERT INTO user_learning_certificates(user_id,course_id,certificate_code,status) VALUES($1,$2,$3,$4)`,[uid,cid,code,status]);
    const A=await mk('Asha Learner'),B=await mk('Bala Other'),E=await mk('Esha Empty');
    const c1=await mkCourse('Crochet basics'),c2=await mkCourse('Tailoring 101'),c3=await mkCourse('Retired course',false),c4=await mkCourse('Cooking safety');
    await cert(A.id,c1,'HOWDI-AAAA1111');await cert(A.id,c3,'HOWDI-AAAA2222');await cert(A.id,c4,'HOWDI-AAAA3333','REVOKED');await cert(B.id,c2,'HOWDI-BBBB1111');
    // ---- API
    let r=await fetch(base+'/api/v8/learn/certificates');t('anonymous 401',r.status===401);
    r=await api('GET','/api/v8/learn/certificates','bogus-token');t('bad token 401',r.status===401);
    r=await api('GET','/api/v8/learn/certificates',A.tok);t('learner sees only their own certificates (3), no others',r.status===200&&r.json.certificates.length===3&&!/HOWDI-BBBB/.test(r.text)&&!/Tailoring/.test(r.text),r.text.slice(0,300));
    t('statuses honest: active valid, revoked revoked, retired course still listed',r.json.certificates.find((c)=>c.number==='HOWDI-AAAA1111').status==='valid'&&r.json.certificates.find((c)=>c.number==='HOWDI-AAAA3333').status==='revoked'&&r.json.certificates.some((c)=>c.course==='Retired course'));
    t('no learner id, course id, email or uuid in the payload',!/user_id|course_id|@example\.test|[0-9a-f]{8}-[0-9a-f]{4}-/.test(r.text)&&!new RegExp('"id"').test(r.text),r.text.slice(0,200));
    t('response not cacheable',(await fetch(base+'/api/v8/learn/certificates',{headers:{authorization:'Bearer '+A.tok}})).headers.get('cache-control')==='no-store');
    r=await api('GET','/api/v8/learn/certificates',B.tok);t('other learner sees only theirs',r.json.certificates.length===1&&r.json.certificates[0].number==='HOWDI-BBBB1111');
    r=await api('GET','/api/v8/learn/certificates',E.tok);t('learner with none gets an empty list (not sample data)',r.status===200&&r.json.certificates.length===0);
    // ---- certificate detail: public verification disabled, owner only
    r=await fetch(base+'/api/v8/learn/certificates/HOWDI-AAAA1111');t('detail: signed out → 401, no learner data',r.status===401&&!/Asha|Crochet/.test(await r.text()));
    r=await fetch(base+'/api/v8/learn/certificates/HOWDI-AAAA1111');t('detail 401 is not cacheable',r.headers.get('cache-control')==='no-store');
    r=await api('GET','/api/v8/learn/certificates/HOWDI-AAAA1111','bogus-token');t('detail: bad token → 401',r.status===401);
    r=await api('GET','/api/v8/learn/certificates/HOWDI-AAAA1111',A.tok);t('detail: owner sees it',r.status===200&&r.json.certificate.number==='HOWDI-AAAA1111'&&r.json.certificate.status==='valid',r.text.slice(0,200));
    t('detail: owner payload has no email/uuid',!/@example\.test|[0-9a-f]{8}-[0-9a-f]{4}-/.test(r.text));
    r=await api('GET','/api/v8/learn/certificates/HOWDI-AAAA3333',A.tok);t('detail: owner sees their revoked certificate as revoked',r.status===200&&r.json.certificate.status==='revoked');
    const other=await api('GET','/api/v8/learn/certificates/HOWDI-AAAA1111',B.tok);const unknown=await api('GET','/api/v8/learn/certificates/HOWDI-NOSUCH99',B.tok);
    t('detail: another signed-in learner gets 404 identical to an unknown number',other.status===404&&unknown.status===404&&other.text===unknown.text&&!/Asha|Crochet/.test(other.text),[other.text,unknown.text]);
    r=await api('GET','/api/v8/learn/certificates/HOWDI-BBBB1111',A.tok);t('detail: cannot read another learner’s certificate by number',r.status===404&&!/Tailoring/.test(r.text));
    t('records preserved: all certificate rows intact',(await pool.query(`SELECT COUNT(*)::int c FROM user_learning_certificates`)).rows[0].c===4);
    r=await api('POST','/api/v8/learn/certificates',A.tok,{});t('write method not supported',r.status!==200&&r.status!==201,r.status);
    // ---- browser
    for(const W of [390,768,1280]){
      const tag='@'+W+' ';
      { const {cx,page,errs}=await open(W,A);await deep(page,'zenmod=learn&zen=L06','L06');await page.waitForFunction(()=>/Certificates/.test(document.body.innerText)&&/Crochet basics/.test(document.body.innerText),null,{timeout:15000}).catch(()=>{});
        let tt=await txt(page);
        t(tag+'passport shows real certificates (valid + revoked)',/Crochet basics/.test(tt)&&/HOWDI-AAAA1111/.test(tt)&&/Retired course/.test(tt)&&/Cooking safety/.test(tt)&&/HOWDI-AAAA3333 · Revoked/.test(tt),tt.slice(0,500));
        t(tag+'revoked one is not counted as an earned skill',(await page.locator('.zl-sk').filter({hasText:'Cooking safety'}).count())===0&&(await page.locator('.zl-sk').filter({hasText:'Crochet basics'}).count())===1);
        t(tag+'no other learner data, no sample certificates',!/Tailoring|HOWDI-BBBB|sample/i.test(tt));
        t(tag+'passport fits the screen',await noScroll(page));
        await page.getByText('Share passport').click();await page.waitForTimeout(400);tt=await txt(page);t(tag+'Share passport stays disabled with an honest message',/sharing your passport isn't live yet/.test(tt));
        await page.getByText('Crochet basics').last().click();await on(page,'L08').waitFor({state:'attached',timeout:10000}).catch(()=>{});await page.waitForFunction(()=>/Certificate no\./.test(document.body.innerText),null,{timeout:10000}).catch(()=>{});
        tt=await txt(page);t(tag+'certificate opens for the chosen number',/HOWDI-AAAA1111/.test(tt)&&/Crochet basics/.test(tt),tt.slice(0,300));
        await page.getByRole('button',{name:'Share'}).click();await page.waitForTimeout(400);tt=await txt(page);t(tag+'certificate Share is disabled (no link copied)',/sharing certificates isn't live yet/.test(tt));
        t(tag+'no page errors',errs.length===0,errs.slice(0,2));await cx.close(); }
      { const {cx,page}=await open(W,E);await deep(page,'zenmod=learn&zen=L06','L06');await page.waitForFunction(()=>/No skills yet/.test(document.body.innerText),null,{timeout:15000}).catch(()=>{});
        const tt=await txt(page);t(tag+'empty state for a learner with none',/No skills yet/.test(tt)&&/No certificates yet/.test(tt)&&!/HOWDI-/.test(tt),tt.slice(0,300));await cx.close(); }
      { const {cx,page}=await open(W,A,{block:/learn\/certificates$/});await deep(page,'zenmod=learn&zen=L06','L06');await page.waitForTimeout(2500);const tt=await txt(page);t(tag+'error state when certificates fail to load (no fake data)',!/HOWDI-AAAA1111/.test(tt)&&/try again|couldn't|wrong|offline|failed/i.test(tt),tt.slice(0,300));await cx.close(); }
    }
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  await browser.close();web.close();srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`learn-passport-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
