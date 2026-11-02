// Targeted R1/R2 verification; does not regenerate the original 63-image set.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.Q012E_PLAYWRIGHT_MODULE||'playwright');
const {default:AxeBuilder}=await import(process.env.Q012E_AXE_MODULE||'@axe-core/playwright');
const packaged=process.env.Q012E_CHROMIUM_MODULE?(await import(process.env.Q012E_CHROMIUM_MODULE)).default:null;
const browser=await chromium.launch({headless:true,...(packaged?{executablePath:await packaged.executablePath(),args:packaged.args}:{})});
const context=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'reduce'});const page=await context.newPage();
const output=process.env.Q012E_EVIDENCE_DIR||'docs/q012e/r1-evidence';await mkdir(output+'/screenshots',{recursive:true});
const results=[];const errors=[];const requests=[];
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()!=='GET'||!r.url().startsWith('http://127.0.0.1:5179'))requests.push({method:r.method(),url:r.url()});});
function luminance(rgb){const v=rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return v[0]*.2126+v[1]*.7152+v[2]*.0722;}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
async function inspectFields(state,width,theme){
 const controls=await page.locator('.qe-field input,.qe-field select,.qe-field textarea').evaluateAll(els=>els.map(el=>{const s=getComputedStyle(el);return {id:el.id,border:s.borderTopColor,fill:s.backgroundColor,adjacent:getComputedStyle(el.closest('.zk-card')).backgroundColor,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,invalid:el.getAttribute('aria-invalid')};}));
 assert.equal(controls.length,4);
 for(const c of controls){c.insideRatio=contrast(c.border,c.fill);c.outsideRatio=contrast(c.border,c.adjacent);assert.ok(c.insideRatio>=3&&c.outsideRatio>=3,JSON.stringify(c));if(state==='invalid')assert.equal(c.invalid,'true');}
 const bounds=await page.evaluate(()=>({body:document.body.scrollWidth,content:document.querySelector('.qe-public').scrollWidth}));assert.ok(bounds.body<=width&&bounds.content<=width);
 const audit=await new AxeBuilder({page}).include('.qe-public').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.equal(audit.violations.length,0,JSON.stringify(audit.violations));
 await page.evaluate(()=>{document.activeElement?.blur?.();window.scrollTo(0,0);});await page.screenshot({path:`${output}/screenshots/contact-${state}-${width}-${theme}.png`,fullPage:true});
 results.push({screen:'contact',state,width,theme,controls,axeViolations:0,horizontalOverflow:false});
}
try{
 for(const width of [390,768,1280,1440])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:900});await page.goto('http://127.0.0.1:5179/contact');if(theme==='dark')await page.getByRole('button',{name:'Switch to dark mode'}).click();
  assert.equal(await page.getByRole('button',{name:'Send unavailable'}).isDisabled(),true);await inspectFields('default',width,theme);
  await page.locator('#qe-name').focus();await page.keyboard.press('Tab');assert.equal(await page.locator('#qe-email').evaluate(el=>el===document.activeElement),true);
  const focus=await page.locator('#qe-email').evaluate(el=>{const s=getComputedStyle(el);return {style:s.outlineStyle,width:s.outlineWidth,color:s.outlineColor,offset:s.outlineOffset,adjacent:getComputedStyle(el.closest('.zk-card')).backgroundColor};});
  assert.equal(focus.style,'solid');assert.equal(focus.width,'3px');assert.equal(focus.offset,'3px');assert.ok(contrast(focus.color,focus.adjacent)>=3);
  results.push({screen:'contact',state:'keyboard-focus',width,theme,focus,ratio:contrast(focus.color,focus.adjacent)});
  await page.getByRole('button',{name:'Check inquiry locally'}).click();await page.getByRole('heading',{name:'Please check your inquiry'}).waitFor();
  await page.waitForFunction(()=>document.activeElement?.classList.contains('qe-error-summary'));await inspectFields('invalid',width,theme);
  console.log('PASS Contact default/error/focus',width,theme);
 }
 await page.getByRole('link',{name:'Enter a valid reply email address.'}).click();assert.equal(await page.locator('#qe-email').evaluate(el=>el===document.activeElement),true);
 await page.getByLabel('Support category').selectOption('Account');await page.getByLabel('Name',{exact:true}).fill('Demo User');await page.getByLabel('Reply email',{exact:true}).fill('demo@example.test');await page.getByLabel('How can we help?',{exact:true}).fill('Please help with my profile.');await page.getByLabel('I understand this inquiry cannot be sent yet.').check();await page.getByRole('button',{name:'Check inquiry locally'}).click();await page.getByText('Your inquiry passes the local checks.').waitFor();assert.equal(await page.getByRole('button',{name:'Send unavailable'}).isDisabled(),true);
 results.push({check:'Local validation, error-link focus, valid inquiry and disabled send preserved',pass:true});
 await page.setViewportSize({width:390,height:900});await page.goto('http://127.0.0.1:5179/faq?fixture=loading');
 const loading=page.getByText('Loading HOWDI guidance…');await loading.waitFor();assert.equal(await loading.isVisible(),true);assert.equal(await page.locator('.qe-faq').count(),0);
 await page.screenshot({path:`${output}/screenshots/state-loading-390-light.png`,fullPage:true});
 assert.equal(await loading.isVisible(),true,'Loading indicator must be present when capture completes');assert.equal(await page.locator('.qe-faq').count(),0);
 await page.evaluate(()=>window.__q012eReleaseKnowledge());await loading.waitFor({state:'hidden'});assert.equal(await page.locator('.qe-faq').count(),18);
 results.push({check:'Loading visible before and after capture; no article rows; release restores 18 questions',pass:true});
 for(const fixture of ['empty','error']){await page.goto('http://127.0.0.1:5179/faq?fixture='+fixture);await page.getByRole('heading',{name:fixture==='empty'?'No articles are available':'Guidance could not load'}).waitFor();if(fixture==='error'){await page.getByRole('button',{name:'Retry guidance'}).click();await page.getByRole('heading',{name:'Guidance could not load'}).waitFor();}}
 results.push({check:'FAQ empty, error and retry coverage preserved',pass:true});
 assert.equal(errors.length,0);assert.equal(requests.length,0);
 await writeFile(output+'/results.json',JSON.stringify({results,screenshots:17,runtimeErrors:errors,unexpectedRequests:requests},null,2));console.log('PASS 8 Contact width/theme combinations, 16 state audits, 8 keyboard-focus checks; 17 targeted captures');
}finally{await browser.close();}
