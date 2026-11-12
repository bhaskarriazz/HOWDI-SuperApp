// Focused browser fixtures for actual ZenHost + Shop/Learn screens. API persistence is tested separately on PG16.
import assert from 'node:assert/strict';import fs from 'node:fs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const target=process.env.MODULE_TARGET || 'shop',base=process.env.FIXTURE_BASE || 'http://127.0.0.1:5203';
const out=process.env.EVIDENCE_DIR;if(!out)throw Error('EVIDENCE_DIR required');fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
const rows=[],errors=[];
const item='12345678-1234-1234-1234-123456789abc',order='12345678-1234-1234-1234-123456789def',crs='CRS-ABCDEF123456';
const product={id:'987654',name:'Synthetic mug',images:[],variants:[],price:{current:100},availability:{state:'in_stock'},creator:{public_username:'synthetic_maker'},reviews:{count:0,average:0}};
async function fresh(name,run,width=390) {
 if(process.env.FOCUS_WIDTH && width!==Number(process.env.FOCUS_WIDTH))return;
 if(process.env.FOCUS_CASE && !name.includes(process.env.FOCUS_CASE))return;
 const p=await browser.newPage({viewport:{width,height:1000}});const dispatch=[];let mode='ok',saved=[];p.setDefaultTimeout(15000);
 p.on('pageerror',e=>errors.push({name,message:e.message}));
 await p.route('**/api/**',async r=>{
  const req=r.request(),path=new URL(req.url()).pathname,who=req.headers().authorization?.endsWith('-b')?'b':'a';
  if(req.method()!=='GET')dispatch.push({path,method:req.method(),account:who,body:req.postDataJSON()});
  if(mode==='write-error' && req.method()!=='GET')return r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({status:'error',message:'Synthetic report unavailable'})});
  if(mode==='error' && req.method()==='GET')return r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({status:'error',message:'Synthetic recoverable outage'})});
  if(mode==='slow' && req.method()==='GET')await new Promise(resolve=>setTimeout(resolve,700));
  let data={status:'success'};
  if(path==='/api/shop/wishlist')Object.assign(data,{ids:saved,items:saved.length?[product]:[],unavailableCount:0});
  else if(path==='/api/shop/wishlist/987654'){if(req.method()==='PUT')saved=['987654'];if(req.method()==='DELETE')saved=[];}
  else if(path.endsWith('/cart/validate'))data.lines=[{status:'ok',unitPrice:100}];
  else if(path==='/api/shop/reviews')data.review={code:'REV-SYNTHETIC',status:'PENDING'};
  else if(path==='/api/vendor/me')data.vendor={businessName:'Synthetic seller',status:'active'};
  else if(path==='/api/vendor/orders')data.orders=[];
  else if(path==='/api/vendor/products')data.products=[];
  else if(path==='/api/orders/me')data.orders=[{id:order,status:'delivered',created_at:'2026-11-12T09:00:00Z',items:[{id:item,product_name:'Synthetic mug',product_id:'987654',fulfillment_status:'DELIVERED'}]}];
  else if(path.endsWith('/products/987654'))data.product=product;
  else if(path.includes('/catalogue'))Object.assign(data,{products:mode==='empty'?[]:[product],categories:[]});
  else if(path==='/api/v8/learn/me')Object.assign(data,{active:[],completed:[]});
  else if(path.endsWith('/teach'))Object.assign(data,{items:[{public_key:crs,title:who+' synthetic pottery',status:'draft',learners:1,lessons:1,earned:0}],categories:['Cooking'],levels:['beginner']});
  else if(path.endsWith('/work') && req.method()==='GET')data.work=[{ref:'WRK-ABCDEF123456',lesson:{title:'Synthetic practice'},learner:{public_username:'synthetic_learner'},status:'SUBMITTED',note:'Practice note',has_file:false}];
  else if(path.endsWith('/teach/doubts'))data.doubts=[{public_key:'DBT-ABCDEF',question:'How do I start?',learner:{public_username:'synthetic_learner'},course:{title:'Pottery'},status:'open'}];
  else if(path.endsWith('/teach/doubts/DBT-ABCDEF'))data.doubt={public_key:'DBT-ABCDEF',question:'How do I start?',thread:[{from:'learner',body:'Can you explain?'}]};
  else if(path.endsWith('/teach/batches'))data.batches=[{public_key:'BCH-ABCDEF',title:'Synthetic scheduled pottery',status:'open',capacity:10,enrolled:1,start_date:'2026-11-15',start_time:'16:00',minutes:45}];
  else if(path===`/api/v8/learn/courses/${crs}`)data.course={public_key:crs,title:'Synthetic pottery',free:true,enrolled:false,modules:[],category:'Cooking',language:'English',learners:0};
  else if(path.endsWith('/courses'))Object.assign(data,{items:mode==='empty'?[]:[{public_key:crs,title:'Synthetic pottery',free:true,lessons:1,teacher:{public_username:'synthetic_teacher'}}],categories:[]});
  return r.fulfill({contentType:'application/json',body:JSON.stringify(data)});
 });
 try{await p.goto(base+'/tests/browser/shop-learn/',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.fixture);await p.locator('[data-testid="SH01"]').waitFor({state:'attached'});await run(p,dispatch,v=>mode=v);rows.push({name,result:'PASS',width});console.log('PASS '+name+' '+width);}
 catch(e){rows.push({name,result:'FAIL',width,error:e.message});console.log('FAIL '+name+' '+width+' '+e.message);}finally{await p.close();}
}
async function show(p,screen){await p.evaluate(({target,screen,order,crs})=>fixture.show(target,screen,{id:'987654',orderId:order,code:crs}),{target,screen,order,crs});await p.locator(`[data-testid="${screen}"]`).waitFor({state:"attached"});}
async function readyReview(p){await show(p,'SH08');await p.getByRole('radio',{name:'5 stars',exact:true}).click();await p.getByRole('textbox',{name:'Your review'}).fill('A useful synthetic mug.');}
const writes=d=>d.filter(x=>x.path!=='/api/shop/cart/validate');
if(target==='shop') {
 for(const w of [390,768,1280,1440])await fresh('Shop review rendered, accessible rating, no horizontal clipping',async p=>{
  await readyReview(p);await p.screenshot({path:`${out}/shop-review-${w}.png`,fullPage:true});assert(await p.getByRole('button',{name:'Post review',exact:true}).isEnabled());
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.getByRole('button',{name:'Post review',exact:true}).click();await p.getByText('Review received for moderation.',{exact:false}).waitFor();
 },w);
 for(const transition of ['before-render','after-render','pending-logout','logout','unmount','refresh'])await fresh('Review dispatch boundary '+transition,async(p,d)=>{
  await readyReview(p);await p.evaluate(()=>window.retained=fixture.handler('Post review'));
  await p.evaluate(t=>{if(t==='unmount')fixture.unmount();else if(t==='pending-logout')fixture.pendingLogout();else fixture.switch(t==='logout'?null:t==='refresh'?'a':'b',{commit:t!=='before-render',refresh:t==='refresh'});},transition);
  await p.evaluate(()=>retained());await p.waitForTimeout(100);
  assert.equal(writes(d).length,transition==='refresh'?1:0);if(transition==='refresh')assert.equal(writes(d)[0].account,'a');
 });
 await fresh('Current B review sends once with B credentials',async(p,d)=>{await p.evaluate(()=>fixture.switch('b'));await readyReview(p);await p.getByRole('button',{name:'Post review',exact:true}).click();await p.getByText('Review received for moderation.',{exact:false}).waitFor();assert.equal(writes(d).length,1);assert.equal(writes(d)[0].account,'b');});
 await fresh('Stale add-to-bag does not cross account before rerender',async(p,d)=>{await show(p,'SH03');await p.getByRole('button',{name:'Add to bag',exact:true}).waitFor();await p.evaluate(()=>{window.retained=fixture.handler('Add to bag');fixture.switch('b',{commit:false});});await p.evaluate(()=>retained());assert.equal(d.length,0);assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('howdi.zen.shop.bag.v2:')).length),0);});
 await fresh('Confirmed guest retains read-only cart validation',async(p,d)=>{await p.evaluate(()=>fixture.switch(null));await show(p,'SH03');await p.getByRole('button',{name:'Add to bag',exact:true}).click();await p.waitForTimeout(100);assert.equal(d.length,1);assert.equal(d[0].path,'/api/shop/cart/validate');assert.equal(writes(d).length,0);});
} else {
 for(const w of [390,768,1280,1440])await fresh('Teacher actual workspace tabs and responsive layout',async p=>{
  await show(p,'LNT01');await p.getByRole('tab',{name:'Learner Practice Review',exact:false}).click();await p.getByText('Synthetic practice',{exact:true}).waitFor();
  await p.screenshot({path:`${out}/learn-teacher-${w}.png`,fullPage:true});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.getByRole('tab',{name:'Doubts Inbox',exact:false}).click();await p.getByText('Can you explain?',{exact:false}).waitFor();
  await p.getByRole('tab',{name:'Live Classes',exact:false}).click();await p.getByText('Synthetic scheduled pottery',{exact:true}).waitFor();
 },w);
 for(const transition of ['before-render','after-render','pending-logout','logout','unmount','refresh'])await fresh('Teacher review dispatch boundary '+transition,async(p,d)=>{
  await show(p,'LNT01');await p.getByRole('tab',{name:'Learner Practice Review',exact:false}).click();await p.getByText('Synthetic practice',{exact:true}).waitFor();
  await p.evaluate(()=>window.retained=fixture.handler('✓ Approve (Write to Skill Passport)'));
  await p.evaluate(t=>{if(t==='unmount')fixture.unmount();else if(t==='pending-logout')fixture.pendingLogout();else fixture.switch(t==='logout'?null:t==='refresh'?'a':'b',{commit:t!=='before-render',refresh:t==='refresh'});},transition);
  await p.evaluate(()=>retained());await p.waitForTimeout(100);assert.equal(writes(d).length,transition==='refresh'?1:0);
 });
 await fresh('Teacher reply sends real body contract and confirmed reload',async(p,d)=>{await show(p,'LNT01');await p.getByRole('tab',{name:'Doubts Inbox',exact:false}).click();await p.getByRole('textbox',{name:'Reply to synthetic_learner'}).fill('Start with clay.');await p.getByRole('button',{name:'Reply',exact:true}).click();await p.waitForTimeout(200);assert.equal(writes(d).length,1);assert.equal(writes(d)[0].body.body,'Start with clay.');});
}
if(target==='shop') {
 for(const width of [390,768,1280,1440])await fresh('Seller existing workspace and inventory remain responsive',async p=>{await show(p,'BZ02');await p.getByText('Synthetic seller',{exact:true}).waitFor();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:`${out}/shop-seller-${width}.png`,fullPage:true});},width);
 await fresh('Seller retained publish action sends zero writes',async(p,d)=>{
   await p.evaluate(()=>fixture.show('shop','BZ04',{product:{id:'987654',name:'Synthetic mug',price:100,stock:5,imageUrls:[],sku:'CW2-SYNTHETIC'}}));
   await p.getByRole('button',{name:'Save changes',exact:true}).waitFor();
   await p.evaluate(()=>{window.retained=fixture.handler('Save changes');fixture.switch('b',{commit:false});});await p.evaluate(()=>retained());assert.equal(writes(d).length,0);
 });
 await fresh('Wishlist save, remove and dedicated list',async(p,d)=>{await show(p,'SH03');await p.getByRole('button',{name:'Save to wishlist',exact:true}).click();await p.getByRole('button',{name:'Remove from wishlist',exact:true}).waitFor();await show(p,'SH13');await p.getByRole('button',{name:'Synthetic mug, ₹100',exact:false}).waitFor();await show(p,'SH03');await p.getByRole('button',{name:'Remove from wishlist',exact:true}).click();await p.getByRole('button',{name:'Save to wishlist',exact:true}).waitFor();assert.deepEqual(writes(d).map(x=>x.method),['PUT','DELETE']);});
 await fresh('Wishlist stale callback sends zero writes',async(p,d)=>{await show(p,'SH03');await p.getByRole('button',{name:'Save to wishlist',exact:true}).waitFor();await p.evaluate(()=>{window.retained=fixture.handler('Save to wishlist');fixture.switch('b',{commit:false});});await p.evaluate(()=>retained());assert.equal(writes(d).length,0);});
} else {
 for(const width of [390,768,1280,1440])await fresh('Teacher keyboard tabs and contained course dialog',async p=>{
   await show(p,'LNT01');const tabs=p.getByRole('tab');await tabs.first().focus();await p.keyboard.press('ArrowRight');assert.equal(await tabs.nth(1).getAttribute('aria-selected'),'true');
   await p.getByRole('button',{name:'Create Course',exact:true}).click();const dialog=p.getByRole('dialog',{name:'Create a course',exact:true});await dialog.waitFor();await dialog.getByRole('textbox').first().fill('A private draft');
   await p.evaluate(()=>fixture.switch('a',{refresh:true}));assert.equal(await dialog.getByRole('textbox').first().inputValue(),'A private draft');
   await p.keyboard.press('Shift+Tab');assert(await dialog.evaluate(el=>el.contains(document.activeElement)));
   await p.screenshot({path:`${out}/learn-course-dialog-${width}.png`,fullPage:true});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await p.evaluate(()=>fixture.switch('b'));assert.equal(await p.getByRole('dialog').count(),0);assert.equal(await p.locator('input').evaluateAll(ns=>ns.filter(n=>n.value==='A private draft').length),0);
 },width);
}
await fresh('Private entry snapshot is discarded across accounts',async p=>{
 if(target==='shop') { await p.evaluate(()=>fixture.show('shop','BZ04',{product:{id:'987654',name:'A PRIVATE INVENTORY SEED',price:100,stock:5,imageUrls:[]}}));await p.getByRole('textbox',{name:'Name',exact:true}).waitFor(); }
 else await show(p,'LNT01');
 await p.evaluate(()=>fixture.switch('b'));await p.locator(`[data-testid="${target==='shop'?'SH01':'L01'}"]`).waitFor({state:'attached'});
 assert(!(await p.locator('body').innerText()).includes('A PRIVATE INVENTORY SEED'));assert.equal(await p.locator('input').evaluateAll(ns=>ns.filter(n=>n.value==='A PRIVATE INVENTORY SEED').length),0);
});
for(const width of [390,768,1280,1440])await fresh('Report dialog, approved reasons and responsive submission',async(p,d)=>{
 await show(p,target==='shop'?'SH03':'L04');const reportLink=p.getByRole('button',{name:`Report ${target==='shop'?'product':'course'}`,exact:true});assert(await reportLink.evaluate(el=>el.getBoundingClientRect().height>=44));await reportLink.click();
 await p.getByRole('radio',{name:'Self-harm or suicide',exact:true}).check();assert(await p.getByRole('radio',{name:'Self-harm or suicide',exact:true}).evaluate(el=>el.closest('label').getBoundingClientRect().height>=44));await p.getByRole('textbox',{name:'Report details'}).fill('Synthetic private report details.');
 await p.screenshot({path:`${out}/${target}-report-${width}.png`,fullPage:true});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.getByRole('button',{name:'Submit report',exact:true}).click();await p.getByRole('dialog',{name:'Report received',exact:true}).waitFor();
 assert.equal(writes(d).length,1);assert.equal(writes(d)[0].body.reason,'SELF_HARM');assert.equal(writes(d)[0].body.entityType,target==='shop'?'PRODUCT':'COURSE');assert(!('userId' in writes(d)[0].body));
},width);
for(const transition of ['before-render','pending-logout'])await fresh('Report stale dispatch boundary '+transition,async(p,d)=>{
 await show(p,target==='shop'?'SH03':'L04');await p.getByRole('button',{name:`Report ${target==='shop'?'product':'course'}`,exact:true}).click();await p.getByRole('radio',{name:'Spam or misleading',exact:true}).check();
 await p.evaluate(()=>window.retained=fixture.handler('Submit report'));await p.evaluate(t=>t==='pending-logout'?fixture.pendingLogout():fixture.switch('b',{commit:false}),transition);await p.evaluate(()=>retained());assert.equal(writes(d).length,0);
});
await fresh('Report failure remains truthful and can retry',async(p,d,setMode)=>{
 await show(p,target==='shop'?'SH03':'L04');await p.getByRole('button',{name:`Report ${target==='shop'?'product':'course'}`,exact:true}).click();await p.getByRole('radio',{name:'Spam or misleading',exact:true}).check();
 setMode('write-error');await p.getByRole('button',{name:'Submit report',exact:true}).click();await p.getByText('Synthetic report unavailable',{exact:true}).waitFor();assert.equal(await p.getByRole('dialog',{name:'Report received',exact:true}).count(),0);
 setMode('ok');await p.getByRole('button',{name:'Submit report',exact:true}).click();await p.getByRole('dialog',{name:'Report received',exact:true}).waitFor();assert.equal(writes(d).length,2);
});
await fresh('Hydration never uses guest access',async(p,d)=>{if(target==='learn')await show(p,'L01');await p.evaluate(()=>fixture.hydrate());await p.getByText('Restoring your session…',{exact:true}).waitFor();assert.equal(writes(d).length,0);});
await fresh('Recoverable outage, retry, loading and empty state',async(p,d,setMode)=>{
 setMode('error');await show(p,target==='shop'?'SH02':'L01');await p.getByRole('button',{name:'Try again',exact:true}).first().waitFor();
 setMode('slow');await p.getByRole('button',{name:'Try again',exact:true}).first().click();await p.waitForTimeout(80);assert(await p.locator('[aria-busy="true"]').count()>0);
 await p.waitForTimeout(800);setMode('empty');await p.evaluate(()=>fixture.switch('b'));await p.waitForTimeout(200);assert(await p.getByText(target==='shop'?'No matches':'No free courses here yet',{exact:true}).count()>0);
});
await browser.close();const result={target,rows,browserErrors:errors,pass:rows.filter(r=>r.result==='PASS').length,fail:rows.filter(r=>r.result==='FAIL').length};fs.writeFileSync(`${out}/${target}-mounted-results.json`,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));if(result.fail||errors.length)process.exitCode=1;
