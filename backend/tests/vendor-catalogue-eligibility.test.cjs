'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isVendorCatalogueEligible } = require('../vendor-catalogue-eligibility.cjs');

const active = Object.freeze({
  application_status: 'approved',
  profile_status: 'active',
  profile_kyc_status: 'verified',
  business_status: 'active',
  business_kyc_status: 'verified',
  business_active: true,
  catalogue_access: true,
  document_kyc_status: 'verified',
  account_active: true,
  capability_active: true,
});

test('catalogue eligibility requires all independent application, business, KYC and capability gates', () => {
  assert.equal(isVendorCatalogueEligible(active), true);
  for (const [field, value] of Object.entries({
    application_status: 'in_review',
    profile_status: 'suspended',
    profile_kyc_status: 'pending',
    business_status: 'pending',
    business_kyc_status: 'pending',
    business_active: false,
    catalogue_access: false,
    document_kyc_status: 'submitted',
    account_active: false,
    capability_active: false,
  })) {
    assert.equal(isVendorCatalogueEligible({ ...active, [field]: value }), false, `${field} must be an independent gate`);
  }
});

test('unknown and missing activation data fails closed; legacy profile-only data cannot publish', () => {
  assert.equal(isVendorCatalogueEligible(null), false);
  assert.equal(isVendorCatalogueEligible({ ...active, document_kyc_status: null }), false);
  assert.equal(isVendorCatalogueEligible({ profile_status: 'active', vendor_kyc_status: 'verified' }), false);
});

test('Shop public and checkout source binds the same gate to the existing records', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /application_status[\s\S]{0,260}business_status[\s\S]{0,260}documents_verified[\s\S]{0,260}capability_active/);
  assert.match(source, /isVendorCatalogueEligible\(row\)/);
  assert.match(source, /isVendorCatalogueEligible\(activation\)/);
  assert.match(source, /vendor_activation\.capability_active IS TRUE/);
  assert.match(source, /vendor_products[\s\S]{0,500}vendor_activation/);
});
