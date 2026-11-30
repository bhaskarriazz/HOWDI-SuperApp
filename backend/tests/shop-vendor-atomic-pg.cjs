'use strict';
require('./disposable-shop-learn.cjs')(process.env.WORKER_PG_URL,process.env.TEST_RUNTIME_DATABASE_URL);
const K=require('./v8-customer-pg/lib.cjs'),{check,pool}=K;
K.run('Vendor atomic catalogue mutation',async()=>{
 const started=await K.startWith({HOWDI_PREVIEW_SANDBOX:'1',NODE_ENV:'development'});check('restricted real server starts with exact vendor patch',started,K.serverLog().slice(-700));if(!started)return;
 const a=await K.member('Synthetic Vendor Atomic A','cw2_final_atomic_vendor_a'),b=await K.member('Synthetic Vendor Atomic B','cw2_final_atomic_vendor_b');
 for(const u of[a,b])await pool.query(`INSERT INTO vendor_profiles(user_id,business_name,owner_name,status) VALUES($1,$2,'Synthetic owner','active')`,[u.id,'Synthetic '+u.username]);
 const base={name:'CW2 atomic variants mug',sku:'CW2-ATOMIC-MUG',category:'Crochet & Handmade',price:100,mrp:120,stock:5,status:'published',materials:['Cotton'],careInstructions:'Hand wash',processingDays:7,highlights:['Handmade'],variantMatrix:[{sku:'CW2-BLUE',colour:'Blue',stock:2,price:100,mrp:120},{sku:'CW2-RED',colour:'Red',stock:3,price:100,mrp:120}]};
 const created=await K.api('POST','/api/vendor/products',{token:a.token,body:base});check('product and two variants created together',created.status===201,created.text);const id=created.json.product?.id;if(!id)return;
 const variants=()=>pool.query('SELECT sku,stock FROM vendor_product_variants WHERE product_id=$1 ORDER BY sku',[id]);
 check('both variant rows persist',(await variants()).rowCount===2);
 await pool.query('UPDATE vendor_products SET stock=8 WHERE id=$1',[id]); // Simulate a parent aggregate left stale by the former edit path.
 const update=await K.api('PUT',`/api/vendor/products/${id}`,{token:a.token,body:{description:'Edited product',imageUrls:['https://example.test/synthetic.png']}});check('ordinary metadata edit succeeds without a stock field',update.status===200,update.text);
 check('metadata edit restores the parent to active variant stock',Number((await pool.query('SELECT stock FROM vendor_products WHERE id=$1',[id])).rows[0].stock)===5);
 const studio=(await pool.query('SELECT materials,care_instructions,processing_days,highlights FROM vendor_products WHERE id=$1',[id])).rows[0];
 check('ordinary edit preserves omitted Studio materials/care/timing/highlights',JSON.stringify(studio.materials)==='["Cotton"]'&&studio.care_instructions==='Hand wash'&&studio.processing_days===7&&JSON.stringify(studio.highlights)==='["Handmade"]');
 check('ordinary edit preserves both variant inventories',JSON.stringify((await variants()).rows)===JSON.stringify([{sku:'CW2-BLUE',stock:2},{sku:'CW2-RED',stock:3}]));
 const conflict=await K.api('PUT',`/api/vendor/products/${id}`,{token:a.token,body:{description:'Must roll back',stock:8}});check('variant product parent-only stock change returns 409',conflict.status===409&&conflict.json.code==='VARIANT_ID_REQUIRED',conflict.text);
 const conflictState=(await pool.query('SELECT description,stock FROM vendor_products WHERE id=$1',[id])).rows[0];check('stock conflict rolls metadata and parent changes back',conflictState.description==='Edited product'&&Number(conflictState.stock)===5);
 const overflow=await K.api('PUT',`/api/vendor/products/${id}`,{token:a.token,body:{description:'Overflow must roll back',variantMatrix:[{sku:'CW2-HUGE-A',stock:2147483647,price:100},{sku:'CW2-HUGE-B',stock:1,price:100}]}});check('active variant aggregate overflow returns 409',overflow.status===409&&overflow.json.code==='AGGREGATE_STOCK_LIMIT',overflow.text);
 const overflowState=(await pool.query('SELECT description,stock FROM vendor_products WHERE id=$1',[id])).rows[0];check('aggregate overflow restores prior product state and variants',overflowState.description==='Edited product'&&Number(overflowState.stock)===5&&JSON.stringify((await variants()).rows)===JSON.stringify([{sku:'CW2-BLUE',stock:2},{sku:'CW2-RED',stock:3}]));
 for(const body of [{stock:-1},{stock:1.5},{stock:'invalid'},{price:-10},{variantMatrix:[{sku:'DUP',stock:1},{sku:'dup',stock:2}]}]){
  const r=await K.api('PUT',`/api/vendor/products/${id}`,{token:a.token,body});check('invalid mutation rejected before writes: '+JSON.stringify(body),r.status===400,r.text);
 }
 check('invalid mutations preserve product and variants',Number((await pool.query('SELECT stock FROM vendor_products WHERE id=$1',[id])).rows[0].stock)===5&&(await variants()).rowCount===2);
 await pool.query(`CREATE FUNCTION cw2_fail_variant_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.sku='CW2-FAULT' THEN RAISE EXCEPTION 'CW2 synthetic variant insert fault'; END IF; RETURN NEW; END $$`);
 await pool.query('CREATE TRIGGER cw2_fail_variant_insert BEFORE INSERT ON vendor_product_variants FOR EACH ROW EXECUTE FUNCTION cw2_fail_variant_insert()');
 const fail=await K.api('PUT',`/api/vendor/products/${id}`,{token:a.token,body:{name:'Should rollback',stock:0,variantMatrix:[{sku:'CW2-FAULT',stock:1,price:100}]}});check('injected variant failure returns error',fail.status===500,fail.text);
 const rollback=(await pool.query('SELECT name,stock FROM vendor_products WHERE id=$1',[id])).rows[0];check('product fields rollback with failed variant write',rollback.name===base.name&&Number(rollback.stock)===5);
 check('deleted variants restored by rollback',(await variants()).rowCount===2);
 const createFail=await K.api('POST','/api/vendor/products',{token:a.token,body:{...base,sku:'CW2-FAILED-CREATE',variantMatrix:[{sku:'CW2-FAULT',stock:1}]}});check('failed create returns error',createFail.status===500);
 check('failed create leaves no product row',(await pool.query("SELECT 1 FROM vendor_products WHERE sku='CW2-FAILED-CREATE'")).rowCount===0);
 await pool.query('DROP TRIGGER cw2_fail_variant_insert ON vendor_product_variants');await pool.query('DROP FUNCTION cw2_fail_variant_insert()');
 check('B cannot change A variants',(await K.api('PUT',`/api/vendor/products/${id}`,{token:b.token,body:{variantMatrix:[]}})).status===404);
 check('cross-vendor denial preserves variants',(await variants()).rowCount===2);
 check('explicit empty variant array clears variants',(await K.api('PUT',`/api/vendor/products/${id}`,{token:a.token,body:{variantMatrix:[]}})).status===200&&(await variants()).rowCount===0);
});
