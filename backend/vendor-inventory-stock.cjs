'use strict';

const PRODUCT_STOCK_ROUTE = /^\/api\/vendor\/products\/(\d+)\/stock\/?$/;
const MAX_BIGINT_ID = 9223372036854775807n;
const MAX_INTEGER_STOCK = 2147483647;

function normalizeBigintId(value) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const text = String(value ?? '');
  if (!/^[1-9]\d{0,18}$/.test(text)) return null;
  try { return BigInt(text) <= MAX_BIGINT_ID ? text : null; }
  catch { return null; }
}

function parseStock(value) {
  if (!(typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))) return null;
  const stock = Number(value);
  return Number.isInteger(stock) && stock >= 0 && stock <= MAX_INTEGER_STOCK ? stock : null;
}

function productEditRequestsInventoryChange(body, existing, { stock, lowStock } = {}) {
  return (body?.stock !== undefined && body.stock !== null && stock !== Number(existing?.stock || 0))
    || (body?.lowStockThreshold !== undefined && body.lowStockThreshold !== null && lowStock !== Number(existing?.low_stock_threshold || 0))
    || body?.variantMatrix !== undefined;
}

function stableProductPayload(row, productPayload) {
  const payload = productPayload(row);
  return payload && typeof payload === 'object' ? { ...payload, id: String(row.id) } : payload;
}

async function reconcileProductEditStock(client, {
  productId,
  vendorId,
  requestedStock = null,
  previousStock = null,
  variantMatrixProvided = false,
}) {
  const owner = (await client.query(
    `SELECT id FROM vendor_products WHERE id=$1 AND vendor_profile_id=$2 AND status<>'archived' FOR UPDATE`,
    [productId, vendorId],
  )).rows[0];
  if (!owner) return { ok: false, status: 404, code: 'PRODUCT_NOT_FOUND', message: 'Product not found.' };

  const variants = (await client.query(
    `SELECT id,status,stock FROM vendor_product_variants WHERE product_id=$1 AND vendor_profile_id=$2 ORDER BY id FOR UPDATE`,
    [productId, vendorId],
  )).rows;
  if (!variants.length) return { ok: true, mode: 'product', stock: requestedStock ?? previousStock };

  let activeTotal = 0n;
  for (const row of variants) {
    if (String(row.status || 'active').trim().toLowerCase() === 'active') activeTotal += BigInt(row.stock);
  }
  if (activeTotal > BigInt(MAX_INTEGER_STOCK)) {
    return { ok: false, status: 409, code: 'AGGREGATE_STOCK_LIMIT', message: 'Active variant stock exceeds the product stock limit. Nothing was changed.' };
  }

  const aggregateStock = Number(activeTotal);
  if (!variantMatrixProvided && requestedStock !== null && requestedStock !== undefined
      && requestedStock !== previousStock && requestedStock !== aggregateStock) {
    return {
      ok: false,
      status: 409,
      code: 'VARIANT_ID_REQUIRED',
      message: 'Variant products use per-variant stock. Update a specific variant or keep the current aggregate.',
    };
  }

  const updated = (await client.query(
    `UPDATE vendor_products SET stock=$1,updated_at=NOW()
     WHERE id=$2 AND vendor_profile_id=$3 AND status<>'archived' RETURNING id,stock`,
    [aggregateStock, productId, vendorId],
  )).rows[0];
  if (!updated) return { ok: false, status: 404, code: 'PRODUCT_NOT_FOUND', message: 'Product not found.' };
  return { ok: true, mode: 'variant_aggregate', stock: aggregateStock };
}

async function requireActiveVendorOperationAccess(db, loadVendorOperationAccess, { vendorProfileId, userId } = {}) {
  let access;
  try {
    access = await loadVendorOperationAccess(db, { vendorProfileId, userId, lock: true });
  } catch {
    return { ok: false, status: 503, code: 'VENDOR_CAPABILITY_UNAVAILABLE', message: 'Vendor access could not be verified.' };
  }
  if (!access?.eligible) {
    return { ok: false, status: 403, code: 'VENDOR_CAPABILITY_INACTIVE', message: 'An active, verified Vendor capability is required.' };
  }
  return { ok: true };
}

