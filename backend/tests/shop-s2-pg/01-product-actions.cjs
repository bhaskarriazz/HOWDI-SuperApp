// Shop S2 — Product Actions & Purchase-Path Integrity, against a real server + real PostgreSQL.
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

  // ---------- catalogue baseline: what shoppers can see ----------
  const list=await api('GET','/api/shop/catalogue/products?limit=48');
  const listedIds=(list.json.products||[]).map(p=>p.id).sort();
  check('catalogue lists exactly the visible products',JSON.stringify(listedIds)===JSON.stringify([P.simple,P.variant,P.offer].sort()),listedIds);
  const offerCard=(list.json.products||[]).find(p=>p.id===P.offer);
  check('catalogue shows the vendor-offer price (800)',offerCard&&offerCard.price.current===800,offerCard&&offerCard.price);
  const detail=await api('GET',`/api/shop/catalogue/products/${P.variant}`);
  const blueOpt=(detail.json.product.variants||[]).find(v=>v.id===vBlue);
  check('variant without own price inherits product price in the catalogue (never ₹0)',blueOpt&&blueOpt.price.current===900,blueOpt&&blueOpt.price);

  // ---------- cart validation (public) ----------
  const cv=(items,extra={})=>api('POST','/api/shop/cart/validate',{body:{items,...extra}});
  let r=await cv([{productId:P.simple,quantity:2}]);
  check('cart validate: simple product ok, no login needed',r.status===200&&r.json.lines[0].status==='ok'&&r.json.lines[0].unitPrice===500&&r.json.lines[0].lineTotal===1000,r.text);
  check('cart validate: summary totals',r.json.summary.subtotal===1000&&r.json.summary.itemCount===2&&r.json.summary.allOk===true,r.json.summary);
  check('cart validate: response leaks no internal ids',!LEAK.test(r.text),r.text.slice(0,300));
  r=await cv([{productId:P.simple,quantity:6}]);
  check('cart validate: more than stock -> insufficient_stock with available',r.json.lines[0].status==='insufficient_stock'&&r.json.lines[0].available===5,r.json.lines[0]);
  r=await cv([{productId:P.variant,quantity:1}]);
  check('cart validate: variant product without a variant -> variant_required (parent stock is never used)',r.json.lines[0].status==='variant_required',r.json.lines[0]);
  r=await cv([{productId:P.variant,variantId:vRed,quantity:1}]);
  check('cart validate: red variant ok at its own price',r.json.lines[0].status==='ok'&&r.json.lines[0].unitPrice===800&&r.json.lines[0].variantLabel==='Red / S',r.json.lines[0]);
  r=await cv([{productId:P.variant,variantId:vBlue,quantity:2}]);
  check('cart validate: variant with price 0 is charged the product price',r.json.lines[0].status==='ok'&&r.json.lines[0].unitPrice===900&&r.json.lines[0].lineTotal===1800,r.json.lines[0]);
  r=await cv([{productId:P.variant,variantId:vGreen,quantity:1}]);
  check('cart validate: sold-out variant -> out_of_stock',r.json.lines[0].status==='out_of_stock',r.json.lines[0]);
  r=await cv([{productId:P.variant,variantId:vOld,quantity:1}]);
  check('cart validate: inactive variant is indistinguishable from a missing one',r.json.lines[0].status==='variant_unavailable',r.json.lines[0]);
  r=await cv([{productId:P.simple,variantId:vRed,quantity:1}]);
  check('cart validate: a variant of a different product is refused',r.json.lines[0].status==='variant_unavailable',r.json.lines[0]);
  r=await cv([{productId:P.offer,quantity:1}]);
  check('cart validate: vendor offer is the purchase price',r.json.lines[0].unitPrice===800&&r.json.lines[0].listPrice===1000&&r.json.lines[0].onOffer===true,r.json.lines[0]);
  const unknownMsg=(await cv([{productId:UNKNOWN,quantity:1}])).json.lines[0];
  for(const [label,id] of Object.entries({draft:P.draft,archived:P.archived,scheduled:P.scheduled,moderated:P.moderated,suspendedVendor:P.suspended})){
    r=await cv([{productId:id,quantity:1}]);
    const line=r.json.lines[0];
    check(`cart validate: ${label} product is unavailable and looks exactly like an unknown id`,line.status==='unavailable'&&line.message===unknownMsg.message&&!line.name&&!line.unitPrice&&!('creator' in line),line);
  }
  r=await cv([{productId:P.simple,quantity:1},{productId:P.draft,quantity:1}]);
  check('cart validate: mixed cart reports per line and allOk=false',r.json.lines[0].status==='ok'&&r.json.lines[1].status==='unavailable'&&r.json.summary.allOk===false&&r.json.summary.subtotal===500,r.json.summary);
  const bad=[
    ['not an object',[]],['unknown top-level field',{items:[{productId:P.simple}],userId:1}],['no items',{items:[]}],
    ['too many lines',{items:Array.from({length:31},()=>({productId:P.simple,quantity:1}))}],
    ['bad product id',{items:[{productId:'1e3'}]}],['sql-ish product id',{items:[{productId:"1;DROP TABLE users"}]}],
    ['bad variant id',{items:[{productId:P.simple,variantId:'x'}]}],['quantity 0',{items:[{productId:P.simple,quantity:0}]}],
    ['quantity 100',{items:[{productId:P.simple,quantity:100}]}],['fractional quantity',{items:[{productId:P.simple,quantity:1.5}]}],
    ['client-supplied price',{items:[{productId:P.simple,quantity:1,price:1}]}],['client-supplied vendor',{items:[{productId:P.simple,quantity:1,vendorId:1}]}],
  ];
  for(const [label,body] of bad){
    const x=await api('POST','/api/shop/cart/validate',{body:Array.isArray(body)?JSON.stringify(body):body});
    check(`cart validate rejects: ${label}`,x.status===400&&x.json&&x.json.status==='error',{status:x.status,text:x.text.slice(0,120)});
  }
  r=await api('POST','/api/shop/cart/validate',{body:'{not json'});
  check('cart validate: malformed JSON is a clean 400',r.status===400,r.status);

  // ---------- wishlist (session-authoritative) ----------
  r=await api('GET','/api/shop/wishlist');
  check('wishlist GET needs a session',r.status===401,r.status);
  r=await api('PUT',`/api/shop/wishlist/${P.simple}`);
  check('wishlist PUT needs a session',r.status===401,r.status);
  r=await api('DELETE',`/api/shop/wishlist/${P.simple}`);
  check('wishlist DELETE needs a session',r.status===401,r.status);
  r=await api('PUT',`/api/shop/wishlist/${P.simple}`,{token:alice.token,body:{userId:bob.id,user_id:bob.id,customerId:bob.id,product:{name:'HACKED',price:1,id:'x'}}});
  check('wishlist PUT saves for the SESSION user even if the client names someone else',r.status===200&&r.json.saved===true&&r.json.productId===P.simple,r.text.slice(0,200));
  check('wishlist PUT response is a catalogue card without internal ids',r.json.item&&r.json.item.name==='Simple Tote'&&!LEAK.test(JSON.stringify(r.json)),r.text.slice(0,300));
  let rows=(await pool.query(`SELECT user_id,product_id,product_name,product_data FROM user_wishlist WHERE product_id=$1`,[P.simple])).rows;
  check('wishlist stored exactly one row for alice, with server-derived name and no client blob',rows.length===1&&Number(rows[0].user_id)===alice.id&&rows[0].product_name==='Simple Tote'&&JSON.stringify(rows[0].product_data)==='{}',rows);
  await api('PUT',`/api/shop/wishlist/${P.simple}`,{token:alice.token});
  rows=(await pool.query(`SELECT 1 FROM user_wishlist WHERE user_id=$1`,[alice.id])).rows;
  check('wishlist PUT is idempotent',rows.length===1,rows.length);
  r=await api('GET','/api/shop/wishlist',{token:alice.token});
  check('wishlist GET returns alice\'s live card + ids',r.status===200&&r.json.count===1&&r.json.ids[0]===P.simple&&r.json.items[0].price.current===500&&r.json.unavailableCount===0&&!LEAK.test(r.text),r.text.slice(0,300));
  r=await api('GET','/api/shop/wishlist?userId='+bob.id,{token:alice.token});
  check('wishlist GET refuses query parameters (no identity via query)',r.status===400,r.status);
  r=await api('GET','/api/shop/wishlist',{token:bob.token});
  check('bob cannot see alice\'s wishlist',r.status===200&&r.json.count===0,r.text.slice(0,200));
  r=await api('DELETE',`/api/shop/wishlist/${P.simple}?userId=${alice.id}`,{token:bob.token});
  rows=(await pool.query(`SELECT 1 FROM user_wishlist WHERE user_id=$1`,[alice.id])).rows;
  check('bob deleting the same product id does not touch alice\'s row',r.status===200&&r.json.removed===false&&rows.length===1,{status:r.status,rows:rows.length});
  const notFound=(await api('PUT',`/api/shop/wishlist/${UNKNOWN}`,{token:alice.token}));
  check('wishlist PUT unknown product -> 404',notFound.status===404,notFound.text);
  for(const [label,id] of Object.entries({draft:P.draft,archived:P.archived,scheduled:P.scheduled,moderated:P.moderated,suspendedVendor:P.suspended})){
    r=await api('PUT',`/api/shop/wishlist/${id}`,{token:alice.token});
    check(`wishlist PUT ${label} product -> same 404 as unknown`,r.status===404&&r.text===notFound.text,{status:r.status,text:r.text});
  }
  for(const bad of ['abc','1e3','12345678901234567890','-1']){
    r=await api('PUT',`/api/shop/wishlist/${encodeURIComponent(bad)}`,{token:alice.token});
    check(`wishlist PUT invalid id ${bad} -> 400`,r.status===400,r.status);
  }
  // an item that becomes hidden after being saved is counted but never listed
  await api('PUT',`/api/shop/wishlist/${P.offer}`,{token:alice.token});
  await pool.query(`UPDATE vendor_products SET status='draft' WHERE id=$1`,[P.offer]);
  r=await api('GET','/api/shop/wishlist',{token:alice.token});
  check('wishlist hides items that are no longer visible and reports the count',r.json.count===1&&r.json.ids.join()===P.simple&&r.json.unavailableCount===1&&!r.text.includes('Offer Bag'),r.text.slice(0,300));
  await pool.query(`UPDATE vendor_products SET status='published' WHERE id=$1`,[P.offer]);
  r=await api('GET','/api/shop/wishlist',{token:alice.token});
  check('wishlist shows the item again when it is visible again',r.json.count===2,r.json.count);
  r=await api('DELETE',`/api/shop/wishlist/${P.offer}`,{token:alice.token});
  check('wishlist DELETE own item',r.status===200&&r.json.removed===true&&r.json.saved===false,r.text);
  r=await api('DELETE',`/api/shop/wishlist/${P.offer}`,{token:alice.token});
  check('wishlist DELETE twice is harmless',r.status===200&&r.json.removed===false,r.text);
  // cap
  await pool.query(`INSERT INTO user_wishlist(user_id,product_id,product_name) SELECT $1,'legacy-'||g,'Legacy '||g FROM generate_series(1,200) g`,[carol.id]);
  r=await api('GET','/api/shop/wishlist',{token:carol.token});
  check('legacy non-catalogue wishlist rows are counted but never listed',r.json.count===0&&r.json.unavailableCount===200,r.text.slice(0,200));
  r=await api('PUT',`/api/shop/wishlist/${P.simple}`,{token:carol.token});
  check('wishlist is capped at 200 items',r.status===409,r.text);
  r=await api('PUT',`/api/shop/wishlist/${P.simple}`,{token:'not-a-session'});
  check('wishlist rejects an invalid session token',r.status===401,r.status);

  // ---------- legacy /api/wishlist routes are session-authoritative ----------
  r=await api('GET',`/api/wishlist/user/${alice.id}`);
  check('legacy wishlist GET without a session -> 401 (was: anyone could read any user)',r.status===401,r.status);
  r=await api('GET',`/api/wishlist/user/${alice.id}`,{token:bob.token});
  check('legacy wishlist GET of another user -> 403',r.status===403,r.status);
  r=await api('GET',`/api/wishlist/user/${alice.id}`,{token:alice.token});
  check('legacy wishlist GET own list -> live catalogue items',r.status===200&&r.json.wishlist.length===1&&r.json.wishlist[0].product_id===P.simple&&!/"user_id"|howdi_id/.test(r.text),r.text.slice(0,300));
  r=await api('POST','/api/wishlist',{body:{user_id:alice.id,product:{id:P.variant,name:'x'}}});
  check('legacy wishlist POST without a session -> 401',r.status===401,r.status);
  r=await api('POST','/api/wishlist',{token:bob.token,body:{user_id:alice.id,product:{id:P.variant,name:'x'}}});
  check('legacy wishlist POST naming another user -> 403',r.status===403,r.status);
  rows=(await pool.query(`SELECT 1 FROM user_wishlist WHERE product_id=$1`,[P.variant])).rows;
  check('...and nothing was written',rows.length===0,rows.length);
  r=await api('POST','/api/wishlist',{token:bob.token,body:{product:{id:P.variant,name:'HACKED NAME',price:1,product_data:{evil:true}}}});
  rows=(await pool.query(`SELECT product_name,product_data FROM user_wishlist WHERE user_id=$1 AND product_id=$2`,[bob.id,P.variant])).rows;
  check('legacy wishlist POST ignores the client product blob',r.status===201&&rows.length===1&&rows[0].product_name==='Variant Blanket'&&JSON.stringify(rows[0].product_data)==='{}',{status:r.status,rows});
  r=await api('POST','/api/wishlist',{token:bob.token,body:{product:{id:'Some Demo Product Name',name:'Some Demo Product Name'}}});
  check('legacy wishlist POST with a non-catalogue id is refused',r.status===400,r.text);
  r=await api('DELETE',`/api/wishlist/${P.variant}?user_id=${alice.id}`,{token:bob.token});
  check('legacy wishlist DELETE naming another user -> 403',r.status===403,r.status);
  r=await api('DELETE',`/api/wishlist/${P.variant}`);
  check('legacy wishlist DELETE without a session -> 401',r.status===401,r.status);
  r=await api('DELETE',`/api/wishlist/${P.variant}`,{token:bob.token});
  check('legacy wishlist DELETE own item',r.status===200,r.text);

  // ---------- V16.2 legacy Shop packs: deny by default ----------
  const invBefore=Number((await pool.query(`SELECT COUNT(*)::int n FROM howdi_shop_inventory_ledger`)).rows[0].n);
  const retired=[
    ['POST','/api/shop/v162c/inventory/adjust',{sellerUserId:asha.identity_uuid,productId:P.simple,changeQty:999}],
    ['GET',`/api/shop/v162c/seller/dashboard?sellerUserId=${asha.identity_uuid}`],
    ['GET',`/api/shop/v162c/seller/settlements?sellerUserId=${asha.identity_uuid}`],
    ['GET',`/api/shop/v162c/seller/notifications?sellerUserId=${asha.identity_uuid}`],
    ['PUT',`/api/shop/v162c/products/${P.simple}/campaign-consent`,{sellerUserId:asha.identity_uuid,vendorFundedConsent:'ALLOWED'}],
    ['POST','/api/shop/v162a/products/1/view',{userId:alice.identity_uuid}],
    ['GET',`/api/shop/v162a/recently-viewed?userId=${alice.identity_uuid}`],
    ['POST','/api/shop/v162a/products/1/questions',{userId:alice.identity_uuid,question:'spam'}],
    ['POST','/api/shop/v162a/save-for-later/1',{userId:alice.identity_uuid}],
    ['DELETE',`/api/shop/v162a/save-for-later/1?userId=${alice.identity_uuid}`],
    ['POST','/api/shop/v162b/checkout/session',{userId:alice.identity_uuid,subtotal:1}],
    ['PATCH','/api/shop/v162b/checkout/1',{couponCode:'X'}],
    ['POST','/api/shop/v162b/checkout/1/payment-intent',{userId:alice.identity_uuid,amount:1}],
    ['GET','/api/shop/v162b/orders/1/timeline'],
    ['POST','/api/shop/v162b/orders/1/request',{type:'REFUND',userId:alice.identity_uuid}],
    ['POST','/api/shop/v162b/orders/1/support',{userId:alice.identity_uuid}],
    ['POST','/api/shop/v162b/orders/1/shipment',{courierName:'x'}],
    ['PATCH','/api/shop/v162b/orders/1/status',{status:'DELIVERED'}],
    ['POST','/api/shop/v162d/collections',{userId:alice.identity_uuid,name:'x'}],
    ['GET',`/api/shop/v162d/rewards?userId=${alice.identity_uuid}`],
    ['PUT','/api/shop/v162d/products/1/alert',{userId:alice.identity_uuid}],
    ['POST','/api/shop/v162d/orders/1/dispute',{userId:alice.identity_uuid}],
  ];
  for(const [m,p,b] of retired){
    r=await api(m,p,{body:b});
    check(`retired v162 route ${m} ${p.split('?')[0]} -> 403`,r.status===403&&r.json&&r.json.ok===false&&!/relation|column|uuid|syntax/i.test(r.text),{status:r.status,text:r.text.slice(0,150)});
    r=await api(m,p,{body:b,token:alice.token});
    check(`retired v162 route stays 403 for a signed-in customer: ${m} ${p.split('?')[0]}`,r.status===403,r.status);
  }
  const invAfter=Number((await pool.query(`SELECT COUNT(*)::int n FROM howdi_shop_inventory_ledger`)).rows[0].n);
  check('no unauthenticated write reached the v162 tables',invBefore===invAfter,{invBefore,invAfter});
  for(const p of ['/api/shop/v162a/discover?q=a','/api/shop/v162a/home']){
    r=await api('GET',p); check(`superseded ${p} -> 410`,r.status===410&&!/relation|howdi_products/i.test(r.text),{status:r.status,text:r.text.slice(0,150)});
  }
  for(const p of ['/api/shop/v162a/capabilities','/api/shop/v162b/capabilities','/api/shop/v162c/capabilities','/api/shop/v162d/capabilities','/api/shop/v162d/merchandising/home','/api/shop/v162a/products/1/questions']){
    r=await api('GET',p); check(`public read stays open: ${p}`,r.status===200&&r.json.ok===true,{status:r.status,text:r.text.slice(0,150)});
  }
  r=await api('GET','/api/shop/v162d/admin/queues');
  check('admin queues need an admin token',r.status===401,r.status);
  r=await api('GET','/api/shop/v162d/admin/queues',{token:alice.token});
  check('a customer session is not an admin token',r.status===401,r.status);
  r=await api('GET','/api/shop/v162d/admin/queues',{admin});
  check('a shared admin session is refused for this money-classified read (individual staff identity required)',r.status===403,r.text.slice(0,150));
  r=await api('GET','/api/shop/v162d/admin/queues',{admin:await L.mkStaffAdmin()});
  check('admin queues open with a valid admin token',r.status===200&&r.json.ok===true,r.text.slice(0,150));
  r=await api('GET','/api/shop/v162d/admin/queues',{admin:'howdi-admin-forged'});
  check('a forged admin token is refused',r.status===401,r.status);

  // ---------- moderation is admin-only and is what the catalogue gate reads ----------
  const mod=(pid,body,opts={})=>api('POST',`/api/shop/v162c/products/${pid}/moderation`,{body,...opts});
  r=await mod(P.simple,{status:'REJECTED'});
  check('anonymous moderation write -> 401',r.status===401,r.status);
  r=await mod(P.simple,{status:'REJECTED',sellerUserId:asha.identity_uuid},{token:alice.token});
  check('customer moderation write -> 401',r.status===401,r.status);
  r=await api('GET',`/api/shop/catalogue/products/${P.simple}`);
  check('product still visible after the refused moderation attempts',r.status===200,r.status);
  r=await mod(P.simple,{status:'HIDDEN'},{admin});
  check('moderation rejects unknown statuses',r.status===400,r.text);
  r=await mod('abc',{status:'REJECTED'},{admin});
  check('moderation rejects a non-numeric product id',r.status===400,r.text);
  r=await mod(UNKNOWN,{status:'REJECTED'},{admin});
  check('moderation of an unknown product -> 404',r.status===404,r.text);
  r=await mod(P.simple,{status:'rejected',reason:'policy test'},{admin});
  check('admin moderation write works (seller derived from the product)',r.status===200&&r.json.moderation.status==='REJECTED',r.text.slice(0,200));
  const modRow=(await pool.query(`SELECT seller_user_id,reviewed_by FROM howdi_shop_product_moderation_v162c WHERE product_id=$1 ORDER BY id DESC LIMIT 1`,[P.simple])).rows[0];
  check('moderation row records the real seller and the reviewing admin session',modRow.seller_user_id===asha.identity_uuid&&modRow.reviewed_by,modRow);
  r=await api('GET',`/api/shop/catalogue/products/${P.simple}`);
  check('a REJECTED product disappears from the catalogue',r.status===404,r.status);
  r=await cv([{productId:P.simple,quantity:1}]);
  check('...and from cart validation',r.json.lines[0].status==='unavailable',r.json.lines[0]);
  r=await mod(P.simple,{status:'APPROVED'},{admin});
  r=await api('GET',`/api/shop/catalogue/products/${P.simple}`);
  check('an APPROVED product is visible again',r.status===200,r.status);
  const audit=Number((await pool.query(`SELECT COUNT(*)::int n FROM howdi_admin_security_audit WHERE action='SHOP_PRODUCT_MODERATION'`)).rows[0].n);
  check('admin moderation is audited',audit>=2,audit);

  // ---------- S3 closure cannot be bypassed ----------
  // Checkout and stock assertions that expect checkout to be open are HELD (backend/tests/shop-s2-pg/held-checkout-stock.cjs,
  // not run while the feature is held). These active checks prove the closed state: no exact route, path variant, role or burst
  // returns a price, a quote or an order, and no stock, order, order item or quote lock is written.
  const CLOSED=(x)=>x.status===404&&x.json&&x.json.code==='SHOP_FEATURE_DISABLED';
  const closureState=async()=>JSON.stringify({
    stock:(await pool.query(`SELECT COALESCE(json_agg(stock ORDER BY id),'[]'::json) s FROM vendor_products`)).rows[0].s,
    variantStock:(await pool.query(`SELECT COALESCE(json_agg(stock ORDER BY id),'[]'::json) s FROM vendor_product_variants`)).rows[0].s,
    orders:(await pool.query(`SELECT COUNT(*)::int n FROM orders`)).rows[0].n,
    items:(await pool.query(`SELECT COUNT(*)::int n FROM order_items`)).rows[0].n,
    quoteLocks:(await pool.query(`SELECT COUNT(*)::int n FROM checkout_quote_locks`)).rows[0].n,
  });
  const stateBefore=await closureState();
  const closureStaff=await L.mkStaffAdmin();
  const quoteBody={items:[{product_id:P.simple,quantity:1}]};
  const orderBody={items:[{product_id:P.simple,quantity:1}],quote_token:'q'.repeat(24),payment_method:'COD'};
  r=await api('POST','/api/orders/pricing-quote',{token:alice.token,body:quoteBody});
  check('closure: exact quote path answers 404 SHOP_FEATURE_DISABLED for a signed-in customer',CLOSED(r),{status:r.status,text:r.text.slice(0,150)});
  r=await api('POST','/api/orders/pricing-quote',{body:quoteBody});
  check('closure: exact quote path answers 404 SHOP_FEATURE_DISABLED for a guest',CLOSED(r),{status:r.status,text:r.text.slice(0,150)});
  r=await api('POST','/api/orders',{token:alice.token,headers:{'idempotency-key':'closure-order-000001'},body:orderBody});
  check('closure: exact order path answers 404 SHOP_FEATURE_DISABLED for a signed-in customer',CLOSED(r),{status:r.status,text:r.text.slice(0,150)});
  r=await api('POST','/api/v8/shop/orders',{token:alice.token,headers:{'idempotency-key':'closure-v8-000001'},body:orderBody});
  check('closure: the v8 shop gate answers 404 SHOP_FEATURE_DISABLED for an order write',CLOSED(r),{status:r.status,text:r.text.slice(0,150)});
  const closureVariants=[
    ['shared admin session on quote',()=>api('POST','/api/orders/pricing-quote',{admin,body:quoteBody})],
    ['staff session on quote',()=>api('POST','/api/orders/pricing-quote',{admin:closureStaff,body:quoteBody})],
    ['forged admin token on order',()=>api('POST','/api/orders',{admin:'howdi-admin-forged',headers:{'idempotency-key':'closure-forged-000001'},body:orderBody})],
    ['quote with trailing slash',()=>api('POST','/api/orders/pricing-quote/',{token:alice.token,body:quoteBody})],
    ['quote with query string',()=>api('POST','/api/orders/pricing-quote?channel=web',{token:alice.token,body:quoteBody})],
    ['order with trailing slash',()=>api('POST','/api/orders/',{token:alice.token,headers:{'idempotency-key':'closure-slash-000001'},body:orderBody})],
    ['quote with malformed JSON',()=>api('POST','/api/orders/pricing-quote',{token:alice.token,body:'{not json'})],
  ];
  for(const [label,go] of closureVariants){
    const x=await go();
    check(`closure: ${label} is refused and returns no price, quote or order`,x.status>=400&&x.status<500&&!/quote_token|subtotal|grand_total|"order"/i.test(x.text),{status:x.status,text:x.text.slice(0,150)});
  }
  const closureBurst=await Promise.all(Array.from({length:8},(_,i)=>api('POST','/api/orders',{token:alice.token,headers:{'idempotency-key':'closure-burst-'+String(i).padStart(6,'0')},body:orderBody})));
  check('closure: 8 concurrent order attempts are all refused, none 500',closureBurst.every(CLOSED),closureBurst.map((x)=>x.status));
  const stateAfter=await closureState();
  check('closure: no stock moved and no order, order item or quote lock written by any attempt',stateBefore===stateAfter,{before:stateBefore,after:stateAfter});

  // ---------- review hardening: no free items, safe ids, campaign lines, lock order ----------
  const freeFlat=await L.mkProduct(vid,'Flat Offer Free',{price:300,offer:{type:'flat',value:500}});
  const zeroPrice=await L.mkProduct(vid,'Unpriced Item',{price:0});
  r=await cv([{productId:freeFlat,quantity:1},{productId:zeroPrice,quantity:1}]);
  check('cart validate reports both as unavailable, not ok',r.status===200&&r.json.lines.every((l)=>l.status==='unavailable'),r.json&&r.json.lines);
  await L.finish('shop-s2 product actions');
})().catch(e=>{console.log('CRASH '+(e&&e.stack||e));process.exit(1);});
