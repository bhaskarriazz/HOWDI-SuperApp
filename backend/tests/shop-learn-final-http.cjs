'use strict';
require('./disposable-shop-learn.cjs')(process.env.WORKER_PG_URL,process.env.TEST_RUNTIME_DATABASE_URL);
const K=require('./v8-customer-pg/lib.cjs'),{check,pool}=K;
K.run('CW2 final search and Vendor media regression',async()=>{
 const started=await K.startWith({HOWDI_V8_CUSTOMER_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',NODE_ENV:'development'});check('restricted actual server starts with exact search patch',started,K.serverLog().slice(-800));if(!started)return;
 const a=await K.member('Synthetic Vendor A','cw2_final_vendor_a'),b=await K.member('Synthetic Vendor B','cw2_final_vendor_b');
 for(const u of[a,b])await pool.query(`INSERT INTO vendor_profiles(user_id,business_name,owner_name,status) VALUES($1,$2,'Synthetic owner','active')`,[u.id,'Synthetic '+u.username]);
 const created=await K.api('POST','/api/vendor/products',{token:a.token,body:{name:'CW2 Final Search Mug',sku:'CW2-FINAL-MUG',category:'Crochet & Handmade',description:'Unique copper ceramic',price:100,mrp:120,stock:5,status:'published'}});
 check('vendor product create',created.status===200||created.status===201,created.text);
 const list=await K.api('GET','/api/vendor/products',{token:a.token}),p=list.json.products.find(x=>x.sku==='CW2-FINAL-MUG');check('persisted product readback',Boolean(p));if(!p)return;
 for(const query of ['CW2 Final','copper','CW2-FINAL-MUG']){
  const r=await K.api('GET','/api/shop/products?q='+encodeURIComponent(query));check('legacy q search returns 200 and real matching product: '+query,r.status===200&&r.json.products.some(x=>String(x.id)===String(p.id)),r.text);
 }
 const both=await K.api('GET','/api/shop/products?q=Mug&category='+encodeURIComponent('Crochet & Handmade')+'&inStock=true&limit=1');check('search plus category/stock/pagination placeholders',both.status===200&&both.json.products.length===1,both.text);
 const none=await K.api('GET','/api/shop/products?q='+encodeURIComponent("' OR 1=1 --"));check('search value stays parameterized with empty result',none.status===200&&none.json.products.length===0,none.text);
 const file={name:'synthetic.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='};
 check('guest cannot upload product image',(await K.api('POST','/api/vendor/product-media',{body:{file}})).status===401);
 const upload=await K.api('POST','/api/vendor/product-media',{token:a.token,body:{file}});check('vendor upload uses existing media contract',upload.status===201&&/^https?:\/\//.test(upload.json.url),upload.text);
 const saved=await K.api('PUT',`/api/vendor/products/${p.id}`,{token:a.token,body:{imageUrls:[upload.json.url]}});check('image attached to owned product',saved.status===200,saved.text);
 const read=await K.api('GET','/api/vendor/products',{token:a.token});check('product image survives authenticated readback',read.json.products.find(x=>String(x.id)===String(p.id)).imageUrls.includes(upload.json.url));
 check('B cannot overwrite A photo',(await K.api('PUT',`/api/vendor/products/${p.id}`,{token:b.token,body:{imageUrls:[]}})).status===404);
 const denied=await K.api('POST','/api/vendor/product-media',{token:a.token,body:{file:{name:'bad.svg',dataUrl:'data:image/svg+xml;base64,PHN2Zy8+'}}});check('unsupported file type rejected',denied.status===400);
 const mine=await K.api('GET','/api/vendor/products',{token:a.token});check('rejected write keeps persisted photo',mine.json.products.find(x=>String(x.id)===String(p.id)).imageUrls.includes(upload.json.url));
 const prof=await K.api('PUT','/api/vendor/business-profile',{token:a.token,body:{businessName:'Synthetic updated seller',ownerName:'Synthetic owner',city:'Khammam',description:'Synthetic seller profile'}});check('seller profile saves to real API',prof.status===200,prof.text);
 const readProfile=await K.api('GET','/api/vendor/business-profile',{token:a.token});check('seller profile readback persists',readProfile.json.vendor.businessName==='Synthetic updated seller');
 check('private identity fields excluded from seller DTO',!/(?:"userId"|"howdiId"|"id":)/.test(JSON.stringify(readProfile.json.vendor)));
 check('B cannot see A seller profile',(await K.api('GET','/api/vendor/business-profile',{token:b.token})).json.vendor.businessName!=='Synthetic updated seller');
 const pref=await K.api('PUT','/api/vendor/delivery-preferences',{token:a.token,body:{defaultDeliveryMethod:'own_delivery',applyScope:'all_products',allowOrderOverride:true,pickupReady:true}});check('delivery preference saves without creating shipment',pref.status===200,pref.text);
 const pA=await K.api('GET','/api/vendor/delivery-preferences',{token:a.token}),pB=await K.api('GET','/api/vendor/delivery-preferences',{token:b.token});check('delivery preference readback persists',pA.json.preferences.default_delivery_method==='own_delivery'&&pA.json.preferences.pickup_ready===true);check('B delivery preference remains separate',pB.json.preferences.default_delivery_method==='ask_each_order');
 check('settings do not create shipments',(await pool.query('SELECT count(*) n FROM order_shipments')).rows[0].n==='0');
 const quote=await K.api('POST','/api/orders/pricing-quote',{token:a.token,body:{items:[{product_id:String(p.id),quantity:1}]}});check('financial checkout remains held',quote.status===404&&quote.json.code==='SHOP_FEATURE_DISABLED',quote.text);
});
