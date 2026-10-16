"use strict";

const crypto = require("crypto");

function isAdminApiPath(pathname) {
  return pathname === "/api/admin" || String(pathname || "").startsWith("/api/admin/");
}

function isAdminLoginRequest(method, pathname) {
  return method === "POST" && pathname === "/api/admin/login";
}

function adminSessionTokenFromRequest(req) {
  return String(req?.headers?.["x-howdi-admin-token"] || "").trim();
}

function checkAdminCredentials(username, password, env = process.env) {
  const configuredUsername = String(env.ADMIN_USERNAME || "").trim();
  const configuredPassword = String(env.ADMIN_PASSWORD || "");
  const production = env.NODE_ENV === "production";
  if (production && (!configuredUsername || !configuredPassword)) {
    return { configured: false, authenticated: false };
  }

  const expectedUsername = configuredUsername || (production ? "" : "admin");
  const expectedPassword = configuredPassword || (production ? "" : "admin");
  const actualUsername = String(username || "");
  const actualPassword = String(password || "");
  const usernameOk = safeEqual(actualUsername, expectedUsername);
  const passwordOk = safeEqual(actualPassword, expectedPassword);
  return { configured: true, authenticated: usernameOk && passwordOk };
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function resolveSessionActor(req, getSessionUserFromRequest) {
  const session = await getSessionUserFromRequest(req);
  return session && session.id !== undefined && session.id !== null
    ? String(session.id)
    : null;
}

function devPaymentSimulationEnabled(env = process.env) {
  return (env.NODE_ENV === "development" || env.NODE_ENV === "test") &&
    env.HOWDI_DEV_PAYMENT_SIMULATION === "true";
}

// Preserve the legacy server-side default: 500 points redeem for ₹50.
// The browser may request points, but it cannot choose the money conversion.
const REWARD_POINTS_PER_RUPEE = 10;
function rewardWalletCreditForPoints(points) {
  const value = Number(points);
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return Number((value / REWARD_POINTS_PER_RUPEE).toFixed(2));
}

function verifyHpayWebhookSignature(rawBody, suppliedSignature, secret) {
  const key = String(secret || "");
  const supplied = String(suppliedSignature || "").trim().replace(/^sha256=/i, "");
  if (!key || !/^[a-f0-9]{64}$/i.test(supplied)) return false;
  const raw = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ""), "utf8");
  const expected = crypto.createHmac("sha256", key).update(raw).digest();
  const actual = Buffer.from(supplied, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

module.exports = {
  REWARD_POINTS_PER_RUPEE,
  adminSessionTokenFromRequest,
  checkAdminCredentials,
  devPaymentSimulationEnabled,
  isAdminApiPath,
  isAdminLoginRequest,
  resolveSessionActor,
  rewardWalletCreditForPoints,
  verifyHpayWebhookSignature,
};
