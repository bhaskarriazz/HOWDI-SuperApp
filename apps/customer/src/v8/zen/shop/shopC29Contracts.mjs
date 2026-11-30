export const VENDOR_REPORT_PERIODS = Object.freeze(["day", "week", "month"]);

const nonNegativeInteger = value => Number.isSafeInteger(Number(value)) && Number(value) >= 0;
const finiteMoney = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

/** Validate the exact C29-B1 owner-scoped vendor report before displaying figures. */
export function parseVendorOrderReport(value, expectedPeriod) {
  const report = value?.report || value;
  if (!report || report.status !== "success" || report.version !== "C29-B1-REPORT-1") {
    throw new Error("The vendor report contract is unavailable or not recognized.");
  }
  if (!VENDOR_REPORT_PERIODS.includes(expectedPeriod) || report.period !== expectedPeriod) {
    throw new Error("The vendor report period did not match the selected range.");
  }
  const orders = report.orders;
  const inventory = report.inventory;
  const sales = report.sales;
  if (!orders || !inventory || !sales || sales.currency !== "INR" ||
      !nonNegativeInteger(orders.total) || !nonNegativeInteger(orders.cancelled) ||
      !nonNegativeInteger(orders.exceptions) || !nonNegativeInteger(orders.providerConfirmed) ||
      !orders.fulfilmentCounts || typeof orders.fulfilmentCounts !== "object" || Array.isArray(orders.fulfilmentCounts) ||
      !nonNegativeInteger(inventory.publishedProducts) || !nonNegativeInteger(inventory.lowStockProducts) ||
      !nonNegativeInteger(inventory.outOfStockProducts) || !nonNegativeInteger(sales.units) ||
      !finiteMoney(sales.placedLineTotal) || !finiteMoney(sales.recordedPlatformCommission)) {
    throw new Error("The vendor report contains incomplete or invalid totals.");
  }
  if (sales.expectedVendorNetBeforeProviderFeesTaxRefunds !== null &&
      !finiteMoney(sales.expectedVendorNetBeforeProviderFeesTaxRefunds)) {
    throw new Error("The vendor report returned an invalid net estimate.");
  }
  if (report.sandbox?.moneyOperations !== "disabled" || report.sandbox?.realPayments !== false ||
      sales.settlementStatus !== "NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION") {
    throw new Error("The vendor report did not confirm the required non-settlement safeguards.");
  }
  return report;
}

/** Build the catalog order payload from the authenticated persistent cart only. */
export function orderItemsFromBag(lines) {
  if (!Array.isArray(lines) || lines.length === 0) throw new Error("Your bag is empty.");
  return lines.map(line => {
    const productId = String(line?.productId ?? "").trim();
    const quantity = Number(line?.quantity);
    if (!productId || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error("A bag item is invalid. Refresh your bag before checkout.");
    }
    const variantId = line?.variantId == null || line.variantId === "" ? null : String(line.variantId);
    return { product_id: productId, variant_id: variantId, quantity };
  });
}

/** Allow another cart step only below the server-reported, stock-aware line limit. */
export function canIncreaseCartQuantity(quantity, validation) {
  const current = Number(quantity);
  const maximum = validation?.maxQuantity;
  return validation?.status === "ok" && Number.isSafeInteger(current) && current > 0 &&
    Number.isSafeInteger(maximum) && maximum >= current && current < maximum;
}

/** Treat quote totals as authoritative only when returned with a fresh server token. */
export function parseOrderQuote(value) {
  const quote = value?.quote || value;
  const pricing = quote?.pricing;
  if (quote?.status !== "success" || typeof quote.quote_token !== "string" || quote.quote_token.length < 24 ||
      !pricing || !["subtotal", "discountTotal", "shippingTotal", "taxTotal", "grandTotal"].every(k => finiteMoney(pricing[k])) ||
      !quote.expires_at || !Number.isFinite(Date.parse(quote.expires_at)) || Date.parse(quote.expires_at) <= Date.now()) {
    throw new Error("HOWDI did not return a complete, unexpired checkout quote.");
  }
  return quote;
}

/** Require the real owner-scoped order shape before displaying a placed order. */
export function parseCreatedOrder(value) {
  if (value?.status !== "success" || !value.order || typeof value.order.id !== "string" ||
      !value.order.order_number || !value.order.status || !value.order.payment_status ||
      !Number.isFinite(Number(value.order.grand_total))) {
    throw new Error("The order service did not confirm a complete order.");
  }
  return value.order;
}

export function allShipmentsDelivered(order) {
  const shipments = order?.shipments;
  return Array.isArray(shipments) && shipments.length > 0 &&
    shipments.every(s => String(s?.status || "").toUpperCase() === "DELIVERED");
}

/** Recover the persisted customer receipt state from the authenticated order read model. */
export function receiptFromOrderReadModel(order) {
  const shipments = order?.fulfillment?.shipments;
  if (!Array.isArray(shipments) || shipments.length === 0) return null;
  const confirmed = shipments.filter(shipment => Array.isArray(shipment?.events) && shipment.events.some(event =>
    String(event?.type || "").toUpperCase() === "CUSTOMER_RECEIPT_CONFIRMED"));
  return confirmed.length === shipments.length ? { status: "CUSTOMER_CONFIRMED", shipmentCount: shipments.length } : null;
}

export function parseReceiptConfirmation(value) {
  if (value?.status !== "success" || value.receipt?.status !== "CUSTOMER_CONFIRMED" ||
      !nonNegativeInteger(value.receipt.shipmentCount)) {
    throw new Error("The server did not confirm receipt for every delivered shipment.");
  }
  return value.receipt;
}
