import assert from 'node:assert/strict';import fs from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out=process.env.EVIDENCE_DIR || '/tmp/cw2-shop-learn-browser';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});const results=[];
try {for(const width of [390,768,1280,1440]){
 const page=await browser.newPage({viewport:{width,height:950}}),errors=[],writes=[];let pending=true,mode='ok';
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,method=req.method();let data={status:'success'},status=200;
  if(method==='POST'){writes.push({p,token:req.headers()['x-howdi-admin-token'],body:req.postDataJSON()});if(p.endsWith('/decision')){if(mode==='conflict'){status=409;data={message:'Already decided'};}else {pending=false;data.review={code:'REV-AAAAAAAAAAAAAAAAAAAAAAAA',status:req.postDataJSON().status}}}}
  if(p==='/api/admin/staff/me')data.identity={type:'staff',display_name:'Synthetic reviewer',staff_code:'STF-DEMO',role:'operations'};
  if(p==='/api/admin/authz/whoami')data.grants=['shop.moderate','roles.review'].map(action=>({action,scope:'global'}));
  if(p==='/api/admin/shop/reviews'&&method==='GET')data.reviews=pending?[{code:'REV-AAAAAAAAAAAAAAAAAAAAAAAA',rating:5,text:'Synthetic delivered purchase review.',author:'Verified purchaser',created_at:'2026-11-12T09:00:00Z'}]:[];
  if(p==='/api/admin/v8/roles/applications'&&method==='GET')data.items=[{public_key:'RAP-AAAAAAAAAAAA',role:'teacher',label:'Teacher',fields:{subjects:'Pottery'},applicant:{display_name:'Synthetic teacher'},history:[],missing:[]}];
  if(p.endsWith('/decide'))data.application={status:'approved'};
  if(p.endsWith('/logout'))await new Promise(r=>setTimeout(r,150));
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto('http://127.0.0.1:5213/apps/admin/tests/browser/#/x/shop');await page.getByRole('heading',{name:'Shop reviews',exact:true}).waitFor();
 await page.getByLabel('Decision reason').fill('Synthetic review approved.');
 await page.evaluate(()=>{window.retained=adminFixture.handler('Approve review');adminFixture.switch('SYNTHETIC-B',{render:false});return window.retained()});assert.equal(writes.length,0);
 results.push({width,test:'retained A before B rerender',pass:true,posts:0});
 await page.evaluate(()=>adminFixture.switch('SYNTHETIC-B'));await page.getByLabel('Decision reason').fill('Synthetic review approved.');
 await page.screenshot({path:`${out}/shop-admin-${width}.png`,fullPage:true});
 assert(await page.getByRole('button',{name:'Approve review',exact:true}).evaluate(e=>e.getBoundingClientRect().height>=44));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.getByRole('button',{name:'Approve review',exact:true}).click();await page.getByText('Decision recorded in the review audit history.').waitFor();
 assert.equal(writes.length,1);assert.equal(writes[0].token,'SYNTHETIC-B');assert.equal(writes[0].body.status,'APPROVED');
 results.push({width,test:'current B approves and empty queue readback, layout and touch target',pass:true,posts:1});
 pending=true;mode='conflict';await page.evaluate(()=>adminFixture.switch('SYNTHETIC-B'));await page.getByLabel('Decision reason').fill('Reject synthetic review.');await page.getByRole('button',{name:'Reject review',exact:true}).click();await page.getByRole('alert').filter({hasText:'Another reviewer'}).waitFor();results.push({width,test:'concurrent decision conflict is truthful and recoverable',pass:true});
 await page.evaluate(()=>window.retained=adminFixture.handler('Approve review'));await page.getByRole('button',{name:/Account menu/}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();const before=writes.length;await page.evaluate(()=>window.retained());assert.equal(writes.length,before);results.push({width,test:'pending/completed logout retained action',pass:true,unauthorizedPosts:0});
 await page.evaluate(()=>{location.hash='#/roles';adminFixture.switch('SYNTHETIC-C')});await page.getByRole('button',{name:'Approve',exact:true}).waitFor();await page.evaluate(()=>{window.retained=adminFixture.handler('Approve');adminFixture.switch('SYNTHETIC-D',{render:false});return window.retained()});const teacherWrites=writes.filter(x=>x.p.endsWith('/decide'));assert.equal(teacherWrites.length,0);
 results.push({width,test:'existing Teacher role UI stale action is fenced',pass:true,posts:0});
 await page.evaluate(()=>adminFixture.switch('SYNTHETIC-D'));await page.getByRole('button',{name:'Approve',exact:true}).click();await page.getByRole('status').filter({hasText:'Decision recorded'}).waitFor();assert.equal(writes.filter(x=>x.p.endsWith('/decide')).length,1);results.push({width,test:'current staff Teacher approval dispatch',pass:true,posts:1});
 assert.deepEqual(errors,[]);results.push({width,test:'zero page errors',pass:true});await page.close();
}} finally {await browser.close();await fs.writeFile(`${out}/admin-results.json`,JSON.stringify(results,null,2));}console.log(JSON.stringify({pass:results.filter(x=>x.pass).length,fail:results.filter(x=>!x.pass).length}));
