#!/usr/bin/env node
// X20 Skill passport: verified credentials / teacher-verified skills in the built customer app (real browser) against the real server + PostgreSQL, at 390/768/1280.
//   VSU_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres DIST=<abs>/apps/customer/dist PLAYWRIGHT=<playwright index.mjs> node backend/tests/verified-skills-ui-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');const http=require('node:http'),fs=require('node:fs');
const base0=process.env.VSU_PG_URL,DIST=process.env.DIST,PLAY=process.env.PLAYWRIGHT;if(!base0||!DIST||!PLAY){console.error('VSU_PG_URL, DIST, PLAYWRIGHT required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_vsu_${process.pid}_preview`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wkru',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wu'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok,name};};
  const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
  const web=http.createServer((rq,rs)=>{let p=path.join(DIST,decodeURIComponent(new URL(rq.url,'http://x').pathname));if(!p.startsWith(DIST)||!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(DIST,'index.html');rs.writeHead(200,{'content-type':MIME[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(rs);});
  await new Promise((r)=>web.listen(0,'127.0.0.1',r));const WEB='http://127.0.0.1:'+web.address().port;
  const {chromium}=await import(PLAY);const browser=await chromium.launch({args:['--no-sandbox']});
  const REAL=/^\/api\/v8\/me\/skills/;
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
  const toX20=async(page)=>{await page.locator('[data-howdi-bell]').first().click();await page.locator('[data-testid="G04"]').first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(400);await page.evaluate(()=>{window.location.hash='zen=X20';});await page.locator('[data-testid="X20"]').first().waitFor({state:'attached',timeout:15000}).catch(()=>{});await page.waitForTimeout(2000);};
  const seedSkills=(skills)=>async(pg)=>{await pg.addInitScript((o)=>{try{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('howdi.prefs.v1',JSON.stringify({skills:o}));}}catch{}},skills);};
  const course=async(title)=>(await pool.query(`INSERT INTO learning_courses(title,description,category,level,duration_minutes,is_active,publish_status) VALUES($1,'d','Cooking','beginner',30,TRUE,'PUBLISHED') RETURNING id`,[title])).rows[0].id;
  const fill=async(table,vals)=>{const cols=(await pool.query(`SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_name=$1`,[table])).rows;const o={...vals};for(const c of cols){if(o[c.column_name]!==undefined||c.is_nullable==='YES'||c.column_default)continue;o[c.column_name]=/int|numeric/.test(c.data_type)?1:c.data_type==='boolean'?false:c.data_type==='uuid'?crypto.randomUUID():c.data_type.includes('timestamp')?new Date():c.data_type==='jsonb'?'{}':'x';}const k=Object.keys(o);return (await pool.query(`INSERT INTO ${table}(${k.join(',')}) VALUES(${k.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,k.map((x)=>o[x]))).rows[0];};
  try{
    const TU=await mk('Tara Teacher');const teacher=await fill('learning_teacher_profiles',{user_id:TU.id});
    const cCro=await course('Crochet basics'),cTai=await course('Tailoring 101'),cRev=await course('Revoked course');
    for(const W of [390,768,1280]){const tag='@'+W+' ';
      const U=await mk('Skill Walker'+W);
      await pool.query(`INSERT INTO user_learning_certificates(user_id,course_id,certificate_code,status,issued_by) VALUES($1,$2,$3,'ACTIVE','HOWDI Learn & Earn')`,[U.id,cCro,'HOWDI-'+crypto.randomBytes(4).toString('hex').toUpperCase()]);
      await pool.query(`INSERT INTO user_learning_certificates(user_id,course_id,certificate_code,status,revoked_at) VALUES($1,$2,$3,'REVOKED',NOW())`,[U.id,cRev,'HOWDI-'+crypto.randomBytes(4).toString('hex').toUpperCase()]);
      await pool.query(`INSERT INTO learning_skill_passport_evidence(user_id,course_id,evidence_type,evidence_ref,title,skill_label,skill_level,score,verification_status,verified_by) VALUES($1,$2,'PROJECT',gen_random_uuid(),'t','Project evidence',NULL,91,'VERIFIED',$3)`,[U.id,cTai,teacher.id]);
      const p=await open(W,U,seedSkills([{name:'Crochet basics',level:'Level 1'},{name:'Cooking',level:'Learning'}]));await toX20(p.page);let tt=await txt(p.page);
      t(tag+'approved X20 structure intact (title, add form, level, share button)',/skill passport/i.test(tt)&&/add a skill/i.test(tt)&&/add skill/i.test(tt)&&/share my passport/i.test(tt)&&/your skills/i.test(tt),tt.slice(0,200));
      t(tag+'verified credential shown with its own label',/Crochet basics/.test(tt)&&/Verified credential/.test(tt)&&/HOWDI Learn certificate/.test(tt)&&/issued by HOWDI Learn & Earn/.test(tt),tt.slice(0,500));
      t(tag+'teacher-verified skill shown with a different label',/Tailoring 101/.test(tt)&&/Teacher-verified/.test(tt)&&/Project reviewed by a teacher/.test(tt));
      t(tag+'revoked certificate is not shown as a skill',!/Revoked course/.test(tt));
      t(tag+'banner explains where Verified comes from',/come from HOWDI Learn records/.test(tt)&&!/isn't connected yet/.test(tt));
      const chips=await p.page.locator('.zm-chip').allTextContents();
      t(tag+'exactly one credential and one teacher-verified chip',chips.filter((c)=>c==='Verified credential').length===1&&chips.filter((c)=>c==='Teacher-verified').length===1,chips);
      const selfRows=await p.page.locator('text=Self-added. Not verified yet').count();
      t(tag+'self-added skills stay explicitly unverified (both, including the one with the same name as a certificate)',selfRows===2,selfRows);
      const sameName=await p.page.evaluate(()=>[...document.querySelectorAll('.zk-row,[class*="row"]')].filter((e)=>/Crochet basics/.test(e.textContent)).map((e)=>/Verified credential/.test(e.textContent)+':'+/Self-added/.test(e.textContent)));
      t(tag+'a self-added skill with an identical name is not promoted (no row is both)',!sameName.some((x)=>x==='true:true'),sameName);
      t(tag+'no certificate numbers, ids or scores on the page',!/HOWDI-[0-9A-F]{8}|\b91\b|score|uuid/i.test(tt));
      t(tag+'fits the screen',await noScroll(p.page));
      await p.page.getByPlaceholder(/Crochet, Tutoring/).fill('Welding');await p.page.getByRole('button',{name:'Add skill'}).click();await p.page.waitForTimeout(500);
      tt=await txt(p.page);t(tag+'adding a self-added skill still works and is unverified',/Welding/.test(tt)&&(await p.page.locator('text=Self-added. Not verified yet').count())===3);
      t(tag+'no page errors',p.errs.length===0,p.errs.slice(0,2));await p.cx.close();
      // nothing to show
      const E=await mk('Skill Empty'+W);const pe=await open(W,E);await toX20(pe.page);tt=await txt(pe.page);
      t(tag+'no records: genuine empty state, no sample skills',/No skills yet/.test(tt)&&!/Verified credential|Teacher-verified/.test(tt)&&/come from HOWDI Learn records/.test(tt),tt.slice(0,300));await pe.cx.close();
      // failure: self-added still shown, retry works
      const F=await mk('Skill Fail'+W);let calls=0;const pf=await open(W,F,async(pg)=>{await seedSkills([{name:'Knitting',level:'Learning'}])(pg);await pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/skills/,(r)=>{calls++;return calls===1?r.fulfill({status:500,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"status":"error"}'}):r.fallback();});});
      await toX20(pf.page);tt=await txt(pf.page);t(tag+'failed check: clear note, self-added list still shown, nothing labelled verified',/couldn.t check your verified skills/i.test(tt)&&/Knitting/.test(tt)&&!/Verified credential|Teacher-verified/.test(tt)&&/isn't connected yet/.test(tt),tt.slice(0,300));
      await pf.page.getByText('Try again').first().click();await pf.page.waitForTimeout(1500);tt=await txt(pf.page);t(tag+'retry succeeds without leaving the screen',!/couldn.t check/i.test(tt)&&/Knitting/.test(tt));t(tag+'failure state fits the screen',await noScroll(pf.page));await pf.cx.close();
      // preview off / unavailable (404): quiet, original wording
      const O=await mk('Skill Off'+W);const po=await open(W,O,(pg)=>pg.route(/^http:\/\/localhost:5000\/api\/v8\/me\/skills/,(r)=>r.fulfill({status:404,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{"status":"error","code":"V8_CUSTOMER_PREVIEW_DISABLED"}'})));
      await toX20(po.page);tt=await txt(po.page);t(tag+'feature off: quiet fallback to the original screen (no error, original banner)',!/couldn.t check/i.test(tt)&&/isn't connected yet/.test(tt)&&/Skill passport/.test(tt));await po.cx.close();
    }
    { const cx=await browser.newContext({viewport:{width:390,height:900}});const page=await cx.newPage();let hits=0;page.on('request',(q)=>{if(/\/me\/skills\/verified/.test(q.url()))hits++;});
      await page.addInitScript(()=>{try{localStorage.setItem('howdiIntroSeen','1');}catch{}});await page.route(/fonts\.googleapis|fonts\.gstatic/,(r)=>r.abort());
      await page.route(/^http:\/\/localhost:5000\//,(route)=>route.fulfill({status:404,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'}));
      await page.goto(WEB+'/');await page.waitForTimeout(2000);await page.evaluate(()=>{window.location.hash='zen=X20';});await page.waitForTimeout(1500);
      t('signed out: no verified-skills call is made',hits===0,hits);await cx.close(); }
    t('no unhandled errors in the server log',!/ReferenceError|TypeError|UnhandledPromise/.test(log),log.slice(-300));
  }catch(e){fail++;console.log('EXC',e);}
  await browser.close();web.close();srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`verified-skills-ui-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
