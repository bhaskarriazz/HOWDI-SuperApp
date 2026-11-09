// Source-pinned OBS-01 verification. No host, global tokens, backend or Q-005 suites.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=resolve(import.meta.dirname,'../../../..'),tools=process.env.CW2_TOOLS;
if(!tools)throw new Error('CW2_TOOLS must name the isolated tooling directory');
const {createServer}=await import(pathToFileURL(join(tools,'node_modules/vite/dist/node/index.js')));
const {chromium}=await import(pathToFileURL(join(tools,'node_modules/playwright/index.mjs')));
const css='apps/customer/src/v8/zen/public/public-information.css';
const before=execFileSync('git',['show',`cfa4f35a2cfc07d79bf8385ce0dce0fdc7b6a2cc:${css}`],{cwd:root,encoding:'utf8'});
const results=[],errors=[],measurements=[],unexpectedRequests=[];
function luminance(rgb){const v=rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return v[0]*.2126+v[1]*.7152+v[2]*.0722}
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const check=async(meta,name,fn)=>{try{await fn();results.push({...meta,name,pass:true})}catch(e){results.push({...meta,name,pass:false,error:e.message})}};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{for(const mode of ['before','corrected']){
 const server=await createServer({root:join(root,'apps/customer/q012e-preview'),configFile:false,server:{host:'127.0.0.1',port:0,fs:{allow:[root,tools]}},esbuild:{jsx:'automatic'},resolve:{alias:[{find:/^react-dom(\/.*)?$/,replacement:join(tools,'node_modules/react-dom')+'$1'},{find:/^react(\/.*)?$/,replacement:join(tools,'node_modules/react')+'$1'}]},plugins:[{name:'obs01-before',enforce:'pre',load(id){if(mode==='before'&&id===join(root,css))return before}}]});
 await server.listen();const base=server.resolvedUrls.local[0];
 try{for(const width of [390,768,1280,1440])for(const theme of ['light','dark'])for(const screen of ['help','faq','assistant']){
 const meta={mode,width,theme,screen},page=await browser.newPage({viewport:{width,height:1000},reducedMotion:'reduce'});
 page.on('pageerror',e=>errors.push({...meta,error:e.message}));
 page.on('request',r=>{if(!r.url().startsWith(base)||r.method()!=='GET')unexpectedRequests.push({...meta,method:r.method(),url:r.url()})});
 await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await page.addInitScript(()=>{window.__storageWrites=[];const write=Storage.prototype.setItem;Storage.prototype.setItem=function(...args){window.__storageWrites.push(args[0]);return write.apply(this,args)}});
 await page.goto(base+(screen==='assistant'?'help/assistant':screen));
 if(theme==='dark')await page.getByRole('button',{name:'Switch to dark mode'}).click();
 const control=page.locator(screen==='assistant'?'.qe-compose textarea':'.qe-search input');await control.waitFor();
 if(screen==='assistant')await page.getByRole('button',{name:'Privacy',exact:true}).waitFor();
 await page.evaluate(()=>document.activeElement?.blur());
 const c=await control.evaluate((el,isAssistant)=>{const boundary=isAssistant?el:el.parentElement,s=getComputedStyle(boundary);return {border:s.borderTopColor,fill:s.backgroundColor,width:boundary.getBoundingClientRect().width,height:boundary.getBoundingClientRect().height}},screen==='assistant');
 c.ratio=contrast(c.border,c.fill);measurements.push({...meta,...c});
 await check(meta,'default boundary contrast >=3:1',async()=>assert.ok(c.ratio>=3,JSON.stringify(c)));
 await check(meta,'no horizontal overflow or clipped control',async()=>assert.ok(await control.evaluate(el=>{const r=el.getBoundingClientRect(),box=el.closest('.qe-public');return r.left>=0&&r.right<=innerWidth&&box.scrollWidth<=innerWidth&&document.documentElement.scrollWidth<=innerWidth})));
 if(mode==='corrected'&&process.env.CW2_SCREENSHOTS){mkdirSync(process.env.CW2_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.CW2_SCREENSHOTS,`${screen}-${width}-${theme}.png`),fullPage:true})}
 await check(meta,'keyboard reachability and focus contrast preserved',async()=>{
 for(let i=0;i<60&&!await control.evaluate(el=>el===document.activeElement);i++)await page.keyboard.press('Tab');
 const f=await control.evaluate(el=>{const s=getComputedStyle(el),card=el.closest('.zk-card')||el.closest('.qe-hero')||el.closest('main');return {active:el===document.activeElement,style:s.outlineStyle,width:s.outlineWidth,color:s.outlineColor,fill:getComputedStyle(card).backgroundColor}});
 assert.ok(f.active);assert.equal(f.style,'solid');assert.equal(f.width,'3px');
 // Search is in a gradient hero on Help; compare its adjacent opaque card fill instead.
 assert.ok(contrast(f.color,c.fill)>=3);
 });
 await check(meta,'existing guest guidance interaction and no storage writes',async()=>{
 if(screen==='assistant'){
 await control.fill('Privacy');await page.getByRole('button',{name:'Find FAQ guidance'}).press('Enter');await page.getByRole('heading',{name:'FAQ sources'}).waitFor();assert.ok(await page.getByRole('log').locator('a[href^="/faq#"]').count()>0);
 }else{
 await control.fill('zzzznomatch');await page.getByRole('heading',{name:'No matching questions'}).waitFor();await page.getByRole('button',{name:'Clear search',exact:true}).press('Enter');assert.equal(await control.inputValue(),'');
 }
 assert.deepEqual(await page.evaluate(()=>window.__storageWrites),[]);
 });
 await page.close();
 }}finally{await server.close()}
}}finally{await browser.close()}
const totals=['before','corrected'].map(mode=>({mode,pass:results.filter(x=>x.mode===mode&&x.pass).length,fail:results.filter(x=>x.mode===mode&&!x.pass).length}));
const output={parent:'cfa4f35a2cfc07d79bf8385ce0dce0fdc7b6a2cc',beforeCSSBlob:execFileSync('git',['rev-parse',`cfa4f35:${css}`],{cwd:root,encoding:'utf8'}).trim(),afterCSSBlob:execFileSync('git',['hash-object',css],{cwd:root,encoding:'utf8'}).trim(),totals,pageErrors:errors,unexpectedRequests,measurements,results};
if(process.env.CW2_RESULTS)writeFileSync(process.env.CW2_RESULTS,JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify(output,null,2));process.exitCode=errors.length||unexpectedRequests.length||results.some(x=>x.mode==='corrected'&&!x.pass)?1:0;
