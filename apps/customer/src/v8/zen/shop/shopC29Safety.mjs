const upper = value => String(value ?? "").trim().toUpperCase();

/** The status action updates every vendor line on an order, so only homogeneous states are actionable. */
export function pendingVendorAction(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return null;
  const states = items.map(item => upper(item?.status));
  if (states.some(state => !state)) return null;
  if (states.every(state => state === "NEW" || state === "PENDING")) return "ACCEPTED";
  if (states.every(state => state === "ACCEPTED")) return "PACKED";
  return null;
}

/**
 * UI defense-in-depth only. The vendor API must still enforce ownership and
 * authorization. Missing server action grants or confirmation state fail closed.
 */
export function canFulfilVendorOrder(order, target, { vendor, activationVerified = false } = {}) {
  if (!vendor || upper(vendor.status || vendor.storeStatus) !== "ACTIVE" || activationVerified !== true) return false;
  if (!order || !["ACCEPTED", "PACKED"].includes(target) || pendingVendorAction(order) !== target) return false;

  const orderVendorId = order.vendorProfileId ?? order.vendor_profile_id;
  const currentVendorId = vendor.id ?? vendor.vendorProfileId ?? vendor.vendor_profile_id;
  if (orderVendorId != null && currentVendorId != null && String(orderVendorId) !== String(currentVendorId)) return false;

  const capability = target === "ACCEPTED" ? order.capabilities?.can_accept : order.capabilities?.can_pack;
  if (capability !== true) return false;

  const orderStatus = upper(order.status);
  if (target === "ACCEPTED" && !["PLACED", "PROCESSING"].includes(orderStatus)) return false;
  if (target === "PACKED" && orderStatus !== "CONFIRMED") return false;

  const confirmation = upper(order.confirmationState ?? order.confirmation_state);
  const paymentMethod = upper(order.paymentMethod ?? order.payment_method);
  const paymentStatus = upper(order.paymentStatus ?? order.payment_status);
  if (confirmation === "CONFIRMED_COD") return paymentMethod === "COD";
  if (confirmation === "CONFIRMED_PAID") return paymentStatus === "PAID";
  return false;
}

export function checkoutFingerprint(scope, items, addressId, gift = false) {
  return JSON.stringify({ scope: String(scope || ""), items, addressId: String(addressId || ""), gift: Boolean(gift) });
}

export function quoteForFingerprint(record, fingerprint) {
  return record?.fingerprint === fingerprint ? record.quote : null;
}

export function isQuoteUnexpired(quote, now = Date.now()) {
  const expires = Date.parse(quote?.expires_at || "");
  return Number.isFinite(expires) && expires > now;
}
