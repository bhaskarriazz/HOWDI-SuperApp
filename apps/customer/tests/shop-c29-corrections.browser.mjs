// Mounted React smoke for the C29 Bag render, vendor fail-closed action gates,
// and stale/expired quote corrections. All API responses below are synthetic.
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.FIXTURE_BASE || "http://127.0.0.1:5213";
const out = process.env.EVIDENCE_DIR || "/tmp/howdi-shop-c29-corrections";
const testOrderUi = process.env.SHOP_TEST_UI === "1";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const results = [];
const widths = (process.env.WIDTHS || "390,1440").split(",").map(Number).filter(Number.isFinite);
const quoteRequests = [];
const orderWrites = [];
const vendorWrites = [];
const receiptWrites = [];
const paymentStatusBeforeReceipt = [];
const product = { id: "987654", name: "Synthetic mug", images: [], variants: [], price: { current: 100 }, availability: { state: "in_stock" }, creator: { public_username: "synthetic_maker" }, reviews: { count: 0, average: 0 } };
const report = period => ({ status: "success", version: "C29-B1-REPORT-1", period,
  orders: { total: 1, cancelled: 0, exceptions: 0, providerConfirmed: 0, fulfilmentCounts: { NEW: 1 } },
  inventory: { publishedProducts: 1, lowStockProducts: 0, outOfStockProducts: 0 },
  sales: { currency: "INR", units: 0, placedLineTotal: 0, recordedPlatformCommission: 0, expectedVendorNetBeforeProviderFeesTaxRefunds: null, settlementStatus: "NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION" },
  sandbox: { moneyOperations: "disabled", realPayments: false } });
const baseVendorOrder = ({ grant = false, status = "PLACED", confirmation = "CONFIRMED_COD", payment = "PENDING", items = [{ status: "NEW" }], vendorProfileId = "vendor-a" } = {}) => ({
  id: "synthetic-order", vendorProfileId, orderNumber: "SYNTHETIC-ORDER", customerName: "Synthetic buyer", status, orderStatus: status,
  paymentStatus: payment, paymentMethod: "COD", confirmationState: confirmation, vendorTotal: 100,
  createdAt: "2026-11-28T10:00:00.000Z", capabilities: grant ? { can_accept: true, can_pack: false } : {}, items: items.map((item, i) => ({ id: `line-${i}`, name: "Synthetic mug", qty: 1, ...item })), shipments: [],
});
// Exact DTO emitted by Codex PR #151 at fe405269. Server confirmation and the
// per-vendor capability grant are required before the mounted action is enabled.
const codexC29VendorWireOrder = {
  id: "synthetic-order", orderNumber: "HOWDI-TEST-1", customerName: "Synthetic buyer", status: "PLACED", orderStatus: "PLACED",
  paymentStatus: "PENDING", paymentMethod: "COD", confirmationState: "CONFIRMED_COD", capabilities: { can_accept: true, can_pack: false }, grandTotal: 120, vendorTotal: 100, currency: "INR",
  shippingAddress: {}, items: [{ id: "line-1", productId: "987654", variantId: null, name: "Synthetic mug", qty: 1,
    unitPrice: 100, lineTotal: 100, status: "NEW", reservedAt: null }], shipments: [],
  createdAt: "2026-11-29T09:00:00.000Z", updatedAt: "2026-11-29T09:00:00.000Z",
};
const deliveredCustomerOrder = () => ({
  id: "synthetic-customer-order", order_number: "HOWDI-TEST-RECEIPT", status: "DELIVERED", payment_status: "PENDING",
  payment_method: "COD", grand_total: 120,
  created_at: "2026-11-28T08:00:00.000Z",
  items: [{ id: "line-customer-1", product_id: "987654", product_name: "Synthetic mug", fulfillment_status: "DELIVERED" }],
  shipments: [{ status: "DELIVERED" }], fulfillment: { shipments: [{ shipment_number: 1, status: "DELIVERED", events: [] }] },
});

