// Focused mounted regression: actual ZenHost, Shop product/bag and account transport.
// API responses are explicit synthetic fixtures; this does not claim hosted/PG acceptance.
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const carts=new Map(),writes=[];
const product={id:'101',name:'Synthetic handmade tote',description:'Synthetic fixture',price:{current:450},availability:{state:'in_stock'},variants:[],images:[],creator:{public_username:'synthetic.maker'}};
const line=q=>({productId:'101',variantId:null,quantity:q,name:product.name,unitPrice:450,status:'ok',maxQuantity:99,creator:product.creator});
await page.route('**/api/**',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
  const account=(req.headers().authorization || '').replace('Bearer SYNTHETIC-','');
  let cart=carts.get(account)||[],data={status:'success'};
  if(p==='/api/shop/cart' && method==='GET')data={...data,lines:cart};
  else if(p==='/api/shop/cart/items' && ['POST','PUT'].includes(method)){
    const b=req.postDataJSON();assert.equal(b.productId,'101');
    const quantity=method==='POST'?(cart[0]?.quantity||0)+b.quantity:b.quantity;
    cart=[line(quantity)];carts.set(account,cart);writes.push({account,method});data={...data,item:cart[0]};
  }else if(p==='/api/shop/cart/items/101' && method==='DELETE'){
    carts.set(account,[]);writes.push({account,method});
  }else if(p==='/api/shop/cart/validate')data={...data,lines:req.postDataJSON().items.map(i=>line(i.quantity))};
  else if(p==='/api/shop/catalogue/products/101')data={...data,product};
  else if(p==='/api/shop/catalogue/products')data={...data,products:[product]};
  else if(p==='/api/shop/wishlist')data={...data,ids:[],items:[]};
  else if(p.endsWith('/reviews'))data={...data,count:0,reviews:[]};
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
});
const show=(entry,params={})=>page.evaluate(({entry,params})=>fixture.show('shop',entry,params),{entry,params});
const quantity=async()=>page.getByRole('group',{name:`Quantity for ${product.name}`}).locator('span').innerText();
const results=[];
try{
  await page.goto(`${process.env.CW2_SHOP_URL || 'http://127.0.0.1:5235'}/tests/browser/shop-learn/`);
  await page.waitForFunction(()=>Boolean(window.fixture));
  await show('SH03',{id:'101'});
  await page.getByRole('button',{name:'Add to bag',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Bag, 1 items"]'));
  assert.equal(carts.get('a')[0].quantity,1);
  results.push('Product add persists through the account cart API');

  await page.reload();await page.waitForFunction(()=>Boolean(window.fixture));
  await show('SH04');await page.getByRole('button',{name:'Increase',exact:true}).waitFor();
  assert.equal(await quantity(),'1');
  await page.getByRole('button',{name:'Increase',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label^="Quantity for"]')?.textContent.includes('2'));
  assert.equal(carts.get('a')[0].quantity,2);
  results.push('Reload restores the account cart; quantity uses the persistent API');

  // The host intentionally resets module navigation after an account switch.
  // Re-enter explicitly, matching the existing fixture's account-boundary contract.
  await page.evaluate(()=>fixture.switch('b'));await show('SH01');await show('SH04');
  await page.getByText('Your bag is empty',{exact:true}).waitFor();
  assert.equal(carts.get('a')[0].quantity,2);assert.equal(carts.get('b')?.length||0,0);
  await page.evaluate(()=>fixture.switch('a'));await show('SH01');await show('SH04');
  await page.getByRole('button',{name:'Decrease',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label^="Quantity for"]')?.textContent.includes('1'));
  await page.getByRole('button',{name:'Decrease',exact:true}).click();
  await page.getByText('Your bag is empty',{exact:true}).waitFor();
  assert.deepEqual(carts.get('a'),[]);assert.equal(writes.at(-1).method,'DELETE');
  results.push('Account switch isolates the bag; decreasing to zero deletes the server line');
  assert.deepEqual(errors,[]);
  assert.equal(writes.length,4);
  const out=process.env.CW2_EVIDENCE_DIR || '/workspace/work/cw2-shop-learn-checks';await mkdir(out,{recursive:true});
  await writeFile(`${out}/shop-mounted-results.json`,JSON.stringify({width:390,results,pageErrors:errors,writes},null,2));
  console.log(JSON.stringify({passed:results.length,results,pageErrors:errors}));
}finally{await browser.close();}
