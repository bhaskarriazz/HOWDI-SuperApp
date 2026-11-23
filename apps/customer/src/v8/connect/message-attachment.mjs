import { isShopCommerceCard } from "../zen/shop/commerceCards.mjs";

const MiB = 1024 * 1024;
const orderReference = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const rules = {
  IMAGE: { bytes: 5 * MiB, mime: /^image\// },
  VIDEO: { bytes: 25 * MiB, mime: /^video\// },
  DOCUMENT: { bytes: 10 * MiB, mime: /^(application\/(pdf|msword|vnd\.ms-excel)$|application\/vnd\.openxmlformats|text\/plain$)/ },
};

// Connect JSON requests have a 12 MiB ceiling. Allow for base64 padding and the
// maximum caption, filename, and envelope when checking before reading a file.
export function attachmentError(kind, file) {
  const rule = rules[kind];
  if (!rule || !rule.mime.test(file.type)) return "Choose a file in the selected format.";
  if (!file.size) return "This file is empty.";
  if (file.size > rule.bytes || 4 * Math.ceil(file.size / 3) + 32768 > 12 * MiB) {
    return "This file is too large for a chat message. Choose a smaller file.";
  }
  return "";
}

export function shopAttachment(card, origin, direct) {
  if (!isShopCommerceCard(card)) return null;
  if (card.record_type === "product" && /^\d+$/.test(card.reference)) {
    return { attachmentType: "LINK", linkUrl: `${origin}/shop/product/${card.reference}` };
  }
  if (direct && card.record_type === "order_reference" && orderReference.test(card.reference) &&
      card.visibility === "recipient_projection_required" && card.requires_server_projection === true) {
    // The owner-selected reference is required to validate the write. The
    // recipient only receives a server projection of this order.
    return {
      attachmentType: "COMMERCE_CARD",
      commerceCard: {
        kind: "commerce-card",
        version: 1,
        domain: "shop",
        record_type: "order_reference",
        reference: card.reference,
        visibility: "recipient_projection_required",
        requires_server_projection: true,
        destination: { area: "shop", screen: "SH06", params: { orderId: card.reference } },
      },
    };
  }
  return null;
}
