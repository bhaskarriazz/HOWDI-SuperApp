import{createRequire}from'node:module';import fs from'node:fs';import path from'node:path';import crypto from'node:crypto';
import{NotRun,requireValue,checkAttestation,sha256}from'./contract.mjs';
const fail=message=>{throw Error(message);};
async function client(c,url){requireValue(url,'Main-provisioned database connection unavailable');const{Client}=createRequire(path.join(c.candidateDir,'backend/package.json'))('pg');const db=new Client({connectionString:url,connectionTimeoutMillis:5000});await db.connect();return db;}
async function readonly(c,url,fn){const db=await client(c,url);try{await db.query('BEGIN READ ONLY');await db.query("SET LOCAL statement_timeout='5s'");const name=(await db.query('SELECT current_database() n')).rows[0].n;if(name!==c.databaseName)fail('IDENTIFIED_DATABASE_MISMATCH');return await fn(db);}finally{await db.query('ROLLBACK').catch(()=>{});await db.end();}}
export async function databaseChecks({c,s,gate,assert}){
 await gate('db.runtime',()=>readonly(c,s.database?.runtimeUrl,async db=>{
  const r=(await db.query('SELECT rolsuper,rolcreatedb,rolcreaterole,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];assert(r&&!Object.values(r).some(Boolean),'RUNTIME_TOO_PRIVILEGED');
  assert((await db.query("SELECT to_regclass('public.howdi_shop_reviews') r")).rows[0].r,'SHOP_REVIEW_TABLE_ABSENT');return{identifiedDatabase:true,restrictedRuntime:true,shopReviewTablePresent:true};
 }));
 await gate('db.ledger',()=>readonly(c,s.database?.ledgerReaderUrl,async db=>{
  // Exact canonical ledger from backend/scripts/migrate.cjs. Never call that runner or infer from file names.
  const applied=(await db.query('SELECT version,name,checksum FROM howdi_org.howdi_org_schema_migrations ORDER BY version')).rows;
  assert(!applied.some(x=>String(x.version).padStart(4,'0')==='0036'),'0036_APPLIED');
  const review=requireValue(s.database?.reviewMigrationVersion,'Main canonical review allocation/ledger identity not provided');
  assert(/^\d{4}$/.test(review)&&review!=='0036'&&applied.some(x=>x.version===review),'REVIEW_NOT_IN_CANONICAL_LEDGER');
  const source=requireValue(s.database?.reviewMigrationSource,'Exact canonical review migration source not identified');
  const up=path.resolve(c.candidateDir,source);assert(up.startsWith(path.resolve(c.candidateDir)+path.sep)&&up.endsWith('.up.sql'),'MIGRATION_SOURCE_SCOPE');
  const down=up.replace(/\.up\.sql$/,'.down.sql');requireValue(fs.existsSync(up)&&fs.existsSync(down),'Canonical source up/down pair unavailable');
  const sql=fs.readFileSync(up,'utf8');assert(sql.includes('howdi_shop_reviews'),'UNRELATED_MIGRATION_ALLOCATION');
  const expected=crypto.createHash('sha256').update(sql).update('\0').update(fs.readFileSync(down,'utf8')).digest('hex');
  assert(applied.find(x=>x.version===review).checksum===expected,'CANONICAL_CHECKSUM_MISMATCH');return{migration0036Applied:false,reviewAllocationPresent:true,ledgerHash:sha256(JSON.stringify(applied))};
 }));
 await gate('db.no0036.execution',()=>{const receipt=checkAttestation(s.releaseReceipt,c);assert(receipt.databaseName===c.databaseName,'RECEIPT_DATABASE_MISMATCH');return{evidence:'Main bounded execution receipt, not an inference from ledger absence',...receipt};});
}
export async function rollbackCheck({c,s,request,actor,assert}){
 requireValue(c.allowLocalFaultInjection===true&&c.allowSyntheticApiWrites===true,'Rollback fault gate requires separately identified disposable local fixture');
 requireValue(actor?.synthetic===true&&actor?.bearer,'Approved synthetic teacher session missing');
 checkAttestation(s.releaseReceipt,c);requireValue(s.releaseReceipt.disposableDatabase===true&&s.releaseReceipt.faultInjectionAuthorized===true,'Main disposable-fixture/fault-injection authorization unavailable');
 const api=new URL(c.apiOrigin),url=new URL(requireValue(s.database?.ownerUrl,'Disposable fixture owner connection missing'));
 assert(['127.0.0.1','localhost'].includes(api.hostname)&&['127.0.0.1','localhost','[::1]'].includes(url.hostname),'NEVER_FAULT_INJECT_HOSTED_DATABASE');
 assert(url.pathname==='/' + c.databaseName&&c.databaseName.endsWith('_preview'),'DISPOSABLE_DATABASE_MISMATCH');
 const f=requireValue(s.learn?.practice,'Fresh synthetic submitted practice fixture missing');assert(/^WRK-[A-F0-9]{12}$/.test(f.ref),'INVALID_PUBLIC_PRACTICE_REF');requireValue(f.internalId,'Private fixture mapping missing');
 const tag='cw2_pm_'+crypto.randomBytes(6).toString('hex'),db=await client(c,url.href);let installed=false;
 const snapshot=async()=>({submission:(await db.query('SELECT status,score,teacher_feedback FROM learning_practice_submissions WHERE id=$1',[f.internalId])).rows,evidence:(await db.query("SELECT verification_status,score FROM learning_skill_passport_evidence WHERE evidence_type='PRACTICE' AND evidence_ref=$1 ORDER BY id",[f.internalId])).rows});
 try{
  assert((await db.query('SELECT current_database() n')).rows[0].n===c.databaseName,'DATABASE_MISMATCH');const before=await snapshot();assert(before.submission.length===1&&before.submission[0].status==='SUBMITTED','FRESH_SUBMISSION_REQUIRED');
  await db.query(`CREATE FUNCTION public.${tag}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.subject_ref='${f.ref}' AND NEW.action='work.approved' THEN RAISE EXCEPTION 'CW2_POST_MERGE_AUDIT_FAULT'; END IF; RETURN NEW; END $$`);
  installed=true;await db.query(`CREATE TRIGGER ${tag} BEFORE INSERT ON learning_v8_teach_events FOR EACH ROW EXECUTE FUNCTION public.${tag}()`);
  const r=await request(actor,'POST','/api/v8/learn/teach/work/review',{ref:f.ref,decision:'APPROVED',score:0,feedback:'Synthetic post-merge rollback verification'});
  assert(r.status===500,'FAULT_DID_NOT_REFUSE');assert(JSON.stringify(before)===JSON.stringify(await snapshot()),'APPROVAL_OR_PASSPORT_COMMITTED_ON_AUDIT_FAILURE');
  return{httpStatus:500,submissionAndPassportUnchanged:true};
 }finally{
  try{if(installed){await db.query(`DROP TRIGGER IF EXISTS ${tag} ON learning_v8_teach_events`);await db.query(`DROP FUNCTION IF EXISTS public.${tag}()`);}}finally{await db.end();}
 }
}

export async function verifyReviewStored(c,s,code){
 if(!/^REV-[A-F0-9]{24}$/.test(code))throw Error('Unexpected public review code');
 return readonly(c,s.database?.runtimeUrl,async db=>{
  const review=(await db.query('SELECT status FROM howdi_shop_reviews WHERE code=$1',[code])).rows;
  const events=(await db.query('SELECT actor_kind,action FROM howdi_shop_review_events WHERE review_code=$1 ORDER BY id',[code])).rows;
  if(review.length!==1||review[0].status!=='APPROVED'||events.length!==2||events[0].action!=='SUBMITTED'||events[1].action!=='APPROVED'||events[1].actor_kind!=='STAFF')throw Object.assign(Error('Persistent review/audit mismatch'),{code:'REVIEW_DB_READBACK_MISMATCH'});
  return{reviewRows:1,auditRows:2};
 });
}
