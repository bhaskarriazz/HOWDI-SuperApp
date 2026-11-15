'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const cp=require('node:child_process');
const config=require('./config.json');
const operations=new Set(['create-databases','restore-customer','restore-organisation','apply-hba','rollback-hba','cleanup-databases','apply-referral','rollback-referral']);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const fail=code=>{throw Object.assign(new Error(code),{code});};
function need(value,code){if(!value)fail(code);}
function samePath(a,b){return path.resolve(a).replaceAll('\\','/').toLowerCase()===path.resolve(b).replaceAll('\\','/').toLowerCase();}
function verifyPacket(dir=__dirname){
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  need(manifest.sourceSha===config.sourceSha,'PACKET_SOURCE_MISMATCH');
  need(sha(Buffer.from(JSON.stringify(manifest.files)))===manifest.packetSha256,'PACKET_DIGEST_MISMATCH');
  for(const f of manifest.files){
    need(!path.isAbsolute(f.path)&&!f.path.split(/[\\/]/).includes('..'),'PACKET_PATH_INVALID');
    const p=path.join(dir,f.path);need(fs.lstatSync(p).isFile()&&!fs.lstatSync(p).isSymbolicLink(),'PACKET_FILE_INVALID');
    need(sha(fs.readFileSync(p))===f.sha256,'PACKET_FILE_CHANGED');
  }
  return manifest;
}
function requireApproval(operation,execute,approval,packet){
  need(operations.has(operation),'OPERATION_UNKNOWN');
  need(execute===true,'EXECUTE_NOT_SELECTED');
  need(approval&&approval.finalAuthorization===true&&approval.approvedBy==='HOWDI Founder','INDIVIDUAL_FOUNDER_APPROVAL_REQUIRED');
  need(approval.operation===operation,'APPROVAL_OPERATION_MISMATCH');
  need(approval.packetSha256===packet.packetSha256&&approval.sourceSha===config.sourceSha,'APPROVAL_ARTIFACT_MISMATCH');
  need(approval.clusterIdentifier===config.clusterIdentifier,'APPROVAL_CLUSTER_MISMATCH');
  need(JSON.stringify(approval.databases)===JSON.stringify(Object.values(config.targets).map(t=>t.database)),'APPROVAL_DATABASE_MISMATCH');
  need(typeof approval.reference==='string'&&approval.reference.trim().length>=12,'FOUNDER_DECISION_REFERENCE_REQUIRED');
  need(approval.operatorVerifiedDecision===true,'OPERATOR_DECISION_VERIFICATION_REQUIRED');
  need(/^q004-wave5-20261115-[a-f0-9]{12}$/.test(approval.runId||''),'APPROVAL_RUN_ID_REQUIRED');
  need(Number.isFinite(Date.parse(approval.expiresAt))&&Date.parse(approval.expiresAt)>Date.now(),'APPROVAL_EXPIRED_OR_MISSING');
  return approval;
}
function checkSource(repo,{referralAfter=false}={}){
  const git=args=>cp.execFileSync('git',['-C',repo,...args],{encoding:'utf8',maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']}).trim();
  need(samePath(git(['rev-parse','--show-toplevel']),repo),'SOURCE_ROOT_MISMATCH');
  need(git(['rev-parse',config.sourceSha])===config.sourceSha,'SOURCE_BASE_UNAVAILABLE');
  need(!git(['ls-files','--others','--exclude-standard','--','apps','backend']),'UNTRACKED_APPLICATION_SOURCE');
  const changes=git(['diff','--name-only',config.sourceSha,'--','apps','backend']).split(/\r?\n/).filter(Boolean);
  need(changes.every(p=>referralAfter&&p==='backend/preview-referrals.cjs'),'APPLICATION_SOURCE_DRIFT');
  const source=fs.readFileSync(path.join(repo,'backend/preview-referrals.cjs'),'utf8').replaceAll('\r\n','\n');
  const blob=crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob '+Buffer.byteLength(source)+'\0'),Buffer.from(source)])).digest('hex');
  need(blob===(referralAfter?'71846565511aa7065ebf8a675e3fb1c7702cd03b':'5e7625f74237bcd72385a5410804cfc3e2649ab7'),'REFERRAL_SOURCE_BLOB_MISMATCH');
  return {base:config.sourceSha,applicationChanges:changes};
}
function parseCredential(value,{source=false,runtime=null}={}){
  let u;try{u=new URL(value);}catch{fail('PROTECTED_CREDENTIAL_INVALID');}
  need(['postgres:','postgresql:'].includes(u.protocol)&&u.hostname===config.host&&u.port===String(config.port),'CREDENTIAL_ENDPOINT_MISMATCH');
  const wanted=runtime?config.targets[runtime]:null;
  const db=source?(runtime==='organisation'?config.sourceOrgDatabase:config.sourceDatabase):wanted?.database;
  const role=runtime?wanted.runtime:config.operator;
  need(decodeURIComponent(u.username)===role&&u.pathname==='/'+db,'CREDENTIAL_IDENTITY_MISMATCH');
  need(u.password.length>0,'PROTECTED_CREDENTIAL_PASSWORD_REQUIRED');
  need(!u.hash&&[...u.searchParams.keys()].every(k=>['sslmode','sslrootcert','sslcert','sslkey'].includes(k)),'UNREVIEWED_CONNECTION_OPTION');
  need(new Set(u.searchParams.keys()).size===[...u.searchParams.keys()].length,'DUPLICATE_CONNECTION_OPTION');
  return u;
}
function retargetOwner(value,target){
  need(Object.values(config.targets).some(t=>t.database===target),'PERSISTENT_TARGET_FORBIDDEN');
  const u=parseCredential(value,{source:true});u.pathname='/'+target;return u.toString();
}
function validateIdentity(i,{database=config.sourceDatabase,current=config.operator}={}){
  need(i&&i.database===database&&i.session_user===config.operator&&i.current_user===current,'DATABASE_IDENTITY_MISMATCH');
  need(String(i.host).split('/')[0]===config.host&&Number(i.port)===config.port,'LIVE_ENDPOINT_MISMATCH');
  need(i.cluster===config.clusterIdentifier,'LIVE_CLUSTER_MISMATCH');
  need(i.read_only==='on','PREFLIGHT_NOT_READ_ONLY');
}
function marker(packet,runId){need(/^q004-wave5-20261115-[a-f0-9]{12}$/.test(runId),'RUN_ID_INVALID');return `${config.markerPrefix}|${packet.packetSha256}|${runId}`;}
function assertDisposable(row,target,packet,runId,recordedOid){
  need(Object.values(config.targets).some(t=>t===target),'TARGET_NOT_APPROVED');
  need(row&&row.name===target.database&&row.owner===target.owner&&row.comment===marker(packet,runId),'DISPOSABLE_MARKER_OR_OWNER_MISMATCH');
  need(recordedOid&&String(row.oid)===String(recordedOid),'DATABASE_OID_MISMATCH');
}
function writeJsonNew(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});}
module.exports={config,operations,sha,fail,need,samePath,verifyPacket,requireApproval,checkSource,parseCredential,retargetOwner,validateIdentity,marker,assertDisposable,writeJsonNew};
