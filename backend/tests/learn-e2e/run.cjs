#!/usr/bin/env node
// Learn & Earn end-to-end runner.
//
// Legacy one-role database create/drop path is blocked pending migration-backed restricted runtime setup.
// LEARN_SETUP_PG_URL must be the approved C4 loopback maintenance URL; this entrypoint validates it then exits fail-closed.
//
// * LEARN_PG_URL points at a server/maintenance database (needs CREATEDB). Every run creates its OWN disposable database
//   (howdi_learn_e2e_<pid>_<rand>_preview), points the server and every suite at it, and drops it afterwards — so re-runs never
//   collide with data from an earlier run (duplicate usernames etc.) and no existing database is ever written to.
// * Boots backend/server.js on a free port and runs every NN-*.cjs API suite (real HTTP + real SQL).
// * With LEARN_BROWSER=1 it also runs `vite build` (production, multi-page) into a temp dir with VITE_API_BASE_URL pointing at that server,
//   checks that BOTH index.html and learn-earn.html were emitted, serves the build statically on a different origin and drives it with
//   Chromium with normal browser security (CORS enforced). Needs playwright-core (LEARN_PLAYWRIGHT or NODE_PATH) and, optionally, LEARN_CHROMIUM.
require('../c4-pg/legacy-db-runner-gate.cjs').rejectUntilMigrated('LEARN', process.env);
const {spawn,spawnSync}=require('node:child_process');
const fs=require('node:fs');const http=require('node:http');const net=require('node:net');const os=require('node:os');const path=require('node:path');
const ADMIN_PG=process.env.LEARN_PG_URL;
if(!ADMIN_PG){console.error('LEARN_PG_URL is required (a PostgreSQL server URL whose user can CREATE DATABASE).');process.exit(2);}
const {Pool}=require('pg');
const DB_NAME=`howdi_learn_e2e_${process.pid}_${require('node:crypto').randomBytes(3).toString('hex')}_preview`;
const urlFor=(name)=>{const u=new URL(ADMIN_PG);u.pathname='/'+name;return u.toString();};
const PG=urlFor(DB_NAME);
const dropDb=async()=>{const a=new Pool({connectionString:ADMIN_PG});try{await a.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);}catch(e){console.error('could not drop '+DB_NAME+': '+e.message);}finally{await a.end().catch(()=>{});}};
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.png':'image/png'};
(async()=>{
  { const a=new Pool({connectionString:ADMIN_PG});try{await a.query(`CREATE DATABASE "${DB_NAME}"`);}finally{await a.end();} }
  process.env.LEARN_PG_URL=PG; // suites (lib.cjs) inherit the per-run database
  const api=await freePort();const apiBase=`http://127.0.0.1:${api}`;
  const server=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),
    env:{...process.env,DATABASE_URL:PG,PORT:String(api),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'learn-e2e'},stdio:['ignore','pipe','pipe']});
  let log='';server.stdout.on('data',(d)=>{log+=d;});server.stderr.on('data',(d)=>{log+=d;});
  let up=false;
  for(let i=0;i<120&&!up;i++){await sleep(1000);if(server.exitCode!==null)break;try{up=(await fetch(apiBase+'/api/health')).ok;}catch{}}
  if(!up){console.error('server did not start:\n'+log.slice(-3000));server.kill();await dropDb();process.exit(2);}
  await sleep(4000); // async schema bootstraps
  let failed=0,site=null;const cleanup=()=>{try{server.kill();}catch{}try{site&&site.close();}catch{}};
  // async on purpose: the static site server below must keep answering while a suite runs
  const runSuite=(f,extra={})=>new Promise((done)=>{
    const c=spawn(process.execPath,[path.join(__dirname,f)],{env:{...process.env,LEARN_BASE_URL:apiBase,...extra},stdio:['ignore','pipe','pipe']});
    let out='';c.stdout.on('data',(d)=>{out+=d;});c.stderr.on('data',(d)=>{out+=d;});
    const timer=setTimeout(()=>c.kill(),10*60*1000);
    c.on('close',(code)=>{clearTimeout(timer);
      console.log(`${code===0?'PASS':'FAIL'}  ${f}  ${out.trim().split('\n').slice(-1)[0]}`);
      if(code!==0){failed++;console.log(out.split('\n').filter((l)=>/FAIL|CRASH|Error/.test(l)).slice(0,40).join('\n'));}
      done();});
  });
  await runSuite('01-session-routes.cjs');
  await runSuite('03-guides-and-classroom-security.cjs');
  if(process.env.LEARN_BROWSER){
    const customer=path.join(__dirname,'../../../apps/customer');
    const dist=fs.mkdtempSync(path.join(os.tmpdir(),'learn-dist-'));
    const b=spawnSync(process.platform==='win32'?'npx.cmd':'npx',['vite','build','--outDir',dist,'--emptyOutDir'],{cwd:customer,env:{...process.env,VITE_API_BASE_URL:apiBase},encoding:'utf8',timeout:5*60*1000});
    if(b.status!==0){failed++;console.log('FAIL  vite build\n'+((b.stdout||'')+(b.stderr||'')).slice(-1500));}
    else{
      const both=['index.html','learn-earn.html'].every((f)=>fs.existsSync(path.join(dist,f)));
      console.log(`${both?'PASS':'FAIL'}  production build emits dist/index.html AND dist/learn-earn.html`);if(!both)failed++;
      const sport=await freePort();
      site=http.createServer((req,res)=>{
        const p=decodeURIComponent(new URL(req.url,'http://x').pathname);const f=path.join(dist,p==='/'?'index.html':p);
        if(!f.startsWith(dist)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('not found');}
        res.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
      }).listen(sport,'127.0.0.1');
      if(both)await runSuite('02-browser-smoke.cjs',{LEARN_APP_URL:`http://127.0.0.1:${sport}`});
    }
  }
  cleanup();await sleep(500);await dropDb();process.exit(failed?1:0);
})();
