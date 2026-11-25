'use strict';
const { posix } = require('node:path');
const { previewFeatureEnabled } = require('./preview-db-gate.cjs');
// V8 customer preview — route policy (founder authorization 2026-10-13: backend implementation, preview only).
// Pure functions, no I/O, unit-tested in backend/tests/v8-customer-gate.test.cjs.
//
// previewEnabled(): the preview opens ONLY when every condition holds — the same rule as Works V8 — so a production
// deployment can never serve these routes:
//   HOWDI_V8_CUSTOMER_PREVIEW=1, HOWDI_PREVIEW_SANDBOX=1, explicitly non-production NODE_ENV,
//   and an exact disposable DB name in HOWDI_PREVIEW_DB_ALLOWLIST. A suffix alone is not enough.
//
// route(): what the server does with a request path (after normalizePath: repeated slashes collapsed, trailing slashes
// removed; the method never matters — a refused path is refused for every method).
//   * /api/v8/shop, /api/v8/vendor and every descendant
//                                      → always 404 SHOP_FEATURE_DISABLED, in every mode, before any handler runs. Shop S3
//                                        closure (founder + Codex ruling 2026-10-13): the catalogue stays on the legacy Shop S1
//                                        API (/api/shop/catalogue*, /api/shop/products, /api/products/most-purchased), no
//                                        /api/v8 Shop or vendor route exists, and checkout, cart/wishlist/address writes,
//                                        orders, payments, returns, refunds and vendor activation remain closed by policy.
//   * /api/v8/hpay and /api/v8/hpay/*  → always 503 HPAY_UNAVAILABLE (HPay is not integrated; independent of the preview switch).
//   * /api/v8/learn/*, /api/v8/roles/* → the Learn module when the preview is on, otherwise 404 V8_CUSTOMER_PREVIEW_DISABLED.
//   * /api/v8/me/skills/verified      → the Learn module when the preview is on (owner-only, read-only), otherwise 404 V8_CUSTOMER_PREVIEW_DISABLED.
//   * /api/v8/me/profile, /api/v8/me/family[/...], /api/v8/me/size
//                                      → the My HOWDI module when the preview is on (these touch no Shop table and no
//                                        money), otherwise 404 V8_CUSTOMER_PREVIEW_DISABLED.
//   * /api/v8/me/deletion, /api/v8/me/export, /api/v8/me/rewards[/...]
//                                      → always 404 ME_FEATURE_DISABLED (account deletion, data export and rewards stay
//                                        closed: they read Shop orders/addresses/reviews and the HPay wallet).
//   * everything else                  → null: not handled here (falls through to the existing server unchanged).
// Privileged decisions live under /api/admin/v8/roles/* and /api/admin/v8/reviews/* and are deliberately NOT routed.

const SHOP_PATH = /^\/api\/v8\/(shop|vendor)(\/|$)/;
const HPAY_PATH = /^\/api\/v8\/hpay(\/|$)/;
const LEARN_PATH = /^\/api\/v8\/(learn|roles)(\/|$)/;
const SKILLS_VERIFIED_PATH = /^\/api\/v8\/me\/skills\/verified$/; // owner-only verified skills (Learn data) — served by the Learn module, same preview gate
const ME_OPEN_PATH = /^\/api\/v8\/me\/(profile|family|size)(\/|$)/;
const ME_CLOSED_PATH = /^\/api\/v8\/me\/(deletion|export|rewards)(\/|$)/;
const COMMERCE_PATH = /^\/api\/v8\/commerce(\/|$)/; // payer/beneficiary, entitlement and adjustment RECORDS (no money); preview-gated like Learn

const REFUSE_SHOP = Object.freeze([404, 'SHOP_FEATURE_DISABLED', 'Shop features aren’t available here yet.']);
const REFUSE_HPAY = Object.freeze([503, 'HPAY_UNAVAILABLE', 'HPay isn’t available yet.']);
const REFUSE_PREVIEW = Object.freeze([404, 'V8_CUSTOMER_PREVIEW_DISABLED', 'This feature isn’t available yet.']);
const REFUSE_ME = Object.freeze([404, 'ME_FEATURE_DISABLED', 'This part of My HOWDI isn’t available yet.']);

function normalizePath(pathname) {
  return String(pathname || '').replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
}

function previewEnabled(env, dbName) {
  return previewFeatureEnabled(env, dbName, 'HOWDI_V8_CUSTOMER_PREVIEW');
}

