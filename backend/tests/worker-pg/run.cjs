#!/usr/bin/env node
// Worker Portal real-PostgreSQL runner.
//
// Legacy one-role database create/drop path is blocked pending migration-backed restricted runtime setup.
// WORKER_SETUP_PG_URL must be the approved C4 loopback maintenance URL; this entrypoint validates it then exits fail-closed.
//
// The former WORKER_PG_URL role was used both to create/drop databases and for each NN-*.cjs suite.
// For each suite the runner previously created a brand-new
// EMPTY scratch database, runs the suite against it (the suites boot the real backend/server.js, which creates every table itself),
// prints the result and drops the scratch database again. Nothing in the database named in WORKER_PG_URL is touched.
require('../c4-pg/legacy-db-runner-gate.cjs').rejectUntilMigrated('WORKER', process.env);
const {Pool}=require('pg');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const base=process.env.WORKER_PG_URL;
if(!base){console.error('WORKER_PG_URL is required (a disposable PostgreSQL server; the role needs CREATEDB).');process.exit(2);}
const withDb=(name)=>{const u=new URL(base);u.pathname='/'+name;return u.toString();};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});
  const only=process.env.WORKER_ONLY;
  const suites=fs.readdirSync(__dirname).filter((f)=>/^\d\d-.*\.cjs$/.test(f)).sort().filter((f)=>!only||f.startsWith(only));
  let failed=0;
  for(const f of suites){
    const db=`howdi_worker_${f.slice(0,2)}_${process.pid}_${Date.now().toString(36)}`;
    await admin.query(`CREATE DATABASE "${db}"`);
    try{
      const child=spawn(process.execPath,[path.join(__dirname,f)],{env:{...process.env,WORKER_PG_URL:withDb(db)},stdio:['ignore','pipe','pipe']});
      let out='';child.stdout.on('data',(d)=>{out+=d;});child.stderr.on('data',(d)=>{out+=d;});
      const code=await new Promise((ok)=>child.on('close',ok));
      const summary=out.trim().split('\n').slice(-1)[0]||'(no output)';
      if(code!==0){failed++;console.log(`FAIL  ${f}\n${out.trim().split('\n').slice(-40).join('\n')}`);}
      else console.log(`PASS  ${f}  ${summary}`);
    }finally{
      await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`).catch((e)=>console.log('could not drop '+db+': '+e.message));
    }
  }
  await admin.end();
  process.exit(failed?1:0);
})().catch((e)=>{console.error(e);process.exit(1);});
