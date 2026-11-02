// Run with Q012E_PLAYWRIGHT_MODULE and Q012E_AXE_MODULE pointing at installed test-only modules.
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.Q012E_PLAYWRIGHT_MODULE||'playwright');
const {default:AxeBuilder}=await import(process.env.Q012E_AXE_MODULE||'@axe-core/playwright');
const output=process.env.Q012E_EVIDENCE_DIR||'docs/q012e/evidence';
await mkdir(output+'/screenshots',{recursive:true});
const packaged=process.env.Q012E_CHROMIUM_MODULE?(await import(process.env.Q012E_CHROMIUM_MODULE)).default:null;
const browser=await chromium.launch({headless:true,...(packaged?{executablePath:await packaged.executablePath(),args:packaged.args}:{})});
const context=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'reduce'});
const page=await context.newPage();const errors=[];const network=[];const checks=[];const audits=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:5179')&&!r.url().startsWith('data:'))network.push(r.url());});
const visit=async route=>{await page.goto('http://127.0.0.1:5179'+route);await page.locator('h1').waitFor();};
async function check(name,fn){await fn();checks.push(name);console.log('PASS',name);}
try {
 await check('Guest Help Center: search, empty, clear and category filters',async()=>{
  await visit('/help');await page.getByText('Loading HOWDI guidance…').waitFor({state:'hidden'});
  await page.getByRole('searchbox').fill('worker registration');await page.getByRole('link',{name:'How do I register as a worker?'}).waitFor();
  await page.getByRole('button',{name:'Privacy',exact:true}).click();await page.getByRole('heading',{name:'No matching questions'}).waitFor();
  await page.getByRole('button',{name:'Clear search and filters'}).click();await page.getByRole('link',{name:'What are HOWDI’s six pillars?'}).waitFor();
 });
 await check('FAQ deep link opens answer; feedback is local; related links work',async()=>{
  await visit('/faq#worker');const article=page.locator('#worker');await article.getByRole('button',{expanded:true}).waitFor();
  await article.getByRole('button',{name:'Not helpful',exact:true}).click();await article.getByText('Marked not helpful on this page only. Feedback has not been sent.').waitFor();
  await article.getByRole('link',{name:'Do I need a new account for each role?'}).click();await page.locator('#roles').getByRole('button',{expanded:true}).waitFor();
 });
 await check('FAQ keyword and topic combinations; browser back restores article',async()=>{
  await page.goBack();await page.locator('#worker').getByRole('button',{expanded:true}).waitFor();
  await page.getByRole('searchbox').fill('otp');await page.getByRole('button',{name:'Account',exact:true}).click();
  assert.ok(await page.locator('.qe-faq').count()>0);
  await page.getByRole('searchbox').fill('notfoundunicorn');await page.getByRole('heading',{name:'No matching questions'}).waitFor();
 });
 await check('Help Assistant gives FAQ sources and rejects unknown claims',async()=>{
  await visit('/help/assistant');await page.getByRole('button',{name:'Worker registration',exact:true}).click();
  await page.locator('.qe-log').getByRole('link',{name:'How do I register as a worker?'}).waitFor();
  await page.getByLabel('Your question').fill('guaranteed salary amount');await page.getByRole('button',{name:'Find FAQ guidance'}).click();
  await page.getByText(/I could not find a verified FAQ answer/).waitFor();
 });
 await check('Private entry never reaches rendered transcript; no provider requests',async()=>{
  await page.getByLabel('Your question').fill('OTP 123456');await page.getByRole('button',{name:'Find FAQ guidance'}).click();
  await page.getByText(/Your entry was not added/).waitFor();assert.equal(await page.locator('.qe-log').getByText('OTP 123456',{exact:true}).count(),0);
  assert.equal(await page.getByLabel('Your question').inputValue(),'');
 });
 await check('Assistant clearing, leaving and reload remove page-memory conversation',async()=>{
  await page.getByRole('button',{name:'Clear conversation'}).click();assert.equal(await page.locator('.qe-bubble').count(),0);
  await page.getByRole('button',{name:'OTP',exact:true}).click();await page.locator('.qe-log').getByRole('heading',{name:'FAQ sources'}).waitFor();
  await page.reload();assert.equal(await page.locator('.qe-bubble').count(),0);
 });
 await check('Contact invalid form announces summary and field links focus inputs',async()=>{
  await visit('/contact');await page.getByRole('button',{name:'Check inquiry locally'}).click();
  await page.getByRole('heading',{name:'Please check your inquiry'}).waitFor();
  assert.equal(await page.locator('.qe-error-summary').evaluate(el=>el===document.activeElement),true);
  await page.getByRole('link',{name:'Enter a valid reply email address.'}).click();assert.equal(await page.locator('#qe-email').evaluate(el=>el===document.activeElement),true);
 });
 await check('Contact valid draft has no send and no success/ticket fabrication',async()=>{
  await page.getByLabel('Support category').selectOption('Account');await page.getByLabel('Name',{exact:true}).fill('Demo User');
  await page.getByLabel('Reply email',{exact:true}).fill('demo@example.test');await page.getByLabel('How can we help?',{exact:true}).fill('I need help with my profile.');
  await page.getByLabel('I understand this inquiry cannot be sent yet.').check();await page.getByRole('button',{name:'Check inquiry locally'}).click();
  await page.getByText('Your inquiry passes the local checks.').waitFor();assert.equal(await page.getByRole('button',{name:'Send unavailable'}).isDisabled(),true);
  await page.getByRole('button',{name:'Clear fields'}).click();assert.equal(await page.getByLabel('Reply email',{exact:true}).inputValue(),'');
 });
 await check('Contact rejects a private code; fields remain locally editable',async()=>{
  await page.getByLabel('How can we help?',{exact:true}).fill('My OTP is 123456');await page.getByRole('button',{name:'Check inquiry locally'}).click();
  await page.getByText('Remove private codes, passwords and financial or contact details from the message.',{exact:true}).last().waitFor();
 });
 await check('Careers has no fabricated openings or recruitment action',async()=>{
  await visit('/careers');await page.getByRole('heading',{name:'No verified positions are published'}).waitFor();assert.equal(await page.getByRole('link',{name:/apply/i}).count(),0);
 });
 await check('Privacy is marked draft and section links target real headings',async()=>{
  await visit('/privacy-draft');await page.getByText('DRAFT — NOT A PUBLISHED POLICY',{exact:true}).waitFor();
  await page.getByRole('link',{name:'Retention',exact:true}).click();assert.equal(new URL(page.url()).hash,'#privacy-retention');
 });
 await check('Offline keeps bundled guidance usable with truthful retry',async()=>{
  await visit('/faq');await page.getByText('Loading HOWDI guidance…').waitFor({state:'hidden'});await context.setOffline(true);
  await page.getByText('You’re offline.',{exact:true}).waitFor();await page.getByRole('searchbox').fill('worker');assert.ok(await page.locator('#worker').count());
  await page.getByRole('button',{name:'Check connection'}).click();assert.ok(await page.getByText('You’re offline.',{exact:true}).isVisible());
  await context.setOffline(false);await page.getByText('You’re offline.',{exact:true}).waitFor({state:'hidden'});
 });
 await check('Knowledge loading, empty, error and retry are distinct',async()=>{
  for(const fixture of ['loading','empty','error']){
   await visit('/faq?fixture='+fixture);
   if(fixture==='loading'){
    const indicator=page.getByText('Loading HOWDI guidance…');await indicator.waitFor();
    assert.equal(await indicator.isVisible(),true);assert.equal(await page.locator('.qe-faq').count(),0);
    await page.screenshot({path:`${output}/screenshots/state-loading-390-light.png`,fullPage:true});
    assert.equal(await indicator.isVisible(),true,'Loading must remain present throughout capture');
    await page.evaluate(()=>window.__q012eReleaseKnowledge());await indicator.waitFor({state:'hidden'});continue;
   }
   if(fixture==='empty'){await page.getByRole('heading',{name:'No articles are available'}).waitFor();assert.equal(await page.getByText(/\d+ questions/).count(),0);}
   if(fixture==='error'){await page.getByRole('heading',{name:'Guidance could not load'}).waitFor();await page.getByRole('button',{name:'Retry guidance'}).click();await page.getByRole('heading',{name:'Guidance could not load'}).waitFor();}
   await page.screenshot({path:`${output}/screenshots/state-${fixture}-390-light.png`,fullPage:true});
  }
 });
 await check('Keyboard skip link moves focus into content',async()=>{
  await visit('/help');await page.getByRole('button',{name:'Switch to dark mode'}).focus();await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('link',{name:'Skip to content'}).evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');
  assert.equal(await page.locator('#qe-content').evaluate(el=>el===document.activeElement),true);
 });
 const screens={help:'/help',faq:'/faq#otp',assistant:'/help/assistant',about:'/about',careers:'/careers',contact:'/contact',privacy:'/privacy-draft'};
 for(const width of [390,768,1280,1440])for(const theme of ['light','dark'])for(const [name,route] of Object.entries(screens)){
  await page.setViewportSize({width,height:900});await visit(route);
  if(theme==='dark')await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await page.getByText('Loading HOWDI guidance…').waitFor({state:'hidden'});
  const overflow=await page.evaluate(()=>({body:document.body.scrollWidth,viewport:innerWidth,content:document.querySelector('.qe-public').scrollWidth}));
  assert.ok(overflow.body<=width && overflow.content<=width,JSON.stringify({name,width,theme,overflow}));
  const result=await new AxeBuilder({page}).include('.qe-public').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  audits.push({screen:name,width,theme,violations:result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))});
  await page.evaluate(()=>{document.activeElement?.blur?.();window.scrollTo(0,0);});
  await page.screenshot({path:`${output}/screenshots/${name}-${width}-${theme}.png`,fullPage:true});
 }
 assert.equal(network.length,0,'Unexpected external network requests');assert.equal(errors.length,0,'Runtime errors');
 const violations=audits.flatMap(a=>a.violations.map(v=>({...v,screen:a.screen,width:a.width,theme:a.theme})));
 await writeFile(output+'/browser-results.json',JSON.stringify({checks,audits,runtimeErrors:errors,externalRequests:network,screenshotCount:59},null,2));
 assert.equal(violations.length,0,JSON.stringify(violations,null,2));
 console.log(`${checks.length} interaction checks; ${audits.length} responsive/theme axe checks; 59 screenshots; no runtime errors or external requests.`);
}catch(error){await page.screenshot({path:output+'/failure.png',fullPage:true}).catch(()=>{});await writeFile(output+'/failure.json',JSON.stringify({error:String(error),checks,runtimeErrors:errors,externalRequests:network},null,2));throw error;}finally{await browser.close();}
