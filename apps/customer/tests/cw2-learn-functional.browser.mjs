// Focused regressions against actual Learn screens; explicit API fixtures, no production calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE||'/workspace/work/runtime/node_modules/playwright/index.mjs'));
const base=process.env.LEARN_FIXTURE_URL||'http://127.0.0.1:5442/tests/fixtures/cw2-learn-functional.html';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
const code='CRS-AAAAAAAAAAAA',one='LSN-AAAAAAAAAAA1',two='LSN-AAAAAAAAAAA2';
const course={public_key:code,title:'Practical skills',category:'Crafts',language:'English',free:true,lessons:2,done_count:2,enrolled:true,next_lesson:null,certificate:null,certificate_enabled:false,teacher:{public_username:'teacher'},modules:[{lessons:[{public_key:one,title:'First task',minutes:5,done:true},{public_key:two,title:'Second task',minutes:5,done:true}]}]};
const tasks=[one,two].map((public_key,i)=>({lesson:{public_key,title:i?'Second task':'First task'},lesson_done:true,task:'Share practice',submission:null}));
const records=[];
async function run(name,fn){const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));const posts=[];let postAttempts=0,doubtReads=0;
 await page.route('**/api/**',async route=>{const req=route.request(),path=new URL(req.url()).pathname;let json={},status=200;
 if(req.method()==='POST'){postAttempts++;posts.push(JSON.parse(req.postData()||'{}'));if(name==='failed practice submission preserves evidence for retry'&&postAttempts===1){status=500;json={message:'Temporary failure'};}}
 else if(path.endsWith('/work'))json={tasks};
 else if(path.endsWith('/quizzes'))json={quizzes:[]};
 else if(path.endsWith('/doubts')){doubtReads++;if(doubtReads===1){status=500;json={message:'Temporary history failure'};}else json={doubts:[{public_key:'DBT-ABCDEF',question:'How do I finish this?',status:'answered',course:{public_key:code},replies:[{body:'Try the next step.'}]}]};}
 else if(path.endsWith('/me'))json={active:[course],completed:[]};
 else json={course:name==='empty course cannot claim completion'?{...course,lessons:0,done_count:0,modules:[]}:name==='unfinished course keeps its lesson destination'?{...course,done_count:1,next_lesson:two}:course};
 await route.fulfill({status,contentType:'application/json',body:JSON.stringify(json)});});
 try{await page.goto(base);await page.waitForFunction(()=>!!window.fixture);await fn({page,posts,getDoubtReads:()=>doubtReads});assert.deepEqual(errors,[]);records.push({name,status:'PASS'});}finally{await page.close();}}
const show=async(page,screen,params={})=>page.evaluate(({screen,params})=>window.fixture.show(screen,params),{screen,params});
const note=page=>page.getByPlaceholder('How did it go?');
const send=page=>page.getByRole('button',{name:'Send to your teacher',exact:true});
try{
await run('completed course without certificate opens registered completion screen',async({page})=>{await show(page,'L04',{code});await page.getByRole('button',{name:'View course completion'}).click();await page.getByText('Course complete — Practical skills',{exact:true}).waitFor();await page.getByText("This course doesn't issue a certificate.",{exact:true}).waitFor();});
await run('empty course cannot claim completion',async({page})=>{await show(page,'L04',{code});await page.getByText('No lesson is available to continue yet.').waitFor();assert.equal(await page.getByRole('button',{name:'View course completion'}).count(),0);});
await run('unfinished course keeps its lesson destination',async({page})=>{await show(page,'L04',{code});await page.getByRole('button',{name:'Continue lesson 2'}).click();await page.getByTestId('destination').waitFor();assert.match(await page.getByTestId('destination').innerText(),new RegExp(two));});
await run('practice draft is bound to its selected lesson',async({page})=>{await show(page,'L05',{course:code,lesson:one});await note(page).fill('First task evidence');await page.getByLabel('Add photo or PDF').setInputFiles({name:'practice.png',mimeType:'image/png',buffer:Buffer.from('image')});await page.getByRole('radio',{name:'First task',exact:true}).click();assert.equal(await note(page).inputValue(),'First task evidence');await page.evaluate(()=>window.fixture.render());assert.equal(await note(page).inputValue(),'First task evidence');await page.getByRole('radio',{name:'Second task',exact:true}).click();assert.equal(await note(page).inputValue(),'');assert.equal(await page.getByText('practice.png',{exact:true}).count(),0);assert.equal(await send(page).isDisabled(),true);});
await run('pending reader freezes task selection and revoked session sends nothing',async({page,posts})=>{await show(page,'L05',{course:code,lesson:one});await note(page).waitFor();await page.evaluate(()=>window.fixture.delayReader());await page.getByLabel('Add photo or PDF').setInputFiles({name:'practice.png',mimeType:'image/png',buffer:Buffer.from('image')});await send(page).click();await page.waitForFunction(()=>!!window.pendingReader);assert.equal(await page.getByRole('radio',{name:'Second task',exact:true}).isDisabled(),true);assert.equal(await note(page).isDisabled(),true);await page.evaluate(()=>{window.fixture.revoke();window.fixture.finishReader();});await page.waitForTimeout(80);assert.equal(posts.length,0);});
await run('failed practice submission preserves evidence for retry',async({page,posts})=>{await show(page,'L05',{course:code,lesson:one});await note(page).fill('My practice note');await send(page).click();await page.getByRole('alert').waitFor();assert.equal(await note(page).inputValue(),'My practice note');await send(page).click();await page.waitForFunction(()=>!!window.lastMessage);assert.equal(posts.length,2);assert.equal(posts[0].lesson,one);assert.deepEqual(posts[0],posts[1]);assert.equal(await note(page).inputValue(),'');});
await run('doubt history failure exposes retry and recovers teacher replies',async({page,getDoubtReads})=>{await show(page,'LNX01',{code});await page.getByRole('radio',{name:'Doubts',exact:true}).click();await page.getByRole('button',{name:'Try again',exact:true}).click();await page.getByText('Try the next step.',{exact:false}).waitFor();assert.equal(getDoubtReads(),2);});
}finally{await browser.close();}
const output={fixture:'actual mounted L04/L05/LNX01/R12, explicit synthetic API responses',passed:records.length,failed:0,records};
if(process.env.LEARN_EVIDENCE_FILE)fs.writeFileSync(process.env.LEARN_EVIDENCE_FILE,JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output,null,2));
