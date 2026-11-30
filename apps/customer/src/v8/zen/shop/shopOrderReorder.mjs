const OUTCOMES = new Set(["added", "already_in_cart", "unavailable", "cart_full"]);
const COUNT_FIELDS = ["sourceLines", "added", "alreadyInCart", "unavailable", "cartFull"];
const nonNegativeCount = value => Number.isSafeInteger(value) && value >= 0;

export function parseShopOrderReorder(value) {
  const response = value?.payload && typeof value.payload === "object" ? value.payload : value;
  const summary = response?.summary;
  if (response?.status !== "success" || response.mode !== "add_missing_order_items" ||
      response.checkout_enabled !== false || !summary || typeof summary !== "object" ||
      !Array.isArray(response.items) || COUNT_FIELDS.some(field => !nonNegativeCount(summary[field]))) {
    throw new Error("HOWDI did not confirm a complete Reorder result.");
  }

  const counts = { added: 0, already_in_cart: 0, unavailable: 0, cart_full: 0 };
  const items = response.items.map(item => {
    const productId = String(item?.productId ?? "").trim();
    const quantity = Number(item?.quantity);
    if (!productId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10 || !OUTCOMES.has(item?.status)) {
      throw new Error("HOWDI returned an invalid Reorder item result.");
    }
    counts[item.status] += 1;
    return {
      productId,
      variantId: item.variantId == null || item.variantId === "" ? null : String(item.variantId),
      quantity,
      status: item.status,
      code: typeof item.code === "string" ? item.code : "",
      message: typeof item.message === "string" ? item.message : "",
    };
  });

  if (summary.sourceLines !== items.length || summary.added !== counts.added ||
      summary.alreadyInCart !== counts.already_in_cart || summary.unavailable !== counts.unavailable ||
      summary.cartFull !== counts.cart_full) {
    throw new Error("HOWDI's Reorder totals did not match its item results.");
  }
  return { status: response.status, mode: response.mode, checkout_enabled: false, summary: { ...summary }, items };
}

export function parseShopCartSnapshot(value) {
  const response = value?.payload && typeof value.payload === "object" ? value.payload : value;
  if (!response || !Array.isArray(response.lines)) throw new Error("HOWDI did not return a complete account bag.");
  return response.lines.map(line => {
    const productId = String(line?.productId ?? line?.product_id ?? "").trim();
    const quantity = Number(line?.quantity);
    const unitPrice = Number(line?.unitPrice ?? line?.unit_price ?? line?.price ?? 0);
    if (!productId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error("HOWDI returned an invalid account bag item.");
    }
    return {
      productId,
      variantId: line?.variantId == null && line?.variant_id == null ? null : String(line.variantId ?? line.variant_id),
      quantity,
      name: String(line?.name || line?.product_name || ""),
      image: String(line?.image || line?.image_url || ""),
      maker: String(line?.creator?.public_username || line?.maker || ""),
      option: String(line?.variantLabel || line?.variant_label || line?.option || ""),
      unitPrice,
    };
  });
}

export function describeShopReorderError(error) {
  const status = Number(error?.status ?? error?.statusCode ?? 0);
  const code = String(error?.code || error?.body?.code || "");
  if (error?.sent === false || error?.requestAttempted === false || error?.offlineBeforeSend === true) {
    return { kind: "offline", uncertain: false, message: "You're offline, so the reorder was not sent. Reconnect and try again." };
  }
  if (status === 401 || code === "CUSTOMER_SESSION_REQUIRED" || code === "SESSION_CHANGED") {
    return { kind: "auth", uncertain: false, message: "Your session expired. Sign in again to reorder this purchase." };
  }
  if (status === 404 || code === "ORDER_NOT_FOUND") {
    return { kind: "missing", uncertain: false, message: "This order could not be found for your account. Refresh your orders and try again." };
  }
  if (status === 409 && code === "ORDER_HAS_NO_REORDERABLE_ITEMS") {
    return { kind: "empty", uncertain: false, message: "None of the items in this order can be reordered right now." };
  }
  if (status === 409) {
    return { kind: "conflict", uncertain: false, message: "This order cannot be reordered right now." };
  }
  if (status === 400 || code === "REORDER_QUERY_UNSUPPORTED") {
    return { kind: "invalid", uncertain: false, message: "The reorder request was rejected. Refresh your orders before trying again." };
  }
  if (status === 503 || status >= 500 || error?.sent === true || error?.requestAttempted === true || (!status && error?.sent !== false && error?.requestAttempted !== false)) {
    const message = status === 503 || code === "SHOP_REORDER_UNAVAILABLE"
      ? "The Shop reorder service is temporarily unavailable. It was not sent again. Check your bag before deciding what to do next."
      : "We couldn't confirm whether this reorder completed. It was not sent again. Check your bag before deciding what to do next.";
    return { kind: "uncertain", uncertain: true, message };
  }
  return { kind: "error", uncertain: false, message: "We couldn't reorder this purchase. Try again when the Shop is available." };
}
