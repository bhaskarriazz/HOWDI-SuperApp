import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {root,chromium,fixtureServer} from './browser-utils.mjs';
const path='apps/customer/src/components/HowdiStoriesV8.css';
const before=execFileSync('git',['show',`b0000dd9950ff44f24d89d3ece8ff488f9fc63e9:${path}`],{cwd:root,encoding:'utf8'});
const results=[],measurements=[],pageErrors=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const check=async(meta,name,fn)=>{try{await fn();results.push({...meta,name,pass:true})}catch(e){results.push({...meta,name,pass:false,error:e.message})}};
try{for(const mode of ['before','production']){
 const {server,url}=await fixtureServer('review/cw2/q005-story-touch/fixture.jsx',mode==='before'?new Map([[join(root,path),before]]):new Map());
 try{for(const width of [390,768])for(const theme of ['light','dark']){
 const meta={mode,width,theme};const page=await browser.newPage({viewport:{width,height:900},hasTouch:true,colorScheme:theme});page.on('pageerror',e=>pageErrors.push({...meta,error:e.message}));
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.goto(url);await page.locator('.hsv-btn').waitFor();
 await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
 const rects=await page.locator('.hsv-btn, .hsv-options button').evaluateAll(xs=>xs.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {text:el.textContent.trim(),width:r.width,height:r.height,fontSize:s.fontSize,fontWeight:s.fontWeight,fontFamily:s.fontFamily}}));
 measurements.push({...meta,controls:rects});
 await check(meta,'all released targets at least 44px',async()=>assert.ok(rects.length===3&&rects.every(x=>x.width>=44&&x.height>=44)));
 await check(meta,'no horizontal clipping or control overlap',async()=>assert.ok(await page.locator('.hsv-btn, .hsv-options button').evaluateAll(xs=>xs.every(el=>{const r=el.getBoundingClientRect(),parent=el.closest('.hsv-side').getBoundingClientRect();return el.scrollWidth<=el.clientWidth&&r.left>=parent.left&&r.right<=parent.right&&r.right<=innerWidth&&r.left>=0&&r.top>=parent.top&&r.bottom<=parent.bottom&&xs.every(other=>{if(other===el)return true;const b=other.getBoundingClientRect();return r.right<=b.left||r.left>=b.right||r.bottom<=b.top||r.top>=b.bottom})}))));
 for(const selector of ['.hsv-stats .hsv-btn','.hsv-options button:first-child']){
 const share=page.locator(selector);
 await check(meta,`${selector} keyboard Share callback`,async()=>{const n=await page.evaluate(()=>window.shareCalls.length);await share.focus();await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>window.shareCalls.length),n+1)});
 await check(meta,`${selector} touch Share callback`,async()=>{const n=await page.evaluate(()=>window.shareCalls.length);await share.tap();assert.equal(await page.evaluate(()=>window.shareCalls.length),n+1)});
 }
 await check(meta,'correct synthetic story passed to Share',async()=>assert.deepEqual(await page.evaluate(()=>window.shareCalls),Array(4).fill('synthetic-story')));
 if(mode==='production'&&process.env.CW2_SCREENSHOTS){mkdirSync(process.env.CW2_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.CW2_SCREENSHOTS,`story-${width}-${theme}.png`),fullPage:true})}
 await page.close();
 }}finally{await server.close()}
}}finally{await browser.close()}
for(const after of measurements.filter(x=>x.mode==='production')){
 const before=measurements.find(x=>x.mode==='before'&&x.width===after.width&&x.theme===after.theme);
 await check({mode:'production',width:after.width,theme:after.theme},'typography unchanged from before',async()=>assert.deepEqual(after.controls.map(({fontSize,fontWeight,fontFamily})=>({fontSize,fontWeight,fontFamily})),before.controls.map(({fontSize,fontWeight,fontFamily})=>({fontSize,fontWeight,fontFamily}))));
}
const totals=['before','production'].map(mode=>({mode,pass:results.filter(x=>x.mode===mode&&x.pass).length,fail:results.filter(x=>x.mode===mode&&!x.pass).length}));
const output={beforeBlob:execFileSync('git',['rev-parse',`b0000dd9950ff44f24d89d3ece8ff488f9fc63e9:${path}`],{cwd:root,encoding:'utf8'}).trim(),productionBlob:execFileSync('git',['hash-object',path],{cwd:root,encoding:'utf8'}).trim(),totals,pageErrors,measurements,results};
if(process.env.CW2_RESULTS)writeFileSync(process.env.CW2_RESULTS,JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify(output,null,2));process.exitCode=pageErrors.length||results.some(x=>x.mode==='production'&&!x.pass)?1:0;
