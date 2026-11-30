import test from 'node:test';
import assert from 'node:assert/strict';
import { rupeesToPaise,paiseToRupees,buildSparkShopDraft,buildSparkBulkShopDrafts,toVendorProductStudio } from '../src/v8/zen/spark/sparkShopDraft.mjs';
import { sparkContentHandoff } from '../src/v8/zen/spark/sparkContentHandoffs.mjs';
const image={source:'vendor-product-media',confirmed:true,url:'https://beta.howdi.in/media/vendor-products/test.jpg'};
const sample=(id='x')=>({tempId:id,productName:'Crochet Bunny',description:'Handmade item',priceRupees:'499.09',stockQty:0,category:'Handmade & Crafts',mediaReceipts:[image],languageCopy:{te:{title:'Telugu draft'},hi:{title:'Hindi draft'}}});
test('integer rupees / paise conversion, rejects bad numbers',()=>{
  assert.equal(rupeesToPaise('499.09'),49909);
  assert.equal(rupeesToPaise('0.01'),1);
  assert.equal(paiseToRupees(49909),'499.09');
  for(const value of ['0','-1','1.999','NaN','1e4',''])assert.throws(()=>rupeesToPaise(value));
});
test('draft only handoff to real BZ04 vendor editor',()=>{
  const draft=buildSparkShopDraft(sample());
  assert.equal(draft.stock,'0');
  assert.equal(draft.price,'499.09');
  assert.equal(draft.requiresVendorReview,true);
  assert.equal(draft.imageUrls.length,1);
  assert.deepEqual(toVendorProductStudio(draft),{area:'roles',screen:'BZ04',params:{sparkDraft:draft}});
  assert.equal(draft.sellerId,undefined);
  assert.equal(draft.tenantId,undefined);
});
test('unconfirmed/invalid media never passes',()=>{
  assert.throws(()=>buildSparkShopDraft({...sample(),mediaReceipts:[]}),{code:'MISSING_IMAGE'});
  assert.throws(()=>buildSparkShopDraft({...sample(),mediaReceipts:[{source:'fake',confirmed:true,url:image.url}]}),{code:'UNCONFIRMED_MEDIA'});
  assert.throws(()=>buildSparkShopDraft({...sample(),mediaReceipts:[{...image,url:'data:image/png;base64,AA=='}]}),{code:'INVALID_MEDIA_URL'});
});
test('negative, fractional and absent inventory fields blocked',()=>{
  assert.throws(()=>buildSparkShopDraft({...sample(),stockQty:-1}),{code:'INVALID_STOCK'});
  assert.throws(()=>buildSparkShopDraft({...sample(),stockQty:'1.5'}),{code:'INVALID_STOCK'});
  assert.throws(()=>buildSparkShopDraft({...sample(),category:''}),{code:'MISSING_CATEGORY'});
  assert.throws(()=>buildSparkShopDraft({...sample(),priceRupees:'0'}),{code:'INVALID_PRICE'});
});
test('1..10 bulk drafts only; duplicate IDs rejected',()=>{
  assert.equal(buildSparkBulkShopDrafts(Array.from({length:10},(_,i)=>sample(String(i)))).length,10);
  assert.throws(()=>buildSparkBulkShopDrafts([]),{code:'INVALID_BATCH_SIZE'});
  assert.throws(()=>buildSparkBulkShopDrafts(Array.from({length:11},(_,i)=>sample(String(i)))),{code:'INVALID_BATCH_SIZE'});
  assert.throws(()=>buildSparkBulkShopDrafts([sample('x'),sample('x')]),{code:'INVALID_BATCH_ID'});
});
test('translation fields remain unapproved drafts',()=>{
  const d=buildSparkShopDraft(sample());
  assert.equal(d.translations.te.title,'Telugu draft');
  assert.equal(d.source,'SPARK_STUDIO_DRAFT');
  assert.throws(()=>toVendorProductStudio({source:'fake',requiresVendorReview:true}),{code:'INVALID_HANDOFF'});
});
test('unmounted News cannot be claimed live',()=>{
  assert.equal(sparkContentHandoff('sparkNews',{}).state,'unavailable');
  assert.deepEqual(sparkContentHandoff('sparkNews',{sparkNewsMounted:true}).destination,{area:'spark',screen:'SP07'});
});
test('Connect owns music and community videos',()=>{
  assert.deepEqual(sparkContentHandoff('music',{licensedConnectMusic:true}).destination,{area:'connect',screen:null});
  assert.deepEqual(sparkContentHandoff('communityVideos',{connectVibes:true}).destination,{area:'connect',screen:null});
});
test('external trending video provider stays gated',()=>{
  assert.equal(sparkContentHandoff('externalTrendingVideos',{}).state,'unavailable');
  assert.equal(sparkContentHandoff('externalTrendingVideos',{approvedOfficialVideoProvider:true}).state,'unavailable');
});
test('vendor access is not granted by frontend navigation',()=>{
  assert.equal(sparkContentHandoff('shopCatalog',{approvedVendor:true}).state,'sign-in-required');
  assert.deepEqual(sparkContentHandoff('shopCatalog',{approvedVendor:true,signedIn:true}).destination,{area:'roles',screen:'BZ04'});
});