async function open(width = 390) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const expectedHttpStatuses = [];
  const expectedApiConsoleErrors = [];
  let cart = [];
  let vendorOrder = baseVendorOrder();
  let vendorMutationMode = "success";
  let customerOrders = [];
  let expiresInMs = 60_000;
  let deferredQuote = null;
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    const text = message.text();
    const status = Number(text.match(/status of (403|409)\b/)?.[1]);
    const expectedIndex = expectedHttpStatuses.indexOf(status);
    if (expectedIndex >= 0) { expectedHttpStatuses.splice(expectedIndex, 1); expectedApiConsoleErrors.push(text); }
    else consoleErrors.push(text);
  });
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const json = body => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      const row = { path, method: request.method(), body: request.postDataJSON?.() || null };
      if (path === "/api/orders") orderWrites.push(row);
      if (/^\/api\/orders\/[^/]+\/confirm-receipt$/.test(path)) receiptWrites.push(row);
      if (path.startsWith("/api/vendor/orders/") && path.endsWith("/status")) vendorWrites.push(row);
    }
    if (path === "/api/shop/catalogue/products/987654") return json({ status: "success", product });
    if (path === "/api/shop/cart/validate") {
      const body = request.postDataJSON(); return json({ status: "success", lines: (body.items || []).map(() => ({ status: "ok", unitPrice: 100 })) });
    }
    if (path === "/api/shop/cart") return json({ status: "success", lines: cart, checkout_enabled: false });
    if (path === "/api/shop/cart/items" && ["POST", "PUT"].includes(request.method())) {
      const body = request.postDataJSON();
      const old = cart.find(line => String(line.productId) === String(body.productId) && String(line.variantId || "") === String(body.variantId || ""));
      const quantity = request.method() === "POST" ? Number(old?.quantity || 0) + Number(body.quantity) : Number(body.quantity);
      cart = [{ productId: String(body.productId), variantId: body.variantId == null ? null : String(body.variantId), quantity, name: "Synthetic mug", image: "", maker: "synthetic_maker", option: "", unitPrice: 100 }];
      return json({ status: "success", item: cart[0] });
    }
    if (path === "/api/addresses/me") return json({ status: "success", addresses: [
      { id: "address-home", full_name: "Synthetic buyer", label: "Home", address_line1: "Synthetic road 1", city: "Khammam", state: "Telangana", pincode: "507001", is_default: true },
      { id: "address-office", full_name: "Synthetic buyer", label: "Office", address_line1: "Synthetic road 2", city: "Khammam", state: "Telangana", pincode: "507002", is_default: false },
    ] });
    if (path === "/api/orders/pricing-quote") {
      const body = request.postDataJSON();
      quoteRequests.push(body);
      const gate = deferredQuote; deferredQuote = null;
      if (gate) { gate.start(); await gate.wait; }
      const subtotal = (body.items || []).reduce((sum, item) => sum + 100 * Number(item.quantity || 0), 0);
      return json({ status: "success", quote_token: `synthetic-quote-token-${String(quoteRequests.length).padStart(3, "0")}-abcdefghijklmnop`, expires_at: new Date(Date.now() + expiresInMs).toISOString(), pricing: { subtotal, discountTotal: 0, shippingTotal: 20, taxTotal: 0, grandTotal: subtotal + 20 } });
    }
    if (path === "/api/orders") return json({ status: "success", order: { id: "synthetic-order-customer", order_number: "SYNTHETIC-ORDER", status: "PLACED", payment_status: "PENDING", grand_total: 120 } });
    if (path === "/api/orders/me") return json({ status: "success", orders: customerOrders });
    const receiptMatch = path.match(/^\/api\/orders\/([^/]+)\/confirm-receipt$/);
    if (receiptMatch && request.method() === "POST") {
      const order = customerOrders.find(item => String(item.id) === decodeURIComponent(receiptMatch[1]));
      if (!order) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ status: "error", message: "Order not found" }) });
      paymentStatusBeforeReceipt.push(order.payment_status);
      customerOrders = customerOrders.map(item => String(item.id) !== String(order.id) ? item : {
        ...item, fulfillment: { ...item.fulfillment, shipments: item.fulfillment.shipments.map(shipment => ({
          ...shipment, events: [...shipment.events, { type: "CUSTOMER_RECEIPT_CONFIRMED", status: shipment.status, note: null, at: "2026-11-29T10:00:00.000Z" }],
        })) },
      });
      return json({ status: "success", receipt: { status: "CUSTOMER_CONFIRMED", shipmentCount: order.fulfillment.shipments.length } });
    }
    if (path === "/api/vendor/me") return json({ status: "success", vendor: { id: "vendor-a", businessName: "Synthetic seller", status: "active" } });
    if (path === "/api/vendor/reports/orders") return json(report(url.searchParams.get("period")));
    if (path === "/api/vendor/orders") return json({ status: "success", orders: [vendorOrder] });
    if (path === "/api/vendor/returns") return json({ status: "success", returns: [] });
    if (path.startsWith("/api/vendor/orders/") && path.endsWith("/status")) {
      const body = request.postDataJSON();
      const fulfillmentStatus = String(body.status || "").toUpperCase();
      if (["403", "409"].includes(vendorMutationMode)) {
        return route.fulfill({ status: Number(vendorMutationMode), contentType: "application/json",
          body: JSON.stringify({ status: "error", message: `Synthetic ${vendorMutationMode} denial` }) });
      }
      if (vendorMutationMode === "malformed") {
        return json({ status: "success", changed: true, orderStatus: "CONFIRMED", capabilities: { can_accept: false, can_pack: true } });
      }
      const accepted = fulfillmentStatus === "ACCEPTED";
      const orderStatus = accepted ? "CONFIRMED" : "PACKED";
      vendorOrder = { ...vendorOrder, status: orderStatus, orderStatus,
        items: (vendorOrder.items || []).map(item => ({ ...item, status: fulfillmentStatus })),
        capabilities: { can_accept: false, can_pack: accepted },
      };
      return json({ status: "success", changed: true, message: `Order marked ${fulfillmentStatus.toLowerCase()}`,
        fulfillmentStatus, orderStatus, capabilities: vendorOrder.capabilities });
    }
    if (path === "/api/shop/wishlist") return json({ status: "success", ids: [], items: [], unavailableCount: 0 });
    return json({ status: "success", posts: [], items: [], addresses: [], orders: [], products: [], returns: [] });
  });
  await page.goto(`${base}/tests/browser/shop-learn/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.fixture));
  return { context, page, pageErrors, consoleErrors,
    setVendorOrder(value) { vendorOrder = value; },
    setVendorMutationMode(value) { vendorMutationMode = value; },
    expectHttpStatus(value) { expectedHttpStatuses.push(Number(value)); },
    setCustomerOrders(value) { customerOrders = value; },
    getCustomerOrders() { return customerOrders; },
    setExpiry(value) { expiresInMs = value; },
    deferNextQuote() {
      let start; let release;
      const started = new Promise(resolve => { start = resolve; });
      const wait = new Promise(resolve => { release = resolve; });
      deferredQuote = { start, wait };
      return { started, release };
    },
    errors: () => ({ pageErrors, consoleErrors, expectedApiConsoleErrors, expectedHttpStatuses }),
  };
}

async function show(page, area, screen, params = {}) {
  await page.evaluate(value => fixture.show(value.area, value.screen, value.params), { area, screen, params });
  await page.locator(`[data-testid="${screen}"]`).waitFor({ state: "attached" });
}

try {
  for (const width of widths) {
    const f = await open(width); const { page } = f;
    try {
      await show(page, "shop", "SH03", { id: "987654" });
      const addButton = page.getByRole("button", { name: "Add to bag", exact: true });
      try { await addButton.waitFor({ timeout: 8000 }); }
      catch (error) {
        if (process.env.DEBUG_C29) console.log(`SH03 ${width}px:`, (await page.locator('[data-testid="SH03"]').innerText()).slice(0, 1200));
        throw error;
      }
      await addButton.click();
      await page.getByRole("button", { name: "Bag, 1 items", exact: true }).click();
      const bag = page.locator('[data-testid="SH04"]');
      await bag.getByText("Synthetic mug", { exact: true }).waitFor();
      await bag.getByText("₹100", { exact: true }).first().waitFor();
      const bagText = await bag.innerText();
      if (testOrderUi) {
        assert.match(bagText, /Delivery · sample/);
        assert.match(bagText, /Sample total/);
      } else {
        assert.match(bagText, /Quoted at checkout/);
        assert.doesNotMatch(bagText, /Sample total|Delivery · sample|₹40\b|₹49\b/);
      }
      assert.equal((await f.errors().pageErrors).length, 0);
      assert.deepEqual(f.errors().consoleErrors, []);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.waitForTimeout(3100); // let the add-to-bag toast clear before capturing evidence
      await page.screenshot({ path: `${out}/bag-nonempty-${width}.png`, fullPage: true });
      await bag.getByRole("button", { name: "Checkout", exact: true }).click();
      await page.getByText("Deliver to", { exact: true }).waitFor();
      results.push({ width, case: "mounted non-empty Bag renders price/controls and opens checkout", pass: true });

      const firstGate = f.deferNextQuote();
      await page.getByRole("button", { name: "Get server checkout quote", exact: true }).click();
      await firstGate.started;
      await page.getByRole("radio", { name: /Office/ }).click();
      firstGate.release();
      await page.getByText("No quote has been requested.", { exact: false }).waitFor();
      results.push({ width, case: "late quote is discarded after delivery address changes", pass: true });

      const secondGate = f.deferNextQuote();
      await page.getByRole("button", { name: "Get server checkout quote", exact: true }).click();
      await secondGate.started;
      await page.evaluate(() => {
        const key = "howdi.zen.shop.bag.v2:h:a";
        const value = JSON.parse(localStorage.getItem(key));
        value.lines = value.lines.map(line => ({ ...line, quantity: 2 }));
        localStorage.setItem(key, JSON.stringify(value));
        window.dispatchEvent(new StorageEvent("storage", { key, newValue: JSON.stringify(value) }));
      });
      secondGate.release();
      await page.getByText("No quote has been requested.", { exact: false }).waitFor();
      results.push({ width, case: "late quote is discarded after account bag quantity changes", pass: true });

      await page.getByRole("button", { name: "Get server checkout quote", exact: true }).click();
      await page.getByText("Quote expires", { exact: false }).waitFor();
      assert.equal(quoteRequests.at(-1).address_id, "address-office");
      assert.equal(quoteRequests.at(-1).items[0].quantity, 2);
      const quotePanel = page.locator('[data-testid="SH05"] .zk-card').filter({ hasText: "Server quote" });
      const quotePanelText = await quotePanel.innerText();
      assert.match(quotePanelText, /₹200/);
      assert.match(quotePanelText, /₹220/);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.waitForTimeout(3100);
      await page.screenshot({ path: `${out}/checkout-fresh-${width}.png`, fullPage: true });
      results.push({ width, case: "fresh quote is bound to current address and changed cart items", pass: true });

      await show(page, "shop", "BZ05");
      const beforeFailClosedWrites = vendorWrites.length;
      await page.getByRole("button", { name: "Accept order", exact: true }).waitFor();
      const blocked = page.getByRole("button", { name: "Accept order", exact: true });
      assert.equal(await blocked.isDisabled(), true, "missing action grant must be disabled despite confirmed COD");
      assert.equal(vendorWrites.length, beforeFailClosedWrites);
      await page.screenshot({ path: `${out}/vendor-fulfilment-fail-closed-${width}.png`, fullPage: true });
      for (const mode of ["403", "409", "malformed"]) {
        f.setVendorOrder(codexC29VendorWireOrder);
        f.setVendorMutationMode(mode);
        await show(page, "shop", "BZ02");
        await show(page, "shop", "BZ05");
        const attempt = page.getByRole("button", { name: "Accept order", exact: true });
        await attempt.waitFor();
        const beforeWrite = vendorWrites.length;
        if (["403", "409"].includes(mode)) f.expectHttpStatus(mode);
        await attempt.click();
        const message = mode === "malformed" ? "The server response did not confirm this fulfilment action." : `Synthetic ${mode} denial`;
        await page.getByText(message, { exact: false }).waitFor();
        assert.equal(vendorWrites.length, beforeWrite + 1, `${mode} produces only the user-requested write; no retry is issued`);
        assert.equal(await page.getByRole("button", { name: "Accept order", exact: true }).isEnabled(), true, `${mode} leaves the order at its refreshed server state`);
        assert.deepEqual(f.errors().expectedHttpStatuses, [], `${mode} response is an expected HTTP denial, not a pending console error`);
        results.push({ width, case: `vendor ${mode} response is not reported as success and is not automatically replayed`, pass: true });
      }
      f.setVendorMutationMode("success");
      f.setVendorOrder(codexC29VendorWireOrder);
      await show(page, "shop", "BZ02");
      await show(page, "shop", "BZ05");
      const priorVendorWrites = vendorWrites.length;
      const currentContractAction = page.getByRole("button", { name: "Accept order", exact: true });
      await currentContractAction.waitFor();
      assert.equal(await currentContractAction.isEnabled(), true, "current Codex DTO with verified COD state and explicit vendor grant enables Accept");
      await page.screenshot({ path: `${out}/vendor-fulfilment-codex-wire-${width}.png`, fullPage: true });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await currentContractAction.click();
      assert.equal(vendorWrites.length, priorVendorWrites + 1);
      assert.deepEqual(vendorWrites.at(-1).body, { status: "ACCEPTED" });
      const packedAction = page.getByRole("button", { name: "Mark packed", exact: true });
      await packedAction.waitFor({ state: "visible" });
      assert.equal(await packedAction.isEnabled(), true, "the updated server projection unlocks only the next vendor-line action");
      await page.screenshot({ path: `${out}/vendor-fulfilment-accepted-${width}.png`, fullPage: true });
      await packedAction.click();
      assert.equal(vendorWrites.length, priorVendorWrites + 2);
      assert.deepEqual(vendorWrites.at(-1).body, { status: "PACKED" });
      results.push({ width, case: "current Codex DTO gates Accept, confirms mutation receipt, refreshes, then gates Pack", pass: true });

      f.setVendorOrder({ ...codexC29VendorWireOrder, status: "PACKED", orderStatus: "PACKED",
        items: codexC29VendorWireOrder.items.map(item => ({ ...item, status: "PACKED" })),
        capabilities: { can_accept: false, can_pack: false },
        shipments: [{ id: "synthetic-shipment", status: "SHIPPED", provider: "Synthetic carrier", trackingStatus: "In transit",
          trackingUrl: "http://unsafe.example/track", acceptedAt: "2026-11-28T09:10:00.000Z", packedAt: "2026-11-28T10:15:00.000Z",
          shippedAt: "2026-11-28T12:30:00.000Z", deliveredAt: null }] });
      await show(page, "shop", "BZ02");
      await show(page, "shop", "BZ05");
      await page.getByRole("radio", { name: /^Packing/ }).click();
      await page.getByRole("button", { name: "Order details", exact: true }).click();
      await page.getByText("Shipment status & recorded milestones", { exact: true }).waitFor();
      await page.getByText("Accepted", { exact: true }).waitFor();
      await page.getByText("Packed", { exact: true }).waitFor();
      assert.equal(await page.getByRole("link", { name: "Open carrier tracking", exact: true }).count(), 0, "non-HTTPS tracking URLs stay hidden");
      await page.screenshot({ path: `${out}/vendor-shipment-milestones-${width}.png`, fullPage: true });
      results.push({ width, case: "vendor shipment milestones use returned timestamps and unsafe tracking URL is rejected", pass: true });

      if (testOrderUi) {
        f.setCustomerOrders([deliveredCustomerOrder()]);
        await show(page, "shop", "SH06", { orderId: "synthetic-customer-order" });
        const priorReceiptWrites = receiptWrites.length;
        const confirmReceipt = page.getByRole("button", { name: "Confirm receipt", exact: true });
        await confirmReceipt.waitFor();
        await confirmReceipt.click();
        await page.getByText("Receipt confirmed by HOWDI for 1 delivered shipment. This confirmation does not change payment status.", { exact: true }).waitFor();
        assert.equal(receiptWrites.length, priorReceiptWrites + 1);
        assert.equal(paymentStatusBeforeReceipt[priorReceiptWrites], "PENDING");
        assert.equal(f.getCustomerOrders()[0].payment_status, "PENDING");
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => Boolean(window.fixture));
        await show(page, "shop", "SH06", { orderId: "synthetic-customer-order" });
        await page.getByText("Receipt confirmed by HOWDI for 1 delivered shipment. This confirmation does not change payment status.", { exact: true }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Confirm receipt", exact: true }).count(), 0, "fresh GET restores receipt event from the synthetic owner order read model");
        await page.screenshot({ path: `${out}/customer-receipt-restored-${width}.png`, fullPage: true });
        results.push({ width, case: "customer receipt event is restored from fresh order read without changing pending payment", pass: true });
      }

      await show(page, "shop", "SH05");
      await page.getByText("Deliver to", { exact: true }).waitFor();
      const accountGate = f.deferNextQuote();
      await page.getByRole("button", { name: "Get server checkout quote", exact: true }).click();
      await accountGate.started;
      await page.evaluate(() => fixture.switch("b"));
      accountGate.release();
      await page.locator('[data-testid="SH01"]').waitFor({ state: "attached" });
      await page.waitForTimeout(100);
      assert.equal(await page.locator('[data-testid="SH05"]').count(), 0);
      assert(!await page.locator("body").innerText().then(text => text.includes("synthetic-quote-token")));
      assert.equal(orderWrites.length, 0, "Account A's delayed quote must not create an order for Account B");
      results.push({ width, case: "pending quote is discarded on Account A to B switch", pass: true });
      assert.deepEqual(f.errors().pageErrors, []);
      assert.deepEqual(f.errors().consoleErrors, []);
    } finally { await f.context.close(); }
  }

  const expiry = await open(390);
  try {
    const { page } = expiry;
    await show(page, "shop", "SH03", { id: "987654" });
    await page.getByRole("button", { name: "Add to bag", exact: true }).click();
    await page.getByRole("button", { name: "Bag, 1 items", exact: true }).click();
    await page.getByRole("button", { name: "Checkout", exact: true }).click();
    await page.getByText("Deliver to", { exact: true }).waitFor();
    expiry.setExpiry(1500);
    await page.getByRole("button", { name: "Get server checkout quote", exact: true }).click();
    await page.getByText("Quote expires", { exact: false }).waitFor();
    await page.getByText("This quote expired. Request a fresh price before continuing.", { exact: true }).waitFor({ timeout: 5000 });
    await page.screenshot({ path: `${out}/checkout-expired-390.png`, fullPage: true });
    if (testOrderUi) {
      await page.evaluate(() => fixture.handler("Place COD test order")());
      await page.getByText("Request a fresh server quote before placing this test order.", { exact: true }).waitFor();
    } else {
      const disabledSubmit = page.getByRole("button", { name: "Test order submission disabled in this build", exact: true });
      assert.equal(await disabledSubmit.isDisabled(), true, "normal build must keep test order submission disabled");
    }
    assert.equal(orderWrites.length, 0, "expired quote must not dispatch an order write");
    results.push({ width: 390, case: testOrderUi ? "expired quote is rejected at order mutation time" : "normal build disables test order submission", pass: true });
    assert.deepEqual(expiry.errors().pageErrors, []);
    assert.deepEqual(expiry.errors().consoleErrors, []);
  } finally { await expiry.context.close(); }
} finally {
  await browser.close();
  await fs.writeFile(`${out}/results.json`, JSON.stringify({ results, pass: results.filter(x => x.pass).length, fail: results.filter(x => !x.pass).length, quoteRequestCount: quoteRequests.length, orderWrites, vendorWrites, receiptWrites, paymentStatusBeforeReceipt }, null, 2));
}
console.log(JSON.stringify({ pass: results.filter(x => x.pass).length, fail: results.filter(x => !x.pass).length, results }, null, 2));
if (results.some(x => !x.pass)) process.exitCode = 1;
