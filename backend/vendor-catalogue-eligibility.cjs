'use strict';

// Public catalogue eligibility is the intersection of separately persisted gates.
// A vendor application being approved does not itself verify KYC or activate the
// VENDOR capability; missing or unknown states therefore fail closed.
function isVendorCatalogueEligible(row) {
  if (!row || typeof row !== 'object') return false;
  return String(row.application_status || '').trim().toLowerCase() === 'approved'
    && String((row.profile_status ?? row.vendor_status) || '').trim().toLowerCase() === 'active'
    && (row.profile_documents_verified === true || ['verified', 'approved'].includes(String(row.profile_kyc_status ?? row.vendor_kyc_status ?? '').trim().toLowerCase()))
    && String(row.business_status || '').trim().toLowerCase() === 'active'
    && (row.business_documents_verified === true || ['verified', 'approved'].includes(String(row.business_kyc_status || '').trim().toLowerCase()))
    && row.business_active === true
    && row.catalogue_access === true
    && (row.documents_verified === true || ['verified', 'approved'].includes(String(row.document_kyc_status || '').trim().toLowerCase()))
    && row.account_active === true
    && row.capability_active === true;
}

module.exports = { isVendorCatalogueEligible };
