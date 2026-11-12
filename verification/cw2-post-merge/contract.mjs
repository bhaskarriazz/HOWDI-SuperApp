import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
export const PACKAGES=Object.freeze({spark:'a3fc56037ec337966383ae1eb88eca169993e418',move:'14cdc55e37fe7636428235285520a43796a51a63',shopLearn:'81d40f027fab5f9d77c0488212b22bb216c4642e',education:'3fa120aee30aa36c9cbeeb76b5c885620e816f4c'});
export const GATES=Object.freeze(['candidate.identity','shop.search','shop.rbac.persistence','db.runtime','db.ledger','db.no0036.execution','learn.education.api','learn.rollback','component.route.coexistence','component.request.snapshot','component.settlement','component.timer.teardown','hosted.release.identity','hosted.auth.boundaries','hosted.offline.replay']);
export class NotRun extends Error{}
export const sha256=x=>crypto.createHash('sha256').update(x).digest('hex');
export const requireValue=(v,message)=>{if(!v)throw new NotRun(message);return v;};
export function validate(c){
 if(!/^[a-f0-9]{40}$/.test(c.candidateSha||''))throw Error('Exact 40-character candidate SHA required');
 if(!c.databaseName)throw Error('Main must identify the database before execution');
 if(!path.isAbsolute(c.candidateDir||''))throw Error('Absolute candidate checkout path required');
 const u=new URL(c.apiOrigin);if(u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('API origin must contain no credentials/path/query');
 if(!['https://beta.howdi.in','http://127.0.0.1:'+u.port,'http://localhost:'+u.port].includes(u.origin))throw Error('Only protected beta or explicit loopback API target permitted');
 if(c.hostedOrigin!=='https://beta.howdi.in')throw Error('Hosted target must be the existing protected beta origin');
 if(c.syntheticOnly!==true||c.moneyDisabled!==true||c.migration0036Hold!==true)throw Error('Synthetic-only and existing financial/migration holds are required');
 return c;
}
export function loadPrivate(file,repo){
 requireValue(file,'Main-provisioned private fixture file missing');const real=fs.realpathSync(file);
 if(real===repo||real.startsWith(repo+path.sep))throw Error('Keep credentials/fixtures outside the published checkout');
 if((fs.statSync(real).mode&0o077)!==0)throw Error('Private fixture file requires owner-only permissions (0600)');
 return JSON.parse(fs.readFileSync(real,'utf8'));
}
export function checkAttestation(a,c){
 requireValue(a,'Main release execution receipt unavailable');
 if(a.candidateSha!==c.candidateSha||a.approvedBy!=='Codex Main'||a.syntheticOnly!==true||a.moneyDisabled!==true||a.migration0036Executed!==false)throw Error('Release receipt does not attest this exact candidate and required holds');
 if(a.databaseName!==c.databaseName||a.apiOrigin!==c.apiOrigin)throw Error('Receipt target does not match the named API/database');
 if(!a.databaseName||!a.runId||!a.startedAt||!a.finishedAt)throw Error('Receipt must identify database and bounded execution window');
 return {candidateSha:a.candidateSha,runId:a.runId,databaseName:a.databaseName,window:[a.startedAt,a.finishedAt],evidenceHash:sha256(JSON.stringify(a))};
}
export function createHttp(c,s){
 return async(actor,method,route,body)=>{
  if(!route.startsWith('/api/')||route.startsWith('//'))throw Error('Only existing relative API routes permitted');
  const headers={'content-type':'application/json',...(s.accessHeadersByOrigin?.[c.apiOrigin]||{})};
  if(actor?.bearer)headers.authorization='Bearer '+actor.bearer;
  if(actor?.staffToken)headers['x-howdi-admin-token']=actor.staffToken;
  const res=await fetch(new URL(route,c.apiOrigin),{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(15000)});
  const text=await res.text();let json;try{json=JSON.parse(text);}catch{}
  if(res.status>=300&&res.status<400)throw new NotRun('Access/login redirect: authenticated runtime unavailable');
  if(res.headers.get('content-type')?.includes('text/html'))throw new NotRun('HTML Access/login response is not an API result');
  return{status:res.status,json,headers:res.headers};
 };
}

export const SOURCE_REFS={
 'shop.search':['backend/server.js'], 'shop.rbac.persistence':['backend/shop-reviews.cjs','backend/admin-route-policy.cjs'],
 'db.ledger':['backend/scripts/migrate.cjs'], 'learn.education.api':['backend/learn-v8.cjs','backend/school/school-routes-v8.cjs'],
 'learn.rollback':['backend/learn-teach-v8.cjs'], 'component.route.coexistence':['apps/customer/src/v8/zen/learn/ZenLearn.jsx','apps/customer/src/v8/zen/learn/TeacherHub.jsx','apps/customer/src/v8/zen/learn/CollegeScreens.jsx'],
 'component.request.snapshot':['apps/customer/src/v8/zen/sessionRequest.mjs','apps/customer/src/v8/zen/ZenHost.jsx'],
 'component.settlement':['apps/customer/src/v8/connect/connect-request-gate.mjs'],
 'component.timer.teardown':['apps/customer/src/v8/connect/ConnectHomeV2.jsx','apps/customer/src/v8/connect/MessagesV2.jsx'],
};
export const REQUIRED_PROFILE=Object.fromEntries(GATES.map(id=>[id,id==='learn.rollback'||id.startsWith('component.')?'local':'hosted']));
export function combineReports(reports){
 if(!reports.length||reports.some(r=>r.mode!=='EXECUTION'||r.protocol!=='cw2-post-merge-v1'||!r.candidateSha)||new Set(reports.map(r=>r.candidateSha)).size!==1)throw Error('Only matching exact-SHA execution reports may be combined');
 const results=GATES.map(id=>{
  const matching=reports.filter(r=>r.profile===REQUIRED_PROFILE[id]).flatMap(r=>r.results.filter(x=>x.id===id));
  const failure=matching.find(x=>x.status==='FAIL');if(failure)return failure;
  return matching.find(x=>x.status==='PASS')||{id,status:'NOT RUN',reason:`Required ${REQUIRED_PROFILE[id]} evidence missing`};
 });
 return{protocol:'cw2-post-merge-v1',mode:'COMBINED',candidateSha:reports[0].candidateSha,verdict:results.some(r=>r.status==='FAIL')?'FAIL':results.every(r=>r.status==='PASS')?'PASS':'NOT RUN',deployed:false,results};
}
export function assertPublicIdentity(value){
 if(Array.isArray(value)){for(const x of value)assertPublicIdentity(x);return;}
 if(value&&typeof value==='object'){for(const[k,v]of Object.entries(value)){if(/^(user_?id|master_?id|howdi_?id|identity_?uuid|user_?uuid|vendor_?profile_?id|teacher_?user_?id)$/i.test(k))throw Object.assign(Error('Private identity field'),{code:'INTERNAL_IDENTITY_FIELD'});assertPublicIdentity(v);}return;}
 if(typeof value==='string'&&/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i.test(value))throw Object.assign(Error('Private UUID'),{code:'INTERNAL_UUID_VALUE'});
}
