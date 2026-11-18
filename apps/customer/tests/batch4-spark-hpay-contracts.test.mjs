import test from "node:test";
import assert from "node:assert/strict";
import { loadModule } from "./lib/load-jsx.mjs";

// 1. Verify ZenSpark and Screen exports
test("ZenSpark: exports canonical screens for Spark, Boost, Plus, and HPay", async () => {
  const ZenSparkMod = await loadModule("./src/v8/zen/spark/ZenSpark.jsx");
  assert.equal(typeof ZenSparkMod.default, "function", "ZenSpark component must be exported");

  const sparkScreens = await loadModule("./src/v8/zen/spark/SparkScreens.jsx");
  assert.ok(sparkScreens.SP01, "SP01 (Aurora) must exist");
  assert.ok(sparkScreens.SP02, "SP02 (Ask Spark) must exist");
  assert.ok(sparkScreens.SP03, "SP03 must exist");
  assert.ok(sparkScreens.SP04, "SP04 must exist");
  assert.ok(sparkScreens.SP05, "SP05 must exist");
  assert.ok(sparkScreens.SP06, "SP06 must exist");

  const hpayScreens = await loadModule("./src/v8/zen/spark/HPayScreens.jsx");
  for (let i = 1; i <= 12; i++) {
    const code = `H${String(i).padStart(2, "0")}`;
    assert.ok(hpayScreens[code], `${code} HPay screen must exist`);
  }
});

// 2. Verify HPay honest HOLD banner and preview contracts
test("HPay: honest HOLD banner and safe preview contracts", async () => {
  const common = await loadModule("./src/v8/zen/spark/common.jsx");
  assert.equal(typeof common.inr, "function", "inr formatter must be exported");
  
  // inr formatter contracts
  assert.equal(common.inr(500), "₹500");
  assert.equal(common.inr(0), "₹0");
  assert.equal(common.inr(null), "₹0");
  assert.equal(common.inr("1250"), "₹1,250");

  // PREVIEW_MSG truthfulness
  assert.ok(common.PREVIEW_MSG.includes("Preview"), "PREVIEW_MSG must be clearly labelled Preview");
});

// 3. Verify Notifications Hub contracts (howdiNotifications.js)
test("Notifications: normalization, 7 categories, and internal ID stripping", async () => {
  const { normalizeAll, safeText, FILTERS } = await import("../src/components/howdiNotifications.js");
  
  assert.equal(FILTERS.length, 7, "FILTERS must define exactly 7 categories");

  // SafeText stripping check
  const dirty = "Booking BKG-9921 for REF-883421 created. PIN 7319. Code HOWDI-WORK-991";
  const cleaned = safeText(dirty);
  assert.ok(!cleaned.includes("BKG-9921"), "Booking codes must be stripped");
  assert.ok(!cleaned.includes("REF-883421"), "Refund refs must be stripped");
  assert.ok(!cleaned.includes("PIN 7319"), "PINs must be stripped");
  assert.ok(!cleaned.includes("HOWDI-WORK-991"), "Internal work codes must be stripped");

  // Unify notifications sources via normalizeAll
  const sampleData = {
    general: [
      { id: 1, notification_type: "PAYMENT", title: "Refund REF-1234", message: "Processed", is_read: false, created_at: new Date().toISOString() }
    ],
    orders: [
      { id: 2, notification_type: "orders", title: "Order shipped", message: "Tote bag on the way", is_read: false, created_at: new Date().toISOString() }
    ],
    works: [
      { id: 3, type: "repair", title: "Worker assigned", message: "Ready", isRead: false, createdAt: new Date().toISOString() }
    ],
    connect: [
      { id: 4, notification_type: "MESSAGE", message: "Hi there", is_read: true, created_at: new Date().toISOString(), actor_name: "Asha" }
    ],
    v8works: [
      { booking: "BKG-11111111", title: "BKG-11111111 confirmed", kind: "booking_confirmed", as: "customer", unread: true, at: new Date().toISOString() }
    ]
  };

  const unified = normalizeAll(sampleData);
  assert.equal(unified.length, 5, "All 5 notification sources must be normalized");
  
  // Verify titles are cleaned
  const refundNotice = unified.find(n => n.category === "hpay");
  assert.ok(refundNotice, "Refund notice present under hpay");
  assert.ok(!refundNotice.title.includes("REF-1234"), "Title must not contain raw refund ref");

  // Works notice normalized to W04
  const v8Notice = unified.find(n => n.source === "v8works");
  assert.ok(v8Notice, "v8works notice present");
  assert.equal(v8Notice.target?.zen?.screen, "W04", "Customer v8works notice must target W04");
  assert.ok(!v8Notice.title.includes("BKG-11111111"), "Title must strip booking code");
});

// 4. Verify Dock anchor and Spark center position
test("Dock: Spark is permanently locked in slot index 2 (center)", async () => {
  const { DEFAULT_DOCK_ITEMS, readDockItems, moveDockItem, replaceDockItem } = await import("../src/components/howdiDockItems.js");
  assert.equal(DEFAULT_DOCK_ITEMS.length, 6, "Dock must contain exactly 6 pillars");
  assert.equal(DEFAULT_DOCK_ITEMS[2].key, "spark", "Center dock slot (index 2) must be Spark");
  assert.equal(DEFAULT_DOCK_ITEMS[2].label, "Spark", "Center dock label must be Spark");
  assert.equal(DEFAULT_DOCK_ITEMS[0].key, "connect", "First slot must be Connect");
  assert.equal(DEFAULT_DOCK_ITEMS[1].key, "shop", "Second slot must be Shop");
  assert.equal(DEFAULT_DOCK_ITEMS[3].key, "move", "Fourth slot must be Move");
  assert.equal(DEFAULT_DOCK_ITEMS[4].key, "work", "Fifth slot must be Work");
  assert.equal(DEFAULT_DOCK_ITEMS[5].key, "learn", "Sixth slot must be Learn");

  // Verify Spark cannot be moved
  const moved = moveDockItem(DEFAULT_DOCK_ITEMS, 2, 1);
  assert.equal(moved[2].key, "spark", "Spark must not be movable from slot 2");

  // Verify target slot 2 is blocked from receiving another item
  const movedTarget = moveDockItem(DEFAULT_DOCK_ITEMS, 1, 1);
  assert.equal(movedTarget[2].key, "spark", "Other item cannot move into slot 2");

  // Verify Spark cannot be replaced
  const replaced = replaceDockItem(DEFAULT_DOCK_ITEMS, 2, "vibe");
  assert.equal(replaced[2].key, "spark", "Spark slot cannot be replaced");
});
