#!/usr/bin/env node
// Default is a network/DB-free plan. No legacy suite, schema runner, deployment or fixture bootstrap is invoked.
import fs from 'node:fs';import path from 'node:path';import {execFileSync}from'node:child_process';import crypto from'node:crypto';
import{PACKAGES,GATES,NotRun,requireValue,validate,loadPrivate,checkAttestation,createHttp,sha256,SOURCE_REFS,combineReports,assertPublicIdentity}from'./contract.mjs';
const args=process.argv.slice(2),execute=args.includes('--execute'),file=args.find(x=>x.endsWith('.json'));
const outArg=args.indexOf('--out'),out=outArg<0?null:path.resolve(args[outArg+1]);
if(out){
 if(!path.isAbsolute(args[outArg+1])||path.extname(out)!=='.json'||fs.existsSync(out))throw Error('Use a new absolute JSON evidence path outside all checkouts');
 let parent=path.dirname(out);while(!fs.existsSync(parent))parent=path.dirname(parent);
 try{const inside=execFileSync('git',['rev-parse','--is-inside-work-tree'],{cwd:parent,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();if(inside==='true')throw Object.assign(new Error('Evidence must stay outside source checkouts'),{code:'OUTPUT_IN_CHECKOUT'});}catch(e){if(e.code==='OUTPUT_IN_CHECKOUT')throw e;}
}
if(args.includes('--combine')){
 const inputs=args.filter((x,i)=>x.endsWith('.json')&&i!==outArg+1).map(x=>JSON.parse(fs.readFileSync(x,'utf8')));const combined=combineReports(inputs);
 if(out){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(combined,null,2)+'\n');}console.log(JSON.stringify(combined,null,2));process.exit(combined.verdict==='PASS'?0:combined.verdict==='FAIL'?1:2);
}
let profile=null;
const rows=[];const result=(id,status,detail={})=>{if(rows.some(r=>r.id===id))throw Error('Duplicate gate result');rows.push({id,status,sourceRefs:SOURCE_REFS[id]||[],...detail});};
const assert=(v,code,details)=>{if(!v)throw Object.assign(new Error('Check failed'),{code,details});};
async function gate(id,fn){try{result(id,'PASS',await fn()||{});}catch(e){result(id,e instanceof NotRun?'NOT RUN':'FAIL',{reason:e instanceof NotRun?e.message:'Check failed',finding:e instanceof NotRun?undefined:e.code||e.name,details:e.details});}}
let candidateSha=null;
try {
if(!execute){for(const id of GATES)result(id,'NOT RUN',{reason:'STAGED ONLY — no candidate/runtime execution requested'});}
else{
 const c=validate(JSON.parse(fs.readFileSync(requireValue(file,'Candidate config required'),'utf8')));candidateSha=c.candidateSha;profile=new URL(c.apiOrigin).hostname==='beta.howdi.in'?'hosted':'local';
 const repo=fs.realpathSync(c.candidateDir);let current;
 await gate('candidate.identity',()=>{
  current=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();assert(current===c.candidateSha,'SHA_MISMATCH');
  assert(!execFileSync('git',['status','--porcelain'],{cwd:repo,encoding:'utf8'}).trim(),'DIRTY_CANDIDATE');
  const provenance={};for(const[k,v]of Object.entries(PACKAGES)){try{execFileSync('git',['merge-base','--is-ancestor',v,current],{cwd:repo,stdio:'ignore'});provenance[k]='ancestor';}catch{provenance[k]='content reconciliation required';}}
  return{candidateSha:current,packages:PACKAGES,provenance};
 });
 // Stop before any credential read or network activity if the candidate identity is wrong.
 if(rows[0].status==='PASS'){
  const s=loadPrivate(process.env.CW2_POST_MERGE_PRIVATE,repo),request=createHttp(c,s),a=s.accounts?.A,b=s.accounts?.B;
  const actor=u=>requireValue(u?.bearer&&u.synthetic===true&&u.publicUsername&&u,'Two actual authenticated synthetic account fixtures required');
  const allowed=()=>{requireValue(c.allowSyntheticApiWrites===true,'Synthetic API write fixture not enabled');checkAttestation(s.releaseReceipt,c);};
  await gate('shop.search',async()=>{requireValue(s.shop?.query&&s.shop?.productId,'Published synthetic catalogue fixture missing');const r=await request(null,'GET','/api/shop/products?q='+encodeURIComponent(s.shop.query));assert(r.status>=200&&r.status<300&&Array.isArray(r.json?.products),'SEARCH_NOT_2XX_DATA');assertPublicIdentity(r.json);assert(r.json.products.some(p=>String(p.id)===String(s.shop.productId)),'EXPECTED_PRODUCT_MISSING');return{httpStatus:r.status,expectedProductFound:true};});
  await gate('shop.rbac.persistence',async()=>{
   allowed();actor(a);actor(b);assert(a.publicUsername!==b.publicUsername&&a.bearer!==b.bearer,'ACCOUNTS_NOT_DISTINCT');const staff=s.staff;requireValue(staff?.global?.synthetic===true&&staff.org?.synthetic===true&&staff.noMfa?.synthetic===true&&staff?.global?.staffToken&&staff.org?.staffToken&&staff.noMfa?.staffToken,'Global/org/no-MFA individual staff fixtures missing');
   requireValue(s.shop?.deliveredItemA,'Owned delivered synthetic order-item fixture missing');
   const body={order_item_id:s.shop.deliveredItemA,rating:5,text:'CW2 post-merge synthetic verification',idempotency_key:crypto.randomUUID()};
   assert((await request(b,'POST','/api/shop/reviews',body)).status===404,'CROSS_ACCOUNT_REVIEW');
   const r=await request(a,'POST','/api/shop/reviews',body);assert(r.status===200&&r.json?.review?.status==='PENDING','REVIEW_NOT_PERSISTED');assertPublicIdentity(r.json);const code=r.json.review.code;
   const replay=await request(a,'POST','/api/shop/reviews',body);assert(replay.status===200&&replay.json?.replay===true&&replay.json.review.code===code,'REPLAY_MISMATCH');
   assert((await request(a,'POST','/api/shop/reviews',{...body,rating:4})).status===409,'IDEMPOTENCY_CONFLICT_MISSING');
   const mine=await request(a,'GET','/api/shop/reviews/mine'),other=await request(b,'GET','/api/shop/reviews/mine');assert(mine.status===200&&mine.json.reviews.some(x=>x.code===code),'OWNER_READBACK');assert(other.status===200&&!other.json.reviews.some(x=>x.code===code),'OTHER_ACCOUNT_READBACK');
   const q='/api/admin/shop/reviews';assert((await request(a,'GET',q)).status===401,'CUSTOMER_REACHED_ADMIN');assert((await request(staff.noMfa,'GET',q)).status===401,'MFA_NOT_ENFORCED');assert((await request(staff.org,'GET',q)).status===403,'ORG_GRANT_REACHED_PLATFORM');
   const queue=await request(staff.global,'GET',q);assert(queue.status===200&&queue.json.reviews.some(x=>x.code===code),'GLOBAL_QUEUE_UNAVAILABLE');
   const decision=await request(staff.global,'POST',`${q}/${code}/decision`,{status:'APPROVED',note:'Synthetic post-merge test only'});assert(decision.status===200,'GLOBAL_DECISION_FAILED');
   const{verifyReviewStored}=await import('./database.mjs');const stored=await verifyReviewStored(c,s,code);
   return{...stored,reviewCode:code,ownerReadback:true,crossAccountStatus:404,noMfaStatus:401,orgStatus:403,globalStatus:200};
  });
  await gate('learn.education.api',async()=>{
   actor(a);actor(b);const teacher=await request(a,'GET','/api/v8/learn/teach');assert(teacher.status===200&&Array.isArray(teacher.json?.items),'TEACHER_WORKSPACE_UNAVAILABLE');
   const spaces=requireValue(s.education,'Education fixture membership selectors missing');requireValue(spaces.schoolA&&spaces.institutionB,'School/Institution memberships missing');
   async function readSpace(user,space,route){const headers={...(s.accessHeadersByOrigin?.[c.apiOrigin]||{}),authorization:'Bearer '+user.bearer,'X-HOWDI-Space':space};const r=await fetch(new URL(route,c.apiOrigin),{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});const j=await r.json().catch(()=>null);return{status:r.status,json:j};}
   const school=await readSpace(a,spaces.schoolA,'/api/v8/school/overview'),institution=await readSpace(b,spaces.institutionB,'/api/v8/institution/overview');
   assert(school.status===200&&school.json,'SCHOOL_ROUTE_UNAVAILABLE',{route:'/api/v8/school/overview',status:school.status});assert(institution.status===200&&institution.json,'INSTITUTION_ROUTE_UNAVAILABLE',{route:'/api/v8/institution/overview',status:institution.status});
   assertPublicIdentity(teacher.json);assertPublicIdentity(school.json);assertPublicIdentity(institution.json);
   const cross=await readSpace(b,spaces.schoolA,'/api/v8/school/overview');assert([403,404].includes(cross.status),'CROSS_SPACE_ACCESS');return{teacher:200,school:200,institution:200,crossSpace:cross.status};
  });
  const{databaseChecks,rollbackCheck}=await import('./database.mjs');await databaseChecks({c,s,gate,assert});
  await gate('learn.rollback',()=>rollbackCheck({c,s,request,actor:a,assert}));
  const{componentChecks,hostedChecks}=await import('./browser.mjs');try{await componentChecks({c,s,gate,assert});}catch{}await hostedChecks({c,s,gate,assert});
 }else{for(const id of GATES.slice(1))result(id,'NOT RUN',{reason:'Candidate identity gate failed'});}
}
} catch(e) { if(!rows.some(r=>r.id==='runner.preflight'))result('runner.preflight',e instanceof NotRun?'NOT RUN':'FAIL',{reason:'Runner/configuration prerequisite failed',errorType:e.name}); }
for(const id of GATES)if(!rows.some(r=>r.id===id))result(id,'NOT RUN',{reason:'Required implementation/runtime unavailable'});
const verdict=rows.some(x=>x.status==='FAIL')?'FAIL':rows.every(x=>x.status==='PASS')?'PASS':'NOT RUN';
const report={protocol:'cw2-post-merge-v1',profile,mode:execute?'EXECUTION':'STAGED',candidateSha,verdict,deployed:false,scope:'Only new consolidated gates; no historical closed suites invoked',results:rows};
if(out){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');}console.log(JSON.stringify(report,null,2));if(execute&&verdict!=='PASS')process.exitCode=verdict==='FAIL'?1:2;
