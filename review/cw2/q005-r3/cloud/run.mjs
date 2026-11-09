// New cloud equivalent checks; this is not the unavailable 4105218 runner.
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,dirname,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'../../../..');
const tools=process.env.CW2_TOOLS;
if(!tools) throw new Error('Set CW2_TOOLS to isolated tooling directory containing node_modules');
const {createServer}=await import(pathToFileURL(join(tools,'node_modules/vite/dist/node/index.js')));
const {chromium}=await import(pathToFileURL(join(tools,'node_modules/playwright/index.mjs')));
const source='apps/customer/src/v8/zen/ZenKit.jsx';
const blob=execFileSync('git',['rev-parse',`HEAD:${source}`],{cwd:root,encoding:'utf8'}).trim();
if(blob!=='3f6ea708fc50e41d642bd0b697d9a5eb006c79a7')throw new Error('Unexpected ZSheet preimage');
const scratch=mkdtempSync(resolve(process.env.CW2_SCRATCH||'/workspace/work','cw2-zsheet-'));
mkdirSync(join(scratch,dirname(source)),{recursive:true});
writeFileSync(join(scratch,source),readFileSync(join(root,source)));
execFileSync('git',['apply','--unsafe-paths',`--directory=${scratch}`,join(here,'zsheet-focus.patch')],{cwd:root});
const results=[];let errors=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const check=async(mode,width,name,fn)=>{try{const value=await fn();if(!value)throw new Error('assertion false');results.push({mode,width,name,pass:true});}catch(e){results.push({mode,width,name,pass:false,error:e.message});}};
let server;
try {
 for(const mode of ['baseline','proposed']){
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},resolve:{alias:[{find:/^react-dom(\/.*)?$/,replacement:join(tools,'node_modules/react-dom')+'$1'},{find:/^react(\/.*)?$/,replacement:join(tools,'node_modules/react')+'$1'}]},esbuild:{jsx:'automatic'},plugins:[{name:'cw2-review-only',enforce:'pre',configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url?.startsWith('/cw2-fixture')){res.setHeader('Content-Type','text/html');res.end('<div id="root"></div><script type="module" src="/review/cw2/q005-r3/cloud/fixture.jsx"></script>');}else next()})},load(id){if(mode==='proposed'&&id===join(root,source))return readFileSync(join(scratch,source),'utf8')}}]});
 await server.listen(); const url=server.resolvedUrls.local[0];
 for(const width of [390,768,1280,1440]){
 const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',e=>errors.push({mode,width,error:e.message}));
 await page.goto(url+'cw2-fixture');await page.locator('#page-open').click();
 const active=()=>page.evaluate(()=>document.activeElement?.id||document.activeElement?.getAttribute('aria-label'));
 await check(mode,width,'parent initial focus',async()=>await active()==='Close');
 await page.locator('#child-open').click();
 await check(mode,width,'child initial focus',async()=>page.evaluate(()=>document.activeElement?.closest('section')?.getAttribute('aria-label')==='Child'));
 await page.locator('#child-last').focus();await page.keyboard.press('Tab');
 await check(mode,width,'child forward wrap',async()=>await active()==='Close');
 await page.keyboard.press('Shift+Tab');
 await check(mode,width,'child reverse wrap',async()=>await active()==='child-last');
 await page.evaluate(()=>document.getElementById('background').focus());
 await check(mode,width,'programmatic background containment',async()=>page.evaluate(()=>document.activeElement?.closest('section')?.getAttribute('aria-label')==='Child'));
 await page.keyboard.press('Escape');
 await check(mode,width,'Escape closes child only',async()=>await page.getByRole('dialog').count()===1);
 await check(mode,width,'live child opener restored',async()=>await active()==='child-open');
 await page.locator('#child-open').click();await page.evaluate(()=>window.cw2.closeChild('disabled'));
 await check(mode,width,'disabled child opener fallback',async()=>{await page.waitForFunction(()=>!document.querySelector('[aria-label="Child"]'));return page.evaluate(()=>document.activeElement?.closest('section')?.getAttribute('aria-label')==='Parent')});
 await page.keyboard.press('Escape');await page.locator('#page-open').click();
 // Fresh mount restores live trigger; then remove it while closing child.
 await page.reload();await page.locator('#page-open').click();await page.locator('#child-open').click();await page.evaluate(()=>window.cw2.closeChild('removed'));
 await check(mode,width,'removed child opener fallback',async()=>{await page.waitForFunction(()=>!document.querySelector('[aria-label="Child"]'));return page.evaluate(()=>document.activeElement?.closest('section')?.getAttribute('aria-label')==='Parent')});
 await page.locator('#parent-last').focus();await page.keyboard.press('Tab');
 await check(mode,width,'parent forward wrap after child close',async()=>await active()==='Close');
 await page.keyboard.press('Escape');
 await check(mode,width,'final page opener restored',async()=>await active()==='page-open');
 await page.locator('#background').focus();
 await check(mode,width,'focus listener released after final close',async()=>await active()==='background');
 await page.close();
 }
 if(mode==='baseline')for(const width of [390,768]){
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:true});page.on('pageerror',e=>errors.push({mode:'mobile',width,error:e.message}));
 await page.goto(url+'cw2-fixture?mobile');
 const dock=page.locator('nav[aria-label="HOWDI quick access"]');
 await check('mobile',width,'canonical six destinations',async()=>JSON.stringify(await dock.locator('button').evaluateAll(xs=>xs.map(x=>x.dataset.destination)))===JSON.stringify(['connect','shop','spark','move','work','learn']));
 await check('mobile',width,'no Home dock destination',async()=>await dock.locator('[data-destination="home"]').count()===0);
 await check('mobile',width,'Spark centre within 3px',async()=>{const a=await dock.boundingBox(),b=await dock.locator('[data-destination="spark"]').boundingBox();return Math.abs(a.x+a.width/2-b.x-b.width/2)<=3});
 await check('mobile',width,'dock targets at least 44px',async()=>dock.locator('button').evaluateAll(xs=>xs.every(x=>{const r=x.getBoundingClientRect();return r.width>=44&&r.height>=44})));
 await dock.locator('[data-destination="shop"]').focus();await page.keyboard.press('Enter');
 await check('mobile',width,'Shop keyboard dispatch',async()=>page.evaluate(()=>window.cw2Events.some(x=>x[0]==='navigate'&&x[1]==='shop')));
 await dock.locator('[data-destination="spark"]').click();
 await check('mobile',width,'Spark opens local dialog',async()=>await page.getByRole('dialog',{name:'Ask, discover, prepare'}).count()===1);
 await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
 await dock.locator('[data-destination="shop"]').tap();
 await check('mobile',width,'Shop touch dispatch',async()=>page.evaluate(()=>window.cw2Events.filter(x=>x[0]==='navigate'&&x[1]==='shop').length===2));
 const share=page.getByRole('button',{name:'Share',exact:true}).first();
 await share.focus();await page.keyboard.press('Enter');
 await check('mobile',width,'legacy Story Share keyboard callback',async()=>page.evaluate(()=>window.cw2Events.some(x=>x[0]==='share'&&x[1]==='synthetic-story')));
 await page.getByRole('radio',{name:'Close friends',exact:true}).click();
 await check('mobile',width,'legacy Story audience controlled selection',async()=>await page.getByRole('radio',{name:'Close friends',exact:true}).getAttribute('aria-checked')==='true');
 const shares=page.getByRole('button',{name:/share/i});
 const measurements=await shares.evaluateAll(xs=>xs.map(x=>({name:x.getAttribute('aria-label')||x.textContent,width:x.getBoundingClientRect().width,height:x.getBoundingClientRect().height,visible:x.getClientRects().length>0&&getComputedStyle(x).display!=='none'})));
 results.push({mode:'measurement',width,name:'Story share controls',measurements});
 await check('mobile',width,'visible Story share target at least 44px',async()=>measurements.filter(x=>x.visible).length>0&&measurements.filter(x=>x.visible).every(x=>x.width>=44&&x.height>=44));
 // Persist duplicates using the actual storage key; this must not hide Shop.
 await page.evaluate(()=>localStorage.setItem('howdi:dock:v2',JSON.stringify(['connect','connect','spark','move','work','learn'].map(key=>({key,label:key})))));
 await page.reload();
 await check('mobile',width,'duplicate stored destination cannot hide Shop',async()=>await dock.locator('[data-destination="shop"]').count()===1);
 await page.close();
 }
 await server.close();server=null;
 }
} finally {if(server)await server.close();await browser.close();rmSync(scratch,{recursive:true,force:true})}
const totals=Object.fromEntries(['baseline','proposed','mobile'].map(mode=>{const rs=results.filter(x=>x.mode===mode);return [mode,{pass:rs.filter(x=>x.pass).length,fail:rs.filter(x=>x.pass===false).length}]}));
const output={preimage:blob,totals,pageErrors:errors,results};
if(process.env.CW2_RESULTS)writeFileSync(process.env.CW2_RESULTS,JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output,null,2));
process.exitCode=errors.length||results.some(x=>(x.mode==='proposed'||x.mode==='mobile')&&x.pass===false)?1:0;
