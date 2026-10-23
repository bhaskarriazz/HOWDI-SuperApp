// CB-01 B — Shop S2 account cart mirror (SH03/SH04): real HTTP + real PostgreSQL. Checkout stays disabled; no money moves.
process.env.SHOP_PG_URL=process.env.SHOP_PG_URL||process.env.K5E_PG_URL;process.env.SHOP_BASE_URL=process.env.SHOP_BASE_URL||process.env.K5E_BASE_URL;
const L=require('../shop-s2-pg/lib.cjs');const {api,check:ok,pool}=L;
(async()=>{
  const A=await L.mkUser('Cart Asha','cart_asha_'+Date.now().toString(36));
  const B=await L.mkUser('Cart Bilal','cart_bilal_'+Date.now().toString(36));
  const V=await L.mkUser('Cart Vendor','cart_vendor_'+Date.now().toString(36));
  const vid=await L.mkVendor(V,'Cart Test Crafts');
  const P1=await L.mkProduct(vid,'Tote',{price:500,stock:5});
  const P2=await L.mkProduct(vid,'Blanket',{price:900,stock:0});
  const VA=await L.mkVariant(vid,P2,{colour:'Blue',price:950,stock:3});
  const HID=await L.mkProduct(vid,'Draft thing',{status:'draft'});
  const t=u=>({token:u.token});
  const PATHS=['/api/shop/cart','/api/shop/cart/items'];
  let r=await api('GET','/api/shop/cart');ok('guest GET cart -> 401',r.status===401,r.status);
  r=await api('PUT','/api/shop/cart/items',{body:{productId:P1,quantity:1}});ok('guest PUT -> 401',r.status===401,r.status);
  r=await api('DELETE','/api/shop/cart/items/'+P1);ok('guest DELETE -> 401',r.status===401,r.status);
  r=await api('GET','/api/shop/cart',t(A));ok('empty cart',r.status===200&&r.json.lines.length===0&&r.json.checkout_enabled===false,r.json);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:2}});
  ok('PUT sets quantity with server price',r.status===200&&r.json.item.quantity===2&&r.json.item.status==='ok'&&Number(r.json.item.unitPrice)===500,r.json);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:2}});ok('PUT idempotent',r.json?.item?.quantity===2,r.json);
  r=await api('POST','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:2}});ok('POST adds',r.json?.item?.quantity===4,r.json);
  r=await api('POST','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:2}});ok('add beyond stock -> 409 INSUFFICIENT_STOCK',r.status===409&&r.json.code==='INSUFFICIENT_STOCK',r.json);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:1,unitPrice:1}});ok('client price field -> 400',r.status===400,r.status);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:1,ownerId:B.id}});ok('ownerId -> 400',r.status===400,r.status);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:1,userId:B.id}});ok('spoofed userId never writes B',(r.status===403||r.status===200)&&(await pool.query('SELECT 1 FROM howdi_shop_cart_items WHERE user_id=$1',[B.id])).rowCount===0,r.status);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P2,quantity:1}});ok('variant product without variant -> 409 VARIANT_REQUIRED',r.status===409&&r.json.code==='VARIANT_REQUIRED',r.json);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P2,variantId:VA,quantity:2}});ok('variant line, variant price',r.status===200&&Number(r.json.item.unitPrice)===950,r.json);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:'999999999',quantity:1}});ok('unknown product -> 404',r.status===404,r.status);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:HID,quantity:1}});ok('draft product -> 404',r.status===404,r.status);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:P1,quantity:0}});ok('qty 0 -> 400',r.status===400,r.status);
  r=await api('PUT','/api/shop/cart/items',{...t(A),body:{productId:'abc',quantity:1}});ok('bad id -> 400',r.status===400,r.status);
  r=await api('GET','/api/shop/cart',t(A));ok('cart has 2 lines, subtotal from server',r.json.lines.length===2&&Number(r.json.summary.subtotal)===4*500+2*950&&r.json.checkout_enabled===false,r.json.summary);
  ok('no owner ids in cart payload',!/"(user_id|userId|vendor_profile_id)"/.test(JSON.stringify(r.json)));
  r=await api('GET','/api/shop/cart',t(B));ok('isolation: B sees empty cart',r.json.lines.length===0,r.json);
  r=await api('DELETE','/api/shop/cart/items/'+P1,t(B));ok('B delete of A line removes nothing',r.status===200&&r.json.removed===false,r.json);
  r=await api('GET','/api/shop/cart',t(A));ok('A cart intact after B delete',r.json.lines.length===2);
  // price change on server is reflected (server-authoritative)
  await pool.query('UPDATE vendor_products SET price=450 WHERE id=$1',[P1]);
  r=await api('GET','/api/shop/cart',t(A));ok('server price change reflected',Number(r.json.lines.find(l=>String(l.productId)===P1).unitPrice)===450,r.json.lines);
  // stock drop -> line flagged, not silently priced
  await pool.query('UPDATE vendor_products SET stock=1 WHERE id=$1',[P1]);
  r=await api('GET','/api/shop/cart',t(A));const l1=r.json.lines.find(l=>String(l.productId)===P1);ok('stock drop flags line',l1.status!=='ok'&&r.json.summary.allOk===false,l1);
  r=await api('DELETE','/api/shop/cart/items/'+P2+'?variantId='+VA,t(A));ok('delete variant line',r.json.removed===true&&r.json.checkout_enabled===false,r.json);
  r=await api('DELETE','/api/shop/cart/items/'+P1+'?evil=1',t(A));ok('delete unknown query -> 400',r.status===400,r.status);
  r=await api('DELETE','/api/shop/cart/items/'+P1,t(A));ok('delete line',r.json.removed===true);
  // concurrency: parallel adds never exceed stock
  await pool.query('UPDATE vendor_products SET stock=3 WHERE id=$1',[P1]);
  const par=await Promise.all([1,2,3,4,5].map(()=>api('POST','/api/shop/cart/items',{...t(B),body:{productId:P1,quantity:1}})));
  const q=(await pool.query('SELECT quantity FROM howdi_shop_cart_items WHERE user_id=$1 AND product_id=$2',[B.id,P1])).rows[0]?.quantity;
  ok('parallel adds capped at stock',q===3&&par.filter(x=>x.status===200).length===3&&par.filter(x=>x.status===409).length===2,{q,st:par.map(x=>x.status)});
  // checkout/financial paths remain held (no order rows created by cart work)
  ok('no orders created by cart work',(await pool.query(`SELECT COUNT(*)::int n FROM information_schema.tables WHERE table_name='shop_orders'`)).rows[0].n===0||(await pool.query('SELECT COUNT(*)::int n FROM shop_orders')).rows[0].n===0);
  await L.finish('shop-account-cart');
})().catch(e=>{console.log('CRASH',e);process.exit(1);});
