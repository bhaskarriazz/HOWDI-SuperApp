'use strict';
// Called before any product mutation. Keep the existing price/identity/visibility gates.
function validateProductMutation(body) {
 if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Invalid product details';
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
module.exports={validateProductMutation};
