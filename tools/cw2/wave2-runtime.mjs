// Staged authenticated API isolation gate. Reads credentials only from stdin, never prints them.
// No SQL, migration, Admin, payment or deployment operation. Mutates only operator-reserved
// synthetic article drafts with --exercise-draft and restores original fields in finally.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
export function validate(c) {
 const url=new URL(c.apiOrigin);assert.ok((url.protocol==='https:'||(['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&url.protocol==='http:'))&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash,'Use an exact HTTPS or loopback API origin');
 assert.match(c.candidateSha,/^[a-f0-9]{40}$/);assert.equal(c.syntheticOnly,true);assert.equal(c.moneyDisabled,true);assert.equal(c.migration0036Executed,false);
 assert.ok(c.accounts?.length===2,'Exactly two reserved synthetic accounts required');
 for(const a of c.accounts){assert.match(a.handle,/^[a-z0-9_]{3,32}$/);assert.ok(typeof a.bearer==='string'&&a.bearer.length>0&&!/[\r\n]/.test(a.bearer));assert.match(String(a.articleId),/^\d+$/)}
 assert.notEqual(c.accounts[0].handle,c.accounts[1].handle);assert.ok(c.accounts[0].bearer!==c.accounts[1].bearer,'Distinct session credentials required');assert.notEqual(String(c.accounts[0].articleId),String(c.accounts[1].articleId));
 assert.ok(typeof c.runtimeReceipt==='string'&&c.runtimeReceipt.length>0,'Main must supply exact candidate/schema/PG readiness receipt reference');return c;
}
const fixture=()=>({apiOrigin:'https://preview.invalid',candidateSha:'a'.repeat(40),syntheticOnly:true,moneyDisabled:true,migration0036Executed:false,runtimeReceipt:'Main exact candidate/PG receipt',accounts:[{handle:'synthetic_a',bearer:'synthetic-A',articleId:'11'},{handle:'synthetic_b',bearer:'synthetic-B',articleId:'22'}]});
if(process.argv.includes('--selftest')){
 const tests=[()=>validate(fixture()),()=>assert.throws(()=>validate({...fixture(),moneyDisabled:false})),()=>assert.throws(()=>validate({...fixture(),migration0036Executed:true})),()=>assert.throws(()=>validate({...fixture(),apiOrigin:'http://remote.invalid'})),()=>assert.throws(()=>validate({...fixture(),syntheticOnly:false})),()=>{const c=fixture();c.accounts[1].bearer=c.accounts[0].bearer;assert.throws(()=>validate(c))},()=>assert.throws(()=>validate({...fixture(),runtimeReceipt:''}))];tests.forEach(f=>f());console.log(`${tests.length}/${tests.length} config guard checks PASS; zero network requests`);
}else{
 let input='';for await(const chunk of process.stdin){input+=chunk;assert.ok(Buffer.byteLength(input)<=65536,'Runtime config exceeds64KiB')}
 let c;try{c=validate(JSON.parse(input))}catch{console.error('Invalid runtime configuration; no credentials logged. No network requests sent.');process.exit(2)}const results=[];
 if(process.argv.includes('--check-config')){console.log('Configuration valid; zero network requests');process.exit(0)}
 const check=async(name,fn)=>{try{await fn();results.push({name,status:'PASS'})}catch{results.push({name,status:'FAIL'})}};
 const access=c.accessHeaders||{};assert.ok(Object.keys(access).every(k=>['CF-Access-Client-Id','CF-Access-Client-Secret'].includes(k)),'Only Access service headers allowed');
 const api=async(a,p,method='GET',body,space)=>{assert.ok(p.startsWith('/api/')&&!/admin|payment|wallet|checkout|onboarding/.test(p),'Unapproved gate endpoint');const r=await fetch(new URL(p,c.apiOrigin),{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{...access,Accept:'application/json',...(space?{'X-HOWDI-Space':space}:{}),...(a?{Authorization:`Bearer ${a.bearer}`}:{}) ,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json();return {status:r.status,d}};
 const mine=async a=>{const r=await api(a,'/api/connect/articles/mine');assert.equal(r.status,200);assert.ok(Array.isArray(r.d.articles));return r.d.articles};
 const a=c.accounts[0],b=c.accounts[1];let da,db;
 await check('A/B private draft reads isolate reserved articles',async()=>{const aa=await mine(a),bb=await mine(b);da=aa.find(x=>String(x.id)===String(a.articleId));db=bb.find(x=>String(x.id)===String(b.articleId));assert.ok(da&&db);assert.ok(!aa.some(x=>String(x.id)===String(b.articleId)));assert.ok(!bb.some(x=>String(x.id)===String(a.articleId)));assert.equal(da.post_status,'DRAFT');assert.equal(db.post_status,'DRAFT')});
 await check('guest private draft read is 401',async()=>assert.equal((await api(null,'/api/connect/articles/mine')).status,401));
 await check('wishlist API has a truthful successful shape for both sessions',async()=>{for(const owner of[a,b]){const r=await api(owner,'/api/shop/wishlist');assert.equal(r.status,200);assert.ok(Array.isArray(r.d.ids)&&Array.isArray(r.d.items))}});
 await check('authenticated Learn catalogue remains available',async()=>{for(const owner of[a,b]){const r=await api(owner,'/api/v8/learn/courses');assert.equal(r.status,200);assert.ok(Array.isArray(r.d.courses))}});
 // Missing a selected space must fail closed, rather than leak another school's data.
 for(const area of['school','institution'])await check(`${area} without selected space fails closed`,async()=>{const r=await api(a,`/api/v8/${area}/overview`);assert.equal(r.status,400);assert.equal(r.d.code,'SPACE_REQUIRED')});
 for(const [area,key] of[['school','schoolSpace'],['institution','institutionSpace']]) {
  if(a[key]&&b[key]&&a[key]!==b[key]) await check(`${area} selected synthetic spaces load and reject the other account`,async()=>{
   for(const [owner,other] of[[a,b],[b,a]]) {assert.equal((await api(owner,`/api/v8/${area}/overview`,'GET',undefined,owner[key])).status,200);assert.ok([403,404].includes((await api(other,`/api/v8/${area}/overview`,'GET',undefined,owner[key])).status))}
  });else results.push({name:`${area} exclusive synthetic-space read/isolation fixtures`,status:'NOT_RUN'});
 }
 const privateKeys=new Set(['user_id','account_id','tenant_id','howdi_id','master_id']);
 function publicDto(v){if(!v||typeof v!=='object')return;for(const[k,x]of Object.entries(v)){assert.ok(!privateKeys.has(k),'Private identity field');publicDto(x)}}
 await check('private draft DTO has no internal identity fields',async()=>{assert.ok(da&&db);publicDto(da);publicDto(db)});
 if(process.argv.includes('--exercise-draft')){
  await check('B cannot PATCH A reserved draft',async()=>{assert.ok(da);const r=await api(b,`/api/connect/articles/${a.articleId}`,'PATCH',{title:da.article_title,content:da.content,status:'DRAFT'});assert.equal(r.status,404)});
  await check('A PATCH/readback persists and original draft is restored',async()=>{assert.ok(da);const original={title:da.article_title,content:da.content,status:'DRAFT'};try{const title=`CW2 synthetic probe ${Date.now()}`;const r=await api(a,`/api/connect/articles/${a.articleId}`,'PATCH',{...original,title});assert.equal(r.status,200);assert.equal((await mine(a)).find(x=>String(x.id)===String(a.articleId))?.article_title,title)}finally{const r=await api(a,`/api/connect/articles/${a.articleId}`,'PATCH',original);assert.equal(r.status,200);const restored=(await mine(a)).find(x=>String(x.id)===String(a.articleId));assert.equal(restored?.article_title,original.title);assert.equal(restored?.content,original.content)}});
 }else results.push({name:'Article PATCH/readback/restore and cross-account PATCH',status:'NOT_RUN'});
 if(process.argv.includes('--exercise-logout')) await check('revoked A session rejects private reads while B remains authenticated',async()=>{assert.ok([200,204].includes((await api(a,'/api/auth/logout','POST',{})).status));assert.equal((await api(a,'/api/connect/articles/mine')).status,401);await mine(b)});
 else results.push({name:'Reserved A logout/revocation (requires --exercise-logout, invalidates A session)',status:'NOT_RUN'});
 const output={candidateSha:c.candidateSha,runtimeReceipt:c.runtimeReceipt,proofType:'authenticated HTTP; PG version, source SHA, MONEY_DISABLED and migration hold require Main receipt, not independently established by HTTP',results,pass:results.filter(x=>x.status==='PASS').length,fail:results.filter(x=>x.status==='FAIL').length,notRun:results.filter(x=>x.status==='NOT_RUN').length};
 await writeFile(process.env.CW2_RUNTIME_OUTPUT||'/tmp/cw2-wave2-runtime-results.json',JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));if(output.fail||output.notRun)process.exitCode=1;
}
