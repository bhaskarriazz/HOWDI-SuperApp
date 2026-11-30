import test from 'node:test';
import assert from 'node:assert/strict';
import { rupeesToPaise,paiseToRupees,buildSparkShopDraft,buildSparkBulkShopDrafts,toVendorProductStudio,sparkProductMatchesExpected } from '../src/v8/zen/spark/sparkShopDraft.mjs';
import { sparkContentHandoff,SPARK_CONTENT_FEATURES } from '../src/v8/zen/spark/sparkContentHandoffs.mjs';
import { clearOtherSparkShopSessions,readSparkShopQueue,writeSparkShopQueue } from '../src/v8/zen/spark/sparkShopDraftSession.mjs';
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
  assert.deepEqual(toVendorProductStudio(draft,'boundary-a:3').params,{sparkDraft:draft,sparkDraftSession:'boundary-a:3'});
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
test('variant drafts carry confirmed prices and stock with a checked parent total',()=>{
  const d=buildSparkShopDraft({...sample(),stockQty:undefined,variantMatrix:[
    {sku:'BUNNY-BLUE-S',colour:'Blue',size:'S',price:'499.09',stock:'2',status:'active'},
    {sku:'BUNNY-PINK-M',colour:'Pink',size:'M',price:'525.00',stock:'3',status:'active'},
  ]});
  assert.equal(d.stock,'5');
  assert.deepEqual(d.variantOptions,{colors:['Blue','Pink'],sizes:['S','M']});
  assert.equal(d.variantMatrix[0].price,499.09);
  assert.equal(d.variantMatrix[1].stock,3);
  assert.throws(()=>buildSparkShopDraft({...sample(),variantMatrix:[{sku:'same',colour:'Blue',stock:1},{sku:'same',size:'S',stock:1}]}),{code:'INVALID_VARIANT'});
  assert.throws(()=>buildSparkShopDraft({...sample(),variantMatrix:[{sku:'max-a',colour:'Blue',stock:2147483647},{sku:'max-b',size:'S',stock:1}]}),{code:'INVALID_STOCK'});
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
test('existing C29 Spark routes are registered instead of treated as unmounted',()=>{
  assert.deepEqual(['sparkNews','sparkKnowledge','sparkKisan','sparkUtilities'].map(key=>SPARK_CONTENT_FEATURES[key].screen),['SP07','SP08','SP09','SP10']);
  assert.deepEqual(sparkContentHandoff('sparkNews',{sparkNewsMounted:true}).destination,{area:'spark',screen:'SP07'});
  assert.deepEqual(sparkContentHandoff('sparkKisan',{sparkKisanMounted:true}).destination,{area:'spark',screen:'SP09'});
  assert.deepEqual(sparkContentHandoff('sparkUtilities',{sparkUtilitiesMounted:true}).destination,{area:'spark',screen:'SP10'});
  assert.deepEqual(sparkContentHandoff('sparkShopStudio',{sparkShopStudioMounted:true,signedIn:true}).destination,{area:'spark',screen:'SP11'});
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
test('catalog readback confirms only a matching seller product and variant matrix',()=>{
  const expected={sku:'SPARK-X',name:'Crochet Bunny',price:499.09,stock:2,status:'published',imageUrls:[image.url],variantMatrix:[{sku:'BUNNY-BLUE-S',colour:'Blue',size:'S',price:499.09,stock:2,status:'active'}]};
  assert.equal(sparkProductMatchesExpected({...expected,variantMatrix:[{...expected.variantMatrix[0],id:'77'}]},expected),true);
  assert.equal(sparkProductMatchesExpected({...expected,stock:3},expected),false);
  assert.equal(sparkProductMatchesExpected({...expected,variantMatrix:[]},expected),false);
});
test('volatile draft queue is isolated by active session scope',()=>{
  writeSparkShopQueue('boundary-a:1',[{tempId:'a',status:'ready'}]);
  writeSparkShopQueue('boundary-b:2',[{tempId:'b',status:'ready'}]);
  assert.equal(readSparkShopQueue('boundary-b:2')[0].tempId,'b');
  clearOtherSparkShopSessions('boundary-b:2');
  assert.deepEqual(readSparkShopQueue('boundary-a:1'),[]);
  assert.equal(readSparkShopQueue('boundary-b:2')[0].tempId,'b');
});
