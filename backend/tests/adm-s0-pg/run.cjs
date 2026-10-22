#!/usr/bin/env node
// ADM-S0 regression runner: boots the REAL backend/server.js on a DISPOSABLE database and runs the suites over real HTTP + real SQL.
//   ADM_S0_PG_URL=postgresql://postgres@127.0.0.1:54329/adm_s0_after_preview node backend/tests/adm-s0-pg/run.cjs
// Mode A (default): synthetic admin credentials configured. Mode B (ADM_S0_NO_AUTH_CONFIG=1 + production): no admin credentials configured.
// Synthetic data only. No payment provider, production credential or external call is configured.
const {spawn,spawnSync}=require('node:child_process');
const net=require('node:net');const path=require('node:path');const fs=require('node:fs');
const PG=process.env.ADM_S0_PG_URL;
if(!PG){console.error('ADM_S0_PG_URL is required (disposable PostgreSQL database).');process.exit(2);}
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const port=await freePort();const base=`http://127.0.0.1:${port}`;
  const env={...process.env,DATABASE_URL:PG,PORT:String(port),HOST:'127.0.0.1'};
  delete env.ADMIN_USERNAME;delete env.ADMIN_PASSWORD;
  if(process.env.ADM_S0_NO_AUTH_CONFIG==='1'){env.NODE_ENV='production';env.HOWDI_OTP_SECRET=require('node:crypto').randomBytes(32).toString('hex');/* SR-05 N-2: synthetic OTP secret so this variant still tests missing ADMIN credentials */}
  else{env.ADMIN_USERNAME='s0-synthetic-admin';env.ADMIN_PASSWORD='s0-synthetic-password-'+require('node:crypto').randomBytes(6).toString('hex');env.NODE_ENV='test';}
  const server=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env,stdio:['ignore','pipe','pipe']});
  let log='';server.stdout.on('data',d=>{log+=d;});server.stderr.on('data',d=>{log+=d;});
  let up=false;for(let i=0;i<120&&!up;i++){await sleep(1000);if(server.exitCode!==null)break;try{up=(await fetch(base+'/api/health')).ok;}catch{}}
  if(!up){console.error('server did not start:\n'+log.slice(-2500));server.kill();process.exit(2);}
  await sleep(5000);
  let failed=0;
  const suites=fs.readdirSync(__dirname).filter(f=>/^\d\d-.*\.cjs$/.test(f)).sort();
  for(const f of suites){
    const r=spawnSync(process.execPath,[path.join(__dirname,f)],{env:{...env,ADM_S0_BASE_URL:base,ADM_S0_ADMIN_USER:env.ADMIN_USERNAME||'',ADM_S0_ADMIN_PASS:env.ADMIN_PASSWORD||''},encoding:'utf8',timeout:5*60*1000});
    const out=(r.stdout||'')+(r.stderr||'');console.log(out.trim());
    if(r.status!==0)failed++;
  }
  server.kill();process.exit(failed?1:0);
})();
