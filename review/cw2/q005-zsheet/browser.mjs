// Current-source ZSheet regression: new equivalent checks, not the unavailable 4105218 suite.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {root,chromium,fixtureServer} from '../q005-story-touch/browser-utils.mjs';
const source='apps/customer/src/v8/zen/ZenKit.jsx';
const b128Path=fileURLToPath(new URL('./source/ZenKit-b128.jsx',import.meta.url));
const before=readFileSync(b128Path,'utf8');
assert.equal(execFileSync('git',['hash-object',b128Path],{cwd:root,encoding:'utf8'}).trim(),'b128280c80e7cab2c2e57e9984237fe77fb89e8c');
const scratchBase=process.platform==='win32'?tmpdir():(process.env.CW2_WORK||'/workspace/work');
const scratch=mkdtempSync(join(scratchBase,'cw2-current-zsheet-'));
mkdirSync(join(scratch,'apps/customer/src/v8/zen'),{recursive:true});writeFileSync(join(scratch,source),before);
execFileSync('git',['apply','--unsafe-paths','--directory='+scratch,join(import.meta.dirname,'current-source.patch')],{cwd:root});
const after=readFileSync(join(scratch,source),'utf8');
const production=readFileSync(join(root,source),'utf8');
const norm=s=>s.replace(/\r\n/g,'\n');
const extract=s=>norm(s).slice(norm(s).indexOf('export function ZSheet('),norm(s).indexOf('// A ZMap',norm(s).indexOf('export function ZSheet(')));
assert.equal(extract(after),extract(production));
const outside=s=>norm(s).replace(extract(s),'');assert.equal(outside(before),outside(after));
const parent=execFileSync('git',['show','b0000dd9950ff44f24d89d3ece8ff488f9fc63e9:'+source],{cwd:root,encoding:'utf8'});
assert.equal(outside(before),outside(production));
const results=[],errors=[];
const check=async(mode,width,name,fn)=>{try{assert.ok(await fn());results.push({mode,width,name,pass:true})}catch(e){results.push({mode,width,name,pass:false,error:e.message})}};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{for(const mode of ['candidate-before','candidate-corrected','production']){
 const overrides=new Map();if(mode!=='production')overrides.set(join(root,source),mode==='candidate-before'?before:after);
 const {server,url:fixtureUrl}=await fixtureServer('review/cw2/q005-r3/cloud/fixture.jsx',overrides);const url=fixtureUrl.replace(/cw2-fixture$/,'');
 try{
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
 }finally{await server.close()}
}}finally{await browser.close();rmSync(scratch,{recursive:true,force:true})}
const totals=['candidate-before','candidate-corrected','production'].map(mode=>({mode,pass:results.filter(x=>x.mode===mode&&x.pass).length,fail:results.filter(x=>x.mode===mode&&!x.pass).length}));
const output={candidateBeforeBlob:'b128280c80e7cab2c2e57e9984237fe77fb89e8c',candidateAfterBlob:execFileSync('git',['hash-object','--stdin'],{input:after,encoding:'utf8'}).trim(),productionAfterBlob:execFileSync('git',['hash-object',source],{cwd:root,encoding:'utf8'}).trim(),componentIdentical:true,otherExportsUnchanged:true,totals,pageErrors:errors,results};
if(process.env.CW2_RESULTS)writeFileSync(process.env.CW2_RESULTS,JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify(output,null,2));process.exitCode=errors.length||results.some(x=>x.mode!=='candidate-before'&&!x.pass)?1:0;
