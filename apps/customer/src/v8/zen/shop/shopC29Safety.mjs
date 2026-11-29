const upper = value => String(value ?? "").trim().toUpperCase();
const VENDOR_ACTION_ORDER_STATES = new Set(["PLACED", "PROCESSING", "CONFIRMED", "PACKED"]);

/** The status action updates this vendor's lines, so only homogeneous vendor-line states are actionable. */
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

  // Codex computes can_accept/can_pack from this vendor's item states, while
  // orderStatus is derived across every vendor's items. Another vendor can
  // advance the overall order to PACKED while this vendor still has ACCEPTED
  // lines to pack. Honor the explicit server grant across the server's allowed
  // non-terminal order states; reject missing, conflicting, or terminal status.
  const status = upper(order.orderStatus ?? order.status);
  if (order.status != null && order.orderStatus != null && upper(order.status) !== upper(order.orderStatus)) return false;
  if (!VENDOR_ACTION_ORDER_STATES.has(status)) return false;

  const orderVendorId = order.vendorProfileId ?? order.vendor_profile_id;
  const currentVendorId = vendor.id ?? vendor.vendorProfileId ?? vendor.vendor_profile_id;
  if (orderVendorId != null && currentVendorId != null && String(orderVendorId) !== String(currentVendorId)) return false;

  const capability = target === "ACCEPTED" ? order.capabilities?.can_accept : order.capabilities?.can_pack;
  if (capability !== true) return false;

  const confirmation = upper(order.confirmationState ?? order.confirmation_state);
  const paymentMethod = upper(order.paymentMethod ?? order.payment_method);
  const paymentStatus = upper(order.paymentStatus ?? order.payment_status);
  if (confirmation === "CONFIRMED_COD") return paymentMethod === "COD" && ["PENDING", "COD_CONFIRMED"].includes(paymentStatus);
  if (confirmation === "CONFIRMED_PAID") return paymentMethod !== "COD" && paymentStatus === "PAID";
  // The server issues action grants for this state only after verifying the
  // TEST simulator attempt and the isolated TEST gate. It never represents
  // collected or settled funds.
  if (confirmation === "CONFIRMED_SIMULATED") return paymentMethod !== "COD" && paymentStatus === "SIMULATED";
  return false;
}

/** Accept only Codex's confirmed status-mutation response, including idempotent replay. */
export function vendorActionResultConfirmed(result, target) {
  const changedExactlyOnce = result?.changed === true && result?.idempotent !== true;
  const idempotentExactlyOnce = result?.changed === false && result?.idempotent === true;
  const orderStatus = upper(result?.orderStatus);
  const validOrderStatus = target === "ACCEPTED"
    ? ["CONFIRMED", "PACKED"].includes(orderStatus)
    : target === "PACKED" && orderStatus === "PACKED";
  const capabilities = result?.capabilities;
  const validCapabilities = capabilities != null
    && typeof capabilities.can_accept === "boolean"
    && typeof capabilities.can_pack === "boolean"
    && capabilities.can_accept === false
    && capabilities.can_pack === (target === "ACCEPTED");
  return result?.status === "success"
    && ["ACCEPTED", "PACKED"].includes(target)
    && result.fulfillmentStatus === target
    && validOrderStatus
    && (changedExactlyOnce || idempotentExactlyOnce)
    && validCapabilities;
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
