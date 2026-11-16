// New Article save/selection regression only. Actual mounted CreateV2 and canonical
// host scope factory; synthetic auth and HTTP persistence, no backend/DB execution.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const out=process.env.CW2_EVIDENCE||'/tmp/cw2-article-save';
const tmp=await mkdtemp(path.join(tmpdir(),'cw2-article-save-'));
await mkdir(out,{recursive:true});
// Guard the fixture's method contract against the actual published handler.
const backend=await readFile(root+'/backend/server.js','utf8');
assert.ok(backend.includes('if(req.method==="PATCH"&&/^\\/api\\/connect\\/articles\\/\\d+\\/?$/.test(pathname))'));
assert.ok(backend.includes("WHERE id=$1 AND user_id=$2 AND post_type='ARTICLE'"));
const app=await readFile(root+'/apps/customer/src/App.jsx','utf8');
const start=app.indexOf('  const cw2CustomerScope=()=>{'),end=app.indexOf('  useEffect(',start);
assert.ok(start>0&&end>start);
await writeFile(tmp+'/scope.mjs',`export function makeScope(boundary,user,authFenceRef){const connectSessionBoundary=boundary,connectAuth={phase:'signed_in'},currentUser=user;${app.slice(start,end)}\nreturn cw2CustomerScope();}`);
await writeFile(tmp+'/index.html','<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Article save regression</title></head><body><div id="root"></div><script type="module" src="/fixture.jsx"></script></body></html>');
await writeFile(tmp+'/fixture.jsx',`import React,{useState}from'react';import{createRoot}from'react-dom/client';import Article from '${root}/apps/customer/src/v8/connect/CreateV2.jsx';import{makeScope}from'./scope.mjs';import '${root}/apps/customer/src/howdi-theme-v8.css';import '${root}/apps/customer/src/v8/v8.css';import '${root}/apps/customer/src/v8/v8-governed.css';
const A='session-11111111-1111-1111-1111-111111111111',B='session-22222222-2222-2222-2222-222222222222';window.fixture={actor:'A',posted:[],navigated:0,fence:{current:{activeBoundary:A,pendingLogout:false,revokedBoundaries:new Set()}}};
const api=async(p,o={})=>{const r=await fetch(p,{...o,headers:{'Content-Type':'application/json',Authorization:'Bearer SYNTHETIC-'+window.fixture.actor}});const d=await r.json();if(!r.ok)throw new Error(d.message||'Unavailable');return d};function Harness(){const[n,set]=useState(0);window.fixture.mount=()=>{window.fixture.actor='A';window.fixture.fence.current.activeBoundary=A;window.fixture.fence.current.pendingLogout=false;window.fixture.posted=[];set(x=>x+1)};window.fixture.change=()=>{window.fixture.actor='B';window.fixture.fence.current.activeBoundary=B};const user={id:'synthetic-A',public_username:'anita'};return <Article key={n} api={api} user={user} sessionScope={makeScope(A,user,window.fixture.fence)} onPosted={a=>window.fixture.posted.push(a)} onOpenVibeCreate={()=>window.fixture.navigated++} onBack={()=>{}}/>}createRoot(document.getElementById('root')).render(<React.StrictMode><Harness/></React.StrictMode>);`);
const {createServer}=await import(pathToFileURL(root+'/node_modules/vite/dist/node/index.js'));
const {default:react}=await import(pathToFileURL(root+'/node_modules/@vitejs/plugin-react/dist/index.js'));
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=await createServer({configFile:false,root:tmp,plugins:[react()],resolve:{alias:{react:root+'/node_modules/react','react-dom':root+'/node_modules/react-dom'}},server:{host:'127.0.0.1',port:5256,strictPort:true,fs:{allow:[root,tmp]}},logLevel:'error'});
await server.listen();
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:900}});page.setDefaultTimeout(6000);
const results=[],errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));
let articles,hold=false,fail=false,pending=[];
const seed=()=>articles=[{id:'11',article_title:'Draft A',content:'Original account A draft with enough content.',post_status:'DRAFT'},{id:'22',article_title:'Draft B',content:'Another account A draft with enough content.',post_status:'DRAFT'}];seed();
await page.route('**/api/connect/articles**',async route=>{
 const r=route.request(),p=new URL(r.url()).pathname,method=r.method(),body=r.postDataJSON();calls.push({p,method,body,actor:r.headers().authorization});
 if(method==='GET')return route.fulfill({json:{status:'success',articles}});
 if(method!=='POST'&&method!=='PATCH')return route.fulfill({status:404,json:{status:'error',message:'No such method on the canonical Article route'}});
 const respond=async()=>{if(fail)return route.fulfill({status:503,json:{status:'error',message:'Save temporarily unavailable'}});const id=method==='POST'?'33':p.split('/').at(-1);const a={id,article_title:body.title,content:body.content,post_status:body.status};articles=articles.filter(x=>x.id!==id).concat(a);await route.fulfill({json:{status:'success',article:a}})};
 if(hold){pending.push(respond);return}await respond();
});
const check=async(name,fn)=>{try{await fn();results.push({name,pass:true});console.log('PASS',name)}catch(e){results.push({name,pass:false,error:e.message});console.error('FAIL',name,e.message)}};
const writes=()=>calls.filter(x=>x.method!=='GET');
const mount=async()=>{hold=false;fail=false;seed();await page.evaluate(()=>window.fixture.mount());await page.getByRole('textbox',{name:'Title',exact:true}).waitFor()};
const sheet=()=>page.getByRole('dialog',{name:'Article drafts',exact:true});
const openList=async()=>{await page.getByRole('button',{name:'Drafts',exact:true}).click();await sheet().getByRole('button',{name:'Draft A',exact:true}).waitFor()};
const openA=async()=>{await openList();await sheet().getByRole('button',{name:'Draft A',exact:true}).click();await sheet().waitFor({state:'detached'})};
const save=async()=>{await openList();await sheet().getByRole('button',{name:'Save current draft',exact:true}).click()};
const release=async()=>{const list=pending.splice(0);hold=false;await Promise.all(list.map(f=>f()))};
try{
 await page.goto('http://127.0.0.1:5256');await page.waitForFunction(()=>!!window.fixture?.mount);
 await check('existing draft saves with canonical PATCH and retains its identity',async()=>{await mount();await openA();await page.getByLabel('Title',{exact:true}).fill('Updated A');const n=writes().length;await save();await sheet().waitFor({state:'detached'});assert.equal(writes().length,n+1);assert.equal(writes().at(-1).method,'PATCH');assert.equal(writes().at(-1).p,'/api/connect/articles/11');assert.equal(articles.find(x=>x.id==='11').article_title,'Updated A')});
 await check('publishing a saved draft uses PATCH and reports the same article',async()=>{await mount();await openA();await page.getByRole('button',{name:'Post',exact:true}).click();await page.waitForFunction(()=>window.fixture.posted.length===1);assert.equal(writes().at(-1).method,'PATCH');assert.equal(writes().at(-1).body.status,'PUBLISHED');assert.equal(await page.evaluate(()=>window.fixture.posted[0].id),'11')});
 await check('new draft uses POST once then PATCH on the next save',async()=>{await mount();await page.getByRole('radio',{name:'Article',exact:true}).click();await page.getByLabel('Title',{exact:true}).fill('New article');await page.getByLabel('Text',{exact:true}).fill('Enough article content to save safely to my account.');await save();await sheet().waitFor({state:'detached'});assert.equal(writes().at(-1).method,'POST');await save();await sheet().waitFor({state:'detached'});assert.equal(writes().at(-1).method,'PATCH');assert.equal(writes().at(-1).p,'/api/connect/articles/33')});
 for(const width of[390,1440])await check(`pending save locks draft selection, editor and type navigation at ${width}px`,async()=>{
  await page.setViewportSize({width,height:900});await mount();await openA();hold=true;await save();await page.waitForFunction(()=>document.querySelector('.cr2-cta')?.disabled);assert.equal(await page.getByLabel('Title',{exact:true}).isDisabled(),true);assert.equal(await page.getByLabel('Text',{exact:true}).isDisabled(),true);assert.equal(await page.getByRole('radio',{name:'Vibe',exact:true}).isDisabled(),true);assert.equal(await page.getByRole('button',{name:'Add photo',exact:true}).isDisabled(),true);const card=sheet().getByRole('button',{name:'Draft B',exact:true});assert.equal(await card.isDisabled(),true);await card.evaluate(e=>e.click());await release();await sheet().waitFor({state:'detached'});assert.equal(await page.getByLabel('Title',{exact:true}).inputValue(),'Draft A');await page.screenshot({path:out+`/article-${width}.png`});await openList();await sheet().getByRole('button',{name:'Draft B',exact:true}).click();assert.equal(await page.getByLabel('Title',{exact:true}).inputValue(),'Draft B');await save();await sheet().waitFor({state:'detached'});assert.equal(writes().at(-1).p,'/api/connect/articles/22')
 });
 await check('failed save retains text, reports error and unlocks safe retry',async()=>{await mount();await openA();await page.getByLabel('Text',{exact:true}).fill('My edited article text must remain intact after failure.');fail=true;await save();await sheet().getByRole('alert').filter({hasText:'Save temporarily unavailable'}).waitFor();assert.equal(await page.getByLabel('Text',{exact:true}).isDisabled(),false);assert.equal(await page.getByLabel('Text',{exact:true}).inputValue(),'My edited article text must remain intact after failure.');fail=false;await sheet().getByRole('button',{name:'Save current draft',exact:true}).click();await sheet().waitFor({state:'detached'});assert.equal(writes().at(-1).method,'PATCH');assert.equal(articles.find(x=>x.id==='11').content,'My edited article text must remain intact after failure.')});
 await check('double-click publication sends one write while request is pending',async()=>{await mount();await openA();hold=true;const n=writes().length;await page.getByRole('button',{name:'Post',exact:true}).evaluate(e=>{e.click();e.click()});await page.waitForTimeout(100);assert.equal(writes().length,n+1);await release();await page.waitForFunction(()=>window.fixture.posted.length===1)});
 await check('A publication after B is live before rerender dispatches zero writes',async()=>{await mount();await openA();const n=writes().length;await page.getByRole('button',{name:'Post',exact:true}).evaluate(e=>{window.fixture.change();e.click()});await page.waitForTimeout(150);assert.equal(writes().length,n)});
 await check('A pending publication cannot report success after account switch',async()=>{await mount();await openA();hold=true;await page.getByRole('button',{name:'Post',exact:true}).click();await page.waitForTimeout(100);await page.evaluate(()=>window.fixture.change());await release();await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.fixture.posted.length),0)});
 await check('zero uncaught browser errors',async()=>assert.deepEqual(errors,[]));
}finally{await release();await writeFile(out+'/results.json',JSON.stringify({class:'Actual CreateV2 + canonical scope factory; synthetic auth/HTTP, not live backend acceptance',results,errors,calls,pass:results.filter(x=>x.pass).length,fail:results.filter(x=>!x.pass).length},null,2));await browser.close();await server.close()}
if(results.some(x=>!x.pass)||errors.length)process.exitCode=1;
