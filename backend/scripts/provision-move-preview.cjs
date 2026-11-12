'use strict';
// Run through the approved local Credential Manager DBA launcher. Never pass a DSN in argv.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {Client}=require('pg');
(async()=>{
  const dsn=process.env.Q004_DSN; if(!dsn)throw new Error('Approved Q004_DSN administrative environment is required.');
  const c=new Client({connectionString:dsn});await c.connect();
  try{
    const env=(await c.query('SELECT current_database() db,current_user actor')).rows[0];
    if(!/_preview$/.test(env.db)||env.actor!=='howdi_b0_dba')throw new Error('Only the approved preview DBA may provision this schema.');
    const role=(await c.query("SELECT rolsuper,rolcreatedb,rolcreaterole,rolbypassrls FROM pg_roles WHERE rolname='howdi_b0_runtime'")).rows[0];
    if(!role||Object.values(role).some(Boolean))throw new Error('Restricted preview runtime role audit failed.');
    const backupDir=process.env.HOWDI_MOVE_BACKUP_DIR||path.resolve(__dirname,'../../../move-workflow-backup');fs.mkdirSync(backupDir,{recursive:true});
    const file=path.join(backupDir,`before-move-${new Date().toISOString().replace(/[:.]/g,'-')}.sql`);
    const u=new URL(dsn);const childEnv={...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGDATABASE:u.pathname.slice(1),PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password)};
    execFileSync(process.env.PG_DUMP_PATH||'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',['--schema-only','--no-password','--file',file],{env:childEnv,stdio:['ignore','pipe','pipe']});
    await c.query(fs.readFileSync(path.join(__dirname,'../move-preview-workflow.sql'),'utf8'));
    const audit=(await c.query("SELECT c.relname,pg_get_userbyid(c.relowner) owner,has_table_privilege('howdi_b0_runtime',c.oid,'SELECT') read,has_table_privilege('howdi_b0_runtime',c.oid,'DELETE') delete FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname LIKE 'howdi_move_preview_%' AND c.relkind='r' ORDER BY c.relname")).rows;
    console.log(JSON.stringify({provisioned:true,schema_backup:path.basename(file),objects:audit}));
  }finally{await c.end();}
})().catch(e=>{console.error(e.code?'Move preview provisioning failed ('+e.code+').':e.message);process.exitCode=1;});
