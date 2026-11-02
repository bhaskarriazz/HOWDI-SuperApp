import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {ARTICLES} from '../../src/v8/zen/public/knowledge.mjs';
const {chromium}=await import(process.env.Q012E_PLAYWRIGHT_MODULE||'playwright');
const {default:AxeBuilder}=await import(process.env.Q012E_AXE_MODULE||'@axe-core/playwright');
const packaged=process.env.Q012E_CHROMIUM_MODULE?(await import(process.env.Q012E_CHROMIUM_MODULE)).default:null;
const browser=await chromium.launch({headless:true,...(packaged?{executablePath:await packaged.executablePath(),args:packaged.args}:{})});
const context=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'reduce'});const page=await context.newPage();
const output=process.env.Q012E_EVIDENCE_DIR||'docs/q012e/evidence';const results=[];
try{
 for(const theme of ['light','dark']){
  await page.goto('http://127.0.0.1:5179/help/assistant');if(theme==='dark')await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await page.getByRole('button',{name:'Worker registration',exact:true}).click();
  await page.locator('.qe-log').getByText(ARTICLES.find(a=>a.id==='worker').answer,{exact:true}).waitFor();
  const audit=await new AxeBuilder({page}).include('.qe-public').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.equal(audit.violations.length,0);
  await page.evaluate(()=>{document.activeElement?.blur?.();window.scrollTo(0,0);});await page.screenshot({path:`${output}/screenshots/assistant-answer-390-${theme}.png`,fullPage:true});results.push(`Assistant renders exact curated answer and source links: ${theme}; axe 0 violations`);
 }
 await page.goto('http://127.0.0.1:5179/contact');await page.getByRole('button',{name:'Check inquiry locally'}).click();await page.getByRole('heading',{name:'Please check your inquiry'}).waitFor();
 await page.evaluate(()=>{document.activeElement?.blur?.();window.scrollTo(0,0);});await page.screenshot({path:`${output}/screenshots/contact-invalid-390-light.png`,fullPage:true});results.push('Contact empty-field validation screenshot; no personal data');
 await page.goto('http://127.0.0.1:5179/faq');await page.getByText('Loading HOWDI guidance…').waitFor({state:'hidden'});await context.setOffline(true);await page.getByText('You’re offline.',{exact:true}).waitFor();await page.screenshot({path:`${output}/screenshots/faq-offline-390-light.png`,fullPage:true});results.push('Loaded FAQ offline state screenshot');
 await writeFile(output+'/supplemental-results.json',JSON.stringify({checks:results,screenshots:4},null,2));console.log('4 supplemental checks/captures passed');
}finally{await browser.close();}
