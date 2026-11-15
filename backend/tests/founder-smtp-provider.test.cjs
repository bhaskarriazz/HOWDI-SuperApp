"use strict";
const assert = require("node:assert/strict");
const { createSmtpProvider } = require("../scripts/founder-smtp-provider.cjs");
(async () => {
  const calls = [];
  const p = createSmtpProvider({ host: "smtp.secureserver.net", port: 587, username: "support@howdi.in", password: "in-memory", sendMail: async (x) => { calls.push(x); return { accepted: true, receiptRef: "opaque" }; } });
  assert.equal(p.configured, true); assert.equal((await p.send({ to: "founder@example.test", subject: "x", text: "x", html: "x", idempotencyKey: "k" })).accepted, true);
  assert.equal(calls[0].from, "support@howdi.in"); assert.equal(calls[0].tls.rejectUnauthorized, true);
  const u = createSmtpProvider({ host: "smtp.secureserver.net", port: 587, username: "support@howdi.in", password: "in-memory", sendMail: async () => ({ status: "unknown" }) });
  assert.equal((await u.send({ to: "founder@example.test", subject: "x", text: "x", html: "x", idempotencyKey: "k" })).uncertain, true);
  assert.equal((await createSmtpProvider({}).send({ to: "founder@example.test", subject: "x", text: "x", html: "x", idempotencyKey: "k" })).code, "SMTP_NOT_CONFIGURED");
  console.log("founder-smtp-provider: 6/6 PASS");
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
