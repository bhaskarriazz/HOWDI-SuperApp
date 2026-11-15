"use strict";

const tls = require("node:tls");
const crypto = require("node:crypto");

/**
 * Pure Node.js TLS SMTP sender for GoDaddy Professional Email (port 465).
 * Uses zero external dependencies. Enforces implicit TLS 1.2+ with cert validation.
 */
function createLiveSmtpSender() {
  return async function sendMail({ host, port, auth, from, to, subject, text, html, idempotencyKey, tls: tlsOpts }) {
    return new Promise((resolve, reject) => {
      let step = 0;
      let receiptRef = null;
      let banner = null;

      const socket = tls.connect({
        host: host || "smtpout.secureserver.net",
        port: Number(port) || 465,
        rejectUnauthorized: tlsOpts?.rejectUnauthorized !== false,
        minVersion: "TLSv1.2",
      });

      let buffer = "";
      socket.setEncoding("utf8");

      function write(cmd) {
        socket.write(cmd + "\r\n");
      }

      const timeoutId = setTimeout(() => {
        socket.destroy();
        resolve({ accepted: false, uncertain: true, code: "SMTP_TIMEOUT" });
      }, 20000);

      socket.on("data", (chunk) => {
        buffer += chunk;
        const lines = buffer.split("\r\n");
        buffer = lines.pop();

        for (const line of lines) {
          if (!line) continue;
          const code = line.slice(0, 3);
          const isMulti = line[3] === "-";
          if (isMulti) continue;

          if (step === 0 && code === "220") {
            step = 1;
            banner = line;
            write("EHLO howdi.in");
          } else if (step === 1 && code === "250") {
            step = 2;
            write("AUTH LOGIN");
          } else if (step === 2 && code === "334") {
            step = 3;
            write(Buffer.from(auth.user).toString("base64"));
          } else if (step === 3 && code === "334") {
            step = 4;
            write(Buffer.from(auth.pass).toString("base64"));
          } else if (step === 4 && code === "235") {
            step = 5;
            write(`MAIL FROM:<${from}>`);
          } else if (step === 5 && code === "250") {
            step = 6;
            write(`RCPT TO:<${to}>`);
          } else if (step === 6 && code === "250") {
            step = 7;
            write("DATA");
          } else if (step === 7 && code === "354") {
            step = 8;
            const boundary = "----=_Part_" + crypto.randomBytes(16).toString("hex");
            const msgId = `<${Date.now()}.${crypto.randomBytes(8).toString("hex")}@howdi.in>`;
            const rfcDate = new Date().toUTCString();

            const headers = [
              `From: HOWDI Support <${from}>`,
              `To: <${to}>`,
              `Date: ${rfcDate}`,
              `Message-ID: ${msgId}`,
              `Subject: ${subject}`,
              `MIME-Version: 1.0`,
              `Content-Type: multipart/alternative; boundary="${boundary}"`,
              `X-HOWDI-Idempotency: ${idempotencyKey || ""}`,
            ].join("\r\n");

            const normText = String(text || "").replace(/\r?\n/g, "\r\n");
            const normHtml = String(html || "").replace(/\r?\n/g, "\r\n");

            const body = [
              `--${boundary}`,
              `Content-Type: text/plain; charset=UTF-8`,
              `Content-Transfer-Encoding: 8bit`,
              ``,
              normText,
              ``,
              `--${boundary}`,
              `Content-Type: text/html; charset=UTF-8`,
              `Content-Transfer-Encoding: 8bit`,
              ``,
              normHtml,
              ``,
              `--${boundary}--`,
              `.`,
            ].join("\r\n");

            write(headers + "\r\n\r\n" + body);
          } else if (step === 8 && code === "250") {
            step = 9;
            receiptRef = line.slice(4).trim().slice(0, 120);
            write("QUIT");
          } else if (step === 9 && code === "221") {
            clearTimeout(timeoutId);
            socket.end();
            resolve({ accepted: true, receiptRef: receiptRef || "250_OK" });
          } else if (code.startsWith("4") || code.startsWith("5")) {
            clearTimeout(timeoutId);
            socket.end();
            // If we got an error after DATA was sent (step 8), the outcome is uncertain
            if (step === 8) {
              resolve({ accepted: false, uncertain: true, code: `SMTP_ERR_${code}`, details: line });
            } else {
              resolve({ accepted: false, code: `SMTP_ERR_${code}`, details: line });
            }
          }
        }
      });

      socket.on("error", (err) => {
        clearTimeout(timeoutId);
        if (step >= 8) {
          resolve({ accepted: false, uncertain: true, code: "TRANSPORT_OUTCOME_UNKNOWN" });
        } else {
          resolve({ accepted: false, code: "SOCKET_ERROR" });
        }
      });
    });
  };
}

module.exports = { createLiveSmtpSender };
