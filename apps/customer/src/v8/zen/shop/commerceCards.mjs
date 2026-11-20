// Typed, least-data payloads for Gemini's canonical Connect message tray.
// Selecting a record does not send it; the host confirms the action and owns
// recipient-safe rendering through the server-backed message contract.
const idOf = (value) => {
  const id = String(value ?? "").trim();
  return id && id.length <= 120 ? id : null;
};

export function shopProductCard(product) {
  const id = idOf(product?.id);
  if (!id) throw new Error("This product has no shareable catalogue reference.");
  return Object.freeze({
    kind: "commerce-card",
    version: 1,
    domain: "shop",
    record_type: "product",
    reference: id,
    label: String(product?.name || "Shop product").trim().slice(0, 120) || "Shop product",
    destination: Object.freeze({ area: "shop", screen: "SH03", params: Object.freeze({ id }) }),
    public_path: `/shop/product/${encodeURIComponent(id)}`,
    visibility: "public_catalogue",
  });
}

export function shopOrderCard(order) {
  const id = idOf(order?.id);
  if (!id) throw new Error("This order has no shareable order reference.");
  const orderNumber = String(order?.order_number || order?.code || "Your Shop order").trim().slice(0, 80);
  return Object.freeze({
    kind: "commerce-card",
    version: 1,
    domain: "shop",
    record_type: "order_reference",
    reference: id,
    label: orderNumber || "Your Shop order",
    destination: Object.freeze({ area: "shop", screen: "SH06", params: Object.freeze({ orderId: id }) }),
    visibility: "recipient_projection_required",
    requires_server_projection: true,
  });
}

export function isShopCommerceCard(value) {
  return value?.kind === "commerce-card" && value?.version === 1 && value?.domain === "shop" &&
    ["product", "order_reference"].includes(value?.record_type) && Boolean(idOf(value?.reference));
}
