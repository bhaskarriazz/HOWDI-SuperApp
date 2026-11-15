"use strict";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createSmtpProvider({ host, port, username, password, from = "support@howdi.in", sendMail }) {
  const valid = typeof host === "string" && host.length > 0 && Number(port) > 0 &&
    typeof username === "string" && username.length > 0 && typeof password === "string" && password.length > 0 &&
    from.toLowerCase() === "support@howdi.in" && typeof sendMail === "function";
  return Object.freeze({
    configured: valid,
    async send({ to, subject, text, html, idempotencyKey }) {
      if (!valid) return { accepted: false, code: "SMTP_NOT_CONFIGURED" };
      if (!EMAIL.test(String(to || "")) || !subject || !text || !html || !idempotencyKey) return { accepted: false, code: "INVALID_PROVIDER_INPUT" };
      try {
        const result = await sendMail({ host, port: Number(port), secure: Number(port) === 465, auth: { user: username, pass: password }, from: "support@howdi.in", to, subject, text, html, idempotencyKey, tls: { rejectUnauthorized: true } });
        if (result && result.accepted === true) return { accepted: true, receiptRef: String(result.receiptRef || "").slice(0, 120) };
        if (result && (result.uncertain === true || result.status === "unknown")) return { accepted: false, uncertain: true, code: "TRANSPORT_OUTCOME_UNKNOWN" };
        return { accepted: false, code: String(result && result.code || "SMTP_REJECTED").slice(0, 40) };
      } catch { return { accepted: false, uncertain: true, code: "TRANSPORT_OUTCOME_UNKNOWN" }; }
    },
  });
}

module.exports = { createSmtpProvider };
