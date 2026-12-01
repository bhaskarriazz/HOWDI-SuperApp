const MAX_STOCK = 2147483647;

const failureCode = error => String(error?.code || error?.body?.code || "");
const stockError = message => Object.assign(new Error(message), { code: "VENDOR_STOCK_RECEIPT_UNCONFIRMED", sent: true, requestAttempted: true });

export function vendorStockDraft(value) {
  const matrix = Array.isArray(value) ? value : [];
  return Object.fromEntries(matrix.filter(row => row && row.id != null).map(row => [String(row.id), String(row.stock ?? 0)]));
}

export function parseVariantStockReceipt(value, { variantId, stock }) {
  const response = value?.payload && typeof value.payload === "object" ? value.payload : value;
  const product = response?.product;
  const variant = response?.variant;
  const matrix = product?.variantMatrix ?? product?.variant_matrix;
  if (response?.status !== "success" || response.mode !== "variant" ||
      String(variant?.id ?? "") !== String(variantId) || Number(variant?.stock) !== stock ||
      !product || !Array.isArray(matrix)) {
    throw stockError("The server did not confirm this variant stock update.");
  }
  const saved = matrix.find(row => String(row?.id ?? "") === String(variantId));
  if (!saved || Number(saved.stock) !== stock) throw stockError("The server stock readback did not match this variant update.");
  return { product, matrix };
}

export function describeProductEditStockError(error) {
  const code = failureCode(error);
  if (code === "VARIANT_ID_REQUIRED") return {
    kind: "variant_required",
    message: "HOWDI rejected this parent stock value because the product has variants. The product edit was not saved. Refresh the catalog and change stock for a specific variant.",
  };
  if (code === "AGGREGATE_STOCK_LIMIT") return {
    kind: "aggregate_limit",
    message: "HOWDI rejected this edit because active variant stock exceeds the supported product total. No product changes were saved. Lower one or more variant quantities, then save again.",
  };
  return { kind: "other", message: error?.message || "Couldn't save this product. No automatic retry was sent." };
}

export function describeVariantStockError(error, savedCount = 0) {
  const code = failureCode(error);
  if (code === "VARIANT_ID_REQUIRED") return {
    kind: "variant_required", uncertain: false,
    message: "HOWDI requires a specific variant for this stock change. It was not retried. Refresh the product and select a variant row.",
  };
  if (code === "AGGREGATE_STOCK_LIMIT") return {
    kind: "aggregate_limit", uncertain: false,
    message: `HOWDI rejected this variant quantity because active variant stock would exceed the supported product total. This quantity was not saved.${savedCount ? ` ${savedCount} earlier variant update${savedCount === 1 ? " was" : "s were"} confirmed saved.` : ""} Adjust stock and submit again when ready.`,
  };
  if (error?.sent === false || error?.requestAttempted === false) return {
    kind: "offline", uncertain: false,
    message: "You're offline, so this variant stock update was not sent. Reconnect and submit it again.",
  };
  if (error?.sent === true || error?.requestAttempted === true || !error?.status || Number(error.status) >= 500) return {
    kind: "uncertain", uncertain: true,
    message: `HOWDI could not confirm this variant stock update. No later variants were sent.${savedCount ? ` ${savedCount} earlier variant update${savedCount === 1 ? " was" : "s were"} confirmed saved.` : ""} Refresh variant stock before trying again.`,
  };
  return { kind: "other", uncertain: false, message: error?.message || "This variant stock update was not confirmed." };
}

export function isValidVariantStock(value) {
  if (typeof value === "string" && value.trim() === "") return false;
  return Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= MAX_STOCK;
}
