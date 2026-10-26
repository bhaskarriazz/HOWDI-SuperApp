'use strict';
// V8 customer preview — route policy (founder authorization 2026-10-13: backend implementation, preview only).
// Pure functions, no I/O, unit-tested in backend/tests/v8-customer-gate.test.cjs.
//
// previewEnabled(): the preview opens ONLY when every condition holds — the same rule as Works V8 — so a production
// deployment can never serve these routes:
//   HOWDI_V8_CUSTOMER_PREVIEW=1, HOWDI_PREVIEW_SANDBOX=1, NODE_ENV!=='production' and a database name ending in "_preview".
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
//   * /api/v8/me/profile, /api/v8/me/family[/...], /api/v8/me/size
//                                      → the My HOWDI module when the preview is on (these touch no Shop table and no
//                                        money), otherwise 404 V8_CUSTOMER_PREVIEW_DISABLED.
//   * /api/v8/me/deletion, /api/v8/me/export, /api/v8/me/rewards[/...]
//                                      → always 404 ME_FEATURE_DISABLED (account deletion, data export and rewards stay
//                                        closed: they read Shop orders/addresses/reviews and the HPay wallet).
//   * everything else                  → null: not handled here (falls through to the existing server unchanged).
// Privileged Learn role and Connect review decisions are routed by the Admin server only when
// the isolated preview schema is enabled, after the staff session and Admin RBAC gates run.

const SHOP_PATH = /^\/api\/v8\/(shop|vendor)(\/|$)/;
const HPAY_PATH = /^\/api\/v8\/hpay(\/|$)/;
const LEARN_PATH = /^\/api\/v8\/(learn|roles)(\/|$)/;
const ME_OPEN_PATH = /^\/api\/v8\/me\/(profile|family|size)(\/|$)/;
const ME_CLOSED_PATH = /^\/api\/v8\/me\/(deletion|export|rewards)(\/|$)/;

const REFUSE_SHOP = Object.freeze([404, 'SHOP_FEATURE_DISABLED', 'Shop features aren’t available here yet.']);
const REFUSE_HPAY = Object.freeze([503, 'HPAY_UNAVAILABLE', 'HPay isn’t available yet.']);
const REFUSE_PREVIEW = Object.freeze([404, 'V8_CUSTOMER_PREVIEW_DISABLED', 'This feature isn’t available yet.']);
const REFUSE_ME = Object.freeze([404, 'ME_FEATURE_DISABLED', 'This part of My HOWDI isn’t available yet.']);

function normalizePath(pathname) {
  return String(pathname || '').replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
}

function previewEnabled(env, dbName) {
  const e = env || {};
  return e.HOWDI_V8_CUSTOMER_PREVIEW === '1'
    && e.HOWDI_PREVIEW_SANDBOX === '1'
    && e.NODE_ENV !== 'production'
    && /_preview$/.test(String(dbName || ''));
}

function route(pathname, previewOn) {
  const p = normalizePath(pathname);
  if (SHOP_PATH.test(p)) return { refuse: REFUSE_SHOP };
  if (HPAY_PATH.test(p)) return { refuse: REFUSE_HPAY };
  if (LEARN_PATH.test(p)) return previewOn === true ? { module: 'learn' } : { refuse: REFUSE_PREVIEW };
  if (ME_CLOSED_PATH.test(p)) return { refuse: REFUSE_ME };
  if (ME_OPEN_PATH.test(p)) return previewOn === true ? { module: 'me' } : { refuse: REFUSE_PREVIEW };
  return null;
}

module.exports = { previewEnabled, route, normalizePath, REFUSE_SHOP, REFUSE_HPAY, REFUSE_PREVIEW, REFUSE_ME };
