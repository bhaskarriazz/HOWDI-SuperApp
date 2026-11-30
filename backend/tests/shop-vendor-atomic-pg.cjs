'use strict';
require('./disposable-shop-learn.cjs')(process.env.WORKER_PG_URL,process.env.TEST_RUNTIME_DATABASE_URL);
const K=require('./v8-customer-pg/lib.cjs'),{check,pool}=K;
K.run('Vendor atomic catalogue mutation',async()=>{
 const started=await K.startWith({HOWDI_PREVIEW_SANDBOX:'1',NODE_ENV:'development'});check('restricted real server starts with exact vendor patch',started,K.serverLog().slice(-700));if(!started)return;
 const a=await K.member('Synthetic Vendor Atomic A','cw2_final_atomic_vendor_a'),b=await K.member('Synthetic Vendor Atomic B','cw2_final_atomic_vendor_b');
 const vendorProfiles=new Map();
 async function activateVendor(u){
  const profile=(await pool.query(`INSERT INTO vendor_profiles(user_id,business_name,owner_name,status,kyc_status) VALUES($1,$2,'Synthetic owner','active','verified') RETURNING id`,[u.id,'Synthetic '+u.username])).rows[0];
  const business=(await pool.query(`INSERT INTO howdi_vendors(vendor_code,business_name,owner_name,phone,kyc_status,status,catalogue_access,active)
   VALUES($1,$2,'Synthetic owner',$3,'verified','active',TRUE,TRUE) RETURNING id`,['TEST-'+u.username,'Synthetic '+u.username,'9000000001'])).rows[0];
  const application=(await pool.query(`INSERT INTO howdi_vendor_applications(application_code,business_name,owner_name,phone,city,category,consent,status,converted_vendor_id,user_id)
   VALUES($1,$2,'Synthetic owner','9000000001','Test City','Synthetic',TRUE,'approved',$3,$4) RETURNING id`,['HOWDI-VAPP-'+u.username.toUpperCase(),'Synthetic '+u.username,business.id,u.id])).rows[0];
  await pool.query(`INSERT INTO vendor_kyc(vendor_profile_id,legal_name,status) VALUES($1,$2,'verified')`,[profile.id,'Synthetic owner']);
  await pool.query(`INSERT INTO user_roles(user_id,role_id,is_primary,role_status,requested_at,decided_at,onboarding_state)
   SELECT $1,r.id,FALSE,'ACTIVE',NOW(),NOW(),'COMPLETE' FROM roles r WHERE r.code='VENDOR' AND r.is_active=TRUE
   ON CONFLICT(user_id,role_id) DO UPDATE SET role_status='ACTIVE',decided_at=NOW()`,[u.id]);
  await pool.query(`UPDATE users SET is_active=TRUE,account_status='ACTIVE' WHERE id=$1`,[u.id]);
  vendorProfiles.set(u.id,{id:String(profile.id),applicationId:String(application.id)});
 }
 for(const u of[a,b])await activateVendor(u);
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

 const draft=await K.api('POST','/api/vendor/products',{token:a.token,body:{name:'CW2 auth draft',sku:'CW2-AUTH-DRAFT',category:'Crochet & Handmade',price:100,mrp:100,stock:4,status:'draft'}});
 check('active Vendor creates a draft product for inventory authorization cases',draft.status===201,draft.text);const draftId=draft.json.product?.id;if(!draftId)return;
 const draftState=()=>pool.query('SELECT stock,description FROM vendor_products WHERE id=$1',[draftId]);
 const authorizedStock=await K.api('PUT',`/api/vendor/products/${draftId}/stock`,{token:a.token,body:{stock:6}});
 check('active Vendor updates draft stock through the dedicated endpoint',authorizedStock.status===200,authorizedStock.text);
 const authorizedEdit=await K.api('PUT',`/api/vendor/products/${draftId}`,{token:a.token,body:{description:'Active inventory edit',stock:7}});
 check('active Vendor updates draft stock through full product edit',authorizedEdit.status===200&&Number((await draftState()).rows[0].stock)===7,authorizedEdit.text);
 const beforeUnauth=(await draftState()).rows[0];
 const unauthStock=await K.api('PUT',`/api/vendor/products/${draftId}/stock`,{body:{stock:8}});
 const unauthEdit=await K.api('PUT',`/api/vendor/products/${draftId}`,{body:{description:'Unauthenticated',stock:8}});
 check('unauthenticated dedicated stock update returns 401',unauthStock.status===401,unauthStock.text);
 check('unauthenticated full product inventory edit returns 401',unauthEdit.status===401,unauthEdit.text);
 check('unauthenticated refusals preserve draft',JSON.stringify((await draftState()).rows[0])===JSON.stringify(beforeUnauth));
 const beforeForeign=(await draftState()).rows[0];
 const foreignStock=await K.api('PUT',`/api/vendor/products/${draftId}/stock`,{token:b.token,body:{stock:8}});
 const foreignEdit=await K.api('PUT',`/api/vendor/products/${draftId}`,{token:b.token,body:{description:'Foreign Vendor',stock:8}});
 check('foreign Vendor dedicated stock update returns 404',foreignStock.status===404,foreignStock.text);
 check('foreign Vendor full product inventory edit returns 404',foreignEdit.status===404,foreignEdit.text);
 check('foreign Vendor refusals preserve draft',JSON.stringify((await draftState()).rows[0])===JSON.stringify(beforeForeign));

 const profileId=vendorProfiles.get(a.id).id;
 await pool.query(`UPDATE vendor_profiles SET status='suspended' WHERE id=$1`,[profileId]);
 const beforeSuspended=(await draftState()).rows[0];
 const suspendedStock=await K.api('PUT',`/api/vendor/products/${draftId}/stock`,{token:a.token,body:{stock:8}});
 const suspendedEdit=await K.api('PUT',`/api/vendor/products/${draftId}`,{token:a.token,body:{description:'Suspended inventory edit',stock:8}});
 check('suspended Vendor dedicated stock update returns capability 403',suspendedStock.status===403&&suspendedStock.json.code==='VENDOR_CAPABILITY_INACTIVE',suspendedStock.text);
 check('suspended Vendor full product inventory edit returns capability 403',suspendedEdit.status===403&&suspendedEdit.json.code==='VENDOR_CAPABILITY_INACTIVE',suspendedEdit.text);
 check('suspended Vendor refusals perform no writes',JSON.stringify((await draftState()).rows[0])===JSON.stringify(beforeSuspended));
 const draftMetadata=await K.api('PUT',`/api/vendor/products/${draftId}`,{token:a.token,body:{description:'Draft metadata remains editable',stock:7}});
 check('suspended Vendor can still save draft metadata without changing inventory',draftMetadata.status===200&&(await draftState()).rows[0].description==='Draft metadata remains editable'&&Number((await draftState()).rows[0].stock)===7,draftMetadata.text);

 await pool.query(`UPDATE vendor_profiles SET status='active' WHERE id=$1`,[profileId]);
 await pool.query(`UPDATE howdi_vendor_applications SET status='pending' WHERE id=$1`,[vendorProfiles.get(a.id).applicationId]);
 const beforePending=(await draftState()).rows[0];
 const pendingStock=await K.api('PUT',`/api/vendor/products/${draftId}/stock`,{token:a.token,body:{stock:8}});
 const pendingEdit=await K.api('PUT',`/api/vendor/products/${draftId}`,{token:a.token,body:{description:'Pending inventory edit',stock:8}});
 check('pending application dedicated stock update returns capability 403',pendingStock.status===403&&pendingStock.json.code==='VENDOR_CAPABILITY_INACTIVE',pendingStock.text);
 check('pending application full product inventory edit returns capability 403',pendingEdit.status===403&&pendingEdit.json.code==='VENDOR_CAPABILITY_INACTIVE',pendingEdit.text);
 check('pending application refusals perform no writes',JSON.stringify((await draftState()).rows[0])===JSON.stringify(beforePending));

 await pool.query(`UPDATE howdi_vendor_applications SET status='approved' WHERE id=$1`,[vendorProfiles.get(a.id).applicationId]);
 await pool.query(`UPDATE user_roles ur SET role_status='REVOKED' FROM roles r WHERE ur.role_id=r.id AND ur.user_id=$1 AND r.code='VENDOR'`,[a.id]);
 const beforeRevoked=(await draftState()).rows[0];
 const revokedStock=await K.api('PUT',`/api/vendor/products/${draftId}/stock`,{token:a.token,body:{stock:8}});
 const revokedEdit=await K.api('PUT',`/api/vendor/products/${draftId}`,{token:a.token,body:{description:'Revoked inventory edit',stock:8}});
 check('revoked Vendor role dedicated stock update returns capability 403',revokedStock.status===403&&revokedStock.json.code==='VENDOR_CAPABILITY_INACTIVE',revokedStock.text);
 check('revoked Vendor role full product inventory edit returns capability 403',revokedEdit.status===403&&revokedEdit.json.code==='VENDOR_CAPABILITY_INACTIVE',revokedEdit.text);
 check('revoked Vendor refusals perform no writes',JSON.stringify((await draftState()).rows[0])===JSON.stringify(beforeRevoked));
 const revokedMetadata=await K.api('PUT',`/api/vendor/products/${draftId}`,{token:a.token,body:{description:'Revoked draft metadata remains editable',stock:7}});
 check('revoked Vendor can still save draft metadata without changing inventory',revokedMetadata.status===200&&(await draftState()).rows[0].description==='Revoked draft metadata remains editable'&&Number((await draftState()).rows[0].stock)===7,revokedMetadata.text);
});
