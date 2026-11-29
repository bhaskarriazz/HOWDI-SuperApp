// Focused test: C11 conversation-list preview text. node --test apps/customer/tests/connect-message-preview.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const { previewOf } = await import(pathToFileURL(path.join(here, "../src/v8/connect/messagePreview.js")).href);
test("previewOf: text, deleted/expired, attachment-only, fallback", () => {
  assert.equal(previewOf({ last_message: "Hi there" }), "Hi there");
  assert.equal(previewOf({ last_message: "", last_message_gone: true }), "Message deleted");
  assert.equal(previewOf({ last_message: "stale", last_message_gone: true }), "Message deleted", "gone wins even if text leaked");
  assert.equal(previewOf({ last_message: "", last_attachment_type: "IMAGE" }), "Photo");
  assert.equal(previewOf({ last_message: "", last_attachment_type: "link" }), "Link");
  assert.equal(previewOf({ last_message: "", public_username: "ravi" }), "@ravi");
  assert.equal(previewOf({}), "Start chatting");
  assert.equal(previewOf(null), "");
});
test("MessagesV2 uses previewOf and never fabricates Delivered/Online/voice", () => {
  const src = fs.readFileSync(path.join(here, "../src/v8/connect/MessagesV2.jsx"), "utf8");
  assert.match(src, /\{previewOf\(c\)\}/);
  const code = src.replace(/^\/\/.*$/gm, "");
  assert.ok(!/>\s*Delivered\s*</.test(code) && !/>\s*Online\s*</.test(code), "no fabricated Delivered/Online labels");
  assert.match(code, /Voice notes aren't available yet/);
  assert.match(code, /Peer-to-peer HPay transfer is on hold in beta; use Request to send a payment request\./);
  assert.doesNotMatch(code, /\/api\/hpay\/transfers?|\/api\/payments\/transfer/i);
});
