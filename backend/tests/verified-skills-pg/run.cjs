#!/usr/bin/env node
// X20 verified skills (GET /api/v8/me/skills/verified) + legacy sharing / Connect skill-passport security regressions, real PostgreSQL.
//   VSK_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/verified-skills-pg/run.cjs
const {Pool}=require('pg');const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.VSK_PG_URL;if(!base0){console.error('VSK_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_vsk_${process.pid}_preview`;await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'vsk',HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-300));
  const call=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined||m==='GET'?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x,headers:r.headers};};
  let n=0;const mk=async(name,handle)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,identity_uuid) VALUES($1,$2,$3,'x',$4,$5,gen_random_uuid()) RETURNING id`,[name,'vk'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2)`,[u.id,handle]);return {id:Number(u.id),tok,name,handle};};
  // fill a row with defaults for any NOT NULL column without a default (so the test needn't know every column)
  const fill=async(table,vals)=>{const cols=(await pool.query(`SELECT column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_name=$1`,[table])).rows;const o={...vals};
    for(const c of cols){if(o[c.column_name]!==undefined||c.is_nullable==='YES'||c.column_default)continue;o[c.column_name]=/int|numeric/.test(c.data_type)?1:c.data_type==='boolean'?false:c.data_type==='uuid'?crypto.randomUUID():c.data_type.includes('timestamp')?new Date():c.data_type==='jsonb'?'{}':'x';}
    const k=Object.keys(o);return (await pool.query(`INSERT INTO ${table}(${k.join(',')}) VALUES(${k.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,k.map((x)=>o[x]))).rows[0];};
  try{
    const A=await mk('Asha Learner','asha_l'),B=await mk('Bala Other','bala_o'),E=await mk('Esha Empty','esha_e'),T=await mk('Tara Teacher','tara_t');
    const course=async(title,active=true)=>(await pool.query(`INSERT INTO learning_courses(title,description,category,level,duration_minutes,is_active,publish_status) VALUES($1,'d','Cooking','beginner',30,$2,'PUBLISHED') RETURNING id`,[title,active])).rows[0].id;
    const cert=async(uid,cid,code,status='ACTIVE',revokedAt=null)=>pool.query(`INSERT INTO user_learning_certificates(user_id,course_id,certificate_code,status,revoked_at,issued_by) VALUES($1,$2,$3,$4,$5,'HOWDI Learn & Earn')`,[uid,cid,code,status,revokedAt]);
    const c1=await course('Crochet basics'),c2=await course('Tailoring 101'),c3=await course('Retired course',false),c4=await course('Cooking safety'),c5=await course('Wiring'),c6=await course('Painting'),c7=await course('Baking');
    const teacher=await fill('learning_teacher_profiles',{user_id:T.id});
    const ev=async(uid,cid,type,status,by,label=null,level=null,score=88)=>pool.query(`INSERT INTO learning_skill_passport_evidence(user_id,course_id,evidence_type,evidence_ref,title,skill_label,skill_level,score,verification_status,verified_by) VALUES($1,$2,$3,gen_random_uuid(),'t',$4,$5,$6,$7,$8)`,[uid,cid,type,label,level,score,status,by]);
    await cert(A.id,c1,'HOWDI-AAAA1111');await cert(A.id,c3,'HOWDI-AAAA2222');await cert(A.id,c4,'HOWDI-AAAA3333','REVOKED',new Date());await cert(A.id,c6,'HOWDI-AAAA4444','ACTIVE',new Date());await cert(B.id,c2,'HOWDI-BBBB1111');
    await ev(A.id,c2,'PROJECT','VERIFIED',teacher.id,'Project evidence','PROFICIENT');           // generic label -> course title
    await ev(A.id,c5,'PRACTICE','VERIFIED',teacher.id,'Practice evidence');await ev(A.id,c5,'PRACTICE','VERIFIED',teacher.id,'Practice evidence'); // two reviews, one entry
    await ev(A.id,c7,'PROJECT','VERIFIED',teacher.id,'Wire a plug','PRACTICING');                // real label -> label
    await ev(A.id,c4,'PROJECT','REVOKED',teacher.id,'Project evidence');                         // revoked
    await ev(A.id,c6,'PROJECT','VERIFIED',null,'Project evidence');                               // no authoritative approval
    await ev(B.id,c5,'PROJECT','VERIFIED',teacher.id,'Project evidence');
    // a Connect self-added skill with peer validations and the SAME name as a course must never appear as verified
    const cs=(await pool.query(`INSERT INTO howdi_connect_skill_passport(user_id,skill_name,skill_level,evidence_text) VALUES($1,'Cooking safety','EXPERT','trust me') RETURNING id`,[A.id])).rows[0];
    await pool.query(`INSERT INTO howdi_connect_skill_validations(passport_skill_id,validator_user_id) VALUES($1,$2)`,[cs.id,B.id]).catch(()=>{});
    // ---- authorization
    let r=await call('GET','/api/v8/me/skills/verified');t('anonymous -> 401',r.status===401,r.text);
    r=await call('GET','/api/v8/me/skills/verified','bogus-token');t('bad token -> 401',r.status===401);
    r=await call('POST','/api/v8/me/skills/verified',A.tok,{});t('writes are not offered (POST is not a route)',r.status>=400&&r.status!==500,r.status);
    r=await call('GET','/api/v8/me/skills/verified',E.tok);t('a person with no records gets an empty list, not samples',r.status===200&&Array.isArray(r.json.verified)&&r.json.verified.length===0,r.text);
    // ---- content
    r=await call('GET','/api/v8/me/skills/verified',A.tok);const v=r.json.verified||[];const names=v.map((x)=>x.skill);
    t('200, no-store',r.status===200&&r.headers.get('cache-control')==='no-store');
    t('active certificates appear as verified credentials (incl. a retired course; not revoked ones)',v.filter((x)=>x.kind==='credential').map((x)=>x.skill).sort().join()==='Crochet basics,Retired course',names);
    t('revoked certificate and certificate with revoked_at are excluded',!names.includes('Cooking safety')&&!names.includes('Painting'));
    const tv=v.filter((x)=>x.kind==='teacher');
    t('teacher-verified: project with generic label uses the course title',tv.some((x)=>x.skill==='Tailoring 101'&&/Project reviewed/.test(x.basis)&&x.level==='PROFICIENT'),tv);
    t('teacher-verified: a real evidence label is used as the name',tv.some((x)=>x.skill==='Wire a plug'));
    t('two reviews of the same practice are one entry with a count',tv.filter((x)=>x.skill==='Wiring').length===1&&tv.find((x)=>x.skill==='Wiring').count===2);
    t('revoked evidence and evidence without a teacher approval are excluded',!tv.some((x)=>x.skill==='Cooking safety'||x.skill==='Painting'));
    t('a certificate does not verify other skills (no inferred entries)',v.length===5,v.map((x)=>x.kind+':'+x.skill));
    t('self-added Connect skill with peer validations and an identical name is NOT verified',!v.some((x)=>x.kind==='credential'&&x.skill==='Cooking safety')&&!tv.some((x)=>x.skill==='Cooking safety'));
    t('other people\'s records never appear',!names.includes('Tailoring 101')||tv.some((x)=>x.skill==='Tailoring 101')&&!v.some((x)=>x.kind==='credential'&&x.skill==='Tailoring 101'));
    t('payload is minimal: no ids, certificate numbers, scores, uuids or expiry claims',!/HOWDI-[A-Z]{4}\d{4}|score|"id"|user_id|course_id|[0-9a-f]{8}-[0-9a-f]{4}-|expir/i.test(r.text)&&Object.keys(v[0]).every((k)=>['skill','kind','basis','issued_by','verified_at','level','count'].includes(k)),r.text.slice(0,300));
    r=await call('GET','/api/v8/me/skills/verified',B.tok);t('another person sees only their own (one teacher-verified practice... and a Tailoring credential)',r.json.verified.length===2&&r.json.verified.some((x)=>x.kind==='credential'&&x.skill==='Tailoring 101')&&r.json.verified.some((x)=>x.kind==='teacher'&&x.skill==='Wiring'),r.text);
    r=await call('GET','/api/v8/me/skills/verified?user_id='+A.id+'&userId='+A.id,B.tok);t('user id in the query is ignored',r.json.verified.length===2);
    // revocation takes effect immediately
    await pool.query(`UPDATE user_learning_certificates SET status='REVOKED',revoked_at=NOW() WHERE certificate_code='HOWDI-AAAA1111'`);await pool.query(`UPDATE learning_skill_passport_evidence SET verification_status='REVOKED' WHERE user_id=$1 AND course_id=$2`,[A.id,c2]);
    r=await call('GET','/api/v8/me/skills/verified',A.tok);t('revocation removes the credential and the teacher verification at once',!r.json.verified.some((x)=>x.skill==='Crochet basics'||x.skill==='Tailoring 101'),r.json.verified.map((x)=>x.skill));
    // ---- owner-only certificate regressions
    r=await call('GET','/api/v8/learn/certificates/HOWDI-AAAA2222');t('certificate detail: signed out -> 401, no learner data',r.status===401&&!/Asha|Retired/.test(r.text));
    r=await call('GET','/api/v8/learn/certificates/HOWDI-AAAA2222',B.tok);t('certificate detail: another learner -> 404 (same as unknown)',r.status===404&&!/Asha|Retired/.test(r.text));
    r=await call('GET','/api/v8/learn/certificates/HOWDI-AAAA2222',A.tok);t('certificate detail: owner still reads it',r.status===200);
    // ---- legacy public sharing is closed
    const tok=crypto.randomUUID();await pool.query(`INSERT INTO learning_skill_passport_profiles(user_id,visibility,headline,summary,share_token) VALUES($1,'PUBLIC','My secret headline','Private summary',$2) ON CONFLICT (user_id) DO UPDATE SET visibility='PUBLIC',share_token=$2,headline='My secret headline'`,[A.id,tok]);
    const SH='/api/learning/skill-passport/shared/';
    const unknown=await call('GET',SH+crypto.randomUUID());
    for(const [label,tk] of [['anonymous',null],['another signed-in user',B.tok],['the owner',A.tok]]){const x=await call('GET',SH+tok,tk);t(`shared token (PUBLIC passport) is refused for ${label}`,x.status===404&&!/Asha|HOWDI-|secret headline|asha_l|score|Crochet|verified_by/i.test(x.text),x.text.slice(0,200));}
    const kn=await call('GET',SH+tok);t('a real token is indistinguishable from an unknown one',kn.status===unknown.status&&kn.text===unknown.text);
    await pool.query(`UPDATE learning_skill_passport_profiles SET visibility='SHARED' WHERE user_id=$1`,[A.id]);r=await call('GET',SH+tok);t('SHARED visibility is refused too',r.status===404);
    t('the refusal is not cacheable',r.headers.get('cache-control')==='no-store');
    for(const vis of ['SHARED','PUBLIC']){const x=await call('POST','/api/learning/skill-passport/settings',A.tok,{visibility:vis,headline:'h'});t(`settings: turning sharing on (${vis}) is refused`,x.status===403&&x.json.code==='SHARING_DISABLED',x.text);}
    r=await call('POST','/api/learning/skill-passport/settings',A.tok,{visibility:'PRIVATE',headline:'h2'});t('settings: keeping it private still works',r.status===200&&r.json.profile.visibility==='PRIVATE',r.text.slice(0,200));
    r=await call('POST','/api/learning/skill-passport/settings',null,{visibility:'PRIVATE'});t('settings: signed out -> 401',r.status===401);
    r=await call('GET','/api/learning/skill-passport',A.tok);t('owner-only passport read still works',r.status===200&&r.json.status==='success');
    r=await call('GET','/api/learning/skill-passport',null);t('owner-only passport read signed out -> 401',r.status===401);
    // ---- legacy Connect skill-passport routes: the server session, never a body/query userId, decides who acts
    r=await call('POST','/api/connect/skill-passport',null,{userId:A.id,skillName:'Forged'});t('connect skill add: signed out -> 401',r.status===401);
    r=await call('POST','/api/connect/skill-passport',B.tok,{userId:A.id,user_id:A.id,skillName:'Forged by B'});
    const forged=(await pool.query(`SELECT user_id FROM howdi_connect_skill_passport WHERE skill_name='Forged by B'`)).rows;t('connect skill add: a body userId cannot write to someone else\'s passport (saved for the session user only)',forged.length===1&&Number(forged[0].user_id)===B.id,[r.status,forged]);
    const sid=(await pool.query(`SELECT id FROM howdi_connect_skill_passport WHERE user_id=$1 AND skill_name='Forged by B'`,[B.id])).rows[0].id;
    r=await call('POST','/api/connect/skill-passport/'+sid+'/validate',B.tok,{userId:E.id});t('connect validate: cannot validate your own skill, and a spoofed userId does not help',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_connect_skill_validations WHERE passport_skill_id=$1`,[sid])).rows[0].c===0,r.text.slice(0,120));
    r=await call('POST','/api/connect/skill-passport/'+sid+'/validate',A.tok,{userId:E.id});
    const vrows=(await pool.query(`SELECT validator_user_id FROM howdi_connect_skill_validations WHERE passport_skill_id=$1`,[sid])).rows;t('connect validate: the validator recorded is the session user, not the body userId',vrows.length===1&&Number(vrows[0].validator_user_id)===A.id,vrows);
    r=await call('POST','/api/connect/skill-passport/'+sid+'/validate',null,{userId:A.id});t('connect validate: signed out -> 401',r.status===401);
    r=await call('GET','/api/connect/profiles/'+A.id+'/skill-passport',null);t('connect passport read: signed out -> 401',r.status===401);
    r=await call('GET','/api/v8/me/skills/verified',A.tok);t('peer validation never produced a verified skill',!r.json.verified.some((x)=>x.skill==='Forged by B'));
    t('no unhandled errors in the server log',!/ReferenceError|TypeError|UnhandledPromise/.test(log),log.slice(-300));
  }catch(e){fail++;console.log('EXC',e&&e.stack||e);}
  srv.kill();await sleep(800);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`verified-skills-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