function createVendorInventoryStock({ pool, getSessionUserFromRequest, getVendorForUser, getBody, sendJSON, productPayload, loadVendorOperationAccess }) {
  if (!pool || typeof getSessionUserFromRequest !== 'function' || typeof getVendorForUser !== 'function'
      || typeof getBody !== 'function' || typeof sendJSON !== 'function' || typeof productPayload !== 'function'
      || typeof loadVendorOperationAccess !== 'function') {
    throw new TypeError('Vendor inventory stock dependencies are required');
  }

  async function handle(req, res, pathname) {
    if (req.method !== 'PUT') return false;
    const match = PRODUCT_STOCK_ROUTE.exec(pathname);
    if (!match) return false;

    res.setHeader('Cache-Control', 'private, no-store');
    const productId = normalizeBigintId(match[1]);
    if (!productId) {
      sendJSON(res, 400, { status: 'error', code: 'INVALID_PRODUCT_ID', message: 'A valid product id is required.' });
      return true;
    }

    let user;
    try { user = await getSessionUserFromRequest(req); }
    catch {
      sendJSON(res, 503, { status: 'error', code: 'VENDOR_SESSION_UNAVAILABLE', message: 'Vendor access could not be verified.' });
      return true;
    }
    if (!user) {
      sendJSON(res, 401, { status: 'error', message: 'Vendor session is missing or expired' });
      return true;
    }

    let vendor;
    try { vendor = await getVendorForUser(user.id); }
    catch {
      sendJSON(res, 503, { status: 'error', code: 'VENDOR_PROFILE_UNAVAILABLE', message: 'Vendor access could not be verified.' });
      return true;
    }
    if (!vendor) {
      sendJSON(res, 403, { status: 'error', message: 'Vendor profile not found' });
      return true;
    }

    let body;
    try { body = await getBody(req); }
    catch {
      sendJSON(res, 400, { status: 'error', code: 'INVALID_REQUEST_BODY', message: 'The stock update body is invalid.' });
      return true;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJSON(res, 400, { status: 'error', code: 'INVALID_REQUEST_BODY', message: 'The stock update body is invalid.' });
      return true;
    }
    const stock = parseStock(body.stock);
    if (stock === null) {
      sendJSON(res, 400, { status: 'error', code: 'INVALID_STOCK', message: 'Stock must be a whole number from 0 to 2147483647.' });
      return true;
    }
    const hasVariantId = body.variantId !== undefined && body.variantId !== null && body.variantId !== '';
    const variantId = hasVariantId ? normalizeBigintId(body.variantId) : null;
    if (hasVariantId && !variantId) {
      sendJSON(res, 400, { status: 'error', code: 'INVALID_VARIANT_ID', message: 'A valid variant id is required.' });
      return true;
    }

    let client;
    let transactionOpen = false;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      transactionOpen = true;

      const operationAccess = await requireActiveVendorOperationAccess(client, loadVendorOperationAccess, {
        vendorProfileId: vendor.id,
        userId: user.id,
      });
      if (!operationAccess.ok) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        sendJSON(res, operationAccess.status, { status: 'error', code: operationAccess.code, message: operationAccess.message });
        return true;
      }

      const product = (await client.query(
        `SELECT * FROM vendor_products WHERE id=$1 AND vendor_profile_id=$2 AND status<>'archived' FOR UPDATE`,
        [productId, vendor.id],
      )).rows[0];
      if (!product) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        sendJSON(res, 404, { status: 'error', message: 'Product not found' });
        return true;
      }

      const variants = (await client.query(
        `SELECT * FROM vendor_product_variants WHERE product_id=$1 AND vendor_profile_id=$2 ORDER BY id FOR UPDATE`,
        [productId, vendor.id],
      )).rows;

      if (variantId) {
        const variant = (await client.query(
          `UPDATE vendor_product_variants SET stock=$1,updated_at=NOW()
           WHERE id=$2 AND product_id=$3 AND vendor_profile_id=$4 RETURNING id,status,stock`,
          [stock, variantId, productId, vendor.id],
        )).rows[0];
        if (!variant) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          sendJSON(res, 404, { status: 'error', code: 'VARIANT_NOT_FOUND', message: 'Variant not found for this product.' });
          return true;
        }

        const aggregate = (await client.query(
          `SELECT COALESCE(SUM(stock),0)::text AS total FROM vendor_product_variants
           WHERE product_id=$1 AND vendor_profile_id=$2 AND status='active'`,
          [productId, vendor.id],
        )).rows[0];
        const aggregateStock = BigInt(aggregate?.total || '0');
        if (aggregateStock > BigInt(MAX_INTEGER_STOCK)) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          sendJSON(res, 409, { status: 'error', code: 'AGGREGATE_STOCK_LIMIT', message: 'Active variant stock exceeds the product stock limit. Nothing was changed.' });
          return true;
        }

        const updatedProduct = (await client.query(
          `UPDATE vendor_products SET stock=$1,updated_at=NOW()
           WHERE id=$2 AND vendor_profile_id=$3 AND status<>'archived' RETURNING *`,
          [Number(aggregateStock), productId, vendor.id],
        )).rows[0];
        const variantMatrix = variants.map(row => ({
          id: row.id,
          colour: row.colour || '',
          size: row.size_value || '',
          sku: row.sku,
          mrp: Number(row.mrp || 0),
          price: Number(row.price || 0),
          stock: String(row.id) === String(variant.id) ? Number(variant.stock) : Number(row.stock || 0),
          lowStockThreshold: Number(row.low_stock_threshold || 0),
          imageUrls: Array.isArray(row.image_urls) ? row.image_urls : [],
          status: row.status || 'active',
        }));
        await client.query('COMMIT');
        transactionOpen = false;
        sendJSON(res, 200, {
          status: 'success',
          message: 'Variant stock updated',
          mode: 'variant',
          variant: { id: String(variant.id), status: variant.status, stock: Number(variant.stock) },
          product: stableProductPayload({ ...updatedProduct, variant_matrix: variantMatrix }, productPayload),
        });
        return true;
      }

      if (variants.length) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        sendJSON(res, 409, {
          status: 'error',
          code: 'VARIANT_ID_REQUIRED',
          message: 'This product has variants. Select one variant to update its stock.',
        });
        return true;
      }

      const updatedProduct = (await client.query(
        `UPDATE vendor_products SET stock=$1,updated_at=NOW()
         WHERE id=$2 AND vendor_profile_id=$3 AND status<>'archived' RETURNING *`,
        [stock, productId, vendor.id],
      )).rows[0];
      await client.query('COMMIT');
      transactionOpen = false;
      sendJSON(res, 200, { status: 'success', message: 'Stock updated', mode: 'product', product: stableProductPayload(updatedProduct, productPayload) });
      return true;
    } catch {
      if (transactionOpen) {
        try { await client.query('ROLLBACK'); } catch {}
      }
      sendJSON(res, 503, { status: 'error', code: 'VENDOR_INVENTORY_UNAVAILABLE', message: 'Unable to update inventory. Reload and retry.' });
      return true;
    } finally {
      if (client) client.release();
    }
  }

  return { handle };
}

module.exports = {
  createVendorInventoryStock,
  normalizeBigintId,
  parseStock,
  productEditRequestsInventoryChange,
  requireActiveVendorOperationAccess,
  reconcileProductEditStock,
  PRODUCT_STOCK_ROUTE,
};
