'use strict';
// Called before any product mutation. Keep the existing price/identity/visibility gates.
function validateProductMutation(body, existing = {}) {
 if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Invalid product details';
 const classification = [body.name ?? existing.name, body.category ?? existing.category,
  body.subcategory ?? existing.subcategory, body.productType ?? body.product_type ?? existing.product_type]
  .filter(value => typeof value === 'string').join(' ').normalize('NFKC').toLowerCase();
 if (/\b(pharmacy|pharmaceuticals?|medicines?|medications?|prescriptions?|otc|drugstore)\b/.test(classification) ||
     /\b(paracetamol|acetaminophen|ibuprofen|aspirin|amoxicillin|azithromycin|metformin|insulin|omeprazole|cetirizine|diclofenac|antibiotic|cough syrup|inhaler)\b/.test(classification)) {
  return 'Pharmacy and medicine listings are not allowed in HOWDI Shop.';
 }
 const int = n => (typeof n === 'number' || (typeof n === 'string' && n.trim() !== '')) && Number.isInteger(Number(n)) && Number(n)>=0 && Number(n)<=2147483647;
 const price = n => (typeof n === 'number' || (typeof n === 'string' && n.trim() !== '')) && Number.isFinite(Number(n)) && Number(n)>=0;
 for (const k of ['stock','lowStockThreshold']) if(body[k] !== undefined && !int(body[k])) return 'Stock and alert quantities must be whole, non-negative numbers';
 for (const k of ['price','mrp']) if(body[k] !== undefined && !price(body[k])) return 'Enter valid product prices';
 if (body.variantMatrix !== undefined) {
  if (!Array.isArray(body.variantMatrix) || body.variantMatrix.length>250) return 'Use at most 250 variants';
  const skus=new Set();
  for(const v of body.variantMatrix) {
   if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.sku!=='string' || !v.sku.trim() || v.sku.length>100) return 'Each variant needs a SKU';
   const sku=v.sku.trim().toUpperCase();if(skus.has(sku))return 'Variant SKUs must be unique';skus.add(sku);
   for(const k of ['stock','lowStockThreshold'])if(v[k]!==undefined && !int(v[k]))return 'Variant stock must be a whole, non-negative number';
   for(const k of ['price','mrp'])if(v[k]!==undefined && !price(v[k]))return 'Enter valid variant prices';
   if(Number(v.mrp)>0 && Number(v.price)>Number(v.mrp))return 'Variant selling price cannot exceed MRP';
  }
 }
 return null;
}
const PRODUCT_GALLERY_LIMIT = 12;
function normalizeProductImageUrls(value) {
  const rows = Array.isArray(value) ? value : (value === undefined || value === null ? [] : [value]);
  const out = [];
  for (const item of rows) {
    const url = String(item ?? '').trim().slice(0, 2000);
    if (!/^https?:\/\//i.test(url) || out.includes(url)) continue;
    out.push(url);
    if (out.length === PRODUCT_GALLERY_LIMIT) break;
  }
  return out;
}
// Preserve omitted Studio settings on ordinary edits. Only known Studio fields
// are projected from the locked row; no identity or credential is copied.
function mergeStudioFields(row = {}, body = {}) {
 const columns={productType:'product_type',shortDescription:'short_description',highlights:'highlights',materials:'materials',specifications:'specifications',sizeChart:'size_chart',careInstructions:'care_instructions',personalisationEnabled:'personalisation_enabled',personalisationDetails:'personalisation_details',processingDays:'processing_days',campaignPermission:'campaign_permission',howdiFundedPermission:'howdi_funded_permission',maxCampaignDiscount:'max_campaign_discount',minVendorSettlement:'min_vendor_settlement',campaignTypes:'campaign_types',vendorOfferEnabled:'vendor_offer_enabled',vendorOfferType:'vendor_offer_type',vendorOfferValue:'vendor_offer_value',vendorOfferStart:'vendor_offer_start',vendorOfferEnd:'vendor_offer_end',offerStock:'offer_stock'};
 return {...Object.fromEntries(Object.entries(columns).map(([key,col])=>[key,row[col]])),...body};
}
module.exports={validateProductMutation,PRODUCT_GALLERY_LIMIT,normalizeProductImageUrls,mergeStudioFields};
