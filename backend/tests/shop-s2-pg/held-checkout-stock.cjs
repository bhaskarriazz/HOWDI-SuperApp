// Shop S2 HELD group — checkout and stock assertions (founder direction: held while Shop checkout is closed; do not delete).
// Every check here exercises the pricing-quote or order endpoint, or the stock those endpoints would move, and expects checkout
// to be open. They were moved VERBATIM from 01-product-actions.cjs (same fixtures, same order of checks). They are not run by
// default (run.cjs runs only NN-*.cjs); SHOP_RUN_HELD=1 runs them. While the closure is in force they fail with SHOP_FEATURE_DISABLED.
// The active closure proof for the same routes is in 01-product-actions.cjs ("S3 closure cannot be bypassed").
const L=require('./lib.cjs');
const {api,pool,check}=L;
const LEAK=/user_id|userId|howdi_id|master_id|identity_uuid|vendor_profile_id|vendorProfileId|vendor_code|vendorCode|owner_user|password/i;
const money=(n)=>Math.round(n*100)/100;

(async()=>{
  // ---------- fixtures ----------
  const asha=await L.mkUser('Asha Owner','asha_crochet');
  const sus=await L.mkUser('Sus Owner','sus_studio');
  const alice=await L.mkUser('Alice','alice_buyer');
  const bob=await L.mkUser('Bob','bob_buyer');
  const carol=await L.mkUser('Carol','carol_buyer');
  const admin=await L.mkAdmin();
  const vid=await L.mkVendor(asha,'Asha Crochet Studio');
  const svid=await L.mkVendor(sus,'Suspended Studio','suspended');

  const P={};
  P.simple=await L.mkProduct(vid,'Simple Tote',{price:500,stock:5});
  P.variant=await L.mkProduct(vid,'Variant Blanket',{price:900,stock:0});
  const vRed=await L.mkVariant(vid,P.variant,{colour:'Red',size:'S',price:800,stock:3});
  const vBlue=await L.mkVariant(vid,P.variant,{colour:'Blue',size:'M',price:0,stock:2});      // inherits product price 900
  const vGreen=await L.mkVariant(vid,P.variant,{colour:'Green',size:'L',price:850,stock:0});   // sold out
  const vOld=await L.mkVariant(vid,P.variant,{colour:'Old',size:'XL',price:100,stock:9,status:'inactive'});
  P.offer=await L.mkProduct(vid,'Offer Bag',{price:1000,stock:4,offer:{type:'percentage',value:20}});
  P.draft=await L.mkProduct(vid,'Draft Bag',{status:'draft'});
  P.archived=await L.mkProduct(vid,'Archived Bag',{archived_at:new Date()});
  P.scheduled=await L.mkProduct(vid,'Scheduled Bag',{published_at:new Date(Date.now()+86400000*30)});
  P.moderated=await L.mkProduct(vid,'Moderated Bag');
  P.suspended=await L.mkProduct(svid,'Suspended Vendor Bag');
  await pool.query(`INSERT INTO howdi_shop_product_moderation_v162c(product_id,seller_user_id,status,reason) VALUES($1,$2,'REJECTED','test')`,[P.moderated,asha.identity_uuid]);
  const hidden=[P.draft,P.archived,P.scheduled,P.moderated,P.suspended];
  const UNKNOWN='999999';
  let r;
  const cv=(items,extra={})=>api('POST','/api/shop/cart/validate',{body:{items,...extra}});
  const mod=(pid,body,opts={})=>api('POST',`/api/shop/v162c/products/${pid}/moderation`,{body,...opts});
  // ---------- purchase path: quote and order use the same resolver ----------
  const quote=(items,token=alice.token)=>api('POST','/api/orders/pricing-quote',{token,body:{items}});
  const order=(items,qt,key)=>api('POST','/api/orders',{token:alice.token,headers:{'idempotency-key':key},body:{items,quote_token:qt,payment_method:'COD'}});
  r=await api('POST','/api/orders/pricing-quote',{body:{items:[{product_id:P.simple,quantity:1}]}});
  check('quote without a session -> 401',r.status===401,r.status);
  for(const [label,id] of Object.entries({draft:P.draft,archived:P.archived,scheduled:P.scheduled,moderated:P.moderated,suspendedVendor:P.suspended})){
    r=await quote([{product_id:id,quantity:1}]);
    check(`quote refuses a ${label} product (409)`,r.status===409&&/unavailable/i.test(r.text),{status:r.status,text:r.text.slice(0,150)});
  }
  r=await quote([{product_id:P.variant,quantity:1}]);
  check('quote refuses a variant product without a variant',r.status===409&&/choose an option/i.test(r.text),r.text);
  r=await quote([{product_id:P.variant,variant_id:vOld,quantity:1}]);
  check('quote refuses an inactive variant',r.status===409,r.text);
  r=await quote([{product_id:P.variant,variant_id:vGreen,quantity:1}]);
  check('quote refuses a sold-out variant',r.status===409&&/out of stock/i.test(r.text),r.text);
  // parity: for every purchasable line, the quote subtotal equals the cart-validate line total
  const parity=[[{productId:P.simple,quantity:2},{product_id:P.simple,quantity:2}],
    [{productId:P.variant,variantId:vRed,quantity:2},{product_id:P.variant,variant_id:vRed,quantity:2}],
    [{productId:P.variant,variantId:vBlue,quantity:1},{product_id:P.variant,variant_id:vBlue,quantity:1}],
    [{productId:P.offer,quantity:3},{product_id:P.offer,quantity:3}]];
  for(const [cartLine,quoteLine] of parity){
    const c=(await cv([cartLine])).json.lines[0], q=await quote([quoteLine]);
    check(`price parity cart validate == pricing-quote for ${JSON.stringify(cartLine)}`,q.status===200&&money(q.json.pricing.subtotal)===money(c.lineTotal),{cart:c.lineTotal,quote:q.json&&q.json.pricing&&q.json.pricing.subtotal,text:q.text.slice(0,120)});
  }
  // stale-quote attack: quote first, hide the product, then try to place the order
  let q=await quote([{product_id:P.simple,quantity:1}]);
  await mod(P.simple,{status:'REJECTED'},{admin});
  r=await order([{product_id:P.simple,quantity:1}],q.json.quote_token,'stale-quote-attack-0001');
  const stockNow=Number((await pool.query(`SELECT stock FROM vendor_products WHERE id=$1`,[P.simple])).rows[0].stock);
  check('order path re-applies the visibility gate (product hidden after quoting)',r.status===409&&stockNow===5,{status:r.status,text:r.text.slice(0,150),stockNow});
  await mod(P.simple,{status:'APPROVED'},{admin});
  // variant order: option required at order time too
  q=await quote([{product_id:P.variant,variant_id:vRed,quantity:2}]);
  r=await order([{product_id:P.variant,quantity:2}],q.json.quote_token,'variant-missing-order-01');
  check('order without a variant for a variant product is refused',r.status===409,{status:r.status,text:r.text.slice(0,150)});
  const redStockBefore=Number((await pool.query(`SELECT stock FROM vendor_product_variants WHERE id=$1`,[vRed])).rows[0].stock);
  check('...and nothing was reserved',redStockBefore===3,redStockBefore);
  q=await quote([{product_id:P.variant,variant_id:vRed,quantity:2}]);
  r=await order([{product_id:P.variant,variant_id:vRed,quantity:2}],q.json.quote_token,'variant-good-order-0001');
  check('order for a chosen variant succeeds at the variant price',r.status===201&&r.json.order.items[0].unit_price===800&&r.json.order.subtotal===1600,r.text.slice(0,250));
  const after=(await pool.query(`SELECT (SELECT stock FROM vendor_product_variants WHERE id=$1) v,(SELECT stock FROM vendor_products WHERE id=$2) p`,[vRed,P.variant])).rows[0];
  check('variant stock is decremented and parent stock is the active-variant aggregate',after.v===1&&after.p===(1+2+0),after);
  r=await quote([{product_id:P.variant,variant_id:vRed,quantity:2}]);
  check('quote after the sale reports the remaining stock',r.status===409&&/only 1 left/i.test(r.text),r.text);
  r=await cv([{productId:P.variant,variantId:vRed,quantity:2}]);
  check('cart validate agrees (insufficient_stock, 1 available)',r.json.lines[0].status==='insufficient_stock'&&r.json.lines[0].available===1,r.json.lines[0]);
  // offer product order is charged the offer price
  q=await quote([{product_id:P.offer,quantity:1}]);
  r=await order([{product_id:P.offer,quantity:1}],q.json.quote_token,'offer-order-000000001');
  check('order for an offer product charges the offer price (800), matching what the shopper saw',r.status===201&&r.json.order.items[0].unit_price===800&&r.json.order.grand_total===800,r.text.slice(0,250));
  // simple product order end to end
  q=await quote([{product_id:P.simple,quantity:2}]);
  r=await order([{product_id:P.simple,quantity:2}],q.json.quote_token,'simple-order-00000001');
  const simpleStock=Number((await pool.query(`SELECT stock FROM vendor_products WHERE id=$1`,[P.simple])).rows[0].stock);
  check('simple order succeeds and decrements stock',r.status===201&&simpleStock===3&&r.json.order.subtotal===1000,{status:r.status,simpleStock});

  // ---------- review hardening: no free items, safe ids, campaign lines, lock order ----------
  const freeFlat=await L.mkProduct(vid,'Flat Offer Free',{price:300,offer:{type:'flat',value:500}});
  const zeroPrice=await L.mkProduct(vid,'Unpriced Item',{price:0});
  r=await quote([{product_id:freeFlat,quantity:1}]);
  check('quote refuses an item an offer would make free (409)',r.status===409,{status:r.status,text:r.text.slice(0,150)});
  r=await quote([{product_id:zeroPrice,quantity:1}]);
  check('quote refuses an unpriced item (409)',r.status===409,{status:r.status,text:r.text.slice(0,150)});
  r=await order([{product_id:freeFlat,quantity:1}],'x'.repeat(24),'free-item-order-00001');
  check('order refuses a would-be-free item and creates nothing for it',r.status!==201&&r.status<500,{status:r.status,text:r.text.slice(0,150)});
  const freeStock=Number((await pool.query(`SELECT stock FROM vendor_products WHERE id=$1`,[freeFlat])).rows[0].stock);
  check('...and reserves no stock',freeStock===5,freeStock);
  // huge ids never reach the ::bigint cast
  for(const huge of [1e21,'1e21',99999999999999999999,Number.MAX_SAFE_INTEGER+2]){
    const body=`{"items":[{"product_id":${typeof huge==='string'?JSON.stringify(huge):String(huge)},"quantity":1}]}`;
    let rr=await api('POST','/api/orders/pricing-quote',{token:alice.token,body});
    check(`quote with a huge id ${huge} -> 409, no database error text`,rr.status===409&&!/bigint|invalid input|out of range|syntax/i.test(rr.text),{status:rr.status,text:rr.text.slice(0,150)});
    rr=await api('POST','/api/orders',{token:alice.token,headers:{'idempotency-key':'huge-id-order-'+String(huge).replace(/\W/g,'')+'-000'},body:`{"items":[{"product_id":${typeof huge==='string'?JSON.stringify(huge):String(huge)},"quantity":1}],"quote_token":"${'q'.repeat(24)}","payment_method":"COD"}`});
    check(`order with a huge id ${huge} is refused without a 500`,rr.status>=400&&rr.status<500&&!/bigint|invalid input|out of range/i.test(rr.text),{status:rr.status,text:rr.text.slice(0,150)});
  }
  // a Vibe-campaign line is priced on the list price (no stacked vendor offer)
  r=await quote([{product_id:P.offer,quantity:1}]);
  const plainSub=r.json&&r.json.pricing&&r.json.pricing.subtotal;
  r=await quote([{product_id:P.offer,quantity:1,vibe_attribution:{vibeId:'00000000-0000-0000-0000-000000000001'}}]);
  check('plain offer line quotes at the offer price, a campaign-attributed line at the list price',plainSub===800&&r.status===200&&r.json.pricing.subtotal===1000,{plainSub,status:r.status,text:r.text.slice(0,200)});
  // opposite-order carts on the same products never deadlock
  const dA=await L.mkProduct(vid,'Deadlock A',{price:100,stock:50}),dB=await L.mkProduct(vid,'Deadlock B',{price:200,stock:50});
  const ab=[{product_id:dA,quantity:1},{product_id:dB,quantity:1}],ba=[{product_id:dB,quantity:1},{product_id:dA,quantity:1}];
  const runs=[];
  for(let i=0;i<8;i++){
    const items=i%2?ba:ab,qi=await quote(items);
    runs.push(order(items,qi.json.quote_token,'deadlock-order-'+String(i).padStart(6,'0')));
  }
  const done=await Promise.all(runs);
  check('8 concurrent opposite-order carts all succeed (no deadlock 500)',done.every((x)=>x.status===201),done.map((x)=>x.status));
  const dStock=(await pool.query(`SELECT id,stock FROM vendor_products WHERE id=ANY($1::bigint[]) ORDER BY id`,[[dA,dB]])).rows.map((x)=>x.stock);
  check('...and each product lost exactly 8 units',dStock.every((x)=>x===42),dStock);
  await L.finish('shop-s2 HELD checkout and stock (feature closed; run with SHOP_RUN_HELD=1)');
})().catch(e=>{console.log('CRASH '+(e&&e.stack||e));process.exit(1);});
