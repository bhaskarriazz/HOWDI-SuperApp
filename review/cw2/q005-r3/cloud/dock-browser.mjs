import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=resolve(import.meta.dirname,'../../../..');
const tools=process.env.CW2_TOOLS;
if(!tools)throw new Error('CW2_TOOLS must point to isolated tooling directory');
const {createServer}=await import(pathToFileURL(join(tools,'node_modules/vite/dist/node/index.js')));
const {chromium}=await import(pathToFileURL(join(tools,'node_modules/playwright/index.mjs')));
const source='apps/customer/src/components/howdiDockItems.js';
const results=[],pageErrors=[];
const baseline=process.env.CW2_DOCK_SOURCE;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
let server;
const canonical=['connect','shop','spark','move','work','learn'];
const entries=keys=>keys.map(key=>({key,label:key==='spark'?'Spark':key}));
const personalized=entries(['learn','shop','spark','connect','work','move']);personalized[0].label='My classes';
const optional=entries(['messages','hpay','spark','profile','vibe','shop']);
const scenarios=[
 {name:'defaults',saved:null,keys:canonical},
 {name:'duplicate Connect',saved:entries(['connect','connect','spark','move','work','learn']),keys:canonical},
 {name:'unknown key',saved:entries(['connect','shop','spark','unknown','work','learn']),keys:canonical},
 {name:'invalid JSON',raw:'{',keys:canonical},
 {name:'personalized order and label',saved:personalized,keys:personalized.map(x=>x.key),labels:personalized.map(x=>x.label)},
 {name:'unique optional destinations',saved:optional,keys:optional.map(x=>x.key),labels:optional.map(x=>x.label)},
];
const check=async(width,scenario,name,fn)=>{try{await fn();results.push({width,scenario,name,pass:true});}catch(e){results.push({width,scenario,name,pass:false,error:e.message})}};
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},resolve:{alias:[{find:/^react-dom(\/.*)?$/,replacement:join(tools,'node_modules/react-dom')+'$1'},{find:/^react(\/.*)?$/,replacement:join(tools,'node_modules/react')+'$1'}]},esbuild:{jsx:'automatic'},plugins:[{name:'cw2-dock-test',enforce:'pre',configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url?.startsWith('/cw2-fixture')){res.setHeader('Content-Type','text/html');res.end('<div id="root"></div><script type="module" src="/review/cw2/q005-r3/cloud/fixture.jsx"></script>')}else next()})},load(id){if(baseline&&id===join(root,source))return readFileSync(baseline,'utf8')}}]});
 await server.listen();const url=server.resolvedUrls.local[0];
 for(const width of [390,768])for(const scenario of scenarios){
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:true});
 page.on('pageerror',e=>pageErrors.push({width,scenario:scenario.name,error:e.message}));
 await page.addInitScript(raw=>{if(raw!==null)localStorage.setItem('howdi:dock:v2',raw)},scenario.raw??(scenario.saved?JSON.stringify(scenario.saved):null));
 await page.goto(url+'cw2-fixture?mobile');
 const dock=page.getByRole('navigation',{name:'HOWDI quick access'});
 await dock.waitFor();
 await check(width,scenario.name,'rendered destinations',async()=>assert.deepEqual(await dock.locator('button').evaluateAll(xs=>xs.map(x=>x.dataset.destination)),scenario.keys));
 await check(width,scenario.name,'six unique keys and centered Spark',async()=>{
 const keys=await dock.locator('button').evaluateAll(xs=>xs.map(x=>x.dataset.destination));
 assert.equal(keys.length,6);assert.equal(new Set(keys).size,6);assert.equal(keys[2],'spark');
 const a=await dock.boundingBox(),b=await dock.locator('[data-destination="spark"]').boundingBox();assert.ok(Math.abs(a.x+a.width/2-b.x-b.width/2)<=3);
 });
 await check(width,scenario.name,'persisted result matches normalized configuration',async()=>{
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('howdi:dock:v2')));
 assert.deepEqual(saved.map(x=>x.key),scenario.keys);if(scenario.labels)assert.deepEqual(saved.map(x=>x.label),scenario.labels);
 });
 if(scenario.name==='duplicate Connect'){
 await check(width,scenario.name,'Shop keyboard navigation',async()=>{assert.equal(await dock.locator('[data-destination="shop"]').count(),1);await dock.locator('[data-destination="shop"]').focus();await page.keyboard.press('Enter');assert.ok(await page.evaluate(()=>window.cw2Events.some(e=>e[0]==='navigate'&&e[1]==='shop')))});
 await check(width,scenario.name,'Shop touch navigation',async()=>{assert.equal(await dock.locator('[data-destination="shop"]').count(),1);await dock.locator('[data-destination="shop"]').tap();assert.equal(await page.evaluate(()=>window.cw2Events.filter(e=>e[0]==='navigate'&&e[1]==='shop').length),2)});
 await check(width,scenario.name,'visible touch targets at least 44px and no horizontal clipping',async()=>{
 const targets=await dock.locator('button').evaluateAll(xs=>xs.map(x=>{const r=x.getBoundingClientRect();return {width:r.width,height:r.height,left:r.left,right:r.right}}));assert.ok(targets.every(x=>x.width>=44&&x.height>=44&&x.left>=0&&x.right<=width));
 });
 await check(width,scenario.name,'Spark opens its dialog',async()=>{await dock.locator('[data-destination="spark"]').tap();await page.getByRole('dialog',{name:'Ask, discover, prepare'}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).tap()});
 if(process.env.CW2_SCREENSHOTS){mkdirSync(process.env.CW2_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.CW2_SCREENSHOTS,`dock-${width}.png`),fullPage:true})}
 }
 await page.close();
 }
}finally{if(server)await server.close();await browser.close()}
const output={mode:baseline?'baseline override':'production',sourceBlob:execFileSync('git',['hash-object',baseline||source],{cwd:root,encoding:'utf8'}).trim(),totals:[390,768].map(width=>({width,pass:results.filter(x=>x.width===width&&x.pass).length,fail:results.filter(x=>x.width===width&&!x.pass).length})),pageErrors,results};
if(process.env.CW2_RESULTS)writeFileSync(process.env.CW2_RESULTS,JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output,null,2));process.exitCode=pageErrors.length||results.some(x=>!x.pass)?1:0;
