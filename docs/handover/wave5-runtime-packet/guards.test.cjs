'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const C=require('./common.cjs');
const O=require('./operations.cjs');
const cfg=C.config;
const packet={sourceSha:cfg.sourceSha,packetSha256:'a'.repeat(64)};
const runId='q004-wave5-20261115-abcdef012345';
const approval=()=>({finalAuthorization:true,approvedBy:'HOWDI Founder',operatorVerifiedDecision:true,operation:'create-databases',packetSha256:packet.packetSha256,sourceSha:cfg.sourceSha,clusterIdentifier:cfg.clusterIdentifier,databases:Object.values(cfg.targets).map(x=>x.database),reference:'Founder separately recorded decision',runId,expiresAt:new Date(Date.now()+60000).toISOString()});
const denied=(fn,code)=>assert.throws(fn,e=>e.code===code);
test('an operation needs explicit execution and individually bound approval',()=>{
  denied(()=>C.requireApproval('create-databases',false,approval(),packet),'EXECUTE_NOT_SELECTED');
  denied(()=>C.requireApproval('create-databases',true,null,packet),'INDIVIDUAL_FOUNDER_APPROVAL_REQUIRED');
  assert.equal(C.requireApproval('create-databases',true,approval(),packet).runId,runId);
});
test('every approval boundary fails closed',()=>{
  for(const [key,value,code] of [
    ['operation','apply-hba','APPROVAL_OPERATION_MISMATCH'],['packetSha256','b'.repeat(64),'APPROVAL_ARTIFACT_MISMATCH'],
    ['sourceSha','0'.repeat(40),'APPROVAL_ARTIFACT_MISMATCH'],['clusterIdentifier','wrong','APPROVAL_CLUSTER_MISMATCH'],
    ['databases',['howdi_b0_preview'],'APPROVAL_DATABASE_MISMATCH'],['operatorVerifiedDecision',false,'OPERATOR_DECISION_VERIFICATION_REQUIRED'],
    ['reference','short','FOUNDER_DECISION_REFERENCE_REQUIRED'],['runId','other','APPROVAL_RUN_ID_REQUIRED'],
    ['expiresAt','2000-01-01','APPROVAL_EXPIRED_OR_MISSING'],['expiresAt',undefined,'APPROVAL_EXPIRED_OR_MISSING']]){
    denied(()=>C.requireApproval('create-databases',true,{...approval(),[key]:value},packet),code);
  }
});
test('protected credential mapping rejects host, port, user, database and option overrides',()=>{
  const base='postgresql://howdi_q004_restore_operator:synthetic-password@127.0.0.1:55433/howdi_b0_preview';
  assert.equal(C.parseCredential(base,{source:true}).hostname,'127.0.0.1');
  for(const [value,code] of [
    [base.replace('127.0.0.1','localhost'),'CREDENTIAL_ENDPOINT_MISMATCH'],[base.replace('55433','55432'),'CREDENTIAL_ENDPOINT_MISMATCH'],
    [base.replace('restore_operator','other'),'CREDENTIAL_IDENTITY_MISMATCH'],[base.replace('/howdi_b0_preview','/postgres'),'CREDENTIAL_IDENTITY_MISMATCH'],
    [base+'?options=-crole=postgres','UNREVIEWED_CONNECTION_OPTION'],[base+'?hostaddr=10.0.0.1','UNREVIEWED_CONNECTION_OPTION'],
    [base+'?sslmode=require&sslmode=disable','DUPLICATE_CONNECTION_OPTION'],[base.replace(':synthetic-password@','@'),'PROTECTED_CREDENTIAL_PASSWORD_REQUIRED']])denied(()=>C.parseCredential(value,{source:true}),code);
  denied(()=>C.retargetOwner(base,'howdi_b0_preview'),'PERSISTENT_TARGET_FORBIDDEN');
  assert.equal(new URL(C.retargetOwner(base,cfg.targets.customer.database)).pathname,'/'+cfg.targets.customer.database);
});
test('runtime mappings are database and role specific',()=>{
  for(const [kind,t] of Object.entries(cfg.targets)){
    const source=kind==='customer'?cfg.sourceDatabase:cfg.sourceOrgDatabase;
    const uri=`postgresql://${t.runtime}:synthetic-password@127.0.0.1:55433/${source}`;
    assert.equal(C.parseCredential(uri,{source:true,runtime:kind}).username,t.runtime);
    denied(()=>C.parseCredential(uri.replace(t.runtime,cfg.operator),{source:true,runtime:kind}),'CREDENTIAL_IDENTITY_MISMATCH');
  }
});
test('cleanup identity binds exact reserved name, owner, marker and recorded OID',()=>{
  const t=cfg.targets.customer;
  const row={name:t.database,owner:t.owner,comment:C.marker(packet,runId),oid:'12345'};
  C.assertDisposable(row,t,packet,runId,'12345');
  for(const delta of [{name:cfg.sourceDatabase},{owner:'postgres'},{comment:'other run'}])denied(()=>C.assertDisposable({...row,...delta},t,packet,runId,'12345'),'DISPOSABLE_MARKER_OR_OWNER_MISMATCH');
  denied(()=>C.assertDisposable(row,t,packet,runId,'12346'),'DATABASE_OID_MISMATCH');
  denied(()=>C.assertDisposable(row,{...t},packet,runId,'12345'),'TARGET_NOT_APPROVED');
});
test('pg_restore inherits neither PG routing/options nor unrelated database secrets',()=>{
  const u=new URL('postgresql://howdi_q004_restore_operator:synthetic-password@127.0.0.1:55433/howdi_b0_preview?sslmode=verify-full&sslrootcert=C%3A%2Ftest-ca.pem&sslcert=C%3A%2Ftest-cert.pem&sslkey=C%3A%2Ftest-key.pem');
  const env=O.restoreEnvironment(u,{PATH:'safe',PGHOSTADDR:'unsafe',PGSERVICEFILE:'unsafe',PGOPTIONS:'unsafe',PGSSLMODE:'disable',DATABASE_URL:'unrelated',HOWDI_W5_OWNER_URL:'unrelated',HOWDI_OTHER_DATABASE_URL:'unrelated'});
  assert.deepEqual(env,{PATH:'safe',PGPASSWORD:'synthetic-password',PGSSLMODE:'verify-full',PGSSLROOTCERT:'C:/test-ca.pem',PGSSLCERT:'C:/test-cert.pem',PGSSLKEY:'C:/test-key.pem'});
});
test('command parser defaults to preflight and never implicitly executes',()=>{
  assert.equal(O.options([]).operation,'preflight');assert.equal(O.options([]).execute,false);
  for(const op of C.operations)assert.equal(O.options(['--operation',op]).execute,false);
  denied(()=>O.options(['--execute']),'PREFLIGHT_CANNOT_EXECUTE');
  denied(()=>O.options(['--operation','drop-any-database']),'OPERATION_UNKNOWN');
  denied(()=>O.options(['--force']),'ARGUMENT_UNKNOWN');
});
function fakeClient(change={}){
  const sql=[];let actor=cfg.operator;
  const identity={database:cfg.sourceDatabase,session_user:cfg.operator,current_user:cfg.operator,host:cfg.host,port:cfg.port,read_only:'on',...change.identity};
  return {sql,async query(q,args){
    sql.push(q);
    if(['BEGIN READ ONLY','ROLLBACK'].includes(q))return {rows:[]};
    if(q.startsWith('SET LOCAL ROLE')){actor=q.match(/"([^"]+)"/)[1];return {rows:[]};}
    if(q==='RESET ROLE'){actor=cfg.operator;return {rows:[]};}
    if(q.includes('FROM pg_control_system()'))return {rows:[{system_identifier:change.cluster||cfg.clusterIdentifier}]};
    if(q.includes('inet_server_addr()'))return {rows:[identity]};
    if(q.includes("current_setting('data_directory')"))return {rows:[{data_directory:cfg.dataDirectory,hba_file:cfg.hbaFile,listen_addresses:'127.0.0.1',version:'16.15',...change.settings}]};
    if(q.includes('rolname=session_user'))return {rows:[{rolcanlogin:true,rolsuper:true,rolcreatedb:true}]};
    if(q.includes('rolname=ANY'))return {rows:Object.values(cfg.targets).flatMap(t=>[t.owner,t.runtime].map(n=>({rolname:n,rolcanlogin:n===t.runtime,rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolreplication:false,rolbypassrls:false,...(n===cfg.targets.customer.runtime?change.runtime:{})})))};
    if(q.includes('pg_has_role'))return {rows:change.memberships||[]};
    if(q==='SELECT current_user actor')return {rows:[{actor}]};
    if(q.includes('has_database_privilege'))return {rows:[{connect:true,usage:true,create:false}]};
    if(q.includes('FROM pg_class WHERE relowner'))return {rows:[{n:0}]};
    throw new Error('Fake boundary refuses unanticipated SQL');
  }};
}
test('read-only identity probe rolls back on wrong cluster before role or mutation work',async()=>{
  const c=fakeClient({cluster:'wrong'});await assert.rejects(O.sourceIdentity(c),e=>e.code==='LIVE_CLUSTER_MISMATCH');
  assert.equal(c.sql[0],'BEGIN READ ONLY');assert.equal(c.sql.at(-1),'ROLLBACK');
  assert(c.sql.every(q=>!/^(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE)\b/.test(q)));
});
test('identity probe rejects unsafe runtime attrs and inherited memberships, always rolls back',async()=>{
  for(const [delta,code] of [[{runtime:{rolbypassrls:true}},'ROLE_ATTRIBUTES_MISMATCH'],[{memberships:[{rolname:'privileged'}]},'UNEXPECTED_RUNTIME_ROLE_MEMBERSHIP']]){
    const c=fakeClient(delta);await assert.rejects(O.sourceIdentity(c),e=>e.code===code);assert.equal(c.sql.at(-1),'ROLLBACK');
    assert(c.sql.every(q=>!/^(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE)\b/.test(q)));
  }
});
test('all mutation commands are PLAN_ONLY without execution; no credentials or pg driver needed',async()=>{
  const repo=path.resolve(__dirname,'../../..');
  for(const operation of C.operations){const result=await O.run({operation,execute:false,repo});assert.equal(result.status,'PLAN_ONLY');assert.equal(result.mutated,false);}
});
test('missing approval blocks every execute mode before opening a DB or changing files',async()=>{
  const repo=path.resolve(__dirname,'../../..');
  for(const operation of C.operations)await assert.rejects(O.run({operation,execute:true,repo}),e=>e.code==='INDIVIDUAL_FOUNDER_APPROVAL_REQUIRED');
});
test('manifest tampering is rejected before credential and driver access',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'q004-wave5-manifest-test-'));
  try{
    fs.writeFileSync(path.join(temp,'item.txt'),'original');
    const files=[{path:'item.txt',sha256:C.sha(Buffer.from('original'))}];
    fs.writeFileSync(path.join(temp,'manifest.json'),JSON.stringify({sourceSha:cfg.sourceSha,files,packetSha256:C.sha(Buffer.from(JSON.stringify(files)))}));
    C.verifyPacket(temp);fs.writeFileSync(path.join(temp,'item.txt'),'tampered');
    denied(()=>C.verifyPacket(temp),'PACKET_FILE_CHANGED');
  }finally{
    assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
    assert(path.basename(temp).startsWith('q004-wave5-manifest-test-'));
    fs.rmSync(temp,{recursive:true,force:true});
  }
});
test('referral reversal executor takes the returned byte buffer',()=>{
  const R=require('./referral.cjs');const repo=path.resolve(__dirname,'../../..');
  const before=cp.execFileSync('git',['-C',repo,'show',cfg.sourceSha+':backend/preview-referrals.cjs']);
  const patch=fs.readFileSync(path.join(__dirname,'preview-referrals-wave5.proposed.patch'));
  const after=R.planReferral(before,patch).after;assert(R.reverseReferral(after,patch).after.equals(before));
});
test('cleanup checks both markers/OIDs and all connections before any drop, using simulated catalogues only',async()=>{
  const targets=Object.values(cfg.targets);
  const s={runId,databases:Object.fromEntries(targets.map((t,i)=>[t.database,{oid:String(i+100)}]))};
  for(const scenario of ['pass','second-owner-drift','second-connected','second-oid-drift']){
    const calls=[];
    const c={async query(q,args){
      calls.push(q);assert(q.startsWith('SELECT'));
      const t=targets.find(t=>t.database===args[0]);assert(t);
      const i=targets.indexOf(t);
      if(q.includes('FROM pg_database'))return {rows:[{oid:String(i+100+(scenario==='second-oid-drift'&&i===1?1:0)),name:t.database,owner:scenario==='second-owner-drift'&&i===1?'other':t.owner,comment:C.marker(packet,runId)}]};
      if(q.includes('FROM pg_stat_activity'))return {rows:[{n:scenario==='second-connected'&&i===1?1:0}]};
      throw new Error('Unexpected cleanup SQL');
    }};
    if(scenario==='pass')assert.equal((await O.cleanupPreflight(c,targets,packet,s,require('./hba.cjs').BEFORE_SHA256)).mutated,false);
    else await assert.rejects(O.cleanupPreflight(c,targets,packet,s,require('./hba.cjs').BEFORE_SHA256));
    assert(calls.every(q=>q.startsWith('SELECT')));
  }
});
test('cleanup refuses live HBA drift even when journal says rollback succeeded',async()=>{
  const c={async query(){throw new Error('Must not query or drop');}};
  await assert.rejects(O.cleanupPreflight(c,Object.values(cfg.targets),packet,{hba:{rolledBack:true}},require('./hba.cjs').AFTER_SHA256),e=>e.code==='CLEANUP_REQUIRES_LIVE_HBA_BASELINE');
});
