'use strict';

function invoiceIssuanceBlockReason({ couponDiscountTotal = 0, shippingTotal = 0, sellers = [] } = {}) {
  if (Number(couponDiscountTotal) > 0) return 'COUPON_ALLOCATION_REQUIRES_REVIEW';
  if (Number(shippingTotal) > 0) return 'SHIPPING_TAX_ALLOCATION_REQUIRES_REVIEW';
  if (!Array.isArray(sellers) || sellers.length === 0) return 'SELLER_TAX_DETAILS_INCOMPLETE';
  for (const seller of sellers) {
    if (!String(seller?.business_name || '').trim() || !/^[0-9A-Z]{15}$/i.test(String(seller?.gstin || '').trim()) ||
        !String(seller?.address || '').trim() || !String(seller?.state || '').trim()) {
      return 'SELLER_TAX_DETAILS_INCOMPLETE';
    }
  }
  return null;
}

function taxDocumentDownloadBlockReason({ couponDiscountTotal = 0, shippingTotal = 0, document } = {}) {
  if (Number(couponDiscountTotal) > 0) return 'COUPON_ALLOCATION_REQUIRES_REVIEW';
  if (Number(shippingTotal) > 0) return 'SHIPPING_TAX_ALLOCATION_REQUIRES_REVIEW';
  if (!document || !String(document.document_number || '').trim() || String(document.status || '').toUpperCase() === 'VOID') return 'DOCUMENT_UNAVAILABLE';
  if (!String(document.seller?.business_name || '').trim() || !/^[0-9A-Z]{15}$/i.test(String(document.seller?.gstin || '').trim()) ||
      !String(document.seller?.address || '').trim() || !String(document.seller?.state || '').trim()) return 'SELLER_TAX_DETAILS_INCOMPLETE';
  if (String(document.document_type || '').toUpperCase() === 'CREDIT_NOTE' && !String(document.source_document_number || '').trim()) return 'SOURCE_INVOICE_UNAVAILABLE';
  return null;
}

module.exports = { invoiceIssuanceBlockReason, taxDocumentDownloadBlockReason };
