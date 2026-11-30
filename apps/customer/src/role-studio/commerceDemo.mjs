/*
 * Issue #148 F1: deterministic, fictional commerce examples for the isolated
 * Founder Studio. This module is not a commerce service. It never persists,
 * reserves stock, collects cash, writes a ledger, or contacts an API.
 */
export const F1_PRODUCTS = Object.freeze([
  Object.freeze({ id: "demo-product-tote", sku: "DEMO-TOTE-01", name: "Fictional handwoven tote", category: "Handmade", description: "Synthetic catalog item for the clickable Founder walkthrough.", unitPricePaise: 45000, stock: 18, status: "published", lowStockThreshold: 5 }),
  Object.freeze({ id: "demo-product-kit", sku: "DEMO-KIT-02", name: "Fictional craft kit", category: "Arts & crafts", description: "Synthetic catalog item; no real merchant or inventory is involved.", unitPricePaise: 25000, stock: 3, status: "published", lowStockThreshold: 5 }),
  Object.freeze({ id: "demo-product-notebook", sku: "DEMO-NOTE-03", name: "Fictional notebook set", category: "Stationery", description: "Synthetic catalog item used only to exercise the customer flow.", unitPricePaise: 18000, stock: 0, status: "published", lowStockThreshold: 5 }),
  Object.freeze({ id: "demo-product-draft", sku: "DEMO-DRAFT-04", name: "Fictional draft product", category: "Other", description: "A local draft example; it is not published to Shop.", unitPricePaise: 32000, stock: 7, status: "draft", lowStockThreshold: 5 }),
]);

export const F1_FINANCE_SCENARIO = Object.freeze({
  currency: "INR",
  basis: "FICTIONAL TEST-MODE SCENARIO — not an approved price, tax calculation, commission policy, charge, receivable, settlement, or ledger entry.",
  today: Object.freeze({ orderCount: 2, orderValuePaise: 185000 }),
  sevenDays: Object.freeze({ orderCount: 8, orderValuePaise: 642000 }),
  currentMonth: Object.freeze({ orderCount: 19, orderValuePaise: 1475000 }),
  exampleOrder: Object.freeze({
    subtotalPaise: 95000,
    discountPaise: 5000,
    taxableBasePaise: 90000,
    tax: null,
    shippingPaise: 4000,
    packingPaise: 1500,
    commission: null,
    providerCost: null,
    indicativeBeforeUnconfiguredItemsPaise: 95500,
    receivable: null,
  }),
});

export function rupeesFromPaise(value) {
  return `₹${(Number(value || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function makeSyntheticVendorOrders(now = Date.now()) {
  const rows = [
    ["DEMO-148-001", 0, "NEW", 120000, "Cotton craft kit", 2],
    ["DEMO-148-002", 0, "ACCEPTED", 65000, "Handwoven tote", 1],
    ["DEMO-148-003", 1, "ACCEPTED", 80000, "Notebook set", 4],
    ["DEMO-148-004", 2, "PACKED", 90000, "Craft kit", 3],
    ["DEMO-148-005", 3, "SHIPPED", 110000, "Tote", 2],
    ["DEMO-148-006", 4, "SHIPPED", 55000, "Notebook set", 2],
    ["DEMO-148-007", 5, "DELIVERED", 150000, "Mixed craft set", 5],
    ["DEMO-148-008", 1, "PREPARING", 42000, "Craft kit", 1],
    ["DEMO-148-009", 2, "OUT_FOR_DELIVERY", 36000, "Tote", 1],
    ["DEMO-148-010", 8, "CANCELLED", 24000, "Tote", 1],
    ["DEMO-148-011", 10, "RETURN_REQUESTED", 38000, "Craft kit", 1],
  ];
  return rows.map(([orderNumber, daysAgo, status, amountPaise, name, qty], i) => ({
    id: `f1-order-${i + 1}`,
    orderNumber,
    customerName: i % 2 ? "Fictional customer B" : "Fictional customer A",
    createdAt: new Date(now - daysAgo * 86400000).toISOString(),
    vendorTotal: amountPaise / 100,
    grandTotal: amountPaise / 100,
    items: [{ id: `f1-item-${i + 1}`, name, qty, status, lineTotal: amountPaise / 100, unitPrice: amountPaise / 100 / qty }],
    capabilities: { can_pack: false },
    synthetic: true,
  }));
}

export function summarizeOrderStatuses(orders) {
  const rows = Array.isArray(orders) ? orders : [];
  const counts = { received: rows.length, pending: 0, accepted: 0, preparing: 0, packed: 0, shipped: 0, outForDelivery: 0, delivered: 0, cancelled: 0, returnRequested: 0, exceptions: 0 };
  for (const order of rows) {
    const status = String(order.status || order.items?.[0]?.status || "").toUpperCase();
    if (["NEW", "PENDING"].includes(status)) counts.pending += 1;
    else if (status === "ACCEPTED") counts.accepted += 1;
    else if (status === "PREPARING") counts.preparing += 1;
    else if (status === "PACKED") counts.packed += 1;
    else if (status === "SHIPPED") counts.shipped += 1;
    else if (["OUT_FOR_DELIVERY", "OUT FOR DELIVERY"].includes(status)) counts.outForDelivery += 1;
    else if (status === "DELIVERED") counts.delivered += 1;
    else if (status === "CANCELLED") counts.cancelled += 1;
    else if (status === "RETURN_REQUESTED") counts.returnRequested += 1;
    else counts.exceptions += 1;
  }
  return counts;
}
