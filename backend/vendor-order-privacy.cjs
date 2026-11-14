'use strict';

// Vendor order views may identify a customer only through an explicitly public,
// discoverable handle. Private, undiscoverable, invalid, or missing handles are
// represented with a generic label. Internal account identifiers are never DTO data.
function vendorOrderCustomerDisplay({ public_username: username, private_profile: isPrivate, discoverable } = {}) {
  const handle = String(username || '').trim().toLowerCase();
  if (isPrivate !== false || discoverable !== true) return 'Customer';
  if (!/^[a-z][a-z0-9._-]{2,29}$/.test(handle)) return 'Customer';
  return `@${handle}`;
}

module.exports = { vendorOrderCustomerDisplay };
