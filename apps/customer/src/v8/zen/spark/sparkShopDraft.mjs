// HOWDI Spark to existing BZ04 Product Studio: DRAFT handoff only.
// No authorization, database write, upload, payment, AI provider or publish operation.
// VendorGate and the existing /api/vendor/products endpoints remain the authority.
export const SPARK_SHOP_MAX_BULK_ITEMS = 10;
export const SPARK_SHOP_MAX_PHOTOS = 12;
export const SPARK_SHOP_LANGUAGES = Object.freeze(['en','te','hi']);
const MAX_STOCK = 2147483647;
const MAX_PRICE_PAISE = 999999999999;
function reject(code, message) { const err = new Error(message); err.code = code; throw err; }
function text(value, limit) { return typeof value === 'string' ? value.trim().slice(0,limit) : ''; }
export function rupeesToPaise(value) {
  const input = String(value ?? '').trim();
  const match = /^(0|[1-9]\d{0,9})(?:\.(\d{1,2}))?$/.exec(input);
  if (!match) reject('INVALID_PRICE','Enter rupees with at most two decimal places.');
  const paise = Number(match[1])*100 + Number((match[2] || '').padEnd(2,'0'));
  if (!Number.isSafeInteger(paise) || paise < 1 || paise > MAX_PRICE_PAISE) reject('INVALID_PRICE','Enter a valid positive product price.');
  return paise;
}
export function paiseToRupees(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_PRICE_PAISE) reject('INVALID_PRICE','A positive integer price in paise is required.');
  return String(Math.floor(value/100))+'.'+String(value%100).padStart(2,'0');
}
function stock(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim()==='') reject('INVALID_STOCK','Enter an integer stock quantity.');
  const qty=Number(value);
  if (!Number.isSafeInteger(qty) || qty<0 || qty>MAX_STOCK) reject('INVALID_STOCK','Stock must be a whole number from 0 to 2147483647.');
  return qty;
}
function confirmedVendorImages(receipts) {
  if (!Array.isArray(receipts) || receipts.length > SPARK_SHOP_MAX_PHOTOS) reject('INVALID_PHOTOS','Use at most 12 confirmed product images.');
  const urls=[];
  for (const item of receipts) {
    if (!item || item.source!=='vendor-product-media' || item.confirmed!==true || typeof item.url!=='string') reject('UNCONFIRMED_MEDIA','Upload each image through existing vendor product-media first.');
    let parsed;
    try { parsed = new URL(item.url); } catch { reject('INVALID_MEDIA_URL','The media service returned an invalid image URL.'); }
    if (!['https:','http:'].includes(parsed.protocol) || parsed.username || parsed.password || item.url.length>2000) reject('INVALID_MEDIA_URL','The media service returned an invalid image URL.');
    if (!urls.includes(item.url)) urls.push(item.url);
  }
  return urls;
}
function optionalLanguageCopy(value) {
  if (value == null) return {};
  if (!value || typeof value!=='object' || Array.isArray(value)) reject('INVALID_COPY','Translations must be language-keyed drafts.');
  const output={};
  for (const key of SPARK_SHOP_LANGUAGES) {
    const item=value[key];
    if (item==null) continue;
    if (!item || typeof item!=='object' || Array.isArray(item)) reject('INVALID_COPY','Translations must include a title and description.');
    output[key]={title:text(item.title,180),description:text(item.description,4000)};
  }
  return output;
}
function list(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(item => text(item,120)).filter(Boolean))].slice(0,20);
}
function normalizeVariants(value, images, basePrice) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 250) reject('INVALID_VARIANTS','Use at most 250 product variants.');
  const seen = new Set();
  return value.map((item,index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) reject('INVALID_VARIANT','Each variant needs a colour or size and a unique SKU.');
    const sku = text(item.sku,100).toUpperCase();
    const colour = text(item.colour ?? item.color,120), size = text(item.size,120);
    if (!sku || seen.has(sku) || (!colour && !size)) reject('INVALID_VARIANT','Each variant needs a colour or size and a unique SKU.');
    seen.add(sku);
    const paise = rupeesToPaise(item.priceRupees ?? item.price ?? basePrice);
    const price = Number(paise) / 100;
    const mrpValue = item.mrpRupees ?? item.mrp ?? price;
    const mrp = mrpValue === '' || mrpValue == null ? price : Number(rupeesToPaise(mrpValue)) / 100;
    if (mrp > 0 && price > mrp) reject('INVALID_VARIANT_PRICE','Variant selling price cannot exceed MRP.');
    const quantity = stock(item.stockQuantity ?? item.stock);
    const status = String(item.status || 'active').toLowerCase();
    if (!['active','inactive'].includes(status)) reject('INVALID_VARIANT','Variant status must be active or inactive.');
    return { sku, colour, size, price, mrp, stock: quantity, lowStockThreshold: item.lowStockThreshold == null ? 0 : stock(item.lowStockThreshold), imageUrls: images, status };
  });
}
export function buildSparkShopDraft(input) {
  if (!input || typeof input!=='object' || Array.isArray(input)) reject('INVALID_DRAFT','A product draft is required.');
  const name=text(input.productName ?? input.name ?? input.languageCopy?.en?.title,180);
  if (!name) reject('MISSING_NAME','Enter a product title.');
  const paise=input.pricePaise === undefined ? rupeesToPaise(input.priceRupees) : input.pricePaise;
  const price=paiseToRupees(paise);
  const category=text(input.category,120);
  if (!category) reject('MISSING_CATEGORY','Choose an existing Shop category.');
  const images=confirmedVendorImages(input.mediaReceipts ?? []);
  if (!images.length) reject('MISSING_IMAGE','Upload a confirmed product photo before continuing.');
  const variantMatrix=normalizeVariants(input.variantMatrix,images,price);
  let aggregateStock=variantMatrix.length ? 0 : stock(input.stockQuantity ?? input.stockQty);
  if (variantMatrix.length) {
    const active=variantMatrix.filter(row=>row.status==='active').reduce((sum,row)=>sum+row.stock,0);
    if (!Number.isSafeInteger(active) || active>MAX_STOCK) reject('INVALID_STOCK','Active variant stock must total no more than 2,147,483,647.');
    aggregateStock=active;
  }
  const description=text(input.description ?? input.languageCopy?.en?.description,4000);
  const translations=optionalLanguageCopy(input.languageCopy);
  translations.en={title:name,description};
  const colors=list(input.variantOptions?.colors ?? variantMatrix.map(row=>row.colour));
  const sizes=list(input.variantOptions?.sizes ?? variantMatrix.map(row=>row.size));
  const id=text(input.tempId,100);
  const sku=id ? `SPARK-${id.toUpperCase().replace(/[^A-Z0-9-]/g,'-').slice(0,72)}` : '';
  return Object.freeze({
    tempId:id,name,description,price,stock:String(aggregateStock),sku,category,
    collection:text(input.collection,120),imageUrls:Object.freeze(images),
    variantOptions:Object.freeze({colors:Object.freeze(colors),sizes:Object.freeze(sizes)}),
    variantMatrix:Object.freeze(variantMatrix),translations:Object.freeze(translations),
    source:'SPARK_STUDIO_DRAFT',requiresVendorReview:true
  });
}
export function buildSparkBulkShopDrafts(items) {
  if (!Array.isArray(items) || items.length<1 || items.length>SPARK_SHOP_MAX_BULK_ITEMS) reject('INVALID_BATCH_SIZE','Choose 1 to 10 products.');
  const ids=new Set();
  return Object.freeze(items.map((item,index)=>{
    const id=text(item?.tempId,100);
    if (!id || ids.has(id)) reject('INVALID_BATCH_ID','Every product needs a unique temporary ID.');
    ids.add(id);
    return {tempId:id,index,draft:buildSparkShopDraft(item)};
  }));
}
export function toVendorProductStudio(draft, sessionScope = '') {
  if (!draft || draft.source!=='SPARK_STUDIO_DRAFT' || draft.requiresVendorReview!==true) reject('INVALID_HANDOFF','A confirmed Spark draft is required.');
  const scope=text(sessionScope,240);
  return Object.freeze({area:'roles',screen:'BZ04',params:{sparkDraft:draft,...(scope?{sparkDraftSession:scope}:{})}});
}
export function sparkProductMatchesExpected(product, expected) {
  if (!product || !expected || String(product.sku || '').toUpperCase() !== String(expected.sku || '').toUpperCase()
    || product.name !== expected.name || Number(product.price) !== Number(expected.price) || Number(product.stock) !== Number(expected.stock)
    || String(product.status || '').toLowerCase() !== String(expected.status || 'published').toLowerCase()) return false;
  const imageUrls = Array.isArray(product.imageUrls) ? product.imageUrls : [];
  if (JSON.stringify(imageUrls) !== JSON.stringify(expected.imageUrls || [])) return false;
  const actual = Array.isArray(product.variantMatrix) ? product.variantMatrix : [];
  const variants = Array.isArray(expected.variantMatrix) ? expected.variantMatrix : [];
  if (actual.length !== variants.length) return false;
  return variants.every(row => {
    const saved = actual.find(item => String(item.sku || '').toUpperCase() === String(row.sku || '').toUpperCase());
    return Boolean(saved) && String(saved.colour || '') === String(row.colour || '') && String(saved.size || '') === String(row.size || '')
      && Number(saved.price) === Number(row.price) && Number(saved.stock) === Number(row.stock)
      && String(saved.status || 'active').toLowerCase() === String(row.status || 'active').toLowerCase();
  });
}
