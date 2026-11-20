// CW2 → Gemini Home continuation contract. Public product links come from the
// Home DTO; private order routes use only an account-owned order already read
// through the signed-in user's order service.
const PRODUCT_CODE = /^PRD-[0-9A-F]{12}$/;
const cleanId = value => {
  const id = String(value ?? "").trim();
  return id && id.length <= 120 && !/[\u0000-\u001f\u007f]/.test(id) ? id : "";
};

export function homeProductDestination(product) {
  const code = String(product?.public_key || "");
  const route = String(product?.route || "");
  if (product?.type !== "product" || !PRODUCT_CODE.test(code) || route !== `/shop/products/${code}`) return null;
  return Object.freeze({ kind: "public-route", area: "shop", route });
}

export function homeCatalogueDestination({ category } = {}) {
  const value = String(category || "").trim().slice(0, 60);
  if (!value) return Object.freeze({ area: "shop", screen: "SH01", params: Object.freeze({}) });
  return Object.freeze({ area: "shop", screen: "SH02", params: Object.freeze({ q: "", category: value }) });
}

// Call only with an own-order record from the authenticated account's order
// list/timeline. A message recipient must use the server's commerce projection.
export function homeOwnOrderDestination(order) {
  const orderId = cleanId(order?.id ?? order?.order_id);
  if (!orderId) return null;
  return Object.freeze({ area: "shop", screen: "SH06", params: Object.freeze({ orderId }) });
}
