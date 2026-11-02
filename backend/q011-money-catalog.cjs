'use strict';

// Q-011 product discovery only. Prices and purchase flows stay unavailable until their
// policies are approved; this module must never create an intent or alter a balance.
const PRODUCTS = Object.freeze([
  Object.freeze({ code: 'HOWDI_PLUS', name: 'HOWDI Plus', family: 'membership', availability: 'pricing_pending', price: null }),
  Object.freeze({ code: 'HOWDI_PRO', name: 'HOWDI Pro', family: 'membership', availability: 'pricing_pending', price: null }),
  Object.freeze({ code: 'HOWDI_BOOST', name: 'HOWDI Boost', family: 'promotion', availability: 'pricing_and_ad_policy_pending', price: null }),
  Object.freeze({ code: 'CREATOR_TIP', name: 'Creator Tip', family: 'creator_support', availability: 'creation_held', price: null }),
  Object.freeze({ code: 'HPAY_WALLET', name: 'HPay Wallet', family: 'wallet', availability: 'compliance_review_required', price: null }),
]);

function catalogueResponse() {
  return {
    status: 'success',
    version: 'Q011-CATALOG-1',
    currency: 'INR',
    purchase_enabled: false,
    products: PRODUCTS.map((p) => ({ ...p })),
    message: 'Purchases are not available. No payment was made.',
  };
}

module.exports = { catalogueResponse };
