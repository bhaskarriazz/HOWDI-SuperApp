import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { attachmentError, shopAttachment } from "../src/v8/connect/message-attachment.mjs";
import { shopOrderCard, shopProductCard } from "../src/v8/zen/shop/commerceCards.mjs";

const component = readFileSync(new URL("../src/v8/connect/MessagesV2.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/v8/connect/messages-v2.css", import.meta.url), "utf8");
const MiB = 1024 * 1024;

test("file preflight matches the declared formats and respects the JSON body limit", () => {
  assert.equal(attachmentError("IMAGE", { type: "image/png", size: 5 * MiB }), "");
  assert.match(attachmentError("IMAGE", { type: "image/png", size: 5 * MiB + 1 }), /too large/);
  assert.equal(attachmentError("VIDEO", { type: "video/mp4", size: 8 * MiB }), "");
  assert.match(attachmentError("VIDEO", { type: "video/mp4", size: 9 * MiB }), /too large/);
  assert.equal(attachmentError("DOCUMENT", { type: "application/pdf", size: 1024 }), "");
  assert.match(attachmentError("DOCUMENT", { type: "text/html", size: 1024 }), /format/);
  assert.match(attachmentError("IMAGE", { type: "image/png", size: 0 }), /empty/);
});

test("Shop uses the published product link and retains private order projection for direct chat", () => {
  const product = shopProductCard({ id: 42, name: "Leaf", price: 350 });
  const order = shopOrderCard({ id: "a1db8b7b-46bb-4584-b196-9da8a24e5619", order_number: "SH-422" });
  assert.deepEqual(shopAttachment(product, "https://howdi.test", false), {
    attachmentType: "LINK", linkUrl: "https://howdi.test/shop/product/42",
  });
  const { label, ...minimalOrder } = order;
  const pending = shopAttachment({ ...order, email: "owner@example.test" }, "https://howdi.test", true);
  assert.deepEqual(pending, { attachmentType: "COMMERCE_CARD", commerceCard: minimalOrder });
  assert.equal(JSON.stringify(pending).includes(label), false);
  assert.equal(JSON.stringify(pending).includes("owner@example.test"), false);
  assert.equal(shopAttachment(order, "https://howdi.test", false), null);
  assert.equal(shopAttachment({ ...order, requires_server_projection: false }, "https://howdi.test", true), null);
  assert.equal(shopAttachment({ ...order, reference: "SH-422" }, "https://howdi.test", true), null);
  assert.equal(shopAttachment({ ...product, reference: "../../orders" }, "https://howdi.test", true), null);
  assert.match(component, /message\.commerce_projection_available === true/);
  assert.match(component, /\/commerce-projection/);
});

test("approved Messages tool trays stay inline and held financial shortcuts have no callback", () => {
  assert.doesNotMatch(component, /mv2-modal-bg|role="dialog"|aria-modal/);
  assert.match(component, /aria-expanded=\{attachOpen\}/);
  assert.match(component, /key !== "Escape"/);
  assert.match(css, /grid-template-columns: minmax\(190px, 245px\) minmax\(0, 1fr\)/);
  for (const label of ["Send money", "Recharge", "Bills", "Tickets", "Gift card", "QR Pay"]) {
    assert.match(component, new RegExp(`\\["${label}", "(?:Disabled in beta|Provider gated|HPay payments in chat are on hold for now)", Ico\\.\\w+\\]`));
  }
  assert.match(component, /Record only · No settlement/);
  assert.match(component, /client_operation_id: operation\.current\.id/);
});

test("file, location and commerce callbacks are tied to the session and selected conversation", () => {
  assert.match(component, /activeRef\.current === active/);
  assert.match(component, /ticket\.revision !== toolRevision\.current \|\| ticket\.conversation !== active/);
  assert.match(component, /const stillOpen = \(\) => chatIsCurrent\(\) && !threadDenied\.current && toolRevision\.current === revision/);
  assert.match(component, /attachmentData: await readAttachmentFile\(attachment\.file\)[\s\S]*?if \(!currentAttempt\(\)\) return;/);
  assert.match(component, /Delivery could not be confirmed\. Check the conversation/);
});
