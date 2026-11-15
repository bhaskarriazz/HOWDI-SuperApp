'use strict';
// No server imports, migration runner, fixture writes, password changes or service control.
const fs=require('node:fs');
const path=require('node:path');
const cp=require('node:child_process');
const {createRequire}=require('node:module');
const C=require('./common.cjs');
const H=require('./hba.cjs');
const {config,need,sha}=C;
const ident=x=>'"'+x.replaceAll('"','""')+'"';
const literal=x=>"'"+x.replaceAll("'","''")+"'";
const privateTables=['users','user_sessions','howdi_staff','howdi_staff_sessions','howdi_staff_recovery_requests'];
function options(argv){
  const out={operation:'preflight',execute:false};
  for(let i=0;i<argv.length;i++){
    const a=argv[i];if(a==='--execute'){out.execute=true;continue;}
    need(['--operation','--repo','--archives','--state','--approval','--dependency-dir','--report','--run-id'].includes(a),'ARGUMENT_UNKNOWN');
    need(i+1<argv.length&&!argv[i+1].startsWith('--'),'ARGUMENT_VALUE_MISSING');out[a.slice(2).replaceAll('-','_')]=argv[++i];
  }
  need(out.operation==='preflight'||C.operations.has(out.operation),'OPERATION_UNKNOWN');
  need(!(out.operation==='preflight'&&out.execute),'PREFLIGHT_CANNOT_EXECUTE');
  out.repo=path.resolve(out.repo||path.join(__dirname,'../../..'));
  for(const field of ['state','approval','report'])if(out[field]){
    const relative=path.relative(out.repo,path.resolve(out[field]));
    need(relative.startsWith('..'+path.sep)||path.isAbsolute(relative),'OPERATOR_OUTPUT_MUST_BE_OUTSIDE_REPOSITORY');
  }
  return out;
}
function appSource(repo){
  try{return C.checkSource(repo);}catch(e){
    if(!['REFERRAL_SOURCE_BLOB_MISMATCH','APPLICATION_SOURCE_DRIFT'].includes(e.code))throw e;
    return C.checkSource(repo,{referralAfter:true});
  }
}
function driver(o){need(o.dependency_dir,'PG_DEPENDENCY_DIRECTORY_REQUIRED');return createRequire(path.join(path.resolve(o.dependency_dir),'package.json'))('pg');}
async function ownerConnection(o,database=config.sourceDatabase){
  const raw=process.env.HOWDI_W5_OWNER_URL;C.parseCredential(raw,{source:true});
  const url=new URL(raw);need([config.sourceDatabase,config.sourceOrgDatabase].includes(database)||Object.values(config.targets).some(t=>t.database===database),'UNAPPROVED_DATABASE');url.pathname='/'+database;
  const c=new (driver(o).Client)({connectionString:url.toString(),connectionTimeoutMillis:5000,query_timeout:15000});await c.connect();return c;
}
async function sourceIdentity(c){
  await c.query('BEGIN READ ONLY');
  try{
    const cluster=(await c.query('SELECT system_identifier::text FROM pg_control_system()')).rows[0].system_identifier;
    const i=(await c.query("SELECT current_database() database,session_user,current_user,inet_server_addr()::text host,inet_server_port() port,current_setting('transaction_read_only') read_only")).rows[0];
    C.validateIdentity({...i,cluster});
    const settings=(await c.query("SELECT current_setting('data_directory') data_directory,current_setting('hba_file') hba_file,current_setting('listen_addresses') listen_addresses,current_setting('server_version') version")).rows[0];
    need(C.samePath(settings.data_directory,config.dataDirectory)&&C.samePath(settings.hba_file,config.hbaFile),'CLUSTER_STORAGE_MISMATCH');
    need(settings.listen_addresses==='127.0.0.1'&&settings.version.startsWith('16.'),'CLUSTER_LISTENER_OR_VERSION_MISMATCH');
    const operator=(await c.query('SELECT rolcanlogin,rolsuper,rolcreatedb FROM pg_roles WHERE rolname=session_user')).rows[0];
    need(operator?.rolcanlogin===true&&operator.rolsuper===true&&operator.rolcreatedb===true,'APPROVED_OPERATOR_ATTRIBUTES_MISMATCH');
    const roles=(await c.query("SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=ANY($1::text[]) ORDER BY rolname",[Object.values(config.targets).flatMap(t=>[t.owner,t.runtime])])).rows;
    for(const t of Object.values(config.targets)){
      for(const name of [t.owner,t.runtime]){
        const r=roles.find(x=>x.rolname===name);need(r&&r.rolcanlogin===(name===t.runtime)&&!r.rolsuper&&!r.rolcreatedb&&!r.rolcreaterole&&!r.rolreplication&&!r.rolbypassrls,'ROLE_ATTRIBUTES_MISMATCH');
      }
      const m=(await c.query("SELECT r.rolname FROM pg_roles r WHERE r.oid<>(SELECT oid FROM pg_roles WHERE rolname=$1) AND pg_has_role($1,r.oid,'MEMBER') ORDER BY r.rolname",[t.runtime])).rows;
      need(m.length===0,'UNEXPECTED_RUNTIME_ROLE_MEMBERSHIP');
      await c.query('SET LOCAL ROLE '+ident(t.owner));
      need((await c.query('SELECT current_user actor')).rows[0].actor===t.owner,'OWNER_ROLE_SWITCH_FAILED');
      await c.query('RESET ROLE');
    }
    const rights=(await c.query("SELECT has_database_privilege($1,current_database(),'CONNECT') connect,has_schema_privilege($1,'public','USAGE') usage,has_schema_privilege($1,'public','CREATE') AS \"create\"",[config.targets.customer.runtime])).rows[0];
    need(rights.connect&&rights.usage&&!rights.create,'SOURCE_RUNTIME_SCHEMA_RIGHTS_MISMATCH');
    const owned=(await c.query("SELECT count(*)::int n FROM pg_class WHERE relowner=(SELECT oid FROM pg_roles WHERE rolname=$1)",[config.targets.customer.runtime])).rows[0].n;
    need(owned===0,'SOURCE_RUNTIME_OBJECT_OWNERSHIP');
    const db=(await c.query("SELECT oid::text,name,pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') comment FROM (SELECT oid,datname name,datdba FROM pg_database) d WHERE name=ANY($1::text[]) ORDER BY name",[[config.sourceDatabase,config.sourceOrgDatabase,...Object.values(config.targets).map(t=>t.database)]])).rows;
    need(db.find(x=>x.name===config.sourceDatabase)?.owner===config.targets.customer.owner&&db.find(x=>x.name===config.sourceOrgDatabase)?.owner===config.targets.organisation.owner,'SOURCE_DATABASE_OWNER_MISMATCH');
    const hbaHash=sha(fs.readFileSync(config.hbaFile));need([H.BEFORE_SHA256,H.AFTER_SHA256].includes(hbaHash),'HBA_STATE_DRIFT');
    const hbaErrors=(await c.query('SELECT count(*)::int n FROM pg_hba_file_rules WHERE error IS NOT NULL')).rows[0].n;need(hbaErrors===0,'HBA_PARSE_ERROR');
    return {identity:{...i,cluster},settings,roles,databases:db,hbaHash,roleSwitches:'PASS; rollback-only',transaction:'ROLLBACK'};
  }finally{await c.query('ROLLBACK');}
}
async function organisationSource(o){
  const c=await ownerConnection(o,config.sourceOrgDatabase);
  try{
    await c.query('BEGIN READ ONLY');
    const cluster=(await c.query('SELECT system_identifier::text FROM pg_control_system()')).rows[0].system_identifier;
    const i=(await c.query("SELECT current_database() database,session_user,current_user,inet_server_addr()::text host,inet_server_port() port,current_setting('transaction_read_only') read_only")).rows[0];
    C.validateIdentity({...i,cluster},{database:config.sourceOrgDatabase});
    const rights=(await c.query("SELECT has_database_privilege($1,current_database(),'CONNECT') connect,has_schema_privilege($1,'howdi_org','USAGE') usage,has_schema_privilege($1,'howdi_org','CREATE') AS \"create\"",[config.targets.organisation.runtime])).rows[0];
    need(rights.connect&&rights.usage&&!rights.create,'ORG_SOURCE_RUNTIME_SCHEMA_RIGHTS_MISMATCH');
    const forced=(await c.query("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='howdi_org' AND c.relname IN ('howdi_org_tenants','howdi_org_memberships','howdi_org_audit_events') AND c.relrowsecurity AND c.relforcerowsecurity")).rows[0].n;
    need(forced===3,'ORG_SOURCE_FORCE_RLS_MISSING');
    const owned=(await c.query('SELECT count(*)::int n FROM pg_class WHERE relowner=(SELECT oid FROM pg_roles WHERE rolname=$1)',[config.targets.organisation.runtime])).rows[0].n;
    need(owned===0,'ORG_SOURCE_RUNTIME_OBJECT_OWNERSHIP');
    return {database:config.sourceOrgDatabase,rights,forceRlsTables:forced,runtimeOwnedObjects:owned,transaction:'ROLLBACK'};
  }finally{await c.query('ROLLBACK').catch(()=>{});await c.end();}
}
function archivePlan(o){
  need(o.archives,'ARCHIVE_DIRECTORY_REQUIRED');const result=[];
  for(const [kind,t] of Object.entries(config.targets)){
    const files=[{name:t.archive,hash:t.sha256,reference:false},...(t.referenceArchive?[{name:t.referenceArchive,hash:t.referenceSha256,reference:true}]:[])];
    for(const f of files){
      const p=path.join(path.resolve(o.archives),f.name);need(fs.lstatSync(p).isFile()&&!fs.lstatSync(p).isSymbolicLink(),'ARCHIVE_NOT_REGULAR_FILE');need(sha(fs.readFileSync(p))===f.hash,'ARCHIVE_CHECKSUM_MISMATCH');
      const toc=cp.execFileSync(path.join(config.postgresBin,'pg_restore.exe'),['--list',p],{encoding:'utf8',maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']});
      const lines=toc.split(/\r?\n/).filter(s=>s&&!s.startsWith(';'));
      need(!lines.some(s=>/\bBLOB\b/.test(s)),'BLOB_DATA_FORBIDDEN');
      need(!lines.some(s=>/\b(DATABASE|EVENT TRIGGER|FOREIGN SERVER|USER MAPPING|SUBSCRIPTION|PUBLICATION)\b/.test(s)),'CROSS_DATABASE_OR_EXTERNAL_RESTORE_OBJECT_FORBIDDEN');
      if(!f.reference)need(!lines.some(s=>/\bTABLE DATA\b|\bSEQUENCE SET\b/.test(s)),'PERSONAL_OR_SEQUENCE_DATA_FORBIDDEN');
      else{
        const data=lines.filter(s=>/\bTABLE DATA\b/.test(s));need(data.length===4&&data.every(s=>config.referenceTables.some(n=>s.includes('TABLE DATA howdi_org '+n+' '))),'REFERENCE_TABLE_ALLOWLIST_MISMATCH');
        need(lines.every(s=>/\bTABLE DATA\b/.test(s)||/\bSEQUENCE SET howdi_org howdi_org_role_bundles_id_seq\b/.test(s)),'REFERENCE_ARCHIVE_ENTRY_NOT_APPROVED');
      }
      result.push({kind,file:f.name,sha256:f.hash,tocEntries:lines.length,tableDataEntries:lines.filter(s=>/\bTABLE DATA\b/.test(s)).length});
    }
  }
  return result;
}
function loadState(o,packet){
  need(o.state,'LOCAL_STATE_DIRECTORY_REQUIRED');const file=path.join(path.resolve(o.state),'state.json');const s=JSON.parse(fs.readFileSync(file,'utf8'));
  need(s.packetSha256===packet.packetSha256&&s.clusterIdentifier===config.clusterIdentifier,'STATE_PACKET_OR_CLUSTER_MISMATCH');C.marker(packet,s.runId);need(o.run_id===s.runId,'STATE_RUN_ID_MISMATCH');return {file,state:s};
}
function saveState(file,s){const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(s,null,2)+'\n',{mode:0o600});fs.renameSync(tmp,file);}
async function guardedTarget(c,target,packet,s){
  const row=(await c.query("SELECT oid::text,name,pg_get_userbyid(datdba) owner,shobj_description(oid,'pg_database') comment FROM (SELECT oid,datname name,datdba FROM pg_database) d WHERE name=$1",[target.database])).rows[0];
  C.assertDisposable(row,target,packet,s.runId,s.databases[target.database]?.oid);return row;
}
async function cleanupPreflight(c,targets,packet,s,hbaHash){
  need(!s.hba||s.hba.rolledBack===true,'ROLLBACK_HBA_BEFORE_DATABASE_CLEANUP');
  need(hbaHash===H.BEFORE_SHA256,'CLEANUP_REQUIRES_LIVE_HBA_BASELINE');
  for(const t of targets){
    await guardedTarget(c,t,packet,s);
    need((await c.query('SELECT count(*)::int n FROM pg_stat_activity WHERE datname=$1',[t.database])).rows[0].n===0,'DISPOSABLE_DATABASE_HAS_ACTIVE_CONNECTIONS');
  }
  return {verified:targets.length,mutated:false};
}
async function emptyDatabase(o,t){
  const c=await ownerConnection(o,t.database);
  try{
    await c.query('BEGIN READ ONLY');await c.query('SET LOCAL ROLE '+ident(t.owner));
    const n=(await c.query("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname NOT IN ('pg_catalog','information_schema') AND s.nspname NOT LIKE 'pg_toast%' AND s.nspname NOT LIKE 'pg_temp%' AND c.relkind IN ('r','p','S','v','m','f')")).rows[0].n;
    need(n===0,'RESTORE_TARGET_NOT_EMPTY');
  }finally{await c.query('ROLLBACK').catch(()=>{});await c.end();}
}
function restoreArchive(o,t,file){
  const u=C.parseCredential(process.env.HOWDI_W5_OWNER_URL,{source:true});const env=restoreEnvironment(u,process.env);
  // Restore as the approved administration actor. Preserve archive OWNER/ACL commands:
  // pgcrypto extension-function ACLs belong to that actor, not the NOLOGIN app-schema owner.
  try{cp.execFileSync(path.join(config.postgresBin,'pg_restore.exe'),['--host='+config.host,'--port='+config.port,'--username='+config.operator,'--dbname='+t.database,'--single-transaction','--exit-on-error','--no-password',path.join(path.resolve(o.archives),file)],{env,stdio:['ignore','pipe','pipe'],timeout:120000,maxBuffer:4*1024*1024});}
  catch(_){C.fail('RESTORE_FAILED_TARGET_RETAINED_FOR_REVIEW');}finally{env.PGPASSWORD=null;}
}
function restoreEnvironment(u,parent){
  // libpq must not inherit service files, options, hostaddr or unrelated secrets.
  const env=Object.fromEntries(Object.entries(parent).filter(([k])=>!/^PG|DATABASE_URL|HOWDI_W5_|HOWDI_.*DATABASE_URL/i.test(k)));
  env.PGPASSWORD=decodeURIComponent(u.password);
  for(const [key,name] of Object.entries({sslmode:'PGSSLMODE',sslrootcert:'PGSSLROOTCERT',sslcert:'PGSSLCERT',sslkey:'PGSSLKEY'}))if(u.searchParams.has(key))env[name]=u.searchParams.get(key);
  return env;
}
async function verifyRestored(o,t){
  const c=await ownerConnection(o,t.database);try{
    await c.query('BEGIN READ ONLY');await c.query('SET LOCAL ROLE '+ident(t.owner));
    const data=[];
    for(const table of privateTables){const exists=(await c.query('SELECT to_regclass($1) name',['public.'+table])).rows[0].name;if(exists){const n=(await c.query('SELECT count(*)::int n FROM public.'+ident(table))).rows[0].n;need(n===0,'NONEMPTY_PRIVATE_OR_AUTH_BASELINE');data.push({table,rows:0});}}
    const foreignOwners=(await c.query("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','howdi_org') AND c.relkind IN ('r','p','S') AND pg_get_userbyid(c.relowner)<>$1",[t.owner])).rows[0].n;need(foreignOwners===0,'RESTORED_OBJECT_OWNER_MISMATCH');
    if(t===config.targets.organisation){
      const forced=(await c.query("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='howdi_org' AND c.relname IN ('howdi_org_tenants','howdi_org_memberships','howdi_org_audit_events') AND c.relrowsecurity AND c.relforcerowsecurity")).rows[0].n;need(forced===3,'ORG_FORCE_RLS_MISSING');
      const caps=(await c.query('SELECT count(*)::int n FROM howdi_org.howdi_org_capabilities')).rows[0].n;need(caps>0,'ORG_REFERENCE_CATALOGUE_EMPTY');
      // Owner cannot inspect tenant rows under FORCE RLS by bypassing it: the runtime acceptance phase must verify scopes.
    }
    return {privateTables:data,foreignOwners:0,organisationRls:t===config.targets.organisation?'FORCE RLS present; tenant acceptance still pending':null};
  }finally{await c.query('ROLLBACK').catch(()=>{});await c.end();}
}
async function runtimeProbe(o,kind){
  const t=config.targets[kind];const value=process.env[kind==='customer'?'HOWDI_W5_CUSTOMER_URL':'HOWDI_W5_ORG_URL'];
  const u=C.parseCredential(value,{source:true,runtime:kind});u.pathname='/'+t.database;
  const c=new (driver(o).Client)({connectionString:u.toString(),connectionTimeoutMillis:5000});try{
    await c.connect();await c.query('BEGIN READ ONLY');const i=(await c.query('SELECT current_database() db,session_user,current_user')).rows[0];need(i.db===t.database&&i.session_user===t.runtime&&i.current_user===t.runtime,'RUNTIME_TARGET_OR_IDENTITY_MISMATCH');
    const r=(await c.query("SELECT rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user")).rows[0];need(r&&Object.values(r).every(v=>v===false),'RUNTIME_PRIVILEGES_UNSAFE');
    const schema=kind==='customer'?'public':'howdi_org';const rights=(await c.query("SELECT has_database_privilege(current_user,current_database(),'CONNECT') connect,has_schema_privilege(current_user,$1,'USAGE') usage,has_schema_privilege(current_user,$1,'CREATE') AS \"create\"",[schema])).rows[0];need(rights.connect&&rights.usage&&!rights.create,'RUNTIME_SCHEMA_RIGHTS_MISMATCH');
    await c.query('ROLLBACK');return {kind,database:t.database,runtime:t.runtime,status:'READ_ONLY_CONNECT_PASS',transaction:'ROLLBACK'};
  }finally{await c.query('ROLLBACK').catch(()=>{});await c.end().catch(()=>{});}
}
function writeHbaPreservingFile(next,expected){
  need(!fs.lstatSync(config.hbaFile).isSymbolicLink(),'HBA_LINK_FORBIDDEN');
  const fd=fs.openSync(config.hbaFile,'r+');try{
    need(sha(fs.readFileSync(fd))===expected,'HBA_CONCURRENT_DRIFT');
    fs.writeSync(fd,next,0,next.length,0);fs.ftruncateSync(fd,next.length);fs.fsyncSync(fd);
  }finally{fs.closeSync(fd);}
  need(sha(fs.readFileSync(config.hbaFile))===sha(next),'HBA_WRITE_VERIFY_FAILED');
}
async function run(o){
  const packet=C.verifyPacket();appSource(o.repo);
  if(o.operation!=='preflight'&&!o.execute)return {status:'PLAN_ONLY',operation:o.operation,packetSha256:packet.packetSha256,targets:Object.values(config.targets).map(t=>({database:t.database,owner:t.owner,runtime:t.runtime})),hbaRules:H.ADDED_RULES,mutated:false};
  if(o.operation!=='preflight'){
    need(o.approval&&fs.existsSync(o.approval),'INDIVIDUAL_FOUNDER_APPROVAL_REQUIRED');
    const approval=C.requireApproval(o.operation,o.execute,JSON.parse(fs.readFileSync(o.approval,'utf8')),packet);
    need(o.run_id===approval.runId,'APPROVAL_RUN_ID_MISMATCH');
  }
  // Source-only patch operations never obtain a database connection.
  if(['apply-referral','rollback-referral'].includes(o.operation)){
    const R=require('./referral.cjs');const file=path.join(o.repo,'backend/preview-referrals.cjs');const patch=fs.readFileSync(path.join(__dirname,'preview-referrals-wave5.proposed.patch'));
    const branch=cp.execFileSync('git',['-C',o.repo,'branch','--show-current'],{encoding:'utf8'}).trim();need(branch.startsWith('codex/wave5-'),'ISOLATED_SOURCE_BRANCH_REQUIRED');
    const current=fs.readFileSync(file);const value=(o.operation==='apply-referral'?R.planReferral(current,patch):R.reverseReferral(current,patch)).after;
    need(sha(fs.readFileSync(file))===sha(current),'SOURCE_CONCURRENT_DRIFT');fs.writeFileSync(file,value);return {status:'APPLIED_LOCAL_ONLY',operation:o.operation,canonicalMerged:false,deployed:false};
  }
  archivePlan(o);const c=await ownerConnection(o);
  try{
    const preflight=await sourceIdentity(c);
    if(o.operation==='preflight')return {status:'READ_ONLY_PREFLIGHT_PASS',packetSha256:packet.packetSha256,preflight,organisationSource:await organisationSource(o),archives:archivePlan(o),databasesAbsent:Object.values(config.targets).every(t=>!preflight.databases.some(r=>r.name===t.database)),mutated:false,applicationAcceptance:'NOT_EXECUTED'};
    need((await c.query('SELECT pg_try_advisory_lock(190041,5) locked')).rows[0].locked===true,'ANOTHER_PACKET_OPERATOR_ACTIVE');
    try{
      if(o.operation==='create-databases'){
        need(o.state&&o.run_id,'STATE_AND_RUN_ID_REQUIRED');const file=path.join(path.resolve(o.state),'state.json');need(!fs.existsSync(file),'STATE_ALREADY_EXISTS');
        const s={packetSha256:packet.packetSha256,clusterIdentifier:config.clusterIdentifier,runId:o.run_id,databases:{},authorizations:[{operation:o.operation,reference:JSON.parse(fs.readFileSync(o.approval,'utf8')).reference}]};C.marker(packet,s.runId);
        need(Object.values(config.targets).every(t=>!preflight.databases.some(x=>x.name===t.database)),'DISPOSABLE_DATABASE_ALREADY_EXISTS');C.writeJsonNew(file,s);
        for(const t of Object.values(config.targets)){
          await c.query('CREATE DATABASE '+ident(t.database)+' OWNER '+ident(t.owner)+' TEMPLATE template0 ENCODING '+literal('UTF8'));
          // Journal identity immediately; later failures must not cause blind drop/recreate.
          const row=(await c.query('SELECT oid::text FROM pg_database WHERE datname=$1',[t.database])).rows[0];s.databases[t.database]={oid:row.oid,restored:false,markerApplied:false};saveState(file,s);
          await c.query('COMMENT ON DATABASE '+ident(t.database)+' IS '+literal(C.marker(packet,s.runId)));s.databases[t.database].markerApplied=true;saveState(file,s);
          await c.query('REVOKE CONNECT,TEMPORARY ON DATABASE '+ident(t.database)+' FROM PUBLIC');await c.query('GRANT CONNECT ON DATABASE '+ident(t.database)+' TO '+ident(t.runtime));
        }
        return {status:'CREATED',databases:Object.keys(s.databases),runId:s.runId};
      }
      const {file,state:s}=loadState(o,packet);
      if(['restore-customer','restore-organisation'].includes(o.operation)){
        const kind=o.operation==='restore-customer'?'customer':'organisation';const t=config.targets[kind];await guardedTarget(c,t,packet,s);need(!s.databases[t.database].restored,'TARGET_ALREADY_RESTORED');await emptyDatabase(o,t);
        restoreArchive(o,t,t.archive);s.databases[t.database].schemaRestored=true;saveState(file,s);
        if(t.referenceArchive)restoreArchive(o,t,t.referenceArchive);
        const verification=await verifyRestored(o,t);s.databases[t.database].restored=true;s.databases[t.database].verification=verification;saveState(file,s);return {status:'RESTORED',database:t.database,verification};
      }
      if(o.operation==='apply-hba'){
        for(const t of Object.values(config.targets)){await guardedTarget(c,t,packet,s);need(s.databases[t.database].restored,'DATABASE_RESTORE_NOT_VERIFIED');}
        const p=H.planHba(fs.readFileSync(config.hbaFile));const backup=path.join(path.resolve(o.state),'hba.before');need(!fs.existsSync(backup),'HBA_BACKUP_ALREADY_EXISTS');fs.writeFileSync(backup,p.before,{flag:'wx',mode:0o600});
        // Persist rollback material before touching the live file. A crash must not erase the recovery path.
        s.hba={beforeHash:p.beforeHash,afterHash:p.afterHash,backup,status:'PREPARED'};saveState(file,s);
        writeHbaPreservingFile(p.after,p.beforeHash);s.hba.status='WRITTEN';saveState(file,s);
        need((await c.query('SELECT pg_reload_conf() accepted')).rows[0].accepted,'HBA_CONFIGURATION_LOAD_REJECTED');
        need((await c.query('SELECT count(*)::int n FROM pg_hba_file_rules WHERE error IS NOT NULL')).rows[0].n===0,'HBA_POST_APPLY_PARSE_ERROR');
        const probes=[];for(const kind of Object.keys(config.targets))probes.push(await runtimeProbe(o,kind));
        return {status:'HBA_APPLIED',probes,serviceRestarted:false};
      }
      if(o.operation==='rollback-hba'){
        need(s.hba&&s.hba.beforeHash===H.BEFORE_SHA256&&s.hba.afterHash===H.AFTER_SHA256,'HBA_ROLLBACK_EVIDENCE_MISSING');
        const original=H.rollbackHba(fs.readFileSync(config.hbaFile),fs.readFileSync(s.hba.backup));writeHbaPreservingFile(original,s.hba.afterHash);
        need((await c.query('SELECT pg_reload_conf() accepted')).rows[0].accepted,'HBA_ROLLBACK_LOAD_REJECTED');s.hba.rolledBack=true;saveState(file,s);return {status:'HBA_ROLLED_BACK',beforeRestoredSha256:sha(original),serviceRestarted:false};
      }
      if(o.operation==='cleanup-databases'){
        const targets=Object.values(config.targets).filter(t=>s.databases[t.database]&&!s.databases[t.database].dropped);
        // Verify all targets before dropping any of them. Never FORCE or terminate another process/session.
        await cleanupPreflight(c,targets,packet,s,sha(fs.readFileSync(config.hbaFile)));
        for(const t of targets){await c.query('DROP DATABASE '+ident(t.database));s.databases[t.database].dropped=true;saveState(file,s);}
        return {status:'CLEANED',dropped:targets.map(t=>t.database),existingPreviewTouched:false};
      }
      C.fail('OPERATION_NOT_IMPLEMENTED');
    }finally{await c.query('SELECT pg_advisory_unlock(190041,5)').catch(()=>{});}
  }finally{await c.end();}
}
if(require.main===module){
  let o;Promise.resolve().then(()=>{o=options(process.argv.slice(2));return run(o);}).then(result=>{
    if(o.report){fs.mkdirSync(path.dirname(path.resolve(o.report)),{recursive:true});fs.writeFileSync(o.report,JSON.stringify(result,null,2)+'\n',{mode:0o600});}
    console.log(JSON.stringify(result,null,2));
  }).catch(e=>{console.error(JSON.stringify({status:'BLOCKED',operation:o?.operation||null,code:/^[A-Z0-9_]{3,90}$/.test(e.code||'')?e.code:'OPERATOR_COMMAND_FAILED',sqlstate:/^[0-9A-Z]{5}$/.test(e.code||'')?e.code:null}));process.exitCode=1;});
}
module.exports={options,archivePlan,sourceIdentity,guardedTarget,cleanupPreflight,restoreEnvironment,run};
