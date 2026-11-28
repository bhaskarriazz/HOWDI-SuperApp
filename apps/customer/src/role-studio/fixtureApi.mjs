import { F1_PRODUCTS, makeSyntheticVendorOrders } from "./commerceDemo.mjs";

/* This adapter never calls fetch. It returns fictional, read-only DTO fixtures
 * for an explicit endpoint allowlist; every other read is an honest 503, and
 * every mutation is refused before any request can leave the page. */
const err = (message, code, status) => Object.assign(new Error(message), { code, status, requestAttempted: false, sent: false });
const emptySection = Object.freeze({ state: "empty", items: [] });
const HOME_SECTIONS = Object.freeze(Object.fromEntries([
  "forYou", "worksRecommendations", "learnRecommendations", "continueYourJourney", "dailyQuote", "recommendedCreators", "trendingArticles",
].map((key) => [key, emptySection])));

function schoolToday() {
  return {
    student: { name: "Demo learner", class: "—", section: "—", admission_no: "SYNTHETIC" },
    attendance: { today: null }, timetable: { weekday: new Date().getDay(), periods: [] },
    subjects: [], homework: [], notices: [],
  };
}

export function createFounderFixtureApi({ demoRole = "", onCall = () => {} } = {}) {
  return async function founderDemoApi(path, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    onCall({ path: String(path), method });
    if (!new Set(["GET", "HEAD", "OPTIONS"]).has(method)) {
      throw err("Founder Studio is read-only. No action was sent or saved.", "DEMO_READ_ONLY", 503);
    }
    const p = String(path).split("?")[0];
    if (p === "/api/connect/home") return { status: "success", sections: HOME_SECTIONS };
    if (p === "/api/vendor/me") return { vendor: { businessName: demoRole === "seller" ? "Fictional HOWDI Test Store" : "Fictional HOWDI Store", storeStatus: demoRole === "seller" ? "test-active" : "pending_verification", status: demoRole === "seller" ? "test-active" : "pending_verification", synthetic: true } };
    if (p === "/api/vendor/orders") return { orders: demoRole === "seller" ? makeSyntheticVendorOrders().filter(order => order.items[0].status !== "RETURN_REQUESTED") : [] };
    if (p === "/api/vendor/products") return { products: demoRole === "seller" ? F1_PRODUCTS.map((product, index) => ({
      id: index + 1,
      sku: product.sku,
      name: product.name,
      description: product.description,
      category: product.category,
      subcategory: product.category,
      price: product.unitPricePaise / 100,
      mrp: product.unitPricePaise / 100,
      stock: product.stock,
      lowStockThreshold: product.lowStockThreshold,
      status: product.status,
      imageUrls: [],
      variantOptions: { colors: [], sizes: [] },
      synthetic: true,
    })) : [] };
    if (p === "/api/v8/rides/config") return { zone: "Preview only", classes: [], preview: true, production_gate: "CLOSED", modes: [] };
    if (p === "/api/v8/rides") return { rides: [], applications: [], offers: [] };
    if (p === "/api/v8/rides/activity") return { rides: [], syntheticRequests: [] };
    if (p === "/api/v8/works/worker/me") return { worker: null };
    if (p === "/api/v8/learn/teach") return { items: [] };
    if (p === "/api/v8/learn/teach/doubts") return { doubts: [] };
    if (p === "/api/v8/learn/teach/batches") return { batches: [] };
    if (p === "/api/v8/org/spaces") {
      if (demoRole === "student" || demoRole === "school-admin" || demoRole === "school-teacher" || demoRole === "guardian") {
        return { spaces: [{ code: "SYNTH-SCHOOL", name: "Fictional school workspace", kind: "school", role: "demo-only", role_label: "Synthetic role — not an access grant" }] };
      }
      if (["startup", "org-owner", "employee", "institute", "hospitality", "grocery", "pharmacy", "showroom"].includes(demoRole)) {
        const kind = demoRole === "institute" || demoRole === "school-admin" ? "school" : demoRole === "startup" ? "startup" : "other";
        return { spaces: [{ code: "DEMO-ORG", name: "Fictional organization workspace", kind, role: "demo-only", role_label: "Synthetic role — not an access grant" }] };
      }
      return { spaces: [] };
    }
    if (p === "/api/v8/school/overview") return { year: null, attendance_today: { percent: null, marked: 0, present: 0 }, fees: { open: 0, open_amount: null, recorded_amount: null }, students: 0, students_active: 0, sections: 0, results_waiting: 0, guardian_links_waiting: 0 };
    if (p === "/api/v8/school/me/today") return schoolToday();
    if (p === "/api/v8/org/members") return { members: [] };
    if (p === "/api/v8/org/audit") return { events: [] };
    throw err("This mounted source screen needs an API contract outside the Founder fixture allowlist. No request was sent.", "DEMO_API_UNAVAILABLE", 503);
  };
}

export const founderDemoPolicy = Object.freeze({
  networkFetch: false,
  reads: "Explicit allowlist only; all fixture values are fictional and read-only.",
  writes: "All POST, PUT, PATCH and DELETE calls rejected before dispatch.",
  authentication: "No login, logout, role grant or session token is created.",
  money: "No checkout, COD collection, ledger, payment, refund, payout or settlement endpoint is called.",
});