function route(pathname, previewOn) {
  const p = normalizePath(pathname);
  if (SHOP_PATH.test(p)) return { refuse: REFUSE_SHOP };
  if (HPAY_PATH.test(p)) return { refuse: REFUSE_HPAY };
  if (SKILLS_VERIFIED_PATH.test(p)) return previewOn === true ? { module: 'learn' } : { refuse: REFUSE_PREVIEW };
  if (LEARN_PATH.test(p)) return previewOn === true ? { module: 'learn' } : { refuse: REFUSE_PREVIEW };
  if (ME_CLOSED_PATH.test(p)) return { refuse: REFUSE_ME };
  if (ME_OPEN_PATH.test(p)) return previewOn === true ? { module: 'me' } : { refuse: REFUSE_PREVIEW };
  if (COMMERCE_PATH.test(p)) return previewOn === true ? { module: 'commerce' } : { refuse: REFUSE_PREVIEW };
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Shop S3 closure — LEGACY ORDER WRITES (founder direction 2026-10-21, "Option 2").
// Every non-read request under /api/orders/** is refused before any handler, session lookup, body read or database call:
// order creation, the pricing quote (it writes checkout_quote_locks), cancellation, paid cancellation, refund retries, returns,
// replacements, delivery-exception actions, payment retries and the payment-provider event.
// Reads (GET, HEAD, OPTIONS) are not handled here at all: they fall through to the existing handlers, with their own
// authentication and ownership checks, unchanged.
// The path is judged in every form the server could end up routing it under: as received, with repeated slashes collapsed,
// case-folded, and percent-decoded (twice). A path that cannot be decoded is judged as received. A method-override header
// naming a write verb closes a request that is otherwise a read.
// ---------------------------------------------------------------------------------------------------------------------
const ORDERS_PATH = /^\/api\/orders(?:[\/;]|$)/i; // `;` closes parameter-style spellings (/api/orders;x=1/…) as well
const PAYMENT_EVENT_PATH = /^\/api\/orders\/payment-provider-event$/i;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const OVERRIDE_HEADERS = ['x-http-method-override', 'x-http-method', 'x-method-override'];
const LEGACY_WRITE_REFUSE = REFUSE_SHOP; // 404 SHOP_FEATURE_DISABLED — the same answer the S3 gate gives for /api/v8/shop
// The payment-provider event keeps its existing "disabled" status class (503) so a sender sees what it sees today when the
// adapter is off; Retry-After spaces its retries. Nothing is verified, stored or acknowledged as processed.
const PAYMENT_EVENT_REFUSE = Object.freeze([503, 'SHOP_FEATURE_DISABLED', 'Shop features aren’t available here yet.']);
const PAYMENT_EVENT_RETRY_AFTER_SECONDS = 3600;

function pathForms(pathname) {
  const forms = new Set();
  const raw = String(pathname || '');
  const add = (x) => { forms.add(normalizePath(x)); forms.add(normalizePath(posix.normalize(String(x).replace(/\\/g, '/') || '/'))); };
  add(raw);
  let cur = raw;
  for (let i = 0; i < 2; i++) {
    try { const d = decodeURIComponent(cur); if (d === cur) break; cur = d; add(cur); } catch { break; }
  }
  return forms;
}

function overrideIsWrite(headers) {
  const h = headers || {};
  for (const name of OVERRIDE_HEADERS) {
    const v = h[name];
    const list = Array.isArray(v) ? v : (v == null ? [] : [v]);
    for (const item of list) for (const verb of String(item).split(',')) {
      const m = verb.trim().toUpperCase();
      if (m && !READ_METHODS.has(m)) return true;
    }
  }
  return false;
}

// Returns null (not closed here) or { refuse: [status, code, message], retryAfter? }.
function legacyOrderWrite(method, pathname, headers) {
  const forms = [...pathForms(pathname)];
  if (!forms.some((f) => ORDERS_PATH.test(f))) return null;
  const m = String(method || '').toUpperCase();
  if (READ_METHODS.has(m) && !overrideIsWrite(headers)) return null;
  if (forms.some((f) => PAYMENT_EVENT_PATH.test(f))) return { refuse: PAYMENT_EVENT_REFUSE, retryAfter: PAYMENT_EVENT_RETRY_AFTER_SECONDS };
  return { refuse: LEGACY_WRITE_REFUSE };
}

// ---------------------------------------------------------------------------------------------------------------------
// Shop S3 closure — EXTENDED to the other checkout / order / return mutations the audit identified (founder direction
// 2026-10-21 07:40, section B). Same judgement as above (every path form, method-override headers, reads untouched), same refusal.
//   * Vibes checkout state:  checkout-journey/start|complete, cart-checkout-start, direct-checkout/issue|link-order,
//     selection/validate|consume (they persist checkout-selection state), live/:room/checkout-start.
//   * Vendor order domain:   every non-read request under /api/vendor/orders, /api/vendor/returns and /api/vendor/shipments
//     (order status, return creation, shipment/courier fulfilment).
// NOT closed (classified: no order, payment, refund or return state; cart/attribution/analytics only): cart-sync,
// save-for-later, live cart/add, bundle/recommendation/pin events, conversion, post-purchase-event, order-experience/event.
// Genuinely read-only operations (every GET, POST /api/shop/cart/validate) are untouched.
// ---------------------------------------------------------------------------------------------------------------------
const COMMERCE_WRITE_PATHS = [
  /^\/api\/v1\/vibes\/commerce\/checkout-journey\/(?:start|complete)\/?$/i,
  /^\/api\/v1\/vibes\/commerce\/cart-checkout-start\/?$/i,
  /^\/api\/v1\/vibes\/commerce\/direct-checkout\/(?:issue|link-order)\/?$/i,
  /^\/api\/v1\/vibes\/commerce\/selection\/(?:validate|consume)\/?$/i,
  /^\/api\/v1\/vibes\/commerce\/live\/[^\/]+\/checkout-start\/?$/i,
  /^\/api\/vendor\/(?:orders|returns|shipments)(?:[\/;]|$)/i,
];
// Returns null (not closed here) or { refuse }.
function commerceWrite(method, pathname, headers) {
  const m = String(method || '').toUpperCase();
  if (READ_METHODS.has(m) && !overrideIsWrite(headers)) return null;
  const forms = [...pathForms(pathname)];
  if (!forms.some((f) => COMMERCE_WRITE_PATHS.some((re) => re.test(f)))) return null;
  return { refuse: LEGACY_WRITE_REFUSE };
}

module.exports = { previewEnabled, route, normalizePath, legacyOrderWrite, commerceWrite, PAYMENT_EVENT_RETRY_AFTER_SECONDS, REFUSE_SHOP, REFUSE_HPAY, REFUSE_PREVIEW, REFUSE_ME };
