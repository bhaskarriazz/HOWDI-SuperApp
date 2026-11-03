#!/usr/bin/env node
// Stage 2B real-PostgreSQL regression runner.
//
// Requires STAGE2B_PG_URL (C4 test-runner role), STAGE2B_APP_PG_URL (restricted C4 app role),
// C4_SOURCE_CHECKOUT_ROOT, C4_DISPOSABLE_CHECKOUT_ROOT, and OTP_LOG inside that checkout.
//
// * STAGE2B_PG_URL must target the approved synthetic identity preview database.
// * The runner starts backend/server.js against that database on a free port (it creates the schema on boot),
//   runs every NN-*.cjs suite in this directory in order against real HTTP + real SQL, prints each suite's
//   PASS/FAIL line and exits non-zero if any suite fails. The server is stopped at the end.
// * Needs the backend's own dependencies (pg, dotenv) installed, exactly like running the server.
const {spawn,spawnSync}=require('node:child_process');
const fs=require('node:fs');
const net=require('node:net');
const path=require('node:path');
const os=require('node:os');
const safety=require('../c4-pg/otp-runner-safety.cjs');
const {isolatedServerEnv,validateLocalHttpTarget}=require('../c4-pg/target-guard.cjs');
const BACKEND=path.join(__dirname,'../..');
const targets=safety.validateStage2bRunner(process.env,BACKEND);
const GUARD=path.join(__dirname,'sr01-no-egress.cjs');
const EGRESS=path.join(os.tmpdir(),`stage2b-egress-${process.pid}-${require('node:crypto').randomBytes(4).toString('hex')}.log`);
const PG=targets.runnerUrl;
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

(async()=>{
  const port=await freePort();
  const base=`http://127.0.0.1:${port}`;
  validateLocalHttpTarget('STAGE2B_BASE',base);
  const serverEnv=isolatedServerEnv({DATABASE_URL:targets.appUrl,PORT:String(port),HOST:'127.0.0.1',NODE_ENV:targets.nodeEnv,
    HOWDI_CONNECT_REF_SECRET:'stage2b-synthetic-ref-secret',HOWDI_DEV_OTP_LOG:'1',
    NODE_OPTIONS:`--require=${GUARD}`,SR01_EGRESS_LOG:EGRESS,
    ...(targets.orgAppUrl?{HOWDI_ORG_DATABASE_URL:targets.orgAppUrl}:{}),
    ...(targets.dummyProvider==='1'?{RAZORPAY_KEY_ID:'rzp_test_howdi_synthetic',RAZORPAY_KEY_SECRET:'synthetic-test-only'}:{})});
  const server=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{
    cwd:BACKEND,
    env:serverEnv,
    stdio:['ignore','pipe','pipe']});
  let log='';server.stdout.on('data',d=>{log+=d;});server.stderr.on('data',d=>{log+=d;});
  let up=false;
  for(let i=0;i<120&&!up;i++){
    await sleep(1000);
    if(server.exitCode!==null)break;
    try{up=(await fetch(base+'/api/health')).ok;}catch{}
  }
  if(!up){console.error('server did not start:\n'+log.slice(-3000));server.kill();process.exit(2);}
  let failed=0;
  const suites=fs.readdirSync(__dirname).filter(f=>/^\d\d-.*\.cjs$/.test(f)).sort().filter(f=>!process.env.STAGE2B_ONLY||f.startsWith(process.env.STAGE2B_ONLY));
  for(const f of suites){
    const childEnv=isolatedServerEnv({STAGE2B_BASE_URL:base,STAGE2B_PG_URL:PG,STAGE2B_APP_PG_URL:targets.appUrl,SR01_EGRESS_LOG:EGRESS,
      ...(process.env.STAGE2B_ONLY?{STAGE2B_ONLY:process.env.STAGE2B_ONLY}:{}),
      ...(targets.orgAppUrl?{ORG_TEST_APP_URL:targets.orgAppUrl}:{}),
      ...(targets.dummyProvider==='1'?{RAZORPAY_KEY_ID:'rzp_test_howdi_synthetic'}:{})});
    const r=spawnSync(process.execPath,[path.join(__dirname,f)],{env:childEnv,encoding:'utf8',timeout:15*60*1000});
    const out=(r.stdout||'')+(r.stderr||'');
    const tail=out.trim().split('\n').slice(-3).join(' | ');
    console.log(`${r.status===0?'PASS':'FAIL'}  ${f}  ${tail}`);
    if(r.status!==0){failed++;console.log(out.split('\n').filter(l=>/FAIL|CRASH|5xx|LEAK/.test(l)).slice(0,30).join('\n'));}
  }
  server.kill();
  process.exit(failed?1:0);
})();
