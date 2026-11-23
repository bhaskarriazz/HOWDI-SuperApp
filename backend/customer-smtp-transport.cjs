"use strict";

const tls = require("node:tls");
const crypto = require("node:crypto");

/**
 * Pure Node.js TLS SMTP sender for HOWDI Customer Email Authentication.
 * Connects to GoDaddy Professional Email (smtpout.secureserver.net:465, implicit TLS 1.2+).
 * Only the isolated Node test environment may use the mock transport. Development
 * and production both require a real, configured TLS credential.
 */
function createCustomerSmtpSender(opts = {}) {
  const env = opts.env || process.env;
  const host = opts.host || env.HOWDI_SMTP_HOST || "smtpout.secureserver.net";
  const port = Number(opts.port || env.HOWDI_SMTP_PORT || 465);
  const user = opts.user || env.HOWDI_SMTP_USER || "support@howdi.in";
  const pass = opts.pass || env.HOWDI_SMTP_PASS || "";
  const from = opts.from || env.HOWDI_SMTP_FROM || user || "support@howdi.in";

  return async function sendVerificationEmail({ to, code, token, dev = false }) {
    // In production mode, mock delivery is strictly forbidden and SMTP must fail closed if unconfigured
    if (env.NODE_ENV === "production") {
      if (!pass) {
        return {
          accepted: false,
          error: "SMTP_UNCONFIGURED_IN_PRODUCTION",
          message: "Production SMTP password is not configured. Live delivery aborted.",
        };
      }
      if (dev) {
        return {
          accepted: false,
          error: "MOCK_DELIVERY_FORBIDDEN_IN_PRODUCTION",
          message: "Mock email delivery is strictly forbidden in production mode.",
        };
      }
    }

    // Never turn an unconfigured local development sender into a successful
    // delivery. Tests may opt into this mock, but their route response is marked
    // test-only and must never be used as runtime acceptance evidence.
    if (env.NODE_ENV === "test") {
      return {
        accepted: true,
        mock: true,
        messageId: `<mock-${Date.now()}@howdi.in>`,
        code,
        recipient: to,
      };
    }

    if (dev || !pass) {
      return {
        accepted: false,
        error: "SMTP_UNAVAILABLE",
        message: "Customer email delivery is not configured. No email was sent.",
      };
    }

    const subject = `Your HOWDI verification code: ${code}`;
    const text = [
      `Welcome to HOWDI.`,
      ``,
      `Your 4-digit verification code is: ${code}`,
      ``,
      `This code will expire in 15 minutes.`,
      `HOWDI will never ask for this code on a call or chat. Do not share it with anyone.`,
      ``,
      `If you did not request this verification code, please ignore this email.`,
      ``,
      `— The HOWDI Team`,
    ].join("\r\n");

    const html = [
      `<!DOCTYPE html>`,
      `<html><head><meta charset="utf-8"><style>`,
      `body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f7f9fc; margin: 0; padding: 24px; color: #0d1a3a; }`,
      `.card { max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 16px; padding: 36px 32px; border: 1px solid #e1e7f5; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05); }`,
      `.logo { font-size: 26px; font-weight: 800; color: #1f5af6; letter-spacing: -0.5px; margin-bottom: 24px; }`,
      `.title { font-size: 20px; font-weight: 700; margin-bottom: 12px; color: #0f172a; }`,
      `.desc { font-size: 15px; line-height: 1.5; color: #475569; margin-bottom: 24px; }`,
      `.code-box { background: #f0f4ff; border: 1.5px solid #c7d7fe; border-radius: 12px; padding: 18px 24px; text-align: center; margin: 24px 0; }`,
      `.code { font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #1f5af6; font-family: monospace; }`,
      `.note { font-size: 13px; line-height: 1.5; color: #64748b; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 16px; }`,
      `</style></head><body>`,
      `<div class="card">`,
      `<div class="logo">HOWDI.</div>`,
      `<div class="title">Verify your email address</div>`,
      `<div class="desc">Enter the verification code below to sign in or complete creating your HOWDI account.</div>`,
      `<div class="code-box"><div class="code">${code}</div></div>`,
      `<div class="desc">This code expires in <strong>15 minutes</strong>. HOWDI will never ask you for this code.</div>`,
      `<div class="note">If you did not request this code, no action is needed. Your account remains safe.</div>`,
      `</div></body></html>`,
    ].join("\r\n");

    return new Promise((resolve) => {
      let step = 0;
      let msgId = `<${Date.now()}.${crypto.randomBytes(8).toString("hex")}@howdi.in>`;

      const socket = tls.connect({
        host,
        port,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
      });

      let buffer = "";
      socket.setEncoding("utf8");

      function write(cmd) {
        socket.write(cmd + "\r\n");
      }

      const timeoutId = setTimeout(() => {
        socket.destroy();
        resolve({ accepted: false, error: "SMTP_TIMEOUT" });
      }, 15000);

      socket.on("data", (chunk) => {
        buffer += chunk;
        const lines = buffer.split("\r\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line) continue;
          const codeNum = line.slice(0, 3);
          const isMulti = line[3] === "-";
          if (isMulti) continue;

          if (step === 0 && codeNum === "220") {
            step = 1;
            write("EHLO howdi.in");
          } else if (step === 1 && codeNum === "250") {
            step = 2;
            write("AUTH LOGIN");
          } else if (step === 2 && codeNum === "334") {
            step = 3;
            write(Buffer.from(user).toString("base64"));
          } else if (step === 3 && codeNum === "334") {
            step = 4;
            write(Buffer.from(pass).toString("base64"));
          } else if (step === 4 && codeNum === "235") {
            step = 5;
            write(`MAIL FROM:<${from}>`);
          } else if (step === 5 && codeNum === "250") {
            step = 6;
            write(`RCPT TO:<${to}>`);
          } else if (step === 6 && codeNum === "250") {
            step = 7;
            write("DATA");
          } else if (step === 7 && codeNum === "354") {
            step = 8;
            const boundary = "----=_Part_" + crypto.randomBytes(16).toString("hex");
            const rfcDate = new Date().toUTCString();

            const headers = [
              `From: HOWDI Support <${from}>`,
              `To: <${to}>`,
              `Date: ${rfcDate}`,
              `Message-ID: ${msgId}`,
              `Subject: ${subject}`,
              `MIME-Version: 1.0`,
              `Content-Type: multipart/alternative; boundary="${boundary}"`,
            ].join("\r\n");

            const emailBody = [
              `--${boundary}`,
              `Content-Type: text/plain; charset=UTF-8`,
              `Content-Transfer-Encoding: 8bit`,
              ``,
              text,
              ``,
              `--${boundary}`,
              `Content-Type: text/html; charset=UTF-8`,
              `Content-Transfer-Encoding: 8bit`,
              ``,
              html,
              ``,
              `--${boundary}--`,
              `.`,
            ].join("\r\n");

            write(`${headers}\r\n\r\n${emailBody}`);
          } else if (step === 8 && codeNum === "250") {
            step = 9;
            clearTimeout(timeoutId);
            write("QUIT");
            socket.end();
            return resolve({ accepted: true, messageId: msgId });
          } else if (parseInt(codeNum, 10) >= 400) {
            clearTimeout(timeoutId);
            socket.destroy();
            return resolve({ accepted: false, error: `SMTP_REJECTED_${codeNum}`, message: line });
          }
        }
      });

      socket.on("error", (err) => {
        clearTimeout(timeoutId);
        resolve({ accepted: false, error: "SOCKET_ERROR", message: err.message });
      });
    });
  };
}

module.exports = { createCustomerSmtpSender };
